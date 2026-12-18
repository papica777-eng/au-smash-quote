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
  evalBayesianPanelTensor: (
    regionsFlat: Uint32Array,
    regionCount: number,
    zoneId: number,
    vehicleBbox?: [number, number, number, number] | null
  ) => {
    panels: Array<{
      panelIdx: number;
      probBps: number;
      hiddenRiskBps: number;
      actionCode: number;
    }>;
    shannonEntropyBits: number;
    activePanelCount: number;
    maxHiddenRiskBps: number;
    adasCalibrationRequired: boolean;
    structuralJigRequired: boolean;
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
  const fg = new Uint8Array(total);
  const isGlare = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    const b = i * 4;
    if (rgba[b + 3] === 0) continue;
    fg[i] = 1;
    const r = rgba[b] / 255;
    const g = rgba[b + 1] / 255;
    const bl = rgba[b + 2] / 255;
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    const cmax = Math.max(r, g, bl);
    const cmin = Math.min(r, g, bl);
    const sat = cmax > 0.001 ? (cmax - cmin) / cmax : 0;
    lum[i] = l;
    if (l > 0.82 && sat < 0.16) isGlare[i] = 1;
  }
  const grad = new Float32Array(total);
  const fgInt = new Uint8Array(total);
  let fgInterior = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (
        !fg[idx] ||
        !fg[(y - 1) * w + (x - 1)] || !fg[(y - 1) * w + x] || !fg[(y - 1) * w + (x + 1)] ||
        !fg[idx - 1] || !fg[idx + 1] ||
        !fg[(y + 1) * w + (x - 1)] || !fg[(y + 1) * w + x] || !fg[(y + 1) * w + (x + 1)]
      ) continue;
      fgInt[idx] = 1;
      fgInterior++;
      const gx =
        (-3 * lum[(y - 1) * w + (x - 1)] + 3 * lum[(y - 1) * w + (x + 1)] -
          10 * lum[idx - 1] + 10 * lum[idx + 1] -
          3 * lum[(y + 1) * w + (x - 1)] + 3 * lum[(y + 1) * w + (x + 1)]) / 32;
      const gy =
        (-3 * lum[(y - 1) * w + (x - 1)] - 10 * lum[(y - 1) * w + x] - 3 * lum[(y - 1) * w + (x + 1)] +
          3 * lum[(y + 1) * w + (x - 1)] + 10 * lum[(y + 1) * w + x] + 3 * lum[(y + 1) * w + (x + 1)]) / 32;
      grad[idx] = Math.hypot(gx, gy);
    }
  }
  let highCrease = 0;
  let energySum = 0;
  const interior = Math.max(1, fgInterior);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (!fgInt[idx] || isGlare[idx]) continue;
      const g = grad[idx];
      const avgN = (grad[idx - 1] + grad[idx + 1] + grad[idx - w] + grad[idx + w]) * 0.25;
      const spike = Math.abs(g - avgN) + g * 0.65;
      energySum += Math.min(1, spike);
      if (spike > 0.145) highCrease++;
    }
  }
  for (let i = 0; i < total; i++) {
    const b = i * 4;
    if (!fg[i]) {
      heatmapRgba[b] = 0; heatmapRgba[b + 1] = 0; heatmapRgba[b + 2] = 0; heatmapRgba[b + 3] = 0;
      continue;
    }
    const intensity = Math.min(1, Math.max(0, (isGlare[i] ? 0 : grad[i]) * 3.8));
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

function fbSpatialOverlap(cx: number, cy: number, tx: number, ty: number, rx: number, ry: number): number {
  const dx = (cx - tx) / rx;
  const dy = (cy - ty) / ry;
  const d2 = dx * dx + dy * dy;
  if (d2 >= 2.25) return 0;
  return Math.max(0, Math.min(1, 1 - d2 / 2.25));
}

function fbEvalBayesianPanelTensor(
  regionsFlat: Uint32Array,
  regionCount: number,
  zoneId: number,
  vehicleBbox?: [number, number, number, number] | null
) {
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const probs = new Float64Array(15);
  const hidden = new Float64Array(15);
  const maxCav = new Float64Array(15);
  const maxGlass = new Float64Array(15);
  let maxRegCav = 0;
  let hasStruct = false;
  const count = Math.min(8, Math.max(0, Math.trunc(regionCount)));
  const hasVehBox = Boolean(
    vehicleBbox && vehicleBbox[2] > vehicleBbox[0] + 50 && vehicleBbox[3] > vehicleBbox[1] + 50
  );
  const bx0 = hasVehBox ? vehicleBbox![0] / 1000 : 0;
  const by0 = hasVehBox ? vehicleBbox![1] / 1000 : 0;
  const bw = hasVehBox ? Math.max(0.05, (Math.min(1000, vehicleBbox![2]) - vehicleBbox![0]) / 1000) : 1;
  const bh = hasVehBox ? Math.max(0.05, (Math.min(1000, vehicleBbox![3]) - vehicleBbox![1]) / 1000) : 1;

  const addP = (idx: number, delta: number, cavity: number, glass: number) => {
    if (delta > 0.01) {
      probs[idx] = clamp01(probs[idx] + delta);
      if (cavity > maxCav[idx]) maxCav[idx] = cavity;
      if (glass > maxGlass[idx]) maxGlass[idx] = glass;
    }
  };

  for (let i = 0; i < count; i++) {
    const b = i * 12;
    if (b + 11 >= regionsFlat.length) break;
    const rawCx = (regionsFlat[b] + regionsFlat[b + 2]) / 2000;
    const rawCy = (regionsFlat[b + 1] + regionsFlat[b + 3]) / 2000;
    const cx = clamp01((rawCx - bx0) / bw);
    const cy = clamp01((rawCy - by0) / bh);
    const dmgType = regionsFlat[b + 4];
    const severity = regionsFlat[b + 5] / 10000;
    const cavity = regionsFlat[b + 7] / 10000;
    const paint = regionsFlat[b + 8] / 10000;
    const glass = regionsFlat[b + 9] / 10000;
    const crease = regionsFlat[b + 10] / 10000;

    if (cavity > maxRegCav) maxRegCav = cavity;
    if (dmgType === 5 || (cavity >= 0.52 && crease >= 0.55)) hasStruct = true;
    const base = clamp01(severity * 0.65 + crease * 0.2 + cavity * 0.15);
    if (base < 0.18) continue;

    if (zoneId === 0) {
      const wb = fbSpatialOverlap(cx, cy, 0.5, 0.72, 0.44, 0.26);
      const wn = fbSpatialOverlap(cx, cy, 0.5, 0.34, 0.36, 0.22);
      const wg = fbSpatialOverlap(cx, cy, 0.5, 0.56, 0.24, 0.18);
      const wh = Math.max(fbSpatialOverlap(cx, cy, 0.22, 0.5, 0.19, 0.18), fbSpatialOverlap(cx, cy, 0.78, 0.5, 0.19, 0.18));
      const wf = Math.max(fbSpatialOverlap(cx, cy, 0.14, 0.48, 0.18, 0.28), fbSpatialOverlap(cx, cy, 0.86, 0.48, 0.18, 0.28));
      const ww = fbSpatialOverlap(cx, cy, 0.5, 0.14, 0.4, 0.18);
      addP(0, base * wb * (0.85 + 0.3 * paint), cavity, glass);
      addP(1, base * wn * (0.82 + 0.35 * crease), cavity, glass);
      addP(2, base * wf * (0.8 + 0.3 * crease), cavity, glass);
      addP(3, base * wh * (0.65 + 0.7 * glass), cavity, glass);
      addP(4, base * wg * (0.75 + 0.4 * cavity), cavity, glass);
      addP(14, base * ww * (0.45 + 0.85 * glass), cavity, glass);
      if (cavity > 0.38 && Math.max(wb, wg) > 0.35) addP(5, base * cavity * 0.92, cavity, glass);
    } else if (zoneId === 1) {
      const wrb = fbSpatialOverlap(cx, cy, 0.5, 0.74, 0.44, 0.25);
      const wtg = fbSpatialOverlap(cx, cy, 0.5, 0.44, 0.34, 0.24);
      const wtl = Math.max(fbSpatialOverlap(cx, cy, 0.22, 0.48, 0.18, 0.18), fbSpatialOverlap(cx, cy, 0.78, 0.48, 0.18, 0.18));
      const wq = Math.max(fbSpatialOverlap(cx, cy, 0.13, 0.52, 0.18, 0.32), fbSpatialOverlap(cx, cy, 0.87, 0.52, 0.18, 0.32));
      addP(6, base * wrb * (0.88 + 0.25 * paint), cavity, glass);
      addP(7, base * wtg * (0.84 + 0.32 * cavity), cavity, glass);
      addP(8, base * wq * (0.82 + 0.3 * crease), cavity, glass);
      addP(9, base * wtl * (0.65 + 0.72 * glass), cavity, glass);
    } else if (zoneId === 2 || zoneId === 3) {
      const flip = zoneId === 3;
      const sx = (tx: number) => (flip ? 1 - tx : tx);
      addP(2, base * fbSpatialOverlap(cx, cy, sx(0.16), 0.56, 0.2, 0.28) * 0.85, cavity, glass);
      addP(10, base * fbSpatialOverlap(cx, cy, sx(0.4), 0.55, 0.22, 0.28) * (0.88 + 0.25 * crease), cavity, glass);
      addP(11, base * fbSpatialOverlap(cx, cy, sx(0.62), 0.55, 0.22, 0.28) * (0.88 + 0.25 * crease), cavity, glass);
      addP(8, base * fbSpatialOverlap(cx, cy, sx(0.85), 0.54, 0.2, 0.3) * (0.86 + 0.28 * crease), cavity, glass);
      addP(12, base * fbSpatialOverlap(cx, cy, sx(0.33), 0.34, 0.16, 0.16) * (0.72 + 0.5 * glass), cavity, glass);
      addP(13, base * fbSpatialOverlap(cx, cy, 0.5, 0.82, 0.46, 0.16) * (0.85 + 0.3 * cavity), cavity, glass);
    } else if (zoneId === 4) {
      addP(14, base * (0.72 + 0.65 * glass), cavity, glass);
      addP(1, base * fbSpatialOverlap(cx, cy, 0.5, 0.78, 0.4, 0.25) * 0.55, cavity, glass);
    } else {
      addP(5, base * 0.78, cavity, glass);
      addP(13, base * 0.68, cavity, glass);
    }
  }

  if (probs[0] > 0.52) {
    hidden[4] = clamp01(hidden[4] + probs[0] * 0.48);
    hidden[5] = clamp01(hidden[5] + probs[0] * 0.62);
    hidden[3] = clamp01(hidden[3] + probs[0] * 0.34);
  }
  if (probs[1] > 0.5) {
    hidden[2] = clamp01(hidden[2] + probs[1] * 0.38);
    hidden[5] = clamp01(hidden[5] + probs[1] * 0.54);
  }
  const rearPeak = Math.max(probs[6], probs[7]);
  if (rearPeak > 0.52) {
    hidden[7] = clamp01(hidden[7] + rearPeak * 0.56);
    hidden[8] = clamp01(hidden[8] + rearPeak * 0.42);
    hidden[9] = clamp01(hidden[9] + rearPeak * 0.36);
  }
  const sidePeak = Math.max(probs[10], probs[11]);
  if (sidePeak > 0.5) {
    hidden[13] = clamp01(hidden[13] + sidePeak * 0.44);
    hidden[8] = clamp01(hidden[8] + sidePeak * 0.36);
  }

  let probSum = 0;
  for (let i = 0; i < 15; i++) probSum += probs[i];
  let entropy = 0;
  if (probSum > 1e-6) {
    for (let i = 0; i < 15; i++) {
      if (probs[i] > 1e-6) {
        const n = probs[i] / probSum;
        entropy -= n * Math.log2(n);
      }
    }
  }

  const panels = [];
  let activePanelCount = 0;
  let maxHiddenRiskBps = 0;
  for (let idx = 0; idx < 15; idx++) {
    const probBps = Math.round(clamp01(probs[idx]) * 10000);
    const hiddenRiskBps = Math.round(clamp01(hidden[idx]) * 10000);
    if (hiddenRiskBps > maxHiddenRiskBps) maxHiddenRiskBps = hiddenRiskBps;
    const isGlass = idx === 3 || idx === 9 || idx === 12 || idx === 14;
    let actionCode = 0;
    if (probBps < 2800) {
      actionCode = hiddenRiskBps >= 4200 ? 1 : 0;
    } else {
      activePanelCount++;
      if (isGlass && (probBps >= 5200 || maxGlass[idx] >= 0.45)) actionCode = 3;
      else if (idx === 5 && probBps >= 5000) actionCode = 4;
      else if (probBps >= 7600 || maxCav[idx] >= 0.62) actionCode = idx === 8 && maxCav[idx] >= 0.68 ? 4 : 3;
      else if (probBps >= 4600) actionCode = 2;
      else actionCode = 1;
    }
    panels.push({ panelIdx: idx, probBps, hiddenRiskBps, actionCode });
  }

  return {
    panels,
    shannonEntropyBits: Number(entropy.toFixed(3)),
    activePanelCount,
    maxHiddenRiskBps,
    adasCalibrationRequired: probs[0] >= 0.45 || probs[4] >= 0.45 || probs[6] >= 0.45 || probs[12] >= 0.45 || probs[14] >= 0.5,
    structuralJigRequired: hasStruct || probs[5] >= 0.5 || maxRegCav >= 0.62 || (probs[6] >= 0.78 && probs[7] >= 0.65),
  };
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
  evalBayesianPanelTensor: fbEvalBayesianPanelTensor,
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
        evalBayesianPanelTensor: (regionsFlat, regionCount, zoneId, vehicleBbox) => {
          if (typeof ex.eval_bayesian_panel_tensor !== 'function') {
            return fbEvalBayesianPanelTensor(regionsFlat, regionCount, zoneId, vehicleBbox);
          }
          const safeCount = Math.min(8, Math.max(0, Math.trunc(regionCount)));
          const inBytes = Math.max(4, safeCount * 12 * 4);
          const outBytes = 15 * 4 * 4;
          const inPtr = allocFn(inBytes);
          const outPtr = allocFn(outBytes);
          try {
            if (safeCount > 0) {
              const sliceLen = Math.min(safeCount * 12, regionsFlat.length);
              new Uint32Array(memory.buffer, inPtr, sliceLen).set(regionsFlat.subarray(0, sliceLen));
            }
            const packed =
              typeof ex.eval_bayesian_panel_tensor_in_vehicle_box === 'function' &&
              vehicleBbox &&
              vehicleBbox[2] > vehicleBbox[0] + 50 &&
              vehicleBbox[3] > vehicleBbox[1] + 50
                ? ((ex.eval_bayesian_panel_tensor_in_vehicle_box as Function)(
                    inPtr,
                    safeCount,
                    Math.max(0, Math.trunc(zoneId)),
                    Math.max(0, Math.trunc(vehicleBbox[0])),
                    Math.max(0, Math.trunc(vehicleBbox[1])),
                    Math.min(1000, Math.trunc(vehicleBbox[2])),
                    Math.min(1000, Math.trunc(vehicleBbox[3])),
                    outPtr
                  ) as bigint)
                : ((ex.eval_bayesian_panel_tensor as Function)(
                    inPtr,
                    safeCount,
                    Math.max(0, Math.trunc(zoneId)),
                    outPtr
                  ) as bigint);
            const outView = new Uint32Array(memory.buffer, outPtr, 15 * 4);
            const panels = [];
            for (let i = 0; i < 15; i++) {
              panels.push({
                panelIdx: outView[i * 4],
                probBps: outView[i * 4 + 1],
                hiddenRiskBps: outView[i * 4 + 2],
                actionCode: outView[i * 4 + 3],
              });
            }
            return {
              panels,
              shannonEntropyBits: Number((Number(packed & 0xFFFFn) / 1000).toFixed(3)),
              activePanelCount: Number((packed >> 16n) & 0xFFn),
              maxHiddenRiskBps: Number((packed >> 24n) & 0xFFFFn),
              adasCalibrationRequired: Number((packed >> 40n) & 0xFFn) === 1,
              structuralJigRequired: Number((packed >> 48n) & 0xFFn) === 1,
            };
          } finally {
            deallocFn(inPtr, inBytes);
            deallocFn(outPtr, outBytes);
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
  WBS: { make: 'BMW M', origin: 'Germany' },
  WDB: { make: 'Mercedes-Benz', origin: 'Germany' },
  WDD: { make: 'Mercedes-Benz', origin: 'Germany' },
  W1K: { make: 'Mercedes-Benz', origin: 'Germany' },
  WVW: { make: 'Volkswagen', origin: 'Germany' },
  WV1: { make: 'Volkswagen', origin: 'Germany / Argentina (Amarok)' },
  WAU: { make: 'Audi', origin: 'Germany' },
  MPA: { make: 'Isuzu', origin: 'Thailand (D-Max / MU-X)' },
  JSA: { make: 'Suzuki', origin: 'Japan' },
  MRH: { make: 'Honda', origin: 'Thailand' },
  SJN: { make: 'Nissan', origin: 'UK (AU Export)' },
  '6G1': { make: 'Holden', origin: 'Australia' },
  LRW: { make: 'Tesla', origin: 'China (AU Delivery)' },
  '5YJ': { make: 'Tesla', origin: 'USA' },
  LSG: { make: 'MG / SAIC', origin: 'China' },
  LSJ: { make: 'MG Motor', origin: 'China (AU Delivery)' },
  LGW: { make: 'GWM / Haval', origin: 'China' },
  LC0: { make: 'BYD', origin: 'China' },
  LGX: { make: 'BYD', origin: 'China (AU Delivery)' },
  L6T: { make: 'Geely', origin: 'China (AU Delivery)' },
  LVV: { make: 'Chery', origin: 'China (AU Delivery)' },
  LSF: { make: 'LDV', origin: 'China (AU Delivery)' },
};

const VDS_MODEL_PREFIXES: Array<[string, string]> = [
  ['LVVDB21B', 'Tiggo 4 Pro'],
  ['LVVDB11B', 'Tiggo 7 Pro'],
  ['LVVDA21B', 'Omoda 5'],
  ['MPBUMFF', 'Ranger'],
  ['MNAUMFF', 'Ranger'],
  ['MR0KA3', 'Hilux'],
  ['JMFXTGF', 'Outlander'],
  ['MMBJLKL', 'Triton'],
  ['JM0KF', 'CX-5'],
  ['MPATFS', 'D-Max'],
];

const VIN_YEAR_CODE: Record<string, string> = {
  G: '2016', H: '2017', J: '2018', K: '2019', L: '2020',
  M: '2021', N: '2022', P: '2023', R: '2024', S: '2025', T: '2026', V: '2027',
};

export interface VinDecodeInfo {
  status: 0 | 1 | 2;
  label: string;
  wmi: string;
  makeGuess: string;
  modelGuess: string;
  originGuess: string;
  modelYearGuess: string;
}

export function decodeVinInfo(vin: string, engine: SmashWasmEngine): VinDecodeInfo {
  const clean = vin.trim().toUpperCase();
  const status = engine.validateVinIso3779(clean);
  const wmi = clean.slice(0, 3);
  const match = WMI_PREFIXES[wmi];
  const vdsMatch = VDS_MODEL_PREFIXES.find(([prefix]) => clean.startsWith(prefix));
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
    modelGuess: vdsMatch ? vdsMatch[1] : '',
    originGuess: match?.origin ?? '',
    modelYearGuess,
  };
}
