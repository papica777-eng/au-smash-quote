/**
 * AQ-88 Need for Speed Underground Concrete Garage & 100%-Interactive Surface-Conformant Laser Engine
 *
 * Features:
 *  - 100% Zero-Dead-Zone Vehicle Raycasting across 11 automotive zones (every exterior polygon + 4 CAD wheels!)
 *  - Exact sub-mesh hover highlighting (never flips sides or misses hood, headlamps, rear doors, cabin, tub, or wheels)
 *  - Hardware MSAA + Selective HDR UnrealBloomPass + Wet Concrete Floor Planar Reflector on real GPUs
 *  - Physical 36cm AQ-88 cylindrical concrete turntable drum + 4 glowing overhead linear LED ceiling tubes
 *  - Selective matte-rubber / glossy-clearcoat PBR roughnessMap + 3D CAD 6-twin-spoke alloy rims & amber brake calipers
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

export type DiagnosticZoneId =
  | 'bumper'
  | 'guard'
  | 'adas'
  | 'headlamp'
  | 'bonnet'
  | 'door'
  | 'reardoor'
  | 'rail'
  | 'tub'
  | 'cabin'
  | 'wheel';

export interface DiagnosticZoneSpec {
  id: DiagnosticZoneId;
  meshNames: readonly string[];
  title: string;
  metaLine: string;
  warnLine: string;
  colorHex: string;
  hotCoreHex: string;
  inspectPos: [number, number, number];
  inspectTarget: [number, number, number];
}

export const DIAGNOSTIC_ZONES: readonly DiagnosticZoneSpec[] = [
  {
    id: 'bumper',
    meshNames: ['Panel_FrontBumper', 'Plate_Front_AQ88'],
    title: 'FR-BUMPER • MPN EB3B-17757 • 86% REPLACE',
    metaLine: 'OEM A$2,850 → NSW WRECKER A$1,420',
    warnLine: 'SAVED A$1,430 • CAPRICORN VERIFIED',
    colorHex: '#FF4422',
    hotCoreHex: '#FFB088',
    inspectPos: [3.25, 0.92, 4.15],
    inspectTarget: [0.0, 0.56, 2.05],
  },
  {
    id: 'guard',
    meshNames: ['Panel_LH_FrontGuard', 'Panel_RH_FrontGuard'],
    title: 'R/H FRONT GUARD • 54% REPAIR',
    metaLine: 'NTAR 3.8H • VIC SALVAGE A$680',
    warnLine: 'ADAS RADAR CHECK REQUIRED',
    colorHex: '#FF8A00',
    hotCoreHex: '#FFE099',
    inspectPos: [4.25, 1.08, 2.75],
    inspectTarget: [0.45, 0.88, 1.42],
  },
  {
    id: 'adas',
    meshNames: ['Sensor_ADAS_Grille', 'Grille_CAD_Bars', 'Badge_Stealth_AQ'],
    title: 'ADAS RADAR BRACKET • CALIBRATION',
    metaLine: 'EX CHINA BACKORDER → LOCAL VIC A$580',
    warnLine: '45-DAY HIRE DEMURRAGE AVOIDED',
    colorHex: '#F59E0B',
    hotCoreHex: '#FEF08A',
    inspectPos: [1.85, 1.12, 4.35],
    inspectTarget: [0.0, 0.94, 2.25],
  },
  {
    id: 'headlamp',
    meshNames: ['Panel_LH_Headlamp', 'Panel_RH_Headlamp', 'Lights_DRL_Front'],
    title: 'BI-LED HEADLAMP ASSY • OPTICS CHECK',
    metaLine: 'OEM A$1,690 → AU RECYCLED A$790',
    warnLine: 'LUG & BEAM AIM CHECK • SAVED A$900',
    colorHex: '#F59E0B',
    hotCoreHex: '#FEF08A',
    inspectPos: [3.15, 1.12, 3.95],
    inspectTarget: [0.48, 0.96, 2.18],
  },
  {
    id: 'bonnet',
    meshNames: ['Panel_Bonnet'],
    title: 'CLAMSHELL BONNET • GAP & HINGE CHECK',
    metaLine: 'NTAR 1.8H ALIGNMENT & FEATHER BLEND',
    warnLine: '0.0 MM LATCH DEVIATION • PASS',
    colorHex: '#F59E0B',
    hotCoreHex: '#FDE68A',
    inspectPos: [3.65, 1.52, 3.85],
    inspectTarget: [0.0, 1.08, 1.65],
  },
  {
    id: 'door',
    meshNames: ['Panel_LH_FrontDoor', 'Panel_RH_FrontDoor'],
    title: 'FRONT CAB DOOR • 32% COLOUR BLEND',
    metaLine: 'NTAR 2.6H • 2K CLEARCOAT BLEND A$410',
    warnLine: 'ADJACENT METALLIC MATCH VERIFIED',
    colorHex: '#F59E0B',
    hotCoreHex: '#FDE68A',
    inspectPos: [4.65, 1.10, 0.95],
    inspectTarget: [0.45, 0.88, 0.35],
  },
  {
    id: 'reardoor',
    meshNames: ['Panel_LH_RearDoor', 'Panel_RH_RearDoor'],
    title: 'REAR DUAL-CAB DOOR • LASER STRAIGHT',
    metaLine: '0.0 MM SEAL & HINGE TOLERANCE',
    warnLine: 'NO PANEL LABOUR REQUIRED • PASS',
    colorHex: '#10B981',
    hotCoreHex: '#A7F3D0',
    inspectPos: [4.75, 1.12, -0.35],
    inspectTarget: [0.45, 0.88, -0.42],
  },
  {
    id: 'rail',
    meshNames: ['Chassis_Sill_LH', 'Chassis_Sill_RH'],
    title: 'CHASSIS SILL & WOVR • 0.0% DEV',
    metaLine: '31.4% PAV RATIO • IAG 65% PASS',
    warnLine: 'BELOW STATUTORY WRITE-OFF THRESHOLD',
    colorHex: '#10B981',
    hotCoreHex: '#A7F3D0',
    inspectPos: [4.65, 0.84, 0.55],
    inspectTarget: [0.52, 0.44, -0.05],
  },
  {
    id: 'tub',
    meshNames: ['Panel_RearTub', 'Plate_Rear_AQ88', 'Lights_Tail_Rear'],
    title: 'REAR UTE TUB & TAILGATE • INTACT',
    metaLine: 'REAR QUARTER & TOWBAR ALIGNED',
    warnLine: 'PRE-EXISTING WEAR EXCLUDED • PASS',
    colorHex: '#10B981',
    hotCoreHex: '#A7F3D0',
    inspectPos: [4.95, 1.18, -3.15],
    inspectTarget: [0.0, 0.86, -1.75],
  },
  {
    id: 'cabin',
    meshNames: ['Panel_RoofCabin'],
    title: 'CABIN PILLARS & WINDSCREEN ADAS',
    metaLine: 'FORWARD CAMERA MOUNT & A-PILLAR',
    warnLine: 'CABIN STRUCTURAL CELL • PASS',
    colorHex: '#38BDF8',
    hotCoreHex: '#BAE6FD',
    inspectPos: [4.55, 1.62, 2.25],
    inspectTarget: [0.0, 1.32, 0.25],
  },
  {
    id: 'wheel',
    meshNames: ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR', 'Chassis_WheelLiners'],
    title: '18" ALLOY & SUSPENSION • ALIGN SCAN',
    metaLine: '4-WHEEL CAMBER & STEERING RACK CHECK',
    warnLine: '0.0° THRUST DEVIATION • PASS',
    colorHex: '#38BDF8',
    hotCoreHex: '#BAE6FD',
    inspectPos: [3.95, 0.78, 2.45],
    inspectTarget: [0.65, 0.44, 1.55],
  },
] as const;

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
  setSurfaceMeshMode: (enabled: boolean) => void;
  setAutoRotate: (enabled: boolean) => void;
  setInteractive: (enabled: boolean) => void;
  resetCamera: () => void;
  pause: () => void;
  resume: () => void;
  dispose: () => void;
}

const DEFAULT_CAMERA_POS = new THREE.Vector3(5.65, 1.18, 5.25);
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(-0.06, 0.76, -0.08);
const PLINTH_HEIGHT = 0.36;
const PLINTH_RADIUS = 3.32;
const MODEL_URL = '/models/aq88_ute_rhd_pbr.glb';

const TOUR_SEQUENCE: ReadonlyArray<DiagnosticZoneId | null> = [
  'guard',
  'bumper',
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
    return 1.0 - smoothstep(widthPx * 0.5, widthPx * 0.5 + 1.15, d);
  }

  void main() {
    if (uIntensity < 0.008) discard;

    vec3 n = normalize(vNormalW);
    vec3 v = normalize(vViewPos);
    float ndotv = abs(dot(n, v));
    float fresnel = pow(1.0 - ndotv, 2.1);

    // Dense curved topographic contour lines hugging panel curvature
    float gx = crispGrid(vWorldPos.x, 28.0, 0.85);
    float gy = crispGrid(vWorldPos.y - uTime * 0.02, 28.0, 0.85);
    float gz = crispGrid(vWorldPos.z, 28.0, 0.85);
    vec3 w = pow(abs(n), vec3(3.0));
    w /= max(w.x + w.y + w.z, 0.0001);
    float fineMesh = w.x * max(gy, gz) + w.y * max(gx, gz) + w.z * max(gx, gy);

    // Major CAD contour ribs
    float mx = crispGrid(vWorldPos.x, 8.5, 1.15);
    float my = crispGrid(vWorldPos.y, 8.5, 1.15);
    float mz = crispGrid(vWorldPos.z, 8.5, 1.15);
    float majorMesh = w.x * max(my, mz) + w.y * max(mx, mz) + w.z * max(mx, my);

    // Soft feathered boundary glow so polygon borders blend smoothly into glossy paint
    vec3 span = max(uBboxMax - uBboxMin, vec3(0.06));
    vec3 normBox = clamp((vLocalPos - uBboxMin) / span, 0.0, 1.0);
    vec3 edgeDist = min(normBox, 1.0 - normBox) * span;
    float minEdge = min(min(edgeDist.x, edgeDist.y), edgeDist.z);
    float edgeFeather = smoothstep(0.0, 0.022, minEdge);
    float seamGlow = exp(-minEdge * 22.0) * 0.62;

    // Travelling laser scan wave
    float wave = 0.78 + 0.22 * sin(vWorldPos.z * 5.2 + vWorldPos.y * 3.0 - uTime * 4.4);

    float meshVal = clamp(fineMesh * 0.46 + majorMesh * 0.58, 0.0, 1.0) * (0.45 + 0.55 * edgeFeather);
    float rimEnergy = clamp(fresnel * 0.72 + seamGlow, 0.0, 1.0);

    float alpha = clamp((meshVal * 0.56 + rimEnergy * 0.62 + 0.05) * uIntensity * wave, 0.0, 0.88);
    // Slight >1.0 HDR boost on major contour crests triggers subtle UnrealBloomPass glow on real GPUs
    vec3 col = mix(uColor, uHotCore, clamp(majorMesh * 0.42 + fresnel * 0.32, 0.0, 0.85)) * (1.08 + majorMesh * 0.28);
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

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, '#10141b');
  bg.addColorStop(0.24, '#242a35');
  bg.addColorStop(0.76, '#1c212a');
  bg.addColorStop(1.0, '#0c0f14');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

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

  const bg = ctx.createRadialGradient(cx, cy, 30, cx, cy, size * 0.5);
  bg.addColorStop(0.0, '#1c212a');
  bg.addColorStop(0.62, '#14181f');
  bg.addColorStop(0.92, '#0e1117');
  bg.addColorStop(1.0, '#090c10');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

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

function createTurntablePlaqueTexture(label: string, isHeroBrand: boolean): THREE.CanvasTexture {
  const w = 768;
  const h = 136;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(10, 14, 21, 0.94)';
  ctx.strokeStyle = isHeroBrand ? 'rgba(245, 158, 11, 0.78)' : 'rgba(226, 232, 240, 0.28)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(16, 14, 736, 108, 20);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isHeroBrand ? '#F59E0B' : '#10B981';
  ctx.beginPath();
  ctx.arc(58, 68, 8, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (isHeroBrand) {
    ctx.font = '800 45px "Inter", system-ui, sans-serif';
    ctx.fillStyle = '#FFFFFF';
  } else {
    ctx.font = '700 44px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = '#F8FAFC';
  }
  ctx.fillText(label, 404, 70);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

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
    const t = Math.max(0, Math.min(1, (lum - 0.16) / 0.12));
    const roughByte = Math.round(218 * (1 - t) + 58 * t);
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

  const tubeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.9, 3.1, 3.35),
    side: THREE.DoubleSide,
  });
  for (const [lx, ly, lz, w, d] of [
    [-2.1, 4.2, 1.5, 0.34, 3.8],
    [2.1, 4.2, 1.5, 0.34, 3.8],
    [-2.1, 4.2, -1.9, 0.34, 3.8],
    [2.1, 4.2, -1.9, 0.34, 3.8],
    [0.0, 3.2, 5.6, 5.4, 0.28],
  ]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, d), tubeMat);
    strip.position.set(lx, ly, lz);
    strip.rotation.x = Math.PI / 2;
    envScene.add(strip);
  }

  const sideCardMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.95, 1.05, 1.2),
    side: THREE.DoubleSide,
  });
  for (const sx of [-6.4, 6.4]) {
    const card = new THREE.Mesh(new THREE.PlaneGeometry(9.0, 1.6), sideCardMat);
    card.position.set(sx, 1.35, 0);
    card.lookAt(0, 0.9, 0);
    envScene.add(card);
  }

  return envScene;
}

interface MeshEntry {
  mesh: THREE.Mesh;
  zoneId: DiagnosticZoneId;
  isAccessoryProp: boolean;
  laserMat: THREE.ShaderMaterial | null;
  wireMat: THREE.MeshBasicMaterial | null;
  anchorLocal: THREE.Vector3;
  sideSign: number;
  intensity: number;
}

interface ZoneRuntime {
  spec: DiagnosticZoneSpec;
  entries: MeshEntry[];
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

  const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x07090d, 1);

  const canvas = renderer.domElement;
  canvas.className = 'aq88-webgl-canvas';
  canvas.setAttribute(
    'aria-label',
    'Interactive 3D AQ-88 collision showroom — hover any vehicle panel or wheel to inspect'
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
  scene.fog = new THREE.FogExp2('#07090d', 0.021);

  const camera = new THREE.PerspectiveCamera(
    computeAdaptiveFov(initialW, initialH),
    initialW / initialH,
    0.1,
    55
  );
  camera.position.copy(DEFAULT_CAMERA_POS);

  // Selective HDR UnrealBloomPass Post-Processing on Hardware GPUs
  let composer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  if (!isSoftwareGl) {
    const rt = new THREE.WebGLRenderTarget(initialW * dpr, initialH * dpr, {
      type: THREE.HalfFloatType,
      samples: isMobile ? 2 : 4,
    });
    composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(dpr);
    composer.setSize(initialW, initialH);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(initialW, initialH),
      0.34, // strength — crisp optical halo on HDR LEDs & laser contours without blurring car
      0.36, // radius
      0.88  // high threshold so only >0.88 HDR light tubes, DRLs & laser crests bloom
    );
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }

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

  // ── 3D UNDERGROUND CONCRETE GARAGE ARCHITECTURE ──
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

  const brace = new THREE.Mesh(new THREE.BoxGeometry(0.14, 6.2, 0.14), beamMat);
  brace.position.set(-7.6, 1.6, 2.2);
  brace.rotation.x = 0.55;
  brace.rotation.z = -0.25;
  garageGroup.add(brace);

  // 4 Overhead Glowing HDR Emissive Linear LED Tube Fixtures
  const glowTex = createSoftGlowTexture();
  const fixtureHousingMat = new THREE.MeshStandardMaterial({
    color: '#0e1218',
    roughness: 0.5,
    metalness: 0.6,
  });
  const ledTubeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.65, 1.75, 1.92),
    fog: false,
  });
  const haloMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    transparent: true,
    opacity: isSoftwareGl ? 0.38 : 0.22,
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

  // Real-time Wet Garage Floor Planar Reflector on Hardware GPUs + Mottled Wet Concrete Overlay
  let floorReflector: Reflector | null = null;
  if (!isSoftwareGl && !isMobile) {
    floorReflector = new Reflector(new THREE.CircleGeometry(12.0, 48), {
      clipBias: 0.003,
      textureWidth: Math.round(initialW * 0.5),
      textureHeight: Math.round(initialH * 0.5),
      color: 0x1e2530,
    });
    floorReflector.rotation.x = -Math.PI / 2;
    floorReflector.position.y = -PLINTH_HEIGHT - 0.003;
    garageGroup.add(floorReflector);
  }

  const wetFloorTex = createWetFloorTexture();
  const wetFloorMat = new THREE.MeshStandardMaterial({
    map: wetFloorTex,
    roughness: 0.34,
    metalness: 0.24,
    transparent: Boolean(floorReflector),
    opacity: floorReflector ? 0.82 : 1.0,
  });
  const garageFloor = new THREE.Mesh(new THREE.CircleGeometry(12.2, 64), wetFloorMat);
  garageFloor.rotation.x = -Math.PI / 2;
  garageFloor.position.y = -PLINTH_HEIGHT;
  garageFloor.receiveShadow = !isSoftwareGl;
  garageGroup.add(garageFloor);

  // ── LIGHTING RIG ──
  const hemi = new THREE.HemisphereLight('#c8d7ea', '#07090d', 0.62);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight('#f4f8ff', 1.92);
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

  const backRimLight = new THREE.DirectionalLight('#dbeafe', 1.24);
  backRimLight.position.set(-5.4, 3.6, -4.4);
  scene.add(backRimLight);

  const sideFillLight = new THREE.DirectionalLight('#a8b8cc', 0.72);
  sideFillLight.position.set(5.2, 1.4, 2.2);
  scene.add(sideFillLight);

  if (!isSoftwareGl) {
    RectAreaLightUniformsLib.init();
    const softbox = new THREE.RectAreaLight('#eef5ff', 2.35, 5.4, 1.5);
    softbox.position.set(0.4, 3.85, 0.3);
    softbox.lookAt(0, 0.8, 0);
    scene.add(softbox);
  }

  // ── PHYSICAL 36cm AQ-88 CONCRETE TURNTABLE DRUM ──
  const turntableGroup = new THREE.Group();
  scene.add(turntableGroup);

  const podiumTopTex = createTurntableTopTexture();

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

  const TURNTABLE_PLAQUES = [
    { label: 'AQ-88 · AU BENCHMARK', hero: true },
    { label: 'Capricorn PDF', hero: false },
    { label: 'Xero AU', hero: false },
    { label: 'MYOB AU', hero: false },
    { label: 'iBodyshop', hero: false },
    { label: 'EstImage', hero: false },
    { label: 'AudaNet', hero: false },
    { label: 'MTAA MVIRI Code', hero: false },
  ] as const;

  const plaqueTextures: THREE.CanvasTexture[] = [];
  const thetaLen = 0.56;
  const stepAngle = (Math.PI * 2) / TURNTABLE_PLAQUES.length;
  for (let i = 0; i < TURNTABLE_PLAQUES.length; i++) {
    const item = TURNTABLE_PLAQUES[i];
    const pTex = createTurntablePlaqueTexture(item.label, item.hero);
    plaqueTextures.push(pTex);
    const pMat = new THREE.MeshBasicMaterial({
      map: pTex,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    const thetaStart = 0.06 + i * stepAngle;
    const plaqueMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(
        PLINTH_RADIUS + 0.018,
        PLINTH_RADIUS + 0.038,
        PLINTH_HEIGHT * 0.78,
        28,
        1,
        true,
        thetaStart,
        thetaLen
      ),
      pMat
    );
    plaqueMesh.position.y = -PLINTH_HEIGHT * 0.5;
    turntableGroup.add(plaqueMesh);
  }

  const drumRim = new THREE.Mesh(
    new THREE.TorusGeometry(PLINTH_RADIUS - 0.01, 0.012, 12, 96),
    new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.35, metalness: 0.72 })
  );
  drumRim.rotation.x = Math.PI / 2;
  drumRim.position.y = -0.004;
  turntableGroup.add(drumRim);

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
  controls.autoRotate = !prefersReducedMotion;
  controls.autoRotateSpeed = 0.95;
  controls.update();

  // State
  let disposed = false;
  let paused = false;
  let rafId = 0;
  let surfaceMeshMode = false;
  let autoSpinEnabled = !prefersReducedMotion;
  let hoveredEntry: MeshEntry | null = null;
  let externalHoverZone: DiagnosticZoneId | null = null;
  let selectedZone: DiagnosticZoneId | null = null;
  let selectedEntry: MeshEntry | null = null;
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
    zones.set(spec.id, { spec, entries: [] });
  }
  const entryByMesh = new Map<THREE.Object3D, MeshEntry>();
  const allEntries: MeshEntry[] = [];
  const raycastTargets: THREE.Mesh[] = [];

  function resolveCameraSideSign(): number {
    return camera.position.x >= 0 ? 1 : -1;
  }

  function pickZoneEntryForCamera(zoneId: DiagnosticZoneId): MeshEntry | null {
    const z = zones.get(zoneId);
    if (!z || z.entries.length === 0) return null;
    const primary = z.entries.filter((e) => !e.isAccessoryProp);
    const pool = primary.length ? primary : z.entries;
    if (pool.length === 1) return pool[0];
    const camSign = resolveCameraSideSign();
    return pool.find((e) => e.sideSign === camSign) ?? pool[0];
  }

  function focusZone(zoneId: DiagnosticZoneId | null, specificEntry?: MeshEntry | null) {
    selectedZone = zoneId;
    selectedEntry = specificEntry ?? (zoneId ? pickZoneEntryForCamera(zoneId) : null);
    if (zoneId === null) {
      resetCamera();
      return;
    }
    const spec = DIAGNOSTIC_ZONES.find((z) => z.id === zoneId);
    if (!spec) return;
    controls.autoRotate = false;
    const sign =
      selectedEntry && selectedEntry.sideSign !== 0
        ? selectedEntry.sideSign
        : resolveCameraSideSign();
    desiredCamPos.set(spec.inspectPos[0] * sign, spec.inspectPos[1], spec.inspectPos[2]);
    desiredTarget.set(spec.inspectTarget[0] * sign, spec.inspectTarget[1], spec.inspectTarget[2]);
    camLerpActive = true;
  }

  function resetCamera() {
    selectedZone = null;
    selectedEntry = null;
    desiredCamPos.copy(DEFAULT_CAMERA_POS);
    desiredTarget.copy(DEFAULT_CAMERA_TARGET);
    camLerpActive = true;
    controls.autoRotate = autoSpinEnabled && !prefersReducedMotion;
  }

  function triggerTour() {
    selectedZone = null;
    selectedEntry = null;
    hoveredEntry = null;
    externalHoverZone = null;
    tourIndex = 0;
    tourLastSwitchMs = performance.now();
    resetCamera();
  }

  function setExternalHover(zoneId: DiagnosticZoneId | null) {
    externalHoverZone = zoneId;
  }

  function setSurfaceMeshMode(enabled: boolean) {
    surfaceMeshMode = enabled;
    for (const e of allEntries) {
      if (e.wireMat) {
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
    canvas.style.cursor = enabled ? (hoveredEntry ? 'pointer' : 'grab') : 'default';
  }

  // 100% Zero-Dead-Zone Raycasting
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let pointerDownX = 0;
  let pointerDownY = 0;

  function updatePointerNdc(ev: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function pickEntry(ev: PointerEvent): MeshEntry | null {
    if (raycastTargets.length === 0) return null;
    updatePointerNdc(ev);
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(raycastTargets, false);
    if (!hits.length) return null;
    const hitObj = hits[0].object;
    const hitEntry = entryByMesh.get(hitObj) ?? null;
    if (!hitEntry) return null;
    // If cursor hits a small prop (e.g. license plate, DRL tube, grille bar, inner wheel liner), promote cleanly to its main panel entry
    if (hitEntry.isAccessoryProp) {
      const z = zones.get(hitEntry.zoneId);
      if (z) {
        const mainMatch =
          z.entries.find((e) => !e.isAccessoryProp && e.sideSign === hitEntry.sideSign) ??
          z.entries.find((e) => !e.isAccessoryProp);
        if (mainMatch) return mainMatch;
      }
    }
    return hitEntry;
  }

  const onPointerMove = (ev: PointerEvent) => {
    const next = pickEntry(ev);
    if (next !== hoveredEntry) {
      hoveredEntry = next;
      if (controls.enabled) {
        canvas.style.cursor = next ? 'pointer' : 'grab';
      }
    }
  };

  const onPointerLeave = () => {
    if (hoveredEntry !== null) {
      hoveredEntry = null;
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
      canvas.style.cursor = hoveredEntry ? 'pointer' : 'grab';
    }
    if (dist < 6) {
      const hit = pickEntry(ev);
      if (hit) {
        const isSame = selectedZone === hit.zoneId && selectedEntry === hit;
        focusZone(isSame ? null : hit.zoneId, isSame ? null : hit);
      }
    }
  };

  const onControlStart = () => {
    camLerpActive = false;
    autoSpinEnabled = false;
    controls.autoRotate = false;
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
    if (composer && bloomPass) {
      composer.setSize(w, h);
      bloomPass.setSize(w, h);
    }
  });
  resizeObserver.observe(container);

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  const ACCESSORY_NAMES = new Set([
    'Plate_Front_AQ88',
    'Plate_Rear_AQ88',
    'Badge_Stealth_AQ',
    'Grille_CAD_Bars',
    'Lights_DRL_Front',
    'Lights_Tail_Rear',
    'Chassis_WheelLiners',
  ]);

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

      let selectiveRoughTex: THREE.CanvasTexture | null = null;
      const upgradedMats = new Map<THREE.Material, THREE.Material>();
      const upgradeCarMaterial = (m: THREE.Material): THREE.Material => {
        if (upgradedMats.has(m)) return upgradedMats.get(m)!;
        if (m instanceof THREE.MeshStandardMaterial) {
          if (m.name.includes('LED_DRL')) {
            const drl = new THREE.MeshBasicMaterial({
              color: new THREE.Color(1.65, 1.82, 2.05),
              fog: false,
            });
            upgradedMats.set(m, drl);
            return drl;
          }
          if (m.name.includes('LED_Taillight')) {
            const tl = new THREE.MeshBasicMaterial({
              color: new THREE.Color(1.75, 0.14, 0.18),
              fog: false,
            });
            upgradedMats.set(m, tl);
            return tl;
          }
          if (m.name === 'Material_0') {
            if (!selectiveRoughTex) {
              selectiveRoughTex = buildSelectiveRoughnessMap(m.map);
            }
            const phys = new THREE.MeshPhysicalMaterial({
              map: m.map,
              roughnessMap: selectiveRoughTex,
              color: new THREE.Color('#c6ced8'),
              metalness: 0.46,
              roughness: 0.88,
              clearcoat: 0.68,
              clearcoatRoughness: 0.12,
              clearcoatRoughnessMap: selectiveRoughTex,
              envMapIntensity: 1.48,
            });
            upgradedMats.set(m, phys);
            return phys;
          }
          m.envMapIntensity = 1.35;
        }
        upgradedMats.set(m, m);
        return m;
      };

      const sourceMeshes: THREE.Mesh[] = [];
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) sourceMeshes.push(obj);
      });

      for (const obj of sourceMeshes) {
        const rawName =
          specByMeshName.has(obj.name) || ACCESSORY_NAMES.has(obj.name)
            ? obj.name
            : obj.parent?.name ?? obj.name;
        const isDrl = rawName === 'Lights_DRL_Front';
        const isAccessory = ACCESSORY_NAMES.has(rawName);

        obj.castShadow = !isSoftwareGl && !isDrl;
        obj.receiveShadow = !isSoftwareGl && !isDrl;

        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map(upgradeCarMaterial);
        } else if (obj.material) {
          obj.material = upgradeCarMaterial(obj.material);
        }

        if (isDrl) {
          const drlBox = new THREE.Box3().setFromObject(obj);
          for (const sideSign of [-1, 1]) {
            const flare = new THREE.Sprite(
              new THREE.SpriteMaterial({
                map: glowTex,
                color: '#dff0ff',
                transparent: true,
                opacity: isSoftwareGl ? 0.48 : 0.32,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
              })
            );
            flare.position.set(
              sideSign * (drlBox.max.x * 0.86),
              (drlBox.min.y + drlBox.max.y) * 0.52,
              drlBox.max.z + 0.04
            );
            flare.scale.set(0.48, 0.32, 1);
            vehicleRoot.add(flare);
          }
        }

        // Every single mesh on the vehicle maps to a valid zone (fallback to 'cabin' if unnamed)
        const matchedSpec = specByMeshName.get(rawName) ?? DIAGNOSTIC_ZONES.find((z) => z.id === 'cabin')!;
        raycastTargets.push(obj);

        const wBox = new THREE.Box3().setFromObject(obj);
        const worldCenter = wBox.getCenter(new THREE.Vector3());
        const sideSign =
          rawName.includes('_LH') || rawName.endsWith('_FL') || rawName.endsWith('_RL')
            ? 1
            : rawName.includes('_RH') || rawName.endsWith('_FR') || rawName.endsWith('_RR')
              ? -1
              : 0;

        let laserMat: THREE.ShaderMaterial | null = null;
        let wireMat: THREE.MeshBasicMaterial | null = null;

        if (!isAccessory) {
          obj.geometry.computeBoundingBox();
          const gBox = obj.geometry.boundingBox ?? new THREE.Box3();

          laserMat = new THREE.ShaderMaterial({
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
          laserMesh.scale.setScalar(1.002);
          obj.add(laserMesh);

          wireMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(matchedSpec.colorHex),
            wireframe: true,
            transparent: true,
            opacity: 0.24,
            depthWrite: false,
          });
          wireMat.visible = false;
          const wireMesh = new THREE.Mesh(obj.geometry, wireMat);
          wireMesh.renderOrder = 5;
          wireMesh.scale.setScalar(1.0035);
          obj.add(wireMesh);
        }

        if (matchedSpec.id === 'bumper') {
          worldCenter.z += 0.14;
          worldCenter.x += 0.32;
        } else if (matchedSpec.id === 'guard' || matchedSpec.id === 'door' || matchedSpec.id === 'reardoor') {
          worldCenter.x += sideSign * 0.14;
          worldCenter.y += 0.04;
        } else if (matchedSpec.id === 'adas') {
          worldCenter.z += 0.12;
        } else if (matchedSpec.id === 'headlamp') {
          worldCenter.z += 0.08;
          worldCenter.x += sideSign * 0.06;
        } else if (matchedSpec.id === 'bonnet') {
          worldCenter.y += 0.08;
          worldCenter.z += 0.12;
        } else if (matchedSpec.id === 'rail' || matchedSpec.id === 'wheel') {
          worldCenter.x += sideSign * 0.12;
        }

        const entry: MeshEntry = {
          mesh: obj,
          zoneId: matchedSpec.id,
          isAccessoryProp: isAccessory,
          laserMat,
          wireMat,
          anchorLocal: obj.worldToLocal(worldCenter.clone()),
          sideSign,
          intensity: 0,
        };
        entryByMesh.set(obj, entry);
        allEntries.push(entry);
        zones.get(matchedSpec.id)!.entries.push(entry);
      }

      tourLastSwitchMs = performance.now();
      if (composer) composer.render();
      else renderer.render(scene, camera);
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

  function projectEntryAnchor(activeZone: DiagnosticZoneId | null, targetEntry: MeshEntry | null) {
    if (!activeZone || !targetEntry) {
      callbacks.onAnchorProjected(null, null);
      return;
    }
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    tmpWorld.copy(targetEntry.anchorLocal);
    targetEntry.mesh.localToWorld(tmpWorld);
    if (activeZone === 'bumper') {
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

    callbacks.onAnchorProjected(activeZone, {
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
      const alpha = isSoftwareGl ? 1 : 0.085;
      camera.position.lerp(desiredCamPos, alpha);
      controls.target.lerp(desiredTarget, alpha);
      if (
        camera.position.distanceTo(desiredCamPos) < 0.015 &&
        controls.target.distanceTo(desiredTarget) < 0.015
      ) {
        camLerpActive = false;
      }
    }
    // Pause spin smoothly only while cursor actively hovers a panel, then resume cleanly if spin is enabled
    controls.autoRotate =
      autoSpinEnabled &&
      !prefersReducedMotion &&
      selectedZone === null &&
      hoveredEntry === null &&
      externalHoverZone === null;
    controls.update();

    // Priority: Direct 3D Cursor Hover > Locked Selection > External Row Hover > Automatic Idle Tour
    let activeZone: DiagnosticZoneId | null = null;
    let activeEntry: MeshEntry | null = null;
    let source: 'auto' | 'hover' | 'select' = 'auto';

    if (hoveredEntry !== null) {
      activeZone = hoveredEntry.zoneId;
      activeEntry = hoveredEntry;
      source = 'hover';
      tourLastSwitchMs = nowMs;
    } else if (externalHoverZone !== null) {
      activeZone = externalHoverZone;
      activeEntry = pickZoneEntryForCamera(externalHoverZone);
      source = 'hover';
      tourLastSwitchMs = nowMs;
    } else if (selectedZone !== null) {
      activeZone = selectedZone;
      activeEntry = selectedEntry ?? pickZoneEntryForCamera(selectedZone);
      source = 'select';
    } else if (!prefersReducedMotion) {
      const currentSlot = TOUR_SEQUENCE[tourIndex] ?? null;
      const holdMs = currentSlot === null ? 1500 : 2600;
      if (nowMs - tourLastSwitchMs >= holdMs) {
        tourIndex = (tourIndex + 1) % TOUR_SEQUENCE.length;
        tourLastSwitchMs = nowMs;
      }
      activeZone = TOUR_SEQUENCE[tourIndex] ?? null;
      activeEntry = activeZone ? pickZoneEntryForCamera(activeZone) : null;
      source = 'auto';
    } else {
      activeZone = 'guard';
      activeEntry = pickZoneEntryForCamera('guard');
      source = 'auto';
    }

    if (activeZone !== lastReportedZone || source !== lastReportedSource) {
      lastReportedZone = activeZone;
      lastReportedSource = source;
      callbacks.onActiveZoneChange(activeZone, source);
    }

    for (const e of allEntries) {
      if (!e.laserMat) continue;
      const isTarget =
        e === activeEntry ||
        (surfaceMeshMode && ['bumper', 'guard', 'adas', 'rail'].includes(e.zoneId));
      const goal = e === activeEntry ? 1.0 : isTarget ? 0.36 : 0.0;
      const rate = isSoftwareGl ? 0.85 : goal === 0 ? 0.30 : 0.20;
      e.intensity = THREE.MathUtils.lerp(e.intensity, goal, rate);
      if (e.intensity < 0.01 && goal === 0) e.intensity = 0;
      e.laserMat.uniforms.uIntensity.value = e.intensity;
      e.laserMat.uniforms.uTime.value = timeSec;
    }

    if (composer) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
    projectEntryAnchor(activeZone, activeEntry);
  }

  rafId = requestAnimationFrame(tick);

  return {
    focusZone: (z) => focusZone(z),
    setExternalHover,
    triggerTour,
    setSurfaceMeshMode,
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
      floorReflector?.dispose();
      composer?.dispose();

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
      for (const t of plaqueTextures) t.dispose();
      contactShadowTex.dispose();
      glowTex.dispose();
      envRT.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
