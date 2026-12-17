/**
 * AQ-88 Need for Speed Underground Concrete Garage & Surface-Conformant Laser Diagnostic Engine
 *
 * Features:
 *  - Full 3D Brutalist Poured-Concrete Garage Bay (curved concrete walls, columns, steel I-beam cross-brace)
 *  - 4 Overhead Glowing Emissive Linear LED Ceiling Tube Fixtures + volumetric halo glow
 *  - Wet polished dark concrete garage floor + atmospheric exponential depth fog
 *  - Physical 34cm-tall AQ-88 cylindrical turntable drum with stenciled "AQ-88 (AUSTRALIAN COLLISION BENCHMARK)"
 *  - Automotive MeshPhysicalMaterial clearcoat paint + glowing OEM Next-Gen LED DRL headlights
 *  - Clean metallic gunmetal default state + fiery single-zone surface-conformant topographic laser scan
 *  - Symmetric L/H + R/H raycasting across 5 zones (Bumper, Front Guard, Front Door, ADAS Grille, Chassis Sill)
 *  - Idle automatic diagnostic showcase sweep (f_0 -> f_9 -> f_19 -> f_29) yielding instantly to user cursor
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export type DiagnosticZoneId = 'bumper' | 'guard' | 'door' | 'adas' | 'rail';

export interface DiagnosticZoneSpec {
  id: DiagnosticZoneId;
  meshNames: readonly string[];
  chipLabel: string;
  title: string;
  metric: string;
  metaLine: string;
  warnLine: string;
  shortLabel: string;
  colorHex: string;
  hotCoreHex: string;
  oemPrice: string;
  marketPrice: string;
  statusTag: string;
  savingsNote: string;
  /** Camera offset when inspecting (X sign flips automatically to match whichever side faces viewer) */
  inspectPos: [number, number, number];
  inspectTarget: [number, number, number];
}

export const DIAGNOSTIC_ZONES: readonly DiagnosticZoneSpec[] = [
  {
    id: 'bumper',
    meshNames: ['Panel_FrontBumper'],
    chipLabel: 'FR-Bumper',
    title: 'FR-BUMPER • MPN EB3B-17757 • 86% REPLACE',
    metric: '86% REPLACE',
    metaLine: 'OEM A$2,850 → AU WRECKER A$1,420',
    warnLine: 'SAVED A$1,430 • CAPRICORN VERIFIED',
    shortLabel: 'FR-BUMPER • 86% REPLACE',
    colorHex: '#FF4422',
    hotCoreHex: '#FFB088',
    oemPrice: 'A$2,850',
    marketPrice: 'A$1,420',
    statusTag: '[MATCHED]',
    savingsNote: 'Save A$1,430 vs OEM · NSW Wrecker Live Match',
    inspectPos: [2.85, 0.88, 3.85],
    inspectTarget: [0.0, 0.56, 2.05],
  },
  {
    id: 'guard',
    meshNames: ['Panel_LH_FrontGuard', 'Panel_RH_FrontGuard'],
    chipLabel: 'Front Guard',
    title: 'R/H FRONT GUARD • 54% REPAIR',
    metric: '54% REPAIR',
    metaLine: 'NTAR 3.8H • VIC SALVAGE A$680',
    warnLine: 'ADAS RADAR CHECK REQUIRED',
    shortLabel: 'FRONT GUARD • 54% REPAIR',
    colorHex: '#FF8A00',
    hotCoreHex: '#FFE099',
    oemPrice: 'A$1,240',
    marketPrice: 'A$680',
    statusTag: '[VIC STOCK]',
    savingsNote: 'Save A$560 vs OEM · VIC Salvage Live Match',
    inspectPos: [3.95, 1.04, 2.55],
    inspectTarget: [0.45, 0.88, 1.42],
  },
  {
    id: 'door',
    meshNames: ['Panel_LH_FrontDoor', 'Panel_RH_FrontDoor'],
    chipLabel: 'Door Blend',
    title: 'FRONT DOOR SKIN • 32% BLEND',
    metric: '32% BLEND',
    metaLine: 'NTAR 2.6H • 2K CLEARCOAT BLEND A$410',
    warnLine: 'SPECTRO COLOUR MATCH • 0.0% GLARE',
    shortLabel: 'DOOR SKIN • 32% BLEND',
    colorHex: '#F59E0B',
    hotCoreHex: '#FDE68A',
    oemPrice: 'A$690',
    marketPrice: 'A$410',
    statusTag: '[APPROVED]',
    savingsNote: 'Adjacent metallic blend · Booth & 2K allowance verified',
    inspectPos: [4.35, 1.05, 0.75],
    inspectTarget: [0.45, 0.86, 0.35],
  },
  {
    id: 'adas',
    meshNames: ['Sensor_ADAS_Grille'],
    chipLabel: 'ADAS Radar',
    title: 'ADAS FRONT RADAR • CALIBRATION',
    metric: 'CALIB REQ',
    metaLine: 'PRE/POST SCAN • OEM CALIB A$580',
    warnLine: 'EX CHINA BACKORDER AVOIDED',
    shortLabel: 'ADAS RADAR • CALIB REQ',
    colorHex: '#F59E0B',
    hotCoreHex: '#FEF08A',
    oemPrice: 'A$580',
    marketPrice: 'A$580',
    statusTag: '[COMPLIANT]',
    savingsNote: 'OEM Dynamic + Static Radar Calibration Certificate',
    inspectPos: [1.55, 1.08, 4.15],
    inspectTarget: [0.0, 0.94, 2.25],
  },
  {
    id: 'rail',
    meshNames: ['Chassis_Sill_LH', 'Chassis_Sill_RH'],
    chipLabel: 'Chassis Rail',
    title: 'CHASSIS RAIL • 0.0% DEV • WOVR PASS',
    metric: '0.0% DEV',
    metaLine: 'IAG / NRMA 65% PAV THRESHOLD: PASS',
    warnLine: 'SHA-256 STRUCTURAL SEAL READY',
    shortLabel: 'CHASSIS RAIL • WOVR PASS',
    colorHex: '#10B981',
    hotCoreHex: '#A7F3D0',
    oemPrice: 'LASER',
    marketPrice: '0.0 mm',
    statusTag: '[WOVR PASS]',
    savingsNote: 'Structural Sill Within ±0.3 mm OEM Laser Tolerance',
    inspectPos: [4.45, 0.82, 0.45],
    inspectTarget: [0.52, 0.44, -0.05],
  },
] as const;

export type ScanPhase = 'loading' | 'scanning' | 'locked' | 'error';

export interface ProjectedAnchor {
  x: number;
  y: number;
  visible: boolean;
}

export interface EngineCallbacks {
  onReady: () => void;
  onError: (err: unknown) => void;
  onActiveZoneChange: (zoneId: DiagnosticZoneId | null, source: 'auto' | 'hover' | 'select') => void;
  onUserInteract: () => void;
  onAnchorProjected: (zoneId: DiagnosticZoneId | null, anchor: ProjectedAnchor | null) => void;
}

export interface ShowroomEngineHandle {
  focusZone: (zoneId: DiagnosticZoneId | null) => void;
  setExternalHover: (zoneId: DiagnosticZoneId | null) => void;
  triggerTour: () => void;
  setXrayMode: (enabled: boolean) => void;
  setAutoRotate: (enabled: boolean) => void;
  setInteractive: (enabled: boolean) => void;
  resetCamera: () => void;
  pause: () => void;
  resume: () => void;
  dispose: () => void;
}

// Wide heroic Need for Speed garage stance: shows ceiling LED tubes overhead, full truck center, and AQ-88 drum stencil foreground
const DEFAULT_CAMERA_POS = new THREE.Vector3(5.65, 1.18, 5.25);
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(-0.06, 0.76, -0.08);
const PLINTH_HEIGHT = 0.36;
const PLINTH_RADIUS = 3.32;
const MODEL_URL = '/models/aq88_ute_rhd_pbr.glb';

const TOUR_SEQUENCE: ReadonlyArray<DiagnosticZoneId | null> = [
  'guard',
  'bumper',
  'door',
  'adas',
  'rail',
  null,
];

const LASER_VERT = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = position;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 mvPosition = viewMatrix * worldPos;
    vViewPos = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const LASER_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uHotCore;
  uniform float uIntensity;
  uniform float uTime;
  uniform vec3 uBboxMin;
  uniform vec3 uBboxMax;
  varying vec3 vNormalW;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  float crispGrid(float coord, float freq, float widthPx) {
    float p = coord * freq;
    float fw = max(fwidth(p), 0.0004);
    float d = abs(fract(p - 0.5) - 0.5) / fw;
    return 1.0 - smoothstep(widthPx * 0.5, widthPx * 0.5 + 1.1, d);
  }

  void main() {
    if (uIntensity < 0.008) discard;

    vec3 n = normalize(vNormalW);
    vec3 v = normalize(vViewPos);
    float ndotv = abs(dot(n, v));
    float fresnel = pow(1.0 - ndotv, 2.15);

    // Dense curved topographic contour lines (Need for Speed / CAD laser scan mesh)
    float gx = crispGrid(vWorldPos.x, 28.0, 0.88);
    float gy = crispGrid(vWorldPos.y - uTime * 0.018, 28.0, 0.88);
    float gz = crispGrid(vWorldPos.z, 28.0, 0.88);
    vec3 w = pow(abs(n), vec3(3.0));
    w /= max(w.x + w.y + w.z, 0.0001);
    float fineMesh = w.x * max(gy, gz) + w.y * max(gx, gz) + w.z * max(gx, gy);

    // Major contour ribs
    float mx = crispGrid(vWorldPos.x, 8.5, 1.15);
    float my = crispGrid(vWorldPos.y, 8.5, 1.15);
    float mz = crispGrid(vWorldPos.z, 8.5, 1.15);
    float majorMesh = w.x * max(my, mz) + w.y * max(mx, mz) + w.z * max(mx, my);

    // Soft glowing perimeter seam along panel cut edges (no blown-out white box)
    vec3 span = max(uBboxMax - uBboxMin, vec3(0.05));
    vec3 normBox = clamp((vLocalPos - uBboxMin) / span, 0.0, 1.0);
    vec3 edgeDist = min(normBox, 1.0 - normBox) * span;
    float minEdge = min(min(edgeDist.x, edgeDist.y), edgeDist.z);
    float seamGlow = exp(-minEdge * 22.0) * 0.72;
    float seamLine = (1.0 - smoothstep(0.003, 0.016, minEdge)) * 0.85;

    float sweep = 0.88 + 0.12 * sin(vWorldPos.z * 5.0 - uTime * 3.8);
    float meshVal = clamp(fineMesh * 0.48 + majorMesh * 0.56, 0.0, 1.0);
    float edgeEnergy = clamp(fresnel * 0.68 + seamGlow + seamLine, 0.0, 1.0);

    float alpha = clamp((meshVal * 0.52 + edgeEnergy * 0.66 + 0.06) * uIntensity * sweep, 0.0, 0.86);
    vec3 col = mix(uColor, uHotCore, clamp(seamLine * 0.65 + majorMesh * 0.25 + fresnel * 0.25, 0.0, 0.78));
    gl_FragColor = vec4(col, alpha);
  }
`;

function createConcreteWallTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base dark poured concrete gradient (visible industrial concrete slabs in background)
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, '#10141b');
  bg.addColorStop(0.24, '#232933');
  bg.addColorStop(0.76, '#1c2129');
  bg.addColorStop(1.0, '#0c0f14');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Deterministic concrete grain speckle
  let seed = 8801;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 9500; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const sz = 1 + rand() * 3.2;
    const lum = rand() > 0.5 ? 255 : 0;
    const a = 0.015 + rand() * 0.032;
    ctx.fillStyle = `rgba(${lum},${lum},${lum},${a.toFixed(3)})`;
    ctx.fillRect(x, y, sz, sz);
  }

  // Architectural formwork slab seams & tie-rod holes
  const cols = 8;
  const rows = 3;
  ctx.strokeStyle = 'rgba(5, 7, 10, 0.65)';
  ctx.lineWidth = 2;
  for (let c = 0; c <= cols; c++) {
    const x = (c / cols) * w;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let r = 1; r < rows; r++) {
    const y = (r / rows) * h;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(4, 6, 9, 0.72)';
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const x0 = (c / cols) * w;
      const y0 = (r / rows) * h;
      const cw = w / cols;
      const ch = h / rows;
      for (const [ox, oy] of [
        [18, 18],
        [cw - 18, 18],
        [18, ch - 18],
        [cw - 18, ch - 18],
      ]) {
        ctx.beginPath();
        ctx.arc(x0 + ox, y0 + oy, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

function createWetFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const rad = ctx.createRadialGradient(size / 2, size / 2, 40, size / 2, size / 2, size / 2);
  rad.addColorStop(0.0, '#14181f');
  rad.addColorStop(0.6, '#0d1016');
  rad.addColorStop(1.0, '#06080c');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  let seed = 4409;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 2 + rand() * 9;
    const lum = rand() > 0.45 ? 36 : 8;
    ctx.fillStyle = `rgba(${lum},${lum + 3},${lum + 7},0.06)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle garage expansion joints
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1.5;
  for (let i = 1; i < 4; i++) {
    const p = (i / 4) * size;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createTurntableTopTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Brushed dark concrete/graphite turntable deck
  const bg = ctx.createRadialGradient(cx, cy, 30, cx, cy, size * 0.5);
  bg.addColorStop(0.0, '#1b2028');
  bg.addColorStop(0.62, '#14181f');
  bg.addColorStop(0.92, '#0e1117');
  bg.addColorStop(1.0, '#090c10');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle concrete grain
  let seed = 1988;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 6000; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 498;
    const lum = rand() > 0.5 ? 220 : 10;
    ctx.fillStyle = `rgba(${lum},${lum},${lum},0.025)`;
    ctx.fillRect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2, 2);
  }

  // Recessed steel turntable outer track seam (exact match to AQ-88 concrete plinth photo)
  ctx.save();
  ctx.translate(cx, cy);
  for (const ring of [
    { r: 468, color: 'rgba(4, 6, 9, 0.92)', width: 7 },
    { r: 463, color: 'rgba(148, 163, 184, 0.24)', width: 1.5 },
    { r: 496, color: 'rgba(203, 213, 225, 0.22)', width: 2.5 },
  ]) {
    ctx.beginPath();
    ctx.arc(0, 0, ring.r, 0, Math.PI * 2);
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = ring.width;
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createAq88DecalTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 220;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(203, 213, 225, 0.52)';
  ctx.font = '600 108px "Inter", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('AQ-88', 36, 118);

  ctx.fillStyle = 'rgba(148, 163, 184, 0.44)';
  ctx.font = '600 23px "JetBrains Mono", monospace';
  ctx.fillText('(AUSTRALIAN', 385, 88);
  ctx.fillText('COLLISION', 385, 118);
  ctx.fillText('BENCHMARK)', 385, 148);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates a selective PBR roughnessMap from the vehicle's albedo texture so black rubber tyres &
 * grille remain satin-matte (roughness ~0.82) while painted gunmetal body panels gleam with glossy clearcoat!
 */
function buildSelectiveRoughnessMap(albedoMap: THREE.Texture | null): THREE.CanvasTexture | null {
  const srcImg = albedoMap?.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap | undefined;
  if (!srcImg || !('width' in srcImg) || !srcImg.width) return null;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(srcImg as CanvasImageSource, 0, 0, size, size);
  const imgData = ctx.getImageData(0, 0, size, size);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255;
    // Dark rubber tyres & honeycomb grille (lum < 0.19) -> high roughness (215/255 = 0.84)
    // Metallic gunmetal body & glass (lum >= 0.24) -> glossy studio sheen (68/255 = 0.27)
    const t = Math.max(0, Math.min(1, (lum - 0.16) / 0.12));
    const roughByte = Math.round(218 * (1 - t) + 66 * t);
    d[i] = roughByte;
    d[i + 1] = roughByte;
    d[i + 2] = roughByte;
    d[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
  const rTex = new THREE.CanvasTexture(canvas);
  rTex.flipY = albedoMap!.flipY;
  return rTex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(1.0, 2.0);
  const grad = ctx.createRadialGradient(0, 0, 26, 0, 0, 120);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.94)');
  grad.addColorStop(0.58, 'rgba(0, 0, 0, 0.78)');
  grad.addColorStop(0.84, 'rgba(0, 0, 0, 0.32)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(235, 246, 255, 0.85)');
  g.addColorStop(0.28, 'rgba(205, 228, 255, 0.32)');
  g.addColorStop(0.65, 'rgba(160, 195, 245, 0.08)');
  g.addColorStop(1.0, 'rgba(160, 195, 245, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGarageEnvScene(): THREE.Scene {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#06080c');

  const room = new THREE.Mesh(
    new THREE.BoxGeometry(24, 10, 24),
    new THREE.MeshBasicMaterial({ color: '#0b0e14', side: THREE.BackSide })
  );
  room.position.y = 3.5;
  envScene.add(room);

  // 4 bright linear ceiling LED tubes reflected directly in the car's clearcoat paint
  const tubeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.8, 3.0, 3.25),
    side: THREE.DoubleSide,
  });
  for (const [lx, ly, lz, w, d] of [
    [-2.1, 4.3, 1.5, 0.32, 3.6],
    [2.1, 4.3, 1.5, 0.32, 3.6],
    [-2.1, 4.3, -1.9, 0.32, 3.6],
    [2.1, 4.3, -1.9, 0.32, 3.6],
    [0.0, 3.2, 5.6, 5.4, 0.28],
  ]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, d), tubeMat);
    strip.position.set(lx, ly, lz);
    strip.rotation.x = Math.PI / 2;
    envScene.add(strip);
  }

  // Side horizon bounce cards so metallic doors & wheel arches gleam cleanly
  const sideCardMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.85, 0.94, 1.08),
    side: THREE.DoubleSide,
  });
  for (const sx of [-6.4, 6.4]) {
    const card = new THREE.Mesh(new THREE.PlaneGeometry(9.0, 1.5), sideCardMat);
    card.position.set(sx, 1.35, 0);
    card.lookAt(0, 0.9, 0);
    envScene.add(card);
  }

  return envScene;
}

interface MeshEntry {
  mesh: THREE.Mesh;
  laserMat: THREE.ShaderMaterial;
  wireMat: THREE.MeshBasicMaterial;
  anchorLocal: THREE.Vector3;
  sideSign: number; // +1 for LH (+X), -1 for RH (-X), 0 for center
}

interface ZoneRuntime {
  spec: DiagnosticZoneSpec;
  entries: MeshEntry[];
  intensity: number;
}

export async function createAq88ShowroomEngine(
  container: HTMLElement,
  callbacks: EngineCallbacks
): Promise<ShowroomEngineHandle> {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    callbacks.onError(err);
    throw err;
  }

  const isSoftwareGl = (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) ?? '');
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return false;
    }
  })();

  const isMobile =
    typeof window !== 'undefined' &&
    (window.innerWidth <= 820 ||
      ((navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8) <= 4);

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(
    isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2)
  );
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x06080c, 1);

  const canvas = renderer.domElement;
  canvas.className = 'aq88-webgl-canvas';
  canvas.setAttribute(
    'aria-label',
    'Interactive 3D AQ-88 collision showroom — drag 360 degrees or hover panels to inspect'
  );
  container.appendChild(canvas);

  const initialW = Math.max(container.clientWidth, 320);
  const initialH = Math.max(container.clientHeight, 260);
  const computeAdaptiveFov = (w: number, h: number) => {
    const aspect = w / Math.max(h, 1);
    return aspect < 1.35 ? Math.min(48, Math.round(33 * (1.44 / Math.max(aspect, 0.72)))) : 33;
  };
  renderer.setSize(initialW, initialH, false);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#07090d');
  scene.fog = new THREE.FogExp2('#07090d', 0.022);

  const camera = new THREE.PerspectiveCamera(
    computeAdaptiveFov(initialW, initialH),
    initialW / initialH,
    0.1,
    55
  );
  camera.position.copy(DEFAULT_CAMERA_POS);

  // Garage PMREM reflections
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = createGarageEnvScene();
  const envRT = pmrem.fromScene(envScene, 0.02);
  scene.environment = envRT.texture;
  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) m.dispose();
    }
  });
  pmrem.dispose();

  // ── 3D NEED FOR SPEED UNDERGROUND CONCRETE GARAGE ARCHITECTURE ──
  const garageGroup = new THREE.Group();
  scene.add(garageGroup);

  const wallTex = createConcreteWallTexture();
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    roughness: 0.88,
    metalness: 0.08,
    side: THREE.BackSide,
  });
  const bayWalls = new THREE.Mesh(
    new THREE.CylinderGeometry(11.6, 11.6, 6.8, 48, 1, true),
    wallMat
  );
  bayWalls.position.y = 3.0 - PLINTH_HEIGHT;
  garageGroup.add(bayWalls);

  // Dark steel ceiling deck + structural rafters (at y = 3.22m so linear LED ceiling tubes frame top of viewport!)
  const ceilingMat = new THREE.MeshStandardMaterial({
    color: '#080b10',
    roughness: 0.85,
    metalness: 0.35,
  });
  const ceilingSlab = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), ceilingMat);
  ceilingSlab.rotation.x = Math.PI / 2;
  ceilingSlab.position.y = 3.28;
  garageGroup.add(ceilingSlab);

  const beamMat = new THREE.MeshStandardMaterial({
    color: '#131820',
    roughness: 0.62,
    metalness: 0.48,
  });
  for (const bz of [-4.6, -1.8, 1.0, 3.8]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(22, 0.22, 0.20), beamMat);
    beam.position.set(0, 3.16, bz);
    garageGroup.add(beam);
  }

  // Structural concrete wall pilasters + diagonal steel I-beam cross-brace on left bay wall
  const pilasterMat = new THREE.MeshStandardMaterial({
    color: '#1b2029',
    roughness: 0.80,
    metalness: 0.14,
  });
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 + 0.18;
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.46, 6.6, 0.46), pilasterMat);
    col.position.set(Math.cos(ang) * 11.15, 2.5, Math.sin(ang) * 11.15);
    col.rotation.y = -ang;
    garageGroup.add(col);
  }

  // Left-background diagonal industrial steel wind-brace (visible behind front bumper on left concrete wall!)
  const brace = new THREE.Mesh(new THREE.BoxGeometry(0.14, 6.2, 0.14), beamMat);
  brace.position.set(-7.6, 1.6, 2.2);
  brace.rotation.x = 0.55;
  brace.rotation.z = -0.25;
  garageGroup.add(brace);

  // 4 Overhead Glowing Emissive Linear LED Tube Fixtures (clearly visible across upper concrete garage ceiling!)
  const glowTex = createSoftGlowTexture();
  const fixtureHousingMat = new THREE.MeshStandardMaterial({
    color: '#0e1218',
    roughness: 0.5,
    metalness: 0.6,
  });
  const ledTubeMat = new THREE.MeshBasicMaterial({ color: '#f4f9ff', fog: false });
  const haloMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });

  for (const [fx, fy, fz, len, ry] of [
    [-3.45, 2.72, 0.95, 2.35, 0.08],
    [-0.55, 2.86, -1.55, 2.55, 0.08],
    [1.65, 2.78, -3.65, 2.55, 0.08],
    [-4.75, 2.74, -2.35, 2.35, 0.08],
  ]) {
    const fixGroup = new THREE.Group();
    fixGroup.position.set(fx, fy, fz);
    fixGroup.rotation.y = ry;

    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, len + 0.12), fixtureHousingMat);
    housing.position.y = 0.035;
    fixGroup.add(housing);

    const tube = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.03, len), ledTubeMat);
    fixGroup.add(tube);

    const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.3, len * 1.3), haloMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = -0.025;
    fixGroup.add(halo);

    garageGroup.add(fixGroup);
  }

  // Wet Polished Garage Concrete Floor (sits at y = -PLINTH_HEIGHT so the AQ-88 drum rises 34cm above it!)
  const wetFloorTex = createWetFloorTexture();
  const wetFloorMat = new THREE.MeshStandardMaterial({
    map: wetFloorTex,
    roughness: 0.36,
    metalness: 0.24,
  });
  const garageFloor = new THREE.Mesh(new THREE.CircleGeometry(12.2, 64), wetFloorMat);
  garageFloor.rotation.x = -Math.PI / 2;
  garageFloor.position.y = -PLINTH_HEIGHT;
  garageFloor.receiveShadow = !isSoftwareGl;
  garageGroup.add(garageFloor);

  // ── LIGHTING RIG ──
  const hemi = new THREE.HemisphereLight('#c5d4e6', '#07090d', 0.56);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight('#f4f8ff', 1.85);
  keyLight.position.set(4.8, 5.4, 4.8);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1.5;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -4.2;
    keyLight.shadow.camera.right = 4.2;
    keyLight.shadow.camera.top = 4.2;
    keyLight.shadow.camera.bottom = -4.2;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const backRimLight = new THREE.DirectionalLight('#dbeafe', 1.18);
  backRimLight.position.set(-5.4, 3.6, -4.4);
  scene.add(backRimLight);

  const sideFillLight = new THREE.DirectionalLight('#94a3b8', 0.62);
  sideFillLight.position.set(5.2, 1.5, -2.5);
  scene.add(sideFillLight);

  if (!isSoftwareGl) {
    RectAreaLightUniformsLib.init();
    const softbox = new THREE.RectAreaLight('#eef5ff', 2.25, 5.4, 1.5);
    softbox.position.set(0.4, 3.85, 0.3);
    softbox.lookAt(0, 0.8, 0);
    scene.add(softbox);
  }

  // ── PHYSICAL 34cm AQ-88 CONCRETE TURNTABLE DRUM ──
  const turntableGroup = new THREE.Group();
  scene.add(turntableGroup);

  const podiumTopTex = createTurntableTopTexture();
  const podiumDecalTex = createAq88DecalTexture();

  const drumTopMat = new THREE.MeshStandardMaterial({
    map: podiumTopTex,
    roughness: 0.54,
    metalness: 0.22,
  });
  const drumSideMat = new THREE.MeshStandardMaterial({
    color: '#0e1218',
    roughness: 0.68,
    metalness: 0.28,
  });
  const drumBottomMat = new THREE.MeshBasicMaterial({ color: '#050608' });

  const plinthDrum = new THREE.Mesh(
    new THREE.CylinderGeometry(PLINTH_RADIUS, PLINTH_RADIUS + 0.03, PLINTH_HEIGHT, 96, 1, false),
    [drumSideMat, drumTopMat, drumBottomMat]
  );
  plinthDrum.position.y = -PLINTH_HEIGHT * 0.5;
  plinthDrum.receiveShadow = !isSoftwareGl;
  turntableGroup.add(plinthDrum);

  // Curved "AQ-88 (AUSTRALIAN COLLISION BENCHMARK)" architectural stencil decals mounted flush on drum wall
  const decalMat = new THREE.MeshBasicMaterial({
    map: podiumDecalTex,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  for (const thetaStart of [0.34, 2.44, 4.54]) {
    const decalArc = new THREE.Mesh(
      new THREE.CylinderGeometry(
        PLINTH_RADIUS + 0.018,
        PLINTH_RADIUS + 0.034,
        PLINTH_HEIGHT * 0.72,
        28,
        1,
        true,
        thetaStart,
        0.54
      ),
      decalMat
    );
    decalArc.position.y = -PLINTH_HEIGHT * 0.52;
    turntableGroup.add(decalArc);
  }

  // Subtle upper chamfer rim ring on the drum edge
  const drumRim = new THREE.Mesh(
    new THREE.TorusGeometry(PLINTH_RADIUS - 0.01, 0.012, 12, 96),
    new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.35, metalness: 0.72 })
  );
  drumRim.rotation.x = Math.PI / 2;
  drumRim.position.y = -0.004;
  turntableGroup.add(drumRim);

  // Dark AO shadow around base of drum on garage floor
  const contactShadowTex = createContactShadowTexture();
  const drumBaseShadow = new THREE.Mesh(
    new THREE.CircleGeometry(PLINTH_RADIUS + 0.52, 64),
    new THREE.MeshBasicMaterial({
      color: '#000000',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  drumBaseShadow.rotation.x = -Math.PI / 2;
  drumBaseShadow.position.y = -PLINTH_HEIGHT + 0.003;
  garageGroup.add(drumBaseShadow);

  // Grounded AO contact shadow directly beneath vehicle chassis & 4 tyres
  const vehicleContactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.85, 5.75),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
  );
  vehicleContactShadow.rotation.x = -Math.PI / 2;
  vehicleContactShadow.position.set(0, 0.003, 0);
  turntableGroup.add(vehicleContactShadow);

  const shadowFloor = new THREE.Mesh(
    new THREE.CircleGeometry(PLINTH_RADIUS - 0.04, 48),
    new THREE.ShadowMaterial({ opacity: 0.45 })
  );
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.position.y = 0.004;
  shadowFloor.receiveShadow = !isSoftwareGl;
  turntableGroup.add(shadowFloor);

  // OrbitControls — vertical scroll never hijacked; smooth damped 360° garage orbit
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(DEFAULT_CAMERA_TARGET);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.minDistance = 3.6;
  controls.maxDistance = 8.4;
  controls.minPolarAngle = 1.02;
  controls.maxPolarAngle = 1.485;
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.06;
  controls.rotateSpeed = 0.72;
  controls.autoRotate = false;
  controls.autoRotateSpeed = 0.34;
  controls.update();

  // State
  let disposed = false;
  let paused = false;
  let rafId = 0;
  let xrayMode = false;
  let autoSpinEnabled = false;
  let hoveredZone: DiagnosticZoneId | null = null;
  let externalHoverZone: DiagnosticZoneId | null = null;
  let selectedZone: DiagnosticZoneId | null = null;
  let tourIndex = 0;
  let tourLastSwitchMs = performance.now();
  let lastReportedZone: DiagnosticZoneId | null | undefined = undefined;
  let lastReportedSource: 'auto' | 'hover' | 'select' = 'auto';

  let camLerpActive = false;
  const desiredCamPos = DEFAULT_CAMERA_POS.clone();
  const desiredTarget = DEFAULT_CAMERA_TARGET.clone();

  const vehicleRoot = new THREE.Group();
  turntableGroup.add(vehicleRoot);

  const zones = new Map<DiagnosticZoneId, ZoneRuntime>();
  for (const spec of DIAGNOSTIC_ZONES) {
    zones.set(spec.id, { spec, entries: [], intensity: 0 });
  }
  const raycastTargets: THREE.Mesh[] = [];
  const mainBodyMeshes: Array<{
    mesh: THREE.Mesh;
    origMat: THREE.Material | THREE.Material[];
    xrayMat: THREE.MeshPhysicalMaterial;
    xrayWire: THREE.Mesh;
  }> = [];

  function resolveCameraSideSign(): number {
    return camera.position.x >= 0 ? 1 : -1;
  }

  function focusZone(zoneId: DiagnosticZoneId | null) {
    selectedZone = zoneId;
    if (zoneId === null) {
      resetCamera();
      return;
    }
    const spec = DIAGNOSTIC_ZONES.find((z) => z.id === zoneId);
    if (!spec) return;
    controls.autoRotate = false;
    const sign = resolveCameraSideSign();
    desiredCamPos.set(spec.inspectPos[0] * sign, spec.inspectPos[1], spec.inspectPos[2]);
    desiredTarget.set(spec.inspectTarget[0] * sign, spec.inspectTarget[1], spec.inspectTarget[2]);
    camLerpActive = true;
  }

  function resetCamera() {
    selectedZone = null;
    desiredCamPos.copy(DEFAULT_CAMERA_POS);
    desiredTarget.copy(DEFAULT_CAMERA_TARGET);
    camLerpActive = true;
    controls.autoRotate = autoSpinEnabled && !prefersReducedMotion;
  }

  function triggerTour() {
    selectedZone = null;
    hoveredZone = null;
    externalHoverZone = null;
    tourIndex = 0;
    tourLastSwitchMs = performance.now();
    resetCamera();
  }

  function setExternalHover(zoneId: DiagnosticZoneId | null) {
    externalHoverZone = zoneId;
  }

  function setXrayMode(enabled: boolean) {
    xrayMode = enabled;
    for (const item of mainBodyMeshes) {
      item.mesh.material = enabled ? item.xrayMat : item.origMat;
      item.xrayWire.visible = enabled;
    }
    for (const z of zones.values()) {
      for (const e of z.entries) {
        e.wireMat.visible = enabled;
      }
    }
  }

  function setAutoRotate(enabled: boolean) {
    autoSpinEnabled = enabled;
    controls.autoRotate = enabled && !prefersReducedMotion && selectedZone === null;
  }

  function setInteractive(enabled: boolean) {
    controls.enabled = enabled;
    canvas.style.cursor = enabled ? (hoveredZone ? 'pointer' : 'grab') : 'default';
  }

  // Raycasting pointer interactions
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let pointerDownX = 0;
  let pointerDownY = 0;

  function updatePointerNdc(ev: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function pickZone(ev: PointerEvent): DiagnosticZoneId | null {
    if (raycastTargets.length === 0) return null;
    updatePointerNdc(ev);
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(raycastTargets, false);
    if (!hits.length) return null;
    return (hits[0].object.userData.zoneId as DiagnosticZoneId) ?? null;
  }

  const onPointerMove = (ev: PointerEvent) => {
    const next = pickZone(ev);
    if (next !== hoveredZone) {
      hoveredZone = next;
      if (controls.enabled) {
        canvas.style.cursor = next ? 'pointer' : 'grab';
      }
    }
  };

  const onPointerLeave = () => {
    if (hoveredZone !== null) {
      hoveredZone = null;
      if (controls.enabled) canvas.style.cursor = 'grab';
    }
  };

  const onPointerDown = (ev: PointerEvent) => {
    pointerDownX = ev.clientX;
    pointerDownY = ev.clientY;
    if (controls.enabled) canvas.style.cursor = 'grabbing';
  };

  const onPointerUp = (ev: PointerEvent) => {
    const dist = Math.hypot(ev.clientX - pointerDownX, ev.clientY - pointerDownY);
    if (controls.enabled) {
      canvas.style.cursor = hoveredZone ? 'pointer' : 'grab';
    }
    if (dist < 6) {
      const hitZone = pickZone(ev);
      if (hitZone) {
        focusZone(hitZone === selectedZone ? null : hitZone);
      }
    }
  };

  const onControlStart = () => {
    camLerpActive = false;
    callbacks.onUserInteract();
  };

  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  controls.addEventListener('start', onControlStart);

  const resizeObserver = new ResizeObserver(() => {
    if (disposed) return;
    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);
    camera.fov = computeAdaptiveFov(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  });
  resizeObserver.observe(container);

  // Load segmented + Meshopt-compressed GLB
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  loader.load(
    MODEL_URL,
    (gltf) => {
      if (disposed) return;
      const root = gltf.scene;
      vehicleRoot.add(root);

      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.z, 0.01);
      const targetLen = 5.18;
      const normScale = targetLen / maxDim;
      root.scale.setScalar(normScale);
      root.updateMatrixWorld(true);

      const normBox = new THREE.Box3().setFromObject(root);
      const normCenter = normBox.getCenter(new THREE.Vector3());
      root.position.set(-normCenter.x, -normBox.min.y, -normCenter.z);
      root.updateMatrixWorld(true);

      const specByMeshName = new Map<string, DiagnosticZoneSpec>();
      for (const s of DIAGNOSTIC_ZONES) {
        for (const mn of s.meshNames) {
          specByMeshName.set(mn, s);
        }
      }

      // Build shared automotive clearcoat physical material with selective matte-rubber / glossy-paint roughnessMap!
      let selectiveRoughTex: THREE.CanvasTexture | null = null;
      const upgradedMats = new Map<THREE.Material, THREE.Material>();
      const upgradeCarMaterial = (m: THREE.Material): THREE.Material => {
        if (upgradedMats.has(m)) return upgradedMats.get(m)!;
        if (m instanceof THREE.MeshStandardMaterial) {
          if (m.name.includes('LED_DRL')) {
            const drl = new THREE.MeshBasicMaterial({
              color: '#dceeff',
              transparent: true,
              opacity: 0.88,
              fog: false,
            });
            upgradedMats.set(m, drl);
            return drl;
          }
          if (m.name === 'Material_0') {
            if (!selectiveRoughTex) {
              selectiveRoughTex = buildSelectiveRoughnessMap(m.map);
            }
            const phys = new THREE.MeshPhysicalMaterial({
              map: m.map,
              roughnessMap: selectiveRoughTex,
              color: new THREE.Color('#c4ccd6'),
              metalness: 0.42,
              roughness: 0.92,
              clearcoat: 0.58,
              clearcoatRoughness: 0.14,
              clearcoatRoughnessMap: selectiveRoughTex,
              envMapIntensity: 1.42,
            });
            upgradedMats.set(m, phys);
            return phys;
          }
          m.envMapIntensity = 1.25;
        }
        upgradedMats.set(m, m);
        return m;
      };

      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const isDrl = obj.name.includes('Lights_DRL') || obj.parent?.name.includes('Lights_DRL');
        obj.castShadow = !isSoftwareGl && !isDrl;
        obj.receiveShadow = !isSoftwareGl && !isDrl;

        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map(upgradeCarMaterial);
        } else if (obj.material) {
          obj.material = upgradeCarMaterial(obj.material);
        }

        // Attach subtle volumetric headlight bloom flares onto Lights_DRL_Front
        if (isDrl) {
          const drlBox = new THREE.Box3().setFromObject(obj);
          for (const sideSign of [-1, 1]) {
            const flare = new THREE.Sprite(
              new THREE.SpriteMaterial({
                map: glowTex,
                color: '#dff0ff',
                transparent: true,
                opacity: 0.55,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
              })
            );
            flare.position.set(
              sideSign * (drlBox.max.x * 0.86),
              (drlBox.min.y + drlBox.max.y) * 0.52,
              drlBox.max.z + 0.04
            );
            flare.scale.set(0.55, 0.36, 1);
            vehicleRoot.add(flare);
          }
          return;
        }

        let matchedSpec = specByMeshName.get(obj.name);
        if (!matchedSpec && obj.parent) {
          matchedSpec = specByMeshName.get(obj.parent.name);
        }

        if (matchedSpec) {
          obj.userData.zoneId = matchedSpec.id;
          raycastTargets.push(obj);

          obj.geometry.computeBoundingBox();
          const gBox = obj.geometry.boundingBox ?? new THREE.Box3();

          const laserMat = new THREE.ShaderMaterial({
            vertexShader: LASER_VERT,
            fragmentShader: LASER_FRAG,
            uniforms: {
              uColor: { value: new THREE.Color(matchedSpec.colorHex) },
              uHotCore: { value: new THREE.Color(matchedSpec.hotCoreHex) },
              uIntensity: { value: 0.0 },
              uTime: { value: 0.0 },
              uBboxMin: { value: gBox.min.clone() },
              uBboxMax: { value: gBox.max.clone() },
            },
            transparent: true,
            depthWrite: false,
            blending: THREE.NormalBlending,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          });
          const laserMesh = new THREE.Mesh(obj.geometry, laserMat);
          laserMesh.renderOrder = 4;
          laserMesh.scale.setScalar(1.0025);
          obj.add(laserMesh);

          const wireMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(matchedSpec.colorHex),
            wireframe: true,
            transparent: true,
            opacity: 0.34,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          });
          wireMat.visible = false;
          const wireMesh = new THREE.Mesh(obj.geometry, wireMat);
          wireMesh.renderOrder = 5;
          wireMesh.scale.setScalar(1.004);
          obj.add(wireMesh);

          const wBox = new THREE.Box3().setFromObject(obj);
          const worldCenter = wBox.getCenter(new THREE.Vector3());
          const sideSign =
            obj.name.includes('_LH_') || obj.parent?.name.includes('_LH_')
              ? 1
              : obj.name.includes('_RH_') || obj.parent?.name.includes('_RH_')
                ? -1
                : 0;

          if (matchedSpec.id === 'bumper') {
            worldCenter.z += 0.14;
            worldCenter.x += 0.34; // Bias anchor slightly toward camera-facing corner
          } else if (matchedSpec.id === 'guard') {
            worldCenter.x += sideSign * 0.14;
            worldCenter.y += 0.05;
          } else if (matchedSpec.id === 'door') {
            worldCenter.x += sideSign * 0.14;
            worldCenter.y += 0.04;
          } else if (matchedSpec.id === 'adas') {
            worldCenter.z += 0.12;
          } else if (matchedSpec.id === 'rail') {
            worldCenter.x += sideSign * 0.12;
          }

          const anchorLocal = obj.worldToLocal(worldCenter.clone());
          zones.get(matchedSpec.id)!.entries.push({
            mesh: obj,
            laserMat,
            wireMat,
            anchorLocal,
            sideSign,
          });
        } else if (
          obj.name.startsWith('Chassis_MainBody') ||
          obj.parent?.name.startsWith('Chassis_MainBody')
        ) {
          const xrayMat = new THREE.MeshPhysicalMaterial({
            color: new THREE.Color('#0c2236'),
            roughness: 0.25,
            metalness: 0.65,
            transparent: true,
            opacity: 0.22,
            depthWrite: false,
          });
          const xrayWire = new THREE.Mesh(
            obj.geometry,
            new THREE.MeshBasicMaterial({
              color: new THREE.Color('#38BDF8'),
              wireframe: true,
              transparent: true,
              opacity: 0.12,
              depthWrite: false,
            })
          );
          xrayWire.visible = false;
          obj.add(xrayWire);
          mainBodyMeshes.push({ mesh: obj, origMat: obj.material, xrayMat, xrayWire });
        }
      });

      tourLastSwitchMs = performance.now();
      renderer.render(scene, camera);
      callbacks.onReady();
    },
    undefined,
    (err) => {
      if (disposed) return;
      callbacks.onError(err);
    }
  );

  const tmpWorld = new THREE.Vector3();
  const tmpProj = new THREE.Vector3();

  function pickCameraFacingEntry(z: ZoneRuntime): MeshEntry | null {
    if (z.entries.length === 0) return null;
    if (z.entries.length === 1) return z.entries[0];
    const camSign = resolveCameraSideSign();
    return z.entries.find((e) => e.sideSign === camSign) ?? z.entries[0];
  }

  function projectActiveAnchor(activeId: DiagnosticZoneId | null) {
    if (!activeId) {
      callbacks.onAnchorProjected(null, null);
      return;
    }
    const z = zones.get(activeId);
    const entry = z ? pickCameraFacingEntry(z) : null;
    if (!entry) {
      callbacks.onAnchorProjected(activeId, null);
      return;
    }

    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    tmpWorld.copy(entry.anchorLocal);
    entry.mesh.localToWorld(tmpWorld);
    if (activeId === 'bumper') {
      // Nudge bumper anchor toward whichever front corner faces the viewer
      tmpWorld.x = Math.abs(tmpWorld.x) * resolveCameraSideSign();
    }
    tmpProj.copy(tmpWorld).project(camera);

    const visible =
      tmpProj.z > -1 &&
      tmpProj.z < 1 &&
      tmpProj.x >= -1.02 &&
      tmpProj.x <= 1.02 &&
      tmpProj.y >= -1.02 &&
      tmpProj.y <= 1.02;

    callbacks.onAnchorProjected(activeId, {
      x: (tmpProj.x * 0.5 + 0.5) * w,
      y: (-tmpProj.y * 0.5 + 0.5) * h,
      visible,
    });
  }

  function tick(nowMs: number) {
    if (disposed || paused) return;
    rafId = requestAnimationFrame(tick);

    const timeSec = nowMs * 0.001;

    if (camLerpActive) {
      const alpha = isSoftwareGl ? 1 : 0.08;
      camera.position.lerp(desiredCamPos, alpha);
      controls.target.lerp(desiredTarget, alpha);
      if (
        camera.position.distanceTo(desiredCamPos) < 0.015 &&
        controls.target.distanceTo(desiredTarget) < 0.015
      ) {
        camLerpActive = false;
      }
    }
    controls.update();

    // Determine active single diagnostic zone: Selected > Hovered > Automatic Idle Showcase Tour
    let activeZone: DiagnosticZoneId | null = null;
    let source: 'auto' | 'hover' | 'select' = 'auto';

    if (selectedZone !== null) {
      activeZone = selectedZone;
      source = 'select';
    } else if (externalHoverZone !== null || hoveredZone !== null) {
      activeZone = externalHoverZone ?? hoveredZone;
      source = 'hover';
      tourLastSwitchMs = nowMs;
    } else if (!prefersReducedMotion) {
      const currentSlot = TOUR_SEQUENCE[tourIndex] ?? null;
      const holdMs = currentSlot === null ? 1500 : 2600;
      if (nowMs - tourLastSwitchMs >= holdMs) {
        tourIndex = (tourIndex + 1) % TOUR_SEQUENCE.length;
        tourLastSwitchMs = nowMs;
      }
      activeZone = TOUR_SEQUENCE[tourIndex] ?? null;
      source = 'auto';
    } else {
      activeZone = 'guard';
      source = 'auto';
    }

    if (activeZone !== lastReportedZone || source !== lastReportedSource) {
      lastReportedZone = activeZone;
      lastReportedSource = source;
      callbacks.onActiveZoneChange(activeZone, source);
    }

    const camSign = resolveCameraSideSign();

    // Update fiery Need-for-Speed laser topographic shader (ONLY active camera-facing panel glows!)
    for (const z of zones.values()) {
      const isZoneActive = activeZone === z.spec.id;
      const target = isZoneActive ? 1.0 : xrayMode ? 0.32 : 0.0;
      const lerpRate = isSoftwareGl ? 0.85 : target === 0 ? 0.28 : 0.18;
      z.intensity = THREE.MathUtils.lerp(z.intensity, target, lerpRate);
      if (z.intensity < 0.01 && target === 0) z.intensity = 0;

      for (const e of z.entries) {
        const sideMatch = e.sideSign === 0 || e.sideSign === camSign || xrayMode;
        const entryIntensity = sideMatch ? z.intensity : 0.0;
        e.laserMat.uniforms.uIntensity.value = entryIntensity;
        e.laserMat.uniforms.uTime.value = timeSec;
      }
    }

    renderer.render(scene, camera);
    projectActiveAnchor(activeZone);
  }

  rafId = requestAnimationFrame(tick);

  return {
    focusZone,
    setExternalHover,
    triggerTour,
    setXrayMode,
    setAutoRotate,
    setInteractive,
    resetCamera,
    pause() {
      if (paused) return;
      paused = true;
      cancelAnimationFrame(rafId);
    },
    resume() {
      if (!paused || disposed) return;
      paused = false;
      rafId = requestAnimationFrame(tick);
    },
    dispose() {
      disposed = true;
      paused = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      controls.removeEventListener('start', onControlStart);
      controls.dispose();

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) m.dispose();
        }
      });
      wallTex.dispose();
      wetFloorTex.dispose();
      podiumTopTex.dispose();
      podiumDecalTex.dispose();
      contactShadowTex.dispose();
      glowTex.dispose();
      envRT.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
