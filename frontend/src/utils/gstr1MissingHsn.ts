import type { Gstr1ValidationError } from '../types/api';

export type MissingHsnExportItem = {
  key: string;
  productId: number | null;
  itemName: string;
  invoiceNumbers: string[];
};

/** Groups validation's per-bill-line missing-HSN errors into one row per product. */
export function groupMissingHsnExportItems(errors: Gstr1ValidationError[]): MissingHsnExportItem[] {
  const grouped = new Map<string, MissingHsnExportItem>();

  for (const error of errors) {
    if (error.code !== 'missing_hsn') continue;

    const itemName = (error.item_name || '').trim() || 'an unnamed item';
    const productId = error.product_id ?? null;
    const key = productId === null ? `name:${itemName.toLocaleLowerCase()}` : `product:${productId}`;
    const existing = grouped.get(key);

    if (existing) {
      if (error.invoice_number && !existing.invoiceNumbers.includes(error.invoice_number)) {
        existing.invoiceNumbers.push(error.invoice_number);
      }
      continue;
    }

    grouped.set(key, {
      key,
      productId,
      itemName,
      invoiceNumbers: error.invoice_number ? [error.invoice_number] : [],
    });
  }

  return [...grouped.values()]
    .map((item) => ({
      ...item,
      invoiceNumbers: item.invoiceNumbers.sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true }),
      ),
    }))
    .sort((a, b) => a.itemName.localeCompare(b.itemName));
}

export function missingHsnExportToast(count: number): string {
  return count === 1
    ? 'GSTR-1 not exported: 1 item needs an HSN/SAC code.'
    : `GSTR-1 not exported: ${count} items need an HSN/SAC code.`;
}

/** HTTP status from an Axios-like error, without coupling this helper to Axios. */
export function getHttpStatusCode(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null;
  const response = (error as { response?: unknown }).response;
  if (!response || typeof response !== 'object') return null;
  const status = (response as { status?: unknown }).status;
  return typeof status === 'number' ? status : null;
}

/** Whether validation found a blocking error other than a missing HSN/SAC code. */
export function hasOtherBlockingGstr1Errors(errors: Gstr1ValidationError[]): boolean {
  return errors.some((error) => error.severity === 'error' && error.code !== 'missing_hsn');
}

export type MissingHsnExportPanelState = {
  items: MissingHsnExportItem[];
  hasOtherBlockingErrors: boolean;
};

/**
 * The export checklist is only a recovery path for a 400 refusal. Keep other
 * blocking validation errors visible alongside the missing-HSN checklist.
 */
export function missingHsnExportPanelState(
  exportStatus: number | null,
  errors: Gstr1ValidationError[],
): MissingHsnExportPanelState | null {
  if (exportStatus !== 400) return null;
  const items = groupMissingHsnExportItems(errors);
  if (items.length === 0) return null;
  return { items, hasOtherBlockingErrors: hasOtherBlockingGstr1Errors(errors) };
}
