import { extractText } from 'unpdf';

function parseMoneyToCents(str) {
  const cleaned = String(str || '').replace(/[$,\s]/g, '');
  const val = Number(cleaned);
  if (!Number.isFinite(val) || val < 0) return 0;
  return Math.round(val * 100);
}

function isOemCodeToken(tok) {
  const up = String(tok || '').trim().toUpperCase();
  if (up === 'STOCK' || up === 'SUNDRIES' || up === 'OEM') return true;
  if (/^(MI|TY|MZ|FD|HY|KI|SU|SB|HO|NI|VW|BM|MB|AU|IS|LD|MG)-[A-Z0-9]{4,}$/.test(up)) return true;
  if (up.length >= 6 && up.length <= 20 && /^[A-Z0-9-]+$/.test(up) && /[A-Z]/.test(up) && /\d/.test(up)) {
    return true;
  }
  return false;
}

/**
 * Parses any Australian Smash Repair PDF quote (QuotePlus, iBodyshop, Estimage, Crashzone,
 * Pakenham format, or generic workshop PDF) into structured header, labour, parts, and totals.
 */
export async function parseAustralianQuotePdf(uint8Bytes) {
  const extracted = await extractText(uint8Bytes, { mergePages: false });
  const pages = Array.isArray(extracted.text) ? extracted.text : [String(extracted.text || '')];
  const rawLines = pages
    .join('\n')
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const header = {
    shopName: rawLines[0] || '',
    shopAbn: '',
    estimateNo: '',
    quoteDate: '',
    owner: '',
    ownerAddress: '',
    vehicle: '',
    regNo: '',
    vin: '',
    colour: '',
    insurance: '',
    claimNo: '',
  };

  const rr = [];
  const repair = [];
  const paint = [];
  const parts = [];
  const other = [];

  let quotedExGstCents = 0;
  let quotedGstCents = 0;
  let quotedGrandTotalCents = 0;
  let section = 'HEADER';

  for (const line of rawLines) {
    // Header key-value detection (can appear before RR section)
    const abnM = line.match(/^ABN:\s*(.+)$/i);
    if (abnM) header.shopAbn = abnM[1].trim();
    const estM = line.match(/^(?:Estimate|Quote)\s*(?:No|Number|#):?\s*([A-Z0-9-]+)/i);
    if (estM && !header.estimateNo) header.estimateNo = estM[1].trim();
    const dateM = line.match(/^(?:Quote\s*)?Date:?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})/i);
    if (dateM && !header.quoteDate) header.quoteDate = dateM[1].trim();
    const ownerM = line.match(/^Owner\s+(.+)$/i);
    if (ownerM && !/^Owner\s+(Address|Email|Ph)/i.test(line) && !header.owner) {
      header.owner = ownerM[1].trim();
    }
    const addrM = line.match(/^Owner\s+Address\s+(.+)$/i);
    if (addrM) header.ownerAddress = addrM[1].trim();
    const vehM = line.match(/^Vehicle:?\s+(.+)$/i);
    if (vehM && !header.vehicle) header.vehicle = vehM[1].trim();
    const regM = line.match(/^Reg(?:\s*No|o)?:?\s+([A-Z0-9-]{3,10})$/i);
    if (regM && !header.regNo) header.regNo = regM[1].trim().toUpperCase();
    const vinM = line.match(/\bVIN:?\s*([A-HJ-NPR-Z0-9]{17})\b/i);
    if (vinM && !header.vin) header.vin = vinM[1].trim().toUpperCase();
    const colM = line.match(/^Colou?r:?\s+(.+)$/i);
    if (colM && !header.colour) header.colour = colM[1].trim();
    const insM = line.match(/^Insurance:?\s+(.+)$/i);
    if (insM && !/^Insurance\s+(ABN|Email)/i.test(line) && !header.insurance) {
      header.insurance = insM[1].trim();
    }
    const clmM = line.match(/^Claim\s*#?:?\s+(.+)$/i);
    if (clmM && !header.claimNo) header.claimNo = clmM[1].trim();

    // Summary totals
    const grandM = line.match(/^Grand\s*Total\s+\$?([\d,]+\.\d{2})$/i);
    if (grandM) {
      quotedGrandTotalCents = parseMoneyToCents(grandM[1]);
      continue;
    }
    const gstM = line.match(/^GST\s+\$?([\d,]+\.\d{2})$/i);
    if (gstM) {
      quotedGstCents = parseMoneyToCents(gstM[1]);
      continue;
    }
    const totM = line.match(/^Total\s+\$?([\d,]+\.\d{2})$/i);
    if (totM) {
      quotedExGstCents = parseMoneyToCents(totM[1]);
      continue;
    }

    // Section transitions
    if (/^R&?R\s*\$$/i.test(line) || /^Remove\s*&\s*Replace/i.test(line)) {
      section = 'RR';
      continue;
    }
    if (/^Repair\s*\$$/i.test(line)) {
      section = 'REPAIR';
      continue;
    }
    if (/^Paint\s*\$$/i.test(line)) {
      section = 'PAINT';
      continue;
    }
    if (/^Parts\s+Part\s*No/i.test(line) || /^Parts\s*\$$/i.test(line)) {
      section = 'PARTS';
      continue;
    }
    if (/^Other\s*\$$/i.test(line) || /^Sublet/i.test(line)) {
      section = 'OTHER';
      continue;
    }
    if (/^Sub\s*Total/i.test(line) || /^Total\s+Labour/i.test(line)) {
      continue;
    }

    // Parse section rows
    if (section === 'RR' || section === 'REPAIR' || section === 'PAINT' || section === 'OTHER') {
      const m = line.match(/^(.+?)\s+\$?([\d,]+\.\d{2})$/);
      if (m) {
        const desc = m[1].trim();
        const amountCents = parseMoneyToCents(m[2]);
        if (desc && amountCents > 0) {
          const item = { description: desc, amountCents };
          if (section === 'RR') rr.push(item);
          else if (section === 'REPAIR') repair.push(item);
          else if (section === 'PAINT') paint.push(item);
          else other.push(item);
        }
      }
      continue;
    }

    if (section === 'PARTS') {
      // Format A: DESC PARTNO QTY LINE_TOTAL (e.g. "REAR BUMPER BAR CENTRE PARKING SENSORS MI-8651A253WB 2 999.84")
      const mQty = line.match(/^(.+?)\s+([A-Z0-9-]{4,24})\s+(\d{1,2})\s+\$?([\d,]+\.\d{2})$/i);
      if (mQty && isOemCodeToken(mQty[2])) {
        const qty = Math.max(1, Number(mQty[3]));
        const lineTotalCents = parseMoneyToCents(mQty[4]);
        const unitPriceCents = Math.round(lineTotalCents / qty);
        const partNo = mQty[2].toUpperCase();
        parts.push({
          description: mQty[1].trim(),
          partNo,
          qty,
          unitPriceCents,
          lineTotalCents,
          supplyType: partNo === 'STOCK' ? 'Aftermarket' : 'OEM',
        });
        continue;
      }

      // Format B: DESC PARTNO LINE_TOTAL (e.g. "REAR BUMPER BAR COVER MI-6410F220 875.19")
      const mSingle = line.match(/^(.+?)\s+([A-Z0-9-]{4,24})\s+\$?([\d,]+\.\d{2})$/i);
      if (mSingle && isOemCodeToken(mSingle[2])) {
        const lineTotalCents = parseMoneyToCents(mSingle[3]);
        const partNo = mSingle[2].toUpperCase();
        parts.push({
          description: mSingle[1].trim(),
          partNo,
          qty: 1,
          unitPriceCents: lineTotalCents,
          lineTotalCents,
          supplyType: partNo === 'STOCK' ? 'Aftermarket' : 'OEM',
        });
        continue;
      }
    }
  }

  // Generic fallback for unstructured PDFs: scan every line for OEM Part No + AUD dollar amount
  if (parts.length === 0) {
    for (const line of rawLines) {
      if (/^(Sub\s*Total|Total|GST|Grand\s*Total)/i.test(line)) continue;
      const m = line.match(/^(.+?)\s+([A-Z]{2}-[A-Z0-9]{5,18}|[A-Z0-9]{7,16})\s+(?:(\d{1,2})\s+)?\$?([\d,]+\.\d{2})$/i);
      if (m && isOemCodeToken(m[2])) {
        const qty = m[3] ? Math.max(1, Number(m[3])) : 1;
        const lineTotalCents = parseMoneyToCents(m[4]);
        parts.push({
          description: m[1].trim(),
          partNo: m[2].toUpperCase(),
          qty,
          unitPriceCents: Math.round(lineTotalCents / qty),
          lineTotalCents,
          supplyType: 'OEM',
        });
      }
    }
  }

  return {
    totalPages: extracted.totalPages || pages.length,
    header,
    rr,
    repair,
    paint,
    parts,
    other,
    summary: {
      rrCount: rr.length,
      repairCount: repair.length,
      paintCount: paint.length,
      partsCount: parts.length,
      otherCount: other.length,
      partsQuotedTotalCents: parts.reduce((acc, p) => acc + p.lineTotalCents, 0),
      quotedExGstCents,
      quotedGstCents,
      quotedGrandTotalCents,
    },
  };
}
