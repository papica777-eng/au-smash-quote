<script lang="ts">
  import { onMount } from 'svelte';
  import type {
    DiagnosticZoneId,
    ProjectedAnchor,
    ScanPhase,
    ShowroomEngineHandle,
  } from '../lib/aq88ShowroomEngine';

  interface Props {
    onJumpToProof?: () => void;
  }

  let { onJumpToProof }: Props = $props();

  interface PartRow {
    part: string;
    oem: string;
    marketPrice: string;
    marketSource?: string;
    status: string;
    zoneId: DiagnosticZoneId;
    accent: string;
  }

  interface CalloutMeta {
    id: DiagnosticZoneId;
    slot: 'tl' | 'tr' | 'bl' | 'br';
    title: string;
    metric: string;
    subline: string;
    shortLabel: string;
    color: string;
    note: string;
    /** Fallback anchor in normalized 640x400 coordinates if 3D is unavailable */
    fallbackPx: [number, number];
    /** Fallback anchor edge coordinate (in stage percentages) before DOM measurement */
    chipAnchorPct: [number, number];
  }

  const PARTS_ROWS: readonly PartRow[] = [
    {
      part: 'Front Bumper Assy',
      oem: 'A$2,850.00',
      marketPrice: 'A$1,420.00',
      marketSource: 'NSW Wrecker',
      status: '[✓ MATCHED]',
      zoneId: 'bumper',
      accent: '#EF4444',
    },
    {
      part: 'R/H Front Guard',
      oem: 'A$1,240.00',
      marketPrice: 'A$680.00',
      marketSource: 'VIC Salvage',
      status: '[✓ APPROVED]',
      zoneId: 'guard',
      accent: '#F59E0B',
    },
    {
      part: 'ADAS Sensor Calib',
      oem: 'A$580.00',
      marketPrice: 'A$580.00',
      marketSource: 'OEM Spec Cert',
      status: '[✓ COMPLIANT]',
      zoneId: 'adas',
      accent: '#38BDF8',
    },
  ];

  const CALLOUTS: readonly CalloutMeta[] = [
    {
      id: 'guard',
      slot: 'tl',
      title: 'R/H GUARD PANEL',
      metric: '54% REPAIR',
      subline: 'CREASE & BLEND REQ',
      shortLabel: 'R/H GUARD · 54% REPAIR',
      color: '#F59E0B',
      note: 'Save A$560 vs OEM · VIC Salvage Live Match',
      fallbackPx: [386, 184],
      chipAnchorPct: [0.25, 0.15],
    },
    {
      id: 'adas',
      slot: 'tr',
      title: 'ADAS RADAR / GRILLE',
      metric: 'CALIBRATION REQ',
      subline: 'POST-REPAIR OEM SPEC',
      shortLabel: 'ADAS · CALIB REQ',
      color: '#38BDF8',
      note: 'OEM Dynamic + Static Calibration · Cert Included',
      fallbackPx: [192, 188],
      chipAnchorPct: [0.75, 0.15],
    },
    {
      id: 'rail',
      slot: 'bl',
      title: 'STRUCTURAL RAIL',
      metric: '0.0% DEVIATION',
      subline: 'LASER SPEC PASS',
      shortLabel: 'RAIL · PASS',
      color: '#10B981',
      note: 'Structural Sill Within ±0.3 mm OEM Laser Tolerance',
      fallbackPx: [426, 262],
      chipAnchorPct: [0.25, 0.76],
    },
    {
      id: 'bumper',
      slot: 'br',
      title: 'FR-BUMPER / BRACKET',
      metric: '86% REPLACE',
      subline: 'DAMAGE CONFIRMED',
      shortLabel: 'FR-BUMPER · 86% REPLACE',
      color: '#EF4444',
      note: 'Save A$1,430 vs OEM · NSW Wrecker Live Match',
      fallbackPx: [214, 244],
      chipAnchorPct: [0.75, 0.76],
    },
  ];

  const ZONE_BUTTONS: ReadonlyArray<{ id: DiagnosticZoneId; label: string; color: string }> = [
    { id: 'bumper', label: 'Bumper', color: '#EF4444' },
    { id: 'guard', label: 'R/H Guard', color: '#F59E0B' },
    { id: 'adas', label: 'ADAS', color: '#38BDF8' },
    { id: 'rail', label: 'Rail', color: '#10B981' },
  ];

  const OLD_TICKS = Array.from({ length: 56 }, (_, i) => i);
  const NEW_TICKS = Array.from({ length: 4 }, (_, i) => i);

  // Reactive Svelte 5 state
  let stageEl: HTMLDivElement | undefined = $state();
  let webglMountEl: HTMLDivElement | undefined = $state();
  const calloutNodes: Partial<Record<DiagnosticZoneId, HTMLButtonElement>> = {};
  let chipAnchors = $state<Partial<Record<DiagnosticZoneId, [number, number]>>>({});

  let is3dReady = $state(false);
  let webglFailed = $state(false);
  let scanPhase = $state<ScanPhase>('loading');
  let scanPct = $state(0);
  let xrayActive = $state(false);
  let autoSpinActive = $state(true);
  let isCoarsePointer = $state(false);
  let touchRotateUnlocked = $state(false);
  let hasInteracted = $state(false);
  let hoveredZone = $state<DiagnosticZoneId | null>(null);
  let selectedZone = $state<DiagnosticZoneId | null>(null);
  let stageWidth = $state(640);
  let stageHeight = $state(400);

  let lockedZones = $state<Record<DiagnosticZoneId, boolean>>({
    bumper: true,
    guard: true,
    adas: true,
    rail: true,
  });

  let projectedAnchors = $state<Record<DiagnosticZoneId, ProjectedAnchor>>({
    bumper: { x: 214, y: 244, visible: false, facingCamera: true },
    guard: { x: 386, y: 184, visible: false, facingCamera: true },
    adas: { x: 192, y: 188, visible: false, facingCamera: true },
    rail: { x: 426, y: 262, visible: false, facingCamera: true },
  });

  let engineHandle: ShowroomEngineHandle | null = null;

  const activeZoneId = $derived<DiagnosticZoneId | null>(selectedZone ?? hoveredZone);
  const activeCallout = $derived(CALLOUTS.find((c) => c.id === activeZoneId) ?? null);
  const lockedCount = $derived(
    Number(lockedZones.bumper) +
      Number(lockedZones.guard) +
      Number(lockedZones.adas) +
      Number(lockedZones.rail)
  );

  const liveBadgeText = $derived.by(() => {
    if (webglFailed) return '91.7% RECALL · 0.0% GLARE';
    if (!is3dReady || scanPhase === 'loading') return 'INITIALISING 3D LIDAR...';
    if (scanPhase === 'scanning') return `SCANNING CHASSIS · ${Math.round(scanPct * 100)}%`;
    return `${lockedCount}/4 ZONES LOCKED · 91.7% RECALL`;
  });

  const politeAnnouncement = $derived.by(() => {
    if (activeCallout) {
      return `${activeCallout.title}: ${activeCallout.metric}. ${activeCallout.note}.`;
    }
    if (scanPhase === 'scanning') {
      return `3D LiDAR diagnostic sweep in progress, ${Math.round(scanPct * 100)} percent complete.`;
    }
    if (is3dReady && scanPhase === 'locked') {
      return 'AQ-88 3D scan complete. All 4 vehicle diagnostic zones locked.';
    }
    return '';
  });

  function registerCalloutNode(node: HTMLButtonElement, id: DiagnosticZoneId) {
    calloutNodes[id] = node;
    measureCalloutAnchors();
    return {
      destroy() {
        delete calloutNodes[id];
      },
    };
  }

  function measureCalloutAnchors() {
    const next: Partial<Record<DiagnosticZoneId, [number, number]>> = {};
    for (const meta of CALLOUTS) {
      const el = calloutNodes[meta.id];
      if (!el || el.offsetWidth === 0) continue;
      const isLeft = meta.slot === 'tl' || meta.slot === 'bl';
      const x = isLeft ? el.offsetLeft + el.offsetWidth : el.offsetLeft;
      const y = el.offsetTop + el.offsetHeight * 0.5;
      next[meta.id] = [x, y];
    }
    chipAnchors = next;
  }

  function leaderPoints(meta: CalloutMeta): { x1: number; y1: number; elbowX: number; tx: number; ty: number; active: boolean } {
    const measured = chipAnchors[meta.id];
    const startX = measured ? measured[0] : meta.chipAnchorPct[0] * stageWidth;
    const startY = measured ? measured[1] : meta.chipAnchorPct[1] * stageHeight;
    const p = projectedAnchors[meta.id];
    const tx = is3dReady ? p.x : (meta.fallbackPx[0] / 640) * stageWidth;
    const ty = is3dReady ? p.y : (meta.fallbackPx[1] / 400) * stageHeight;
    const dir = meta.slot === 'tl' || meta.slot === 'bl' ? 22 : -22;
    const elbowX = startX + dir;
    const active = is3dReady ? p.visible && p.facingCamera && lockedZones[meta.id] : meta.id !== 'adas';
    return { x1: startX, y1: startY, elbowX, tx, ty, active };
  }

  function handleZoneClick(zoneId: DiagnosticZoneId) {
    if (!engineHandle) return;
    const next = selectedZone === zoneId ? null : zoneId;
    selectedZone = next;
    if (next !== null) autoSpinActive = false;
    engineHandle.focusZone(next);
  }

  function handleZoneEnter(zoneId: DiagnosticZoneId) {
    hoveredZone = zoneId;
    engineHandle?.setExternalHover(zoneId);
  }

  function handleZoneLeave() {
    hoveredZone = null;
    engineHandle?.setExternalHover(null);
  }

  function handleRescan() {
    if (!engineHandle) return;
    selectedZone = null;
    engineHandle.resetCamera();
    engineHandle.triggerScan();
  }

  function handleToggleXray() {
    if (!engineHandle) return;
    xrayActive = !xrayActive;
    engineHandle.setXrayMode(xrayActive);
  }

  function handleToggleSpin() {
    if (!engineHandle) return;
    autoSpinActive = !autoSpinActive;
    engineHandle.setAutoRotate(autoSpinActive);
  }

  function handleToggleTouchRotate() {
    if (!engineHandle) return;
    touchRotateUnlocked = !touchRotateUnlocked;
    engineHandle.setInteractive(touchRotateUnlocked);
  }

  function handleResetCamera() {
    if (!engineHandle) return;
    selectedZone = null;
    autoSpinActive = true;
    engineHandle.resetCamera();
    engineHandle.setAutoRotate(true);
  }

  onMount(() => {
    const stage = stageEl;
    const mount = webglMountEl;
    if (!stage || !mount) return;

    let disposed = false;
    let isOffscreen = false;
    let isDocHidden = document.hidden;

    const syncPausedState = () => {
      if (!engineHandle) return;
      if (isOffscreen || isDocHidden) {
        engineHandle.pause();
      } else {
        engineHandle.resume();
      }
    };

    isCoarsePointer =
      window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;
    autoSpinActive = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const sizeRo = new ResizeObserver(() => {
      stageWidth = Math.max(stage.clientWidth, 1);
      stageHeight = Math.max(stage.clientHeight, 1);
      measureCalloutAnchors();
    });
    sizeRo.observe(stage);
    stageWidth = Math.max(stage.clientWidth, 320);
    stageHeight = Math.max(stage.clientHeight, 260);
    measureCalloutAnchors();

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && selectedZone !== null) {
        handleResetCamera();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    // Modern Web Guidance: pause WebGL rendering off-screen via contentvisibilityautostatechange
    // with IntersectionObserver fallback for older browsers.
    const onCvChange = (ev: Event) => {
      const skipped = Boolean((ev as Event & { skipped?: boolean }).skipped);
      isOffscreen = skipped;
      syncPausedState();
    };
    const onVisChange = () => {
      isDocHidden = document.hidden;
      syncPausedState();
    };
    document.addEventListener('visibilitychange', onVisChange);

    let fallbackIo: IntersectionObserver | null = null;
    const supportsCv = 'contentVisibility' in document.documentElement.style;
    if (supportsCv) {
      stage.addEventListener('contentvisibilityautostatechange', onCvChange);
    } else if ('IntersectionObserver' in window) {
      fallbackIo = new IntersectionObserver(
        (entries) => {
          isOffscreen = !entries.some((e) => e.isIntersecting);
          syncPausedState();
        },
        { rootMargin: '180px' }
      );
      fallbackIo.observe(stage);
    }

    (async () => {
      try {
        const mod = await import('../lib/aq88ShowroomEngine');
        if (disposed) return;
        const handle = await mod.createAq88ShowroomEngine(mount, {
          onReady() {
            if (disposed) return;
            is3dReady = true;
            syncPausedState();
          },
          onError() {
            if (disposed) return;
            webglFailed = true;
            scanPhase = 'error';
          },
          onScanProgress(phase, progress, locked) {
            if (disposed) return;
            scanPhase = phase;
            scanPct = progress;
            lockedZones = locked;
          },
          onZoneHover(z) {
            if (disposed) return;
            hoveredZone = z;
          },
          onZoneSelect(z) {
            if (disposed) return;
            selectedZone = z;
          },
          onUserInteract() {
            if (disposed) return;
            hasInteracted = true;
            autoSpinActive = false;
          },
          onAnchorsProjected(anchors) {
            if (disposed) return;
            projectedAnchors = anchors;
          },
        });
        if (disposed) {
          handle.dispose();
          return;
        }
        engineHandle = handle;
        if (isCoarsePointer && !touchRotateUnlocked) {
          handle.setInteractive(false);
        }
        requestAnimationFrame(() => measureCalloutAnchors());
      } catch {
        if (!disposed) {
          webglFailed = true;
          scanPhase = 'error';
        }
      }
    })();

    return () => {
      disposed = true;
      sizeRo.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', onVisChange);
      if (supportsCv) {
        stage.removeEventListener('contentvisibilityautostatechange', onCvChange);
      }
      fallbackIo?.disconnect();
      engineHandle?.dispose();
      engineHandle = null;
    };
  });
</script>

<div class="cockpit-shell" id="telemetry-stage">
  <span class="sr-only" aria-live="polite">{politeAnnouncement}</span>

  <div class="cockpit-grid">
    <!-- LEFT: Interactive 3D AQ-88 RHD Ute Showroom + LiDAR Scanner + Pinned HUD Callouts -->
    <div class="hud-card cockpit-left">
      <div class="cockpit-left__top">
        <span class="triage-chip">AQ-88 RHD 4X4 UTE · LIVE 3D LIDAR DIAGNOSTIC · VIC</span>
        <span class="recall-pill" class:is-scanning={scanPhase === 'scanning'}>
          <i aria-hidden="true"></i>{liveBadgeText}
        </span>
      </div>

      <div
        class="vehicle-stage"
        class:is-3d-ready={is3dReady}
        class:is-xray={xrayActive}
        bind:this={stageEl}
      >
        <!-- Instant LCP poster — crossfades seamlessly once WebGL frame 1 is live -->
        <img
          src="/media/ford-ranger-telemetry-hero.webp"
          alt="AQ-88 unbranded right-hand-drive 4x4 dual-cab ute with interactive collision damage telemetry"
          width="1024"
          height="576"
          fetchpriority="high"
          decoding="async"
          class="vehicle-img"
        />

        <!-- WebGL 3D Canvas mount (pan-y scroll-safe on touch until unlocked) -->
        <div
          class="webgl-mount"
          class:is-scroll-safe={isCoarsePointer && !touchRotateUnlocked}
          bind:this={webglMountEl}
        ></div>

        <!-- Subtle sweeping scan progress bar during active LiDAR pass -->
        {#if scanPhase === 'scanning'}
          <div class="scan-progress" aria-hidden="true">
            <span style={`width: ${Math.round(scanPct * 100)}%`}></span>
          </div>
        {/if}

        <!-- Live 3D-projected 1px SVG leader lines -->
        <svg
          class="leaders"
          viewBox={`0 0 ${stageWidth} ${stageHeight}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {#each CALLOUTS as meta (meta.id)}
            {@const geo = leaderPoints(meta)}
            {@const isFocused = activeZoneId === meta.id}
            {@const isDimmed = activeZoneId !== null && !isFocused}
            {#if geo.active}
              <polyline
                points={`${geo.x1.toFixed(1)},${geo.y1.toFixed(1)} ${geo.elbowX.toFixed(1)},${geo.y1.toFixed(1)} ${geo.tx.toFixed(1)},${geo.ty.toFixed(1)}`}
                stroke={meta.color}
                stroke-width={isFocused ? 1.5 : 1}
                fill="none"
                opacity={isDimmed ? 0.25 : isFocused ? 1 : 0.78}
              />
              <circle
                cx={geo.tx.toFixed(1)}
                cy={geo.ty.toFixed(1)}
                r={isFocused ? 4.5 : 3}
                fill={meta.color}
                opacity={isDimmed ? 0.3 : 1}
              />
              {#if isFocused}
                <circle
                  cx={geo.tx.toFixed(1)}
                  cy={geo.ty.toFixed(1)}
                  r="9"
                  fill="none"
                  stroke={meta.color}
                  stroke-width="1"
                  opacity="0.6"
                />
              {/if}
            {/if}
          {/each}
        </svg>

        <!-- Interactive Floating Telemetry Callouts -->
        {#each CALLOUTS as meta (meta.id)}
          {@const isLocked = is3dReady ? lockedZones[meta.id] : meta.id !== 'adas'}
          {@const isFocused = activeZoneId === meta.id}
          {@const isDimmed = activeZoneId !== null && !isFocused}
          <button
            type="button"
            use:registerCalloutNode={meta.id}
            class={`callout callout--${meta.slot} callout--${meta.id}`}
            class:is-hidden={!isLocked}
            class:is-focused={isFocused}
            class:is-dimmed={isDimmed}
            disabled={!is3dReady}
            aria-pressed={selectedZone === meta.id}
            onmouseenter={() => handleZoneEnter(meta.id)}
            onmouseleave={handleZoneLeave}
            onclick={() => handleZoneClick(meta.id)}
          >
            <span class="callout__full">
              <strong>{meta.title}</strong>
              <span>· {meta.metric}</span>
              <span>· {meta.subline}</span>
            </span>
            <span class="callout__short">{meta.shortLabel}</span>
          </button>
        {/each}

        <!-- Drag hint pill (fades once user rotates the model) -->
        {#if is3dReady && !hasInteracted && !isCoarsePointer}
          <span class="drag-hint" aria-hidden="true">360° DRAG TO ROTATE · CLICK PANEL TO INSPECT</span>
        {/if}

        <!-- Desktop overlay toolbar (kept inside stage on >= 620px; rendered cleanly below stage on mobile) -->
        {#if is3dReady}
          <div class="stage-controls stage-controls--desktop" role="toolbar" aria-label="3D vehicle diagnostic controls">
            <div class="stage-controls__zones">
              {#each ZONE_BUTTONS as btn (btn.id)}
                <button
                  type="button"
                  class="ctrl-btn"
                  class:is-active={selectedZone === btn.id}
                  style={`--accent: ${btn.color}`}
                  aria-pressed={selectedZone === btn.id}
                  onclick={() => handleZoneClick(btn.id)}
                >
                  <i aria-hidden="true"></i>{btn.label}
                </button>
              {/each}
            </div>
            <div class="stage-controls__actions">
              <button
                type="button"
                class="ctrl-btn ctrl-btn--tool"
                onclick={handleToggleSpin}
                title={autoSpinActive ? 'Pause turntable rotation' : 'Resume turntable rotation'}
              >
                {autoSpinActive ? 'Pause' : 'Spin'}
              </button>
              <button
                type="button"
                class="ctrl-btn ctrl-btn--tool"
                onclick={handleRescan}
                title="Replay LiDAR chassis scan"
              >
                Re-Scan
              </button>
              <button
                type="button"
                class="ctrl-btn ctrl-btn--tool"
                class:is-active={xrayActive}
                style="--accent: #38BDF8"
                aria-pressed={xrayActive}
                onclick={handleToggleXray}
                title="Toggle tactical CAD X-Ray view"
              >
                X-Ray
              </button>
              <button
                type="button"
                class="ctrl-btn ctrl-btn--tool"
                onclick={handleResetCamera}
                title="Reset 360° camera angle"
              >
                Reset
              </button>
            </div>
          </div>
        {/if}
      </div>

      <!-- Mobile-only docked controls below the 3D viewport (zero overlap with truck or callouts) -->
      {#if is3dReady}
        <div class="stage-controls stage-controls--mobile" role="toolbar" aria-label="Mobile 3D vehicle controls">
          <div class="stage-controls__zones">
            {#each ZONE_BUTTONS as btn (btn.id)}
              <button
                type="button"
                class="ctrl-btn"
                class:is-active={selectedZone === btn.id}
                style={`--accent: ${btn.color}`}
                aria-pressed={selectedZone === btn.id}
                onclick={() => handleZoneClick(btn.id)}
              >
                <i aria-hidden="true"></i>{btn.label}
              </button>
            {/each}
          </div>
          <div class="stage-controls__actions">
            <button
              type="button"
              class="ctrl-btn ctrl-btn--tool"
              class:is-active={touchRotateUnlocked}
              style="--accent: #F59E0B"
              onclick={handleToggleTouchRotate}
            >
              {touchRotateUnlocked ? 'Done · Scroll' : '↻ 360° Rotate'}
            </button>
            <button type="button" class="ctrl-btn ctrl-btn--tool" onclick={handleRescan}>Re-Scan</button>
            <button
              type="button"
              class="ctrl-btn ctrl-btn--tool"
              class:is-active={xrayActive}
              style="--accent: #38BDF8"
              aria-pressed={xrayActive}
              onclick={handleToggleXray}
            >
              X-Ray
            </button>
            <button type="button" class="ctrl-btn ctrl-btn--tool" onclick={handleResetCamera}>Reset</button>
          </div>
        </div>
      {/if}
    </div>

    <!-- RIGHT: Capricorn PDF Audit & Live AU Parts table (bidirectional sync with 3D Ute) -->
    <div class="hud-card cockpit-right">
      <div class="feed-head">
        <h2 class="feed-title">CAPRICORN PDF AUDIT &amp; LIVE AU PARTS FEED</h2>
        {#if activeCallout}
          <span class="sync-chip" style={`--accent: ${activeCallout.color}`}>
            SYNCED: {activeCallout.title}
          </span>
        {/if}
      </div>

      <table class="feed-table">
        <thead>
          <tr>
            <th scope="col">Part Description</th>
            <th scope="col">OEM List</th>
            <th scope="col">Live Wrecker / eBay AU</th>
            <th scope="col">Audit Status</th>
          </tr>
        </thead>
        <tbody>
          {#each PARTS_ROWS as row (row.part)}
            {@const rowLocked = is3dReady ? lockedZones[row.zoneId] : true}
            {@const isRowFocused = activeZoneId === row.zoneId}
            <tr
              class="feed-row"
              class:is-focused={isRowFocused}
              style={`--row-accent: ${row.accent}`}
              tabindex="0"
              aria-selected={selectedZone === row.zoneId}
              onmouseenter={() => handleZoneEnter(row.zoneId)}
              onmouseleave={handleZoneLeave}
              onclick={() => handleZoneClick(row.zoneId)}
              onkeydown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleZoneClick(row.zoneId);
                }
              }}
            >
              <td class="col-part">
                <i class="row-dot" aria-hidden="true"></i><span>{row.part}</span>
              </td>
              <td class="col-num col-muted">{row.oem}</td>
              <td class="col-num col-market">
                <span>{row.marketPrice}</span>
                {#if row.marketSource}
                  <small>{row.marketSource}</small>
                {/if}
              </td>
              <td class="col-status" class:is-pending={!rowLocked}>
                {rowLocked ? row.status : '[SCANNING...]'}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>

      {#if activeCallout}
        <div class="diag-strip" style={`--accent: ${activeCallout.color}`}>
          <strong>{activeCallout.metric}</strong>
          <span>{activeCallout.note}</span>
        </div>
      {/if}

      <div class="feed-foot">
        <span class="api-pill">◎ eBay AU + Wrecker API: 14 Live Matches · Verified</span>
        <span class="click-hint">Click any row or 3D panel to inspect</span>
      </div>
    </div>
  </div>

  <!-- Borderless bottom telemetry dock -->
  <div class="dock">
    <a
      href="/downloads/AutoQuote_AU_Client_Sample_Pack.pdf"
      target="_blank"
      rel="noopener"
      class="dock__doc"
      onclick={(e) => {
        if (onJumpToProof) {
          e.preventDefault();
          onJumpToProof();
        }
      }}
    >
      <img
        src="/media/autoquote-a4-proof.webp"
        alt="ATO Tax Invoice A4 sample thumbnail"
        width="40"
        height="52"
        loading="eager"
        decoding="async"
      />
      <div>
        <strong>ATO TAX INVOICE · A$8,789.68 INC-GST</strong>
        <span class="dock-pill">XERO &amp; MYOB SYNCED · CAPRICORN APPROVED</span>
      </div>
    </a>

    <div class="dock__speed" aria-label="90 minutes manual estimation versus 88 seconds AutoQuote AU">
      <div class="spd-row">
        <span class="spd-lbl"><strong>90m</strong> MANUAL ESTIMATION</span>
        <span class="spd-ticks" aria-hidden="true">
          {#each OLD_TICKS as t}
            <i class="tk-old" data-t={t}></i>
          {/each}
        </span>
        <span class="spd-end">90m</span>
      </div>
      <div class="spd-row">
        <span class="spd-lbl spd-lbl--emerald"><strong>88s</strong> AUTOQUOTE</span>
        <span class="spd-ticks spd-ticks--short" aria-hidden="true">
          {#each NEW_TICKS as t}
            <i class="tk-new" data-t={t}></i>
          {/each}
        </span>
        <span class="spd-meta">Photo Triage (18s) · Live Parts (24s) · Capricorn Audit (14s) · Compliance (32s)</span>
      </div>
    </div>

    <div class="dock__edge">
      <span class="edge-pill">0.4s Cloudflare Edge · Melbourne, VIC</span>
      <span class="edge-sub">91.7% Recall · 0.0% Glare · 163 AU Makes</span>
    </div>
  </div>
</div>

<style lang="scss">
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .cockpit-shell {
    width: 100%;
    scroll-margin-top: 88px;
  }

  .cockpit-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;

    @media (min-width: 1060px) {
      grid-template-columns: minmax(0, 1.32fr) minmax(0, 1fr);
      align-items: stretch;
    }
  }

  /* LEFT CARD */
  .cockpit-left {
    display: flex;
    flex-direction: column;
    overflow: hidden;

    &__top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 12px;
      padding: 16px 18px 0;
    }
  }

  .triage-chip {
    font-family: 'JetBrains Mono', monospace;
    font-size: 10.5px;
    font-weight: 500;
    letter-spacing: 0.04em;
    color: #8b95a5;
    font-variant-numeric: tabular-nums;
  }

  .recall-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 9px;
    border-radius: 999px;
    background: rgba(16, 185, 129, 0.08);
    border: 1px solid rgba(16, 185, 129, 0.24);
    color: #10b981;
    font-family: 'JetBrains Mono', monospace;
    font-size: 10px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    transition: color 220ms ease, border-color 220ms ease, background 220ms ease;

    i {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: currentColor;
      box-shadow: 0 0 8px currentColor;
    }

    &.is-scanning {
      color: #38bdf8;
      background: rgba(56, 189, 248, 0.1);
      border-color: rgba(56, 189, 248, 0.38);

      @media (prefers-reduced-motion: no-preference) {
        i {
          animation: lidar-pulse 0.9s ease-in-out infinite;
        }
      }
    }
  }

  @keyframes lidar-pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.35; transform: scale(0.75); }
  }

  .vehicle-stage {
    position: relative;
    aspect-ratio: 16 / 10;
    min-height: 330px;
    background:
      radial-gradient(ellipse 68% 48% at 50% 56%, rgba(30, 41, 59, 0.24), transparent 72%),
      #05070b;
    margin: 10px 12px 12px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.08);
    overflow: hidden;
    content-visibility: auto;
    contain-intrinsic-size: auto none auto 380px;
    transition: border-color 260ms ease;

    &.is-xray {
      background:
        radial-gradient(ellipse 72% 58% at 50% 56%, rgba(14, 116, 144, 0.22), transparent 72%),
        linear-gradient(rgba(56, 189, 248, 0.04) 1px, transparent 1px),
        linear-gradient(90deg, rgba(56, 189, 248, 0.04) 1px, transparent 1px),
        #040912;
      background-size: auto, 28px 28px, 28px 28px, auto;
      border-color: rgba(56, 189, 248, 0.32);
    }
  }

  .vehicle-img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
    pointer-events: none;
    -webkit-mask-image: radial-gradient(ellipse 84% 80% at 50% 52%, #000 58%, transparent 100%);
    mask-image: radial-gradient(ellipse 84% 80% at 50% 52%, #000 58%, transparent 100%);
    transition: opacity 180ms ease-out;
  }

  .webgl-mount {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    transition: opacity 180ms ease-out;
    touch-action: none;

    &.is-scroll-safe {
      touch-action: pan-y;
    }

    :global(.aq88-webgl-canvas) {
      display: block;
      width: 100%;
      height: 100%;
      outline: none;
    }
  }

  .vehicle-stage.is-3d-ready {
    .vehicle-img {
      opacity: 0;
    }

    .webgl-mount {
      opacity: 1;
    }
  }

  .scan-progress {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 2px;
    background: rgba(56, 189, 248, 0.14);
    pointer-events: none;
    z-index: 6;

    span {
      display: block;
      height: 100%;
      background: linear-gradient(90deg, rgba(56, 189, 248, 0.35), #38bdf8, #e0f2fe);
      box-shadow: 0 0 10px rgba(56, 189, 248, 0.9);
      transition: width 80ms linear;
    }
  }

  .leaders {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    z-index: 4;

    @media (max-width: 619px) {
      display: none;
    }
  }

  .callout {
    position: absolute;
    z-index: 5;
    padding: 5px 8px;
    border-radius: 6px;
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    font-family: 'JetBrains Mono', monospace;
    font-size: 9.5px;
    line-height: 1.38;
    font-variant-numeric: tabular-nums;
    text-align: left;
    cursor: pointer;
    transition: opacity 220ms ease, transform 200ms ease, box-shadow 200ms ease, border-color 200ms ease;

    &:disabled {
      cursor: default;
    }

    &:focus-visible {
      outline: 2px solid #e2e8f0;
      outline-offset: 2px;
    }

    &.is-hidden {
      opacity: 0;
      transform: translateY(4px);
      pointer-events: none;
    }

    &.is-dimmed {
      opacity: 0.34;
    }

    &.is-focused {
      transform: scale(1.03);
      box-shadow: 0 0 16px rgba(56, 189, 248, 0.22);
    }

    &__full {
      display: flex;
      flex-direction: column;

      strong {
        font-size: 9.5px;
        letter-spacing: 0.03em;
        margin-bottom: 1px;
      }
    }

    &__short {
      display: none;
    }

    @media (max-width: 619px) {
      padding: 3px 6px;
      font-size: 8.5px;

      &__full { display: none; }
      &__short { display: inline; font-weight: 600; white-space: nowrap; }
    }

    &--tl { left: 2%; top: 4.5%; }
    &--tr { right: 2%; top: 4.5%; }
    &--bl {
      left: 2%;
      bottom: 13.5%;

      @media (max-width: 619px) { bottom: 3.5%; }
    }
    &--br {
      right: 2%;
      bottom: 13.5%;

      @media (max-width: 619px) { bottom: 3.5%; }
    }

    &--bumper {
      background: rgba(28, 8, 12, 0.78);
      border: 1px solid rgba(239, 68, 68, 0.5);
      color: #fca5a5;
      strong { color: #fecaca; }
      &.is-focused { border-color: #ef4444; box-shadow: 0 0 16px rgba(239, 68, 68, 0.38); }
    }

    &--guard {
      background: rgba(28, 19, 6, 0.78);
      border: 1px solid rgba(245, 158, 11, 0.5);
      color: #fde68a;
      strong { color: #fef3c7; }
      &.is-focused { border-color: #f59e0b; box-shadow: 0 0 16px rgba(245, 158, 11, 0.38); }
    }

    &--adas {
      background: rgba(7, 22, 34, 0.8);
      border: 1px solid rgba(56, 189, 248, 0.5);
      color: #bae6fd;
      strong { color: #e0f2fe; }
      &.is-focused { border-color: #38bdf8; box-shadow: 0 0 16px rgba(56, 189, 248, 0.38); }
    }

    &--rail {
      background: rgba(6, 26, 18, 0.8);
      border: 1px solid rgba(16, 185, 129, 0.5);
      color: #a7f3d0;
      strong { color: #d1fae5; }
      &.is-focused { border-color: #10b981; box-shadow: 0 0 16px rgba(16, 185, 129, 0.38); }
    }
  }

  .drag-hint {
    position: absolute;
    left: 50%;
    top: 5%;
    transform: translateX(-50%);
    z-index: 4;
    padding: 3px 9px;
    border-radius: 999px;
    background: rgba(10, 14, 22, 0.72);
    border: 1px solid rgba(148, 163, 184, 0.2);
    color: #94a3b8;
    font-family: 'JetBrains Mono', monospace;
    font-size: 9px;
    letter-spacing: 0.06em;
    pointer-events: none;
    white-space: nowrap;

    @media (max-width: 780px) {
      display: none;
    }
  }

  .stage-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px;

    &--desktop {
      position: absolute;
      left: 8px;
      right: 8px;
      bottom: 8px;
      z-index: 6;
      pointer-events: none;

      @media (max-width: 619px) {
        display: none;
      }
    }

    &--mobile {
      display: none;
      padding: 0 12px 12px;
      gap: 8px;

      @media (max-width: 619px) {
        display: flex;
        flex-direction: column;
        align-items: stretch;
      }
    }

    &__zones,
    &__actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 5px;
      pointer-events: auto;
    }
  }

  .ctrl-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 8px;
    border-radius: 5px;
    background: rgba(9, 13, 20, 0.84);
    border: 1px solid rgba(148, 163, 184, 0.22);
    color: #cbd5e1;
    font-family: 'JetBrains Mono', monospace;
    font-size: 9.5px;
    font-weight: 500;
    cursor: pointer;
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    transition: border-color 160ms ease, color 160ms ease, background 160ms ease;

    i {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--accent, #94a3b8);
      box-shadow: 0 0 6px var(--accent, transparent);
    }

    &:hover {
      border-color: var(--accent, #38bdf8);
      color: #f8fafc;
    }

    &:active {
      scale: 0.97;
    }

    &.is-active {
      border-color: var(--accent, #38bdf8);
      background: rgba(15, 23, 42, 0.94);
      color: #f8fafc;
      box-shadow: 0 0 10px rgba(56, 189, 248, 0.22);
    }

    &--tool {
      color: #94a3b8;
    }

    &:focus-visible {
      outline: 2px solid #e2e8f0;
      outline-offset: 2px;
    }

    @media (pointer: coarse) {
      min-height: 32px;
      padding: 6px 9px;
      font-size: 10px;
    }
  }

  /* RIGHT CARD */
  .cockpit-right {
    padding: 18px 20px;
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: hidden;
  }

  .feed-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 10px;
  }

  .feed-title {
    margin: 0;
    font-family: 'JetBrains Mono', monospace;
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #94a3b8;
  }

  .sync-chip {
    font-family: 'JetBrains Mono', monospace;
    font-size: 9px;
    font-weight: 600;
    padding: 2px 7px;
    border-radius: 4px;
    color: var(--accent, #38bdf8);
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid var(--accent, rgba(56, 189, 248, 0.4));
    white-space: nowrap;
  }

  .feed-table {
    width: 100%;
    border-collapse: collapse;

    th {
      text-align: left;
      padding: 8px 8px 10px 0;
      font-size: 10px;
      font-weight: 500;
      color: #5b6472;
      border-bottom: 1px solid rgba(255, 255, 255, 0.065);
      white-space: nowrap;

      &:last-child {
        padding-right: 0;
        text-align: right;
      }
    }

    td {
      padding: 15px 8px 15px 0;
      font-size: 12px;
      color: #e2e8f0;
      border-bottom: 1px solid rgba(255, 255, 255, 0.05);
      vertical-align: middle;

      &:last-child {
        padding-right: 0;
        text-align: right;
      }
    }

    @media (max-width: 599px) {
      thead { display: none; }

      tr {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 4px 10px;
        padding: 14px 6px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.05);
      }

      td {
        padding: 0;
        border-bottom: none;
      }

      td:nth-child(1) { grid-column: 1; grid-row: 1; }
      td:nth-child(4) { grid-column: 2; grid-row: 1; text-align: right; }
      td:nth-child(2) { grid-column: 1; grid-row: 2; font-size: 11px; }
      td:nth-child(2)::before { content: 'OEM '; color: #5b6472; }
      td:nth-child(3) { grid-column: 2; grid-row: 2; text-align: right; font-size: 11px; color: #8b95a5; }
    }
  }

  .feed-row {
    cursor: pointer;
    transition: background 160ms ease, box-shadow 160ms ease;

    &:hover,
    &:focus-visible,
    &.is-focused {
      background: rgba(255, 255, 255, 0.035);
      box-shadow: inset 2px 0 0 var(--row-accent, #38bdf8);
      outline: none;
    }

    &.is-focused .row-dot {
      box-shadow: 0 0 8px var(--row-accent, #38bdf8);
    }
  }

  .row-dot {
    display: inline-block;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    margin-right: 7px;
    background: var(--row-accent, #10b981);
    vertical-align: middle;
    flex-shrink: 0;
  }

  .col-part {
    color: #f8fafc;
    font-weight: 500;
    padding-left: 6px;
    white-space: nowrap;
  }

  .col-num {
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: 11px;
    color: #cbd5e1;
    white-space: nowrap;
  }

  .col-market {
    span {
      display: block;
      color: #f8fafc;
      font-weight: 500;
    }

    small {
      display: block;
      margin-top: 2px;
      font-size: 9.5px;
      color: #64748b;
    }
  }

  .col-muted {
    color: #8b95a5;
  }

  .col-status {
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: 11px;
    font-weight: 500;
    color: #10b981;
    white-space: nowrap;

    &.is-pending {
      color: #38bdf8;
    }
  }

  .diag-strip {
    margin-top: 12px;
    padding: 9px 11px;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.03);
    border-left: 2px solid var(--accent, #38bdf8);
    font-family: 'JetBrains Mono', monospace;
    font-size: 10.5px;
    display: flex;
    flex-wrap: wrap;
    gap: 6px 12px;
    align-items: center;

    strong {
      color: var(--accent, #38bdf8);
    }

    span {
      color: #cbd5e1;
    }
  }

  .feed-foot {
    margin-top: auto;
    padding-top: 18px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .api-pill {
    display: inline-flex;
    align-items: center;
    padding: 5px 10px;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid rgba(255, 255, 255, 0.065);
    font-family: 'JetBrains Mono', monospace;
    font-size: 10.5px;
    color: #8b95a5;
  }

  .click-hint {
    font-family: 'JetBrains Mono', monospace;
    font-size: 9.5px;
    color: #5b6472;
  }

  /* BOTTOM TELEMETRY DOCK (no box) */
  .dock {
    margin-top: 28px;
    padding-top: 22px;
    border-top: 1px solid rgba(255, 255, 255, 0.065);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
    align-items: center;

    @media (min-width: 1020px) {
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: 28px;
    }

    &__doc {
      display: flex;
      align-items: center;
      gap: 12px;
      text-decoration: none;
      color: #f8fafc;

      img {
        width: 40px;
        height: 52px;
        object-fit: cover;
        border-radius: 3px;
        box-shadow: 0 8px 20px rgba(0, 0, 0, 0.65);
        flex-shrink: 0;
      }

      strong {
        display: block;
        font-family: 'JetBrains Mono', monospace;
        font-variant-numeric: tabular-nums;
        font-size: 11.5px;
        font-weight: 600;
        letter-spacing: 0.02em;
      }
    }

    &__speed {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;

      @media (min-width: 1020px) {
        padding: 0 24px;
        border-left: 1px solid rgba(255, 255, 255, 0.065);
        border-right: 1px solid rgba(255, 255, 255, 0.065);
      }
    }

    &__edge {
      display: flex;
      flex-direction: column;
      gap: 5px;
      align-items: flex-start;

      @media (min-width: 1020px) {
        align-items: flex-end;
      }
    }
  }

  .dock-pill {
    display: inline-block;
    margin-top: 5px;
    padding: 3px 7px;
    border-radius: 4px;
    background: rgba(16, 185, 129, 0.08);
    border: 1px solid rgba(16, 185, 129, 0.24);
    color: #10b981;
    font-family: 'JetBrains Mono', monospace;
    font-size: 9.5px;
    font-weight: 600;
  }

  .spd-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: 10.5px;
    color: #8b95a5;
  }

  .spd-lbl {
    min-width: 148px;
    strong { color: #e2e8f0; }

    &--emerald {
      color: #10b981;
      strong { color: #10b981; }
    }
  }

  .spd-ticks {
    display: flex;
    align-items: center;
    gap: 3px;
    flex: 1;
    min-width: 0;
    overflow: hidden;

    &--short {
      flex: 0 0 auto;
      overflow: visible;
    }
  }

  .tk-old {
    width: 2px;
    height: 11px;
    background: #334155;
    display: inline-block;
    flex-shrink: 0;
  }

  .tk-new {
    width: 2px;
    height: 11px;
    background: #10b981;
    box-shadow: 0 0 4px rgba(16, 185, 129, 0.6);
    display: inline-block;
    flex-shrink: 0;
  }

  .spd-end {
    color: #8b95a5;
    font-weight: 600;
  }

  .spd-meta {
    font-family: 'Inter', sans-serif;
    font-size: 11px;
    color: #5b6472;
  }

  .edge-pill {
    padding: 4px 10px;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid rgba(255, 255, 255, 0.065);
    font-family: 'JetBrains Mono', monospace;
    font-size: 10.5px;
    color: #cbd5e1;
    white-space: nowrap;
  }

  .edge-sub {
    font-family: 'JetBrains Mono', monospace;
    font-size: 10px;
    color: #5b6472;
    white-space: nowrap;
  }
</style>
