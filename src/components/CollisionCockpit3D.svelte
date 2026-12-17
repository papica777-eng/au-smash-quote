<script lang="ts">
  import { onMount } from 'svelte';
  import type {
    DiagnosticZoneId,
    ProjectedAnchor,
    ShowroomEngineHandle,
  } from '../lib/aq88ShowroomEngine';

  interface ZoneHudMeta {
    title: string;
    metaLine: string;
    warnLine: string;
    colorHex: string;
  }

  const ZONE_HUD_META: Record<DiagnosticZoneId, ZoneHudMeta> = {
    bumper: {
      title: 'FR-BUMPER • MPN EB3B-17757 • 86% REPLACE',
      metaLine: 'OEM A$2,850 → AU WRECKER A$1,420',
      warnLine: 'SAVED A$1,430 • CAPRICORN VERIFIED',
      colorHex: '#FF4422',
    },
    guard: {
      title: 'R/H FRONT GUARD • 54% REPAIR',
      metaLine: 'NTAR 3.8H • VIC SALVAGE A$680',
      warnLine: 'ADAS RADAR CHECK REQUIRED',
      colorHex: '#FF8A00',
    },
    door: {
      title: 'FRONT DOOR SKIN • 32% BLEND',
      metaLine: 'NTAR 2.6H • 2K CLEARCOAT BLEND A$410',
      warnLine: 'SPECTRO COLOUR MATCH • 0.0% GLARE',
      colorHex: '#F59E0B',
    },
    adas: {
      title: 'ADAS FRONT RADAR • CALIBRATION',
      metaLine: 'PRE/POST SCAN • OEM CALIB A$580',
      warnLine: 'EX CHINA BACKORDER AVOIDED',
      colorHex: '#F59E0B',
    },
    rail: {
      title: 'CHASSIS RAIL • 0.0% DEV • WOVR PASS',
      metaLine: 'IAG / NRMA 65% PAV THRESHOLD: PASS',
      warnLine: 'SHA-256 STRUCTURAL SEAL READY',
      colorHex: '#10B981',
    },
  };

  interface Props {
    resellerCode?: string;
    onOpenTrial?: () => void;
    onJumpToProof?: () => void;
    onJumpToMoments?: () => void;
  }

  let { resellerCode = '', onOpenTrial, onJumpToProof, onJumpToMoments }: Props = $props();

  interface DraftRow {
    id: DiagnosticZoneId;
    label: string;
    oldPrice: string;
    newPrice: string;
    tag: string;
    accent: string;
  }

  const DRAFT_ROWS: readonly DraftRow[] = [
    {
      id: 'bumper',
      label: 'Front Bumper Assy:',
      oldPrice: 'A$2,850',
      newPrice: 'A$1,420',
      tag: '[MATCHED]',
      accent: '#FF4422',
    },
    {
      id: 'guard',
      label: 'R/H Front Guard:',
      oldPrice: 'A$1,240',
      newPrice: 'A$680',
      tag: '[VIC STOCK]',
      accent: '#FF8A00',
    },
    {
      id: 'door',
      label: 'Front Door & Blend:',
      oldPrice: 'A$690',
      newPrice: 'A$410',
      tag: '[APPROVED]',
      accent: '#F59E0B',
    },
    {
      id: 'rail',
      label: 'Chassis Sill & ADAS:',
      oldPrice: 'A$580',
      newPrice: '0.0% DEV',
      tag: '[WOVR PASS]',
      accent: '#10B981',
    },
  ];

  let stageEl: HTMLDivElement | undefined = $state();
  let webglMountEl: HTMLDivElement | undefined = $state();
  let hoverCardEl: HTMLDivElement | undefined = $state();

  let is3dReady = $state(false);
  let webglFailed = $state(false);
  let xrayActive = $state(false);
  let autoSpinActive = $state(false);
  let isCoarsePointer = $state(false);
  let touchRotateUnlocked = $state(false);
  let hasInteracted = $state(false);

  let activeZoneId = $state<DiagnosticZoneId | null>('guard');
  let activeSource = $state<'auto' | 'hover' | 'select'>('auto');
  let selectedZone = $state<DiagnosticZoneId | null>(null);
  let activeAnchor = $state<ProjectedAnchor | null>(null);

  let stageWidth = $state(1280);
  let stageHeight = $state(620);
  let cardAnchor = $state<[number, number]>([340, 128]);

  let engineHandle: ShowroomEngineHandle | null = null;

  const activeSpec = $derived<ZoneHudMeta | null>(
    activeZoneId ? (ZONE_HUD_META[activeZoneId] ?? null) : null
  );

  const leaderPath = $derived.by(() => {
    if (!is3dReady || !activeSpec || !activeAnchor || !activeAnchor.visible) return null;
    const x1 = cardAnchor[0];
    const y1 = cardAnchor[1];
    const elbowX = x1 + 26;
    const tx = activeAnchor.x;
    const ty = activeAnchor.y;
    return {
      points: `${x1.toFixed(1)},${y1.toFixed(1)} ${elbowX.toFixed(1)},${y1.toFixed(1)} ${tx.toFixed(1)},${ty.toFixed(1)}`,
      tx: tx.toFixed(1),
      ty: ty.toFixed(1),
    };
  });

  const politeAnnouncement = $derived(
    activeSpec
      ? `${activeSpec.title}. ${activeSpec.metaLine}. ${activeSpec.warnLine}.`
      : 'AQ-88 3D Collision Showroom ready.'
  );

  function measureHoverCardAnchor() {
    if (!hoverCardEl || hoverCardEl.offsetWidth === 0) return;
    cardAnchor = [
      hoverCardEl.offsetLeft + hoverCardEl.offsetWidth,
      hoverCardEl.offsetTop + hoverCardEl.offsetHeight * 0.44,
    ];
  }

  function handleRowEnter(id: DiagnosticZoneId) {
    engineHandle?.setExternalHover(id);
  }

  function handleRowLeave() {
    engineHandle?.setExternalHover(null);
  }

  function handleRowClick(id: DiagnosticZoneId) {
    if (!engineHandle) return;
    const next = selectedZone === id ? null : id;
    selectedZone = next;
    if (next !== null) autoSpinActive = false;
    engineHandle.focusZone(next);
  }

  function handleToggleSpin() {
    if (!engineHandle) return;
    autoSpinActive = !autoSpinActive;
    if (autoSpinActive && selectedZone !== null) {
      selectedZone = null;
      engineHandle.resetCamera();
    }
    engineHandle.setAutoRotate(autoSpinActive);
  }

  function handleToggleXray() {
    if (!engineHandle) return;
    xrayActive = !xrayActive;
    engineHandle.setXrayMode(xrayActive);
  }

  function handleToggleTouchRotate() {
    if (!engineHandle) return;
    touchRotateUnlocked = !touchRotateUnlocked;
    engineHandle.setInteractive(touchRotateUnlocked);
  }

  function handleResetView() {
    if (!engineHandle) return;
    selectedZone = null;
    engineHandle.triggerTour();
  }

  onMount(() => {
    const stage = stageEl;
    const mount = webglMountEl;
    if (!stage || !mount) return;

    let disposed = false;
    let isOffscreen = false;
    let isDocHidden = document.hidden;

    isCoarsePointer =
      window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;

    const syncPausedState = () => {
      if (!engineHandle) return;
      if (isOffscreen || isDocHidden) {
        engineHandle.pause();
      } else {
        engineHandle.resume();
      }
    };

    const sizeRo = new ResizeObserver(() => {
      stageWidth = Math.max(stage.clientWidth, 1);
      stageHeight = Math.max(stage.clientHeight, 1);
      measureHoverCardAnchor();
    });
    sizeRo.observe(stage);
    stageWidth = Math.max(stage.clientWidth, 320);
    stageHeight = Math.max(stage.clientHeight, 300);
    measureHoverCardAnchor();

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && selectedZone !== null) {
        handleResetView();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const onCvChange = (ev: Event) => {
      isOffscreen = Boolean((ev as Event & { skipped?: boolean }).skipped);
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
            requestAnimationFrame(() => measureHoverCardAnchor());
          },
          onError() {
            if (disposed) return;
            webglFailed = true;
          },
          onActiveZoneChange(zoneId, source) {
            if (disposed) return;
            activeZoneId = zoneId;
            activeSource = source;
            if (source === 'select') {
              selectedZone = zoneId;
            } else if (selectedZone !== null && source !== 'select') {
              selectedZone = null;
            }
            requestAnimationFrame(() => measureHoverCardAnchor());
          },
          onUserInteract() {
            if (disposed) return;
            hasInteracted = true;
            autoSpinActive = false;
          },
          onAnchorProjected(_zoneId, anchor) {
            if (disposed) return;
            activeAnchor = anchor;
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
      } catch {
        if (!disposed) {
          webglFailed = true;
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

<div class="nfs-hero" id="telemetry-stage">
  <span class="sr-only" aria-live="polite">{politeAnnouncement}</span>

  <!-- FULL-BLEED 3D UNDERGROUND CONCRETE GARAGE & AQ-88 TURNTABLE -->
  <div
    class="nfs-bay"
    class:is-3d-ready={is3dReady}
    bind:this={stageEl}
  >
    <!-- Instant 0ms SSR garage poster (crossfades cleanly into live 3D garage) -->
    <img
      src="/media/aq88-nfs-garage-poster.webp"
      alt="AQ-88 RHD 4x4 dual-cab ute inside underground concrete collision showroom"
      width="1440"
      height="780"
      fetchpriority="high"
      decoding="async"
      class="nfs-poster"
    />

    <!-- Live Three.js WebGL Mount -->
    <div
      class="webgl-mount"
      class:is-scroll-safe={isCoarsePointer && !touchRotateUnlocked}
      bind:this={webglMountEl}
    ></div>

    {#if resellerCode}
      <div class="partner-banner" role="status">
        <span>Partner Attribution: <strong>{resellerCode}</strong></span>
        <button type="button" onclick={() => onOpenTrial?.()}>Launch Trial →</button>
      </div>
    {/if}

    <!-- Dynamic 1px White Angled SVG Leader Line (links 3D panel surface to floating HUD card) -->
    <svg
      class="hud-svg"
      viewBox={`0 0 ${stageWidth} ${stageHeight}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {#if leaderPath}
        <polyline
          points={leaderPath.points}
          fill="none"
          stroke="rgba(255, 255, 255, 0.78)"
          stroke-width="1.15"
        />
        <circle cx={leaderPath.tx} cy={leaderPath.ty} r="3.2" fill="#FFFFFF" />
        <circle
          cx={leaderPath.tx}
          cy={leaderPath.ty}
          r="8"
          fill="none"
          stroke="rgba(255, 255, 255, 0.42)"
          stroke-width="1"
        />
      {/if}
    </svg>

    <!-- Upper-Left Floating Translucent Glass Diagnostic HUD Callout -->
    <div
      class="hover-hud"
      class:is-visible={Boolean(activeSpec)}
      style={`--zone-color: ${activeSpec?.colorHex ?? '#F59E0B'}`}
      bind:this={hoverCardEl}
    >
      {#if activeSpec}
        <div class="hover-hud__title">{activeSpec.title}</div>
        <div class="hover-hud__meta">{activeSpec.metaLine}</div>
        <div class="hover-hud__warn">{activeSpec.warnLine}</div>
      {/if}
    </div>

    <!-- Desktop Right-Side Floating Translucent Glass LIVE AUTO-DRAFT • 88s Card -->
    <aside class="draft-card draft-card--desktop" aria-label="Live 88-second collision auto-draft">
      <div class="draft-card__head">
        <span class="draft-card__status">
          <i class="live-dot" aria-hidden="true"></i>LIVE AUTO-DRAFT • 88s
        </span>
        <div class="draft-card__tools">
          <button
            type="button"
            class="mini-tool"
            class:is-on={autoSpinActive}
            onclick={handleToggleSpin}
            title={autoSpinActive ? 'Pause 360° turntable' : 'Spin 360° turntable'}
          >
            {autoSpinActive ? 'Pause' : '360°'}
          </button>
          <button
            type="button"
            class="mini-tool"
            class:is-on={xrayActive}
            aria-pressed={xrayActive}
            onclick={handleToggleXray}
            title="Toggle CAD X-Ray wireframe"
          >
            X-Ray
          </button>
          {#if selectedZone !== null || hasInteracted}
            <button
              type="button"
              class="mini-tool"
              onclick={handleResetView}
              title="Reset garage camera"
            >
              ↺
            </button>
          {/if}
        </div>
      </div>

      <div class="draft-card__rows">
        {#each DRAFT_ROWS as row (row.id)}
          {@const isActive = activeZoneId === row.id}
          <button
            type="button"
            class="draft-row"
            class:is-active={isActive}
            style={`--row-accent: ${row.accent}`}
            onmouseenter={() => handleRowEnter(row.id)}
            onmouseleave={handleRowLeave}
            onclick={() => handleRowClick(row.id)}
          >
            <span class="draft-row__label">{row.label}</span>
            <span class="draft-row__val">
              <s>{row.oldPrice}</s> → <strong>{row.newPrice}</strong> <em>{row.tag}</em>
            </span>
          </button>
        {/each}
      </div>

      <div class="draft-card__total">
        <span>ATO TAX INVOICE:</span>
        <div>
          <strong>A$8,789.68</strong> <small>INC-GST</small>
        </div>
      </div>

      <button type="button" class="draft-card__cta" onclick={() => onOpenTrial?.()}>
        Launch 2-Hr Trial
      </button>

      <div class="draft-card__sublinks">
        <a
          href="/downloads/AutoQuote_AU_Client_Sample_Pack.pdf"
          target="_blank"
          rel="noopener"
          onclick={(e) => {
            if (onJumpToProof) {
              e.preventDefault();
              onJumpToProof();
            }
          }}
        >
          ↓ Sample A4 PDF
        </a>
        <span>Capricorn &amp; Xero Ready</span>
      </div>
    </aside>

    <!-- Mobile Touch Controls Pill Overlay -->
    {#if is3dReady}
      <div class="mobile-bay-tools">
        <button
          type="button"
          class="mini-tool"
          class:is-on={touchRotateUnlocked}
          onclick={handleToggleTouchRotate}
        >
          {touchRotateUnlocked ? 'Done · Scroll' : '↻ 360° Rotate'}
        </button>
        <button
          type="button"
          class="mini-tool"
          class:is-on={xrayActive}
          aria-pressed={xrayActive}
          onclick={handleToggleXray}
        >
          X-Ray
        </button>
        {#if selectedZone !== null}
          <button type="button" class="mini-tool" onclick={handleResetView}>Reset</button>
        {/if}
      </div>
    {/if}

    <!-- Subtle Turntable Caption -->
    <div class="turntable-hint" aria-hidden="true">
      {#if activeSource === 'select'}
        PANEL LOCKED • CLICK AGAIN OR PRESS ESC TO EXIT
      {:else}
        360° DRAG TO ROTATE • HOVER PANEL TO LOCALISE
      {/if}
    </div>
  </div>

  <!-- BOTTOM #030406 ARCHITECTURAL EDITORIAL BAND -->
  <div class="editorial-band">
    <div class="editorial-band__inner">
      <div class="editorial-band__copy">
        <span class="editorial-eyebrow">AUTOQUOTE AUSTRALIA • 163 MAKES LIVE • 91.7% RECALL</span>
        <h1 id="ob-hero-title">
          Transforming Australian Collision Repair<br />with 88-Second Intelligence.
        </h1>
        <p class="editorial-sub">
          AI visual triage, live AU wrecker feeds, and 1-click Capricorn PDF auditing.
        </p>
      </div>

      <div class="editorial-band__right">
        <a
          href="/downloads/AutoQuote_AU_Client_Sample_Pack.pdf"
          target="_blank"
          rel="noopener"
          class="sample-pill"
        >
          ↓ Download A4 Sample PDF
        </a>
        <button
          type="button"
          class="scroll-down-btn"
          aria-label="Scroll to workflow details"
          onclick={() => onJumpToMoments?.()}
        >
          ↓
        </button>
      </div>
    </div>
  </div>

  <!-- Mobile Stacked Auto-Draft Card (clean thumb-friendly telemetry below 3D garage on phones) -->
  <div class="draft-card draft-card--mobile">
    <div class="draft-card__head">
      <span class="draft-card__status">
        <i class="live-dot" aria-hidden="true"></i>LIVE AUTO-DRAFT • 88s
      </span>
      <span class="mobile-sync-tag">XERO &amp; CAPRICORN</span>
    </div>
    <div class="draft-card__rows">
      {#each DRAFT_ROWS as row (row.id)}
        {@const isActive = activeZoneId === row.id}
        <button
          type="button"
          class="draft-row"
          class:is-active={isActive}
          style={`--row-accent: ${row.accent}`}
          onclick={() => handleRowClick(row.id)}
        >
          <span class="draft-row__label">{row.label}</span>
          <span class="draft-row__val">
            <s>{row.oldPrice}</s> → <strong>{row.newPrice}</strong> <em>{row.tag}</em>
          </span>
        </button>
      {/each}
    </div>
    <div class="draft-card__total">
      <span>ATO TAX INVOICE:</span>
      <div>
        <strong>A$8,789.68</strong> <small>INC-GST</small>
      </div>
    </div>
    <button type="button" class="draft-card__cta" onclick={() => onOpenTrial?.()}>
      Launch 2-Hr Free Trial (No Card) →
    </button>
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

  .nfs-hero {
    position: relative;
    width: 100%;
    background: #030406;
    display: flex;
    flex-direction: column;

    @media (min-width: 920px) {
      height: 100dvh;
      min-height: 700px;
      max-height: 1040px;
    }
  }

  .nfs-bay {
    position: relative;
    width: 100%;
    height: 390px;
    background:
      radial-gradient(ellipse 74% 58% at 48% 46%, #181d25 0%, #06080c 74%),
      #06080c;
    overflow: hidden;
    content-visibility: auto;
    contain-intrinsic-size: auto none auto 560px;

    @media (min-width: 640px) {
      height: 480px;
    }

    @media (min-width: 920px) {
      flex: 1 1 auto;
      height: auto;
      min-height: 500px;
    }
  }

  .nfs-poster {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 54%;
    display: block;
    pointer-events: none;
    transition: opacity 260ms ease-out;
  }

  .webgl-mount {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    transition: opacity 260ms ease-out;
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

  .nfs-bay.is-3d-ready {
    .nfs-poster {
      opacity: 0;
    }

    .webgl-mount {
      opacity: 1;
    }
  }

  .partner-banner {
    position: absolute;
    top: 66px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 8;
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 5px 12px;
    border-radius: 999px;
    background: rgba(10, 14, 20, 0.86);
    border: 1px solid rgba(245, 158, 11, 0.35);
    backdrop-filter: blur(10px);
    font-family: 'JetBrains Mono', monospace;
    font-size: 10.5px;
    color: #e2e8f0;

    strong {
      color: #f59e0b;
    }

    button {
      background: none;
      border: none;
      color: #f59e0b;
      font-weight: 600;
      font-size: 10.5px;
      cursor: pointer;
      padding: 0;
    }
  }

  .hud-svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    z-index: 4;

    @media (max-width: 919px) {
      display: none;
    }
  }

  /* Upper-Left Floating Translucent Glass Diagnostic HUD Callout */
  .hover-hud {
    position: absolute;
    top: 66px;
    left: 14px;
    z-index: 5;
    pointer-events: none;
    padding: 8px 11px;
    max-width: calc(100% - 28px);
    background: rgba(11, 14, 20, 0.80);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    border: 1px solid rgba(255, 255, 255, 0.17);
    border-radius: 7px;
    box-shadow: 0 18px 42px rgba(0, 0, 0, 0.62);
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: 9.5px;
    line-height: 1.5;
    letter-spacing: 0.03em;
    opacity: 0;
    transform: translateY(4px);
    transition: opacity 180ms ease, transform 180ms ease;

    @media (min-width: 920px) {
      top: 94px;
      left: clamp(28px, 6.2vw, 96px);
      padding: 12px 16px;
      font-size: 11px;
      line-height: 1.58;
      max-width: 320px;
    }

    &.is-visible {
      opacity: 1;
      transform: translateY(0);
    }

    &__title {
      color: #ffffff;
      font-weight: 600;
    }

    &__meta {
      color: #cbd5e1;
    }

    &__warn {
      color: var(--zone-color, #f59e0b);
      font-weight: 500;
    }
  }

  /* Floating Right-Side Translucent Glass LIVE AUTO-DRAFT • 88s Card */
  .draft-card {
    background: rgba(11, 14, 20, 0.82);
    backdrop-filter: blur(16px);
    -webkit-backdrop-filter: blur(16px);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 8px;
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.72);

    &--desktop {
      display: none;

      @media (min-width: 920px) {
        display: flex;
        flex-direction: column;
        position: absolute;
        top: 88px;
        right: clamp(24px, 4vw, 60px);
        z-index: 6;
        width: 294px;
        padding: 15px 16px;
      }
    }

    &--mobile {
      display: flex;
      flex-direction: column;
      margin: 0 16px 22px;
      padding: 15px 16px;

      @media (min-width: 920px) {
        display: none;
      }
    }

    &__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 10px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      margin-bottom: 6px;
    }

    &__status {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 10.5px;
      font-weight: 600;
      letter-spacing: 0.04em;
      color: #f1f5f9;
    }

    &__tools {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    &__rows {
      display: flex;
      flex-direction: column;
    }

    &__total {
      padding: 11px 0 12px;
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;

      span {
        font-size: 10px;
        color: #94a3b8;
        letter-spacing: 0.04em;
      }

      strong {
        font-size: 14.5px;
        font-weight: 700;
        color: #ffffff;
      }

      small {
        font-size: 9.5px;
        color: #94a3b8;
      }
    }

    &__cta {
      width: 100%;
      min-height: 40px;
      padding: 9px 14px;
      border: none;
      border-radius: 6px;
      background: #f59e0b;
      color: #06080c;
      font-family: 'Inter', system-ui, sans-serif;
      font-size: 13px;
      font-weight: 700;
      letter-spacing: -0.01em;
      cursor: pointer;
      transition: background 140ms ease, scale 140ms ease;

      &:hover {
        background: #fbbf24;
      }

      &:active {
        scale: 0.98;
      }

      &:focus-visible {
        outline: 2px solid #ffffff;
        outline-offset: 2px;
      }

      @media (pointer: coarse) {
        min-height: 46px;
        font-size: 14px;
      }
    }

    &__sublinks {
      margin-top: 9px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 9.5px;
      color: #64748b;

      a {
        color: #94a3b8;
        text-decoration: none;
        transition: color 140ms ease;

        &:hover {
          color: #f8fafc;
        }
      }
    }
  }

  .live-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #10b981;
    box-shadow: 0 0 8px #10b981;
    flex-shrink: 0;
  }

  .mobile-sync-tag {
    font-size: 9.5px;
    color: #10b981;
    font-weight: 600;
  }

  .draft-row {
    width: 100%;
    background: transparent;
    border: none;
    border-bottom: 1px solid rgba(255, 255, 255, 0.065);
    padding: 8px 6px;
    margin: 0;
    text-align: left;
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    border-radius: 4px;
    transition: background 140ms ease, box-shadow 140ms ease;

    &:hover,
    &:focus-visible,
    &.is-active {
      background: rgba(255, 255, 255, 0.05);
      box-shadow: inset 2px 0 0 var(--row-accent, #f59e0b);
      outline: none;
    }

    &__label {
      display: block;
      font-size: 10px;
      color: #94a3b8;
      margin-bottom: 2px;
    }

    &__val {
      display: block;
      font-size: 11px;
      color: #cbd5e1;

      s {
        color: #64748b;
      }

      strong {
        color: #f8fafc;
        font-weight: 600;
      }

      em {
        font-style: normal;
        color: #10b981;
        font-size: 10px;
      }
    }

    @media (pointer: coarse) {
      padding: 11px 6px;
    }
  }

  .mini-tool {
    padding: 3px 7px;
    border-radius: 4px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(15, 20, 28, 0.78);
    color: #cbd5e1;
    font-family: 'JetBrains Mono', monospace;
    font-size: 9.5px;
    font-weight: 500;
    cursor: pointer;
    transition: border-color 140ms ease, color 140ms ease, background 140ms ease;

    &:hover {
      border-color: rgba(255, 255, 255, 0.34);
      color: #ffffff;
    }

    &.is-on {
      border-color: #f59e0b;
      color: #fbbf24;
      background: rgba(245, 158, 11, 0.14);
    }

    &:focus-visible {
      outline: 2px solid #ffffff;
      outline-offset: 2px;
    }

    @media (pointer: coarse) {
      min-height: 32px;
      padding: 5px 10px;
      font-size: 10px;
    }
  }

  .mobile-bay-tools {
    position: absolute;
    right: 12px;
    bottom: 12px;
    z-index: 6;
    display: flex;
    gap: 6px;

    @media (min-width: 920px) {
      display: none;
    }
  }

  .turntable-hint {
    position: absolute;
    bottom: 16px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 4;
    font-family: 'JetBrains Mono', monospace;
    font-size: 10px;
    letter-spacing: 0.14em;
    color: rgba(226, 232, 240, 0.56);
    pointer-events: none;
    white-space: nowrap;
    text-shadow: 0 2px 10px rgba(0, 0, 0, 0.9);

    @media (max-width: 919px) {
      display: none;
    }
  }

  /* Bottom #030406 Editorial Band */
  .editorial-band {
    position: relative;
    z-index: 6;
    background: #030406;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    padding: 20px 18px 22px;

    @media (min-width: 920px) {
      padding: 22px clamp(28px, 4.5vw, 64px) 24px;
    }

    &__inner {
      max-width: 1440px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px 24px;
    }

    &__copy {
      max-width: 760px;

      h1 {
        margin: 0 0 6px;
        font-family: 'Inter', system-ui, sans-serif;
        font-size: clamp(1.45rem, 2.55vw, 2.35rem);
        font-weight: 500;
        line-height: 1.16;
        letter-spacing: -0.025em;
        color: #f8fafc;
        text-wrap: balance;
      }
    }

    &__right {
      display: flex;
      align-items: center;
      gap: 14px;
    }
  }

  .editorial-eyebrow {
    display: block;
    font-family: 'JetBrains Mono', monospace;
    font-size: 10px;
    font-weight: 500;
    letter-spacing: 0.14em;
    color: #8b95a5;
    margin-bottom: 7px;
  }

  .editorial-sub {
    margin: 0;
    font-size: 13px;
    color: #8b95a5;
  }

  .sample-pill {
    display: none;

    @media (min-width: 640px) {
      display: inline-flex;
      align-items: center;
      height: 36px;
      padding: 0 14px;
      border-radius: 7px;
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid rgba(255, 255, 255, 0.12);
      color: #cbd5e1;
      font-size: 12px;
      font-weight: 500;
      text-decoration: none;
      transition: border-color 140ms ease, color 140ms ease;

      &:hover {
        border-color: rgba(255, 255, 255, 0.28);
        color: #ffffff;
      }
    }
  }

  .scroll-down-btn {
    width: 38px;
    height: 38px;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.03);
    color: #f8fafc;
    font-size: 18px;
    line-height: 1;
    display: inline-grid;
    place-items: center;
    cursor: pointer;
    transition: border-color 140ms ease, transform 140ms ease;

    &:hover {
      border-color: rgba(255, 255, 255, 0.36);
      transform: translateY(2px);
    }

    &:focus-visible {
      outline: 2px solid #ffffff;
      outline-offset: 2px;
    }
  }
</style>
