/**
 * AutoQuote AU — Origigi-Grade Photorealistic Studio PBR 3D Damaged RHD Ute Engine
 *
 * Dynamically imported ONLY when the user activates 3D mode (or after idle opt-in),
 * keeping 0 KB of Three.js in the initial 40.3 KB SSR / LCP critical bundle.
 *
 * Ports the studio photorealism architecture from ORIGIGI 3D Studio:
 *   - PMREMGenerator + RoomEnvironment with overhead softbox planes + Signal Amber rim strip
 *   - RectAreaLight overhead studio key (auto-disabled on software WebGL renderers)
 *   - PCFSoftShadowMap key DirectionalLight + radial ground contact shadow texture
 *   - Procedural Canvas PBR scuff/primer/scratch maps for crushed front bumper & R/H guard
 *   - Crisp Victorian RHD licence plate texture (`VIC-AQ88`)
 *   - Volumetric diagnostic laser scan curtain firing `onZoneScanned(zoneId)` in real time
 */

export type ZoneId = 'bumper' | 'guard' | 'adas' | 'rail';

export interface DamagedUte3DHandle {
  focusZone: (zoneId: ZoneId) => void;
  setActiveZone: (zoneId: ZoneId) => void;
  triggerScanSweep: () => void;
  dispose: () => void;
}

export interface MountDamagedUteOptions {
  container: HTMLElement;
  canvas: HTMLCanvasElement;
  initialZone: ZoneId;
  onZoneSelected: (zoneId: ZoneId) => void;
  onZoneScanned?: (zoneId: ZoneId) => void;
  onScanComplete?: () => void;
  onModelSource?: (source: 'glb' | 'procedural-pbr') => void;
}

function createScuffMaps(THREE: typeof import('three')) {
  const size = 512;

  // Albedo map: charcoal metallic paint with exposed grey primer & directional impact scratches
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const ctx = colCanvas.getContext('2d')!;
  ctx.fillStyle = '#333d4b';
  ctx.fillRect(0, 0, size, size);

  // Subtle metallic flake
  for (let i = 0; i < 4500; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 19341.123) % 1;
    const px = Math.abs(x) * size;
    const py = Math.abs(y) * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.12)';
    ctx.fillRect(px, py, 1.5, 1.5);
  }

  // Impact scrape core (primer + bare alloy streaks)
  const impactGrad = ctx.createRadialGradient(size * 0.56, size * 0.52, 12, size * 0.56, size * 0.52, 165);
  impactGrad.addColorStop(0, 'rgba(162, 169, 178, 0.72)');
  impactGrad.addColorStop(0.35, 'rgba(92, 99, 110, 0.55)');
  impactGrad.addColorStop(0.7, 'rgba(30, 35, 42, 0.35)');
  impactGrad.addColorStop(1, 'rgba(51, 61, 75, 0)');
  ctx.fillStyle = impactGrad;
  ctx.fillRect(0, 0, size, size);

  // Directional collision scuff streaks
  for (let i = 0; i < 65; i++) {
    const y = 130 + ((i * 17) % 240);
    const xStart = 90 + ((i * 29) % 140);
    const len = 80 + ((i * 43) % 190);
    ctx.strokeStyle =
      i % 4 === 0
        ? 'rgba(226, 232, 240, 0.52)'
        : i % 3 === 0
          ? 'rgba(239, 68, 68, 0.16)'
          : 'rgba(15, 23, 42, 0.58)';
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.1;
    ctx.beginPath();
    ctx.moveTo(xStart, y);
    ctx.lineTo(xStart + len, y + ((i % 7) - 3) * 3.5);
    ctx.stroke();
  }

  // Roughness map: matte inside scuff (bright = rough), glossy clearcoat outside (dark = smooth)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#383838'; // glossy surrounding paint
  rctx.fillRect(0, 0, size, size);
  const rGrad = rctx.createRadialGradient(size * 0.56, size * 0.52, 16, size * 0.56, size * 0.52, 180);
  rGrad.addColorStop(0, '#e6e6e6'); // exposed matte scrape
  rGrad.addColorStop(0.5, '#b8b8b8');
  rGrad.addColorStop(1, '#383838');
  rctx.fillStyle = rGrad;
  rctx.fillRect(0, 0, size, size);

  // Bump map: micro-creases & gouges
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 65; i++) {
    const y = 130 + ((i * 17) % 240);
    const xStart = 90 + ((i * 29) % 140);
    const len = 80 + ((i * 43) % 190);
    bctx.strokeStyle = i % 2 === 0 ? '#2b2b2b' : '#b8b8b8';
    bctx.lineWidth = i % 5 === 0 ? 2.8 : 1.3;
    bctx.beginPath();
    bctx.moveTo(xStart, y);
    bctx.lineTo(xStart + len, y + ((i % 7) - 3) * 3.5);
    bctx.stroke();
  }

  const albedo = new THREE.CanvasTexture(colCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);

  return { albedo, roughnessMap, bumpMap };
}

function createVicPlateTexture(THREE: typeof import('three')) {
  const w = 512;
  const h = 160;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, w - 12, h - 12);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 82px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('VIC · AQ88', w / 2, h * 0.48);

  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 20px Inter, Arial, sans-serif';
  ctx.fillText('VICTORIA  —  RHD ASSESSMENT', w / 2, h * 0.84);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createTyreTreadBump(THREE: typeof import('three')) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#707070';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#202020';
  for (let y = 0; y < 256; y += 22) {
    ctx.fillRect(0, y, 256, 6);
    ctx.fillRect((y * 2) % 256, y, 10, 22);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

function createContactShadowTexture(THREE: typeof import('three')) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 24, size / 2, size / 2, size * 0.49);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
  grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.65)');
  grad.addColorStop(0.75, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

function createStudioGridTexture(THREE: typeof import('three')) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  const step = 64;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

export async function mountDamagedUte3D(
  options: MountDamagedUteOptions
): Promise<DamagedUte3DHandle> {
  const { container, canvas, initialZone, onZoneSelected, onZoneScanned, onScanComplete, onModelSource } = options;

  const [THREE, orbitMod, envMod, rectMod, roundedMod, gltfMod, dracoMod] = await Promise.all([
    import('three'),
    import('three/examples/jsm/controls/OrbitControls.js'),
    import('three/examples/jsm/environments/RoomEnvironment.js'),
    import('three/examples/jsm/lights/RectAreaLightUniformsLib.js'),
    import('three/examples/jsm/geometries/RoundedBoxGeometry.js'),
    import('three/examples/jsm/loaders/GLTFLoader.js'),
    import('three/examples/jsm/loaders/DRACOLoader.js'),
  ]);

  const { OrbitControls } = orbitMod;
  const { RoomEnvironment } = envMod;
  const { RectAreaLightUniformsLib } = rectMod;
  const { RoundedBoxGeometry } = roundedMod;
  const { GLTFLoader } = gltfMod;
  const { DRACOLoader } = dracoMod;

  const width = Math.max(280, container.clientWidth);
  const height = Math.max(280, container.clientHeight);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });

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

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);
  renderer.setSize(width, height, false);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 60);
  camera.position.set(-4.1, 1.78, 4.9);

  // Origigi-style HDRI PMREM Studio Softbox Environment
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();

  const softboxTopA = new THREE.Mesh(
    new THREE.PlaneGeometry(7.5, 2.4),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.45, 1.55), side: THREE.DoubleSide })
  );
  softboxTopA.position.set(1.6, 5.4, 1.4);
  softboxTopA.rotation.x = Math.PI / 2;
  envScene.add(softboxTopA);

  const softboxTopB = new THREE.Mesh(
    new THREE.PlaneGeometry(7.0, 2.0),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.05, 1.15, 1.35), side: THREE.DoubleSide })
  );
  softboxTopB.position.set(-2.4, 5.0, -1.6);
  softboxTopB.rotation.x = Math.PI / 2;
  envScene.add(softboxTopB);

  const amberRimStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(1.2, 5.8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.12, 0.25), side: THREE.DoubleSide })
  );
  amberRimStrip.position.set(-5.2, 2.1, -2.8);
  amberRimStrip.lookAt(0, 0.9, 0);
  envScene.add(amberRimStrip);

  const coolFillStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(1.8, 4.6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.62, 1.15), side: THREE.DoubleSide })
  );
  coolFillStrip.position.set(5.4, 2.2, 2.2);
  coolFillStrip.lookAt(0, 0.8, 0);
  envScene.add(coolFillStrip);

  const envRT = pmrem.fromScene(envScene, 0.025);
  scene.environment = envRT.texture;
  envScene.dispose();
  pmrem.dispose();

  // Studio Lights (strong overhead cyclorama fill so metallic paint reads crisply even on software WebGL)
  scene.add(new THREE.HemisphereLight('#e6eefc', '#182030', 1.45));

  const keyLight = new THREE.DirectionalLight('#fffaf2', 2.4);
  keyLight.position.set(4.5, 7.2, 5.2);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 18;
    keyLight.shadow.camera.left = -3.8;
    keyLight.shadow.camera.right = 3.8;
    keyLight.shadow.camera.top = 3.8;
    keyLight.shadow.camera.bottom = -3.8;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const frontFill = new THREE.DirectionalLight('#cbd5e1', 1.15);
  frontFill.position.set(-2.2, 2.2, 6.0);
  scene.add(frontFill);

  const amberRim = new THREE.DirectionalLight('#f59e0b', 1.65);
  amberRim.position.set(-4.8, 2.8, 3.2);
  scene.add(amberRim);

  const crimsonBounce = new THREE.DirectionalLight('#ef4444', 0.58);
  crimsonBounce.position.set(-1.8, 0.8, 3.8);
  scene.add(crimsonBounce);

  if (!isSoftwareGl) {
    RectAreaLightUniformsLib.init();
    const overheadSoftbox = new THREE.RectAreaLight('#f8fafc', 2.4, 5.2, 2.4);
    overheadSoftbox.position.set(-0.6, 4.6, 0.8);
    overheadSoftbox.lookAt(0, 0.7, 0);
    scene.add(overheadSoftbox);
  }

  // Procedural PBR Textures
  const scuffMaps = createScuffMaps(THREE);
  const plateTex = createVicPlateTexture(THREE);
  const treadBump = createTyreTreadBump(THREE);
  const contactShadowTex = createContactShadowTexture(THREE);
  const studioGridTex = createStudioGridTexture(THREE);

  // Seamless dark contact shadow + subtle perspective laser grid fading into #050608
  const contactPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.5, 6.2),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
  );
  contactPlane.rotation.x = -Math.PI / 2;
  contactPlane.position.set(0, 0.002, 0.02);
  scene.add(contactPlane);

  const gridFloor = new THREE.Mesh(
    new THREE.CircleGeometry(5.8, 64),
    new THREE.MeshBasicMaterial({
      map: studioGridTex,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    })
  );
  gridFloor.rotation.x = -Math.PI / 2;
  gridFloor.position.y = 0.001;
  scene.add(gridFloor);

  // Subtle studio cyclorama horizon sheen behind the vehicle
  const cycloramaDisc = new THREE.Mesh(
    new THREE.CircleGeometry(4.4, 48),
    new THREE.MeshBasicMaterial({
      color: 0x131b29,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
  );
  cycloramaDisc.rotation.x = -Math.PI / 2;
  cycloramaDisc.position.y = 0.0;
  scene.add(cycloramaDisc);

  const floorShadowReceiver = new THREE.Mesh(
    new THREE.CircleGeometry(5.6, 48),
    new THREE.ShadowMaterial({ opacity: 0.42 })
  );
  floorShadowReceiver.rotation.x = -Math.PI / 2;
  floorShadowReceiver.receiveShadow = !isSoftwareGl;
  scene.add(floorShadowReceiver);

  // Volumetric Diagnostic Laser Scan Curtain
  const scanGroup = new THREE.Group();
  const scanCurtainMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const scanCurtain = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 2.05), scanCurtainMat);
  scanCurtain.position.set(0, 1.02, 0);
  scanGroup.add(scanCurtain);

  const scanFloorLineMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const scanFloorLine = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.015, 0.03), scanFloorLineMat);
  scanFloorLine.position.set(0, 0.015, 0);
  scanGroup.add(scanFloorLine);
  scanGroup.position.z = 2.65;
  scene.add(scanGroup);

  const uteGroup = new THREE.Group();
  scene.add(uteGroup);

  const buildPbrFordRanger = () => {
    const clearcoatPaint = new THREE.MeshPhysicalMaterial({
      color: 0x2f3744,
      metalness: 0.86,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.35,
    });

    const damagedScuffMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: scuffMaps.albedo,
      roughnessMap: scuffMaps.roughnessMap,
      bumpMap: scuffMaps.bumpMap,
      bumpScale: 0.025,
      metalness: 0.48,
      roughness: 0.68,
      clearcoat: 0.12,
      clearcoatRoughness: 0.62,
      envMapIntensity: 0.85,
    });

    const darkCladding = new THREE.MeshStandardMaterial({
      color: 0x12161f,
      metalness: 0.22,
      roughness: 0.72,
    });

    const alloyMat = new THREE.MeshStandardMaterial({
      color: 0xb6c2d1,
      metalness: 0.94,
      roughness: 0.16,
      envMapIntensity: 1.5,
    });

    const caliperRed = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      metalness: 0.35,
      roughness: 0.35,
    });

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x070b12,
      metalness: 0.92,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.6,
    });

    const ledWhite = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const drlAmber = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const tailRed = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const plateMat = new THREE.MeshStandardMaterial({
      map: plateTex,
      roughness: 0.32,
      metalness: 0.25,
    });

    const markShadow = (m: InstanceType<typeof THREE.Mesh>) => {
      if (!isSoftwareGl) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
      return m;
    };

    // 1. Ladder Frame Chassis & Sump Guard
    const chassis = markShadow(
      new THREE.Mesh(new RoundedBoxGeometry(1.66, 0.2, 4.46, 2, 0.04), darkCladding)
    );
    chassis.position.set(0, 0.38, -0.02);
    uteGroup.add(chassis);

    const skidPlate = new THREE.Mesh(new RoundedBoxGeometry(0.96, 0.08, 0.42, 2, 0.02), alloyMat);
    skidPlate.position.set(0, 0.38, 2.16);
    skidPlate.rotation.x = 0.28;
    uteGroup.add(skidPlate);

    // 2. Sculpted Main Body Beltline (RoundedBox for silky studio specular edges!)
    const lowerBody = markShadow(
      new THREE.Mesh(new RoundedBoxGeometry(1.86, 0.52, 4.44, 4, 0.075), clearcoatPaint)
    );
    lowerBody.position.set(0, 0.74, -0.05);
    uteGroup.add(lowerBody);

    // Subtle door panel seam hairlines
    [-0.932, 0.932].forEach((sx) => {
      [0.86, -0.1, -0.82].forEach((sz) => {
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.42, 0.012), darkCladding);
        seam.position.set(sx, 0.78, sz);
        uteGroup.add(seam);
      });
      // Door handles
      [0.34, -0.45].forEach((hz) => {
        const handle = new THREE.Mesh(new RoundedBoxGeometry(0.04, 0.045, 0.16, 2, 0.015), alloyMat);
        handle.position.set(sx * 1.015, 0.93, hz);
        uteGroup.add(handle);
      });
    });

    // 3. Sculpted Hood / Bonnet with Power Dome
    const bonnetGeo = new THREE.BoxGeometry(1.78, 0.17, 1.38, 12, 2, 10);
    const bPos = bonnetGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const vx = bPos.getX(i);
      const vy = bPos.getY(i);
      const vz = bPos.getZ(i);
      if (vy > 0) {
        const rake = Math.max(0, vz + 0.69) * -0.068;
        const dome = Math.max(0, 1 - Math.pow(vx / 0.52, 2)) * 0.036;
        const edgeDrop = Math.pow(Math.abs(vx) / 0.89, 3) * -0.032;
        bPos.setY(i, vy + rake + dome + edgeDrop);
      }
    }
    bonnetGeo.computeVertexNormals();
    const bonnet = markShadow(new THREE.Mesh(bonnetGeo, clearcoatPaint));
    bonnet.position.set(0, 1.02, 1.48);
    uteGroup.add(bonnet);

    // 4. Dual-Cab Cabin Extrusion (Bevelled Ford Ranger PX3 roofline)
    const cabShape = new THREE.Shape();
    cabShape.moveTo(-0.88, 0);
    cabShape.lineTo(1.06, 0);
    cabShape.lineTo(0.6, 0.68);
    cabShape.lineTo(-0.8, 0.68);
    cabShape.closePath();

    const cabGeo = new THREE.ExtrudeGeometry(cabShape, {
      depth: 1.62,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 3,
    });
    cabGeo.center();
    const cabin = markShadow(new THREE.Mesh(cabGeo, clearcoatPaint));
    cabin.rotation.y = Math.PI / 2;
    cabin.position.set(0, 1.32, 0.14);
    uteGroup.add(cabin);

    // Roof rails
    [-0.64, 0.64].forEach((rx) => {
      const rail = new THREE.Mesh(new RoundedBoxGeometry(0.045, 0.045, 1.28, 2, 0.015), darkCladding);
      rail.position.set(rx, 1.72, 0.02);
      uteGroup.add(rail);
    });

    // 5. Windscreen & Flush Side Glass
    const windscreen = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.58, 0.045, 2, 0.018), glassMat);
    windscreen.position.set(0, 1.32, 0.96);
    windscreen.rotation.x = -0.58;
    uteGroup.add(windscreen);

    const rearGlass = new THREE.Mesh(new RoundedBoxGeometry(1.52, 0.44, 0.04, 2, 0.015), glassMat);
    rearGlass.position.set(0, 1.34, -0.78);
    uteGroup.add(rearGlass);

    const sideGlass = new THREE.Mesh(new RoundedBoxGeometry(1.78, 0.43, 1.48, 2, 0.03), glassMat);
    sideGlass.position.set(0, 1.34, 0.07);
    uteGroup.add(sideGlass);

    // RHD Steering Wheel & Dash Pod (Australia driver right side = X < 0 facing +Z)
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 8, 20), darkCladding);
    wheel.position.set(-0.42, 1.18, 0.58);
    wheel.rotation.x = 0.35;
    uteGroup.add(wheel);

    // 6. Rear Tub, Liner, Tailgate & Sports Rollbar
    [-0.86, 0.86].forEach((tx) => {
      const side = markShadow(new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.46, 1.5, 3, 0.04), clearcoatPaint));
      side.position.set(tx, 1.01, -1.5);
      uteGroup.add(side);
    });
    const tailgate = markShadow(new THREE.Mesh(new RoundedBoxGeometry(1.86, 0.48, 0.14, 3, 0.04), clearcoatPaint));
    tailgate.position.set(0, 0.99, -2.21);
    uteGroup.add(tailgate);

    const tubFloor = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.1, 1.44), darkCladding);
    tubFloor.position.set(0, 0.84, -1.5);
    uteGroup.add(tubFloor);

    // Flush Dual-Cab Sports Sailplane / Rollbar (seated cleanly inside tub rails, behind cabin roof)
    const barCross = markShadow(new THREE.Mesh(new RoundedBoxGeometry(1.52, 0.075, 0.075, 2, 0.025), darkCladding));
    barCross.position.set(0, 1.56, -0.92);
    uteGroup.add(barCross);
    [-0.73, 0.73].forEach((bx) => {
      const pillar = new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.44, 0.08, 2, 0.02), darkCladding);
      pillar.position.set(bx, 1.34, -0.92);
      uteGroup.add(pillar);
      const brace = new THREE.Mesh(new RoundedBoxGeometry(0.065, 0.065, 0.68, 2, 0.02), darkCladding);
      brace.position.set(bx, 1.36, -1.24);
      brace.rotation.x = 0.42;
      uteGroup.add(brace);
    });

    // 7. Signature Ford Ranger PX3 Grille + Twin Bars + C-Clamp LED Headlights
    const grille = new THREE.Mesh(new RoundedBoxGeometry(1.22, 0.36, 0.12, 2, 0.02), darkCladding);
    grille.position.set(0, 0.8, 2.19);
    uteGroup.add(grille);

    [0.84, 0.74].forEach((by) => {
      const bar = new THREE.Mesh(new RoundedBoxGeometry(1.16, 0.042, 0.14, 2, 0.01), alloyMat);
      bar.position.set(0, by, 2.2);
      uteGroup.add(bar);
    });

    [-0.74, 0.74].forEach((hx) => {
      const housing = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.22, 0.14, 2, 0.025), darkCladding);
      housing.position.set(hx, 0.82, 2.18);
      uteGroup.add(housing);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.05), ledWhite);
      lens.position.set(hx, 0.84, 2.23);
      uteGroup.add(lens);
      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.035, 0.06), drlAmber);
      drl.position.set(hx, 0.74, 2.23);
      uteGroup.add(drl);
      const tail = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.34, 0.08, 2, 0.02), tailRed);
      tail.position.set(hx * 1.14, 0.9, -2.26);
      uteGroup.add(tail);
    });

    // Crisp Victorian Licence Plates (VIC · AQ88)
    const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.14), plateMat);
    frontPlate.position.set(0, 0.56, 2.38);
    uteGroup.add(frontPlate);
    const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.14), plateMat);
    rearPlate.position.set(0, 0.82, -2.29);
    rearPlate.rotation.y = Math.PI;
    uteGroup.add(rearPlate);

    // 8. Wing Mirrors & Side Steps
    [-1.02, 1.02].forEach((mx) => {
      const mirror = markShadow(new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.13, 0.12, 2, 0.03), darkCladding));
      mirror.position.set(mx, 1.2, 0.72);
      uteGroup.add(mirror);
      const step = new THREE.Mesh(new RoundedBoxGeometry(0.17, 0.055, 1.88, 2, 0.015), darkCladding);
      step.position.set(mx * 0.91, 0.34, 0.04);
      uteGroup.add(step);
    });

    // 9. REAL VERTEX-DEFORMED & SCUFFED DAMAGED FRONT BUMPER (`Panel_FrontBumper`)
    const bumperGeo = new THREE.BoxGeometry(1.94, 0.36, 0.36, 18, 6, 4);
    const bmPos = bumperGeo.attributes.position;
    for (let i = 0; i < bmPos.count; i++) {
      const vx = bmPos.getX(i);
      const vy = bmPos.getY(i);
      const vz = bmPos.getZ(i);
      if (vx < -0.22 && vz > 0) {
        const impact = Math.exp(-Math.pow((vx + 0.72) * 2.1, 2));
        bmPos.setZ(i, vz - 0.155 * impact);
        bmPos.setY(i, vy - 0.048 * impact);
      }
    }
    bumperGeo.computeVertexNormals();
    const bumperMesh = markShadow(new THREE.Mesh(bumperGeo, damagedScuffMat));
    bumperMesh.name = 'Panel_FrontBumper';
    bumperMesh.position.set(0, 0.51, 2.2);
    uteGroup.add(bumperMesh);

    // 10. REAL VERTEX-CREASED & SCUFFED R/H FRONT GUARD (`Panel_RH_Guard`)
    const guardGeo = new THREE.BoxGeometry(0.18, 0.54, 1.18, 6, 10, 14);
    const gPos = guardGeo.attributes.position;
    for (let i = 0; i < gPos.count; i++) {
      const vx = gPos.getX(i);
      const vy = gPos.getY(i);
      const vz = gPos.getZ(i);
      if (vx < 0 && vz > -0.22) {
        const dent = 0.105 * Math.exp(-(vz * vz) * 4.2 - Math.pow((vy - 0.03) * 3.0, 2));
        gPos.setX(i, vx + dent);
      }
    }
    guardGeo.computeVertexNormals();
    const guardMesh = markShadow(new THREE.Mesh(guardGeo, damagedScuffMat));
    guardMesh.name = 'Panel_RH_Guard';
    guardMesh.position.set(-0.9, 0.79, 1.54);
    uteGroup.add(guardMesh);

    // 11. 4x4 Wheels + Machined 6-Spoke Alloy Rims + Brake Discs & Red Calipers
    const tireGeo = new THREE.CylinderGeometry(0.41, 0.41, 0.29, 32);
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x0d1016,
      roughness: 0.88,
      bumpMap: treadBump,
      bumpScale: 0.02,
    });
    const rotorGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.04, 24);
    const rotorMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.9, roughness: 0.28 });

    const wheelCoords: [number, number, number][] = [
      [-0.92, 0.41, 1.48],
      [0.92, 0.41, 1.48],
      [-0.92, 0.41, -1.44],
      [0.92, 0.41, -1.44],
    ];
    wheelCoords.forEach(([x, y, z]) => {
      const wGroup = new THREE.Group();
      wGroup.position.set(x, y, z);

      const tire = markShadow(new THREE.Mesh(tireGeo, tireMat));
      tire.rotation.z = Math.PI / 2;
      wGroup.add(tire);

      const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 10, 24), alloyMat);
      rimRing.rotation.y = Math.PI / 2;
      rimRing.position.x = x < 0 ? -0.14 : 0.14;
      wGroup.add(rimRing);

      // 6 machined spokes
      for (let s = 0; s < 6; s++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.46, 0.048), alloyMat);
        spoke.rotation.x = (s * Math.PI) / 3;
        spoke.position.x = x < 0 ? -0.13 : 0.13;
        wGroup.add(spoke);
      }

      const rotor = new THREE.Mesh(rotorGeo, rotorMat);
      rotor.rotation.z = Math.PI / 2;
      rotor.position.x = x < 0 ? -0.06 : 0.06;
      wGroup.add(rotor);

      const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.1), caliperRed);
      caliper.position.set(x < 0 ? -0.07 : 0.07, 0.06, -0.12);
      wGroup.add(caliper);

      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.058, 10, 22, Math.PI), darkCladding);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(x < 0 ? -0.03 : 0.03, 0.03, 0);
      wGroup.add(arch);

      uteGroup.add(wGroup);
    });
  };

  // Attempt optional external Draco-compressed .glb first, fallback cleanly to Origigi-grade PBR Ranger
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://www.gstatic.com/draco/v1/decoders/');
  loader.setDRACOLoader(draco);

  let loadedExternal = false;
  try {
    const headRes = await fetch('/models/ranger_damaged_rhd.opt.glb', { method: 'HEAD' });
    if (headRes.ok && (headRes.headers.get('content-type') || '').includes('model')) {
      await new Promise<void>((resolve, reject) => {
        loader.load(
          '/models/ranger_damaged_rhd.opt.glb',
          (gltf) => {
            uteGroup.add(gltf.scene);
            loadedExternal = true;
            resolve();
          },
          undefined,
          reject
        );
      });
    }
  } catch {
    // Graceful procedural PBR fallback
  }

  if (loadedExternal) {
    onModelSource?.('glb');
  } else {
    buildPbrFordRanger();
    onModelSource?.('procedural-pbr');
  }

  // 4 Honest 3-Zone Wireframe Overlays + Pulsing Beacons
  const makeOverlay = (
    geo: import('three').BoxGeometry | import('three').TorusGeometry,
    pos: [number, number, number],
    hex: number
  ) => {
    const mat = new THREE.MeshBasicMaterial({
      color: hex,
      wireframe: true,
      transparent: true,
      opacity: 0.4,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    uteGroup.add(mesh);
    return mesh;
  };

  const zoneMeshes: Record<ZoneId, InstanceType<typeof THREE.Mesh>> = {
    bumper: makeOverlay(new THREE.BoxGeometry(2.0, 0.44, 0.42, 8, 3, 2), [0, 0.52, 2.25], 0xef4444),
    guard: makeOverlay(new THREE.BoxGeometry(0.28, 0.6, 1.24, 2, 4, 8), [-0.92, 0.8, 1.54], 0xf59e0b),
    adas: makeOverlay(new THREE.TorusGeometry(0.22, 0.025, 10, 24), [-0.46, 0.64, 2.34], 0xf59e0b),
    rail: makeOverlay(new THREE.BoxGeometry(0.2, 0.16, 2.2, 2, 2, 10), [-0.9, 0.36, 0.04], 0x10b981),
  };

  // Concentric ADAS warning ring
  const adasInner = new THREE.Mesh(
    new THREE.TorusGeometry(0.11, 0.015, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.65 })
  );
  adasInner.position.set(-0.46, 0.64, 2.35);
  uteGroup.add(adasInner);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.065;
  controls.enablePan = false;
  controls.minDistance = 3.1;
  controls.maxDistance = 7.4;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.target.set(0, 0.72, 0.12);

  const camTargets: Record<ZoneId, { pos: InstanceType<typeof THREE.Vector3>; look: InstanceType<typeof THREE.Vector3> }> = {
    bumper: { pos: new THREE.Vector3(-2.3, 1.38, 4.35), look: new THREE.Vector3(-0.08, 0.56, 1.82) },
    guard: { pos: new THREE.Vector3(-3.8, 1.48, 3.0), look: new THREE.Vector3(-0.72, 0.76, 1.35) },
    adas: { pos: new THREE.Vector3(-1.85, 1.2, 4.05), look: new THREE.Vector3(-0.4, 0.62, 2.15) },
    rail: { pos: new THREE.Vector3(-4.25, 1.48, 0.6), look: new THREE.Vector3(-0.55, 0.46, 0.05) },
  };

  let currentZone: ZoneId = initialZone;
  const desiredCamPos = camera.position.clone();
  const desiredLook = controls.target.clone();
  let isAutoMoving = false;
  let scanActive = false;
  let scanZ = 2.65;
  const firedZones = new Set<ZoneId>();

  const focusZone = (zoneId: ZoneId) => {
    currentZone = zoneId;
    const cfg = camTargets[zoneId];
    if (!cfg) return;
    desiredCamPos.copy(cfg.pos);
    desiredLook.copy(cfg.look);
    isAutoMoving = true;
  };

  const triggerScanSweep = () => {
    scanActive = true;
    scanZ = 2.65;
    firedZones.clear();
  };

  controls.addEventListener('start', () => {
    isAutoMoving = false;
  });

  // Bidirectional raycaster
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downX = 0;
  let downY = 0;

  const onPointerDown = (e: PointerEvent) => {
    downX = e.clientX;
    downY = e.clientY;
  };
  const onPointerUp = (e: PointerEvent) => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const entries = Object.entries(zoneMeshes) as [ZoneId, InstanceType<typeof THREE.Mesh>][];
    const hits = raycaster.intersectObjects(entries.map(([, m]) => m));
    if (hits.length > 0) {
      const hit = entries.find(([, m]) => m === hits[0].object);
      if (hit) {
        currentZone = hit[0];
        focusZone(hit[0]);
        onZoneSelected(hit[0]);
      }
    }
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);

  const ro = new ResizeObserver(() => {
    const w = Math.max(280, container.clientWidth);
    const h = Math.max(280, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  });
  ro.observe(container);

  const clock = new THREE.Clock();
  let rafId = 0;
  let disposed = false;

  const animate = () => {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.getElapsedTime();

    (Object.entries(zoneMeshes) as [ZoneId, InstanceType<typeof THREE.Mesh>][]).forEach(([id, mesh]) => {
      const mat = mesh.material as InstanceType<typeof THREE.MeshBasicMaterial>;
      const isSel = id === currentZone;
      mat.opacity = isSel ? 0.62 + Math.sin(t * 5.2) * 0.24 : 0.14;
      const s = isSel ? 1.03 : 1.0;
      mesh.scale.set(s, s, s);
    });
    adasInner.rotation.z = t * 1.6;
    adasInner.scale.setScalar(currentZone === 'adas' ? 1.15 + Math.sin(t * 6) * 0.12 : 0.9);

    if (scanActive) {
      scanZ -= dt * 1.65;
      scanGroup.position.z = scanZ;
      const norm = (2.65 - scanZ) / 5.1;
      const fade = Math.sin(Math.min(1, Math.max(0, norm)) * Math.PI);
      scanCurtainMat.opacity = fade * 0.16;
      scanFloorLineMat.opacity = fade * 0.85;

      // Fire real-time zone diagnosis hooks as the laser crosses physical body panels
      if (scanZ <= 2.3 && !firedZones.has('bumper')) {
        firedZones.add('bumper');
        currentZone = 'bumper';
        onZoneScanned?.('bumper');
      } else if (scanZ <= 1.85 && !firedZones.has('adas')) {
        firedZones.add('adas');
        currentZone = 'adas';
        onZoneScanned?.('adas');
      } else if (scanZ <= 1.4 && !firedZones.has('guard')) {
        firedZones.add('guard');
        currentZone = 'guard';
        onZoneScanned?.('guard');
      } else if (scanZ <= 0.25 && !firedZones.has('rail')) {
        firedZones.add('rail');
        currentZone = 'rail';
        onZoneScanned?.('rail');
      }

      if (scanZ < -2.45) {
        scanActive = false;
        scanCurtainMat.opacity = 0;
        scanFloorLineMat.opacity = 0;
        onScanComplete?.();
      }
    }

    if (isAutoMoving) {
      camera.position.lerp(desiredCamPos, 0.08);
      controls.target.lerp(desiredLook, 0.09);
      if (camera.position.distanceTo(desiredCamPos) < 0.04) {
        isAutoMoving = false;
      }
    }

    controls.update();
    renderer.render(scene, camera);
  };

  animate();
  // Fire an immediate live laser diagnostic sweep on launch!
  triggerScanSweep();

  return {
    focusZone,
    setActiveZone: (z) => {
      currentZone = z;
    },
    triggerScanSweep,
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      draco.dispose();
      scuffMaps.albedo.dispose();
      scuffMaps.roughnessMap.dispose();
      scuffMaps.bumpMap.dispose();
      plateTex.dispose();
      treadBump.dispose();
      contactShadowTex.dispose();
      studioGridTex.dispose();
      envRT.dispose();
      renderer.dispose();
    },
  };
}
