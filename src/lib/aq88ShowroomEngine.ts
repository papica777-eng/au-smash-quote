/**
 * AQ-88 Live 3D LiDAR Diagnostic Showroom Engine (Three.js + WebGL PBR)
 *
 * Features:
 *  - Loads /models/aq88_ute_rhd_pbr.glb with MeshoptDecoder support
 *  - ORIGIGI-grade automotive studio RoomEnvironment PMREM + RectAreaLight strip + PCFSoft shadows
 *  - Matte obsidian LiDAR turntable podium with radial measurement rings & degree ticks
 *  - Zero-z-fighting Fresnel holographic rim + tactical wireframe sibling overlays per panel
 *  - Volumetric 3D LiDAR sweep beam from nose (+Z) to rear (-Z) locking panels sequentially
 *  - Pulsing 3D ADAS radar cone anchored to Sensor_ADAS_Grille
 *  - Bidirectional Raycaster (click/hover on 3D panels <-> Capricorn parts table)
 *  - Smooth camera preset interpolation & Tactical CAD X-Ray mode
 *  - Frame-accurate 3D -> 2D anchor projection for crisp 1px SVG leader lines
 *  - Pause/resume hooks + full GPU disposal for zero battery/memory leaks
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export type DiagnosticZoneId = 'bumper' | 'guard' | 'adas' | 'rail';

export interface DiagnosticZoneSpec {
  id: DiagnosticZoneId;
  meshName: string;
  chipLabel: string;
  title: string;
  metric: string;
  subline: string;
  shortLabel: string;
  colorHex: string;
  oemPrice: string;
  marketPrice: string;
  savingsNote: string;
  partKey: string | null;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  /** Normalized progress threshold (0..1) when the sweeping LiDAR plane locks this zone */
  scanLockAt: number;
}

export const DIAGNOSTIC_ZONES: readonly DiagnosticZoneSpec[] = [
  {
    id: 'bumper',
    meshName: 'Panel_FrontBumper',
    chipLabel: 'Bumper',
    title: 'FR-BUMPER / BRACKET',
    metric: '86% REPLACE',
    subline: 'DAMAGE CONFIRMED',
    shortLabel: 'FR-BUMPER · 86% REPLACE',
    colorHex: '#EF4444',
    oemPrice: 'A$2,850.00',
    marketPrice: 'A$1,420.00 (NSW Wrecker)',
    savingsNote: 'Save A$1,430 vs OEM · NSW Wrecker Live Match',
    partKey: 'Front Bumper Assy',
    cameraPos: [-3.15, 1.15, 4.15],
    cameraTarget: [-0.32, 0.58, 2.25],
    scanLockAt: 0.14,
  },
  {
    id: 'adas',
    meshName: 'Sensor_ADAS_Grille',
    chipLabel: 'ADAS',
    title: 'ADAS RADAR / GRILLE',
    metric: 'CALIBRATION REQ',
    subline: 'POST-REPAIR OEM SPEC',
    shortLabel: 'ADAS RADAR · CALIB REQ',
    colorHex: '#38BDF8',
    oemPrice: 'A$580.00',
    marketPrice: 'A$580.00',
    savingsNote: 'OEM Dynamic + Static Calibration · Cert Included',
    partKey: 'ADAS Sensor Calib',
    cameraPos: [-1.15, 1.48, 4.45],
    cameraTarget: [0.0, 0.96, 2.25],
    scanLockAt: 0.22,
  },
  {
    id: 'guard',
    meshName: 'Panel_RH_FrontGuard',
    chipLabel: 'R/H Guard',
    title: 'R/H GUARD PANEL',
    metric: '54% REPAIR',
    subline: 'CREASE & BLEND REQUIRED',
    shortLabel: 'R/H GUARD · ADAS CHECK',
    colorHex: '#F59E0B',
    oemPrice: 'A$1,240.00',
    marketPrice: 'A$680.00 (VIC Salvage)',
    savingsNote: 'Save A$560 vs OEM · VIC Salvage Live Match',
    partKey: 'R/H Front Guard',
    cameraPos: [-4.45, 1.55, 2.35],
    cameraTarget: [-0.82, 0.95, 1.38],
    scanLockAt: 0.42,
  },
  {
    id: 'rail',
    meshName: 'Chassis_Sill_RH',
    chipLabel: 'Rail',
    title: 'STRUCTURAL RAIL',
    metric: '0.0% DEVIATION',
    subline: 'LASER SPEC PASS',
    shortLabel: 'RAIL · PASS',
    colorHex: '#10B981',
    oemPrice: 'A$0.00',
    marketPrice: 'PASS (0.0 mm)',
    savingsNote: 'Structural Sill Within ±0.3 mm OEM Laser Tolerance',
    partKey: null,
    cameraPos: [-4.95, 0.95, 0.25],
    cameraTarget: [-0.72, 0.42, -0.15],
    scanLockAt: 0.68,
  },
] as const;

export type ScanPhase = 'loading' | 'scanning' | 'locked' | 'error';

export interface ProjectedAnchor {
  x: number;
  y: number;
  visible: boolean;
  facingCamera: boolean;
}

export interface EngineCallbacks {
  onReady: () => void;
  onError: (err: unknown) => void;
  onScanProgress: (phase: ScanPhase, progress: number, locked: Record<DiagnosticZoneId, boolean>) => void;
  onZoneHover: (zoneId: DiagnosticZoneId | null) => void;
  onZoneSelect: (zoneId: DiagnosticZoneId | null) => void;
  onUserInteract: () => void;
  onAnchorsProjected: (anchors: Record<DiagnosticZoneId, ProjectedAnchor>) => void;
}

export interface ShowroomEngineHandle {
  focusZone: (zoneId: DiagnosticZoneId | null) => void;
  setExternalHover: (zoneId: DiagnosticZoneId | null) => void;
  triggerScan: () => void;
  setXrayMode: (enabled: boolean) => void;
  setAutoRotate: (enabled: boolean) => void;
  setInteractive: (enabled: boolean) => void;
  resetCamera: () => void;
  pause: () => void;
  resume: () => void;
  dispose: () => void;
}

const DEFAULT_CAMERA_POS = new THREE.Vector3(-4.68, 1.56, 4.78);
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0.04, 0.72, 0.04);
const SCAN_DURATION_MS = 3400;
const MODEL_URL = '/models/aq88_ute_rhd_pbr.glb';

const FRESNEL_VERT = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 mvPosition = viewMatrix * worldPos;
    vViewPos = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRESNEL_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uGridStrength;
  uniform float uTime;
  uniform float uScanZ;
  uniform float uScanning;
  varying vec3 vNormalW;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;

  float gridLine(float coord, float spacing, float thickness) {
    float p = coord * spacing;
    float fw = max(fwidth(p), 0.0005);
    float dist = abs(fract(p - 0.5) - 0.5) / fw;
    return 1.0 - smoothstep(thickness * 0.5, thickness * 0.5 + 1.15, dist);
  }

  void main() {
    vec3 n = normalize(vNormalW);
    vec3 v = normalize(vViewPos);
    float ndotv = abs(dot(n, v));
    float fresnel = pow(1.0 - ndotv, 2.25);

    // Clean triplanar CAD topographic contour grid conforming to curved sheet metal
    float gx = gridLine(vWorldPos.x, 15.0, 1.05);
    float gy = gridLine(vWorldPos.y, 15.0, 1.05);
    float gz = gridLine(vWorldPos.z, 15.0, 1.05);
    vec3 blend = abs(n);
    blend = pow(blend, vec3(3.0));
    blend /= max(blend.x + blend.y + blend.z, 0.0001);
    float topo =
      blend.x * max(gy, gz) +
      blend.y * max(gx, gz) +
      blend.z * max(gx, gy);

    // Subtle secondary micro-contour line
    float fineY = gridLine(vWorldPos.y - uTime * 0.035, 30.0, 0.7) * 0.28;
    float contour = clamp(topo * 0.85 + fineY, 0.0, 1.0) * uGridStrength;

    // Travelling LiDAR scan sweep highlight
    float scanBand = 0.0;
    if (uScanning > 0.5) {
      float dz = abs(vWorldPos.z - uScanZ);
      scanBand = exp(-(dz * dz) / 0.055) * 1.45;
    }

    float pulse = 0.90 + 0.10 * sin(uTime * 2.6 + vWorldPos.y * 4.0);
    float baseFill = (fresnel * 0.72 + 0.07) * uOpacity;
    float alpha = clamp((baseFill + contour * (0.28 + 0.42 * uOpacity)) * pulse + scanBand * 0.65, 0.0, 0.94);
    vec3 hotCore = mix(uColor, vec3(1.0), clamp(contour * 0.22 + scanBand * 0.35, 0.0, 0.55));
    vec3 col = hotCore * (1.05 + fresnel * 0.65 + contour * 0.45 + scanBand * 1.15);
    gl_FragColor = vec4(col, alpha);
  }
`;

const SCAN_PLANE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SCAN_PLANE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    float edgeX = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
    float edgeY = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
    float core = exp(-pow((vUv.y - 0.5) * 3.2, 2.0));
    float grid = step(0.92, fract(vUv.x * 26.0)) * 0.18 + step(0.94, fract(vUv.y * 16.0 - uTime * 0.8)) * 0.16;
    float alpha = (0.11 + core * 0.24 + grid) * edgeX * edgeY * uIntensity;
    vec3 col = mix(uColor, vec3(0.88, 0.98, 1.0), core * 0.45);
    gl_FragColor = vec4(col, alpha);
  }
`;

function createPodiumTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Deep obsidian concrete turntable surface (matches #07090E architectural showroom bay)
  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.5);
  bg.addColorStop(0.0, '#10141c');
  bg.addColorStop(0.55, '#0b0e14');
  bg.addColorStop(0.92, '#080a0f');
  bg.addColorStop(1.0, '#06080c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Precision radial calibration ticks
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 72; i++) {
    const angle = (i / 72) * Math.PI * 2;
    const isMajor = i % 18 === 0;
    const isMid = i % 6 === 0;
    const r0 = isMajor ? 220 : isMid ? 412 : 434;
    const r1 = 456;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * r0, Math.sin(angle) * r0);
    ctx.lineTo(Math.cos(angle) * r1, Math.sin(angle) * r1);
    ctx.strokeStyle = isMajor
      ? 'rgba(148, 163, 184, 0.24)'
      : isMid
        ? 'rgba(148, 163, 184, 0.14)'
        : 'rgba(148, 163, 184, 0.07)';
    ctx.lineWidth = isMajor ? 1.6 : 1;
    ctx.stroke();
  }

  // Concentric brushed measurement rings
  const rings = [
    { r: 220, color: 'rgba(148, 163, 184, 0.07)', width: 1 },
    { r: 340, color: 'rgba(148, 163, 184, 0.11)', width: 1.2 },
    { r: 412, color: 'rgba(245, 158, 11, 0.16)', width: 1.2 },
    { r: 456, color: 'rgba(203, 213, 225, 0.28)', width: 2 },
  ];
  for (const ring of rings) {
    ctx.beginPath();
    ctx.arc(0, 0, ring.r, 0, Math.PI * 2);
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = ring.width;
    ctx.stroke();
  }

  // Cardinal bearings aligned to Three.js CircleGeometry rotated -PI/2 around X:
  // canvas +Y (bottom) -> world +Z (vehicle nose), canvas -Y (top) -> world -Z (rear),
  // canvas -X -> world -X (R/H AU driver side), canvas +X -> world +X (L/H side).
  ctx.fillStyle = 'rgba(148, 163, 184, 0.42)';
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cardinals: Array<[string, number, number]> = [
    ['000° FRONT', 0, 480],
    ['180° REAR', 0, -480],
    ['090° L/H', 476, 0],
    ['270° R/H · AQ-88', -468, 0],
  ];
  for (const [label, tx, ty] of cardinals) {
    ctx.fillText(label, tx, ty);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Soft dark ambient occlusion shadow anchored beneath chassis & 4 tyres
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(1.0, 2.0);
  const grad = ctx.createRadialGradient(0, 0, 24, 0, 0, 118);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.90)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.82, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDarkShowroomEnvScene(): THREE.Scene {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#040609');

  // Dark concrete bay walls so metallic clearcoat reflects dark contrast instead of milky white
  const bayMat = new THREE.MeshBasicMaterial({ color: '#090d14', side: THREE.BackSide });
  const bayBox = new THREE.Mesh(new THREE.BoxGeometry(24, 12, 24), bayMat);
  bayBox.position.y = 4;
  envScene.add(bayBox);

  // Sleek overhead linear LED softbox strips (AQ-88 dark showroom ceiling signature)
  const ceilingLightMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.2, 2.35, 2.55),
    side: THREE.DoubleSide,
  });
  for (const [lx, ly, lz, w, d, ry] of [
    [-2.4, 5.4, 0.6, 0.45, 7.6, 0.14],
    [2.2, 5.4, -0.4, 0.42, 7.2, -0.14],
    [0.0, 5.6, 3.2, 5.6, 0.36, 0.0],
  ]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, d), ceilingLightMat);
    strip.position.set(lx, ly, lz);
    strip.rotation.x = Math.PI / 2;
    strip.rotation.z = ry;
    envScene.add(strip);
  }

  // Subtle side specular accent strips for metallic fender creases
  const coolRim = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 6.4),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 1.05, 1.55), side: THREE.DoubleSide })
  );
  coolRim.position.set(6.2, 2.1, -2.6);
  coolRim.lookAt(0, 0.9, 0);
  envScene.add(coolRim);

  const warmKey = new THREE.Mesh(
    new THREE.PlaneGeometry(0.85, 5.2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.18, 0.85), side: THREE.DoubleSide })
  );
  warmKey.position.set(-6.0, 2.2, 3.2);
  warmKey.lookAt(0, 0.85, 0);
  envScene.add(warmKey);

  return envScene;
}

interface ZoneRuntime {
  spec: DiagnosticZoneSpec;
  mesh: THREE.Mesh;
  fresnelMat: THREE.ShaderMaterial;
  wireMat: THREE.MeshBasicMaterial;
  anchorLocal: THREE.Vector3;
  normalDirLocal: THREE.Vector3;
  locked: boolean;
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
      alpha: true,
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
  renderer.toneMappingExposure = 1.04;
  renderer.setPixelRatio(
    isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2)
  );
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x000000, 0);

  const canvas = renderer.domElement;
  canvas.className = 'aq88-webgl-canvas';
  canvas.setAttribute(
    'aria-label',
    'Interactive 3D AQ-88 right-hand-drive 4x4 ute diagnostic model — drag to rotate'
  );
  container.appendChild(canvas);

  const initialW = Math.max(container.clientWidth, 320);
  const initialH = Math.max(container.clientHeight, 260);
  const computeAdaptiveFov = (w: number, h: number) => {
    const aspect = w / Math.max(h, 1);
    return aspect < 1.25 ? Math.min(46, Math.round(33 * (1.36 / Math.max(aspect, 0.78)))) : 33;
  };
  renderer.setSize(initialW, initialH, false);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    computeAdaptiveFov(initialW, initialH),
    initialW / initialH,
    0.1,
    60
  );
  camera.position.copy(DEFAULT_CAMERA_POS);

  // Dark obsidian architectural showroom PMREM (eliminates milky glare on metallic paint)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = createDarkShowroomEnvScene();
  const envRT = pmrem.fromScene(envScene, 0.025);
  scene.environment = envRT.texture;
  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) m.dispose();
    }
  });
  pmrem.dispose();

  // Sculpted Dark Showroom Lighting Rig
  const hemi = new THREE.HemisphereLight('#b8cce0', '#05070a', 0.44);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight('#f4f8ff', 1.65);
  keyLight.position.set(-4.8, 5.8, 5.2);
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

  const rimLight = new THREE.DirectionalLight('#38bdf8', 0.95);
  rimLight.position.set(5.4, 3.6, -4.6);
  scene.add(rimLight);

  const fillLight = new THREE.DirectionalLight('#f59e0b', 0.36);
  fillLight.position.set(-4.8, 1.35, -3.2);
  scene.add(fillLight);

  let softbox: THREE.RectAreaLight | null = null;
  if (!isSoftwareGl) {
    RectAreaLightUniformsLib.init();
    softbox = new THREE.RectAreaLight('#e8f2ff', 2.0, 5.2, 1.2);
    softbox.position.set(0, 4.7, 0.4);
    softbox.lookAt(0, 0.85, 0);
    scene.add(softbox);
  }

  // Physical 3D Matte Obsidian Concrete AQ-88 Turntable Plinth
  const podiumTex = createPodiumTexture();
  const podiumTopMat = new THREE.MeshStandardMaterial({
    map: podiumTex,
    roughness: 0.78,
    metalness: 0.22,
  });
  const podiumSideMat = new THREE.MeshStandardMaterial({
    color: '#0a0d13',
    roughness: 0.62,
    metalness: 0.35,
  });
  const plinthMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(3.38, 3.48, 0.22, 84, 1, false),
    [podiumSideMat, podiumTopMat, podiumSideMat]
  );
  plinthMesh.position.y = -0.114;
  plinthMesh.receiveShadow = !isSoftwareGl;
  scene.add(plinthMesh);

  // Subtle brushed steel chamfer ring along outer plinth lip
  const rimRing = new THREE.Mesh(
    new THREE.RingGeometry(3.34, 3.385, 84),
    new THREE.MeshBasicMaterial({
      color: '#64748b',
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
    })
  );
  rimRing.rotation.x = -Math.PI / 2;
  rimRing.position.y = -0.001;
  scene.add(rimRing);

  // Grounded AO contact shadow directly beneath chassis & tyres (works on ALL GPUs + SwiftShader)
  const contactShadowTex = createContactShadowTexture();
  const contactShadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.85, 5.75),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    })
  );
  contactShadowMesh.rotation.x = -Math.PI / 2;
  contactShadowMesh.position.set(0, 0.002, 0);
  scene.add(contactShadowMesh);

  // Dynamic shadow catcher for hardware GPU soft shadows
  const shadowFloor = new THREE.Mesh(
    new THREE.CircleGeometry(3.32, 48),
    new THREE.ShadowMaterial({ opacity: 0.42 })
  );
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.position.y = 0.003;
  shadowFloor.receiveShadow = !isSoftwareGl;
  scene.add(shadowFloor);

  // OrbitControls — zoom disabled on wheel so vertical page scrolling is NEVER trapped
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(DEFAULT_CAMERA_TARGET);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.minDistance = 3.2;
  controls.maxDistance = 8.6;
  controls.minPolarAngle = 0.34;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.065;
  controls.rotateSpeed = 0.74;
  controls.autoRotate = !prefersReducedMotion && !isSoftwareGl;
  controls.autoRotateSpeed = 0.42;
  controls.update();

  // State
  let disposed = false;
  let paused = false;
  let rafId = 0;
  let userDragged = false;
  let xrayMode = false;
  let hoveredZone: DiagnosticZoneId | null = null;
  let externalHoverZone: DiagnosticZoneId | null = null;
  let selectedZone: DiagnosticZoneId | null = null;
  let scanPhase: ScanPhase = 'loading';
  let scanStartMs = 0;
  let scanProgress = 0;
  let vehicleMinZ = -2.7;
  let vehicleMaxZ = 2.7;
  let lastScanReportMs = 0;

  let camLerpActive = false;
  const desiredCamPos = DEFAULT_CAMERA_POS.clone();
  const desiredTarget = DEFAULT_CAMERA_TARGET.clone();

  const vehicleRoot = new THREE.Group();
  scene.add(vehicleRoot);

  const zones = new Map<DiagnosticZoneId, ZoneRuntime>();
  const raycastTargets: THREE.Mesh[] = [];
  const mainBodyMeshes: Array<{
    mesh: THREE.Mesh;
    origMat: THREE.Material | THREE.Material[];
    xrayMat: THREE.MeshPhysicalMaterial;
    xrayWire: THREE.Mesh;
  }> = [];

  // Volumetric Laser Scan Plane (sweeps from nose +Z to rear -Z)
  const scanMat = new THREE.ShaderMaterial({
    vertexShader: SCAN_PLANE_VERT,
    fragmentShader: SCAN_PLANE_FRAG,
    uniforms: {
      uColor: { value: new THREE.Color('#38BDF8') },
      uIntensity: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const scanPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.85, 2.35), scanMat);
  scanPlane.position.set(0, 1.15, 3.0);
  scanPlane.visible = false;
  scene.add(scanPlane);

  // Ground intersection laser beam bar
  const scanBeamMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#38BDF8'),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const scanBeam = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 0.065), scanBeamMat);
  scanBeam.rotation.x = -Math.PI / 2;
  scanBeam.position.set(0, 0.006, 3.0);
  scanBeam.visible = false;
  scene.add(scanBeam);

  // Subtle ADAS Radar Cone (attached once Sensor_ADAS_Grille loads)
  let adasConeMat: THREE.MeshBasicMaterial | null = null;
  let adasConeGroup: THREE.Group | null = null;

  function buildAdasCone(anchorWorld: THREE.Vector3) {
    const group = new THREE.Group();
    group.position.copy(anchorWorld);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#38BDF8'),
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    // Two concentric thin radar arcs projecting forward along +Z
    for (const [r, offsetZ] of [
      [0.42, 0.36],
      [0.78, 0.72],
      [1.15, 1.08],
    ]) {
      const arc = new THREE.Mesh(new THREE.RingGeometry(r - 0.012, r, 32, 1, -0.45, 0.9), mat);
      arc.rotation.x = -Math.PI / 2;
      arc.rotation.z = Math.PI / 2;
      arc.position.set(0, -0.02, offsetZ);
      group.add(arc);
    }
    adasConeMat = mat;
    adasConeGroup = group;
    scene.add(group);
  }

  function makeLockedMap(): Record<DiagnosticZoneId, boolean> {
    return {
      bumper: zones.get('bumper')?.locked ?? false,
      guard: zones.get('guard')?.locked ?? false,
      adas: zones.get('adas')?.locked ?? false,
      rail: zones.get('rail')?.locked ?? false,
    };
  }

  function triggerScan() {
    if (zones.size === 0) return;
    if (prefersReducedMotion) {
      scanPhase = 'locked';
      scanProgress = 1;
      for (const z of zones.values()) z.locked = true;
      scanPlane.visible = false;
      scanBeam.visible = false;
      callbacks.onScanProgress('locked', 1, makeLockedMap());
      return;
    }
    scanPhase = 'scanning';
    scanProgress = 0;
    scanStartMs = performance.now();
    for (const z of zones.values()) z.locked = false;
    scanPlane.visible = true;
    scanBeam.visible = true;
    callbacks.onScanProgress('scanning', 0, makeLockedMap());
  }

  function focusZone(zoneId: DiagnosticZoneId | null) {
    selectedZone = zoneId;
    if (zoneId === null) {
      resetCamera();
      callbacks.onZoneSelect(null);
      return;
    }
    const spec = DIAGNOSTIC_ZONES.find((z) => z.id === zoneId);
    if (!spec) return;
    controls.autoRotate = false;
    desiredCamPos.set(...spec.cameraPos);
    desiredTarget.set(...spec.cameraTarget);
    camLerpActive = true;
    callbacks.onZoneSelect(zoneId);
  }

  function resetCamera() {
    selectedZone = null;
    desiredCamPos.copy(DEFAULT_CAMERA_POS);
    desiredTarget.copy(DEFAULT_CAMERA_TARGET);
    camLerpActive = true;
    if (!userDragged && !prefersReducedMotion && !isSoftwareGl) {
      controls.autoRotate = true;
    }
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
      z.wireMat.visible = enabled;
    }
  }

  function setAutoRotate(enabled: boolean) {
    controls.autoRotate = enabled && !prefersReducedMotion;
  }

  function setInteractive(enabled: boolean) {
    controls.enabled = enabled;
    canvas.style.cursor = enabled ? (hoveredZone ? 'pointer' : 'grab') : 'default';
  }

  // Raycasting pointer interactions (click vs orbit drag discrimination)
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
    const hitMesh = hits[0].object;
    return (hitMesh.userData.zoneId as DiagnosticZoneId) ?? null;
  }

  const onPointerMove = (ev: PointerEvent) => {
    const next = pickZone(ev);
    if (next !== hoveredZone) {
      hoveredZone = next;
      canvas.style.cursor = next ? 'pointer' : 'grab';
      callbacks.onZoneHover(next);
    }
  };

  const onPointerLeave = () => {
    if (hoveredZone !== null) {
      hoveredZone = null;
      canvas.style.cursor = 'grab';
      callbacks.onZoneHover(null);
    }
  };

  const onPointerDown = (ev: PointerEvent) => {
    pointerDownX = ev.clientX;
    pointerDownY = ev.clientY;
    canvas.style.cursor = 'grabbing';
  };

  const onPointerUp = (ev: PointerEvent) => {
    const dist = Math.hypot(ev.clientX - pointerDownX, ev.clientY - pointerDownY);
    canvas.style.cursor = hoveredZone ? 'pointer' : 'grab';
    if (dist < 6) {
      const hitZone = pickZone(ev);
      if (hitZone) {
        focusZone(hitZone === selectedZone ? null : hitZone);
      }
    }
  };

  const onControlStart = () => {
    camLerpActive = false;
    controls.autoRotate = false;
    if (!userDragged) {
      userDragged = true;
      callbacks.onUserInteract();
    }
  };

  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  controls.addEventListener('start', onControlStart);

  // Resize observer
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

      // Compute full vehicle bounds and center on podium floor (Y = 0)
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.z, 0.01);
      const targetLen = 5.15;
      const normScale = targetLen / maxDim;
      root.scale.setScalar(normScale);
      root.updateMatrixWorld(true);

      const normBox = new THREE.Box3().setFromObject(root);
      const normCenter = normBox.getCenter(new THREE.Vector3());
      root.position.set(-normCenter.x, -normBox.min.y, -normCenter.z);
      root.updateMatrixWorld(true);

      const finalBox = new THREE.Box3().setFromObject(root);
      vehicleMinZ = finalBox.min.z - 0.15;
      vehicleMaxZ = finalBox.max.z + 0.15;

      const zoneSpecByMesh = new Map<string, DiagnosticZoneSpec>();
      for (const s of DIAGNOSTIC_ZONES) {
        zoneSpecByMesh.set(s.meshName, s);
      }

      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        obj.castShadow = !isSoftwareGl;
        obj.receiveShadow = !isSoftwareGl;

        // Deepen gunmetal paint contrast & crisp linear LED specular sheen
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            m.envMapIntensity = 1.25;
            if (m.name === 'Material_0') {
              m.color.set('#b4beca');
              m.metalness = 0.36;
              m.roughness = 0.38;
            }
            if (m.name.includes('Plate')) {
              m.roughness = 0.25;
              m.metalness = 0.35;
            }
          }
        }

        // Match zone by exact name or ancestor name
        let matchedSpec = zoneSpecByMesh.get(obj.name);
        if (!matchedSpec && obj.parent) {
          matchedSpec = zoneSpecByMesh.get(obj.parent.name);
        }

        if (matchedSpec && !zones.has(matchedSpec.id)) {
          obj.userData.zoneId = matchedSpec.id;
          raycastTargets.push(obj);

          const zoneColor = new THREE.Color(matchedSpec.colorHex);
          const fresnelMat = new THREE.ShaderMaterial({
            vertexShader: FRESNEL_VERT,
            fragmentShader: FRESNEL_FRAG,
            uniforms: {
              uColor: { value: zoneColor },
              uOpacity: { value: 0.34 },
              uGridStrength: { value: 0.58 },
              uTime: { value: 0.0 },
              uScanZ: { value: vehicleMaxZ },
              uScanning: { value: 1.0 },
            },
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          });
          const fresnelMesh = new THREE.Mesh(obj.geometry, fresnelMat);
          fresnelMesh.renderOrder = 3;
          fresnelMesh.scale.setScalar(1.002);
          obj.add(fresnelMesh);

          // Triangle wireframe kept strictly for Tactical CAD X-Ray mode (clean topographic GLSL handles Studio mode)
          const wireMat = new THREE.MeshBasicMaterial({
            color: zoneColor,
            wireframe: true,
            transparent: true,
            opacity: 0.28,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          });
          wireMat.visible = false;
          const wireMesh = new THREE.Mesh(obj.geometry, wireMat);
          wireMesh.renderOrder = 4;
          wireMesh.scale.setScalar(1.004);
          obj.add(wireMesh);

          // Compute exact local bbox center for 3D-pinned SVG leader lines
          const zBox = new THREE.Box3().setFromObject(obj);
          const worldCenter = zBox.getCenter(new THREE.Vector3());
          // Nudge anchor outward slightly so leader dot sits cleanly on exterior paint
          if (matchedSpec.id === 'bumper') {
            worldCenter.x -= 0.42;
            worldCenter.z += 0.12;
          } else if (matchedSpec.id === 'guard') {
            worldCenter.x -= 0.14;
            worldCenter.y += 0.04;
          } else if (matchedSpec.id === 'adas') {
            worldCenter.z += 0.12;
            buildAdasCone(worldCenter.clone());
          } else if (matchedSpec.id === 'rail') {
            worldCenter.x -= 0.12;
          }

          const anchorLocal = obj.worldToLocal(worldCenter.clone());
          const outwardDir = new THREE.Vector3(
            matchedSpec.id === 'adas' ? 0 : -1,
            0.15,
            matchedSpec.id === 'bumper' || matchedSpec.id === 'adas' ? 0.8 : 0
          ).normalize();

          zones.set(matchedSpec.id, {
            spec: matchedSpec,
            mesh: obj,
            fresnelMat,
            wireMat,
            anchorLocal,
            normalDirLocal: outwardDir,
            locked: false,
          });
        } else if (obj.name.startsWith('Chassis_MainBody') || obj.parent?.name.startsWith('Chassis_MainBody')) {
          const xrayMat = new THREE.MeshPhysicalMaterial({
            color: new THREE.Color('#0c2438'),
            roughness: 0.25,
            metalness: 0.65,
            transparent: true,
            opacity: 0.22,
            depthWrite: false,
            envMapIntensity: 0.9,
          });
          const xrayWireMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color('#38BDF8'),
            wireframe: true,
            transparent: true,
            opacity: 0.12,
            depthWrite: false,
          });
          const xrayWire = new THREE.Mesh(obj.geometry, xrayWireMat);
          xrayWire.visible = false;
          obj.add(xrayWire);
          mainBodyMeshes.push({ mesh: obj, origMat: obj.material, xrayMat, xrayWire });
        }
      });

      // Kick off first render immediately so poster crossfades smoothly
      renderer.render(scene, camera);
      callbacks.onReady();
      triggerScan();
    },
    undefined,
    (err) => {
      if (disposed) return;
      scanPhase = 'error';
      callbacks.onError(err);
    }
  );

  // Scratch vectors to avoid per-frame allocations
  const tmpWorld = new THREE.Vector3();
  const tmpProj = new THREE.Vector3();
  const tmpToCam = new THREE.Vector3();

  function projectAnchors() {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    const out = {} as Record<DiagnosticZoneId, ProjectedAnchor>;

    for (const spec of DIAGNOSTIC_ZONES) {
      const z = zones.get(spec.id);
      if (!z) {
        out[spec.id] = { x: 0, y: 0, visible: false, facingCamera: false };
        continue;
      }
      tmpWorld.copy(z.anchorLocal);
      z.mesh.localToWorld(tmpWorld);
      tmpProj.copy(tmpWorld).project(camera);

      tmpToCam.subVectors(camera.position, tmpWorld).normalize();
      const facing = tmpToCam.dot(z.normalDirLocal) > -0.25;
      const inBounds =
        tmpProj.z > -1 &&
        tmpProj.z < 1 &&
        tmpProj.x >= -1.05 &&
        tmpProj.x <= 1.05 &&
        tmpProj.y >= -1.05 &&
        tmpProj.y <= 1.05;

      out[spec.id] = {
        x: (tmpProj.x * 0.5 + 0.5) * w,
        y: (-tmpProj.y * 0.5 + 0.5) * h,
        visible: inBounds,
        facingCamera: facing,
      };
    }
    callbacks.onAnchorsProjected(out);
  }

  function tick(nowMs: number) {
    if (disposed || paused) return;
    rafId = requestAnimationFrame(tick);

    const timeSec = nowMs * 0.001;

    // Smooth camera preset glide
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
    controls.update();

    // Update LiDAR sweeping beam
    let currentScanZ = vehicleMaxZ + 1;
    let isScanning = false;
    if (scanPhase === 'scanning') {
      isScanning = true;
      const elapsed = nowMs - scanStartMs;
      scanProgress = Math.min(1, elapsed / SCAN_DURATION_MS);
      currentScanZ = THREE.MathUtils.lerp(vehicleMaxZ, vehicleMinZ, scanProgress);

      scanPlane.position.z = currentScanZ;
      scanBeam.position.z = currentScanZ;
      const edgeFade = Math.sin(scanProgress * Math.PI);
      scanMat.uniforms.uIntensity.value = Math.max(0.25, edgeFade);
      scanMat.uniforms.uTime.value = timeSec;
      scanBeamMat.opacity = Math.max(0.2, edgeFade * 0.85);

      let newlyLocked = false;
      for (const z of zones.values()) {
        if (!z.locked && scanProgress >= z.spec.scanLockAt) {
          z.locked = true;
          newlyLocked = true;
        }
      }

      if (newlyLocked || nowMs - lastScanReportMs > 90) {
        lastScanReportMs = nowMs;
        callbacks.onScanProgress('scanning', scanProgress, makeLockedMap());
      }

      if (scanProgress >= 1) {
        scanPhase = 'locked';
        scanPlane.visible = false;
        scanBeam.visible = false;
        for (const z of zones.values()) z.locked = true;
        callbacks.onScanProgress('locked', 1, makeLockedMap());
      }
    }

    // Update panel holographic topographic laser glow states
    const activeFocus = selectedZone ?? externalHoverZone ?? hoveredZone;
    for (const z of zones.values()) {
      const isActive = activeFocus === z.spec.id;
      const isAnyFocused = activeFocus !== null;
      const baseOpacity = z.locked ? (xrayMode ? 0.56 : 0.34) : 0.08;
      const targetFresnel = isActive ? 0.92 : isAnyFocused ? baseOpacity * 0.32 : baseOpacity;
      const targetGrid = isActive ? 1.0 : isAnyFocused ? 0.22 : z.locked ? (xrayMode ? 0.65 : 0.58) : 0.15;
      const targetWire = xrayMode ? (isActive ? 0.62 : z.locked ? 0.3 : 0.08) : 0.0;

      z.fresnelMat.uniforms.uOpacity.value = THREE.MathUtils.lerp(
        z.fresnelMat.uniforms.uOpacity.value,
        targetFresnel,
        0.14
      );
      z.fresnelMat.uniforms.uGridStrength.value = THREE.MathUtils.lerp(
        z.fresnelMat.uniforms.uGridStrength.value,
        targetGrid,
        0.14
      );
      z.fresnelMat.uniforms.uTime.value = timeSec;
      z.fresnelMat.uniforms.uScanZ.value = currentScanZ;
      z.fresnelMat.uniforms.uScanning.value = isScanning ? 1.0 : 0.0;

      z.wireMat.opacity = THREE.MathUtils.lerp(z.wireMat.opacity, targetWire, 0.14);
    }

    // Pulse ADAS radar cone when active or during scan
    if (adasConeMat && adasConeGroup) {
      const adasActive = activeFocus === 'adas' || (isScanning && scanProgress > 0.1 && scanProgress < 0.45);
      const pulse = 0.55 + 0.45 * Math.sin(timeSec * 5.2);
      const targetCone = adasActive ? 0.48 * pulse : xrayMode ? 0.22 * pulse : 0.08 * pulse;
      adasConeMat.opacity = THREE.MathUtils.lerp(adasConeMat.opacity, targetCone, 0.12);
    }

    renderer.render(scene, camera);
    projectAnchors();
  }

  rafId = requestAnimationFrame(tick);

  return {
    focusZone,
    setExternalHover,
    triggerScan,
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
      podiumTex.dispose();
      contactShadowTex.dispose();
      envRT.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
