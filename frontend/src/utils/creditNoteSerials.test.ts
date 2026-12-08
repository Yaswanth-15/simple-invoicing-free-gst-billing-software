import { describe, expect, it } from 'vitest';
import type { Serial } from '../features/serials/types';
import type { Product } from '../types/api';
import {
  creditSerialRows,
  isSerialReturnLine,
  keepTickable,
  refusedSerial,
  refusedSerialMessage,
  returnLineQuantity,
  returnPayloadItems,
  returnedOnNoteNumber,
  tickedCounter,
} from './creditNoteSerials';

const BILL = 12;

function unit(
  serial_number: string,
  status: Serial['status'],
  salesInvoice: { id: number; number: string } | null,
  note: string | null = null,
  purchaseInvoiceId = BILL,
): Serial {
  return {
    id: serial_number.length,
    serial_number,
    status,
    product_id: 3,
    product: { id: 3, name: 'Galaxy M14 phone' } as Product,
    purchase_invoice: { id: purchaseInvoiceId, invoice_number: `PUR-${purchaseInvoiceId}`, invoice_date: '2026-12-01' },
    sales_invoice: salesInvoice ? { id: salesInvoice.id, invoice_number: salesInvoice.number, invoice_date: '2026-12-02' } : null,
    note,
    created_at: '2026-12-01T00:00:00Z',
  };
}

describe('creditSerialRows (issue 1603)', () => {
  const units = [
    unit('DEMO-IMEI-0003', 'in_stock', { id: BILL, number: 'INV-2026-002' }, 'Returned on credit note CN-2026-002'),
    unit('DEMO-IMEI-0004', 'sold', { id: BILL, number: 'INV-2026-002' }),
    unit('DEMO-IMEI-0005', 'sold', { id: 19, number: 'INV-2026-009' }),
    unit('DEMO-IMEI-0006', 'sold', { id: 19, number: 'INV-2026-009' }),
  ];

  it('lets only a unit still sold on this bill be ticked, in the bill order', () => {
    const rows = creditSerialRows(['DEMO-IMEI-0003', 'DEMO-IMEI-0004', 'DEMO-IMEI-0005'], units, BILL);
    expect(rows).toEqual([
      { serialNumber: 'DEMO-IMEI-0003', tickable: false, detail: 'Returned on CN-2026-002' },
      { serialNumber: 'DEMO-IMEI-0004', tickable: true, detail: null },
      { serialNumber: 'DEMO-IMEI-0005', tickable: false, detail: 'Now sold on INV-2026-009' },
    ]);
  });

  it('never offers a unit of another bill that is not on this one', () => {
    const rows = creditSerialRows(['DEMO-IMEI-0004'], units, BILL);
    expect(rows.map((row) => row.serialNumber)).toEqual(['DEMO-IMEI-0004']);
  });

  it('shows a voided customer unit as no longer in stock', () => {
    const rows = creditSerialRows(['VOID-1'], [unit('VOID-1', 'void', null, 'Returned on credit note CN-2026-002')], BILL);
    expect(rows).toEqual([{ serialNumber: 'VOID-1', tickable: false, detail: 'No longer in stock' }]);
  });

  it('says "Already returned" when the return left no note number', () => {
    const rows = creditSerialRows(['X1'], [unit('X1', 'in_stock', { id: BILL, number: 'INV-2026-002' })], BILL);
    expect(rows).toEqual([{ serialNumber: 'X1', tickable: false, detail: 'Already returned' }]);
  });

  it('disables a unit that is no longer listed (written off) and matches codes case-insensitively', () => {
    const rows = creditSerialRows(['gone-1', 'demo-imei-0004'], units, BILL);
    expect(rows).toEqual([
      { serialNumber: 'gone-1', tickable: false, detail: 'No longer in stock' },
      { serialNumber: 'demo-imei-0004', tickable: true, detail: null },
    ]);
  });

  it('reads the note number a return stamped', () => {
    expect(returnedOnNoteNumber('Returned on credit note CN-2026-002')).toBe('CN-2026-002');
    expect(returnedOnNoteNumber('Damaged in store')).toBeNull();
    expect(returnedOnNoteNumber(null)).toBeNull();
  });

  it('counts only the tickable serials and drops ticks that became disabled', () => {
    const rows = creditSerialRows(['DEMO-IMEI-0003', 'DEMO-IMEI-0004', 'DEMO-IMEI-0005'], units, BILL);
    expect(tickedCounter(['DEMO-IMEI-0004'], rows)).toBe('1 of 1 ticked');
    expect(tickedCounter([], rows)).toBe('0 of 1 ticked');
    expect(keepTickable(['DEMO-IMEI-0003', 'DEMO-IMEI-0004'], rows)).toEqual(['DEMO-IMEI-0004']);
  });
});

describe('returnPayloadItems (issue 1603)', () => {
  const lines = [
    { invoiceId: BILL, invoiceItemId: 40, quantityKey: '12:40', serialLine: true },
    { invoiceId: BILL, invoiceItemId: 41, quantityKey: '12:41', serialLine: false },
    { invoiceId: BILL, invoiceItemId: 42, quantityKey: '12:42', serialLine: true },
  ];

  it('sends the ticked serials with the quantity equal to their count', () => {
    const items = returnPayloadItems(lines, { '12:41': '2', '12:40': '9' }, { '12:40': ['A1', 'A2'], '12:42': [] });
    expect(items).toEqual([
      { invoice_id: BILL, invoice_item_id: 40, quantity: 2, serial_numbers: ['A1', 'A2'] },
      { invoice_id: BILL, invoice_item_id: 41, quantity: 2 },
    ]);
  });

  it('leaves out a serial line with nothing ticked, even if a quantity was typed before', () => {
    expect(returnPayloadItems([lines[0]], { '12:40': '1' }, {})).toEqual([]);
  });

  it('keeps a line without serial tracking exactly as before: typed quantity, no serial_numbers key', () => {
    const [item] = returnPayloadItems([lines[1]], { '12:41': '1.5' }, { '12:41': ['ignored'] });
    expect(item).toEqual({ invoice_id: BILL, invoice_item_id: 41, quantity: 1.5 });
    expect('serial_numbers' in item).toBe(false);
  });

  it('shows the ticked count as the line quantity, blank (placeholder 0) when none', () => {
    expect(returnLineQuantity(lines[0], {}, { '12:40': ['A1'] })).toBe('1');
    expect(returnLineQuantity(lines[0], { '12:40': '3' }, {})).toBe('');
    expect(returnLineQuantity(lines[1], { '12:41': '3' }, {})).toBe('3');
  });
});

describe('isSerialReturnLine (issue 1603)', () => {
  const item = { serial_numbers: ['A1'], serials_applied: true };

  it('uses the serial picker for customer and supplier tracked returns only', () => {
    expect(isSerialReturnLine({ creditNoteType: 'return', direction: 'outward', trackSerials: true, item })).toBe(true);
    expect(isSerialReturnLine({ creditNoteType: 'discount', direction: 'outward', trackSerials: true, item })).toBe(false);

  });

  it('keeps the quantity box for a line billed before tracking was on', () => {
    expect(isSerialReturnLine({ creditNoteType: 'return', direction: 'outward', trackSerials: true, item: { serial_numbers: [], serials_applied: false } })).toBe(false);
  });

  it('keeps a typed quantity when tracking was switched off even if the historical bill still has serials', () => {
    expect(isSerialReturnLine({ creditNoteType: 'return', direction: 'outward', trackSerials: false, item })).toBe(false);
    expect(isSerialReturnLine({ creditNoteType: 'return', direction: 'inward', trackSerials: false, item })).toBe(false);
  });

  it('uses the serial picker for customer and supplier returns while tracking remains on', () => {
    expect(isSerialReturnLine({ creditNoteType: 'return', direction: 'outward', trackSerials: true, item })).toBe(true);
    expect(isSerialReturnLine({ creditNoteType: 'return', direction: 'inward', trackSerials: true, item })).toBe(true);
  });
});

describe('supplierSerialRows (issue 1608)', () => {
  it('lists every purchase-bill unit in bill order with supplier-specific states', () => {
    const units = [
      unit('IN-1', 'in_stock', null, null, BILL),
      unit('IN-2', 'void', null, 'Returned to supplier on credit note DN-2026-001', BILL),
      unit('IN-3', 'sold', { id: 19, number: 'INV-2026-009' }, null, BILL),
      unit('IN-4', 'void', null, 'Returned to supplier', BILL),
      unit('IN-6', 'void', null, null, BILL),
      unit('IN-5', 'in_stock', null, null, 19),
    ];

    expect(supplierSerialRows(['IN-1', 'IN-2', 'IN-3', 'IN-4', 'IN-5', 'IN-6', 'GONE'], units, BILL)).toEqual([
      { serialNumber: 'IN-1', tickable: true, detail: null },
      { serialNumber: 'IN-2', tickable: false, detail: 'Sent back on DN-2026-001' },
      { serialNumber: 'IN-3', tickable: false, detail: 'Now sold on INV-2026-009' },
      { serialNumber: 'IN-4', tickable: false, detail: 'Already sent back' },
      { serialNumber: 'IN-5', tickable: false, detail: 'No longer in stock' },
      { serialNumber: 'IN-6', tickable: false, detail: 'No longer in stock' },
      { serialNumber: 'GONE', tickable: false, detail: 'No longer in stock' },
    ]);
  });
});

describe('refusedSupplierSerialMessage (issue 1608)', () => {
  it('explains a unit sold to a customer and includes its invoice number', () => {
    expect(refusedSupplierSerialMessage('IN-3', 'Serial IN-3 has already been sold on INV-2026-009. Cancel that sale before returning it to the supplier'))
      .toBe("IN-3 can't go back to the supplier: it was sold on INV-2026-009. Cancel that sale first. The list is updated; tick the ones going back.");
  });

  it('uses the sent-back message for any other single-serial refusal', () => {
    expect(refusedSupplierSerialMessage('IN-2', 'Serial IN-2 is no longer in stock'))
      .toBe("IN-2 can't go back to the supplier: it was already sent back on another note. The list is updated; tick the ones going back.");
  });
});

describe('refusedSerial (issue 1603)', () => {
  it('finds the serial a server refusal names, when it is on this line', () => {
    expect(refusedSerial('Serial DEMO-IMEI-0004 did not go out on INV-2026-002', ['demo-imei-0004'])).toBe('demo-imei-0004');
    expect(refusedSerial('Serial DEMO-IMEI-0004 did not go out on INV-2026-002', ['OTHER'])).toBeNull();
    expect(refusedSerial('Galaxy M14 phone is serial-tracked — provide 1 serial number', ['DEMO-IMEI-0004'])).toBeNull();
  });

  it('words the inline message as the spec does', () => {
    expect(refusedSerialMessage('DEMO-IMEI-0004')).toBe(
      "DEMO-IMEI-0004 can't be returned: it was already returned on another note. The list is updated; tick the ones coming back.",
    );
  });
});
