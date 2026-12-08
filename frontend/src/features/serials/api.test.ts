import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../../api/client';
import type { Serial } from './types';
import { fetchAllProductSerials } from './api';

vi.mock('../../api/client', () => ({
  default: { get: vi.fn() },
  getApiErrorMessage: vi.fn(),
}));

const get = vi.mocked(api.get);

function serial(serial_number: string, status: Serial['status']): Serial {
  return {
    id: serial_number.length,
    serial_number,
    status,
    product_id: 9,
    product: { id: 9, name: 'Galaxy M14 phone' } as Serial['product'],
    purchase_invoice: { id: 14, invoice_number: 'PUR-2026-014', invoice_date: '2026-11-01' },
    sales_invoice: null,
    note: status === 'void' ? 'Returned to supplier on credit note DN-2026-001' : null,
    created_at: '2026-11-01T00:00:00Z',
  };
}

function page(items: Serial[], total_pages: number) {
  return { data: { items, total: items.length, page: 1, page_size: 500, total_pages } };
}

describe('fetchAllProductSerials', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads all non-void units and the void supplier-return history across every page', async () => {
    get
      .mockResolvedValueOnce(page([serial('IN-1', 'in_stock')], 2) as never)
      .mockResolvedValueOnce(page([serial('IN-2', 'sold')], 2) as never)
      .mockResolvedValueOnce(page([serial('IN-3', 'void')], 2) as never)
      .mockResolvedValueOnce(page([serial('IN-4', 'void')], 2) as never);

    const result = await fetchAllProductSerials(9);

    expect(result.map((row) => [row.serial_number, row.status])).toEqual([
      ['IN-1', 'in_stock'],
      ['IN-2', 'sold'],
      ['IN-3', 'void'],
      ['IN-4', 'void'],
    ]);
    expect(get).toHaveBeenNthCalledWith(1, '/serials/', {
      params: { product_id: 9, page: 1, page_size: 500 },
    });
    expect(get).toHaveBeenNthCalledWith(2, '/serials/', {
      params: { product_id: 9, page: 2, page_size: 500 },
    });
    expect(get).toHaveBeenNthCalledWith(3, '/serials/', {
      params: { product_id: 9, page: 1, page_size: 500, status: 'void' },
    });
    expect(get).toHaveBeenNthCalledWith(4, '/serials/', {
      params: { product_id: 9, page: 2, page_size: 500, status: 'void' },
    });
  });
});
