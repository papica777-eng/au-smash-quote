<script lang="ts">
  interface Props {
    onJumpToProof?: () => void;
  }

  let { onJumpToProof }: Props = $props();

  const PARTS_ROWS = [
    {
      part: 'Front Bumper Assy',
      oem: 'A$2,850.00',
      market: 'A$1,420.00 (NSW Wrecker)',
      status: '[✓ MATCHED]',
    },
    {
      part: 'R/H Front Guard',
      oem: 'A$1,240.00',
      market: 'A$680.00 (VIC Salvage)',
      status: '[✓ APPROVED]',
    },
    {
      part: 'ADAS Sensor Calib',
      oem: 'A$580.00',
      market: 'A$580.00',
      status: '[✓ COMPLIANT]',
    },
  ];

  const OLD_TICKS = Array.from({ length: 56 }, (_, i) => i);
  const NEW_TICKS = Array.from({ length: 4 }, (_, i) => i);
</script>

<div class="cockpit-shell" id="telemetry-stage">
  <div class="cockpit-grid">
    <!-- LEFT: Photo-real RHD Ford Ranger + 3 crisp floating HUD callouts -->
    <div class="hud-card cockpit-left">
      <div class="cockpit-left__top">
        <span class="triage-chip">AI DAMAGE TRIAGE · FORD RANGER 3.2L 4X4 · REG: VIC-AQ88</span>
        <span class="recall-pill"><i aria-hidden="true"></i>91.7% RECALL · 0.0% GLARE</span>
      </div>

      <div class="vehicle-stage">
        <img
          src="/media/ford-ranger-telemetry-hero.webp"
          alt="2020 Ford Ranger 3.2L 4x4 right-hand-drive ute with 3-zone AI collision damage telemetry"
          width="1024"
          height="576"
          fetchpriority="high"
          decoding="async"
          class="vehicle-img"
        />

        <svg class="leaders" viewBox="0 0 640 400" preserveAspectRatio="none" aria-hidden="true">
          <polyline points="168,148 198,148 214,244" stroke="#EF4444" stroke-width="1" fill="none" opacity="0.85" />
          <circle cx="214" cy="244" r="3" fill="#EF4444" />

          <polyline points="462,64 416,64 386,184" stroke="#F59E0B" stroke-width="1" fill="none" opacity="0.85" />
          <circle cx="386" cy="184" r="3" fill="#F59E0B" />

          <polyline points="476,334 446,334 426,262" stroke="#10B981" stroke-width="1" fill="none" opacity="0.85" />
          <circle cx="426" cy="262" r="3" fill="#10B981" />
        </svg>

        <div class="callout callout--red">
          <span class="callout__full">
            <strong>FR-BUMPER / BRACKET</strong>
            <span>· 86% REPLACE</span>
            <span>· DAMAGE CONFIRMED</span>
          </span>
          <span class="callout__short">FR-BUMPER · 86% REPLACE</span>
        </div>

        <div class="callout callout--amber">
          <span class="callout__full">
            <strong>R/H GUARD PANEL</strong>
            <span>· 54% REPAIR</span>
            <span>· ADAS RADAR CHECK REQUIRED</span>
          </span>
          <span class="callout__short">R/H GUARD · ADAS CHECK</span>
        </div>

        <div class="callout callout--emerald">
          <span class="callout__full">
            <strong>STRUCTURAL RAIL</strong>
            <span>· 0.0% DEVIATION</span>
            <span>· PASS</span>
          </span>
          <span class="callout__short">RAIL · PASS</span>
        </div>
      </div>
    </div>

    <!-- RIGHT: Calm, austere 3-row Capricorn PDF Audit & Live AU Parts table -->
    <div class="hud-card cockpit-right">
      <h2 class="feed-title">CAPRICORN PDF AUDIT &amp; LIVE AU PARTS FEED</h2>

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
            <tr>
              <td class="col-part">{row.part}</td>
              <td class="col-num col-muted">{row.oem}</td>
              <td class="col-num">{row.market}</td>
              <td class="col-status">{row.status}</td>
            </tr>
          {/each}
        </tbody>
      </table>

      <div class="feed-foot">
        <span class="api-pill">◎ eBay AU + Wrecker API: 14 Live Matches · Verified</span>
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
  .cockpit-shell {
    width: 100%;
  }

  .cockpit-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;

    @media (min-width: 1020px) {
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

    i {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: #10b981;
      box-shadow: 0 0 8px rgba(16, 185, 129, 0.85);
    }
  }

  .vehicle-stage {
    position: relative;
    aspect-ratio: 16 / 10;
    min-height: 280px;
    background: #0a0c10;
    margin: 10px 12px 12px;
    border-radius: 8px;
    overflow: hidden;
    display: grid;
    place-items: center;
  }

  .vehicle-img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
    -webkit-mask-image: radial-gradient(ellipse 82% 78% at 50% 52%, #000 58%, transparent 100%);
    mask-image: radial-gradient(ellipse 82% 78% at 50% 52%, #000 58%, transparent 100%);
  }

  .leaders {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;

    @media (max-width: 619px) {
      display: none;
    }
  }

  .callout {
    position: absolute;
    padding: 6px 9px;
    border-radius: 6px;
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    font-family: 'JetBrains Mono', monospace;
    font-size: 10px;
    line-height: 1.4;
    font-variant-numeric: tabular-nums;
    pointer-events: none;

    &__full {
      display: flex;
      flex-direction: column;

      strong {
        font-size: 10px;
        letter-spacing: 0.03em;
        margin-bottom: 1px;
      }
    }

    &__short {
      display: none;
    }

    @media (max-width: 619px) {
      padding: 4px 7px;
      font-size: 9px;

      &__full { display: none; }
      &__short { display: inline; font-weight: 600; white-space: nowrap; }
    }

    &--red {
      left: 3%;
      top: 30%;
      background: rgba(28, 8, 12, 0.78);
      border: 1px solid rgba(239, 68, 68, 0.5);
      color: #fca5a5;

      strong { color: #fecaca; }

      @media (max-width: 619px) {
        top: 8%;
        left: 3%;
      }
    }

    &--amber {
      right: 3%;
      top: 8%;
      background: rgba(28, 19, 6, 0.78);
      border: 1px solid rgba(245, 158, 11, 0.5);
      color: #fde68a;

      strong { color: #fef3c7; }
    }

    &--emerald {
      right: 3%;
      bottom: 9%;
      background: rgba(6, 26, 18, 0.8);
      border: 1px solid rgba(16, 185, 129, 0.5);
      color: #a7f3d0;

      strong { color: #d1fae5; }

      @media (max-width: 619px) {
        bottom: 6%;
        right: 3%;
      }
    }
  }

  /* RIGHT CARD */
  .cockpit-right {
    padding: 18px 20px;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .feed-title {
    margin: 0 0 10px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #94a3b8;
  }

  .feed-table {
    width: 100%;
    border-collapse: collapse;

    th {
      text-align: left;
      padding: 8px 12px 10px 0;
      font-size: 10.5px;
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
      padding: 16px 12px 16px 0;
      font-size: 12.5px;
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
        gap: 4px 12px;
        padding: 14px 0;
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

  .col-part {
    color: #f8fafc;
    font-weight: 500;
    white-space: nowrap;
  }

  .col-num {
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: 11.5px;
    color: #cbd5e1;
  }

  .col-muted {
    color: #8b95a5;
  }

  .col-status {
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: 11.5px;
    font-weight: 500;
    color: #10b981;
    white-space: nowrap;
  }

  .feed-foot {
    margin-top: auto;
    padding-top: 18px;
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
