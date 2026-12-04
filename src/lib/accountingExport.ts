import type { Estimate, QuoteTotals, WorkshopProfile } from './types';

function csvCell(val: string | number): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function centsToAudDecimal(cents: number): string {
  return (Math.round(cents) / 100).toFixed(2);
}

/**
 * Generates an official Xero Australia Sales Invoice CSV import file
 * with TaxType = "GST on Income" (10% AU GST) and Account Codes:
 *   200 = Collision Labour, 201 = Replacement Parts, 202 = Sublet & Sundries
 */
export function buildXeroInvoiceCsv(
  estimate: Estimate,
  totals: QuoteTotals,
  workshop: WorkshopProfile
): string {
  const headers = [
    '*ContactName',
    'EmailAddress',
    'POAddressLine1',
    '*InvoiceNumber',
    'Reference',
    '*InvoiceDate',
    '*DueDate',
    'Total',
    'InventoryItemCode',
    '*Description',
    '*Quantity',
    '*UnitAmount',
    'Discount',
    '*AccountCode',
    '*TaxType',
    'TrackingName1',
    'TrackingOption1',
  ];

  const contactName =
    estimate.header.insurance && estimate.header.insurance.toUpperCase() !== 'PRIVATE'
      ? estimate.header.insurance
      : estimate.header.owner || 'Private Smash Repair Client';
  const contactEmail = estimate.header.insuranceEmail || estimate.header.ownerEmail || '';
  const invNo = `INV-${estimate.header.estimateNo || 'DRAFT'}`;
  const ref = [estimate.header.regNo, estimate.header.vehicle, estimate.header.claimNo]
    .filter(Boolean)
    .join(' | ');
  const invDate = estimate.header.quoteDate || new Date().toLocaleDateString('en-AU');
  const totalStr = centsToAudDecimal(totals.grandTotalCents);

  const rows: Array<Array<string | number>> = [];

  const pushRow = (
    itemCode: string,
    description: string,
    qty: number,
    unitCents: number,
    accountCode: string
  ) => {
    if (unitCents <= 0 || qty <= 0) return;
    rows.push([
      contactName,
      contactEmail,
      estimate.header.ownerAddress || '',
      invNo,
      ref,
      invDate,
      invDate,
      totalStr,
      itemCode,
      description,
      qty,
      centsToAudDecimal(unitCents),
      '',
      accountCode,
      'GST on Income',
      'Workshop',
      workshop.businessName || 'AutoQuote AU',
    ]);
  };

  if (totals.rrCents > 0) {
    pushRow('LAB-RR', `Remove & Replace Labour (${estimate.rr.length} items)`, 1, totals.rrCents, '200');
  }
  if (totals.repairCents > 0) {
    pushRow('LAB-REP', `Panel & Structural Repair Labour (${estimate.repair.length} items)`, 1, totals.repairCents, '200');
  }
  if (totals.paintCents > 0) {
    pushRow('LAB-PNT', `Refinish, Paint & Booth Materials (${estimate.paint.length} items)`, 1, totals.paintCents, '200');
  }

  for (const part of estimate.parts) {
    const unitWithMarkup = Math.round(part.unitPriceCents * (1 + part.markupBps / 10000));
    pushRow(
      part.partNo || 'PART',
      `${part.description} [${part.supplyType}]`,
      Math.max(1, part.qty),
      unitWithMarkup,
      '201'
    );
  }

  for (const oth of estimate.other) {
    pushRow('OTH', oth.description, 1, oth.amountCents, '202');
  }

  return [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export function triggerCsvDownload(filename: string, csvText: string): void {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
