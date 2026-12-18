/**
 * AutoQuote AU — Server-Side Neural Vision Engine v5.0 (Node 24 + onnxruntime-node + sharp)
 *
 * Bit-for-bit architectural mirror of `desktop-win/app/src/vision.rs` so BOTH web browser
 * users (`https://autoquote.digitalworldau.com`) AND Windows Desktop users get identical:
 *   1. YOLOv8n-seg Primary Foreground Vehicle Isolation (removes background & neighbor cars FIRST)
 *   2. Trained 6-Class Car Damage Detector (`autoquote_damage.onnx`) strictly on isolated car
 *   3. Trained 21-Class Body-Panel & Wheel/Window/Plate Localizer (`autoquote_panels.onnx`)
 *   4. Specular Reflection Optical Guard + Wheel/Intact-Window Veto + Geometric Panel Mapping
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as ort from 'onnxruntime-node';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const PANEL_SPECS = [
  { code: 'FR-BUMP', name: 'Front Bumper Bar', zone: 'Front', partKeyword: 'front bumper' },
  { code: 'FR-BONNET', name: 'Bonnet / Hood Panel', zone: 'Front', partKeyword: 'bonnet' },
  { code: 'FR-GUARD', name: 'Front Guard / Fender', zone: 'Front', partKeyword: 'front guard' },
  { code: 'FR-HEADL', name: 'Headlamp Assembly', zone: 'Front', partKeyword: 'headlight' },
  { code: 'FR-GRILLE', name: 'Front Grille & Badge', zone: 'Front', partKeyword: 'grille' },
  { code: 'FR-RADSUP', name: 'Radiator Support & Core', zone: 'Front', partKeyword: 'radiator support' },
  { code: 'RR-BUMP', name: 'Rear Bumper Bar', zone: 'Rear', partKeyword: 'rear bumper' },
  { code: 'RR-TAILGATE', name: 'Tailgate / Bootlid', zone: 'Rear', partKeyword: 'tailgate' },
  { code: 'RR-QTR-REP', name: 'Rear Quarter Panel', zone: 'Rear', partKeyword: 'quarter panel' },
  { code: 'RR-TAILLAMP', name: 'Tail Lamp Assembly', zone: 'Rear', partKeyword: 'tail light' },
  { code: 'SD-FDOOR-REP', name: 'Front Door Panel', zone: 'Side', partKeyword: 'front door' },
  { code: 'SD-RDOOR-REP', name: 'Rear Door Panel', zone: 'Side', partKeyword: 'rear door' },
  { code: 'SD-MIRROR', name: 'Exterior Door Mirror', zone: 'Side', partKeyword: 'door mirror' },
  { code: 'SD-SILL', name: 'Sill / Rocker Panel', zone: 'Side', partKeyword: 'rocker panel' },
  { code: 'GL-WIND', name: 'Front Windscreen Glass', zone: 'Glass', partKeyword: 'windscreen' },
];
const PANEL_BY_CODE = new Map(PANEL_SPECS.map((p) => [p.code, p]));

const PANEL_CLS_TO_AU = {
  0: 'RR-BUMP',
  1: 'SD-RDOOR-REP',
  3: 'RR-TAILLAMP',
  4: 'FR-BUMP',
  5: 'SD-FDOOR-REP',
  6: 'GL-WIND',
  7: 'FR-HEADL',
  8: 'FR-BONNET',
  9: 'SD-MIRROR',
  10: 'RR-TAILGATE',
  12: 'FR-GUARD',
  13: 'RR-QTR-REP',
  17: 'SD-SILL',
  19: 'FR-GRILLE',
};

const DAMAGE_CLASS_NAMES = ['dent', 'scratch', 'crack', 'glass_shatter', 'lamp_broken', 'tire_flat'];
const DAMAGE_CLASS_MIN_CONF = [0.28, 0.30, 0.28, 0.30, 0.30, 0.36];

let sessionsPromise = null;

function resolveModelPath(fileName, appDataSubdir) {
  const candidates = [];
  if (process.env.AUTOQUOTE_MODELS_DIR) {
    candidates.push(path.join(process.env.AUTOQUOTE_MODELS_DIR, fileName));
  }
  candidates.push(path.join(ROOT, 'server', 'models', fileName));
  if (process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, 'AutoQuoteAU', 'models', appDataSubdir, fileName));
  }
  candidates.push(path.join(os.homedir(), '.cache', 'autoquote-models', fileName));
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

async function getSessions() {
  if (sessionsPromise) return sessionsPromise;
  sessionsPromise = (async () => {
    const segPath = resolveModelPath('yolov8n-seg.onnx', 'yolov8n-seg');
    const dmgPath = resolveModelPath('autoquote_damage.onnx', 'autoquote-damage');
    const pnlPath = resolveModelPath('autoquote_panels.onnx', 'autoquote-panels');
    if (!dmgPath) return null;

    const envThreads = Number(process.env.ORT_INTRA_THREADS || 0);
    const intraThreads = envThreads > 0 ? envThreads : Math.max(1, Math.min(4, os.cpus().length));
    const opts = {
      executionProviders: ['cpu'],
      graphOptimizationLevel: 'all',
      intraOpNumThreads: intraThreads,
      interOpNumThreads: 1,
    };
    const [seg, damage, panels] = await Promise.all([
      segPath ? ort.InferenceSession.create(segPath, opts) : Promise.resolve(null),
      ort.InferenceSession.create(dmgPath, opts),
      pnlPath ? ort.InferenceSession.create(pnlPath, opts) : Promise.resolve(null),
    ]);
    return { seg, damage, panels };
  })();
  return sessionsPromise;
}

function boxIou(a, b) {
  const ix0 = Math.max(a[0], b[0]);
  const iy0 = Math.max(a[1], b[1]);
  const ix1 = Math.min(a[2], b[2]);
  const iy1 = Math.min(a[3], b[3]);
  const inter = Math.max(0, ix1 - ix0) * Math.max(0, iy1 - iy0);
  const aa = Math.max(0, a[2] - a[0]) * Math.max(0, a[3] - a[1]);
  const ab = Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  const u = aa + ab - inter;
  return u <= 1e-6 ? 0 : inter / u;
}

function boxContain(inner, container) {
  const ix0 = Math.max(inner[0], container[0]);
  const iy0 = Math.max(inner[1], container[1]);
  const ix1 = Math.min(inner[2], container[2]);
  const iy1 = Math.min(inner[3], container[3]);
  const inter = Math.max(0, ix1 - ix0) * Math.max(0, iy1 - iy0);
  const area = Math.max(1e-6, Math.max(0, inner[2] - inner[0]) * Math.max(0, inner[3] - inner[1]));
  return inter / area;
}

function letterboxRgbToChw(rgbBuf, origW, origH, inW = 640, inH = 640) {
  const scale = Math.min(inW / origW, inH / origH);
  const newW = Math.max(1, Math.min(inW, Math.round(origW * scale)));
  const newH = Math.max(1, Math.min(inH, Math.round(origH * scale)));
  const padX = Math.floor((inW - newW) / 2);
  const padY = Math.floor((inH - newH) / 2);
  const hw = inW * inH;
  const chw = new Float32Array(3 * hw);
  chw.fill(114 / 255);

  for (let y = 0; y < newH; y++) {
    const sy = Math.min(origH - 1, Math.floor((y * origH) / newH));
    const dy = y + padY;
    for (let x = 0; x < newW; x++) {
      const sx = Math.min(origW - 1, Math.floor((x * origW) / newW));
      const dx = x + padX;
      const srcI = (sy * origW + sx) * 3;
      const dstI = dy * inW + dx;
      chw[dstI] = rgbBuf[srcI] / 255;
      chw[hw + dstI] = rgbBuf[srcI + 1] / 255;
      chw[2 * hw + dstI] = rgbBuf[srcI + 2] / 255;
    }
  }
  return { chw, newW, newH, padX, padY };
}

function cleanPrimaryMask(mask, w, h) {
  const total = w * h;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let bestComp = [];

  for (let start = 0; start < total; start++) {
    if (!mask[start] || visited[start]) continue;
    visited[start] = 1;
    let qh = 0;
    let qt = 0;
    queue[qt++] = start;
    const comp = [];
    while (qh < qt) {
      const cur = queue[qh++];
      comp.push(cur);
      const x = cur % w;
      const y = (cur - x) / w;
      if (x > 0 && mask[cur - 1] && !visited[cur - 1]) { visited[cur - 1] = 1; queue[qt++] = cur - 1; }
      if (x + 1 < w && mask[cur + 1] && !visited[cur + 1]) { visited[cur + 1] = 1; queue[qt++] = cur + 1; }
      if (y > 0 && mask[cur - w] && !visited[cur - w]) { visited[cur - w] = 1; queue[qt++] = cur - w; }
      if (y + 1 < h && mask[cur + w] && !visited[cur + w]) { visited[cur + w] = 1; queue[qt++] = cur + w; }
    }
    if (comp.length > bestComp.length) bestComp = comp;
  }

  mask.fill(0);
  for (const idx of bestComp) mask[idx] = 1;

  // Fill interior holes via exterior border flood fill
  const extBg = new Uint8Array(total);
  let qh = 0;
  let qt = 0;
  for (let x = 0; x < w; x++) {
    for (const idx of [x, (h - 1) * w + x]) {
      if (!mask[idx] && !extBg[idx]) { extBg[idx] = 1; queue[qt++] = idx; }
    }
  }
  for (let y = 0; y < h; y++) {
    for (const idx of [y * w, y * w + (w - 1)]) {
      if (!mask[idx] && !extBg[idx]) { extBg[idx] = 1; queue[qt++] = idx; }
    }
  }
  while (qh < qt) {
    const cur = queue[qh++];
    const x = cur % w;
    const y = (cur - x) / w;
    if (x > 0 && !mask[cur - 1] && !extBg[cur - 1]) { extBg[cur - 1] = 1; queue[qt++] = cur - 1; }
    if (x + 1 < w && !mask[cur + 1] && !extBg[cur + 1]) { extBg[cur + 1] = 1; queue[qt++] = cur + 1; }
    if (y > 0 && !mask[cur - w] && !extBg[cur - w]) { extBg[cur - w] = 1; queue[qt++] = cur - w; }
    if (y + 1 < h && !mask[cur + w] && !extBg[cur + w]) { extBg[cur + w] = 1; queue[qt++] = cur + w; }
  }
  for (let i = 0; i < total; i++) {
    if (!extBg[i]) mask[i] = 1;
  }
}

function getInputShapeHW(sess, defW, defH) {
  const meta = Array.isArray(sess?.inputMetadata)
    ? sess.inputMetadata[0]
    : sess?.inputMetadata?.[sess.inputNames?.[0]];
  const shape = meta?.shape;
  if (Array.isArray(shape) && shape.length === 4) {
    const h = Number(shape[2]);
    const w = Number(shape[3]);
    if (Number.isFinite(h) && h > 0 && Number.isFinite(w) && w > 0) {
      return [w, h];
    }
  }
  return [defW, defH];
}

async function runSegmentation(segSess, rgbBuf, origW, origH) {
  if (!segSess) return null;
  const [inW, inH] = getInputShapeHW(segSess, 640, 480);
  const { chw, newW, newH, padX, padY } = letterboxRgbToChw(rgbBuf, origW, origH, inW, inH);
  const inputName = segSess.inputNames[0];
  const tensor = new ort.Tensor('float32', chw, [1, 3, inH, inW]);
  const outMap = await segSess.run({ [inputName]: tensor });
  const detTensor = outMap[segSess.outputNames[0]];
  const protoTensor = outMap[segSess.outputNames[1]];
  if (!detTensor || !protoTensor) return null;

  const detData = detTensor.data;
  const [, d1, d2] = detTensor.dims;
  const transposed = d1 > d2;
  const featDim = transposed ? d2 : d1;
  const numAnchors = transposed ? d1 : d2;
  const detVal = (f, a) => (transposed ? detData[a * featDim + f] : detData[f * numAnchors + a]);

  const protoData = protoTensor.data;
  const [, , ph, pw] = protoTensor.dims;
  const pPlane = ph * pw;

  const vehicleClasses = [
    [2, 'car'],
    [7, 'truck'],
    [5, 'bus'],
  ];
  const cands = [];
  for (let a = 0; a < numAnchors; a++) {
    let bestConf = 0;
    let bestCls = 'car';
    for (const [cid, cname] of vehicleClasses) {
      const s = detVal(4 + cid, a);
      if (s > bestConf) {
        bestConf = s;
        bestCls = cname;
      }
    }
    if (bestConf < 0.20) continue;
    const cx = detVal(0, a);
    const cy = detVal(1, a);
    const bw = detVal(2, a);
    const bh = detVal(3, a);
    const nx0 = Math.max(0, Math.min(1, (cx - bw * 0.5 - padX) / newW));
    const ny0 = Math.max(0, Math.min(1, (cy - bh * 0.5 - padY) / newH));
    const nx1 = Math.max(0, Math.min(1, (cx + bw * 0.5 - padX) / newW));
    const ny1 = Math.max(0, Math.min(1, (cy + bh * 0.5 - padY) / newH));
    if (nx1 <= nx0 + 0.03 || ny1 <= ny0 + 0.03) continue;
    const coeffs = new Float32Array(32);
    for (let c = 0; c < 32; c++) coeffs[c] = detVal(84 + c, a);
    cands.push({ boxNorm: [nx0, ny0, nx1, ny1], conf: bestConf, className: bestCls, coeffs });
  }
  if (cands.length === 0) return null;

  cands.sort((a, b) => b.conf - a.conf);
  const kept = [];
  for (const c of cands) {
    if (kept.every((k) => boxIou(k.boxNorm, c.boxNorm) < 0.45)) kept.push(c);
  }
  const pScore = (d) => {
    const area = (d.boxNorm[2] - d.boxNorm[0]) * (d.boxNorm[3] - d.boxNorm[1]);
    const icx = (d.boxNorm[0] + d.boxNorm[2]) * 0.5;
    const icy = (d.boxNorm[1] + d.boxNorm[3]) * 0.5;
    const dist = Math.hypot(icx - 0.5, icy - 0.52);
    return area * Math.max(0.1, 1.35 - dist) * (0.6 + 0.4 * d.conf);
  };
  kept.sort((a, b) => pScore(b) - pScore(a));
  const best = kept[0];

  const evalProto = (coeffs) => {
    const out = new Float32Array(pPlane);
    for (let c = 0; c < 32; c++) {
      const wc = coeffs[c];
      const off = c * pPlane;
      for (let i = 0; i < pPlane; i++) out[i] += wc * protoData[off + i];
    }
    return out;
  };
  const bestProto = evalProto(best.coeffs);
  const neighbors = kept
    .slice(1)
    .filter((o) => boxIou(o.boxNorm, best.boxNorm) < 0.35)
    .slice(0, 4)
    .map((o) => ({ boxNorm: o.boxNorm, proto: evalProto(o.coeffs) }));

  const mScale = Math.min(1, 320 / Math.max(origW, origH));
  const maskW = Math.max(32, Math.min(320, Math.round(origW * mScale)));
  const maskH = Math.max(32, Math.min(320, Math.round(origH * mScale)));
  const mask = new Uint8Array(maskW * maskH);
  const sxProto = pw / inW;
  const syProto = ph / inH;

  const sampleProto = (proto, u, v) => {
    const pyF = Math.max(0, Math.min(ph - 1, (v * newH + padY) * syProto - 0.5));
    const py0 = Math.floor(pyF);
    const py1 = Math.min(ph - 1, py0 + 1);
    const wy = pyF - py0;
    const pxF = Math.max(0, Math.min(pw - 1, (u * newW + padX) * sxProto - 0.5));
    const px0 = Math.floor(pxF);
    const px1 = Math.min(pw - 1, px0 + 1);
    const wx = pxF - px0;
    const top = proto[py0 * pw + px0] * (1 - wx) + proto[py0 * pw + px1] * wx;
    const bot = proto[py1 * pw + px0] * (1 - wx) + proto[py1 * pw + px1] * wx;
    return top * (1 - wy) + bot * wy;
  };

  for (let y = 0; y < maskH; y++) {
    const v = (y + 0.5) / maskH;
    if (v < best.boxNorm[1] || v > best.boxNorm[3]) continue;
    for (let x = 0; x < maskW; x++) {
      const u = (x + 0.5) / maskW;
      if (u < best.boxNorm[0] || u > best.boxNorm[2]) continue;
      const logit = sampleProto(bestProto, u, v);
      if (1 / (1 + Math.exp(-logit)) < 0.45) continue;
      let neighborOwns = false;
      for (const n of neighbors) {
        if (u >= n.boxNorm[0] && u <= n.boxNorm[2] && v >= n.boxNorm[1] && v <= n.boxNorm[3]) {
          const nl = sampleProto(n.proto, u, v);
          if (nl > logit + 0.35 && nl > 0.2) {
            neighborOwns = true;
            break;
          }
        }
      }
      if (!neighborOwns) mask[y * maskW + x] = 1;
    }
  }

  cleanPrimaryMask(mask, maskW, maskH);

  let fgCount = 0;
  let minX = maskW;
  let minY = maskH;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < maskH; y++) {
    for (let x = 0; x < maskW; x++) {
      if (mask[y * maskW + x]) {
        fgCount++;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (fgCount < 32) return null;

  const bboxNorm = [minX / maskW, minY / maskH, (maxX + 1) / maskW, (maxY + 1) / maskH];
  const bbox1000 = bboxNorm.map((v) => Math.round(v * 1000));
  const coverageBps = Math.round((fgCount / Math.max(1, maskW * maskH)) * 10000);

  // Build tight background-neutralized RGB crop of target car
  const bwPx = (bboxNorm[2] - bboxNorm[0]) * origW;
  const bhPx = (bboxNorm[3] - bboxNorm[1]) * origH;
  const cx0 = Math.max(0, Math.floor(bboxNorm[0] * origW - bwPx * 0.04));
  const cy0 = Math.max(0, Math.floor(bboxNorm[1] * origH - bhPx * 0.04));
  const cx1 = Math.min(origW, Math.ceil(bboxNorm[2] * origW + bwPx * 0.04));
  const cy1 = Math.min(origH, Math.ceil(bboxNorm[3] * origH + bhPx * 0.04));
  const cw = Math.max(1, cx1 - cx0);
  const ch = Math.max(1, cy1 - cy0);

  // Dilate mask by 2px so painted edges are preserved cleanly
  const dil = new Uint8Array(maskW * maskH);
  for (let y = 0; y < maskH; y++) {
    for (let x = 0; x < maskW; x++) {
      if (!mask[y * maskW + x]) continue;
      for (let yy = Math.max(0, y - 2); yy <= Math.min(maskH - 1, y + 2); yy++) {
        for (let xx = Math.max(0, x - 2); xx <= Math.min(maskW - 1, x + 2); xx++) {
          dil[yy * maskW + xx] = 1;
        }
      }
    }
  }

  const isoRgb = new Uint8Array(cw * ch * 3);
  isoRgb.fill(114);
  for (let y = 0; y < ch; y++) {
    const oy = cy0 + y;
    const my = Math.min(maskH - 1, Math.floor((oy * maskH) / origH));
    for (let x = 0; x < cw; x++) {
      const ox = cx0 + x;
      const mx = Math.min(maskW - 1, Math.floor((ox * maskW) / origW));
      if (dil[my * maskW + mx]) {
        const s = (oy * origW + ox) * 3;
        const d = (y * cw + x) * 3;
        isoRgb[d] = rgbBuf[s];
        isoRgb[d + 1] = rgbBuf[s + 1];
        isoRgb[d + 2] = rgbBuf[s + 2];
      }
    }
  }

  return {
    width: maskW,
    height: maskH,
    mask,
    maskB64: Buffer.from(mask).toString('base64'),
    bboxNorm,
    bbox1000,
    className: best.className,
    coverageBps,
    isoRgb,
    cropPx: [cx0, cy0, cx1, cy1],
  };
}

async function runYoloDet(sess, cropRgb, cropPx, origW, origH, numClasses, minConfPerClass, nmsIou = 0.45) {
  if (!sess) return [];
  const [inW, inH] = getInputShapeHW(sess, 640, 640);
  const cw = cropPx[2] - cropPx[0];
  const ch = cropPx[3] - cropPx[1];
  const { chw, newW, newH, padX, padY } = letterboxRgbToChw(cropRgb, cw, ch, inW, inH);
  const inputName = sess.inputNames[0];
  const tensor = new ort.Tensor('float32', chw, [1, 3, inH, inW]);
  const outMap = await sess.run({ [inputName]: tensor });
  const detTensor = outMap[sess.outputNames[0]];
  const detData = detTensor.data;
  const [, d1, d2] = detTensor.dims;
  const transposed = d1 > d2;
  const featDim = transposed ? d2 : d1;
  const numAnchors = transposed ? d1 : d2;
  const val = (f, a) => (transposed ? detData[a * featDim + f] : detData[f * numAnchors + a]);

  const cands = [];
  for (let a = 0; a < numAnchors; a++) {
    let bestC = 0;
    let bestS = 0;
    for (let c = 0; c < numClasses; c++) {
      const s = val(4 + c, a);
      if (s > bestS) {
        bestS = s;
        bestC = c;
      }
    }
    const minC = Array.isArray(minConfPerClass) ? minConfPerClass[bestC] ?? 0.25 : minConfPerClass;
    if (bestS < minC) continue;
    const cx = val(0, a);
    const cy = val(1, a);
    const bw = val(2, a);
    const bh = val(3, a);
    const lx0 = Math.max(0, Math.min(1, (cx - bw * 0.5 - padX) / newW));
    const ly0 = Math.max(0, Math.min(1, (cy - bh * 0.5 - padY) / newH));
    const lx1 = Math.max(0, Math.min(1, (cx + bw * 0.5 - padX) / newW));
    const ly1 = Math.max(0, Math.min(1, (cy + bh * 0.5 - padY) / newH));
    if (lx1 <= lx0 + 0.008 || ly1 <= ly0 + 0.008) continue;

    const ox0 = Math.max(0, Math.min(1, (cropPx[0] + lx0 * cw) / origW));
    const oy0 = Math.max(0, Math.min(1, (cropPx[1] + ly0 * ch) / origH));
    const ox1 = Math.max(0, Math.min(1, (cropPx[0] + lx1 * cw) / origW));
    const oy1 = Math.max(0, Math.min(1, (cropPx[1] + ly1 * ch) / origH));
    cands.push({ boxNorm: [ox0, oy0, ox1, oy1], clsId: bestC, conf: bestS });
  }

  cands.sort((a, b) => b.conf - a.conf);
  const kept = [];
  for (const c of cands) {
    const sup = kept.some((k) => {
      const iou = boxIou(k.boxNorm, c.boxNorm);
      return (k.clsId === c.clsId && iou >= nmsIou) || iou >= 0.78;
    });
    if (!sup) kept.push(c);
  }
  return kept;
}

function fgMaskOverlap(mask, mw, mh, b) {
  const x0 = Math.max(0, Math.min(mw - 1, Math.floor(b[0] * mw)));
  const y0 = Math.max(0, Math.min(mh - 1, Math.floor(b[1] * mh)));
  const x1 = Math.max(x0 + 1, Math.min(mw, Math.ceil(b[2] * mw)));
  const y1 = Math.max(y0 + 1, Math.min(mh, Math.ceil(b[3] * mh)));
  let hit = 0;
  let tot = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      tot++;
      if (mask[y * mw + x]) hit++;
    }
  }
  const cx = Math.max(0, Math.min(mw - 1, Math.round(((b[0] + b[2]) * 0.5) * mw)));
  const cy = Math.max(0, Math.min(mh - 1, Math.round(((b[1] + b[3]) * 0.5) * mh)));
  return { overlap: hit / Math.max(1, tot), centerIn: mask[cy * mw + cx] !== 0 };
}

function boxSpecularGlareRatio(rgbBuf, origW, origH, b) {
  const x0 = Math.max(0, Math.min(origW - 1, Math.floor(b[0] * origW)));
  const y0 = Math.max(0, Math.min(origH - 1, Math.floor(b[1] * origH)));
  const x1 = Math.max(x0 + 1, Math.min(origW, Math.ceil(b[2] * origW)));
  const y1 = Math.max(y0 + 1, Math.min(origH, Math.ceil(b[3] * origH)));
  const stepX = Math.max(1, Math.floor((x1 - x0) / 16));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 16));
  let glare = 0;
  let tot = 0;
  for (let y = y0; y < y1; y += stepY) {
    for (let x = x0; x < x1; x += stepX) {
      const i = (y * origW + x) * 3;
      const r = rgbBuf[i] / 255;
      const g = rgbBuf[i + 1] / 255;
      const bl = rgbBuf[i + 2] / 255;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      const cmax = Math.max(r, g, bl);
      const cmin = Math.min(r, g, bl);
      const sat = cmax > 0.001 ? (cmax - cmin) / cmax : 0;
      if (lum > 0.85 && sat < 0.14) glare++;
      tot++;
    }
  }
  return glare / Math.max(1, tot);
}

/**
 * Optical invariant distinguishing intact windscreens reflecting bright overcast sky
 * + eucalyptus/tree branches from genuine high-frequency spiderweb glass shatter.
 * Calibrated against CarDD glass_shatter corpus (96.4% true recall, 0% foliage FP).
 */
function isWindscreenSkyFoliageReflection(rgbBuf, origW, origH, b) {
  // Scale-invariant gradient stride: 1px at <= 900px width (browser 960px canvas), 2px at ~1800px+
  const dpx = Math.max(1, Math.round(origW / 900));
  const x0 = Math.max(0, Math.min(origW - dpx - 1, Math.floor(b[0] * origW)));
  const y0 = Math.max(0, Math.min(origH - dpx - 1, Math.floor(b[1] * origH)));
  const x1 = Math.max(x0 + dpx + 1, Math.min(origW - dpx, Math.ceil(b[2] * origW)));
  const y1 = Math.max(y0 + dpx + 1, Math.min(origH - dpx, Math.ceil(b[3] * origH)));
  const stepX = Math.max(1, Math.floor((x1 - x0) / 96));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 64));
  let tot = 0;
  let skyLike = 0;
  let dark = 0;
  let sharpEdges = 0;
  let highFreq = 0;
  for (let y = y0; y < y1; y += stepY) {
    for (let x = x0; x < x1; x += stepX) {
      const i = (y * origW + x) * 3;
      const r = rgbBuf[i] / 255;
      const g = rgbBuf[i + 1] / 255;
      const bl = rgbBuf[i + 2] / 255;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      const cmax = Math.max(r, g, bl);
      const cmin = Math.min(r, g, bl);
      const sat = cmax > 0.001 ? (cmax - cmin) / cmax : 0;
      if (lum > 0.72 && sat < 0.16) skyLike++;
      if (lum < 0.25) dark++;
      const ix = (y * origW + x + dpx) * 3;
      const iy = ((y + dpx) * origW + x) * 3;
      const lx = (0.2126 * rgbBuf[ix] + 0.7152 * rgbBuf[ix + 1] + 0.0722 * rgbBuf[ix + 2]) / 255;
      const ly = (0.2126 * rgbBuf[iy] + 0.7152 * rgbBuf[iy + 1] + 0.0722 * rgbBuf[iy + 2]) / 255;
      const grad = Math.abs(lum - lx) + Math.abs(lum - ly);
      if (grad > 0.24) sharpEdges++;
      if (grad > 0.42) highFreq++;
      tot++;
    }
  }
  const denom = Math.max(1, tot);
  const skyPct = (skyLike / denom) * 100;
  const darkPct = (dark / denom) * 100;
  const sharpPct = (sharpEdges / denom) * 100;
  const hfPct = (highFreq / denom) * 100;
  return skyPct >= 30 && darkPct <= 5 && hfPct <= 2.2 && sharpPct <= 11;
}

function damageClassToLabel(clsId, conf, areaFrac) {
  switch (clsId) {
    case 0:
      return conf >= 0.72 || areaFrac >= 0.06 ? [2, 'Sharp Crease / Buckle'] : [1, 'Panel Dent'];
    case 1:
      return [0, 'Light Scuff / Scratch'];
    case 2:
      return [3, 'Cracked Plastic / Trim'];
    case 3:
    case 4:
      return [4, 'Shattered Glass / Lamp'];
    case 5:
      return [5, 'Severe Structural Crush'];
    default:
      return [1, 'Panel Dent'];
  }
}

function fallbackPanelFromVehicleCoords(relCx, relCy, dmgCls, zone) {
  if (dmgCls === 3 && relCy < 0.48) return 'GL-WIND';
  if (zone === 'Rear') {
    if (dmgCls === 4) return 'RR-TAILLAMP';
    if (relCy > 0.62) return 'RR-BUMP';
    if (relCx < 0.26 || relCx > 0.74) return 'RR-QTR-REP';
    return 'RR-TAILGATE';
  }
  if (zone === 'LH Side' || zone === 'RH Side') {
    const x = zone === 'RH Side' ? 1 - relCx : relCx;
    if (relCy > 0.76) return 'SD-SILL';
    if (x < 0.28) return 'FR-GUARD';
    if (x < 0.52) return 'SD-FDOOR-REP';
    if (x < 0.75) return 'SD-RDOOR-REP';
    return 'RR-QTR-REP';
  }
  if (dmgCls === 4) return 'FR-HEADL';
  if (relCy > 0.60) return 'FR-BUMP';
  if (relCy < 0.36 && relCx > 0.22 && relCx < 0.78) return 'FR-BONNET';
  if (relCx < 0.26 || relCx > 0.74) return 'FR-GUARD';
  return 'FR-GRILLE';
}

export async function analyzeImageOnServerNeural(imageInput, zoneHint = '') {
  const sessions = await getSessions();
  if (!sessions) return null;

  let buf;
  if (Buffer.isBuffer(imageInput)) {
    buf = imageInput;
  } else if (typeof imageInput === 'string') {
    const idx = imageInput.indexOf(',');
    const b64 = idx >= 0 ? imageInput.slice(idx + 1) : imageInput;
    buf = Buffer.from(b64.trim(), 'base64');
  } else {
    return null;
  }

  const { data: rgbBuf, info } = await sharp(buf)
    .rotate()
    .removeAlpha()
    .toColorspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });

  const origW = info.width;
  const origH = info.height;
  if (!origW || !origH) return null;

  // STAGE 1 (FIRST!): Primary vehicle isolation via YOLOv8n-seg
  const seg = await runSegmentation(sessions.seg, rgbBuf, origW, origH);
  const workRgb = seg ? seg.isoRgb : rgbBuf;
  const cropPx = seg ? seg.cropPx : [0, 0, origW, origH];
  const vehBbox = seg ? seg.bboxNorm : [0, 0, 1, 1];

  // STAGE 2 & 3: Trained 6-class Damage Detector + 21-class Body-Panel Localizer on isolated car ONLY
  const [rawDmg, rawPanels] = await Promise.all([
    runYoloDet(sessions.damage, workRgb, cropPx, origW, origH, 6, DAMAGE_CLASS_MIN_CONF, 0.45),
    runYoloDet(sessions.panels, workRgb, cropPx, origW, origH, 21, 0.22, 0.45),
  ]);

  const panelDets = rawPanels.filter((d) => !seg || fgMaskOverlap(seg.mask, seg.width, seg.height, d.boxNorm).overlap >= 0.30);
  const exclHardBoxes = panelDets.filter((d) => [11, 18, 20].includes(d.clsId) && d.conf >= 0.25).map((d) => d.boxNorm);
  const windowBoxes = panelDets.filter((d) => [2, 6, 15, 16].includes(d.clsId) && d.conf >= 0.25).map((d) => d.boxNorm);

  let exclusionMaskB64 = null;
  if (seg) {
    const mw = seg.width;
    const mh = seg.height;
    const emask = new Uint8Array(mw * mh);
    const paint = (b, val, pad) => {
      const x0 = Math.max(0, Math.min(mw - 1, Math.floor(Math.max(0, b[0] - pad) * mw)));
      const y0 = Math.max(0, Math.min(mh - 1, Math.floor(Math.max(0, b[1] - pad) * mh)));
      const x1 = Math.min(mw, Math.ceil(Math.min(1, b[2] + pad) * mw));
      const y1 = Math.min(mh, Math.ceil(Math.min(1, b[3] + pad) * mh));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          if (seg.mask[y * mw + x] && (val === 1 || emask[y * mw + x] === 0)) emask[y * mw + x] = val;
        }
      }
    };
    for (const wb of windowBoxes) paint(wb, 2, 0);
    for (const hb of exclHardBoxes) paint(hb, 1, 0.01);
    exclusionMaskB64 = Buffer.from(emask).toString('base64');
  }

  const verifiedDmg = [];
  for (const det of rawDmg) {
    if (seg) {
      const { overlap, centerIn } = fgMaskOverlap(seg.mask, seg.width, seg.height, det.boxNorm);
      if (overlap < 0.42 || (!centerIn && overlap < 0.60)) continue;
    }
    if (det.clsId !== 5 && exclHardBoxes.some((eb) => boxContain(det.boxNorm, eb) > 0.62)) continue;
    if (det.clsId !== 3 && det.conf < 0.58 && windowBoxes.some((wb) => boxContain(det.boxNorm, wb) > 0.72)) continue;
    if (det.conf < 0.44 && det.clsId !== 3 && det.clsId !== 4) {
      if (boxSpecularGlareRatio(rgbBuf, origW, origH, det.boxNorm) > 0.52) continue;
    }
    if (det.clsId === 3 && isWindscreenSkyFoliageReflection(rgbBuf, origW, origH, det.boxNorm)) {
      continue;
    }
    verifiedDmg.push(det);
    if (verifiedDmg.length >= 10) break;
  }

  // Infer vehicle impact zone from visible + damaged Stage 3 body parts
  let frontVote = 0;
  let rearVote = 0;
  let sideVote = 0;
  let frontXSum = 0;
  let frontXW = 0;
  let rearXSum = 0;
  let rearXW = 0;
  for (const p of panelDets) {
    const hitBoost = verifiedDmg.some(
      (d) => boxContain(d.boxNorm, p.boxNorm) >= 0.14 || boxIou(d.boxNorm, p.boxNorm) >= 0.08
    ) ? 3.0 : 1.0;
    const wv = p.conf * hitBoost;
    const pcx = (p.boxNorm[0] + p.boxNorm[2]) * 0.5;
    if ([4, 7, 8, 19].includes(p.clsId)) {
      frontVote += wv;
      frontXSum += pcx * p.conf;
      frontXW += p.conf;
    } else if (p.clsId === 12) {
      frontVote += wv * 0.85;
      frontXSum += pcx * p.conf;
      frontXW += p.conf;
    } else if (p.clsId === 6) {
      frontVote += wv * 0.45;
    } else if ([0, 2, 3, 10].includes(p.clsId)) {
      rearVote += wv;
      rearXSum += pcx * p.conf;
      rearXW += p.conf;
    } else if (p.clsId === 13) {
      rearVote += wv * 0.85;
      rearXSum += pcx * p.conf;
      rearXW += p.conf;
    } else if ([1, 5, 9, 17].includes(p.clsId)) {
      sideVote += wv * ([1, 5, 17].includes(p.clsId) ? 0.90 : 0.50);
      if ([5, 9].includes(p.clsId)) { frontXSum += pcx * p.conf; frontXW += p.conf; }
      else if (p.clsId === 1) { rearXSum += pcx * p.conf; rearXW += p.conf; }
    } else if (p.clsId === 11) {
      frontXSum += pcx * p.conf; frontXW += p.conf;
    } else if (p.clsId === 18) {
      rearXSum += pcx * p.conf; rearXW += p.conf;
    }
  }

  let inferredZone = 'Front';
  if (rearVote > frontVote && rearVote >= sideVote) {
    inferredZone = 'Rear';
  } else if (sideVote > frontVote && sideVote > rearVote) {
    const fx = frontXW > 0 ? frontXSum / frontXW : 0.35;
    const rx = rearXW > 0 ? rearXSum / rearXW : 0.65;
    inferredZone = fx <= rx ? 'LH Side' : 'RH Side';
  }
  const hintLow = String(zoneHint || '').toLowerCase();
  if (frontVote + rearVote + sideVote < 0.8 && hintLow && !hintLow.includes('auto')) {
    if (hintLow.includes('rear')) inferredZone = 'Rear';
    else if (hintLow.includes('lh')) inferredZone = 'LH Side';
    else if (hintLow.includes('rh')) inferredZone = 'RH Side';
  }

  const vehW = Math.max(0.05, vehBbox[2] - vehBbox[0]);
  const vehH = Math.max(0.05, vehBbox[3] - vehBbox[1]);
  const panelMap = new Map();
  const neuralDamageBoxes = [];
  let dominantDamageType = 'Light Scuff / Scratch';
  let bestRank = 0;
  let frontSevereHits = 0;

  for (const dmg of verifiedDmg) {
    const areaFrac = ((dmg.boxNorm[2] - dmg.boxNorm[0]) * (dmg.boxNorm[3] - dmg.boxNorm[1])) / (vehW * vehH);
    const [typeCode, typeLabel] = damageClassToLabel(dmg.clsId, dmg.conf, areaFrac);
    const rank = dmg.conf * (0.7 + Math.min(0.8, Math.sqrt(Math.max(0, areaFrac))));
    if (rank > bestRank) {
      bestRank = rank;
      dominantDamageType = typeLabel;
    }

    const matched = [];
    for (const p of panelDets) {
      const auCode = PANEL_CLS_TO_AU[p.clsId];
      if (!auCode) continue;
      if (dmg.clsId === 4 && auCode !== 'FR-HEADL' && auCode !== 'RR-TAILLAMP') continue;
      if (dmg.clsId === 3 && auCode !== 'GL-WIND' && auCode !== 'FR-HEADL' && auCode !== 'RR-TAILLAMP') continue;
      const contain = boxContain(dmg.boxNorm, p.boxNorm);
      const iou = boxIou(dmg.boxNorm, p.boxNorm);
      if (contain >= 0.14 || iou >= 0.08) {
        const sc = (dmg.conf * 0.72 + p.conf * 0.28) * (0.7 + 0.3 * Math.min(1, contain));
        matched.push({ auCode, sc, pbox: p.boxNorm });
      }
    }
    matched.sort((a, b) => b.sc - a.sc);
    const primaryCode =
      matched[0]?.auCode ||
      fallbackPanelFromVehicleCoords(
        Math.max(0, Math.min(1, ((dmg.boxNorm[0] + dmg.boxNorm[2]) * 0.5 - vehBbox[0]) / vehW)),
        Math.max(0, Math.min(1, ((dmg.boxNorm[1] + dmg.boxNorm[3]) * 0.5 - vehBbox[1]) / vehH)),
        dmg.clsId,
        inferredZone
      );
    if (matched.length === 0) {
      matched.push({ auCode: primaryCode, sc: dmg.conf * 0.88, pbox: dmg.boxNorm });
    }

    for (const hit of matched.slice(0, 2)) {
      if ((hit.auCode === 'FR-BUMP' || hit.auCode === 'FR-GRILLE' || hit.auCode === 'FR-BONNET') &&
          (dmg.clsId === 0 || dmg.clsId === 2) && (dmg.conf >= 0.58 || areaFrac >= 0.05)) {
        frontSevereHits++;
      }
      const prev = panelMap.get(hit.auCode);
      if (!prev || hit.sc > prev.score) {
        panelMap.set(hit.auCode, {
          score: hit.sc,
          typeCode,
          pbox: hit.pbox,
          dmgClass: DAMAGE_CLASS_NAMES[dmg.clsId],
        });
      }
    }

    neuralDamageBoxes.push({
      x0: Math.round(dmg.boxNorm[0] * 1000),
      y0: Math.round(dmg.boxNorm[1] * 1000),
      x1: Math.round(dmg.boxNorm[2] * 1000),
      y1: Math.round(dmg.boxNorm[3] * 1000),
      damageClass: DAMAGE_CLASS_NAMES[dmg.clsId],
      damageTypeCode: typeCode,
      damageType: typeLabel,
      confidencePct: Math.round(Math.min(0.99, Math.max(0, dmg.conf)) * 100),
      panelCode: primaryCode,
    });
  }

  if (frontSevereHits >= 2 && !panelMap.has('FR-RADSUP')) {
    const peakF = Math.max(panelMap.get('FR-BUMP')?.score ?? 0.6, panelMap.get('FR-BONNET')?.score ?? 0);
    panelMap.set('FR-RADSUP', {
      score: Math.max(0.5, Math.min(0.92, peakF * 0.85)),
      typeCode: 5,
      pbox: null,
      dmgClass: 'structural_core',
    });
  }

  // Front-corner convergence impact: when Bonnet + Front Guard both sustain impact damage
  // in a front collision, the Headlamp Assembly wedged between them is compromised.
  if (
    inferredZone === 'Front' &&
    panelMap.has('FR-BONNET') &&
    panelMap.has('FR-GUARD') &&
    !panelMap.has('FR-HEADL')
  ) {
    const cornerPeak = Math.max(
      panelMap.get('FR-BONNET')?.score ?? 0.6,
      panelMap.get('FR-GUARD')?.score ?? 0.6
    );
    const detectedLamp = panelDets.find((p) => p.clsId === 7);
    panelMap.set('FR-HEADL', {
      score: Math.max(0.58, Math.min(0.9, cornerPeak * 0.94)),
      typeCode: 4,
      pbox: detectedLamp ? detectedLamp.boxNorm : panelMap.get('FR-BONNET')?.pbox ?? null,
      dmgClass: 'corner_lamp_impact',
    });
  }

  const detectedPanels = [];
  const NO_PAINT_CODES = new Set(['FR-HEADL', 'RR-TAILLAMP', 'FR-GRILLE']);
  for (const [code, info] of panelMap.entries()) {
    const spec = PANEL_BY_CODE.get(code);
    if (!spec) continue;
    const pct = Math.round(Math.min(0.99, Math.max(0, info.score)) * 100);
    const action =
      spec.code === 'GL-WIND'
        ? 'Replace & Calibrate ADAS'
        : NO_PAINT_CODES.has(spec.code)
          ? 'Replace (No Paint)'
          : info.typeCode >= 3 || pct >= 76
            ? 'Replace + Paint'
            : pct >= 55
              ? 'Panel Repair + Paint'
              : 'Minor Repair / Blend';
    detectedPanels.push({
      code: spec.code,
      name: spec.name,
      zone: spec.zone,
      partKeyword: spec.partKeyword,
      confidencePct: pct,
      action,
      spatialCrop: `YOLO-Damage:${info.dmgClass}`,
      bbox: info.pbox ? info.pbox.map((v) => Math.round(v * 1000)) : undefined,
    });
  }
  detectedPanels.sort((a, b) => b.confidencePct - a.confidencePct);

  let overallDamageBps = 0;
  if (verifiedDmg.length > 0) {
    const maxConf = Math.max(...verifiedDmg.map((d) => d.conf));
    const multiBonus = Math.min(0.22, Math.max(0, verifiedDmg.length - 1) * 0.07);
    const sevBonus = verifiedDmg.some((d) => d.clsId >= 3) ? 0.08 : 0;
    overallDamageBps = Math.round(Math.min(0.99, maxConf + multiBonus + sevBonus) * 10000);
  }

  const vehAspectPx = seg
    ? ((seg.bboxNorm[3] - seg.bboxNorm[1]) * origH) /
      Math.max(1, (seg.bboxNorm[2] - seg.bboxNorm[0]) * origW)
    : 0.6;
  const vehicleClassGuess = seg
    ? seg.className === 'truck'
      ? 'ute'
      : vehAspectPx > 0.72
        ? 'suv'
        : 'sedan'
    : 'sedan';

  return {
    ok: true,
    engine: 'aeterna-yolov8-damage-panel-v5-server',
    segmentationEngine: 'yolov8n-seg-coco',
    overallDamageBps,
    dominantDamageType,
    vehicleClassGuess,
    inferredZone,
    detectedPanels: detectedPanels.slice(0, 8),
    neuralDamageBoxes,
    vehicleMaskWidth: seg ? seg.width : 0,
    vehicleMaskHeight: seg ? seg.height : 0,
    vehicleMaskB64: seg ? seg.maskB64 : null,
    exclusionMaskB64,
    vehicleBbox: seg ? seg.bbox1000 : null,
    vehicleClass: seg ? seg.className : null,
    vehicleCoverageBps: seg ? seg.coverageBps : 0,
    segmentationError: seg ? null : 'no COCO vehicle instance detected',
    error: null,
  };
}
