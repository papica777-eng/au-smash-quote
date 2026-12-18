/**
 * AutoQuote AU — Surface Integrity Oracle v6.0 (Node ESM + sharp)
 *
 * Ports bare-metal vision invariants from AETERNA BRUTAL_MODULES:
 *   - `visual_oracle.soul` + `visual-phishing-detector.ts`: Windowed SSIM structural differential
 *   - `orbital_eye_kernel.mojo`: Coarse sub-frame alignment + Lanczos-3 sharpening crop zoom
 *   - `hybrid-vision-controller.ts`: Targeted 2x Crop-Zoom VLM verification ONLY on geometric anomalies
 *
 * Zero Python/CUDA dependencies — runs identically on Windows and Akash Linux (node:24-slim).
 */

import sharp from 'sharp';

const VALID_PANEL_CODES = new Set([
  'FR-BUMP',
  'FR-BONNET',
  'FR-GUARD',
  'FR-HEADL',
  'FR-GRILLE',
  'FR-RADSUP',
  'RR-BUMP',
  'RR-TAILGATE',
  'RR-QTR-REP',
  'RR-TAILLAMP',
  'SD-FDOOR-REP',
  'SD-RDOOR-REP',
  'SD-MIRROR',
  'SD-SILL',
  'GL-WIND',
]);

function toImageBuffer(imageInput) {
  if (Buffer.isBuffer(imageInput)) return imageInput;
  if (imageInput instanceof Uint8Array) return Buffer.from(imageInput);
  if (typeof imageInput === 'string' && imageInput.trim()) {
    const trimmed = imageInput.trim();
    const commaIdx = trimmed.indexOf(',');
    const b64 = commaIdx >= 0 ? trimmed.slice(commaIdx + 1) : trimmed;
    return Buffer.from(b64, 'base64');
  }
  return null;
}

/**
 * Computes windowed SSIM between two grayscale patches `a` and `b` of length `n` (values in [0, 255]).
 */
function patchSsim(a, b) {
  const n = a.length;
  if (n === 0) return 1;
  let muA = 0;
  let muB = 0;
  for (let i = 0; i < n; i++) {
    muA += a[i];
    muB += b[i];
  }
  muA /= n;
  muB /= n;

  let varA = 0;
  let varB = 0;
  let cov = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - muA;
    const db = b[i] - muB;
    varA += da * da;
    varB += db * db;
    cov += da * db;
  }
  varA /= n;
  varB /= n;
  cov /= n;

  const C1 = 6.5025; // (0.01 * 255)^2
  const C2 = 58.5225; // (0.03 * 255)^2
  const num = (2 * muA * muB + C1) * (2 * cov + C2);
  const den = (muA * muA + muB * muB + C1) * (varA + varB + C2);
  if (den <= 1e-6) return 1;
  return Math.max(0, Math.min(1, num / den));
}

/**
 * Computes contrast-normalized structural SSIM (removes uniform lighting / sun-side illumination bias)
 * by z-normalizing each half before comparing structure.
 */
function normalizePatch(arr) {
  const n = arr.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += arr[i];
  mean /= Math.max(1, n);
  let varSum = 0;
  for (let i = 0; i < n; i++) {
    const d = arr[i] - mean;
    varSum += d * d;
  }
  const std = Math.sqrt(varSum / Math.max(1, n));
  const out = new Float32Array(n);
  if (std < 4.0) {
    out.fill(128);
    return out;
  }
  const scale = 42.0 / std;
  for (let i = 0; i < n; i++) {
    out[i] = Math.max(0, Math.min(255, 128 + (arr[i] - mean) * scale));
  }
  return out;
}

/**
 * 1. Left <-> Right Symmetry SSIM Oracle (Front / Rear views)
 * Detects asymmetric crush, broken headlamp/taillamp, missing grille corner, or fender buckle
 * without any neural training, while tolerating camera off-center shifts and directional sunlight.
 */
export async function computeSymmetrySsim(imageInput, vehicleBbox1000 = null, zone = '') {
  const zLow = String(zone || '').toLowerCase();
  if (zLow.includes('side') || zLow.includes('vin') || zLow.includes('odometer') || zLow.includes('underbody')) {
    return {
      applicable: false,
      reason: 'non_symmetric_view',
      symmetrySsim: 1,
      asymmetryBps: 0,
      bestShiftPx: 0,
      anomalyBox1000: null,
    };
  }

  const buf = toImageBuffer(imageInput);
  if (!buf) {
    return { applicable: false, reason: 'invalid_image', symmetrySsim: 1, asymmetryBps: 0, bestShiftPx: 0, anomalyBox1000: null };
  }

  const meta = await sharp(buf).rotate().metadata();
  const origW = meta.width || 0;
  const origH = meta.height || 0;
  if (origW < 32 || origH < 32) {
    return { applicable: false, reason: 'image_too_small', symmetrySsim: 1, asymmetryBps: 0, bestShiftPx: 0, anomalyBox1000: null };
  }

  // Crop strictly to the vehicle bounding box (or central 76% if bbox absent)
  let bx0 = 120;
  let by0 = 140;
  let bx1 = 880;
  let by1 = 880;
  if (Array.isArray(vehicleBbox1000) && vehicleBbox1000.length === 4 && vehicleBbox1000[2] > vehicleBbox1000[0] + 100) {
    [bx0, by0, bx1, by1] = vehicleBbox1000.map((v) => Math.max(0, Math.min(1000, Math.round(v))));
  }

  // Reject extreme 3/4 oblique aspect ratios where left/right halves are naturally asymmetric
  const leftPx = Math.max(0, Math.floor((bx0 / 1000) * origW));
  const topPx = Math.max(0, Math.floor((by0 / 1000) * origH));
  const cropW = Math.max(24, Math.min(origW - leftPx, Math.round(((bx1 - bx0) / 1000) * origW)));
  const cropH = Math.max(24, Math.min(origH - topPx, Math.round(((by1 - by0) / 1000) * origH)));

  const W = 128;
  const H = 96;
  const { data: gray } = await sharp(buf)
    .rotate()
    .extract({ left: leftPx, top: topPx, width: cropW, height: cropH })
    .resize(W, H, { fit: 'fill' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Search horizontal symmetry axis offset around W/2 in [-10..+10] px
  const tile = 16;
  const colsHalf = 3; // 3x16 = 48px per side (margin around edges to avoid bg bleed)
  const rows = 4; // rows 1..4 (y=16..80, avoiding top roof sky & bottom shadow)
  let bestShift = 0;
  let bestMeanSsim = -1;
  let bestTileDiffs = null;

  for (let shift = -10; shift <= 10; shift += 2) {
    const axis = Math.floor(W / 2) + shift;
    let sumSsim = 0;
    let count = 0;
    const diffs = [];

    for (let r = 0; r < rows; r++) {
      const y0 = 16 + r * tile;
      for (let c = 0; c < colsHalf; c++) {
        const lx0 = axis - (c + 1) * tile;
        const rx0 = axis + c * tile;
        if (lx0 < 2 || rx0 + tile > W - 2) continue;

        const leftPatch = new Float32Array(tile * tile);
        const rightPatch = new Float32Array(tile * tile);
        let p = 0;
        for (let ty = 0; ty < tile; ty++) {
          const rowOff = (y0 + ty) * W;
          for (let tx = 0; tx < tile; tx++) {
            leftPatch[p] = gray[rowOff + lx0 + tx];
            // Horizontally mirror right patch so headlights & corners align 1:1
            rightPatch[p] = gray[rowOff + rx0 + (tile - 1 - tx)];
            p++;
          }
        }
        const ssim = patchSsim(normalizePatch(leftPatch), normalizePatch(rightPatch));
        sumSsim += ssim;
        count++;
        diffs.push({ r, c, lx0, rx0, y0, ssim, diff: 1 - ssim });
      }
    }

    const meanSsim = count > 0 ? sumSsim / count : 0;
    if (meanSsim > bestMeanSsim) {
      bestMeanSsim = meanSsim;
      bestShift = shift;
      bestTileDiffs = diffs;
    }
  }

  // If global symmetry is very low (< 0.42), the car is photographed at an oblique 3/4 angle,
  // NOT straight front/rear — gracefully decline symmetry judgment to prevent false positives!
  if (!bestTileDiffs || bestTileDiffs.length < 4 || bestMeanSsim < 0.42) {
    return {
      applicable: false,
      reason: 'oblique_camera_angle',
      symmetrySsim: Number(Math.max(0, bestMeanSsim).toFixed(4)),
      asymmetryBps: 0,
      bestShiftPx: bestShift,
      anomalyBox1000: null,
    };
  }

  // Localized anomaly: compare worst tile against median tile (outlier spike = single-side impact!)
  const sortedByDiff = [...bestTileDiffs].sort((a, b) => a.diff - b.diff);
  const medianDiff = sortedByDiff[Math.floor(sortedByDiff.length / 2)].diff;
  const worst = sortedByDiff[sortedByDiff.length - 1];
  const outlierSpike = Math.max(0, worst.diff - medianDiff);

  // Calibrated asymmetry score: high ONLY when overall car is symmetric (medianDiff small)
  // AND one localized zone exhibits sharp structural break (outlierSpike large)
  const rawAsym = Math.max(0, Math.min(1, outlierSpike * 1.85 + Math.max(0, worst.diff - 0.52) * 0.65));
  const asymmetryBps = Math.round(rawAsym * 10000);

  // Determine which side (left or right) has higher local edge chaos (damage vs intact mirror)
  const edgeEnergy = (xStart, yStart) => {
    let e = 0;
    for (let ty = 1; ty < tile - 1; ty++) {
      const rowOff = (yStart + ty) * W;
      for (let tx = 1; tx < tile - 1; tx++) {
        const idx = rowOff + xStart + tx;
        e += Math.abs(gray[idx + 1] - gray[idx - 1]) + Math.abs(gray[idx + W] - gray[idx - W]);
      }
    }
    return e;
  };
  const leftE = edgeEnergy(worst.lx0, worst.y0);
  const rightE = edgeEnergy(worst.rx0, worst.y0);
  const targetX0 = leftE >= rightE ? worst.lx0 : worst.rx0;

  // Map crop coords back into full-image 0..1000 normalized box
  const bw = bx1 - bx0;
  const bh = by1 - by0;
  const anomalyBox1000 = [
    Math.max(0, Math.min(1000, Math.round(bx0 + (targetX0 / W) * bw))),
    Math.max(0, Math.min(1000, Math.round(by0 + (worst.y0 / H) * bh))),
    Math.max(0, Math.min(1000, Math.round(bx0 + ((targetX0 + tile) / W) * bw))),
    Math.max(0, Math.min(1000, Math.round(by0 + ((worst.y0 + tile) / H) * bh))),
  ];

  return {
    applicable: true,
    symmetrySsim: Number(bestMeanSsim.toFixed(4)),
    medianDiff: Number(medianDiff.toFixed(4)),
    peakTileDiff: Number(worst.diff.toFixed(4)),
    outlierSpike: Number(outlierSpike.toFixed(4)),
    asymmetryBps,
    bestShiftPx: bestShift,
    anomalySide: leftE >= rightE ? 'left_in_frame' : 'right_in_frame',
    anomalyBox1000,
  };
}

/**
 * 2. Before / After Baseline Structural SSIM Differential
 * Built for fleet handovers, rentals, dealerships, and workshop intake vs completion audits.
 * Aligns minor camera jitter (coarse shift search) and exposure drift (gain-invariant patches),
 * then outputs changed bounding boxes, SSIM, PSNR, and a visual diff overlay PNG.
 */
export async function computeBeforeAfterDiff(baselineInput, currentInput) {
  const baseBuf = toImageBuffer(baselineInput);
  const currBuf = toImageBuffer(currentInput);
  if (!baseBuf || !currBuf) {
    return { ok: false, error: 'Both baseline and current images are required.' };
  }

  const W = 192;
  const H = 144;
  const [baseRes, currRes, currRgbRes] = await Promise.all([
    sharp(baseBuf).rotate().resize(W, H, { fit: 'fill' }).greyscale().raw().toBuffer({ resolveWithObject: true }),
    sharp(currBuf).rotate().resize(W, H, { fit: 'fill' }).greyscale().raw().toBuffer({ resolveWithObject: true }),
    sharp(currBuf).rotate().resize(W, H, { fit: 'fill' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
  ]);

  const gA = baseRes.data;
  const gB = currRes.data;

  // Coarse 2D translation alignment search (dx, dy in [-4..+4], step 2) minimizing MAD
  let bestDx = 0;
  let bestDy = 0;
  let bestMad = Number.POSITIVE_INFINITY;
  for (let dy = -4; dy <= 4; dy += 2) {
    for (let dx = -4; dx <= 4; dx += 2) {
      let sum = 0;
      let cnt = 0;
      for (let y = 8; y < H - 8; y += 3) {
        const ya = y + dy;
        for (let x = 8; x < W - 8; x += 3) {
          sum += Math.abs(gA[ya * W + (x + dx)] - gB[y * W + x]);
          cnt++;
        }
      }
      const mad = sum / Math.max(1, cnt);
      if (mad < bestMad) {
        bestMad = mad;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  // Global PSNR + windowed 12x12 tile SSIM map
  let mseSum = 0;
  let mseCnt = 0;
  for (let y = 6; y < H - 6; y++) {
    for (let x = 6; x < W - 6; x++) {
      const d = gA[(y + bestDy) * W + (x + bestDx)] - gB[y * W + x];
      mseSum += d * d;
      mseCnt++;
    }
  }
  const mse = mseSum / Math.max(1, mseCnt);
  const psnrDb = mse < 0.01 ? 60.0 : Number((10 * Math.log10((255 * 255) / mse)).toFixed(2));

  const tile = 12;
  const cols = Math.floor((W - 12) / tile);
  const rows = Math.floor((H - 12) / tile);
  const tileDiffs = new Float32Array(cols * rows);
  let totalSsim = 0;
  let activeTiles = 0;

  for (let r = 0; r < rows; r++) {
    const y0 = 6 + r * tile;
    for (let c = 0; c < cols; c++) {
      const x0 = 6 + c * tile;
      const pA = new Float32Array(tile * tile);
      const pB = new Float32Array(tile * tile);
      let meanDelta = 0;
      let k = 0;
      for (let ty = 0; ty < tile; ty++) {
        for (let tx = 0; tx < tile; tx++) {
          const va = gA[(y0 + ty + bestDy) * W + (x0 + tx + bestDx)];
          const vb = gB[(y0 + ty) * W + (x0 + tx)];
          pA[k] = va;
          pB[k] = vb;
          meanDelta += Math.abs(va - vb);
          k++;
        }
      }
      meanDelta /= tile * tile;
      const rawSsim = patchSsim(pA, pB);
      const normSsim = patchSsim(normalizePatch(pA), normalizePatch(pB));
      // Blend raw & gain-invariant SSIM so exposure shifts don't fake damage while real dents/scratches pop
      const ssim = Math.min(rawSsim, normSsim * 0.72 + rawSsim * 0.28);
      const structuralDiff = Math.max(0, 1 - ssim);
      const effDiff = meanDelta < 6.0 && structuralDiff < 0.14 ? 0 : structuralDiff;
      tileDiffs[r * cols + c] = effDiff;
      totalSsim += ssim;
      if (effDiff >= 0.24) activeTiles++;
    }
  }

  const globalSsim = Number((totalSsim / Math.max(1, cols * rows)).toFixed(4));

  // Connected-component clustering over changed tiles
  const visited = new Uint8Array(cols * rows);
  const changedRegions = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (visited[idx] || tileDiffs[idx] < 0.24) continue;
      const queue = [idx];
      visited[idx] = 1;
      let minC = c;
      let maxC = c;
      let minR = r;
      let maxR = r;
      let peakDiff = 0;
      let sumDiff = 0;
      let cnt = 0;

      while (queue.length > 0) {
        const cur = queue.shift();
        const cr = Math.floor(cur / cols);
        const cc = cur % cols;
        minC = Math.min(minC, cc);
        maxC = Math.max(maxC, cc);
        minR = Math.min(minR, cr);
        maxR = Math.max(maxR, cr);
        peakDiff = Math.max(peakDiff, tileDiffs[cur]);
        sumDiff += tileDiffs[cur];
        cnt++;

        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const nr = cr + dr;
          const nc = cc + dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
            const ni = nr * cols + nc;
            if (!visited[ni] && tileDiffs[ni] >= 0.20) {
              visited[ni] = 1;
              queue.push(ni);
            }
          }
        }
      }

      const avgDiff = sumDiff / Math.max(1, cnt);
      const changeBps = Math.min(10000, Math.round((peakDiff * 0.65 + avgDiff * 0.35) * 10000));
      changedRegions.push({
        x0: Math.round(((6 + minC * tile) / W) * 1000),
        y0: Math.round(((6 + minR * tile) / H) * 1000),
        x1: Math.round(((6 + (maxC + 1) * tile) / W) * 1000),
        y1: Math.round(((6 + (maxR + 1) * tile) / H) * 1000),
        tileCount: cnt,
        changeBps,
      });
    }
  }
  changedRegions.sort((a, b) => b.changeBps - a.changeBps);

  const peakRegionBps = changedRegions[0]?.changeBps || 0;
  const areaRatio = activeTiles / Math.max(1, cols * rows);
  const diffBps = Math.min(10000, Math.round((1 - globalSsim) * 7000 + peakRegionBps * 0.45 + areaRatio * 2000));
  const verdict =
    changedRegions.length === 0 || diffBps < 1800
      ? 'UNCHANGED'
      : diffBps < 3800
        ? 'MINOR_COSMETIC_CHANGE'
        : 'DAMAGE_DETECTED';

  // Render translucent crimson/amber diff heatmap onto current image
  const overlay = Buffer.from(currRgbRes.data);
  for (let r = 0; r < rows; r++) {
    const y0 = 6 + r * tile;
    for (let c = 0; c < cols; c++) {
      const d = tileDiffs[r * cols + c];
      if (d < 0.22) continue;
      const alpha = Math.min(0.68, 0.25 + d * 0.55);
      const cr = d >= 0.45 ? 239 : 245;
      const cg = d >= 0.45 ? 68 : 158;
      const cb = d >= 0.45 ? 68 : 11;
      for (let ty = 0; ty < tile; ty++) {
        for (let tx = 0; tx < tile; tx++) {
          const b = ((y0 + ty) * W + (c * tile + 6 + tx)) * 4;
          overlay[b] = Math.round(overlay[b] * (1 - alpha) + cr * alpha);
          overlay[b + 1] = Math.round(overlay[b + 1] * (1 - alpha) + cg * alpha);
          overlay[b + 2] = Math.round(overlay[b + 2] * (1 - alpha) + cb * alpha);
          overlay[b + 3] = 255;
        }
      }
    }
  }

  const diffPng = await sharp(overlay, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();

  return {
    ok: true,
    engine: 'aeterna-surface-oracle-ssim-v6',
    ssim: globalSsim,
    psnrDb,
    diffBps,
    alignmentShiftPx: { dx: bestDx, dy: bestDy },
    verdict,
    changedRegionCount: changedRegions.length,
    changedRegions: changedRegions.slice(0, 6),
    diffMapDataUrl: `data:image/png;base64,${diffPng.toString('base64')}`,
  };
}

/**
 * 3. Targeted 2x Crop-Zoom VLM Anomaly Verifier
 * Called ONLY when Surface Integrity geometry (Zig Hessian/Frangi/Isophote or Symmetry SSIM)
 * spots an anomaly missed by YOLOv8. Crops the localized hotspot with 15% context margin,
 * upscales 2x with Lanczos-3 + subtle sharpen, and verifies via Gemini VLM whether it is real damage.
 */
export async function verifyAnomalyCropWithVlm({
  imageInput,
  anomalyBox1000,
  surfaceMetrics = {},
  zone = '',
  make = '',
  model = '',
  year = '',
} = {}) {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  const buf = toImageBuffer(imageInput);
  if (!apiKey || !buf || !Array.isArray(anomalyBox1000) || anomalyBox1000.length !== 4) {
    return null;
  }

  const meta = await sharp(buf).rotate().metadata();
  const origW = meta.width || 0;
  const origH = meta.height || 0;
  if (origW < 48 || origH < 48) return null;

  const [rx0, ry0, rx1, ry1] = anomalyBox1000;
  const padX = Math.max(80, Math.round((rx1 - rx0) * 0.25));
  const padY = Math.max(80, Math.round((ry1 - ry0) * 0.25));
  const cx0 = Math.max(0, rx0 - padX);
  const cy0 = Math.max(0, ry0 - padY);
  const cx1 = Math.min(1000, rx1 + padX);
  const cy1 = Math.min(1000, ry1 + padY);

  const left = Math.max(0, Math.floor((cx0 / 1000) * origW));
  const top = Math.max(0, Math.floor((cy0 / 1000) * origH));
  const width = Math.max(32, Math.min(origW - left, Math.round(((cx1 - cx0) / 1000) * origW)));
  const height = Math.max(32, Math.min(origH - top, Math.round(((cy1 - cy0) / 1000) * origH)));

  const zoomW = Math.min(960, Math.max(256, width * 2));
  const zoomH = Math.min(960, Math.max(256, height * 2));

  const cropJpg = await sharp(buf)
    .rotate()
    .extract({ left, top, width, height })
    .resize(zoomW, zoomH, { kernel: sharp.kernel.lanczos3, fit: 'fill' })
    .sharpen({ sigma: 0.85 })
    .jpeg({ quality: 88 })
    .toBuffer();

  const b64 = cropJpg.toString('base64');
  const prompt = [
    'You are an Australian certified collision repair assessor inspecting a 2x zoomed close-up crop of a vehicle body panel.',
    `Context: Zone=${zone || 'Auto'}, Vehicle=${year || ''} ${make || ''} ${model || ''}.`,
    `Surface Integrity telemetry flagged: GaussianDent=${surfaceMetrics.gaussianDentBps || 0}bps, FrangiScratch=${surfaceMetrics.frangiScratchBps || 0}bps, IsophoteBend=${surfaceMetrics.isophoteBendBps || 0}bps.`,
    'STRICT VERIFICATION RULES:',
    '1. Set verifiedDamage=true ONLY if you clearly see a REAL physical defect: shallow dent / hail dimple, paint scratch/keying, crack, bent reflection kink, or buckled seam.',
    '2. Set verifiedDamage=false if it is ONLY intact clearcoat sky/tree/building reflection, water droplets, dirt, factory body line, trim badge, or lighting shadow.',
    '3. Return strict JSON: { "verifiedDamage": boolean, "confidencePct": 0..99, "panelCode": "FR-BUMP|FR-BONNET|FR-GUARD|FR-HEADL|FR-GRILLE|FR-RADSUP|RR-BUMP|RR-TAILGATE|RR-QTR-REP|RR-TAILLAMP|SD-FDOOR-REP|SD-RDOOR-REP|SD-MIRROR|SD-SILL|GL-WIND", "damageType": "Light Scuff / Scratch|Panel Dent|Sharp Crease / Buckle|Cracked Plastic / Trim|Shattered Glass / Lamp|Severe Structural Crush", "action": "Minor Repair / Blend|Panel Repair + Paint|Replace + Paint|Replace (No Paint)|Replace & Calibrate ADAS", "notes": "short 1-sentence justification" }',
  ].join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14_000);
  try {
    const modelId = process.env.GEMINI_VISION_MODEL || process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              { inlineData: { mimeType: 'image/jpeg', data: b64 } },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 1024,
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!resp.ok) return null;
    const json = await resp.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!rawText) return null;
    const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const parsed = JSON.parse(cleaned);
    const code = String(parsed.panelCode || '').trim().toUpperCase();
    return {
      engine: `surface-crop-zoom-vlm:${modelId}`,
      verifiedDamage: Boolean(parsed.verifiedDamage),
      confidencePct: Math.min(99, Math.max(0, Math.round(Number(parsed.confidencePct || 0)))),
      panelCode: VALID_PANEL_CODES.has(code) ? code : null,
      damageType: String(parsed.damageType || 'Panel Dent'),
      action: String(parsed.action || 'Panel Repair + Paint'),
      notes: String(parsed.notes || ''),
      cropBox1000: [cx0, cy0, cx1, cy1],
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
