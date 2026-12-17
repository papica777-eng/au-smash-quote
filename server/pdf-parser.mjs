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
  if (/^(MI|TY|MZ|FD|HY|KI|SU|SB|HO|NI|VW|BM|MB|AU|IS|LD|MG|GE|GW|BY|CH|HA)-[A-Z0-9]{4,}$/.test(up)) return true;
  if (up.length >= 6 && up.length <= 20 && /^[A-Z0-9-]+$/.test(up) && /[A-Z]/.test(up) && /\d/.test(up)) {
    return true;
  }
  return false;
}

const DEALER_AVAILABILITY_RE = /^(?:IN\s+STOCK|STOCK|EX\s+[A-Z0-9\s-]{2,40}|NOT\s+RETURN(?:ABLE)?|SPECIAL\s+ORDER.*|BACKORDER.*)$/i;

/**
 * Parses extracted lines from either:
 *   1. Australian Smash Repair Workshop PDFs (QuotePlus, iBodyshop, Estimage, Crashzone, Pakenham Estimate #107), OR
 *   2. Australian OEM Dealer / Capricorn / Pentana DMS Parts Quotes (e.g. Geely Berwick / Autosports #300468A).
 */
export function parseAustralianQuoteLines(rawLinesInput, totalPages = 1) {
  const rawLines = (Array.isArray(rawLinesInput) ? rawLinesInput : [])
    .map((l) => String(l || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const header = {
    shopName: rawLines[0] && !/^(?:VehID#|VIN\b|EX\s)/i.test(rawLines[0]) ? rawLines[0] : '',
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
    supplierType: '',
    capricornMember: false,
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
  let isDealerQuote = false;
  let lastDealerPart = null;

  for (let idx = 0; idx < rawLines.length; idx++) {
    const line = rawLines[idx];

    if (/Capricorn\s+(?:Member|Preferred\s+Supplier)/i.test(line)) {
      header.capricornMember = true;
      if (/Preferred\s+Supplier/i.test(line)) {
        header.supplierType = 'Capricorn Preferred Supplier';
      }
    }

    // Standalone Customer / Capricorn Member block (e.g. "Pakenham Mechanical & Smash Repairs" above "Capricorn Member")
    if (/^Capricorn\s+Member$/i.test(line) && idx > 0 && !header.owner) {
      const prevCust = rawLines[idx - 1];
      if (prevCust && !/^(?:Customer|Note|Please sign)/i.test(prevCust)) {
        header.owner = prevCust;
      }
      const nextAddr = [rawLines[idx + 1], rawLines[idx + 2]]
        .filter((s) => s && !/^(?:\*{2,}|Customer|Deliver|Specials|Page\s+\d)/i.test(s) && /\d/.test(s))
        .join(', ');
      if (nextAddr && !header.ownerAddress) header.ownerAddress = nextAddr;
    }

    // Header key-value detection (supports both workshop and Pentana/Capricorn dealer formats)
    const abnM = line.match(/\bABN:?\s*(\d{2}\s*\d{3}\s*\d{3}\s*\d{3})\b/i) || line.match(/^ABN:\s*(.+)$/i);
    if (abnM && !header.shopAbn) header.shopAbn = abnM[1].trim();

    const estM = line.match(/^(?:Estimate|Quote|Inv(?:oice)?)\s*(?:No\.?|Number|#):?\s*([A-Z0-9-]{2,20})/i);
    if (estM && !header.estimateNo) header.estimateNo = estM[1].trim();
    if (!header.estimateNo && /^\*\*QUOTE\*\*$/i.test(line)) {
      const nextInv = (rawLines[idx + 1] || '').trim();
      if (/^[0-9]{4,8}[A-Z]{0,2}$/.test(nextInv)) header.estimateNo = nextInv;
    }

    const dateM =
      line.match(/^(?:Quote\s*)?Date:?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})/i) ||
      line.match(/(?:^|\b|\d{2}:\d{2})(\d{2}\s+(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s+\d{4})\b/i) ||
      line.match(/\b(\d{1,2}\s+(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s+\d{4})\b/i);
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

    const vinM = line.match(/\b(?:VIN|VehID#?)\s*[:#-]*\s*([A-HJ-NPR-Z0-9]{17})\b/i);
    if (vinM && !header.vin) header.vin = vinM[1].trim().toUpperCase();

    const colM = line.match(/^Colou?r:?\s+(.+)$/i);
    if (colM && !header.colour) header.colour = colM[1].trim();
    const insM = line.match(/^Insurance:?\s+(.+)$/i);
    if (insM && !/^Insurance\s+(ABN|Email)/i.test(line) && !header.insurance) {
      header.insurance = insM[1].trim();
    }
    const clmM = line.match(/^Claim\s*#?:?\s+(.+)$/i);
    if (clmM && !header.claimNo) header.claimNo = clmM[1].trim();

    // Pentana / Capricorn Dealer Quote tabular part line (3 qty cols: Ordered B.O. Supplied)
    const dealer3M = line.match(
      /^(\d{1,3})\s+([A-Z0-9]{3,10})\s+([A-Z]{2}-[A-Z0-9-]{4,22}|[A-Z0-9-]{6,22})\s+(.+?)\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s+\$?([\d,]+\.\d{2})\s+\$?([\d,]+\.\d{2})\s+(?:[0-9A-Z]{1,3}\s+)?\$?([\d,]+\.\d{2})$/i
    );
    if (dealer3M && isOemCodeToken(dealer3M[3])) {
      isDealerQuote = true;
      const qty = Math.max(1, Number(dealer3M[5]));
      const backorderQty = Number(dealer3M[6]);
      const suppliedQty = Number(dealer3M[7]);
      const unitListCents = parseMoneyToCents(dealer3M[8]);
      const unitPriceCents = parseMoneyToCents(dealer3M[9]);
      const lineTotalCents = parseMoneyToCents(dealer3M[10]);
      const partObj = {
        lineNo: Number(dealer3M[1]),
        location: dealer3M[2].toUpperCase(),
        partNo: dealer3M[3].toUpperCase(),
        description: dealer3M[4].trim(),
        qty,
        backorderQty,
        suppliedQty,
        unitListCents,
        unitPriceCents,
        tradeMarginCents: Math.max(0, (unitListCents - unitPriceCents) * qty),
        lineTotalCents,
        supplyType: 'OEM',
        availabilityNote: '',
      };
      parts.push(partObj);
      lastDealerPart = partObj;
      continue;
    }

    // Pentana / Capricorn Dealer Quote tabular part line (2 qty cols when B.O. is blank on stocked items)
    const dealer2M = line.match(
      /^(\d{1,3})\s+([A-Z0-9]{3,10})\s+([A-Z]{2}-[A-Z0-9-]{4,22}|[A-Z0-9-]{6,22})\s+(.+?)\s+(\d{1,3})\s+(\d{1,3})\s+\$?([\d,]+\.\d{2})\s+\$?([\d,]+\.\d{2})\s+(?:[0-9A-Z]{1,3}\s+)?\$?([\d,]+\.\d{2})$/i
    );
    if (dealer2M && isOemCodeToken(dealer2M[3])) {
      isDealerQuote = true;
      const qty = Math.max(1, Number(dealer2M[5]));
      const suppliedQty = Number(dealer2M[6]);
      const unitListCents = parseMoneyToCents(dealer2M[7]);
      const unitPriceCents = parseMoneyToCents(dealer2M[8]);
      const lineTotalCents = parseMoneyToCents(dealer2M[9]);
      const partObj = {
        lineNo: Number(dealer2M[1]),
        location: dealer2M[2].toUpperCase(),
        partNo: dealer2M[3].toUpperCase(),
        description: dealer2M[4].trim(),
        qty,
        backorderQty: Math.max(0, qty - suppliedQty),
        suppliedQty,
        unitListCents,
        unitPriceCents,
        tradeMarginCents: Math.max(0, (unitListCents - unitPriceCents) * qty),
        lineTotalCents,
        supplyType: 'OEM',
        availabilityNote: '',
      };
      parts.push(partObj);
      lastDealerPart = partObj;
      continue;
    }

    // Attach availability/ETA notes (e.g. STOCK, EX CHINA NO ETA, EX GEELY AUST SPECIAL ORDER PART)
    // Preserve lastDealerPart across multi-page Pentana footer/header chrome until totals appear.
    if (lastDealerPart && DEALER_AVAILABILITY_RE.test(line)) {
      lastDealerPart.availabilityNote = lastDealerPart.availabilityNote
        ? `${lastDealerPart.availabilityNote} · ${line}`
        : line;
      continue;
    } else if (lastDealerPart && /^(?:Sub-?Total|Total\b|Grand\s*Total|\$?[\d,]+\.\d{2}\s+\$?[\d,]+\.\d{2})/i.test(line)) {
      lastDealerPart = null;
    }

    // Dealer 3-column summary line: "3150.44 315.04 3465.48" followed by "Sub-Total GST AMT TOTAL"
    const tripleTotalsM = line.match(/^\$?([\d,]+\.\d{2})\s+\$?([\d,]+\.\d{2})\s+\$?([\d,]+\.\d{2})$/);
    if (tripleTotalsM) {
      const nextLine = rawLines[idx + 1] || '';
      const prevLine = rawLines[idx - 1] || '';
      if (/Sub-?Total.*GST.*TOTAL/i.test(nextLine) || /Sub-?Total.*GST.*TOTAL/i.test(prevLine)) {
        quotedExGstCents = parseMoneyToCents(tripleTotalsM[1]);
        quotedGstCents = parseMoneyToCents(tripleTotalsM[2]);
        quotedGrandTotalCents = parseMoneyToCents(tripleTotalsM[3]);
        continue;
      }
    }

    // Summary totals
    const grandM = line.match(/^Grand\s*Total\s+\$?([\d,]+\.\d{2})$/i);
    if (grandM) {
      quotedGrandTotalCents = parseMoneyToCents(grandM[1]);
      continue;
    }
    const gstM = line.match(/^GST(?:\s*AMT)?\s+\$?([\d,]+\.\d{2})$/i);
    if (gstM) {
      quotedGstCents = parseMoneyToCents(gstM[1]);
      continue;
    }
    const subM = line.match(/^Sub-?Total\s+\$?([\d,]+\.\d{2})$/i);
    if (subM) {
      quotedExGstCents = parseMoneyToCents(subM[1]);
      continue;
    }
    const totM = line.match(/^Total\s+\$?([\d,]+\.\d{2})$/i);
    if (totM) {
      if (isDealerQuote && quotedExGstCents > 0) {
        quotedGrandTotalCents = parseMoneyToCents(totM[1]);
      } else {
        quotedExGstCents = parseMoneyToCents(totM[1]);
      }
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

  if (!header.shopName) {
    if (header.supplierType) {
      header.shopName = header.vin.startsWith('L6T')
        ? 'Geely Authorized Parts Supplier (Capricorn Preferred)'
        : header.supplierType;
    } else if (rawLines[0]) {
      header.shopName = rawLines[0];
    }
  }

  const partsQuotedTotalCents = parts.reduce((acc, p) => acc + p.lineTotalCents, 0);
  const partsListTotalCents = parts.reduce(
    (acc, p) => acc + (p.unitListCents ? p.unitListCents * p.qty : p.lineTotalCents),
    0
  );
  const tradeSavingsCents = Math.max(0, partsListTotalCents - partsQuotedTotalCents);
  const backorderCount = parts.filter((p) => (p.backorderQty || 0) > 0).length;

  return {
    totalPages,
    documentType: isDealerQuote ? 'DEALER_PARTS_QUOTE' : 'WORKSHOP_ESTIMATE',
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
      partsQuotedTotalCents,
      partsListTotalCents,
      tradeSavingsCents,
      backorderCount,
      quotedExGstCents,
      quotedGstCents,
      quotedGrandTotalCents,
    },
  };
}

/**
 * Parses any Australian Smash Repair PDF quote (QuotePlus, iBodyshop, Estimage, Crashzone,
 * Pakenham format, or Australian OEM Dealer / Capricorn / Pentana DMS supplier quotes)
 * into structured header, labour, parts, and totals.
 */
export async function parseAustralianQuotePdf(uint8Bytes) {
  const extracted = await extractText(uint8Bytes, { mergePages: false });
  const pages = Array.isArray(extracted.text) ? extracted.text : [String(extracted.text || '')];
  const rawLines = pages
    .join('\n')
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return parseAustralianQuoteLines(rawLines, extracted.totalPages || pages.length);
}
