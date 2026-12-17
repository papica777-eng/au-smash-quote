<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { DamagedUte3DHandle, ZoneId } from '../lib/damagedUte3D';

  type DocTabId = 'audit' | 'estimate' | 'invoice';

  interface Props {
    onOpenAuth: (tab: 'trial' | 'key' | 'buy' | 'login', planTier?: string, prefill?: string) => void;
    onJumpToProof?: () => void;
  }

  let { onOpenAuth, onJumpToProof }: Props = $props();

  interface DiagnosticRow {
    zone: ZoneId;
    part: string;
    oemList: string;
    market: string;
    auditStatus: string;
    tone: 'emerald' | 'amber' | 'crimson';
    ntarTitle: string;
    ntarSub: string;
    invoiceSub: string;
    price: string;
    savedBadge: string;
    elapsed: string;
    prompt: string;
  }

  const DIAG_ROWS: DiagnosticRow[] = [
    {
      zone: 'bumper',
      part: 'Front Bumper Assy',
      oemList: 'A$2,850.00',
      market: 'A$1,420.00 (NSW Wrecker)',
      auditStatus: '[✓ MATCHED]',
      tone: 'emerald',
      ntarTitle: 'Front Bumper Bar Assy (Replace)',
      ntarSub: 'NTAR R&R 2.4 hrs @ A$110/hr + Clips',
      invoiceSub: 'MPN: EB3B-17757 · 10% GST Included',
      price: 'A$1,684.00',
      savedBadge: '-A$1,430',
      elapsed: '00:18 / 88s',
      prompt: '86% REPLACE · DAMAGE CONFIRMED',
    },
    {
      zone: 'guard',
      part: 'R/H Front Guard',
      oemList: 'A$1,240.00',
      market: 'A$680.00 (VIC Salvage)',
      auditStatus: '[✓ APPROVED]',
      tone: 'emerald',
      ntarTitle: 'R/H Front Guard Panel (Repair & Paint)',
      ntarSub: 'NTAR Panel 2.2 hrs + 2K Clearcoat 1.6 hrs',
      invoiceSub: 'Metallic Charcoal Blend · Booth Allowance',
      price: 'A$1,098.00',
      savedBadge: '-A$560',
      elapsed: '00:42 / 88s',
      prompt: '54% REPAIR · ADAS CHECK',
    },
    {
      zone: 'adas',
      part: 'ADAS Sensor Calib',
      oemList: 'A$580.00',
      market: 'A$580.00 (Strip-Down Prompt)',
      auditStatus: '[✓ COMPLIANT]',
      tone: 'emerald',
      ntarTitle: 'ADAS Radar Bracket & Calibration',
      ntarSub: 'EX CHINA NO ETA → Switched VIC Stock',
      invoiceSub: 'Pre- & Post-Scan · Estimator Sign-Off',
      price: 'A$580.00',
      savedBadge: 'NO ETA AVOIDED',
      elapsed: '01:04 / 88s',
      prompt: 'STRIP-DOWN & ADAS PROMPT',
    },
    {
      zone: 'rail',
      part: 'Structural Rail Check',
      oemList: 'A$0.00',
      market: '0.0% Deviation (31.4% PAV)',
      auditStatus: '[✓ PASS]',
      tone: 'emerald',
      ntarTitle: 'Structural Rail & 65% Write-Off Audit',
      ntarSub: 'IAG/NRMA 65% Threshold: PASS (31.4%)',
      invoiceSub: 'SHA-256 Audit Stamp · Xero/MYOB Ready',
      price: 'A$4,628.62',
      savedBadge: 'PASS',
      elapsed: '01:28 / 88s',
      prompt: '0.0% DEVIATION · PASS',
    },
  ];

  const OLD_TICKS = Array.from({ length: 48 }, (_, i) => i);
  const NEW_TICKS = Array.from({ length: 4 }, (_, i) => i);

  let activeZone = $state<ZoneId>('bumper');
  let activeTab = $state<DocTabId>('audit');
  let isScanning = $state(false);
  let scanSweepCss = $state(false);
  let visibleCount = $state(4);

  let mode3d = $state(false);
  let loading3d = $state(false);
  let modelSource = $state<'glb' | 'procedural-pbr' | ''>('');
  let error3d = $state('');

  let viewportEl = $state<HTMLDivElement | null>(null);
  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let uteHandle: DamagedUte3DHandle | null = null;
  let cssScanTimer: ReturnType<typeof setInterval> | null = null;

  const activeRow = $derived(DIAG_ROWS.find((r) => r.zone === activeZone) ?? DIAG_ROWS[0]);

  function stopCssScan() {
    if (cssScanTimer) {
      clearInterval(cssScanTimer);
      cssScanTimer = null;
    }
    scanSweepCss = false;
  }

  function selectZone(zoneId: ZoneId) {
    stopCssScan();
    isScanning = false;
    activeZone = zoneId;
    visibleCount = DIAG_ROWS.length;
    uteHandle?.setActiveZone(zoneId);
    uteHandle?.focusZone(zoneId);
  }

  function replayDiagnosis() {
    stopCssScan();
    isScanning = true;
    visibleCount = 1;
    activeZone = 'bumper';

    if (mode3d && uteHandle) {
      uteHandle.triggerScanSweep();
      return;
    }

    scanSweepCss = true;
    let step = 2;
    cssScanTimer = setInterval(() => {
      if (step > DIAG_ROWS.length) {
        stopCssScan();
        isScanning = false;
        return;
      }
      visibleCount = step;
      activeZone = DIAG_ROWS[step - 1].zone;
      step++;
    }, 820);
  }

  async function launchInteractive3D() {
    if (mode3d || loading3d) return;
    stopCssScan();
    error3d = '';
    loading3d = true;
    mode3d = true;

    await new Promise((r) => requestAnimationFrame(() => r(null)));
    if (!viewportEl || !canvasEl) {
      loading3d = false;
      mode3d = false;
      return;
    }

    try {
      const { mountDamagedUte3D } = await import('../lib/damagedUte3D');
      isScanning = true;
      visibleCount = 1;

      uteHandle = await mountDamagedUte3D({
        container: viewportEl,
        canvas: canvasEl,
        initialZone: activeZone,
        onZoneSelected: (z) => {
          isScanning = false;
          visibleCount = DIAG_ROWS.length;
          activeZone = z;
        },
        onZoneScanned: (z) => {
          activeZone = z;
          const idx = DIAG_ROWS.findIndex((r) => r.zone === z);
          if (idx >= 0) {
            visibleCount = Math.max(visibleCount, idx + 1);
          }
        },
        onScanComplete: () => {
          isScanning = false;
          visibleCount = DIAG_ROWS.length;
        },
        onModelSource: (src) => {
          modelSource = src;
        },
      });
    } catch (err) {
      error3d = err instanceof Error ? err.message : 'WebGL unavailable on this device.';
      mode3d = false;
      isScanning = false;
      visibleCount = DIAG_ROWS.length;
    } finally {
      loading3d = false;
    }
  }

  function exitInteractive3D() {
    uteHandle?.dispose();
    uteHandle = null;
    mode3d = false;
    isScanning = false;
    visibleCount = DIAG_ROWS.length;
    modelSource = '';
  }

  onDestroy(() => {
    stopCssScan();
    uteHandle?.dispose();
  });
</script>

<div class="cmd-shell" id="aq-live-3d-demo">
  <!-- BORDERLESS 2-COLUMN COMMAND STAGE -->
  <div class="cmd-grid">
    <!-- LEFT: BORDERLESS STUDIO / ORIGIGI-GRADE PBR 3D RHD FORD RANGER -->
    <div class="cmd-stage">
      <div class="cmd-stage__meta">
        <span class="cmd-chip">AI DAMAGE TRIAGE · FORD RANGER 3.2L 4X4 · REG: VIC-AQ88</span>
        <span class="cmd-recall-pill">
          <i aria-hidden="true"></i>91.7% RECALL · 0.0% GLARE
        </span>
      </div>

      <div class="cmd-viewport" bind:this={viewportEl}>
        {#if mode3d}
          <canvas
            bind:this={canvasEl}
            class="cmd-canvas"
            aria-label="Interactive 3D Right-Hand-Drive Damaged Ford Ranger with Studio PBR Reflections"
          ></canvas>

          {#if loading3d}
            <div class="cmd-loading">Initializing Studio PBR 3D Scanner…</div>
          {/if}

          <div class="cmd-live-tag">
            <i aria-hidden="true"></i>
            <span>
              {modelSource === 'glb' ? '3D GLB' : '3D STUDIO PBR'} · {activeRow.prompt}
            </span>
          </div>
        {:else}
          <img
            src="/media/ford-ranger-telemetry-hero.webp"
            alt="2020 Ford Ranger 3.2L 4x4 right-hand-drive ute seamlessly emerging from obsidian studio with 3-zone AI collision damage telemetry"
            width="1024"
            height="576"
            fetchpriority="high"
            decoding="async"
            class="cmd-poster"
          />

          {#if scanSweepCss}
            <div class="cmd-css-laser" aria-hidden="true"></div>
          {/if}

          <!-- Precision SVG Leader Lines linking Callouts to Physical Zones -->
          <svg class="cmd-leaders" viewBox="0 0 640 360" preserveAspectRatio="none" aria-hidden="true">
            <polyline points="150,158 188,158 206,225" stroke="#EF4444" stroke-width="1.2" fill="none" opacity="0.85" />
            <circle cx="206" cy="225" r="3.5" fill="#EF4444" />

            <polyline points="482,88 430,88 398,176" stroke="#F59E0B" stroke-width="1.2" fill="none" opacity="0.85" />
            <circle cx="398" cy="176" r="3.5" fill="#F59E0B" />

            <polyline points="478,274 446,274 428,236" stroke="#10B981" stroke-width="1.2" fill="none" opacity="0.85" />
            <circle cx="428" cy="236" r="3.5" fill="#10B981" />
          </svg>

          <!-- Floating Precision HUD Callouts (Desktop / Tablet) -->
          <button
            type="button"
            class="hud-tag hud-tag--red"
            class:is-focused={activeZone === 'bumper'}
            onclick={() => selectZone('bumper')}
          >
            <strong>FR-BUMPER / BRACKET</strong>
            <span>• 86% REPLACE</span>
            <span>• DAMAGE CONFIRMED</span>
          </button>

          <button
            type="button"
            class="hud-tag hud-tag--amber"
            class:is-focused={activeZone === 'guard' || activeZone === 'adas'}
            onclick={() => selectZone(activeZone === 'guard' ? 'adas' : 'guard')}
          >
            <strong>{activeZone === 'adas' ? 'ADAS RADAR · CHECK' : 'R/H GUARD PANEL'}</strong>
            <span>{activeZone === 'adas' ? '• STRIP-DOWN PROMPT' : '• 54% REPAIR'}</span>
            <span>{activeZone === 'adas' ? '• ESTIMATOR SIGN-OFF' : '• ADAS CHECK'}</span>
          </button>

          <button
            type="button"
            class="hud-tag hud-tag--emerald"
            class:is-focused={activeZone === 'rail'}
            onclick={() => selectZone('rail')}
          >
            <strong>STRUCTURAL RAIL</strong>
            <span>• 0.0% DEVIATION</span>
            <span>• PASS</span>
          </button>
        {/if}
      </div>

      <!-- Minimal Action Bar directly underneath Vehicle -->
      <div class="cmd-stage__bar">
        <div class="cmd-zone-dots" role="tablist" aria-label="Detected collision zones">
          {#each DIAG_ROWS as row (row.zone)}
            <button
              type="button"
              role="tab"
              aria-selected={activeZone === row.zone}
              class="zdot-btn"
              class:is-on={activeZone === row.zone}
              onclick={() => selectZone(row.zone)}
            >
              <i
                class:is-red={row.zone === 'bumper'}
                class:is-amber={row.zone === 'guard' || row.zone === 'adas'}
                class:is-green={row.zone === 'rail'}
                aria-hidden="true"
              ></i>
              <span>{row.zone === 'bumper' ? 'Bumper' : row.zone === 'guard' ? 'Guard' : row.zone === 'adas' ? 'ADAS' : 'Rail'}</span>
            </button>
          {/each}
        </div>

        <div class="cmd-stage__btns">
          {#if mode3d}
            <button type="button" class="cmd-action" onclick={exitInteractive3D}>
              Studio Photo
            </button>
          {:else}
            <button type="button" class="cmd-action cmd-action--amber" onclick={launchInteractive3D}>
              <span class="lbl-desk">↻ Interactive 3D PBR Scan (360°)</span>
              <span class="lbl-mob">↻ Tap to Rotate 3D Ute</span>
            </button>
          {/if}
          <button type="button" class="cmd-action" onclick={replayDiagnosis}>
            {isScanning ? '● Scanning…' : '↻ Replay Live Diagnosis'}
          </button>
        </div>
      </div>

      {#if error3d}
        <p class="cmd-err">{error3d}</p>
      {/if}
    </div>

    <!-- RIGHT: BORDERLESS HAIRLINE CAPRICORN AUDIT & LIVE AU PARTS FEED -->
    <div class="cmd-feed">
      <div class="cmd-feed__head">
        <h2 class="cmd-feed__title">CAPRICORN PDF AUDIT &amp; LIVE AU PARTS FEED</h2>
        <div class="cmd-mode-switch" role="tablist" aria-label="Document view mode">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'audit'}
            class:is-on={activeTab === 'audit'}
            onclick={() => (activeTab = 'audit')}
          >
            Parts Audit
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'estimate'}
            class:is-on={activeTab === 'estimate'}
            onclick={() => (activeTab = 'estimate')}
          >
            Live NTAR
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'invoice'}
            class:is-on={activeTab === 'invoice'}
            onclick={() => (activeTab = 'invoice')}
          >
            ATO Invoice
          </button>
        </div>
      </div>

      {#if activeTab === 'audit'}
        <div class="cmd-table-wrap">
          <table class="cmd-table">
            <thead>
              <tr>
                <th scope="col">Part Description</th>
                <th scope="col">OEM List</th>
                <th scope="col">Live Wrecker / eBay AU</th>
                <th scope="col">Audit Status</th>
              </tr>
            </thead>
            <tbody>
              {#each DIAG_ROWS.slice(0, visibleCount) as row (row.zone)}
                <tr
                  class="cmd-row"
                  class:is-focused={row.zone === activeZone}
                  onclick={() => selectZone(row.zone)}
                  onmouseenter={() => {
                    if (!isScanning) {
                      activeZone = row.zone;
                      uteHandle?.setActiveZone(row.zone);
                    }
                  }}
                >
                  <td class="c-part">{row.part}</td>
                  <td class="c-mono c-muted">{row.oemList}</td>
                  <td class="c-mono">{row.market}</td>
                  <td class="c-mono c-emerald">{row.auditStatus}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <div class="cmd-lines">
          {#each DIAG_ROWS.slice(0, visibleCount) as row (row.zone)}
            <button
              type="button"
              class="cmd-line"
              class:is-focused={row.zone === activeZone}
              onclick={() => selectZone(row.zone)}
            >
              <div>
                <strong>{row.ntarTitle}</strong>
                <span>{activeTab === 'invoice' ? row.invoiceSub : row.ntarSub}</span>
              </div>
              <div class="cmd-line__amt">
                <strong>{row.price}</strong>
                <span class:c-amber={row.zone === 'adas'}>{row.savedBadge}</span>
              </div>
            </button>
          {/each}

          <div class="cmd-totals">
            <div><span>Capricorn / Wrecker Savings Caught</span><strong class="c-emerald">-A$1,990.00</strong></div>
            <div><span>Australian GST (10% Integer-Cent)</span><strong>A$799.06</strong></div>
            <div class="cmd-totals__grand"><span>ATO Tax Invoice Total (Inc-GST)</span><strong class="c-amber">A$8,789.68</strong></div>
          </div>
        </div>
      {/if}

      <div class="cmd-feed__foot">
        <span class="cmd-api-chip">eBay AU + Wrecker API: 14 Live Matches • Verified</span>
        <span class="cmd-timer">{activeRow.elapsed}</span>
      </div>

      <button type="button" class="cmd-inline-cta" onclick={() => onOpenAuth('trial')}>
        Run Your Own Capricorn PDF Free (2-Hr Trial) →
      </button>
    </div>
  </div>

  <!-- BOTTOM TELEMETRY DOCK (1px top hairline, zero outer box) -->
  <div class="cmd-dock">
    <a
      href="/downloads/AutoQuote_AU_Client_Sample_Pack.pdf"
      target="_blank"
      rel="noopener"
      class="cmd-dock__doc"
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
        width="44"
        height="56"
        loading="lazy"
        decoding="async"
      />
      <div>
        <strong>ATO TAX INVOICE • A$8,789.68 INC-GST</strong>
        <span class="dock-badge">XERO &amp; MYOB SYNCED • CAPRICORN APPROVED</span>
      </div>
    </a>

    <div class="cmd-dock__wave" aria-label="90 minutes manual estimation versus 88 seconds AutoQuote AU">
      <div class="wave-row">
        <span class="wave-lbl"><strong>90m</strong> MANUAL ESTIMATION</span>
        <span class="wave-ticks" aria-hidden="true">
          {#each OLD_TICKS as t}
            <i class="t-old" data-t={t}></i>
          {/each}
        </span>
        <span class="wave-end">90m</span>
      </div>
      <div class="wave-row">
        <span class="wave-lbl wave-lbl--amber"><strong>88s</strong> AUTOQUOTE</span>
        <span class="wave-ticks wave-ticks--short" aria-hidden="true">
          {#each NEW_TICKS as t}
            <i class="t-new" data-t={t}></i>
          {/each}
        </span>
        <span class="wave-meta">Photo Triage (18s) · Live Parts (24s) · Capricorn Audit (14s) · Compliance (32s)</span>
      </div>
    </div>

    <div class="cmd-dock__edge">
      <strong>0.4s Cloudflare Edge · Melbourne, VIC</strong>
      <span>91.7% Recall · 0.0% Glare · 163 AU Makes</span>
    </div>
  </div>
</div>

<style lang="scss">
  .cmd-shell {
    width: 100%;
    background: transparent;
  }

  .cmd-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.5rem;
    align-items: start;

    @media (min-width: 1020px) {
      grid-template-columns: minmax(0, 1.24fr) minmax(0, 1fr);
      gap: 2.2rem;
    }
  }

  /* LEFT: BORDERLESS VEHICLE CANVAS */
  .cmd-stage {
    display: flex;
    flex-direction: column;
    min-width: 0;

    &__meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-bottom: 0.45rem;
    }

    &__bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.55rem;
      padding-top: 0.65rem;
      border-top: 1px solid rgba(255, 255, 255, 0.06);
    }

    &__btns {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
    }
  }

  .cmd-chip {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.64rem;
    letter-spacing: 0.04em;
    color: #94a3b8;
    font-variant-numeric: tabular-nums;
  }

  .cmd-recall-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.38rem;
    padding: 0.22rem 0.56rem;
    border-radius: 999px;
    background: rgba(16, 185, 129, 0.08);
    border: 1px solid rgba(16, 185, 129, 0.25);
    color: #34d399;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.63rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;

    i {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #10b981;
      box-shadow: 0 0 8px rgba(16, 185, 129, 0.8);
    }
  }

  .cmd-viewport {
    position: relative;
    min-height: 250px;
    display: grid;
    place-items: center;
    overflow: hidden;

    @media (min-width: 640px) {
      min-height: 320px;
    }

    @media (min-width: 1020px) {
      min-height: 356px;
    }
  }

  .cmd-poster {
    width: 100%;
    height: auto;
    max-height: 365px;
    object-fit: contain;
    display: block;
    /* Melts the Ford Ranger organically into #050608 obsidian with ZERO box edges */
    -webkit-mask-image: radial-gradient(ellipse 84% 82% at 50% 52%, #000 56%, transparent 98%);
    mask-image: radial-gradient(ellipse 84% 82% at 50% 52%, #000 56%, transparent 98%);
  }

  .cmd-canvas {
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

  .cmd-loading {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background: rgba(5, 6, 8, 0.65);
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.76rem;
    color: #f59e0b;
    z-index: 5;
  }

  .cmd-live-tag {
    position: absolute;
    left: 6px;
    bottom: 8px;
    z-index: 4;
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.28rem 0.6rem;
    border-radius: 6px;
    background: rgba(5, 6, 8, 0.8);
    border: 1px solid rgba(245, 158, 11, 0.35);
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.63rem;
    color: #fde68a;
    pointer-events: none;

    i {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #f59e0b;
      box-shadow: 0 0 8px #f59e0b;
    }
  }

  .cmd-css-laser {
    position: absolute;
    top: 12%;
    bottom: 12%;
    width: 2px;
    background: linear-gradient(180deg, transparent, #f59e0b 45%, #10b981 65%, transparent);
    box-shadow: 0 0 22px rgba(245, 158, 11, 0.85), 0 0 42px rgba(16, 185, 129, 0.45);
    animation: laserSweep 3.2s linear forwards;
    pointer-events: none;
  }

  @keyframes laserSweep {
    0% { left: 10%; opacity: 0; }
    10% { opacity: 1; }
    90% { opacity: 1; }
    100% { left: 90%; opacity: 0; }
  }

  .cmd-leaders {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    display: none;

    @media (min-width: 620px) {
      display: block;
    }
  }

  .hud-tag {
    position: absolute;
    display: none;
    flex-direction: column;
    text-align: left;
    padding: 0.42rem 0.62rem;
    border-radius: 6px;
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.61rem;
    line-height: 1.38;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: transform 150ms ease, box-shadow 150ms ease;

    @media (min-width: 620px) {
      display: flex;
    }

    strong {
      font-size: 0.64rem;
      letter-spacing: 0.03em;
      margin-bottom: 1px;
    }

    &.is-focused {
      transform: scale(1.04);
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.28), 0 10px 28px rgba(0, 0, 0, 0.65);
    }

    &--red {
      left: 4px;
      top: 36%;
      background: rgba(28, 8, 12, 0.78);
      border: 1px solid rgba(239, 68, 68, 0.48);
      color: #fca5a5;

      strong { color: #fecaca; }
    }

    &--amber {
      right: 4px;
      top: 14%;
      background: rgba(28, 19, 6, 0.78);
      border: 1px solid rgba(245, 158, 11, 0.48);
      color: #fde68a;

      strong { color: #fef3c7; }
    }

    &--emerald {
      right: 4px;
      bottom: 14%;
      background: rgba(6, 26, 18, 0.8);
      border: 1px solid rgba(16, 185, 129, 0.48);
      color: #a7f3d0;

      strong { color: #d1fae5; }
    }
  }

  .cmd-zone-dots {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .zdot-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.32rem;
    padding: 0.26rem 0.54rem;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    background: transparent;
    color: #94a3b8;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.65rem;
    cursor: pointer;
    transition: border-color 140ms ease, color 140ms ease, background 140ms ease;

    i {
      width: 6px;
      height: 6px;
      border-radius: 50%;
    }

    .is-red { background: #ef4444; }
    .is-amber { background: #f59e0b; }
    .is-green { background: #10b981; }

    &:hover,
    &.is-on {
      color: #f8fafc;
      border-color: rgba(245, 158, 11, 0.5);
      background: rgba(245, 158, 11, 0.08);
    }
  }

  .cmd-action {
    padding: 0.34rem 0.68rem;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.03);
    color: #cbd5e1;
    font-size: 0.72rem;
    font-weight: 600;
    cursor: pointer;
    transition: border-color 140ms ease, background 140ms ease, color 140ms ease;

    &:hover {
      border-color: rgba(255, 255, 255, 0.28);
      color: #ffffff;
    }

    &--amber {
      border-color: rgba(245, 158, 11, 0.5);
      background: rgba(245, 158, 11, 0.11);
      color: #f59e0b;

      &:hover {
        background: rgba(245, 158, 11, 0.22);
        color: #fff;
      }
    }
  }

  .lbl-desk {
    display: none;
    @media (min-width: 640px) { display: inline; }
  }
  .lbl-mob {
    display: inline;
    @media (min-width: 640px) { display: none; }
  }

  .cmd-err {
    margin: 0.45rem 0 0;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    color: #fca5a5;
  }

  /* RIGHT: BORDERLESS HAIRLINE TABLE */
  .cmd-feed {
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding-top: 0.35rem;

    &__head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.6rem;
      margin-bottom: 0.85rem;
    }

    &__title {
      margin: 0;
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.72rem;
      font-weight: 700;
      letter-spacing: 0.06em;
      color: #f59e0b;
    }

    &__foot {
      margin-top: 0.9rem;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }
  }

  .cmd-mode-switch {
    display: inline-flex;
    gap: 0.2rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);

    button {
      background: none;
      border: none;
      border-bottom: 2px solid transparent;
      padding: 0.25rem 0.5rem;
      font-size: 0.69rem;
      font-weight: 600;
      color: #64748b;
      cursor: pointer;
      transition: color 130ms ease, border-color 130ms ease;

      &:hover { color: #cbd5e1; }
      &.is-on {
        color: #f8fafc;
        border-bottom-color: #f59e0b;
      }
    }
  }

  .cmd-table-wrap {
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }

  .cmd-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.76rem;

    @media (max-width: 599px) {
      thead { display: none; }

      tr {
        display: grid;
        grid-template-columns: 1fr auto;
        gap: 0.22rem 0.6rem;
        padding: 0.72rem 0.2rem;
        border-bottom: 1px solid rgba(255, 255, 255, 0.06);
      }

      td {
        padding: 0;
        border-bottom: none;
      }

      td:nth-child(1) { grid-column: 1; font-size: 0.82rem; font-weight: 600; }
      td:nth-child(4) { grid-column: 2; grid-row: 1; text-align: right; }
      td:nth-child(2) { grid-column: 1; grid-row: 2; font-size: 0.68rem; }
      td:nth-child(2)::before { content: 'OEM '; color: #64748b; }
      td:nth-child(3) { grid-column: 2; grid-row: 2; text-align: right; font-size: 0.68rem; color: #cbd5e1; }
    }

    th {
      text-align: left;
      padding: 0.62rem 0.45rem;
      font-size: 0.68rem;
      font-weight: 600;
      color: #64748b;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      white-space: nowrap;
    }

    td {
      padding: 0.85rem 0.45rem;
      border-bottom: 1px solid rgba(255, 255, 255, 0.06);
      color: #e2e8f0;
      vertical-align: middle;
    }
  }

  .cmd-row {
    cursor: pointer;
    transition: background 140ms ease;

    &:hover {
      background: rgba(255, 255, 255, 0.025);
    }

    &.is-focused {
      background: rgba(245, 158, 11, 0.07);
      box-shadow: inset 2px 0 0 #f59e0b;
    }
  }

  .c-part {
    color: #f8fafc;
    font-weight: 500;
    white-space: nowrap;
  }

  .c-mono {
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: 0.71rem;
  }

  .c-muted { color: #94a3b8; }
  .c-emerald { color: #10b981; font-weight: 600; white-space: nowrap; }
  .c-amber { color: #f59e0b; }

  .cmd-lines {
    display: flex;
    flex-direction: column;
  }

  .cmd-line {
    width: 100%;
    background: transparent;
    border: none;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    padding: 0.74rem 0.4rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    text-align: left;
    cursor: pointer;
    transition: background 140ms ease;

    &:hover { background: rgba(255, 255, 255, 0.025); }
    &.is-focused {
      background: rgba(245, 158, 11, 0.07);
      box-shadow: inset 2px 0 0 #f59e0b;
    }

    strong {
      display: block;
      font-size: 0.79rem;
      color: #f8fafc;
    }

    span {
      display: block;
      margin-top: 0.14rem;
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.67rem;
      color: #94a3b8;
    }

    &__amt {
      text-align: right;
      flex-shrink: 0;
      font-family: 'JetBrains Mono', monospace;
      font-variant-numeric: tabular-nums;

      span {
        color: #10b981;
        font-weight: 600;
        font-size: 0.64rem;
      }
    }
  }

  .cmd-totals {
    padding: 0.75rem 0.4rem 0.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
    font-size: 0.74rem;
    color: #94a3b8;

    div {
      display: flex;
      justify-content: space-between;
      gap: 0.5rem;
    }

    strong {
      font-family: 'JetBrains Mono', monospace;
      font-variant-numeric: tabular-nums;
      color: #e2e8f0;
    }

    &__grand {
      margin-top: 0.25rem;
      padding-top: 0.45rem;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      font-size: 0.84rem;
      color: #f8fafc;
      font-weight: 600;
    }
  }

  .cmd-api-chip {
    display: inline-flex;
    align-items: center;
    padding: 0.28rem 0.6rem;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.65rem;
    color: #94a3b8;
  }

  .cmd-timer {
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: 0.7rem;
    font-weight: 700;
    color: #f59e0b;
  }

  .cmd-inline-cta {
    margin-top: 0.85rem;
    width: 100%;
    padding: 0.7rem 1rem;
    border-radius: 8px;
    border: 1px solid rgba(245, 158, 11, 0.42);
    background: rgba(245, 158, 11, 0.08);
    color: #fbbf24;
    font-size: 0.81rem;
    font-weight: 700;
    cursor: pointer;
    transition: background 140ms ease, color 140ms ease;

    &:hover {
      background: #f59e0b;
      color: #050608;
    }
  }

  /* BOTTOM TELEMETRY DOCK (1px top hairline, NO outer box) */
  .cmd-dock {
    margin-top: 1.8rem;
    padding-top: 1.25rem;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.2rem;
    align-items: center;

    @media (min-width: 1020px) {
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: 1.8rem;
    }

    &__doc {
      display: flex;
      align-items: center;
      gap: 0.8rem;
      text-decoration: none;
      color: #f8fafc;

      img {
        width: 44px;
        height: 54px;
        object-fit: cover;
        border-radius: 4px;
        box-shadow: 0 8px 20px rgba(0, 0, 0, 0.65);
        flex-shrink: 0;
      }

      strong {
        display: block;
        font-family: 'JetBrains Mono', monospace;
        font-variant-numeric: tabular-nums;
        font-size: 0.76rem;
        letter-spacing: 0.02em;
      }
    }

    &__wave {
      display: flex;
      flex-direction: column;
      gap: 0.42rem;
      min-width: 0;

      @media (min-width: 1020px) {
        padding: 0 1.4rem;
        border-left: 1px solid rgba(255, 255, 255, 0.06);
        border-right: 1px solid rgba(255, 255, 255, 0.06);
      }
    }

    &__edge {
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.69rem;
      color: #cbd5e1;
      text-align: left;

      @media (min-width: 1020px) {
        text-align: right;
      }

      strong {
        display: block;
        font-weight: 600;
        color: #e2e8f0;
      }

      span {
        display: block;
        margin-top: 0.16rem;
        font-size: 0.63rem;
        color: #64748b;
      }
    }
  }

  .dock-badge {
    display: inline-block;
    margin-top: 0.28rem;
    padding: 0.18rem 0.48rem;
    border-radius: 4px;
    background: rgba(16, 185, 129, 0.1);
    border: 1px solid rgba(16, 185, 129, 0.28);
    color: #34d399;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.61rem;
    font-weight: 700;
  }

  .wave-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: 0.67rem;
    color: #94a3b8;
  }

  .wave-lbl {
    min-width: 138px;
    strong { color: #e2e8f0; }

    &--amber {
      color: #f59e0b;
      strong { color: #fbbf24; }
    }
  }

  .wave-ticks {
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

  .t-old {
    width: 2px;
    height: 11px;
    background: rgba(148, 163, 184, 0.32);
    display: inline-block;
    flex-shrink: 0;
  }

  .t-new {
    width: 2.5px;
    height: 11px;
    background: #f59e0b;
    display: inline-block;
    flex-shrink: 0;
  }

  .wave-end {
    color: #e2e8f0;
    font-weight: 700;
  }

  .wave-meta {
    font-family: 'Inter', sans-serif;
    font-size: 0.7rem;
    color: #94a3b8;
  }
</style>
