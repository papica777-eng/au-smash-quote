import { AU_LABOUR_TIMES, AU_VEHICLE_CLASSES, scaleLabourHours } from '../data/auLabourTimes';
import {
  analyzeImageWithDesktopCandle,
  analyzeImageWithServerNeural,
  assessDamageWithServer,
  hasDesktopCandleVision,
} from './apiClient';
import type { DesktopCandleVisionResult, NeuralDamageBoxHit } from './apiClient';
import {
  arbitrate_bft_damage_consensus,
  arbitrate_bft_surface_consensus,
  arbitrate_panel_decision,
  compute_evidence_merkle_root,
  govern_scan_resolution,
} from './gleam/autoquote_vision_consensus/autoquote_vision_consensus.mjs';
import { toList } from './gleam/prelude.mjs';
import type {
  BftConsensusReport,
  DamageBoundingBox,
  DamagePhoto,
  DamagePixelMetrics,
  DamageTriageZone,
  DamageTypeLabel,
  DamageZone,
  DetectedDamagedPanel,
  Estimate,
  LabourLineItem,
  PanelRepairAction,
  PartLineItem,
  WorkshopProfile,
} from './types';
import type { SmashWasmEngine } from './wasmEngine';

export interface PanelCatalogEntry {
  idx: number;
  code: string;
  replaceCode?: string;
  name: string;
  zone: string;
  partKeyword: string;
  isGlassOrLamp: boolean;
  isStructural: boolean;
  fallbackPartPriceCents: number;
  hiddenNote: string;
}

export const AU_PANEL_CATALOG: PanelCatalogEntry[] = [
  {
    idx: 0,
    code: 'FR-BUMP',
    name: 'Front Bumper Bar',
    zone: 'Front',
    partKeyword: 'front bumper',
    isGlassOrLamp: false,
    isStructural: false,
    fallbackPartPriceCents: 89000,
    hiddenNote: 'Inspect front reinforcement beam, impact absorber, brackets & AEB radar behind cover.',
  },
  {
    idx: 1,
    code: 'FR-BONNET',
    name: 'Bonnet / Hood Panel',
    zone: 'Front',
    partKeyword: 'bonnet',
    isGlassOrLamp: false,
    isStructural: false,
    fallbackPartPriceCents: 128000,
    hiddenNote: 'Inspect bonnet hinges, latch assembly & upper radiator tie bar alignment.',
  },
  {
    idx: 2,
    code: 'FR-GUARD',
    name: 'Front Guard / Fender',
    zone: 'Front',
    partKeyword: 'front guard',
    isGlassOrLamp: false,
    isStructural: false,
    fallbackPartPriceCents: 64000,
    hiddenNote: 'Check inner wheel arch liner, guard brackets & adjacent front door colour blend.',
  },
  {
    idx: 3,
    code: 'FR-HEADL',
    name: 'Headlamp Assembly',
    zone: 'Front',
    partKeyword: 'headlight',
    isGlassOrLamp: true,
    isStructural: false,
    fallbackPartPriceCents: 115000,
    hiddenNote: 'Inspect upper/lower headlamp mounting tabs, ballast module & beam aim calibration.',
  },
  {
    idx: 4,
    code: 'FR-GRILLE',
    name: 'Front Grille & Badge',
    zone: 'Front',
    partKeyword: 'grille',
    isGlassOrLamp: false,
    isStructural: false,
    fallbackPartPriceCents: 42000,
    hiddenNote: 'Check active grille shutters, radar emblem mount & front parking camera harness.',
  },
  {
    idx: 5,
    code: 'FR-RADSUP',
    name: 'Radiator Support & Core',
    zone: 'Front',
    partKeyword: 'radiator support',
    isGlassOrLamp: false,
    isStructural: true,
    fallbackPartPriceCents: 98000,
    hiddenNote: 'High structural risk: check A/C condenser, cooling pack, front rail ends & jig measurement.',
  },
  {
    idx: 6,
    code: 'RR-BUMP',
    name: 'Rear Bumper Bar',
    zone: 'Rear',
    partKeyword: 'rear bumper',
    isGlassOrLamp: false,
    isStructural: false,
    fallbackPartPriceCents: 87519,
    hiddenNote: 'Strip bumper to inspect beaver panel, impact reo bar, parking sensors & BSM radar mounts.',
  },
  {
    idx: 7,
    code: 'RR-TAILGATE',
    name: 'Tailgate / Bootlid',
    zone: 'Rear',
    partKeyword: 'tailgate',
    isGlassOrLamp: false,
    isStructural: false,
    fallbackPartPriceCents: 201101,
    hiddenNote: 'Inspect tailgate hinges, striker lock, reverse camera, rear screen glass & boot floor.',
  },
  {
    idx: 8,
    code: 'RR-QTR-REP',
    replaceCode: 'RR-QTR-RPL',
    name: 'Rear Quarter Panel',
    zone: 'Rear',
    partKeyword: 'quarter panel',
    isGlassOrLamp: false,
    isStructural: true,
    fallbackPartPriceCents: 158000,
    hiddenNote: 'Inspect inner wheelhouse, quarter glass aperture, seam sealing & cant rail colour blend.',
  },
  {
    idx: 9,
    code: 'RR-TAILLAMP',
    name: 'Tail Lamp Assembly',
    zone: 'Rear',
    partKeyword: 'tail light',
    isGlassOrLamp: true,
    isStructural: false,
    fallbackPartPriceCents: 42813,
    hiddenNote: 'Check lamp pocket seal for water ingress & rear harness plug integrity.',
  },
  {
    idx: 10,
    code: 'SD-FDOOR-REP',
    replaceCode: 'SD-FDOOR-RPL',
    name: 'Front Door Panel',
    zone: 'Side',
    partKeyword: 'front door',
    isGlassOrLamp: false,
    isStructural: false,
    fallbackPartPriceCents: 145000,
    hiddenNote: 'Inspect intrusion beam, hinges, window regulator, mirror mount & B-pillar gap.',
  },
  {
    idx: 11,
    code: 'SD-RDOOR-REP',
    replaceCode: 'SD-RDOOR-RPL',
    name: 'Rear Door Panel',
    zone: 'Side',
    partKeyword: 'rear door',
    isGlassOrLamp: false,
    isStructural: false,
    fallbackPartPriceCents: 138000,
    hiddenNote: 'Check dogleg aperture, lock striker, side curtain airbag sensors & adjacent blend.',
  },
  {
    idx: 12,
    code: 'SD-MIRROR',
    name: 'Exterior Door Mirror',
    zone: 'Side',
    partKeyword: 'door mirror',
    isGlassOrLamp: true,
    isStructural: false,
    fallbackPartPriceCents: 48500,
    hiddenNote: 'Verify 360° camera / Blind-Spot Monitor (BSM) indicator wiring & door mount flange.',
  },
  {
    idx: 13,
    code: 'SD-SILL',
    name: 'Sill / Rocker Panel',
    zone: 'Side',
    partKeyword: 'rocker panel',
    isGlassOrLamp: false,
    isStructural: true,
    fallbackPartPriceCents: 72000,
    hiddenNote: 'Measure underbody pinch-weld jacking points & lower A/B pillar alignment on hoist.',
  },
  {
    idx: 14,
    code: 'GL-WIND',
    name: 'Front Windscreen Glass',
    zone: 'Glass',
    partKeyword: 'windscreen',
    isGlassOrLamp: true,
    isStructural: false,
    fallbackPartPriceCents: 94000,
    hiddenNote: 'Requires lane-keep / ADAS camera static & dynamic recalibration after glass refit.',
  },
];

export const DAMAGE_TYPE_LABELS: DamageTypeLabel[] = [
  'Light Scuff / Scratch',
  'Panel Dent',
  'Sharp Crease / Buckle',
  'Cracked Plastic / Trim',
  'Shattered Glass / Lamp',
  'Severe Structural Crush',
];

export function zoneToZoneId(zone: DamageZone): number {
  switch (zone) {
    case 'Front':
    case 'Auto-Detect (AI)':
      return 0;
    case 'Rear':
      return 1;
    case 'LH Side':
      return 2;
    case 'RH Side':
      return 3;
    case 'Roof / Glass':
      return 4;
    default:
      return 5;
  }
}

// ─── ZIG 0.15 WASM 3D DIFFERENTIAL GEOMETRY LOADER ────────────────────────────

export interface ZigDamageFrameOutput {
  overallSeverityBps: number;
  overallTier: 0 | 1 | 2 | 3;
  regionCount: number;
  maxCavityDepthBps: number;
  totalDamageAreaBps: number;
  globalPaintLossBps: number;
  globalGlassShatterBps: number;
  globalCreaseBps: number;
  specularGlareBps: number;
  focusSharpnessBps: number;
  dominantDamageTypeCode: number;
  structuralCrushFlag: boolean;
  glareMaskedBps: number;
  wheelMaskedBps: number;
  wheelsExcludedCount: number;
  soulPolicyMask: number;
  regions: DamageBoundingBox[];
  regionsFlat: Uint32Array;
  heatmapRgba: Uint8ClampedArray;
  normalMapRgba: Uint8ClampedArray;
  aoCavityRgba: Uint8ClampedArray;
  surfaceIntegrityRgba: Uint8ClampedArray;
  surfaceScoreBps: number;
  gaussianDentBps: number;
  frangiScratchBps: number;
  isophoteBendBps: number;
  surfaceHotspotBox1000: [number, number, number, number] | null;
  isZigWasmActive: boolean;
}

interface ZigWasmInstance {
  memory: WebAssembly.Memory;
  get_max_dim: () => number;
  get_input_rgba_ptr: () => number;
  get_overlay_rgba_ptr: () => number;
  get_regions_ptr: () => number;
  get_summary_ptr: () => number;
  get_surface_metrics_ptr?: () => number;
  analyze_damage_frame: (w: number, h: number, mode: number) => number;
  render_forensic_overlay: (mode: number) => number;
  get_fg_mask_ptr?: () => number;
  set_fg_mask_active?: (active: number) => void;
  get_excl_mask_ptr?: () => number;
  set_excl_mask_active?: (active: number) => void;
  get_vehicle_bbox_ptr?: () => number;
}

let cachedZigPromise: Promise<ZigWasmInstance | null> | null = null;

function resolveZigWasmUrl(): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
  return `${base}/wasm/aeterna_zig_damage_cv.wasm`;
}

export function loadZigDamageWasm(): Promise<ZigWasmInstance | null> {
  if (typeof window === 'undefined' || typeof WebAssembly === 'undefined') {
    return Promise.resolve(null);
  }
  if (cachedZigPromise) return cachedZigPromise;

  cachedZigPromise = (async () => {
    try {
      const url = resolveZigWasmUrl();
      let instance: WebAssembly.Instance;
      if (typeof WebAssembly.instantiateStreaming === 'function') {
        try {
          const res = await WebAssembly.instantiateStreaming(fetch(url));
          instance = res.instance;
        } catch {
          const resp = await fetch(url);
          if (!resp.ok) return null;
          const buf = await resp.arrayBuffer();
          const res = await WebAssembly.instantiate(buf);
          instance = res.instance;
        }
      } else {
        const resp = await fetch(url);
        if (!resp.ok) return null;
        const buf = await resp.arrayBuffer();
        const res = await WebAssembly.instantiate(buf);
        instance = res.instance;
      }

      const ex = instance.exports as Record<string, unknown>;
      if (
        !(ex.memory instanceof WebAssembly.Memory) ||
        typeof ex.analyze_damage_frame !== 'function' ||
        typeof ex.render_forensic_overlay !== 'function' ||
        typeof ex.get_input_rgba_ptr !== 'function' ||
        typeof ex.get_overlay_rgba_ptr !== 'function' ||
        typeof ex.get_regions_ptr !== 'function' ||
        typeof ex.get_summary_ptr !== 'function'
      ) {
        return null;
      }

      return {
        memory: ex.memory,
        get_max_dim: (ex.get_max_dim as () => number) || (() => 320),
        get_input_rgba_ptr: ex.get_input_rgba_ptr as () => number,
        get_overlay_rgba_ptr: ex.get_overlay_rgba_ptr as () => number,
        get_regions_ptr: ex.get_regions_ptr as () => number,
        get_summary_ptr: ex.get_summary_ptr as () => number,
        analyze_damage_frame: ex.analyze_damage_frame as (w: number, h: number, m: number) => number,
        render_forensic_overlay: ex.render_forensic_overlay as (m: number) => number,
        get_fg_mask_ptr:
          typeof ex.get_fg_mask_ptr === 'function' ? (ex.get_fg_mask_ptr as () => number) : undefined,
        set_fg_mask_active:
          typeof ex.set_fg_mask_active === 'function'
            ? (ex.set_fg_mask_active as (a: number) => void)
            : undefined,
        get_excl_mask_ptr:
          typeof ex.get_excl_mask_ptr === 'function' ? (ex.get_excl_mask_ptr as () => number) : undefined,
        set_excl_mask_active:
          typeof ex.set_excl_mask_active === 'function'
            ? (ex.set_excl_mask_active as (a: number) => void)
            : undefined,
        get_vehicle_bbox_ptr:
          typeof ex.get_vehicle_bbox_ptr === 'function' ? (ex.get_vehicle_bbox_ptr as () => number) : undefined,
        get_surface_metrics_ptr:
          typeof ex.get_surface_metrics_ptr === 'function'
            ? (ex.get_surface_metrics_ptr as () => number)
            : undefined,
      };
    } catch {
      return null;
    }
  })();

  return cachedZigPromise;
}

function decodeResampledByteMask(
  maskB64: string | null | undefined,
  srcW: number | undefined,
  srcH: number | undefined,
  dstW: number,
  dstH: number,
  binary = true
): Uint8Array | null {
  if (!maskB64 || !srcW || !srcH || srcW < 8 || srcH < 8) return null;
  try {
    const bin = atob(maskB64);
    if (bin.length < srcW * srcH) return null;
    const out = new Uint8Array(dstW * dstH);
    for (let y = 0; y < dstH; y++) {
      const sy = Math.min(srcH - 1, Math.floor((y * srcH) / dstH));
      for (let x = 0; x < dstW; x++) {
        const sx = Math.min(srcW - 1, Math.floor((x * srcW) / dstW));
        const v = bin.charCodeAt(sy * srcW + sx);
        out[y * dstW + x] = binary ? (v !== 0 ? 1 : 0) : v;
      }
    }
    return out;
  } catch {
    return null;
  }
}

export function runZigDamageFrame(
  zig: ZigWasmInstance | null,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  fgMask?: Uint8Array | null,
  exclMask?: Uint8Array | null
): ZigDamageFrameOutput {
  const byteLen = width * height * 4;
  if (!zig || width < 16 || height < 16 || width > zig.get_max_dim() || height > zig.get_max_dim()) {
    return {
      overallSeverityBps: 0,
      overallTier: 0,
      regionCount: 0,
      maxCavityDepthBps: 0,
      totalDamageAreaBps: 0,
      globalPaintLossBps: 0,
      globalGlassShatterBps: 0,
      globalCreaseBps: 0,
      specularGlareBps: 0,
      focusSharpnessBps: 5000,
      dominantDamageTypeCode: 0,
      structuralCrushFlag: false,
      glareMaskedBps: 0,
      wheelMaskedBps: 0,
      wheelsExcludedCount: 0,
      soulPolicyMask: 0,
      regions: [],
      regionsFlat: new Uint32Array(0),
      heatmapRgba: new Uint8ClampedArray(byteLen),
      normalMapRgba: new Uint8ClampedArray(byteLen),
      aoCavityRgba: new Uint8ClampedArray(byteLen),
      surfaceIntegrityRgba: new Uint8ClampedArray(byteLen),
      surfaceScoreBps: 0,
      gaussianDentBps: 0,
      frangiScratchBps: 0,
      isophoteBendBps: 0,
      surfaceHotspotBox1000: null,
      isZigWasmActive: false,
    };
  }

  const inPtr = zig.get_input_rgba_ptr();
  const outPtr = zig.get_overlay_rgba_ptr();
  const regPtr = zig.get_regions_ptr();
  const sumPtr = zig.get_summary_ptr();

  new Uint8Array(zig.memory.buffer, inPtr, byteLen).set(rgba.subarray(0, byteLen));

  // Load pixel-exact foreground vehicle mask (if provided by YOLOv8n-seg) before running 3D-CV
  if (fgMask && fgMask.length === width * height && zig.get_fg_mask_ptr && zig.set_fg_mask_active) {
    new Uint8Array(zig.memory.buffer, zig.get_fg_mask_ptr(), width * height).set(fgMask);
    zig.set_fg_mask_active(1);
  } else if (zig.set_fg_mask_active) {
    zig.set_fg_mask_active(0);
  }

  // Load neural wheel/plate/window exclusion mask (if provided by autoquote_panels.onnx)
  if (exclMask && exclMask.length === width * height && zig.get_excl_mask_ptr && zig.set_excl_mask_active) {
    new Uint8Array(zig.memory.buffer, zig.get_excl_mask_ptr(), width * height).set(exclMask);
    zig.set_excl_mask_active(1);
  } else if (zig.set_excl_mask_active) {
    zig.set_excl_mask_active(0);
  }

  // Analyze & render Mode 0 (Multi-Feature Damage Heatmap)
  const regionCount = zig.analyze_damage_frame(width, height, 0);
  const heatmapRgba = new Uint8ClampedArray(byteLen);
  heatmapRgba.set(new Uint8Array(zig.memory.buffer, outPtr, byteLen));

  // Mode 1: 3D Tangent-Space Normal Map
  zig.render_forensic_overlay(1);
  const normalMapRgba = new Uint8ClampedArray(byteLen);
  normalMapRgba.set(new Uint8Array(zig.memory.buffer, outPtr, byteLen));

  // Mode 2: Ambient Occlusion Depth & Cavity Map
  zig.render_forensic_overlay(2);
  const aoCavityRgba = new Uint8ClampedArray(byteLen);
  aoCavityRgba.set(new Uint8Array(zig.memory.buffer, outPtr, byteLen));

  // Mode 3: v6.0 Surface Integrity Map (Gaussian Curvature Dents, Frangi Scratches, Isophote Bend)
  zig.render_forensic_overlay(3);
  const surfaceIntegrityRgba = new Uint8ClampedArray(byteLen);
  surfaceIntegrityRgba.set(new Uint8Array(zig.memory.buffer, outPtr, byteLen));

  let surfaceScoreBps = 0;
  let gaussianDentBps = 0;
  let frangiScratchBps = 0;
  let isophoteBendBps = 0;
  let surfaceHotspotBox1000: [number, number, number, number] | null = null;
  if (zig.get_surface_metrics_ptr) {
    const sm = new Uint32Array(zig.memory.buffer, zig.get_surface_metrics_ptr(), 8);
    surfaceScoreBps = sm[0] ?? 0;
    gaussianDentBps = sm[1] ?? 0;
    frangiScratchBps = sm[2] ?? 0;
    isophoteBendBps = sm[3] ?? 0;
    if ((sm[6] ?? 0) > (sm[4] ?? 0) && (sm[7] ?? 0) > (sm[5] ?? 0)) {
      surfaceHotspotBox1000 = [sm[4], sm[5], sm[6], sm[7]];
    }
  }

  const summary = new Uint32Array(zig.memory.buffer, sumPtr, 20);
  const regionsRaw = new Uint32Array(zig.memory.buffer, regPtr, Math.min(8, regionCount) * 12);
  const regionsFlat = new Uint32Array(regionsRaw);

  const regions: DamageBoundingBox[] = [];
  for (let i = 0; i < Math.min(8, regionCount); i++) {
    const b = i * 12;
    const severityBps = regionsFlat[b + 5];
    if (severityBps < 5000) continue;
    const dmgCode = Math.min(5, regionsFlat[b + 4]);
    regions.push({
      id: `reg-${regions.length + 1}`,
      x0: regionsFlat[b + 0],
      y0: regionsFlat[b + 1],
      x1: regionsFlat[b + 2],
      y1: regionsFlat[b + 3],
      damageTypeCode: dmgCode,
      damageType: DAMAGE_TYPE_LABELS[dmgCode] || 'Panel Dent',
      severityBps,
      areaBps: regionsFlat[b + 6],
      cavityDepthBps: regionsFlat[b + 7],
      paintLossBps: regionsFlat[b + 8],
      glassShatterBps: regionsFlat[b + 9],
      creaseBps: regionsFlat[b + 10],
      confidenceBps: regionsFlat[b + 11],
    });
  }

  return {
    overallSeverityBps: summary[0],
    overallTier: Math.min(3, summary[1]) as 0 | 1 | 2 | 3,
    regionCount,
    maxCavityDepthBps: summary[3],
    totalDamageAreaBps: summary[4],
    globalPaintLossBps: summary[5],
    globalGlassShatterBps: summary[6],
    globalCreaseBps: summary[7],
    specularGlareBps: summary[8],
    focusSharpnessBps: summary[9],
    dominantDamageTypeCode: Math.min(5, summary[10]),
    structuralCrushFlag: summary[11] === 1,
    glareMaskedBps: summary[16] ?? 0,
    wheelMaskedBps: summary[17] ?? 0,
    wheelsExcludedCount: summary[18] ?? 0,
    soulPolicyMask: summary[19] ?? 0,
    regions,
    regionsFlat,
    heatmapRgba,
    normalMapRgba,
    aoCavityRgba,
    surfaceIntegrityRgba,
    surfaceScoreBps,
    gaussianDentBps,
    frangiScratchBps,
    isophoteBendBps,
    surfaceHotspotBox1000,
    isZigWasmActive: true,
  };
}

function rgbaToOverlayDataUrl(
  baseCanvas: HTMLCanvasElement | null,
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  compositeOnBase: boolean
): string {
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return '';

  if (compositeOnBase && baseCanvas) {
    ctx.drawImage(baseCanvas, 0, 0, w, h);
    const ov = document.createElement('canvas');
    ov.width = w;
    ov.height = h;
    const octx = ov.getContext('2d');
    if (octx) {
      octx.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
      ctx.drawImage(ov, 0, 0);
    }
  } else {
    ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
  }
  return out.toDataURL('image/png');
}

function computePanelHours(
  panelEntry: PanelCatalogEntry,
  actionCode: number,
  labourMultiplierBps: number,
  vehicleClassMultiplier: number
): { rrHours: number; repairHours: number; paintHours: number } {
  const lookupCode =
    actionCode >= 3 && panelEntry.replaceCode ? panelEntry.replaceCode : panelEntry.code;
  const item =
    AU_LABOUR_TIMES.find((x) => x.code === lookupCode) ||
    AU_LABOUR_TIMES.find((x) => x.code === panelEntry.code);

  const sevScale = Math.max(0.75, Math.min(1.5, labourMultiplierBps / 10_000));
  const combinedScale = vehicleClassMultiplier * sevScale;

  if (!item) {
    return {
      rrHours: scaleLabourHours(1.5, vehicleClassMultiplier),
      repairHours: actionCode === 2 ? scaleLabourHours(2.0, combinedScale) : 0,
      paintHours: panelEntry.isGlassOrLamp ? 0 : scaleLabourHours(2.4, vehicleClassMultiplier),
    };
  }

  let rr = item.rrHours;
  let rep = item.repairHours;
  let pnt = item.paintHours;

  if (actionCode === 2 && rep === 0 && !panelEntry.isGlassOrLamp) {
    // Panel Repair + Paint when default catalog entry is Replace
    rep = 2.4;
    rr = Math.max(0.8, rr * 0.75);
  } else if (actionCode === 1) {
    // Minor repair / blend / inspect
    rr = Math.max(0.4, rr * 0.5);
    rep = panelEntry.isGlassOrLamp ? 0 : Math.max(0.8, rep * 0.5);
    pnt = panelEntry.isGlassOrLamp ? 0 : Math.min(pnt, 1.8);
  } else if (actionCode >= 3 && !panelEntry.isGlassOrLamp) {
    // Full replace + paint
    rep = panelEntry.isStructural ? Math.max(rep, 2.0) : 0;
  }

  return {
    rrHours: scaleLabourHours(rr, vehicleClassMultiplier),
    repairHours: scaleLabourHours(rep, combinedScale),
    paintHours: scaleLabourHours(pnt, vehicleClassMultiplier),
  };
}

let lastScanDurationMs = 45;

export interface FullPhotoScanOptions {
  canvas: HTMLCanvasElement;
  dataUrl: string;
  zone: DamageZone;
  fileName: string;
  batchSize: number;
  engine: SmashWasmEngine;
  estimate: Estimate;
  vehicleClassId: 'sedan' | 'suv' | 'ute' | 'prestige';
  insurerOemMaxYears?: number;
  runServerLookup?: boolean;
}

/**
 * Executes the complete 4-Language Sovereign Polyglot Photo Damage Recognition & Assessment pipeline:
 *   1. Gleam 1.16 Macro Scan Governor -> chooses optimal resolution (320/256/192px)
 *   2. Zig 0.15 Wasm 3D Differential Geometry -> Normal Map, HBAO Cavity, Paint/Glass, 8 Bounding Boxes
 *   3. Rust/Wasm Scharr 3x3 Crease Engine -> secondary geometric verification + Scharr heatmap
 *   4. Mojo Bayesian Panel Tensor (mirrored bit-for-bit in Rust/Wasm) -> 15-panel posterior + Causal Hidden Damage + Shannon Entropy
 *   5. Desktop Rust Candle CLIP ViT-B/32 5-Crop (if in AutoQuoteAU.exe) + Optional Server Hybrid VLM & AU SQLite Master OEM Parts Matcher
 *   6. Gleam 1.16 BFT 66.7% Quorum Consensus + AU Panel Arbitration + Tamper-Evident Merkle Evidence Root
 */
export async function runPolyglotDamageAssessment(
  opts: FullPhotoScanOptions
): Promise<DamagePixelMetrics> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const enginesUsed: string[] = [];

  // 1. Gleam 1.16 Macro Scan Governor (v6.0 supports up to 512px precision!)
  const zigMod = await loadZigDamageWasm();
  const zigCap = zigMod ? zigMod.get_max_dim() : 320;
  const govPlan = govern_scan_resolution(opts.batchSize, lastScanDurationMs);
  const maxDim = Math.min(zigCap, Math.max(128, govPlan.scan_max_dim));
  const w = opts.canvas.width;
  const h = opts.canvas.height;
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const sw = Math.max(32, Math.round(w * scale));
  const sh = Math.max(32, Math.round(h * scale));

  const scanCanvas = document.createElement('canvas');
  scanCanvas.width = sw;
  scanCanvas.height = sh;
  const sctx = scanCanvas.getContext('2d');
  if (!sctx) {
    return { severityScore: 0, creasePct: 0, severityTier: 0 };
  }
  sctx.drawImage(opts.canvas, 0, 0, sw, sh);
  const imgData = sctx.getImageData(0, 0, sw, sh);

  // 1b. Car-Isolated Trained ONNX Neural Engine v5.0 (Desktop Rust tract-onnx OR Server onnxruntime-node)
  let neuralClipBps: number | null = null;
  let neuralEngineActive = false;
  const clipPanelMap = new Map<string, { confidencePct: number; action: string; crop?: string }>();
  let vehicleClassGuess: 'sedan' | 'suv' | 'ute' | 'prestige' = opts.vehicleClassId;
  let clipDominantDamageType: DamageTypeLabel | null = null;
  let fgMask: Uint8Array | null = null;
  let exclMask: Uint8Array | null = null;
  let vehicleBbox: [number, number, number, number] | null = null;
  let vehicleCoveragePct: number | undefined = undefined;
  let inferredZone: DamageZone | undefined = undefined;
  let neuralDamageBoxes: NeuralDamageBoxHit[] = [];

  let neuralRes: DesktopCandleVisionResult | null = null;
  const zoneArg = opts.zone === 'Auto-Detect (AI)' ? '' : opts.zone;
  if (hasDesktopCandleVision()) {
    neuralRes = await analyzeImageWithDesktopCandle(opts.dataUrl, zoneArg);
  } else if (opts.runServerLookup !== false && opts.zone !== 'VIN / Compliance' && opts.zone !== 'Odometer') {
    neuralRes = await analyzeImageWithServerNeural(opts.dataUrl, zoneArg);
  }

  if (neuralRes?.ok) {
    neuralEngineActive = true;
    enginesUsed.push(
      neuralRes.engine?.includes('yolov8')
        ? 'Trained YOLOv8 Car-Damage + Panel ONNX'
        : 'Desktop Rust Neural Engine'
    );
    fgMask = decodeResampledByteMask(
      neuralRes.vehicleMaskB64,
      neuralRes.vehicleMaskWidth,
      neuralRes.vehicleMaskHeight,
      sw,
      sh,
      true
    );
    exclMask = decodeResampledByteMask(
      neuralRes.exclusionMaskB64,
      neuralRes.vehicleMaskWidth,
      neuralRes.vehicleMaskHeight,
      sw,
      sh,
      false
    );
    if (fgMask) {
      enginesUsed.push('YOLOv8n-seg Primary Car Lock');
    }
    if (neuralRes.vehicleBbox && neuralRes.vehicleBbox.length === 4) {
      vehicleBbox = neuralRes.vehicleBbox;
    }
    if (typeof neuralRes.vehicleCoverageBps === 'number' && neuralRes.vehicleCoverageBps > 0) {
      vehicleCoveragePct = Number((neuralRes.vehicleCoverageBps / 100).toFixed(1));
    }
    if (
      neuralRes.inferredZone &&
      (['Front', 'Rear', 'LH Side', 'RH Side', 'Roof / Glass'] as string[]).includes(neuralRes.inferredZone)
    ) {
      inferredZone = neuralRes.inferredZone as DamageZone;
    }
    if (Array.isArray(neuralRes.neuralDamageBoxes)) {
      neuralDamageBoxes = neuralRes.neuralDamageBoxes;
    }
    neuralClipBps =
      typeof neuralRes.overallDamageBps === 'number'
        ? neuralRes.overallDamageBps
        : neuralRes.detectedPanels.length > 0
          ? neuralRes.detectedPanels[0].confidencePct * 100
          : 0;
    if (neuralRes.vehicleClassGuess) {
      vehicleClassGuess = neuralRes.vehicleClassGuess;
    }
    if (
      neuralRes.dominantDamageType &&
      DAMAGE_TYPE_LABELS.includes(neuralRes.dominantDamageType as DamageTypeLabel)
    ) {
      clipDominantDamageType = neuralRes.dominantDamageType as DamageTypeLabel;
    }
    for (const hit of neuralRes.detectedPanels) {
      clipPanelMap.set(hit.code, {
        confidencePct: hit.confidencePct,
        action: hit.action,
        crop: hit.spatialCrop,
      });
    }
  }

  // Hard-zero background pixels with alpha=0 for Scharr (eliminates artificial contour edge!)
  let scharrInput = imgData.data;
  if (fgMask) {
    const masked = new Uint8ClampedArray(imgData.data.length);
    for (let i = 0; i < sw * sh; i++) {
      const b = i * 4;
      if (fgMask[i] !== 0 && (!exclMask || exclMask[i] !== 1)) {
        masked[b] = imgData.data[b];
        masked[b + 1] = imgData.data[b + 1];
        masked[b + 2] = imgData.data[b + 2];
        masked[b + 3] = 255;
      } else {
        masked[b + 3] = 0;
      }
    }
    scharrInput = masked;
  }

  // 2. Rust/Wasm Scharr 3x3 Crease & Gradient Engine (alpha=0 background-invariant + glare-filtered)
  const scharr = opts.engine.analyzeDamagePixelsScharr(scharrInput, sw, sh);
  enginesUsed.push(opts.engine.isWasmActive ? 'Rust/Wasm Scharr' : 'JS Scharr Fallback');
  const scharrHeatmapUrl = rgbaToOverlayDataUrl(scanCanvas, scharr.heatmapRgba, sw, sh, true);

  // 3. Zig 0.15 Wasm v6.0 3D Differential Geometry + Optical Pre-Clarifier + Multi-Scale Hessian Surface Integrity
  const zigOut = runZigDamageFrame(zigMod, imgData.data, sw, sh, fgMask, exclMask);
  if (zigOut.isZigWasmActive) {
    enginesUsed.push('Zig 0.15 v6.0 Surface Integrity 3D-CV');
  }

  const zigHeatmapUrl = zigOut.isZigWasmActive
    ? rgbaToOverlayDataUrl(scanCanvas, zigOut.heatmapRgba, sw, sh, true)
    : undefined;
  const normalMapDataUrl = zigOut.isZigWasmActive
    ? rgbaToOverlayDataUrl(null, zigOut.normalMapRgba, sw, sh, false)
    : undefined;
  const aoCavityDataUrl = zigOut.isZigWasmActive
    ? rgbaToOverlayDataUrl(null, zigOut.aoCavityRgba, sw, sh, false)
    : undefined;
  const surfaceIntegrityDataUrl = zigOut.isZigWasmActive
    ? rgbaToOverlayDataUrl(scanCanvas, zigOut.surfaceIntegrityRgba, sw, sh, true)
    : undefined;

  // 4. Mojo Bayesian Panel Damage Tensor & Causal Hidden-Damage DAG (Vehicle-Box Normalized!)
  const effectiveZone: DamageZone =
    opts.zone === 'Auto-Detect (AI)' && inferredZone ? inferredZone : opts.zone;
  const zoneId = zoneToZoneId(effectiveZone);
  if (!fgMask && zoneId === 0 && zigOut.regions.length > 0) {
    zigOut.regions = zigOut.regions.filter((r) => {
      const cx = (r.x0 + r.x1) / 2;
      const cy = (r.y0 + r.y1) / 2;
      return !(cx < 280 && cy < 380 && r.severityBps < 7200);
    });
  }

  // When trained neural damage detector found pinpoint boxes on the car, pack them into Bayesian tensor
  let bayesianRegionsFlat = zigOut.regionsFlat;
  let bayesianRegionCount = zigOut.regionCount;
  if (neuralEngineActive && neuralDamageBoxes.length > 0) {
    const nCount = Math.min(8, neuralDamageBoxes.length);
    const flat = new Uint32Array(nCount * 12);
    for (let i = 0; i < nCount; i++) {
      const nb = neuralDamageBoxes[i];
      const b = i * 12;
      const sev = Math.min(9900, Math.max(3500, nb.confidencePct * 100));
      const areaBps = Math.min(10000, Math.round(((nb.x1 - nb.x0) * (nb.y1 - nb.y0)) / 100));
      flat[b] = nb.x0;
      flat[b + 1] = nb.y0;
      flat[b + 2] = nb.x1;
      flat[b + 3] = nb.y1;
      flat[b + 4] = nb.damageTypeCode;
      flat[b + 5] = sev;
      flat[b + 6] = areaBps;
      flat[b + 7] = zigOut.maxCavityDepthBps;
      flat[b + 8] = zigOut.globalPaintLossBps;
      flat[b + 9] = nb.damageTypeCode === 4 ? Math.max(7000, zigOut.globalGlassShatterBps) : zigOut.globalGlassShatterBps;
      flat[b + 10] = zigOut.globalCreaseBps;
      flat[b + 11] = sev;
    }
    bayesianRegionsFlat = flat;
    bayesianRegionCount = nCount;
  } else if (neuralEngineActive && neuralDamageBoxes.length === 0) {
    bayesianRegionsFlat = new Uint32Array(0);
    bayesianRegionCount = 0;
  }

  const bayesian = opts.engine.evalBayesianPanelTensor(
    bayesianRegionsFlat,
    bayesianRegionCount,
    zoneId,
    vehicleBbox
  );
  enginesUsed.push('Mojo Bayesian Tensor');

  // Peak Bayesian score for BFT voting
  const peakBayesianBps = bayesian.panels.reduce((acc, p) => Math.max(acc, p.probBps), 0);

  const dominantDamageType: DamageTypeLabel =
    clipDominantDamageType || DAMAGE_TYPE_LABELS[zigOut.dominantDamageTypeCode] || 'Panel Dent';

  // 6. Fuse Panel Candidates across Mojo Bayesian Tensor + Zig 3D + Desktop Candle CLIP
  const currentYear = new Date().getFullYear();
  const parsedVehYear = Number.parseInt(opts.estimate.header.year || '', 10);
  const vehicleAgeYears = Number.isFinite(parsedVehYear) && parsedVehYear > 1980 ? Math.max(0, currentYear - parsedVehYear) : 4;
  const insurerOemMaxYears = opts.insurerOemMaxYears ?? 3;
  const vehClassOpt =
    AU_VEHICLE_CLASSES.find((c) => c.id === opts.vehicleClassId) || AU_VEHICLE_CLASSES[0];

  // 3-zone triage semantic pre-gate when trained ONNX neural detector is active:
  //   < 22% (2200 bps)  : cleanly intact -> green, 0 damaged panels, 0 boxes
  //   22% - 40%         : borderline / light cosmetic -> yellow review, surface candidates unchecked
  //   > 40%             : confirmed collision damage -> red, auto-select confirmed panels
  const isCleanBySemanticGate =
    neuralClipBps !== null && neuralClipBps < 2200 && clipPanelMap.size === 0;
  const isReviewBySemanticGate =
    neuralClipBps !== null && neuralClipBps >= 2200 && neuralClipBps <= 4000;

  // Ensure non-empty candidates if Scharr/Zig detected heavy global damage even without strong localized peak
  const candidatePanels: DetectedDamagedPanel[] = [];
  const hiddenDamageAlerts: string[] = [];

  for (const spec of AU_PANEL_CATALOG) {
    if (isCleanBySemanticGate) break;
    const bp = bayesian.panels[spec.idx];
    const clipHit = clipPanelMap.get(spec.code);
    const bayesBps = bp?.probBps ?? 0;
    const hiddenBps = bp?.hiddenRiskBps ?? 0;
    const clipBps = clipHit ? clipHit.confidencePct * 100 : 0;

    // Zone-Opposite Guard: prevent rear panels/doors on clear front impacts (and vice versa) unless strongly verified
    const isRearCode = spec.code.startsWith('RR-');
    const isFrontCode = spec.code.startsWith('FR-');
    if (zoneId === 0 && isRearCode && bayesBps < 3200 && clipBps < 6800) continue;
    if (zoneId === 1 && isFrontCode && bayesBps < 3200 && clipBps < 6800) continue;
    if (zoneId === 0 && spec.code === 'SD-RDOOR-REP' && bayesBps < 3200 && clipBps < 6200) continue;
    if (zoneId === 1 && spec.code === 'SD-FDOOR-REP' && bayesBps < 3200 && clipBps < 6200) continue;

    // Include panel if trained neural detector hit it (>= 32%) OR strong Bayesian posterior
    // Tighten uncorroborated Bayes-only threshold when ONNX is active to prevent single-hit cascade hallucinations
    if (neuralEngineActive) {
      if (clipBps < 3200 && bayesBps < 6800 && hiddenBps < 7200) continue;
    } else if (bayesBps < 2800 && clipBps < 5400 && hiddenBps < 4800) {
      continue;
    }

    const panelConsensus = arbitrate_bft_damage_consensus(
      scharr.severityScore,
      zigOut.isZigWasmActive ? zigOut.overallSeverityBps : scharr.severityScore,
      bayesBps > 0 ? bayesBps : hiddenBps,
      clipBps,
      Boolean(clipHit)
    );

    const effectivePanelBps = Math.max(
      bayesBps,
      clipBps,
      Math.round(panelConsensus.consensus_bps * 0.92)
    );

    const arb = arbitrate_panel_decision(
      spec.isGlassOrLamp,
      spec.isStructural,
      effectivePanelBps,
      zigOut.maxCavityDepthBps,
      zigOut.globalGlassShatterBps,
      hiddenBps,
      vehicleAgeYears,
      insurerOemMaxYears
    );

    const hours = computePanelHours(
      spec,
      arb.action_code,
      arb.labour_multiplier_bps,
      vehClassOpt.multiplier
    );

    const sources: string[] = [];
    if (zigOut.isZigWasmActive && bayesBps >= 2800) sources.push('Zig-3D');
    if (bayesBps >= 2800 || hiddenBps >= 4800) sources.push('Mojo-Bayes');
    if (clipHit) sources.push(clipHit.crop ? `CLIP:${clipHit.crop}` : 'Candle-CLIP');
    sources.push('Gleam-BFT');

    if (arb.requires_hidden_inspection || hiddenBps >= 4500) {
      hiddenDamageAlerts.push(`${spec.name}: ${spec.hiddenNote}`);
    }

    const normalizedAction: PanelRepairAction =
      spec.code === 'GL-WIND' && arb.action_code >= 3
        ? 'Replace & Calibrate ADAS'
        : (spec.isGlassOrLamp || spec.code === 'FR-GRILLE') && arb.action_code >= 3
          ? 'Replace (No Paint)'
          : (arb.action_label as PanelRepairAction);

    candidatePanels.push({
      code: spec.code,
      name: spec.name,
      zone: spec.zone,
      partKeyword: spec.partKeyword,
      confidencePct: Math.min(99, Math.max(35, Math.round(effectivePanelBps / 100))),
      bayesianProbBps: bayesBps,
      hiddenRiskBps: hiddenBps,
      action: normalizedAction,
      actionCode: arb.action_code,
      supplyMandate: arb.supply_mandate === 'OEM_MANDATORY' ? 'OEM_MANDATORY' : 'OEM_PREFERRED',
      labourMultiplierBps: arb.labour_multiplier_bps,
      requiresBlend: spec.isGlassOrLamp || spec.code === 'FR-GRILLE' ? false : arb.requires_blend,
      requiresHiddenInspection: arb.requires_hidden_inspection,
      sources,
      selected: isReviewBySemanticGate ? false : bayesBps >= 3600 || clipBps >= 5400,
      estimatedRrHours: hours.rrHours,
      estimatedRepairHours: hours.repairHours,
      estimatedPaintHours: spec.isGlassOrLamp || spec.code === 'FR-GRILLE' ? 0 : hours.paintHours,
    });
  }

  // Sort detected panels highest confidence first
  candidatePanels.sort((a, b) => b.confidencePct - a.confidencePct);

  let serverSymmetryApplicable = false;
  let serverSymmetrySsim: number | null = null;
  let serverSymmetryAsymmetryBps = 0;

  // 7. Server Hybrid Vision (optional Gemini VLM + Surface Oracle Symmetry & 2x Crop-Zoom) + AU SQLite OEM Parts Matching
  if (opts.runServerLookup !== false && (candidatePanels.length > 0 || opts.zone !== 'VIN / Compliance')) {
    try {
      const partKeywords: Record<string, string> = {};
      for (const p of candidatePanels.slice(0, 8)) {
        partKeywords[p.code] = p.partKeyword;
      }
      const srv = await assessDamageWithServer({
        make: opts.estimate.header.make || '',
        model: opts.estimate.header.model || '',
        year: opts.estimate.header.year || '',
        zone: effectiveZone,
        panelCodes: candidatePanels.slice(0, 8).map((p) => p.code),
        partKeywords,
        imageDataUrl: opts.dataUrl,
        vehicleBbox,
        surfaceMetrics: zigOut.isZigWasmActive
          ? {
              surfaceScoreBps: zigOut.surfaceScoreBps,
              gaussianDentBps: zigOut.gaussianDentBps,
              frangiScratchBps: zigOut.frangiScratchBps,
              isophoteBendBps: zigOut.isophoteBendBps,
              hotspotBox1000: zigOut.surfaceHotspotBox1000,
            }
          : undefined,
        clientPanels: candidatePanels.slice(0, 8).map((p) => {
          const clipHit = clipPanelMap.get(p.code);
          return {
            code: p.code,
            name: p.name,
            confidencePct: p.confidencePct,
            hasOnnx: Boolean(clipHit),
            onnxPct: clipHit ? clipHit.confidencePct : 0,
            hasBayes: p.bayesianProbBps >= 2800,
            bayesPct: Math.round(p.bayesianProbBps / 100),
            action: p.action,
          };
        }),
      });

      if (srv.ok) {
        if (srv.surfaceOracle) {
          serverSymmetryApplicable = Boolean(srv.surfaceOracle.symmetryApplicable);
          serverSymmetrySsim = srv.surfaceOracle.symmetrySsim ?? null;
          serverSymmetryAsymmetryBps = Number(srv.surfaceOracle.symmetryAsymmetryBps || 0);
          if (srv.surfaceOracle.cropZoomVlm?.verifiedDamage) {
            enginesUsed.push('Surface Oracle 2x Crop-Zoom VLM');
          }
        }
        if (srv.vlmUsed) {
          enginesUsed.push(srv.engine || 'Server VLM Boost');
          if (srv.vlmVehicleClassGuess) {
            vehicleClassGuess = srv.vlmVehicleClassGuess;
          }
          if (srv.vlmInferredZone && (!inferredZone || candidatePanels.length === 0)) {
            inferredZone = srv.vlmInferredZone as DamageZone;
          }
        }

        // Apply Millennium M78 + M73 Beta->Theta Byzantine Firewall + M36 S-Matrix + Thom Cusp Verdict
        const mv = srv.millenniumVerdict;
        if (mv) {
          enginesUsed.push(`Millennium M78+M73+M36 (CIC:${mv.cicProofDigest.slice(0, 8)})`);
          if (mv.intactOverride) {
            candidatePanels.length = 0;
            neuralClipBps = mv.overallDamageBps;
          } else {
            const quarantinedSet = new Set((mv.quarantinedPanels || []).map((q) => q.code));
            for (let i = candidatePanels.length - 1; i >= 0; i--) {
              if (quarantinedSet.has(candidatePanels[i].code)) {
                candidatePanels.splice(i, 1);
              }
            }
            if (mv.overallDamageBps > 0) {
              neuralClipBps =
                neuralClipBps !== null
                  ? Math.max(mv.overallDamageBps, Math.round((neuralClipBps + mv.overallDamageBps) / 2))
                  : mv.overallDamageBps;
            }
            for (const ap of mv.admittedPanels || []) {
              const existing = candidatePanels.find((c) => c.code === ap.code);
              const spec = AU_PANEL_CATALOG.find((s) => s.code === ap.code);
              if (existing) {
                existing.confidencePct = ap.confidencePct;
                existing.actionCode = ap.actionCode;
                existing.action = ap.action as PanelRepairAction;
                if (spec) {
                  const noPaint = Boolean(spec.isGlassOrLamp || spec.code === 'FR-GRILLE');
                  const hrs = computePanelHours(spec, ap.actionCode, existing.labourMultiplierBps, vehClassOpt.multiplier);
                  existing.estimatedRrHours = hrs.rrHours;
                  existing.estimatedRepairHours = hrs.repairHours;
                  existing.estimatedPaintHours = noPaint ? 0 : hrs.paintHours;
                }
                if (!existing.sources.includes('M73-Firewall')) existing.sources.push('M73-Firewall');
                if (ap.corroboratedByBoth && !existing.sources.includes('M78-VLM')) existing.sources.push('M78-VLM');
                existing.selected = true;
              } else if (spec) {
                const noPaint = Boolean(spec.isGlassOrLamp || spec.code === 'FR-GRILLE');
                const hrs = computePanelHours(spec, ap.actionCode, 10500, vehClassOpt.multiplier);
                candidatePanels.push({
                  code: spec.code,
                  name: spec.name,
                  zone: spec.zone,
                  partKeyword: spec.partKeyword,
                  confidencePct: ap.confidencePct,
                  bayesianProbBps: ap.confidencePct * 100,
                  hiddenRiskBps: 0,
                  action: ap.action as PanelRepairAction,
                  actionCode: ap.actionCode,
                  supplyMandate: vehicleAgeYears <= insurerOemMaxYears ? 'OEM_MANDATORY' : 'OEM_PREFERRED',
                  labourMultiplierBps: 10500,
                  requiresBlend: !noPaint,
                  requiresHiddenInspection: spec.isStructural,
                  sources: ap.rescuedByVlm ? ['M78-VLM-Rescue', 'M73-Firewall', 'Thom-Cusp'] : ['M73-Firewall', 'Gleam-BFT'],
                  selected: true,
                  estimatedRrHours: hrs.rrHours,
                  estimatedRepairHours: hrs.repairHours,
                  estimatedPaintHours: noPaint ? 0 : hrs.paintHours,
                });
              }
            }
            candidatePanels.sort((a, b) => b.confidencePct - a.confidencePct);
          }
        } else if (srv.vlmUsed) {
          if (typeof srv.vlmOverallDamageBps === 'number') {
            neuralClipBps =
              neuralClipBps !== null
                ? Math.round((neuralClipBps + srv.vlmOverallDamageBps) / 2)
                : srv.vlmOverallDamageBps;
          }
          for (const vp of srv.vlmDetectedPanels || []) {
            const existing = candidatePanels.find((c) => c.code === vp.code);
            if (existing) {
              existing.confidencePct = Math.min(99, Math.max(existing.confidencePct, vp.confidencePct));
              if (!existing.sources.includes('Server-VLM')) existing.sources.push('Server-VLM');
              existing.selected = true;
            } else {
              const spec = AU_PANEL_CATALOG.find((s) => s.code === vp.code);
              if (spec) {
                const actionCode = vp.action.toLowerCase().includes('replace') ? 3 : 2;
                const hrs = computePanelHours(spec, actionCode, 10500, vehClassOpt.multiplier);
                const vlmAction: PanelRepairAction =
                  actionCode === 3
                    ? spec.code === 'GL-WIND'
                      ? 'Replace & Calibrate ADAS'
                      : spec.isGlassOrLamp || spec.code === 'FR-GRILLE'
                        ? 'Replace (No Paint)'
                        : 'Replace + Paint'
                    : 'Panel Repair + Paint';
                candidatePanels.push({
                  code: spec.code,
                  name: spec.name,
                  zone: spec.zone,
                  partKeyword: spec.partKeyword,
                  confidencePct: vp.confidencePct,
                  bayesianProbBps: vp.confidencePct * 100,
                  hiddenRiskBps: 0,
                  action: vlmAction,
                  actionCode,
                  supplyMandate: vehicleAgeYears <= insurerOemMaxYears ? 'OEM_MANDATORY' : 'OEM_PREFERRED',
                  labourMultiplierBps: 10500,
                  requiresBlend: !spec.isGlassOrLamp && spec.code !== 'FR-GRILLE',
                  requiresHiddenInspection: spec.isStructural,
                  sources: ['Server-VLM', 'Gleam-BFT'],
                  selected: true,
                  estimatedRrHours: hrs.rrHours,
                  estimatedRepairHours: hrs.repairHours,
                  estimatedPaintHours: spec.isGlassOrLamp || spec.code === 'FR-GRILLE' ? 0 : hrs.paintHours,
                });
              }
            }
          }
        }
        // Attach real AU SQLite Master DB OEM part prices to each detected panel & align Genuine OEM label
        for (const panel of candidatePanels) {
          const hit = srv.panelParts?.[panel.code];
          if (hit) {
            panel.matchedPart = {
              description: hit.description,
              partNo: hit.partNo,
              supplyType: hit.supplyType,
              supplier: hit.supplier,
              priceAudExGst: hit.priceAudExGst,
              itemWebUrl: hit.itemWebUrl,
              matchFlag: hit.matchFlag,
              matchedMake: hit.make,
              matchedModel: hit.model,
            };
            if (
              panel.estimatedPaintHours === 0 &&
              (panel.action === 'Replace + Paint' || panel.action === 'Replace (Genuine OEM)')
            ) {
              panel.action =
                hit.supplyType !== 'OEM' ? 'Replace (Aftermarket)' : 'Replace (Genuine OEM)';
            } else if (panel.action === 'Replace (Genuine OEM)' && hit.supplyType !== 'OEM') {
              panel.action = 'Replace + Paint';
            }
          }

          // Apply per-workshop isolated Bayesian assessor priors when >= 2 recorded decisions exist
          const prior = srv.assessorPriors?.[panel.code];
          if (prior && prior.samplesCount >= 2) {
            const spec = AU_PANEL_CATALOG.find((s) => s.code === panel.code);
            const actionVotes = prior.replaceVotes + prior.repairVotes;
            const selTotal = prior.selectVotes + prior.deselectVotes;
            let priorApplied = false;

            if (actionVotes >= 2 && prior.replaceVotes / actionVotes >= 0.7 && panel.actionCode < 3) {
              panel.actionCode = 3;
              const noPaint = Boolean(spec?.isGlassOrLamp || panel.code === 'FR-GRILLE');
              panel.action =
                panel.code === 'GL-WIND'
                  ? 'Replace & Calibrate ADAS'
                  : noPaint
                    ? 'Replace (No Paint)'
                    : 'Replace + Paint';
              if (spec) {
                const hrs = computePanelHours(spec, 3, panel.labourMultiplierBps, vehClassOpt.multiplier);
                panel.estimatedRrHours = hrs.rrHours;
                panel.estimatedRepairHours = hrs.repairHours;
                panel.estimatedPaintHours = noPaint ? 0 : hrs.paintHours;
              }
              priorApplied = true;
            }

            if (selTotal >= 2 && prior.deselectVotes / selTotal >= 0.75 && panel.confidencePct < 70) {
              panel.selected = false;
              priorApplied = true;
            }

            if (Math.abs(prior.emaRrMultBps - 10000) >= 500 && panel.estimatedRrHours > 0) {
              panel.estimatedRrHours =
                Math.round(panel.estimatedRrHours * (prior.emaRrMultBps / 10000) * 20) / 20;
              priorApplied = true;
            }

            if (priorApplied && !panel.sources.includes('Workshop-Learned')) {
              panel.sources.push('Workshop-Learned');
            }
          }
        }
      }
    } catch {
      // Offline / unlicensed local preview continues cleanly with fallback AU OEM benchmarks
    }
  }

  // 8. Final Gleam 1.16 BFT Quorum Arbitration (v6.0 5-Voter with Surface Integrity) + Merkle Root
  const fusedSurfaceVoterBps = Math.max(zigOut.surfaceScoreBps, serverSymmetryAsymmetryBps);
  const surfaceVoterActive =
    zigOut.isZigWasmActive &&
    fusedSurfaceVoterBps > 0 &&
    (neuralClipBps === null || neuralClipBps >= 2200);
  const globalBft = surfaceVoterActive
    ? arbitrate_bft_surface_consensus(
        scharr.severityScore,
        zigOut.overallSeverityBps,
        peakBayesianBps > 0 ? peakBayesianBps : Math.round((scharr.severityScore + zigOut.overallSeverityBps) / 2),
        fusedSurfaceVoterBps,
        neuralClipBps ?? 0,
        true,
        neuralClipBps !== null
      )
    : arbitrate_bft_damage_consensus(
        scharr.severityScore,
        zigOut.isZigWasmActive ? zigOut.overallSeverityBps : scharr.severityScore,
        peakBayesianBps > 0 ? peakBayesianBps : Math.round((scharr.severityScore + zigOut.overallSeverityBps) / 2),
        neuralClipBps ?? 0,
        neuralClipBps !== null
      );
  enginesUsed.push('Gleam 1.16 BFT');

  const triageScoreBps = neuralClipBps ?? globalBft.consensus_bps;
  const triageZone: DamageTriageZone = neuralEngineActive
    ? triageScoreBps < 2200
      ? 'clean'
      : triageScoreBps <= 4000
        ? 'review'
        : 'confirmed'
    : triageScoreBps < 1800
      ? 'clean'
      : triageScoreBps <= 3500
        ? 'review'
        : 'confirmed';

  // Prefer trained car-locked neural damage bounding boxes when neural engine ran (zero background/glare leaks!)
  const neuralBoxRegions: DamageBoundingBox[] = neuralDamageBoxes.map((nb, idx) => ({
    id: `yolo-${idx + 1}`,
    x0: nb.x0,
    y0: nb.y0,
    x1: nb.x1,
    y1: nb.y1,
    damageTypeCode: nb.damageTypeCode,
    damageType: (DAMAGE_TYPE_LABELS[nb.damageTypeCode] || nb.damageType || 'Panel Dent') as DamageTypeLabel,
    severityBps: Math.min(9900, nb.confidencePct * 100),
    areaBps: Math.min(10000, Math.round(((nb.x1 - nb.x0) * (nb.y1 - nb.y0)) / 100)),
    cavityDepthBps: zigOut.maxCavityDepthBps,
    paintLossBps: zigOut.globalPaintLossBps,
    glassShatterBps: nb.damageTypeCode === 4 ? Math.max(7000, zigOut.globalGlassShatterBps) : zigOut.globalGlassShatterBps,
    creaseBps: zigOut.globalCreaseBps,
    confidenceBps: Math.min(9900, nb.confidencePct * 100),
  }));

  let effectiveRegions: DamageBoundingBox[] =
    neuralEngineActive ? neuralBoxRegions : zigOut.regions;
  if (triageZone === 'clean') {
    candidatePanels.length = 0;
    effectiveRegions = [];
    hiddenDamageAlerts.length = 0;
  } else if (triageZone === 'review') {
    for (const panel of candidatePanels) {
      panel.selected = false;
    }
    effectiveRegions = effectiveRegions.slice(0, 3).map((r) => ({
      ...r,
      damageTypeCode: r.damageTypeCode,
      damageType: r.damageType,
    }));
  }

  const merkleLeaves = [
    `PHOTO:${opts.fileName}:${opts.zone}:${globalBft.consensus_bps}`,
    `ZIG_GEOM:SEV=${zigOut.overallSeverityBps}:CAV=${zigOut.maxCavityDepthBps}:REG=${zigOut.regionCount}`,
    `MOJO_BAYES:ENT=${bayesian.shannonEntropyBits}:ADAS=${bayesian.adasCalibrationRequired ? 1 : 0}`,
    ...candidatePanels.map((p) => `PANEL:${p.code}:${p.action}:${p.confidencePct}`),
  ];
  const merkleRoot = compute_evidence_merkle_root(toList(merkleLeaves));

  const elapsedMs = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
  );
  lastScanDurationMs = elapsedMs;

  const consensusReport: BftConsensusReport = {
    consensusBps: globalBft.consensus_bps,
    agreementBps: globalBft.agreement_bps,
    quorumReached: globalBft.quorum_reached,
    byzantineDamped: globalBft.byzantine_damped,
    activeVoters: globalBft.active_voters,
    severityTier: Math.min(3, globalBft.severity_tier) as 0 | 1 | 2 | 3,
    merkleEvidenceRoot: merkleRoot,
    scanGovernorMode: govPlan.mode_label,
    enginesUsed,
    latencyMs: elapsedMs,
    voterScores: {
      rustScharrBps: scharr.severityScore,
      zigGeometryBps: zigOut.isZigWasmActive ? zigOut.overallSeverityBps : scharr.severityScore,
      mojoBayesianBps: peakBayesianBps,
      surfaceIntegrityBps: fusedSurfaceVoterBps,
      neuralClipBps,
    },
  };

  // Deduplicate hidden alerts
  const uniqueAlerts = Array.from(new Set(hiddenDamageAlerts)).slice(0, 6);

  return {
    severityScore: globalBft.consensus_bps,
    creasePct: scharr.creasePct,
    severityTier: Math.min(2, globalBft.severity_tier) as 0 | 1 | 2,
    heatmapDataUrl: scharrHeatmapUrl,
    zigHeatmapDataUrl: zigHeatmapUrl,
    normalMapDataUrl,
    aoCavityDataUrl,
    surfaceIntegrityDataUrl,
    surfaceIntegrity: zigOut.isZigWasmActive
      ? {
          surfaceScoreBps: zigOut.surfaceScoreBps,
          gaussianDentBps: zigOut.gaussianDentBps,
          frangiScratchBps: zigOut.frangiScratchBps,
          isophoteBendBps: zigOut.isophoteBendBps,
          hotspotBox1000: zigOut.surfaceHotspotBox1000,
          symmetryApplicable: serverSymmetryApplicable,
          symmetrySsim: serverSymmetrySsim,
          symmetryAsymmetryBps: serverSymmetryAsymmetryBps,
        }
      : undefined,
    regions: effectiveRegions,
    detectedPanels: candidatePanels,
    consensus: consensusReport,
    shannonEntropyBits: bayesian.shannonEntropyBits,
    adasCalibrationRequired: triageZone === 'confirmed' ? bayesian.adasCalibrationRequired : false,
    structuralJigRequired:
      triageZone === 'confirmed' ? bayesian.structuralJigRequired || zigOut.structuralCrushFlag : false,
    focusSharpnessPct: Math.round(zigOut.focusSharpnessBps / 100),
    specularGlarePct: Math.round(zigOut.specularGlareBps / 100),
    dominantDamageType: triageZone === 'clean' ? ('Light Scuff / Scratch' as DamageTypeLabel) : dominantDamageType,
    vehicleClassGuess,
    triageZone,
    triageScorePct: Math.round(triageScoreBps / 100),
    inferredZone,
    vehicleBbox: vehicleBbox ?? undefined,
    vehicleCoveragePct,
    glareMaskedPct: Math.round(zigOut.glareMaskedBps / 100),
    wheelMaskedPct: Math.round(zigOut.wheelMaskedBps / 100),
    wheelsExcludedCount: zigOut.wheelsExcludedCount,
    soulGuardActive: zigOut.soulPolicyMask > 0,
    hiddenDamageAlerts: uniqueAlerts,
  };
}

/**
 * Aggregates detected panels across all attached damage photos (deduplicated by panel code,
 * keeping the highest-confidence/highest-severity observation for each panel).
 */
export function aggregatePanelsAcrossPhotos(
  photos: DamagePhoto[],
  expectedMake?: string
): {
  panels: DetectedDamagedPanel[];
  adasRequired: boolean;
  jigRequired: boolean;
  hiddenAlerts: string[];
  claimMerkleRoot: string;
} {
  const byCode = new Map<string, DetectedDamagedPanel>();
  let adasRequired = false;
  let jigRequired = false;
  const alerts = new Set<string>();
  const leafRoots: string[] = [];
  const normExpectedMake = (expectedMake || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  for (const ph of photos) {
    const m = ph.pixelAnalysis;
    if (!m) continue;
    if (m.consensus?.merkleEvidenceRoot) {
      leafRoots.push(`${ph.id}:${m.consensus.merkleEvidenceRoot}`);
    }
    if (m.triageZone === 'clean') continue;
    if (m.triageZone === 'confirmed') {
      if (m.adasCalibrationRequired) adasRequired = true;
      if (m.structuralJigRequired) jigRequired = true;
    }
    for (const a of m.hiddenDamageAlerts || []) {
      alerts.add(a);
    }
    for (const rawPanel of m.detectedPanels || []) {
      let p = rawPanel;
      if (normExpectedMake && p.matchedPart?.matchedMake) {
        const pm = p.matchedPart.matchedMake.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (pm && pm !== normExpectedMake && !pm.includes(normExpectedMake) && !normExpectedMake.includes(pm)) {
          p = { ...p, matchedPart: undefined };
        }
      }
      const prev = byCode.get(p.code);
      if (!prev || p.confidencePct > prev.confidencePct || (!prev.selected && p.selected)) {
        byCode.set(p.code, p);
      }
    }
  }

  const panels = Array.from(byCode.values()).sort((a, b) => b.confidencePct - a.confidencePct);
  const claimMerkleRoot =
    leafRoots.length > 0 ? compute_evidence_merkle_root(toList(leafRoots)) : '';

  return {
    panels,
    adasRequired,
    jigRequired,
    hiddenAlerts: Array.from(alerts).slice(0, 8),
    claimMerkleRoot,
  };
}

/**
 * Independent Not-At-Fault Granular R&R Micro-Breakdown (Australian Independent Assessor Standard).
 * Every retainer, clip, bracket, reflector, sensor loom, washer jet, liner, seal, and aim check is
 * itemized individually so at-fault insurer assessors cannot arbitrarily slash a single lump-sum line.
 */
const GRANULAR_NOT_AT_FAULT_RR: Record<string, Array<{ desc: string; h100: number }>> = {
  'FR-BUMP': [
    { desc: 'R&R FRONT BUMPER BAR COVER ASSEMBLY', h100: 90 },
    { desc: 'R&R FRONT GRILLE, EMBLEMS & BUMPER MOULDINGS', h100: 45 },
    { desc: 'R&R LH & RH FRONT BUMPER RETAINER BRACKETS & CLIPS', h100: 40 },
    { desc: 'R&R FRONT PARKING SENSORS, RADAR BRACKET & WIRING HARNESS', h100: 55 },
    { desc: 'R&R FRONT LOWER VALANCE / SPOILER, FOG BEZELS & UNDERTRAY SHIELD', h100: 45 },
    { desc: 'R&R FRONT NUMBER PLATE & HOLDER', h100: 15 },
  ],
  'FR-BONNET': [
    { desc: 'R&R BONNET / HOOD PANEL ASSEMBLY & ALIGN GAPS', h100: 85 },
    { desc: 'R&R BONNET HINGES, GAS STRUTS & LATCH STRIKER', h100: 45 },
    { desc: 'R&R BONNET UNDER-PAD INSULATION BLANKET & CLIPS', h100: 25 },
    { desc: 'R&R WINDSCREEN WASHER JETS, HOSES & WEATHERSTRIP SEAL', h100: 30 },
  ],
  'FR-GUARD': [
    { desc: 'R&R FRONT GUARD / FENDER PANEL & ALIGN DOOR GAP', h100: 95 },
    { desc: 'R&R INNER WHEEL ARCH LINER, MUDFLAP & RETAINER CLIPS', h100: 45 },
    { desc: 'R&R WHEEL ARCH FLARE / CLADDING & MOUNTING CLIPS', h100: 35 },
    { desc: 'R&R GUARD GARNISH, BADGE & SIDE INDICATOR', h100: 25 },
  ],
  'FR-HEADL': [
    { desc: 'R&R HEADLAMP ASSEMBLY & MOUNTING BRACKETS', h100: 50 },
    { desc: 'TRANSFER LED CONTROL MODULE / BALLAST & CHECK BEAM', h100: 30 },
    { desc: 'ELECTRONIC HEADLAMP AIM & LEVEL CALIBRATION', h100: 40 },
  ],
  'FR-GRILLE': [
    { desc: 'R&R FRONT RADIATOR GRILLE ASSEMBLY & SURROUND', h100: 45 },
    { desc: 'TRANSFER FRONT CAMERA / RADAR EMBLEM & CLIPS', h100: 35 },
  ],
  'FR-RADSUP': [
    { desc: 'R&R RADIATOR SUPPORT PANEL, UPPER TIE BAR & BONNET LOCK', h100: 260 },
    { desc: 'DRAIN, FLUSH & BLEED COOLING SYSTEM (OEM COOLANT)', h100: 90 },
    { desc: 'DEGASS, EVACUATE & REGAS A/C CONDENSER SYSTEM', h100: 110 },
    { desc: 'TRANSFER COOLING FAN SHROUD, HORN & CRASH SENSORS', h100: 65 },
  ],
  'RR-BUMP': [
    { desc: 'R&R REAR BUMPER BAR COVER ASSEMBLY', h100: 95 },
    { desc: 'R&R LH & RH REAR BUMPER RETAINER BRACKETS & ABSORBER FOAM', h100: 45 },
    { desc: 'R&R REAR REFLECTORS, LOWER DIFFUSER & TOW EYE COVER', h100: 35 },
    { desc: 'R&R REAR PARKING SENSORS / BSM RADAR & WIRING HARNESS', h100: 60 },
    { desc: 'R&R REAR NUMBER PLATE, LAMPS & TRIM', h100: 20 },
  ],
  'RR-TAILGATE': [
    { desc: 'R&R TAILGATE / BOOTLID ASSEMBLY & ALIGN SHUT GAPS', h100: 140 },
    { desc: 'R&R TAILGATE HINGES, GAS STRUTS & WIRING LOOM', h100: 75 },
    { desc: 'R&R REAR CAMERA, LATCH, WIPER MOTOR & BADGES', h100: 70 },
    { desc: 'R&R TAILGATE INTERIOR TRIM, SPOILER & WEATHERSTRIP SEAL', h100: 65 },
    { desc: 'R&R REAR TAILGATE GLASS (GLAZIER STRIP & RESEAL)', h100: 120 },
  ],
  'RR-QTR-REP': [
    { desc: 'R&R REAR QUARTER INTERIOR TRIM, BOOT CARPET & SEAT BOLSTER', h100: 85 },
    { desc: 'R&R REAR QUARTER GLASS, MOULDINGS & FUEL FLAP', h100: 95 },
    { desc: 'R&R INNER REAR WHEELHOUSE LINER & STONE GUARD', h100: 45 },
  ],
  'RR-TAILLAMP': [
    { desc: 'R&R REAR TAIL LAMP ASSEMBLY & SEAL GASKET', h100: 35 },
    { desc: 'TEST TAIL/BRAKE/REVERSE LED CIRCUIT & BULB CHECK', h100: 15 },
  ],
  'SD-FDOOR-REP': [
    { desc: 'R&R FRONT DOOR ASSEMBLY, HINGES & CHECK STRAP', h100: 80 },
    { desc: 'R&R FRONT DOOR TRIM CARD, SPEAKER, VAPOUR BARRIER & LOOM', h100: 60 },
    { desc: 'R&R OUTER DOOR HANDLE, BELT MOULDING, MIRROR & GLASS RUN', h100: 65 },
  ],
  'SD-RDOOR-REP': [
    { desc: 'R&R REAR DOOR ASSEMBLY, HINGES & STRIKER ALIGNMENT', h100: 75 },
    { desc: 'R&R REAR DOOR TRIM CARD, VAPOUR BARRIER & LOOM', h100: 55 },
    { desc: 'R&R REAR OUTER HANDLE, BELT MOULDING & DOOR GLASS', h100: 60 },
  ],
  'SD-MIRROR': [
    { desc: 'R&R EXTERIOR DOOR MIRROR ASSEMBLY & INNER TRIM TRIANGLE', h100: 55 },
    { desc: 'TEST POWER FOLD, INDICATOR & BSM/360 CAMERA LINK', h100: 25 },
  ],
  'SD-SILL': [
    { desc: 'R&R SIDE SILL / ROCKER MOULDING, SCUFF PLATES & CLIPS', h100: 75 },
    { desc: 'R&R UNDERBODY SILL SHIELD & JACKING POINT COVERS', h100: 40 },
  ],
  'GL-WIND': [
    { desc: 'R&R FRONT WINDSCREEN GLASS (URETHANE BOND & MOULDINGS)', h100: 160 },
    { desc: 'R&R COWL GRILLE, WIPER ARMS & RAIN/LIGHT SENSOR GEL PAD', h100: 55 },
  ],
};

/**
 * Builds a complete, granular Australian Smash Repair quote (R&R, Repair, Paint, Sublets/ADAS,
 * and Genuine OEM Parts) directly from the AI-recognized damaged panels using integer-cent math.
 */
export function buildQuoteFromDetectedPanels(opts: {
  panels: DetectedDamagedPanel[];
  adasRequired: boolean;
  jigRequired: boolean;
  workshop?: WorkshopProfile;
  engine: SmashWasmEngine;
  granularNotAtFault?: boolean;
}): {
  rr: LabourLineItem[];
  repair: LabourLineItem[];
  paint: LabourLineItem[];
  other: LabourLineItem[];
  parts: PartLineItem[];
  estimatedExGstCents: number;
  estimatedGrandTotalCents: number;
} {
  const selected = opts.panels.filter((p) => p.selected);
  const rateCents = opts.workshop?.defaultLabourRateCents ?? 11000;
  const markupBps = opts.workshop?.defaultPartsMarkupBps ?? 0;
  const granular = opts.granularNotAtFault !== false;
  const stamp = Date.now();

  const rr: LabourLineItem[] = [];
  const repair: LabourLineItem[] = [];
  const paint: LabourLineItem[] = [];
  const other: LabourLineItem[] = [];
  const parts: PartLineItem[] = [];

  let anyPaint = false;
  let anyBumperPaint = false;
  let anyBlend = false;
  let anyStructural = false;

  for (let i = 0; i < selected.length; i++) {
    const p = selected[i];
    const spec = AU_PANEL_CATALOG.find((s) => s.code === p.code);

    const microLines = granular ? GRANULAR_NOT_AT_FAULT_RR[p.code] : undefined;
    if (microLines && microLines.length > 0) {
      // Scale micro R&R lines proportionally by panel's class-adjusted R&R ratio (floor 1.0x for Not-At-Fault upper justification)
      const baseSum = microLines.reduce((s, x) => s + x.h100, 0);
      const targetH100 = Math.max(baseSum, Math.round(p.estimatedRrHours * 100));
      const scale = baseSum > 0 ? targetH100 / baseSum : 1;
      microLines.forEach((ml, j) => {
        const h100 = Math.max(15, Math.round((ml.h100 * scale) / 5) * 5);
        rr.push({
          id: `ai-rr-${stamp}-${i}-${j}`,
          description: ml.desc,
          hoursHundredths: h100,
          rateCents,
          amountCents: opts.engine.calcLabourLineCents(h100, rateCents),
        });
      });
    } else if (p.estimatedRrHours > 0) {
      const h100 = Math.round(p.estimatedRrHours * 100);
      rr.push({
        id: `ai-rr-${stamp}-${i}`,
        description: `${p.name.toUpperCase()} — R&R / STRIP & FIT (${p.action.toUpperCase()})`,
        hoursHundredths: h100,
        rateCents,
        amountCents: opts.engine.calcLabourLineCents(h100, rateCents),
      });
    }

    if (p.estimatedRepairHours > 0) {
      const h100 = Math.round(p.estimatedRepairHours * 100);
      repair.push({
        id: `ai-rep-${stamp}-${i}`,
        description: `${p.name.toUpperCase()} — COLLISION PANEL REPAIR & ALIGN`,
        hoursHundredths: h100,
        rateCents,
        amountCents: opts.engine.calcLabourLineCents(h100, rateCents),
      });
    }

    if (p.estimatedPaintHours > 0) {
      anyPaint = true;
      if (p.code === 'FR-BUMP' || p.code === 'RR-BUMP') anyBumperPaint = true;
      if (p.requiresBlend) anyBlend = true;
      const h100 = Math.round(p.estimatedPaintHours * 100);
      paint.push({
        id: `ai-pnt-${stamp}-${i}`,
        description: `${p.name.toUpperCase()} — REFINISH BASECOAT & 2K CLEAR`,
        hoursHundredths: h100,
        rateCents,
        amountCents: opts.engine.calcLabourLineCents(h100, rateCents),
      });
    }

    if (spec?.isStructural || p.actionCode >= 4) {
      anyStructural = true;
    }

    // Add OEM Replacement Part whenever actionCode >= 3 (Replace / Cut & Weld)
    if (p.actionCode >= 3) {
      if (p.matchedPart) {
        const isEstSimilarMake = p.matchedPart.matchFlag === 'ESTIMATED_SIMILAR_MAKE_PART';
        const descSuffix = isEstSimilarMake
          ? ` [ESTIMATED_SIMILAR_MAKE_PART${p.matchedPart.matchedModel ? ` · ${p.matchedPart.matchedModel}` : ''}]`
          : '';
        parts.push({
          id: `ai-prt-${stamp}-${i}`,
          description: `${p.matchedPart.description}${descSuffix}`,
          partNo: p.matchedPart.partNo,
          supplyType: p.matchedPart.supplyType,
          supplier: isEstSimilarMake
            ? `${p.matchedPart.supplier} (Verify Exact Model RRP)`
            : p.matchedPart.supplier,
          markupBps,
          qty: 1,
          unitPriceCents: Math.round(p.matchedPart.priceAudExGst * 100),
          sourceUrl: p.matchedPart.itemWebUrl || '',
        });
      } else {
        parts.push({
          id: `ai-prt-${stamp}-${i}`,
          description: `${p.name.toUpperCase()} (${p.supplyMandate === 'OEM_MANDATORY' ? 'GENUINE OEM MANDATE' : 'GENUINE OEM'})`,
          partNo: `OEM-${p.code}`,
          supplyType: 'OEM',
          supplier: 'AU OEM Benchmark (Verify Live RRP)',
          markupBps,
          qty: 1,
          unitPriceCents: spec?.fallbackPartPriceCents ?? 75000,
        });
      }
    }
  }

  // Standard Australian Smash Repair paint & workshop compliance items
  if (anyPaint) {
    paint.push(
      { id: `ai-pnt-tint-${stamp}`, description: 'MIX & MATCH COLOUR TINT (SPECTROPHOTOMETER)', hoursHundredths: 0, rateCents: 0, amountCents: 8000 },
      { id: `ai-pnt-booth-${stamp}`, description: 'SPRAY BOOTH BAKE & CONSUMABLES ALLOWANCE', hoursHundredths: 0, rateCents: 0, amountCents: 18000 },
      { id: `ai-pnt-denib-${stamp}`, description: 'DENIB & POLISH REFINISHED PANELS', hoursHundredths: 0, rateCents: 0, amountCents: 14000 }
    );
    if (anyBumperPaint) {
      paint.push({
        id: `ai-pnt-flex-${stamp}`,
        description: 'FLEX AIDE PLASTICISER & ADHESION PROMOTER',
        hoursHundredths: 0,
        rateCents: 0,
        amountCents: 4000,
      });
    }
    if (anyBlend) {
      const h100 = 180;
      paint.push({
        id: `ai-pnt-blend-${stamp}`,
        description: 'ADJACENT PANEL COLOUR BLEND & CLEAR COAT',
        hoursHundredths: h100,
        rateCents,
        amountCents: opts.engine.calcLabourLineCents(h100, rateCents),
      });
    }
    if (anyStructural) {
      paint.push({
        id: `ai-pnt-wax-${stamp}`,
        description: 'INJECT CAVITY WAX, ANTI-CORROSION & SEAM SEAL',
        hoursHundredths: 0,
        rateCents: 0,
        amountCents: 12000,
      });
    }
  }

  if (selected.length > 0) {
    other.push(
      { id: `ai-oth-scan-${stamp}`, description: 'PRE & POST REPAIR OBD-II DIAGNOSTIC SCAN & CLEAR CODES', hoursHundredths: 0, rateCents: 0, amountCents: 28000 },
      { id: `ai-oth-batt-${stamp}`, description: 'DISCONNECT & RECONNECT BATTERY / STATIC PROTECTION', hoursHundredths: 0, rateCents: 0, amountCents: 2000 },
      { id: `ai-oth-env-${stamp}`, description: 'ENVIRONMENTAL LEVY & WASTE DISPOSAL', hoursHundredths: 0, rateCents: 0, amountCents: 2500 },
      { id: `ai-oth-wash-${stamp}`, description: 'FINAL QC ROAD TEST, WASH & DETAIL VEHICLE', hoursHundredths: 0, rateCents: 0, amountCents: 14000 }
    );

    if (opts.adasRequired) {
      other.push({
        id: `ai-oth-adas-${stamp}`,
        description: 'ADAS RADAR / BSM / PARKING SENSOR STATIC & DYNAMIC CALIBRATION',
        hoursHundredths: 0,
        rateCents: 0,
        amountCents: 35000,
      });
    }
    if (opts.jigRequired || anyStructural) {
      repair.push({
        id: `ai-rep-jig-${stamp}`,
        description: 'STRUCTURAL CHASSIS MEASURING, JIG PULL & GAP SQUARING',
        hoursHundredths: 350,
        rateCents,
        amountCents: opts.engine.calcLabourLineCents(350, rateCents),
      });
      other.push({
        id: `ai-oth-align-${stamp}`,
        description: '4-WHEEL ALIGNMENT & SUSPENSION GEOMETRY CHECK',
        hoursHundredths: 0,
        rateCents: 0,
        amountCents: 15000,
      });
    }

    parts.push({
      id: `ai-prt-sundries-${stamp}`,
      description: 'CLIPS, RETAINERS, ADHESIVES & WORKSHOP SUNDRIES',
      partNo: 'STOCK',
      supplyType: 'Stock',
      supplier: 'Workshop Consumables',
      markupBps: 0,
      qty: 1,
      unitPriceCents: 3500,
    });
  }

  const rrCents = rr.reduce((a, x) => a + x.amountCents, 0);
  const repCents = repair.reduce((a, x) => a + x.amountCents, 0);
  const pntCents = paint.reduce((a, x) => a + x.amountCents, 0);
  const othCents = other.reduce((a, x) => a + x.amountCents, 0);
  let prtBase = 0;
  let prtMarkup = 0;
  for (const part of parts) {
    const lb = opts.engine.calcPartLineCents(part.unitPriceCents, part.qty);
    prtBase += lb;
    prtMarkup += opts.engine.calcMarkupCents(lb, part.markupBps);
  }
  const estimatedExGstCents = opts.engine.calcQuoteExGstCents(
    rrCents,
    repCents,
    pntCents,
    prtBase,
    prtMarkup,
    othCents
  );
  const estimatedGrandTotalCents = opts.engine.calcQuoteGrandTotalCents(
    rrCents,
    repCents,
    pntCents,
    prtBase,
    prtMarkup,
    othCents
  );

  return {
    rr,
    repair,
    paint,
    other,
    parts,
    estimatedExGstCents,
    estimatedGrandTotalCents,
  };
}

/**
 * Generates a realistic high-contrast synthetic collision inspection test frame
 * (smooth metallic painted vehicle silhouette + localized crushed cavity, sharp metal creases,
 * exposed primer scrape, and fractured lamp spiderweb) so assessors can stress-test the
 * Rust + Zig + Mojo + Gleam pipeline instantly.
 */
export function renderSyntheticCollisionTestCanvas(zone: DamageZone): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 420;
  const ctx = canvas.getContext('2d')!;

  // Workshop studio gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, 420);
  bg.addColorStop(0, '#1e293b');
  bg.addColorStop(0.62, '#334155');
  bg.addColorStop(1, '#475569');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 640, 420);

  // Smooth glossy metallic blue-silver vehicle body panel
  const bodyGrad = ctx.createLinearGradient(80, 90, 560, 360);
  bodyGrad.addColorStop(0, '#1d4ed8');
  bodyGrad.addColorStop(0.5, '#2563eb');
  bodyGrad.addColorStop(1, '#1e3a8a');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.roundRect(72, 96, 496, 250, 26);
  ctx.fill();

  // Rear / Front glass area
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(130, 112, 380, 74, 12);
  ctx.fill();

  // Bumper seam line
  ctx.strokeStyle = 'rgba(15,23,42,0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(78, 258);
  ctx.lineTo(562, 258);
  ctx.stroke();

  // Impact Zone 1: Heavy structural crush cavity + bare-metal creases on lower-center bumper/tailgate
  const cx = zone === 'LH Side' ? 255 : zone === 'RH Side' ? 385 : 320;
  const cy = zone === 'Roof / Glass' ? 148 : 288;
  for (let i = 0; i < 48; i++) {
    const angle = (i / 48) * Math.PI * 2;
    const r = 18 + ((i * 19) % 58);
    ctx.strokeStyle = i % 3 === 0 ? '#090d16' : i % 3 === 1 ? '#e2e8f0' : '#94a3b8';
    ctx.lineWidth = 2 + (i % 4);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * 6, cy + Math.sin(angle) * 6);
    ctx.lineTo(cx + Math.cos(angle + 0.14) * r * 1.45, cy + Math.sin(angle - 0.12) * r * 0.82);
    ctx.stroke();
  }

  // Deep shadow crush pocket + exposed grey primer scuff
  ctx.fillStyle = 'rgba(10,14,22,0.86)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, 46, 22, -0.15, 0, Math.PI * 2);
  ctx.fill();

  for (let s = 0; s < 26; s++) {
    const sx = cx - 82 + ((s * 17) % 164);
    const sy = cy - 28 + ((s * 23) % 56);
    ctx.strokeStyle = s % 2 === 0 ? '#f8fafc' : '#cbd5e1';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + 28, sy + ((s % 5) - 2) * 5);
    ctx.stroke();
  }

  // Impact Zone 2: Fractured headlamp / tail lamp spiderweb (left side)
  const lx = zone === 'RH Side' ? 470 : 148;
  const ly = 205;
  ctx.fillStyle = zone === 'Rear' ? '#dc2626' : '#e2e8f0';
  ctx.beginPath();
  ctx.roundRect(lx - 42, ly - 22, 84, 44, 8);
  ctx.fill();
  for (let k = 0; k < 22; k++) {
    const a = (k / 22) * Math.PI * 2;
    ctx.strokeStyle = k % 2 === 0 ? '#ffffff' : '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx + Math.cos(a) * 38, ly + Math.sin(a) * 20);
    ctx.stroke();
  }

  // Subtle inspection HUD watermark
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = 'bold 12px monospace';
  ctx.fillText(`AUTOQUOTE AU SYNTHETIC CRASH CALIBRATION · ZONE: ${zone.toUpperCase()}`, 18, 402);

  return canvas;
}
