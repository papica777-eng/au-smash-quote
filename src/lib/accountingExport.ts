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

/**
 * Generates an official MYOB Business / AccountRight Australia Service & Item Sales Tax Invoice CSV
 * with Tax Code = "GST" (10% Australian GST) and Income Accounts 4-1100 / 4-1200 / 4-1300.
 */
export function buildMyobInvoiceCsv(
  estimate: Estimate,
  totals: QuoteTotals,
  workshop: WorkshopProfile
): string {
  const headers = [
    'Co./Last Name',
    'Addr 1 - Line 1',
    'Invoice #',
    'Date',
    'Customer PO',
    'Description',
    'Account #',
    'Amount',
    'Inc-Tax Amount',
    'Job',
    'Comment',
    'Tax Code',
    'GST Amount',
  ];

  const customer =
    estimate.header.insurance && estimate.header.insurance.toUpperCase() !== 'PRIVATE'
      ? estimate.header.insurance
      : estimate.header.owner || 'Private Smash Repair Client';
  const invNo = `INV-${estimate.header.estimateNo || 'DRAFT'}`;
  const invDate = estimate.header.quoteDate || new Date().toLocaleDateString('en-AU');
  const po = estimate.header.claimNo || estimate.header.regNo || '';
  const job = estimate.header.regNo || estimate.header.vin || '';
  const comment = `${workshop.businessName || 'AutoQuote AU'} · ${estimate.header.vehicle || ''}`.trim();

  const rows: Array<Array<string | number>> = [];
  const pushMyob = (desc: string, acct: string, exCents: number) => {
    if (exCents <= 0) return;
    const gstCents = Math.round(exCents * 0.1);
    const incCents = exCents + gstCents;
    rows.push([
      customer,
      estimate.header.ownerAddress || '',
      invNo,
      invDate,
      po,
      desc,
      acct,
      centsToAudDecimal(exCents),
      centsToAudDecimal(incCents),
      job,
      comment,
      'GST',
      centsToAudDecimal(gstCents),
    ]);
  };

  if (totals.rrCents > 0) pushMyob(`R&R Collision Labour (${estimate.rr.length} ops)`, '4-1100', totals.rrCents);
  if (totals.repairCents > 0) pushMyob(`Panel & Structural Repair Labour (${estimate.repair.length} ops)`, '4-1100', totals.repairCents);
  if (totals.paintCents > 0) pushMyob(`Refinish & 2K Paint Labour (${estimate.paint.length} ops)`, '4-1100', totals.paintCents);

  for (const part of estimate.parts) {
    const lineEx = Math.round(part.unitPriceCents * Math.max(1, part.qty) * (1 + part.markupBps / 10000));
    pushMyob(`${part.partNo || 'PART'} — ${part.description} [${part.supplyType}] (x${Math.max(1, part.qty)})`, '4-1200', lineEx);
  }

  for (const oth of estimate.other) {
    pushMyob(oth.description, '4-1300', oth.amountCents);
  }

  return [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

/**
 * Generates a universal DMS / iBodyshop / PartsCheck-compatible Line-Item Schedule CSV
 * for seamless import into workshop management & insurer assessment sheets.
 */
export function buildDmsScheduleCsv(estimate: Estimate, totals: QuoteTotals): string {
  const headers = [
    'EstimateNo',
    'VIN',
    'Rego',
    'Vehicle',
    'Section',
    'PartNoOrCode',
    'Description',
    'SupplyType',
    'Supplier',
    'QtyOrHours',
    'UnitExGstAUD',
    'MarkupPct',
    'LineExGstAUD',
  ];

  const rows: Array<Array<string | number>> = [];
  const estNo = estimate.header.estimateNo || 'DRAFT';
  const vin = estimate.header.vin || '';
  const rego = estimate.header.regNo || '';
  const veh = estimate.header.vehicle || '';

  const pushLab = (sec: string, list: Estimate['rr']) => {
    for (const item of list) {
      if (item.amountCents <= 0) continue;
      const hrs = item.hoursHundredths > 0 ? (item.hoursHundredths / 100).toFixed(2) : '1.00';
      const rate = item.rateCents > 0 ? centsToAudDecimal(item.rateCents) : centsToAudDecimal(item.amountCents);
      rows.push([estNo, vin, rego, veh, sec, sec, item.description, 'Labour', 'Workshop', hrs, rate, '0.00', centsToAudDecimal(item.amountCents)]);
    }
  };

  pushLab('R&R', estimate.rr);
  pushLab('REPAIR', estimate.repair);
  pushLab('PAINT', estimate.paint);

  for (const p of estimate.parts) {
    const qty = Math.max(1, p.qty);
    const lineEx = Math.round(p.unitPriceCents * qty * (1 + p.markupBps / 10000));
    rows.push([
      estNo,
      vin,
      rego,
      veh,
      'PARTS',
      p.partNo || 'STOCK',
      p.description,
      p.supplyType,
      p.supplier || 'AU Supplier',
      qty,
      centsToAudDecimal(p.unitPriceCents),
      (p.markupBps / 100).toFixed(2),
      centsToAudDecimal(lineEx),
    ]);
  }

  pushLab('SUBLET_OTHER', estimate.other);
  rows.push([estNo, vin, rego, veh, 'SUMMARY', 'TOTAL_EX_GST', 'Subtotal Ex-GST', '', '', 1, centsToAudDecimal(totals.exGstCents), '', centsToAudDecimal(totals.exGstCents)]);
  rows.push([estNo, vin, rego, veh, 'SUMMARY', 'GST_10', 'Australian GST 10%', '', '', 1, centsToAudDecimal(totals.gstCents), '', centsToAudDecimal(totals.gstCents)]);
  rows.push([estNo, vin, rego, veh, 'SUMMARY', 'GRAND_TOTAL', 'Grand Total Inc-GST', '', '', 1, centsToAudDecimal(totals.grandTotalCents), '', centsToAudDecimal(totals.grandTotalCents)]);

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
