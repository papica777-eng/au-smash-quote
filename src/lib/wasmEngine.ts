import type { Estimate, QuoteTotals } from './types';

export interface SmashWasmEngine {
  calcPartLineCents: (unitCents: number, qty: number) => number;
  calcMarkupCents: (baseCents: number, markupBps: number) => number;
  calcLabourLineCents: (hoursHundredths: number, rateCents: number) => number;
  calcAuGstExCents: (exGstCents: number) => number;
  calcAuGstIncCents: (incGstCents: number) => number;
  calcQuoteExGstCents: (
    rrCents: number,
    repairCents: number,
    paintCents: number,
    partsCents: number,
    partsMarkupCents: number,
    otherCents: number
  ) => number;
  calcQuoteGrandTotalCents: (
    rrCents: number,
    repairCents: number,
    paintCents: number,
    partsCents: number,
    partsMarkupCents: number,
    otherCents: number
  ) => number;
  calcNetInsurerCents: (grandTotalCents: number, excessCents: number) => number;
  evalWriteoffRatioBps: (grandTotalCents: number, pabvCents: number) => number;
  evalInsurerWriteoffStatus: (grandTotalCents: number, pabvCents: number, thresholdBps: number) => 0 | 1 | 2;
  evalPriceVarianceBps: (quotedCents: number, benchmarkCents: number) => number;
  validateAbnAto: (abn: string) => boolean;
  validateVinIso3779: (vin: string) => 0 | 1 | 2;
  analyzeDamagePixelsScharr: (
    rgba: Uint8ClampedArray | Uint8Array,
    width: number,
    height: number
  ) => {
    severityScore: number;
    creasePct: number;
    severityTier: 0 | 1 | 2;
    heatmapRgba: Uint8ClampedArray;
  };
  fnv1aQuoteHashHex: (payload: string) => string;
  isWasmActive: boolean;
}

function fbCalcPartLineCents(unitCents: number, qty: number): number {
  if (unitCents <= 0 || qty <= 0) return 0;
  return Math.trunc(unitCents) * Math.trunc(qty);
}

function fbCalcMarkupCents(baseCents: number, markupBps: number): number {
  if (baseCents <= 0 || markupBps <= 0) return 0;
  return Math.floor((Math.trunc(baseCents) * Math.trunc(markupBps) + 5000) / 10000);
}

function fbCalcLabourLineCents(hoursHundredths: number, rateCents: number): number {
  if (hoursHundredths <= 0 || rateCents <= 0) return 0;
  return Math.floor((Math.trunc(hoursHundredths) * Math.trunc(rateCents) + 50) / 100);
}

function fbCalcAuGstExCents(exGstCents: number): number {
  if (exGstCents <= 0) return 0;
  return Math.floor((Math.trunc(exGstCents) + 5) / 10);
}

function fbCalcAuGstIncCents(incGstCents: number): number {
  if (incGstCents <= 0) return 0;
  return Math.floor((Math.trunc(incGstCents) + 5) / 11);
}

function fbCalcQuoteExGstCents(
  rrCents: number,
  repairCents: number,
  paintCents: number,
  partsCents: number,
  partsMarkupCents: number,
  otherCents: number
): number {
  return (
    Math.max(0, Math.trunc(rrCents)) +
    Math.max(0, Math.trunc(repairCents)) +
    Math.max(0, Math.trunc(paintCents)) +
    Math.max(0, Math.trunc(partsCents)) +
    Math.max(0, Math.trunc(partsMarkupCents)) +
    Math.max(0, Math.trunc(otherCents))
  );
}

function fbCalcQuoteGrandTotalCents(
  rrCents: number,
  repairCents: number,
  paintCents: number,
  partsCents: number,
  partsMarkupCents: number,
  otherCents: number
): number {
  const ex = fbCalcQuoteExGstCents(
    rrCents,
    repairCents,
    paintCents,
    partsCents,
    partsMarkupCents,
    otherCents
  );
  return ex + fbCalcAuGstExCents(ex);
}

function fbCalcNetInsurerCents(grandTotalCents: number, excessCents: number): number {
  return Math.max(0, Math.max(0, Math.trunc(grandTotalCents)) - Math.max(0, Math.trunc(excessCents)));
}

function fbEvalWriteoffRatioBps(grandTotalCents: number, pabvCents: number): number {
  if (grandTotalCents <= 0 || pabvCents <= 0) return 0;
  return Math.round((Math.trunc(grandTotalCents) * 10000) / Math.trunc(pabvCents));
}

function fbEvalInsurerWriteoffStatus(
  grandTotalCents: number,
  pabvCents: number,
  thresholdBps: number
): 0 | 1 | 2 {
  if (pabvCents <= 0 || thresholdBps <= 0) return 0;
  const ratio = fbEvalWriteoffRatioBps(grandTotalCents, pabvCents);
  if (ratio >= thresholdBps) return 2;
  if (ratio >= Math.max(0, thresholdBps - 1000)) return 1;
  return 0;
}

function fbEvalPriceVarianceBps(quotedCents: number, benchmarkCents: number): number {
  if (quotedCents <= 0 || benchmarkCents <= 0) return 0;
  return Math.round(((Math.trunc(quotedCents) - Math.trunc(benchmarkCents)) * 10000) / Math.trunc(benchmarkCents));
}

function fbValidateAbnAto(abn: string): boolean {
  const digits = String(abn || '').replace(/[\s-]/g, '');
  if (!/^\d{11}$/.test(digits) || digits[0] === '0') return false;
  const weights = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  let sum = (Number(digits[0]) - 1) * weights[0];
  for (let i = 1; i < 11; i++) {
    sum += Number(digits[i]) * weights[i];
  }
  return sum % 89 === 0;
}

const VIN_MAP: Record<string, number> = {
  '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9,
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
  J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
const VIN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

function fbValidateVinIso3779(vin: string): 0 | 1 | 2 {
  const clean = vin.trim().toUpperCase();
  if (clean.length !== 17) return 0;
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const val = VIN_MAP[clean[i]];
    if (val === undefined) return 0;
    sum += val * VIN_WEIGHTS[i];
  }
  const rem = sum % 11;
  const expected = rem === 10 ? 'X' : String(rem);
  return clean[8] === expected ? 2 : 1;
}

function fbAnalyzeDamagePixelsScharr(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
) {
  const w = Math.max(0, Math.trunc(width));
  const h = Math.max(0, Math.trunc(height));
  const total = w * h;
  const heatmapRgba = new Uint8ClampedArray(total * 4);
  if (w < 4 || h < 4 || rgba.length < total * 4) {
    return { severityScore: 0, creasePct: 0, severityTier: 0 as 0 | 1 | 2, heatmapRgba };
  }
  const lum = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const b = i * 4;
    lum[i] = 0.2126 * (rgba[b] / 255) + 0.7152 * (rgba[b + 1] / 255) + 0.0722 * (rgba[b + 2] / 255);
  }
  const grad = new Float32Array(total);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const gx =
        (-3 * lum[(y - 1) * w + (x - 1)] + 3 * lum[(y - 1) * w + (x + 1)] -
          10 * lum[y * w + (x - 1)] + 10 * lum[y * w + (x + 1)] -
          3 * lum[(y + 1) * w + (x - 1)] + 3 * lum[(y + 1) * w + (x + 1)]) / 32;
      const gy =
        (-3 * lum[(y - 1) * w + (x - 1)] - 10 * lum[(y - 1) * w + x] - 3 * lum[(y - 1) * w + (x + 1)] +
          3 * lum[(y + 1) * w + (x - 1)] + 10 * lum[(y + 1) * w + x] + 3 * lum[(y + 1) * w + (x + 1)]) / 32;
      grad[y * w + x] = Math.hypot(gx, gy);
    }
  }
  let highCrease = 0;
  let energySum = 0;
  const interior = Math.max(1, (w - 2) * (h - 2));
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const g = grad[idx];
      const avgN = (grad[idx - 1] + grad[idx + 1] + grad[idx - w] + grad[idx + w]) * 0.25;
      const spike = Math.abs(g - avgN) + g * 0.65;
      energySum += Math.min(1, spike);
      if (spike > 0.145) highCrease++;
    }
  }
  for (let i = 0; i < total; i++) {
    const b = i * 4;
    const intensity = Math.min(1, Math.max(0, grad[i] * 3.8));
    if (intensity > 0.48) {
      heatmapRgba[b] = 220; heatmapRgba[b + 1] = Math.trunc(60 * (1 - intensity)); heatmapRgba[b + 2] = 38; heatmapRgba[b + 3] = Math.trunc(185 * intensity);
    } else if (intensity > 0.22) {
      heatmapRgba[b] = 245; heatmapRgba[b + 1] = 158; heatmapRgba[b + 2] = 11; heatmapRgba[b + 3] = Math.trunc(120 * intensity);
    } else {
      heatmapRgba[b] = 15; heatmapRgba[b + 1] = 118; heatmapRgba[b + 2] = 110; heatmapRgba[b + 3] = 24;
    }
  }
  const creaseBps = Math.round((highCrease / interior) * 10000);
  const severityScore = Math.min(10000, Math.round((energySum / interior) * 10000 * 2.4 + creaseBps * 0.65));
  const severityTier = (severityScore >= 3400 || creaseBps >= 2200 ? 2 : severityScore >= 1650 || creaseBps >= 900 ? 1 : 0) as 0 | 1 | 2;
  return { severityScore, creasePct: Number((creaseBps / 100).toFixed(1)), severityTier, heatmapRgba };
}

function fbFnv1aQuoteHashHex(payload: string): string {
  const bytes = new TextEncoder().encode(payload);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x00000100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (const b of bytes) {
    hash ^= BigInt(b);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0').toUpperCase();
}

export const fallbackEngine: SmashWasmEngine = {
  calcPartLineCents: fbCalcPartLineCents,
  calcMarkupCents: fbCalcMarkupCents,
  calcLabourLineCents: fbCalcLabourLineCents,
  calcAuGstExCents: fbCalcAuGstExCents,
  calcAuGstIncCents: fbCalcAuGstIncCents,
  calcQuoteExGstCents: fbCalcQuoteExGstCents,
  calcQuoteGrandTotalCents: fbCalcQuoteGrandTotalCents,
  calcNetInsurerCents: fbCalcNetInsurerCents,
  evalWriteoffRatioBps: fbEvalWriteoffRatioBps,
  evalInsurerWriteoffStatus: fbEvalInsurerWriteoffStatus,
  evalPriceVarianceBps: fbEvalPriceVarianceBps,
  validateAbnAto: fbValidateAbnAto,
  validateVinIso3779: fbValidateVinIso3779,
  analyzeDamagePixelsScharr: fbAnalyzeDamagePixelsScharr,
  fnv1aQuoteHashHex: fbFnv1aQuoteHashHex,
  isWasmActive: false,
};

let cachedPromise: Promise<SmashWasmEngine> | null = null;

function resolveWasmUrl(): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
  return `${base}/wasm/smash_quote_engine.wasm`;
}

export function loadSmashWasm(): Promise<SmashWasmEngine> {
  if (typeof window === 'undefined' || typeof WebAssembly === 'undefined') {
    return Promise.resolve(fallbackEngine);
  }
  if (cachedPromise) return cachedPromise;

  cachedPromise = (async () => {
    try {
      const url = resolveWasmUrl();
      let instance: WebAssembly.Instance;
      if (typeof WebAssembly.instantiateStreaming === 'function') {
        try {
          const res = await WebAssembly.instantiateStreaming(fetch(url));
          instance = res.instance;
        } catch {
          const resp = await fetch(url);
          if (!resp.ok) return fallbackEngine;
          const buf = await resp.arrayBuffer();
          const res = await WebAssembly.instantiate(buf);
          instance = res.instance;
        }
      } else {
        const resp = await fetch(url);
        if (!resp.ok) return fallbackEngine;
        const buf = await resp.arrayBuffer();
        const res = await WebAssembly.instantiate(buf);
        instance = res.instance;
      }

      const ex = instance.exports as Record<string, unknown>;
      const memory = ex.memory as WebAssembly.Memory | undefined;
      if (
        !memory ||
        typeof ex.alloc !== 'function' ||
        typeof ex.dealloc !== 'function' ||
        typeof ex.calc_part_line_cents !== 'function' ||
        typeof ex.calc_markup_cents !== 'function' ||
        typeof ex.calc_labour_line_cents !== 'function' ||
        typeof ex.calc_au_gst_ex_cents !== 'function' ||
        typeof ex.calc_au_gst_inc_cents !== 'function' ||
        typeof ex.calc_quote_ex_gst_cents !== 'function' ||
        typeof ex.calc_quote_grand_total_cents !== 'function' ||
        typeof ex.calc_net_insurer_cents !== 'function' ||
        typeof ex.validate_vin_iso3779 !== 'function' ||
        typeof ex.fnv1a_quote_hash !== 'function'
      ) {
        return fallbackEngine;
      }

      const encoder = new TextEncoder();
      const allocFn = ex.alloc as (len: number) => number;
      const deallocFn = ex.dealloc as (ptr: number, len: number) => void;
      const withUtf8 = <T>(text: string, cb: (ptr: number, len: number) => T): T => {
        const encoded = encoder.encode(text);
        if (encoded.length === 0) return cb(0, 0);
        const ptr = allocFn(encoded.length);
        try {
          new Uint8Array(memory.buffer, ptr, encoded.length).set(encoded);
          return cb(ptr, encoded.length);
        } finally {
          deallocFn(ptr, encoded.length);
        }
      };

      return {
        calcPartLineCents: (u, q) =>
          Number((ex.calc_part_line_cents as Function)(BigInt(Math.max(0, Math.trunc(u))), Math.max(0, Math.trunc(q)))),
        calcMarkupCents: (b, bps) =>
          Number((ex.calc_markup_cents as Function)(BigInt(Math.max(0, Math.trunc(b))), Math.max(0, Math.trunc(bps)))),
        calcLabourLineCents: (h, r) =>
          Number((ex.calc_labour_line_cents as Function)(Math.max(0, Math.trunc(h)), BigInt(Math.max(0, Math.trunc(r))))),
        calcAuGstExCents: (g) =>
          Number((ex.calc_au_gst_ex_cents as Function)(BigInt(Math.max(0, Math.trunc(g))))),
        calcAuGstIncCents: (g) =>
          Number((ex.calc_au_gst_inc_cents as Function)(BigInt(Math.max(0, Math.trunc(g))))),
        calcQuoteExGstCents: (rr, rep, pnt, prt, mk, oth) =>
          Number(
            (ex.calc_quote_ex_gst_cents as Function)(
              BigInt(Math.max(0, Math.trunc(rr))),
              BigInt(Math.max(0, Math.trunc(rep))),
              BigInt(Math.max(0, Math.trunc(pnt))),
              BigInt(Math.max(0, Math.trunc(prt))),
              BigInt(Math.max(0, Math.trunc(mk))),
              BigInt(Math.max(0, Math.trunc(oth)))
            )
          ),
        calcQuoteGrandTotalCents: (rr, rep, pnt, prt, mk, oth) =>
          Number(
            (ex.calc_quote_grand_total_cents as Function)(
              BigInt(Math.max(0, Math.trunc(rr))),
              BigInt(Math.max(0, Math.trunc(rep))),
              BigInt(Math.max(0, Math.trunc(pnt))),
              BigInt(Math.max(0, Math.trunc(prt))),
              BigInt(Math.max(0, Math.trunc(mk))),
              BigInt(Math.max(0, Math.trunc(oth)))
            )
          ),
        calcNetInsurerCents: (gt, excess) =>
          Number((ex.calc_net_insurer_cents as Function)(BigInt(Math.max(0, Math.trunc(gt))), BigInt(Math.max(0, Math.trunc(excess))))),
        evalWriteoffRatioBps: (gt, pabv) =>
          typeof ex.eval_writeoff_ratio_bps === 'function'
            ? Number((ex.eval_writeoff_ratio_bps as Function)(BigInt(Math.max(0, Math.trunc(gt))), BigInt(Math.max(0, Math.trunc(pabv)))))
            : fbEvalWriteoffRatioBps(gt, pabv),
        evalInsurerWriteoffStatus: (gt, pabv, thresh) =>
          (typeof ex.eval_insurer_writeoff_status === 'function'
            ? Number((ex.eval_insurer_writeoff_status as Function)(BigInt(Math.max(0, Math.trunc(gt))), BigInt(Math.max(0, Math.trunc(pabv))), Math.max(0, Math.trunc(thresh))))
            : fbEvalInsurerWriteoffStatus(gt, pabv, thresh)) as 0 | 1 | 2,
        evalPriceVarianceBps: (q, b) =>
          typeof ex.eval_price_variance_bps === 'function'
            ? Number((ex.eval_price_variance_bps as Function)(BigInt(Math.max(0, Math.trunc(q))), BigInt(Math.max(0, Math.trunc(b)))))
            : fbEvalPriceVarianceBps(q, b),
        validateAbnAto: (abn) => {
          const clean = String(abn || '').trim();
          if (typeof ex.validate_abn_ato_mod89 !== 'function') return fbValidateAbnAto(clean);
          return withUtf8(clean, (ptr, len) => (ex.validate_abn_ato_mod89 as Function)(ptr, len)) === 1;
        },
        validateVinIso3779: (vin) => {
          const clean = vin.trim().toUpperCase();
          return withUtf8(clean, (ptr, len) => (ex.validate_vin_iso3779 as Function)(ptr, len)) as 0 | 1 | 2;
        },
        analyzeDamagePixelsScharr: (rgba, width, height) => {
          if (typeof ex.analyze_damage_pixels_scharr !== 'function') {
            return fbAnalyzeDamagePixelsScharr(rgba, width, height);
          }
          const byteLen = width * height * 4;
          const inPtr = allocFn(byteLen);
          const outPtr = allocFn(byteLen);
          try {
            new Uint8Array(memory.buffer, inPtr, byteLen).set(rgba.subarray(0, byteLen));
            const packed = (ex.analyze_damage_pixels_scharr as Function)(inPtr, width, height, outPtr) as bigint;
            const heatmapRgba = new Uint8ClampedArray(byteLen);
            heatmapRgba.set(new Uint8Array(memory.buffer, outPtr, byteLen));
            const severityScore = Number(packed & 0xFFFFn);
            const creaseBps = Number((packed >> 16n) & 0xFFFFn);
            const severityTier = Number((packed >> 32n) & 0xFFn) as 0 | 1 | 2;
            return {
              severityScore,
              creasePct: Number((creaseBps / 100).toFixed(1)),
              severityTier,
              heatmapRgba,
            };
          } finally {
            deallocFn(inPtr, byteLen);
            deallocFn(outPtr, byteLen);
          }
        },
        fnv1aQuoteHashHex: (payload) => {
          const big = withUtf8(payload, (ptr, len) => (ex.fnv1a_quote_hash as Function)(ptr, len) as bigint);
          const unsigned = BigInt.asUintN(64, big);
          return unsigned.toString(16).padStart(16, '0').toUpperCase();
        },
        isWasmActive: true,
      };
    } catch {
      return fallbackEngine;
    }
  })();

  return cachedPromise;
}

export function computeEstimateTotals(estimate: Estimate, engine: SmashWasmEngine): QuoteTotals {
  let rrCents = 0;
  let repairCents = 0;
  let paintCents = 0;
  let otherCents = 0;
  let totalLabourHoursHundredths = 0;

  for (const item of estimate.rr) {
    rrCents += Math.max(0, Math.trunc(item.amountCents));
    totalLabourHoursHundredths += Math.max(0, Math.trunc(item.hoursHundredths));
  }
  for (const item of estimate.repair) {
    repairCents += Math.max(0, Math.trunc(item.amountCents));
    totalLabourHoursHundredths += Math.max(0, Math.trunc(item.hoursHundredths));
  }
  for (const item of estimate.paint) {
    paintCents += Math.max(0, Math.trunc(item.amountCents));
    totalLabourHoursHundredths += Math.max(0, Math.trunc(item.hoursHundredths));
  }
  for (const item of estimate.other) {
    otherCents += Math.max(0, Math.trunc(item.amountCents));
  }

  let partsBaseCents = 0;
  let partsMarkupCents = 0;
  for (const part of estimate.parts) {
    const lineBase = engine.calcPartLineCents(part.unitPriceCents, part.qty);
    const lineMarkup = engine.calcMarkupCents(lineBase, part.markupBps);
    partsBaseCents += lineBase;
    partsMarkupCents += lineMarkup;
  }

  const totalLabourCents = rrCents + repairCents + paintCents;
  const partsWithMarkupCents = partsBaseCents + partsMarkupCents;
  const exGstCents = engine.calcQuoteExGstCents(
    rrCents,
    repairCents,
    paintCents,
    partsBaseCents,
    partsMarkupCents,
    otherCents
  );
  const gstCents = engine.calcAuGstExCents(exGstCents);
  const grandTotalCents = engine.calcQuoteGrandTotalCents(
    rrCents,
    repairCents,
    paintCents,
    partsBaseCents,
    partsMarkupCents,
    otherCents
  );
  const excessCents = Math.max(0, Math.trunc(estimate.header.excessCents || 0));
  const netInsurerCents = engine.calcNetInsurerCents(grandTotalCents, excessCents);

  const canonical = [
    estimate.header.estimateNo,
    estimate.header.vin.trim().toUpperCase(),
    estimate.header.regNo.trim().toUpperCase(),
    rrCents,
    repairCents,
    paintCents,
    partsBaseCents,
    partsMarkupCents,
    otherCents,
    grandTotalCents,
  ].join('|');

  return {
    rrCents,
    repairCents,
    paintCents,
    totalLabourHoursHundredths,
    totalLabourCents,
    partsBaseCents,
    partsMarkupCents,
    partsWithMarkupCents,
    otherCents,
    exGstCents,
    gstCents,
    grandTotalCents,
    excessCents,
    netInsurerCents,
    integrityHashHex: engine.fnv1aQuoteHashHex(canonical),
  };
}

export function formatAud(cents: number, includeSymbol = true): string {
  const safe = Number.isFinite(cents) ? Math.trunc(cents) : 0;
  const neg = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const dollars = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  const formatted = `${dollars.toLocaleString('en-AU')}.${rem}`;
  return includeSymbol ? `${neg}$${formatted}` : `${neg}${formatted}`;
}

export function formatPlainAud(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.trunc(cents) : 0;
  const neg = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const dollars = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${neg}${dollars}.${rem}`;
}

export function parseDollarsToCents(raw: string | number): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.round(raw * 100) : 0;
  }
  const cleaned = raw.replace(/[^0-9.-]/g, '').trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.max(0, Math.round(num * 100)) : 0;
}

export function formatHours(hoursHundredths: number): string {
  const safe = Math.max(0, Math.trunc(hoursHundredths || 0));
  return (safe / 100).toFixed(2);
}

const WMI_PREFIXES: Record<string, { make: string; origin: string }> = {
  JMF: { make: 'Mitsubishi', origin: 'Japan (AU Export)' },
  JMB: { make: 'Mitsubishi', origin: 'Japan' },
  MMB: { make: 'Mitsubishi', origin: 'Thailand' },
  JTE: { make: 'Toyota', origin: 'Japan' },
  JTD: { make: 'Toyota', origin: 'Japan' },
  MR0: { make: 'Toyota', origin: 'Thailand (Hilux/Fortuner)' },
  MRO: { make: 'Toyota', origin: 'Thailand' },
  '6T1': { make: 'Toyota', origin: 'Australia' },
  JM0: { make: 'Mazda', origin: 'Japan (AU Export)' },
  MM0: { make: 'Mazda', origin: 'Thailand' },
  MPB: { make: 'Ford', origin: 'Thailand (Ranger/Everest)' },
  MNA: { make: 'Ford', origin: 'Thailand' },
  '6FP': { make: 'Ford', origin: 'Australia' },
  KMH: { make: 'Hyundai', origin: 'South Korea' },
  KNA: { make: 'Kia', origin: 'South Korea' },
  JF1: { make: 'Subaru', origin: 'Japan' },
  JF2: { make: 'Subaru', origin: 'Japan' },
  JN1: { make: 'Nissan', origin: 'Japan' },
  MNT: { make: 'Nissan', origin: 'Thailand' },
  WBA: { make: 'BMW', origin: 'Germany' },
  WDD: { make: 'Mercedes-Benz', origin: 'Germany' },
  WVW: { make: 'Volkswagen', origin: 'Germany' },
  WAU: { make: 'Audi', origin: 'Germany' },
  LRW: { make: 'Tesla', origin: 'China (AU Delivery)' },
  LSG: { make: 'MG / SAIC', origin: 'China' },
  LGW: { make: 'GWM / Haval', origin: 'China' },
  LC0: { make: 'BYD', origin: 'China' },
};

const VIN_YEAR_CODE: Record<string, string> = {
  G: '2016', H: '2017', J: '2018', K: '2019', L: '2020',
  M: '2021', N: '2022', P: '2023', R: '2024', S: '2025', T: '2026', V: '2027',
};

export interface VinDecodeInfo {
  status: 0 | 1 | 2;
  label: string;
  wmi: string;
  makeGuess: string;
  originGuess: string;
  modelYearGuess: string;
}

export function decodeVinInfo(vin: string, engine: SmashWasmEngine): VinDecodeInfo {
  const clean = vin.trim().toUpperCase();
  const status = engine.validateVinIso3779(clean);
  const wmi = clean.slice(0, 3);
  const match = WMI_PREFIXES[wmi];
  const yearChar = clean.length >= 10 ? clean[9] : '';
  const modelYearGuess = VIN_YEAR_CODE[yearChar] || '';

  let label = 'Invalid VIN';
  if (!clean) label = 'No VIN entered';
  else if (status === 2) label = 'ISO-3779 Valid (Mod-11 Verified)';
  else if (status === 1) label = 'ISO-3779 Valid (AU/JP/EU Format)';
  else if (clean.length !== 17) label = `Invalid length (${clean.length}/17)`;
  else label = 'Contains invalid VIN character (I/O/Q)';

  return {
    status,
    label,
    wmi,
    makeGuess: match?.make ?? '',
    originGuess: match?.origin ?? '',
    modelYearGuess,
  };
}
