import { describe, expect, test } from 'vitest';
import type { Gstr1ValidationError } from '../types/api';
import { groupMissingHsnExportItems, missingHsnExportToast } from './gstr1MissingHsn';

function missing(
  productId: number | null,
  itemName: string,
  invoiceNumber: string,
): Gstr1ValidationError {
  return {
    invoice_number: invoiceNumber,
    field: `HSN (${itemName})`,
    message: 'Missing HSN',
    severity: 'error',
    product_id: productId,
    item_name: itemName,
    code: 'missing_hsn',
  };
}

describe('groupMissingHsnExportItems', () => {
  test('groups the same product across bills once and keeps bracketed names intact', () => {
    const grouped = groupMissingHsnExportItems([
      missing(7, 'Gel Pen (Box of 10)', 'INV-2026-002'),
      missing(7, 'Gel Pen (Box of 10)', 'INV-2026-001'),
      missing(7, 'Gel Pen (Box of 10)', 'INV-2026-002'),
    ]);

    expect(grouped).toEqual([{
      key: 'product:7',
      productId: 7,
      itemName: 'Gel Pen (Box of 10)',
      invoiceNumbers: ['INV-2026-001', 'INV-2026-002'],
    }]);
  });

  test('does not group distinct product ids that happen to share a name', () => {
    const grouped = groupMissingHsnExportItems([
      missing(7, 'Widget', 'INV-1'),
      missing(8, 'Widget', 'INV-2'),
    ]);

    expect(grouped.map((item) => item.key)).toEqual(['product:7', 'product:8']);
  });

  test('groups productless lines by their item name and ignores other validation errors', () => {
    const other: Gstr1ValidationError = {
      invoice_number: 'INV-1',
      field: 'GST Rate',
      message: 'Bad rate',
      severity: 'error',
      code: null,
    };
    const grouped = groupMissingHsnExportItems([
      missing(null, 'Custom description', 'INV-1'),
      missing(null, 'Custom description', 'INV-2'),
      other,
    ]);

    expect(grouped).toEqual([{
      key: 'name:custom description',
      productId: null,
      itemName: 'Custom description',
      invoiceNumbers: ['INV-1', 'INV-2'],
    }]);
  });
});

describe('missingHsnExportToast', () => {
  test('uses singular wording for one item', () => {
    expect(missingHsnExportToast(1)).toBe('GSTR-1 not exported: 1 item needs an HSN/SAC code.');
  });

  test('uses plural wording for multiple items', () => {
    expect(missingHsnExportToast(5)).toBe('GSTR-1 not exported: 5 items need an HSN/SAC code.');
  });
});
