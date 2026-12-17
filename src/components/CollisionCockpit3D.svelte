<script lang="ts">
  import { onDestroy, onMount } from 'svelte';

  type ZoneId = 'bumper' | 'guard' | 'adas' | 'rail';
  type DocTabId = 'estimate' | 'capricorn' | 'invoice';

  interface Props {
    onOpenAuth: (tab: 'trial' | 'key' | 'buy' | 'login', planTier?: string) => void;
  }

  let { onOpenAuth }: Props = $props();

  interface QuoteZoneLine {
    zone: ZoneId;
    shortBtn: string;
    dotColor: 'red' | 'amber' | 'green';
    title: string;
    estimateSub: string;
    capricornSub: string;
    invoiceSub: string;
    oemList: string;
    price: string;
    badge: string;
    badgeTone: 'emerald' | 'amber' | 'crimson';
    elapsed: string;
    auditPrompt: string;
  }

  const QUOTE_LINES: QuoteZoneLine[] = [
    {
      zone: 'bumper',
      shortBtn: '1. FR-Bumper (88% Replace)',
      dotColor: 'red',
      title: 'Front Bumper Bar Assy (Replace)',
      estimateSub: 'NTAR R&R 2.4 hrs @ A$110/hr + Clips',
      capricornSub: 'OEM List A$2,850 → NSW/VIC Wrecker A$1,420',
      invoiceSub: 'MPN: EB3B-17757 · 10% GST Included',
      oemList: 'A$2,850.00',
      price: 'A$1,684.00',
      badge: '[✓ SAVED A$1,430]',
      badgeTone: 'emerald',
      elapsed: '00:18 / 88s',
      auditPrompt: 'Visible fracture confirmed — Replace recommended',
    },
    {
      zone: 'guard',
      shortBtn: '2. R/H Guard (54% Repair)',
      dotColor: 'amber',
      title: 'R/H Front Guard Panel (Repair & Paint)',
      estimateSub: 'NTAR Panel 2.2 hrs + Two-Pack Clearcoat 1.6 hrs',
      capricornSub: 'OEM List A$1,240 → VIC Salvage A$680',
      invoiceSub: 'Metallic Charcoal Blend · Booth Allowance',
      oemList: 'A$1,240.00',
      price: 'A$1,098.00',
      badge: '[✓ SAVED A$560]',
      badgeTone: 'emerald',
      elapsed: '00:42 / 88s',
      auditPrompt: 'Crease & scuff localised — Repair vs VIC Salvage compared',
    },
    {
      zone: 'adas',
      shortBtn: '3. ADAS & Backorder Check',
      dotColor: 'amber',
      title: 'ADAS Radar Bracket & Calibration Prompt',
      estimateSub: 'Behind-Bumper Strip-Down Check · Estimator Sign-Off',
      capricornSub: 'Alert: EX CHINA NO ETA → Switched Local VIC Stock',
      invoiceSub: 'Pre- & Post-Scan Certificate Attached',
      oemList: 'A$580.00',
      price: 'A$580.00',
      badge: '[✓ BACKORDER AVOIDED]',
      badgeTone: 'amber',
      elapsed: '01:04 / 88s',
      auditPrompt: 'Hidden zone prompt — Estimator Final Sign-Off required',
    },
    {
      zone: 'rail',
      shortBtn: '4. 65% Write-Off Pass',
      dotColor: 'green',
      title: 'Structural Rail & 65% Write-Off Pre-Audit',
      estimateSub: '0.0% Chassis Deviation · Balance Panels & Sundries',
      capricornSub: 'IAG/NRMA 65% Threshold: PASS (31.4% PAV)',
      invoiceSub: 'Tamper-Proof SHA-256 Audit Stamp · Xero Ready',
      oemList: 'A$4,628.62',
      price: 'A$4,628.62',
      badge: '[✓ INSURER COMPLIANT]',
      badgeTone: 'emerald',
      elapsed: '01:28 / 88s',
      auditPrompt: '0.0% glare error · Under 65% IAG/NRMA write-off ceiling',
    },
  ];

  let activeZone = $state<ZoneId>('bumper');
  let activeDocTab = $state<DocTabId>('estimate');
  let visibleCount = $state<number>(4);
  let isScanning = $state<boolean>(false);

  // Lazy-hydrated 3D WebGL state (0 KB Three.js on initial SSR/LCP paint)
  let mode3d = $state<boolean>(false);
  let loading3d = $state<boolean>(false);
  let error3d = $state<string>('');
  let canvasWrapEl = $state<HTMLDivElement | null>(null);
  let canvasEl = $state<HTMLCanvasElement | null>(null);

  let scanTimer: ReturnType<typeof setInterval> | null = null;
  let focusCameraFn: ((zoneId: ZoneId) => void) | null = null;
  let triggerScanSweepFn: (() => void) | null = null;
  let cleanupThreeFn: (() => void) | null = null;

  const activeLine = $derived(
    QUOTE_LINES.find((l) => l.zone === activeZone) ?? QUOTE_LINES[0]
  );

  function stopAutoScan() {
    if (scanTimer) {
      clearInterval(scanTimer);
      scanTimer = null;
    }
    isScanning = false;
  }

  function selectZone(zoneId: ZoneId) {
    stopAutoScan();
    activeZone = zoneId;
    visibleCount = QUOTE_LINES.length;
    focusCameraFn?.(zoneId);
  }

  function runAutoWriteSequence() {
    stopAutoScan();
    isScanning = true;
    visibleCount = 1;
    activeZone = QUOTE_LINES[0].zone;
    focusCameraFn?.(QUOTE_LINES[0].zone);
    triggerScanSweepFn?.();

    let step = 2;
    scanTimer = setInterval(() => {
      if (step > QUOTE_LINES.length) {
        stopAutoScan();
        return;
      }
      visibleCount = step;
      activeZone = QUOTE_LINES[step - 1].zone;
      focusCameraFn?.(activeZone);
      step++;
    }, 850);
  }

  async function activate3DMode() {
    if (mode3d || loading3d) return;
    loading3d = true;
    error3d = '';
    mode3d = true;

    // Wait a tick for <canvas> to mount
    await new Promise((r) => requestAnimationFrame(() => r(null)));

    if (!canvasWrapEl || !canvasEl) {
      loading3d = false;
      return;
    }

    try {
      const [THREE, orbitMod, gltfMod, dracoMod] = await Promise.all([
        import('three'),
        import('three/examples/jsm/controls/OrbitControls.js'),
        import('three/examples/jsm/loaders/GLTFLoader.js'),
        import('three/examples/jsm/loaders/DRACOLoader.js'),
      ]);

      const { OrbitControls } = orbitMod;
      const { GLTFLoader } = gltfMod;
      const { DRACOLoader } = dracoMod;

      const wrap = canvasWrapEl;
      const canvas = canvasEl;
      const width = Math.max(280, wrap.clientWidth);
      const height = Math.max(280, wrap.clientHeight);

      const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 80);
      camera.position.set(-3.8, 1.65, 4.35);

      const controls = new OrbitControls(camera, canvas);
      controls.enableDamping = true;
      controls.dampingFactor = 0.065;
      controls.enablePan = false;
      controls.minDistance = 3.1;
      controls.maxDistance = 7.4;
      controls.maxPolarAngle = Math.PI * 0.485;
      controls.target.set(0, 0.68, 0.15);

      // Melbourne Spray-Booth Studio Lighting
      scene.add(new THREE.HemisphereLight(0xdbeafe, 0x07090e, 1.35));

      const overheadStrip1 = new THREE.DirectionalLight(0xffffff, 2.35);
      overheadStrip1.position.set(4.5, 8.5, 4.2);
      scene.add(overheadStrip1);

      const overheadStrip2 = new THREE.DirectionalLight(0x93c5fd, 1.15);
      overheadStrip2.position.set(-5.0, 5.0, -3.5);
      scene.add(overheadStrip2);

      const amberRim = new THREE.DirectionalLight(0xf59e0b, 1.25);
      amberRim.position.set(-3.6, 1.8, 3.8);
      scene.add(amberRim);

      // Workshop Precision Floor Grid + Subtle Shadow Plane
      const grid = new THREE.GridHelper(13, 26, 0x1e293b, 0x101622);
      grid.position.y = 0.002;
      scene.add(grid);

      const floorGlow = new THREE.Mesh(
        new THREE.CircleGeometry(3.2, 48),
        new THREE.MeshBasicMaterial({
          color: 0x0f172a,
          transparent: true,
          opacity: 0.45,
        })
      );
      floorGlow.rotation.x = -Math.PI / 2;
      scene.add(floorGlow);

      // Laser Auto-Scan Plane
      const scanPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 1.8),
        new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.0,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      scanPlane.position.set(0, 0.9, 2.5);
      scene.add(scanPlane);

      const uteGroup = new THREE.Group();
      scene.add(uteGroup);

      // Sculpted High-Detail Procedural Australian RHD 4x4 Dual-Cab Ute (Ford Ranger proportions)
      const buildSculptedRhdUte = () => {
        const paintMat = new THREE.MeshStandardMaterial({
          color: 0x3b4452,
          metalness: 0.82,
          roughness: 0.24,
        });
        const scuffedPaintMat = new THREE.MeshStandardMaterial({
          color: 0x4b5563,
          metalness: 0.35,
          roughness: 0.68,
        });
        const darkTrimMat = new THREE.MeshStandardMaterial({
          color: 0x11151d,
          metalness: 0.35,
          roughness: 0.72,
        });
        const chromeMat = new THREE.MeshStandardMaterial({
          color: 0x94a3b8,
          metalness: 0.92,
          roughness: 0.16,
        });
        const glassMat = new THREE.MeshStandardMaterial({
          color: 0x0b1220,
          metalness: 0.95,
          roughness: 0.08,
        });
        const ledWhiteMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
        const drlAmberMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
        const tailRedMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });

        // 1. Ladder Chassis Underbody
        const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.2, 4.42), darkTrimMat);
        chassis.position.set(0, 0.38, 0);
        uteGroup.add(chassis);

        // 2. Main Lower Body Sill & Side Panels
        const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.46, 4.46), paintMat);
        lowerBody.position.set(0, 0.72, -0.04);
        uteGroup.add(lowerBody);

        // 3. Sculpted Bonnet (sloped nose)
        const bonnetGeo = new THREE.BoxGeometry(1.76, 0.16, 1.38, 8, 2, 8);
        const bPos = bonnetGeo.attributes.position;
        for (let i = 0; i < bPos.count; i++) {
          const vx = bPos.getX(i);
          const vy = bPos.getY(i);
          const vz = bPos.getZ(i);
          // Slight forward downward rake + power dome ridge
          if (vy > 0) {
            const slope = Math.max(0, vz + 0.69) * -0.065;
            const dome = Math.abs(vx) < 0.48 ? 0.032 : 0;
            bPos.setY(i, vy + slope + dome);
          }
        }
        bonnetGeo.computeVertexNormals();
        const bonnet = new THREE.Mesh(bonnetGeo, paintMat);
        bonnet.position.set(0, 1.0, 1.48);
        uteGroup.add(bonnet);

        // 4. Dual-Cab Cabin (extruded trapezoid side silhouette)
        const cabShape = new THREE.Shape();
        cabShape.moveTo(-0.85, 0);
        cabShape.lineTo(1.05, 0);
        cabShape.lineTo(0.62, 0.66);
        cabShape.lineTo(-0.78, 0.66);
        cabShape.closePath();

        const cabGeo = new THREE.ExtrudeGeometry(cabShape, {
          depth: 1.66,
          bevelEnabled: true,
          bevelThickness: 0.05,
          bevelSize: 0.04,
          bevelSegments: 2,
        });
        cabGeo.center();
        const cabin = new THREE.Mesh(cabGeo, paintMat);
        cabin.rotation.y = Math.PI / 2;
        cabin.position.set(0, 1.29, 0.16);
        uteGroup.add(cabin);

        // 5. Windscreen & Side Windows
        const windscreen = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.56, 0.05), glassMat);
        windscreen.position.set(0, 1.28, 0.94);
        windscreen.rotation.x = -0.56;
        uteGroup.add(windscreen);

        const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.42, 1.44), glassMat);
        sideGlass.position.set(0, 1.31, 0.08);
        uteGroup.add(sideGlass);

        // 6. RHD Steering Wheel & Dash (visible inside cabin on Australia Right-Hand Side X < 0)
        const steeringWheel = new THREE.Mesh(
          new THREE.TorusGeometry(0.14, 0.022, 8, 18),
          darkTrimMat
        );
        steeringWheel.position.set(-0.42, 1.15, 0.58);
        steeringWheel.rotation.x = 0.35;
        uteGroup.add(steeringWheel);

        // 7. Rear Tub & Sports Rollbar
        const tubLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 1.48), paintMat);
        tubLeft.position.set(0.86, 1.0, -1.52);
        uteGroup.add(tubLeft);
        const tubRight = tubLeft.clone();
        tubRight.position.x = -0.86;
        uteGroup.add(tubRight);
        const tailgate = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.46, 0.12), paintMat);
        tailgate.position.set(0, 0.98, -2.22);
        uteGroup.add(tailgate);
        const tubFloor = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.12, 1.42), darkTrimMat);
        tubFloor.position.set(0, 0.84, -1.52);
        uteGroup.add(tubFloor);

        const rollBar = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.036, 10, 24, Math.PI), darkTrimMat);
        rollBar.position.set(0, 1.12, -0.88);
        uteGroup.add(rollBar);

        // 8. Front Grille + Twin Horizontal Bars + C-Clamp LED Headlights
        const grille = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.36, 0.1), darkTrimMat);
        grille.position.set(0, 0.78, 2.21);
        uteGroup.add(grille);

        const grilleBar = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.055, 0.12), chromeMat);
        grilleBar.position.set(0, 0.78, 2.22);
        uteGroup.add(grilleBar);

        [-0.72, 0.72].forEach((hx) => {
          const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.1), ledWhiteMat);
          headlight.position.set(hx, 0.82, 2.2);
          uteGroup.add(headlight);
          const drl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.11), drlAmberMat);
          drl.position.set(hx, 0.73, 2.21);
          uteGroup.add(drl);
          const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.08), tailRedMat);
          tail.position.set(hx * 1.15, 0.88, -2.26);
          uteGroup.add(tail);
        });

        // 9. Side Mirrors & Side Steps
        [-0.98, 0.98].forEach((mx) => {
          const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.1), darkTrimMat);
          mirror.position.set(mx, 1.18, 0.72);
          uteGroup.add(mirror);
          const step = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 1.85), darkTrimMat);
          step.position.set(mx * 0.94, 0.34, 0.02);
          uteGroup.add(step);
        });

        // 10. Real Vertex-Deformed Damaged Front Bumper (R/H Corner Impact)
        const bumperGeo = new THREE.BoxGeometry(1.9, 0.34, 0.34, 14, 4, 4);
        const bmPos = bumperGeo.attributes.position;
        for (let i = 0; i < bmPos.count; i++) {
          const vx = bmPos.getX(i);
          const vy = bmPos.getY(i);
          const vz = bmPos.getZ(i);
          if (vx < -0.25 && vz > 0) {
            const impact = Math.exp(-Math.pow((vx + 0.72) * 2.2, 2));
            bmPos.setZ(i, vz - 0.13 * impact);
            bmPos.setY(i, vy - 0.045 * impact);
          }
        }
        bumperGeo.computeVertexNormals();
        const bumperMesh = new THREE.Mesh(bumperGeo, darkTrimMat);
        bumperMesh.name = 'Panel_FrontBumper';
        bumperMesh.position.set(0, 0.5, 2.24);
        uteGroup.add(bumperMesh);

        // 11. Real Vertex-Deformed R/H Front Guard (Scuffed Clearcoat & Crease)
        const guardGeo = new THREE.BoxGeometry(0.18, 0.52, 1.14, 4, 8, 12);
        const gPos = guardGeo.attributes.position;
        for (let i = 0; i < gPos.count; i++) {
          const vx = gPos.getX(i);
          const vy = gPos.getY(i);
          const vz = gPos.getZ(i);
          if (vx < 0 && vz > -0.18) {
            const dent = 0.095 * Math.exp(-(vz * vz) * 4.5 - Math.pow((vy - 0.04) * 3.2, 2));
            gPos.setX(i, vx + dent);
          }
        }
        guardGeo.computeVertexNormals();
        const dentedGuard = new THREE.Mesh(guardGeo, scuffedPaintMat);
        dentedGuard.name = 'Panel_RH_Guard';
        dentedGuard.position.set(-0.88, 0.78, 1.54);
        uteGroup.add(dentedGuard);

        // 12. Detailed 4x4 Wheels + Alloy Rims + Brake Discs
        const tireGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.28, 28);
        const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.29, 12);
        const hubGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.31, 12);
        const tireMat = new THREE.MeshStandardMaterial({ color: 0x0d1016, roughness: 0.88 });

        const wheelCoords: [number, number, number][] = [
          [-0.9, 0.4, 1.48],
          [0.9, 0.4, 1.48],
          [-0.9, 0.4, -1.44],
          [0.9, 0.4, -1.44],
        ];
        wheelCoords.forEach(([x, y, z]) => {
          const wGroup = new THREE.Group();
          wGroup.position.set(x, y, z);

          const tire = new THREE.Mesh(tireGeo, tireMat);
          tire.rotation.z = Math.PI / 2;
          wGroup.add(tire);

          const rim = new THREE.Mesh(rimGeo, chromeMat);
          rim.rotation.z = Math.PI / 2;
          wGroup.add(rim);

          const hub = new THREE.Mesh(hubGeo, darkTrimMat);
          hub.rotation.z = Math.PI / 2;
          wGroup.add(hub);

          // Wheel arch flare
          const arch = new THREE.Mesh(
            new THREE.TorusGeometry(0.45, 0.055, 8, 18, Math.PI),
            darkTrimMat
          );
          arch.rotation.y = Math.PI / 2;
          arch.position.set(x < 0 ? -0.02 : 0.02, 0.04, 0);
          wGroup.add(arch);

          uteGroup.add(wGroup);
        });
      };

      // Try loading real compressed Blender .glb first (/models/ranger_damaged_rhd.opt.glb), fallback cleanly to sculpted procedural RHD Ute
      const loader = new GLTFLoader();
      const draco = new DRACOLoader();
      draco.setDecoderPath('https://www.gstatic.com/draco/v1/decoders/');
      loader.setDRACOLoader(draco);

      let loadedExternal = false;
      try {
        const headCheck = await fetch('/models/ranger_damaged_rhd.opt.glb', { method: 'HEAD' });
        if (headCheck.ok && (headCheck.headers.get('content-type') || '').includes('model')) {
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
        // Fallback below
      }
      if (!loadedExternal) {
        buildSculptedRhdUte();
      }

      // 4 Clickable 3-Zone AI Wireframe Overlays (Honest Visible + Behind-Bumper Prompt)
      const makeZoneOverlay = (
        geo: InstanceType<typeof THREE.BufferGeometry>,
        pos: [number, number, number],
        hex: number
      ) => {
        const mat = new THREE.MeshBasicMaterial({
          color: hex,
          wireframe: true,
          transparent: true,
          opacity: 0.45,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(pos[0], pos[1], pos[2]);
        uteGroup.add(mesh);
        return mesh;
      };

      const zoneMeshes: Record<ZoneId, InstanceType<typeof THREE.Mesh>> = {
        bumper: makeZoneOverlay(
          new THREE.BoxGeometry(1.98, 0.42, 0.42, 8, 3, 2),
          [0, 0.52, 2.26],
          0xef4444
        ),
        guard: makeZoneOverlay(
          new THREE.BoxGeometry(0.26, 0.58, 1.18, 2, 4, 8),
          [-0.91, 0.78, 1.54],
          0xf59e0b
        ),
        adas: makeZoneOverlay(
          new THREE.IcosahedronGeometry(0.22, 1),
          [-0.46, 0.56, 2.32],
          0xf59e0b
        ),
        rail: makeZoneOverlay(
          new THREE.BoxGeometry(0.2, 0.16, 2.15, 2, 2, 10),
          [-0.88, 0.36, 0.04],
          0x10b981
        ),
      };

      const camTargets: Record<
        ZoneId,
        { pos: InstanceType<typeof THREE.Vector3>; look: InstanceType<typeof THREE.Vector3> }
      > = {
        bumper: { pos: new THREE.Vector3(-2.35, 1.38, 4.35), look: new THREE.Vector3(0, 0.55, 1.85) },
        guard: { pos: new THREE.Vector3(-3.85, 1.48, 3.05), look: new THREE.Vector3(-0.72, 0.75, 1.35) },
        adas: { pos: new THREE.Vector3(-1.95, 1.18, 4.15), look: new THREE.Vector3(-0.42, 0.56, 2.15) },
        rail: { pos: new THREE.Vector3(-4.35, 1.52, 0.65), look: new THREE.Vector3(-0.55, 0.45, 0.05) },
      };

      const desiredCamPos = camera.position.clone();
      const desiredLook = controls.target.clone();
      let isAutoMoving = false;
      let scanSweepProgress = -1;

      focusCameraFn = (zoneId: ZoneId) => {
        const cfg = camTargets[zoneId];
        if (!cfg) return;
        desiredCamPos.copy(cfg.pos);
        desiredLook.copy(cfg.look);
        isAutoMoving = true;
      };

      triggerScanSweepFn = () => {
        scanSweepProgress = 0;
      };

      controls.addEventListener('start', () => {
        isAutoMoving = false;
      });

      // Bidirectional Raycaster: clicking a 3D damage mesh highlights the corresponding document line
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let downX = 0;
      let downY = 0;

      const onPointerDown = (e: PointerEvent) => {
        downX = e.clientX;
        downY = e.clientY;
      };

      const onPointerUp = (e: PointerEvent) => {
        // Ignore orbit drags
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
        const rect = canvas.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const entries = Object.entries(zoneMeshes) as [ZoneId, InstanceType<typeof THREE.Mesh>][];
        const hits = raycaster.intersectObjects(entries.map(([, m]) => m));
        if (hits.length > 0) {
          const hit = entries.find(([, m]) => m === hits[0].object);
          if (hit) selectZone(hit[0]);
        }
      };

      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointerup', onPointerUp);

      const clock = new THREE.Clock();
      let rafId = 0;
      let disposed = false;

      const animate = () => {
        if (disposed) return;
        rafId = requestAnimationFrame(animate);
        const dt = Math.min(0.05, clock.getDelta());
        const t = clock.getElapsedTime();

        (Object.entries(zoneMeshes) as [ZoneId, InstanceType<typeof THREE.Mesh>][]).forEach(
          ([id, mesh]) => {
            const mat = mesh.material as InstanceType<typeof THREE.MeshBasicMaterial>;
            const isSel = id === activeZone;
            mat.opacity = isSel ? 0.62 + Math.sin(t * 5.2) * 0.22 : 0.16;
            const s = isSel ? 1.03 : 1.0;
            mesh.scale.set(s, s, s);
            if (id === 'adas') {
              mesh.rotation.y = t * 1.4;
            }
          }
        );

        // Laser sweep effect during Replay Auto-Scan
        const scanMat = scanPlane.material as InstanceType<typeof THREE.MeshBasicMaterial>;
        if (scanSweepProgress >= 0) {
          scanSweepProgress += dt * 0.65;
          scanPlane.position.z = 2.6 - scanSweepProgress * 5.2;
          scanMat.opacity = Math.sin(Math.min(1, scanSweepProgress) * Math.PI) * 0.18;
          if (scanSweepProgress >= 1) {
            scanSweepProgress = -1;
            scanMat.opacity = 0;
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
      focusCameraFn(activeZone);

      const ro = new ResizeObserver(() => {
        if (!canvasWrapEl) return;
        const w = Math.max(280, canvasWrapEl.clientWidth);
        const h = Math.max(280, canvasWrapEl.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      });
      ro.observe(wrap);

      cleanupThreeFn = () => {
        disposed = true;
        cancelAnimationFrame(rafId);
        ro.disconnect();
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointerup', onPointerUp);
        controls.dispose();
        draco.dispose();
        renderer.dispose();
        focusCameraFn = null;
        triggerScanSweepFn = null;
      };
    } catch (err) {
      error3d = err instanceof Error ? err.message : 'WebGL unavailable on this device.';
      mode3d = false;
    } finally {
      loading3d = false;
    }
  }

  function exit3DMode() {
    cleanupThreeFn?.();
    cleanupThreeFn = null;
    mode3d = false;
  }

  onMount(() => {
    // Gentle progressive reveal on client hydration without hiding SSR lines
    if (typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const t = setTimeout(() => {
        // Keep all 4 lines rendered for SEO & immediate reading; highlight active zone cleanly
        activeZone = 'bumper';
      }, 250);
      return () => clearTimeout(t);
    }
  });

  onDestroy(() => {
    stopAutoScan();
    cleanupThreeFn?.();
  });
</script>

<div class="cockpit-grid" id="aq-live-3d-demo">
  <!-- LEFT COLUMN: 0ms Static WebP Studio Poster <-> Lazy-Hydrated 3D RHD Damaged Ute -->
  <div class="cockpit-panel cockpit-stage">
    <div class="cockpit-stage__top">
      <div class="stage-tag">AI DAMAGE TRIAGE · FORD RANGER 3.2L 4X4 (RHD) · REG: VIC-AQ88</div>
      <div class="stage-pills">
        <span class="stage-pill stage-pill--green">
          <i aria-hidden="true"></i> 91.7% Crash Recall · 0.0% Glare Error
        </span>
      </div>
    </div>

    <!-- 4-Zone Interactive Selector Bar -->
    <div class="zone-bar" role="tablist" aria-label="Detected 3-Zone Damage Regions">
      {#each QUOTE_LINES as z (z.zone)}
        <button
          type="button"
          role="tab"
          aria-selected={activeZone === z.zone}
          class="zone-btn"
          class:is-active={activeZone === z.zone}
          onclick={() => selectZone(z.zone)}
        >
          <span class={`z-dot z-${z.dotColor}`} aria-hidden="true"></span>
          <span>{z.shortBtn}</span>
        </button>
      {/each}
    </div>

    <!-- Visual Viewport (0ms WebP Poster by default -> Interactive Three.js 360° on click) -->
    <div class="stage-viewport" bind:this={canvasWrapEl}>
      {#if mode3d}
        <canvas bind:this={canvasEl} class="stage-canvas" aria-label="Interactive 3D Right-Hand-Drive Damaged Ford Ranger"></canvas>
        {#if loading3d}
          <div class="stage-loading">Loading 3D RHD Collision Mesh...</div>
        {/if}
        <div class="stage-3d-badge">
          <span class="dot-live"></span>
          <span>3D WEBGL · {activeLine.auditPrompt}</span>
        </div>
      {:else}
        <img
          src="/media/ford-ranger-telemetry-hero.webp"
          alt="2020 Ford Ranger 3.2L 4x4 right-hand-drive Australian ute showing 3-zone collision damage telemetry overlay"
          width="1024"
          height="576"
          fetchpriority="high"
          decoding="async"
          class="stage-poster"
        />

        <!-- Interactive Vector Callouts synchronized with Document Rows -->
        <button
          type="button"
          class="callout callout--red"
          class:is-selected={activeZone === 'bumper'}
          onclick={() => selectZone('bumper')}
        >
          <strong>FR-BUMPER / BRACKET</strong>
          <span>• 88% REPLACE</span>
          <span>• DAMAGE CONFIRMED</span>
        </button>

        <button
          type="button"
          class="callout callout--amber"
          class:is-selected={activeZone === 'guard' || activeZone === 'adas'}
          onclick={() => selectZone(activeZone === 'guard' ? 'adas' : 'guard')}
        >
          <strong>{activeZone === 'adas' ? 'ADAS RADAR · STRIP-DOWN' : 'R/H GUARD PANEL'}</strong>
          <span>{activeZone === 'adas' ? '• BEHIND-BUMPER PROMPT' : '• 54% REPAIR'}</span>
          <span>{activeZone === 'adas' ? '• ESTIMATOR SIGN-OFF' : '• ADAS RADAR CHECK REQUIRED'}</span>
        </button>

        <button
          type="button"
          class="callout callout--green"
          class:is-selected={activeZone === 'rail'}
          onclick={() => selectZone('rail')}
        >
          <strong>STRUCTURAL RAIL</strong>
          <span>• 0.0% DEVIATION</span>
          <span>• 65% WRITE-OFF PASS</span>
        </button>
      {/if}
    </div>

    <!-- Bottom Controls: 3D Launch Toggle (scroll-safe on mobile) + Replay Auto-Scan -->
    <div class="stage-footer">
      <div class="stage-hint">
        {#if mode3d}
          <span>Drag to rotate 360° · Click glowing panels to sync quote</span>
        {:else}
          <span>Click any damage zone or launch 360° interactive 3D RHD Ute</span>
        {/if}
        {#if error3d}
          <span class="stage-err">{error3d}</span>
        {/if}
      </div>

      <div class="stage-actions">
        {#if mode3d}
          <button type="button" class="mini-btn" onclick={exit3DMode}>
            Studio Photo View
          </button>
        {:else}
          <button type="button" class="mini-btn mini-btn--amber" onclick={activate3DMode}>
            <span class="desktop-lbl">↻ Interactive 3D 360° View</span>
            <span class="mobile-lbl">↻ Tap to Rotate 3D Ute</span>
          </button>
        {/if}
        <button type="button" class="mini-btn" onclick={runAutoWriteSequence}>
          {isScanning ? '● Scanning...' : '↻ Replay Auto-Scan'}
        </button>
      </div>
    </div>
  </div>

  <!-- RIGHT COLUMN: Synchronized Auto-Writing Australian Quote, Capricorn Audit & ATO Invoice -->
  <div class="cockpit-panel cockpit-doc">
    <div class="doc-tabs" role="tablist" aria-label="Live Australian Document Views">
      <button
        type="button"
        role="tab"
        aria-selected={activeDocTab === 'estimate'}
        class="doc-tab"
        class:is-active={activeDocTab === 'estimate'}
        onclick={() => (activeDocTab = 'estimate')}
      >
        Live NTAR Quote
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeDocTab === 'capricorn'}
        class="doc-tab"
        class:is-active={activeDocTab === 'capricorn'}
        onclick={() => (activeDocTab = 'capricorn')}
      >
        Capricorn PDF Audit
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeDocTab === 'invoice'}
        class="doc-tab"
        class:is-active={activeDocTab === 'invoice'}
        onclick={() => (activeDocTab = 'invoice')}
      >
        A4 ATO Tax Invoice
      </button>
    </div>

    <div class="doc-meta">
      <span class="doc-status">
        {#if isScanning}
          ● Localising {activeLine.title}...
        {:else}
          ✓ 88s Draft Ready · Estimator Final Sign-Off
        {/if}
      </span>
      <span class="doc-timer">{activeLine.elapsed}</span>
    </div>

    <div class="doc-lines" aria-live="polite">
      {#each QUOTE_LINES.slice(0, visibleCount) as item (item.zone)}
        <button
          type="button"
          class="doc-line"
          class:is-focused={item.zone === activeZone}
          onclick={() => selectZone(item.zone)}
        >
          <div class="doc-line__left">
            <span class="doc-line__title">{item.title}</span>
            <span class="doc-line__sub">
              {#if activeDocTab === 'capricorn'}
                {item.capricornSub}
              {:else if activeDocTab === 'invoice'}
                {item.invoiceSub}
              {:else}
                {item.estimateSub}
              {/if}
            </span>
          </div>
          <div class="doc-line__right">
            <strong>{item.price}</strong>
            <span class={`tone-${item.badgeTone}`}>{item.badge}</span>
          </div>
        </button>
      {/each}
    </div>

    <div class="doc-totals">
      <div class="tot-row">
        <span>Parts (Live VIC/NSW Trade Net) + NTAR Labour</span>
        <strong>A$7,990.62</strong>
      </div>
      <div class="tot-row tot-row--saved">
        <span>Capricorn / Wrecker Audit Savings Caught</span>
        <strong>-A$1,990.00 Saved</strong>
      </div>
      <div class="tot-row">
        <span>Australian GST (10% Integer-Cent)</span>
        <strong>A$799.06</strong>
      </div>
      <div class="tot-row tot-row--final">
        <span>ATO Tax Invoice Total (Inc-GST)</span>
        <strong>A$8,789.68</strong>
      </div>
    </div>

    <div class="doc-footer">
      <div class="sync-tags">
        <span>✓ XERO &amp; MYOB CSV</span>
        <span>✓ iBODYSHOP / ESTIMAGE</span>
        <span>✓ SHA-256 STAMPED</span>
      </div>
      <button
        type="button"
        class="doc-cta"
        onclick={() => onOpenAuth('trial')}
      >
        Launch Free 2-Hr Trial (No Card) →
      </button>
    </div>
  </div>
</div>

<style lang="scss">
  .cockpit-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.9rem;

    @media (min-width: 980px) {
      grid-template-columns: minmax(0, 1.38fr) minmax(0, 1fr);
      align-items: stretch;
    }
  }

  .cockpit-panel {
    background: #0c1017;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 14px;
    overflow: hidden;
    min-width: 0;
  }

  /* LEFT 3D / STUDIO VIEWPORT */
  .cockpit-stage {
    display: flex;
    flex-direction: column;
    padding: 0.95rem 1rem 0.85rem;
    background: radial-gradient(circle at 46% 54%, rgba(30, 41, 59, 0.34), #07090e 74%);

    &__top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.45rem;
      margin-bottom: 0.6rem;

      @media (min-width: 1180px) {
        flex-wrap: nowrap;
      }
    }
  }

  .stage-tag {
    display: inline-flex;
    align-items: center;
    padding: 0.25rem 0.55rem;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid rgba(255, 255, 255, 0.09);
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.62rem;
    color: #cbd5e1;
    letter-spacing: 0.02em;
    max-width: 100%;
  }

  .stage-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .stage-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.25rem 0.55rem;
    border-radius: 6px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.62rem;

    &--green {
      background: rgba(16, 185, 129, 0.08);
      border: 1px solid rgba(16, 185, 129, 0.26);
      color: #34d399;

      i {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #10b981;
        flex-shrink: 0;
      }
    }
  }

  .zone-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.38rem;
    margin-bottom: 0.55rem;
  }

  .zone-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.34rem 0.58rem;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.09);
    background: rgba(12, 16, 23, 0.85);
    color: #94a3b8;
    font-size: 0.7rem;
    font-weight: 600;
    cursor: pointer;
    transition: border-color 140ms ease, color 140ms ease, background 140ms ease;

    &:hover {
      color: #f8fafc;
      border-color: rgba(255, 255, 255, 0.22);
    }

    &.is-active {
      border-color: rgba(245, 158, 11, 0.68);
      background: rgba(245, 158, 11, 0.14);
      color: #ffffff;
    }
  }

  .z-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .z-red {
    background: #ef4444;
    box-shadow: 0 0 6px #ef4444;
  }

  .z-amber {
    background: #f59e0b;
    box-shadow: 0 0 6px #f59e0b;
  }

  .z-green {
    background: #10b981;
    box-shadow: 0 0 6px #10b981;
  }

  .stage-viewport {
    position: relative;
    flex: 1;
    min-height: 280px;
    display: grid;
    place-items: center;
    overflow: hidden;
    border-radius: 10px;
    background: radial-gradient(circle at 50% 48%, rgba(22, 32, 51, 0.45), rgba(7, 9, 14, 0.92) 74%);

    @media (min-width: 980px) {
      min-height: 330px;
    }
  }

  .stage-canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    cursor: grab;
    touch-action: none;

    &:active {
      cursor: grabbing;
    }
  }

  .stage-loading {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background: rgba(7, 9, 14, 0.72);
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.76rem;
    color: #f59e0b;
    z-index: 4;
  }

  .stage-3d-badge {
    position: absolute;
    left: 10px;
    bottom: 10px;
    z-index: 3;
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.3rem 0.6rem;
    border-radius: 6px;
    background: rgba(7, 9, 14, 0.84);
    border: 1px solid rgba(245, 158, 11, 0.35);
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.64rem;
    color: #fde68a;
    pointer-events: none;
  }

  .dot-live {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #f59e0b;
    box-shadow: 0 0 6px #f59e0b;
  }

  .stage-poster {
    width: 100%;
    height: auto;
    max-height: 345px;
    object-fit: contain;
    display: block;
    mask-image: radial-gradient(ellipse 85% 85% at 50% 52%, #000 68%, transparent 100%);
  }

  .callout {
    position: absolute;
    text-align: left;
    padding: 0.44rem 0.64rem;
    border-radius: 7px;
    backdrop-filter: blur(10px);
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.63rem;
    line-height: 1.38;
    cursor: pointer;
    display: none;
    transition: transform 150ms ease, box-shadow 150ms ease, opacity 150ms ease;

    @media (min-width: 620px) {
      display: flex;
      flex-direction: column;
    }

    strong {
      font-size: 0.66rem;
      letter-spacing: 0.03em;
      margin-bottom: 1px;
    }

    &.is-selected {
      transform: scale(1.04);
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.35), 0 10px 24px rgba(0, 0, 0, 0.55);
    }

    &--red {
      left: 10px;
      top: 38%;
      background: rgba(35, 12, 16, 0.86);
      border: 1px solid rgba(239, 68, 68, 0.54);
      color: #fca5a5;

      strong {
        color: #fecaca;
      }
    }

    &--amber {
      right: 12px;
      top: 10%;
      background: rgba(34, 24, 10, 0.86);
      border: 1px solid rgba(245, 158, 11, 0.54);
      color: #fde68a;

      strong {
        color: #fef3c7;
      }
    }

    &--green {
      right: 12px;
      bottom: 8%;
      background: rgba(8, 30, 22, 0.88);
      border: 1px solid rgba(16, 185, 129, 0.52);
      color: #a7f3d0;

      strong {
        color: #d1fae5;
      }
    }
  }

  .stage-footer {
    margin-top: 0.65rem;
    padding-top: 0.65rem;
    border-top: 1px solid rgba(255, 255, 255, 0.07);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .stage-hint {
    font-size: 0.72rem;
    color: #94a3b8;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .stage-err {
    color: #fca5a5;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
  }

  .stage-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }

  .mini-btn {
    padding: 0.36rem 0.68rem;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.04);
    color: #e2e8f0;
    font-size: 0.71rem;
    font-weight: 600;
    cursor: pointer;
    transition: border-color 140ms ease, background 140ms ease, color 140ms ease;

    &:hover {
      border-color: rgba(255, 255, 255, 0.28);
      background: rgba(255, 255, 255, 0.09);
    }

    &--amber {
      border-color: rgba(245, 158, 11, 0.5);
      background: rgba(245, 158, 11, 0.12);
      color: #fbbf24;

      &:hover {
        background: rgba(245, 158, 11, 0.22);
        color: #fff;
      }
    }
  }

  .desktop-lbl {
    display: none;

    @media (min-width: 640px) {
      display: inline;
    }
  }

  .mobile-lbl {
    display: inline;

    @media (min-width: 640px) {
      display: none;
    }
  }

  /* RIGHT AUTO-WRITING DOCUMENT PANEL */
  .cockpit-doc {
    display: flex;
    flex-direction: column;
    padding: 0.95rem 1.05rem;
  }

  .doc-tabs {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px;
    background: #07090e;
    border: 1px solid rgba(255, 255, 255, 0.07);
    padding: 3px;
    border-radius: 9px;
    margin-bottom: 0.72rem;
  }

  .doc-tab {
    padding: 0.48rem 0.35rem;
    border-radius: 6px;
    border: none;
    background: transparent;
    color: #94a3b8;
    font-size: 0.72rem;
    font-weight: 600;
    cursor: pointer;
    transition: background 140ms ease, color 140ms ease;

    &:hover {
      color: #f8fafc;
    }

    &.is-active {
      background: rgba(245, 158, 11, 0.16);
      color: #fde68a;
    }
  }

  .doc-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.69rem;
    margin-bottom: 0.62rem;
  }

  .doc-status {
    color: #34d399;
  }

  .doc-timer {
    color: #f59e0b;
    font-weight: 700;
    white-space: nowrap;
  }

  .doc-lines {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    margin-bottom: 0.75rem;
    flex: 1;
  }

  .doc-line {
    width: 100%;
    text-align: left;
    padding: 0.62rem 0.74rem;
    border-radius: 9px;
    background: #07090e;
    border: 1px solid rgba(255, 255, 255, 0.07);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    cursor: pointer;
    transition: border-color 150ms ease, background 150ms ease, transform 150ms ease;

    &:hover {
      border-color: rgba(255, 255, 255, 0.2);
    }

    &.is-focused {
      border-color: rgba(245, 158, 11, 0.68);
      background: rgba(245, 158, 11, 0.07);
      transform: translateX(2px);
    }

    &__left {
      min-width: 0;
    }

    &__title {
      display: block;
      font-size: 0.78rem;
      font-weight: 600;
      color: #f8fafc;
      margin-bottom: 0.14rem;
    }

    &__sub {
      display: block;
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.66rem;
      color: #94a3b8;
      line-height: 1.35;
    }

    &__right {
      text-align: right;
      font-family: 'JetBrains Mono', monospace;
      flex-shrink: 0;

      strong {
        display: block;
        font-size: 0.8rem;
        color: #ffffff;
      }

      span {
        font-size: 0.63rem;
        font-weight: 700;
      }
    }
  }

  .tone-emerald {
    color: #34d399;
  }

  .tone-amber {
    color: #fbbf24;
  }

  .tone-crimson {
    color: #f87171;
  }

  .doc-totals {
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    padding-top: 0.65rem;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    font-size: 0.74rem;
    color: #94a3b8;
  }

  .tot-row {
    display: flex;
    justify-content: space-between;
    gap: 0.6rem;

    strong {
      font-family: 'JetBrains Mono', monospace;
      color: #e2e8f0;
      white-space: nowrap;
    }

    &--saved strong {
      color: #34d399;
    }

    &--final {
      margin-top: 0.25rem;
      padding-top: 0.45rem;
      border-top: 1px dashed rgba(255, 255, 255, 0.14);
      font-size: 0.84rem;
      color: #ffffff;
      font-weight: 600;

      strong {
        color: #f59e0b;
        font-size: 0.9rem;
      }
    }
  }

  .doc-footer {
    margin-top: 0.78rem;
  }

  .sync-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem 0.75rem;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.64rem;
    color: #34d399;
    margin-bottom: 0.62rem;
  }

  .doc-cta {
    width: 100%;
    padding: 0.72rem 1rem;
    border-radius: 8px;
    border: none;
    background: #f59e0b;
    color: #07090e;
    font-size: 0.84rem;
    font-weight: 800;
    cursor: pointer;
    transition: background 140ms ease, transform 140ms ease;

    &:hover {
      background: #fbbf24;
      transform: translateY(-1px);
    }
  }
</style>
