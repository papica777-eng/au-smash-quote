<script lang="ts">
  import LegalComplianceModal from './LegalComplianceModal.svelte';
  import { trackAutoQuoteEvent } from '../lib/analytics';

  type AuthTab = 'trial' | 'key' | 'buy' | 'login';

  interface Props {
    resellerCode?: string;
    onOpenAuth: (tab: AuthTab, preselectTier?: string) => void;
  }

  let { resellerCode = '', onOpenAuth }: Props = $props();

  let legalOpen = $state(false);
  let legalSection = $state<'privacy' | 'terms'>('privacy');
  let activeHeroFeed = $state<'ranger' | 'capricorn'>('ranger');
  let activeNavSection = $state<'engine' | 'capricorn' | 'parts' | 'compliance'>('engine');

  interface TimeMoment {
    id: string;
    stepNum: string;
    shortTab: string;
    title: string;
    oldMinutes: number;
    newSeconds: number;
    oldPain: string;
    newMagic: string;
    rows: Array<{ label: string; value: string; tone: 'muted' | 'amber' | 'emerald' | 'crimson' }>;
  }

  const MOMENTS: TimeMoment[] = [
    {
      id: 'photo-to-panels',
      stepNum: '01',
      shortTab: 'Yard Photo → First Draft',
      title: '12-Min Manual Walkaround → 18-Sec 3-Zone AI Triage',
      oldMinutes: 12,
      newSeconds: 18,
      oldPain: 'Typing panels manually from phone photos at 9 PM while missing ADAS sensors or EV isolation prompts.',
      newMagic: 'Isolates primary vehicle from background cars & wet clearcoat glare (91.7% blind recall, 0.0% glare false positives) with behind-the-bumper strip-down prompts.',
      rows: [
        { label: 'Vehicle Isolation', value: 'Foreground locked · 0.0% glare leak', tone: 'emerald' },
        { label: 'FR-Bumper / Bracket', value: 'RED · 88% Replace Confirmed', tone: 'crimson' },
        { label: 'R/H Front Guard', value: 'AMBER · 54% Repair + ADAS Check', tone: 'amber' },
        { label: 'Structural Rail', value: 'GREEN · 0.0% Deviation · Pass', tone: 'emerald' },
      ],
    },
    {
      id: 'instant-au-parts',
      stepNum: '02',
      shortTab: 'Live AU Parts Feed',
      title: '18-Min Wrecker Phone Tag → 24-Sec Live AU Parts Match',
      oldMinutes: 18,
      newSeconds: 24,
      oldPain: 'Ringing five Victorian & NSW wreckers and juggling ten browser tabs to price OEM vs recycled crash parts.',
      newMagic: 'Searches 163 AU makes (2,047 models · 7,348+ crash parts), live eBay Australia API, and custom Dealer / PartsCheck CSV & REST pricebooks in one screen.',
      rows: [
        { label: 'OEM Front Bumper Assy', value: 'A$2,850.00 List → A$1,420.00 NSW', tone: 'emerald' },
        { label: 'R/H Front Guard', value: 'A$1,240.00 List → A$680.00 VIC', tone: 'emerald' },
        { label: '50 AU Labour Ops', value: 'NTAR/LTAR + AS 5732:2022 EV', tone: 'amber' },
        { label: '2K Paint Materials', value: '1-Click A$52/paint-hr Calculator', tone: 'muted' },
      ],
    },
    {
      id: 'pdf-overquote-audit',
      stepNum: '03',
      shortTab: 'Capricorn PDF Audit',
      title: '35-Min Excel Audit → 1.4-Sec Capricorn List-vs-Net & NO-ETA Check',
      oldMinutes: 35,
      newSeconds: 14,
      oldPain: 'Checking Pentana / Capricorn PDFs line-by-line by hand and missing EX CHINA NO ETA parts until after strip-down.',
      newMagic: 'Splits Dealer List RRP vs Capricorn Trade Net automatically, flags EX CHINA NO ETA & NOT RETURN lines, and calculates 45-day credit-hire demurrage risk.',
      rows: [
        { label: 'Dealer List RRP (Ex-GST)', value: 'A$3,458.62 (Insurer Billing)', tone: 'muted' },
        { label: 'Capricorn Trade Net', value: 'A$3,150.44 · Margin A$308.18 (8.9%)', tone: 'emerald' },
        { label: 'Backorder Trap (Line 3)', value: 'EX CHINA NO ETA · 7/10 Lines B.O.', tone: 'crimson' },
        { label: '45d Credit-Hire Risk', value: 'A$4,275.00 (@ A$95/day) Flagged', tone: 'amber' },
      ],
    },
    {
      id: 'writeoff-ev-guard',
      stepNum: '04',
      shortTab: '6 AU Insurers & WOVR',
      title: '10-Min Write-Off Guesswork → 14-Sec Salvage & WOVR Pre-Audit',
      oldMinutes: 10,
      newSeconds: 14,
      oldPain: 'Stripping vehicles that cross 65%–68% total-loss thresholds or omitting mandatory EV battery isolation lines.',
      newMagic: 'Runs all 6 Australian insurer groups (IAG/NRMA, Suncorp, Allianz, QBE, RACQ/RAA, Youi) + Pickles/Manheim salvage break-even + Austroads WOVR & AS 5732 EV checks.',
      rows: [
        { label: 'IAG / NRMA / RACV', value: '65% Threshold · Break-Even Verified', tone: 'amber' },
        { label: 'Suncorp / Allianz / QBE', value: '68% / 65% / 65% Profiles Ready', tone: 'muted' },
        { label: 'Pickles / Manheim Salvage', value: 'PAV − Salvage + Hire + 10% Supp', tone: 'emerald' },
        { label: 'AS 5732:2022 EV Safety', value: 'HV LOTO + <60°C Bake Monitored', tone: 'crimson' },
      ],
    },
    {
      id: 'xero-myob-pdf',
      stepNum: '05',
      shortTab: 'Xero, MYOB & MVIRI A4',
      title: '15-Min Re-Typing → 18-Sec ATO Tax Invoice, Xero, MYOB & DMS CSV',
      oldMinutes: 15,
      newSeconds: 18,
      oldPain: 'Re-keying GST totals into Xero or MYOB and sending plain unverified PDFs alongside iBodyshop or EstImage.',
      newMagic: '1-click Xero Australia CSV, MYOB Business/AccountRight AU CSV, Universal DMS CSV, and MTAA MVIRI Code A4 PDFs with SHA-256 tamper-proof stamps.',
      rows: [
        { label: 'Exact AUD Arithmetic', value: 'Rust/Wasm Integer-Cent · 10% GST', tone: 'emerald' },
        { label: 'Accounting Sync', value: 'Xero AU CSV · MYOB AU CSV Ready', tone: 'emerald' },
        { label: 'Portal Companion', value: 'iBodyshop · EstImage · AudaNet DMS', tone: 'amber' },
        { label: 'Tamper-Proof Stamp', value: 'SHA-256 + MTAA MVIRI Sign-Off', tone: 'muted' },
      ],
    },
  ];

  const RANGER_FEED_ROWS = [
    { part: 'Front Bumper Assy', oem: 'A$2,850.00', market: 'A$1,420.00 (NSW Wrecker)', status: 'MATCHED', tone: 'emerald' },
    { part: 'R/H Front Guard', oem: 'A$1,240.00', market: 'A$680.00 (VIC Salvage)', status: 'APPROVED', tone: 'emerald' },
    { part: 'ADAS Sensor Calib', oem: 'A$580.00', market: 'A$580.00 (OEM Spec)', status: 'COMPLIANT', tone: 'emerald' },
    { part: '2K Refinish & Paint', oem: 'A$940.00', market: 'A$940.00 (A$52/paint-hr)', status: 'VERIFIED', tone: 'emerald' },
  ] as const;

  const CAPRICORN_FEED_ROWS = [
    { part: 'Front Fender LH (GE-660802)', oem: 'A$298.11', market: 'A$268.30 Net (-A$29.81)', status: 'IN STOCK', tone: 'emerald' },
    { part: 'Headlamp Assy LH (GE-660813)', oem: 'A$1,300.71', market: 'A$1,170.64 (NOT RETURN)', status: 'BACKORDER', tone: 'amber' },
    { part: 'Alloy Rim (GE-6608443643)', oem: 'A$610.95', market: 'EX CHINA · NO ETA', status: 'A$4,275 RISK', tone: 'crimson' },
    { part: 'Radar-Side Obstacle (EV)', oem: 'A$502.89', market: 'A$465.17 Net (-A$37.72)', status: 'AS 5732 EV', tone: 'amber' },
  ] as const;

  const PLANS = [
    {
      tier: 'TRIAL',
      name: '2-Hour Preview Trial',
      price: 'A$0',
      cadence: '2 active hours from first login',
      badge: 'No Credit Card',
      featured: false,
      features: [
        'Instant self-serve access — timer pauses until 1st sign-in',
        '25 part lookups + full Rego / VIN estimating workbench',
        '1 free Capricorn PDF Audit + pre-loaded Geely #300468A sample',
        '1 free Bulk eBay AU Audit + ATO, Xero & MYOB AU CSV',
        '50 NTAR/LTAR & AS 5732:2022 EV AU labour operations',
      ],
    },
    {
      tier: 'STARTER',
      name: 'Solo Assessor (Starter)',
      price: 'A$299',
      cadence: 'per 30 days · zero lock-in',
      badge: 'Private & Fleet',
      featured: false,
      features: [
        '150 part lookups/week (rolling 7 days · 1 bound PC)',
        '163 AU makes · 2,047 models + local AU crash-parts seed',
        'Live AU Wrecker & eBay AU Feed + 50 NTAR/LTAR & EV ops',
        'Unlimited A4 Estimates, ATO Tax Invoices, Xero & MYOB CSV',
        'Dealer / PartsCheck CSV Importer + 1 free PDF Auditor taste',
      ],
    },
    {
      tier: 'PRO',
      name: 'High-Volume Assessor (Pro)',
      price: 'A$449',
      cadence: 'per 30 days · most popular',
      badge: 'Best ROI',
      featured: true,
      features: [
        '400 part lookups/week (rolling 7 days · 2 bound PCs)',
        'UNLIMITED 1-Click Capricorn & Pentana PDF Auditor (List-vs-Net + NO ETA)',
        'UNLIMITED 6-Insurer Write-Off, Salvage Break-Even & Austroads WOVR',
        'UNLIMITED Bulk eBay AU Audit + Xero AU, MYOB AU & Universal DMS CSV',
        'Custom B2B / Dealer / PartsCheck CSV & REST Connectors',
      ],
    },
    {
      tier: 'TEAM',
      name: 'Workshop & Assessing Team',
      price: 'A$799',
      cadence: 'per 30 days · multi-seat',
      badge: 'Up to 5 PCs',
      featured: false,
      features: [
        '1,000 part lookups/week (rolling 7 days · up to 5 bound PCs)',
        'UNLIMITED Capricorn PDF Auditor, 6-Insurer WOVR & Bulk AU Audit',
        'UNLIMITED White-Label ATO Tax Invoices + Xero, MYOB & DMS CSV',
        'UNLIMITED Custom B2B Supplier REST API & CSV Slots',
        'Priority Melbourne Desk Onboarding (+61 423 269 586)',
      ],
    },
  ];

  const FAQS = [
    {
      q: 'Does AutoQuote AU replace iBodyshop, IAG ORM, EstImage, AudaNet, or PartsCheck?',
      a: 'No — AutoQuote AU works alongside your existing insurer portals. For Private, Cash, Fleet jobs and Independent Motor Assessors, it runs end-to-end from photo or Capricorn PDF to ATO Tax Invoice and Xero/MYOB CSV. For insurer jobs, it acts as your 88-second pre-audit desk before strip-down.',
    },
    {
      q: 'How does the 1-Click Capricorn & Pentana PDF Quote Auditor work?',
      a: 'Drop any multi-page Capricorn or Pentana DMS dealer PDF into Step 2. In 1.4 seconds it extracts every OEM line across page breaks, separates Dealer List RRP from Capricorn Trade Net margin, flags EX CHINA NO ETA backorder credit-hire traps, and runs 6-insurer write-off checks.',
    },
    {
      q: 'Can AI really see hidden structural damage behind a bumper from one photo?',
      a: 'No software has X-ray vision, and we never pretend otherwise. AutoQuote AU isolates the foreground vehicle (0.0% glare false positives), drafts outer visible panels in 88 seconds, and appends behind-the-bumper strip-down & AS 5732 EV checklists while your estimator retains final sign-off.',
    },
    {
      q: 'Does it run on Windows workshop PCs as well as in the browser?',
      a: 'Yes. Log in right here at autoquoteservice.com.au in Chrome or Edge on any Windows 10/11 PC and click the 1-click "Desktop App" button inside the header to pin AutoQuote AU straight to your Windows desktop and taskbar.',
    },
    {
      q: 'Is my workshop pricing and client data kept private under Australian law?',
      a: '100%. Full Australian Privacy Principles (APPs) compliance — your quotes, photos, and trade margins belong strictly to your workshop and are never shared with insurers or competing repairers.',
    },
  ];

  let activeIdx = $state(0);
  let autoPlay = $state(false);
  const activeMoment = $derived(MOMENTS[activeIdx]);
  const TICKS = Array.from({ length: 42 }, (_, i) => i);

  $effect(() => {
    if (!autoPlay) return;
    const id = setInterval(() => {
      activeIdx = (activeIdx + 1) % MOMENTS.length;
    }, 4500);
    return () => clearInterval(id);
  });

  function jumpToSection(sec: 'engine' | 'capricorn' | 'parts' | 'compliance', hash: string) {
    activeNavSection = sec;
    if (sec === 'capricorn') activeHeroFeed = 'capricorn';
    if (sec === 'parts') activeHeroFeed = 'ranger';
    if (typeof document !== 'undefined') {
      document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function openLegal(section: 'privacy' | 'terms') {
    legalSection = section;
    legalOpen = true;
  }
</script>

<div class="ent-page">
  <!-- ENTERPRISE GLASS NAVIGATION -->
  <header class="ent-nav">
    <div class="ent-wrap ent-nav__inner">
      <a href="#top" class="ent-brand" aria-label="AutoQuote AU Home">
        <svg class="ent-brand__svg" viewBox="0 0 28 28" width="26" height="26" fill="none" aria-hidden="true">
          <path d="M14 3L24 24H19.4L17.3 19.2H10.7L8.6 24H4L14 3ZM15.8 15.6L14 11.2L12.2 15.6H15.8Z" fill="#F8FAFC" />
          <path d="M19.8 24L24 24L18.2 11.5L16.3 15.8L19.8 24Z" fill="#F5A623" />
        </svg>
        <div class="ent-brand__copy">
          <span class="ent-brand__name">
            AutoQuote AU <i class="ent-brand__dot" aria-hidden="true"></i>
          </span>
          <span class="ent-brand__meta">AU-SYD EDGE · 163 MAKES LIVE</span>
        </div>
      </a>

      <nav class="ent-nav__tabs" aria-label="Platform capabilities">
        <button
          type="button"
          class="ent-nav__tab"
          class:is-active={activeNavSection === 'engine'}
          onclick={() => jumpToSection('engine', '#telemetry-stage')}
        >
          <span class="tab-dot" aria-hidden="true"></span>Collision Engine
        </button>
        <button
          type="button"
          class="ent-nav__tab"
          class:is-active={activeNavSection === 'capricorn'}
          onclick={() => jumpToSection('capricorn', '#telemetry-stage')}
        >
          <span class="tab-dot" aria-hidden="true"></span>Capricorn PDF Auditing
        </button>
        <button
          type="button"
          class="ent-nav__tab"
          class:is-active={activeNavSection === 'parts'}
          onclick={() => jumpToSection('parts', '#workflow')}
        >
          <span class="tab-dot" aria-hidden="true"></span>Live AU Parts Feed
        </button>
        <button
          type="button"
          class="ent-nav__tab"
          class:is-active={activeNavSection === 'compliance'}
          onclick={() => jumpToSection('compliance', '#pricing')}
        >
          <span class="tab-dot" aria-hidden="true"></span>A4 Insurer Compliance
        </button>
      </nav>

      <div class="ent-nav__actions">
        <span class="ent-status-pill" title="Cloudflare Australia Edge Telemetry">
          <i aria-hidden="true"></i>STABLE · 12ms API
        </span>
        <button type="button" class="ent-btn ent-btn--ghost ent-btn--sm" onclick={() => onOpenAuth('login')}>
          Sign In
        </button>
        <button type="button" class="ent-btn ent-btn--amber ent-btn--sm" onclick={() => onOpenAuth('trial')}>
          Launch 2-Hr Trial →
        </button>
      </div>
    </div>
  </header>

  <main id="top">
    <!-- MONUMENTAL CENTERED EDITORIAL HERO -->
    <section class="ent-hero" aria-labelledby="ent-hero-title">
      <div class="ent-wrap">
        {#if resellerCode}
          <div class="ent-ref-strip" role="status">
            <span>Partner Attribution Active: <strong>{resellerCode}</strong> — applied automatically to Free Trial &amp; Checkout</span>
            <button type="button" class="ent-link-amber" onclick={() => onOpenAuth('trial')}>
              Start Free Trial →
            </button>
          </div>
        {/if}

        <div class="ent-hero__head">
          <h1 id="ent-hero-title">88-Second Collision Intelligence.</h1>
          <p class="ent-hero__sub">
            Stop Quoting at 9 PM. AI visual triage, live AU wrecker feeds, and 1-click Capricorn PDF auditing — engineered for Australian smash repairers and independent motor assessors.
          </p>

          <div class="ent-hero__ctas">
            <button type="button" class="ent-btn ent-btn--glass" onclick={() => onOpenAuth('trial')}>
              <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <path d="M10 2.5L16.5 6.2V13.8L10 17.5L3.5 13.8V6.2L10 2.5Z" />
                <path d="M10 10V17.5M10 10L16.5 6.2M10 10L3.5 6.2" />
              </svg>
              <span>Start Free 2-Hour Trial (No Card)</span>
            </button>
            <a
              href="/downloads/AutoQuote_AU_Client_Sample_Pack.pdf"
              target="_blank"
              rel="noopener"
              class="ent-btn ent-btn--glass"
            >
              <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <path d="M10 3.5V12.5M10 12.5L6.5 9M10 12.5L13.5 9M4 15.5H16" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <span>Download A4 Sample PDF</span>
            </a>
          </div>
        </div>

        <!-- ENTERPRISE 2-COLUMN TELEMETRY BENTO STAGE (NO FAKE BROWSER CHROME) -->
        <div class="ent-bento" id="telemetry-stage">
          <!-- LEFT 60%: INTERACTIVE 3D VEHICLE DAMAGE TRIAGE STAGE -->
          <div class="ent-panel ent-stage">
            <div class="ent-stage__top">
              <span class="ent-mono-tag">AI DAMAGE TRIAGE · FORD RANGER 3.2L 4X4 · REG: VIC-AQ88</span>
              <span class="ent-telemetry-pill">
                <i aria-hidden="true"></i>91.7% Crash Recall · 0.0% Glare Error · 88s Elapsed
              </span>
            </div>

            <div class="ent-vehicle-canvas">
              <img
                src="/media/ford-ranger-telemetry-hero.webp"
                alt="Right-hand-drive Australian Ford Ranger 3.2L 4x4 with 3-zone AI collision telemetry highlighting front bumper replace, guard repair, and structural rail pass"
                width="1280"
                height="720"
                fetchpriority="high"
                decoding="async"
                class="ent-vehicle-img"
              />

              <!-- Vector Crisp Callouts (No Baked-In Blurry AI Text) -->
              <div class="ent-callout ent-callout--red">
                <strong>FR-BUMPER / BRACKET</strong>
                <span>• 88% REPLACE</span>
                <span>• DAMAGE CONFIRMED</span>
              </div>

              <div class="ent-callout ent-callout--amber">
                <strong>R/H GUARD PANEL</strong>
                <span>• 54% REPAIR</span>
                <span>• ADAS RADAR CHECK REQUIRED</span>
              </div>

              <div class="ent-callout ent-callout--green">
                <strong>STRUCTURAL RAIL</strong>
                <span>• 0.0% DEVIATION</span>
                <span>• PASS</span>
              </div>
            </div>
          </div>

          <!-- RIGHT 40%: LIVE CAPRICORN PDF AUDIT & AU PARTS FEED -->
          <div class="ent-panel ent-feed">
            <div class="ent-feed__head">
              <h2>CAPRICORN PDF AUDIT &amp; LIVE AU PARTS FEED</h2>
              <div class="ent-feed__switch" role="tablist" aria-label="Switch live telemetry dataset">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeHeroFeed === 'ranger'}
                  class:is-on={activeHeroFeed === 'ranger'}
                  onclick={() => (activeHeroFeed = 'ranger')}
                >
                  Ranger Feed
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeHeroFeed === 'capricorn'}
                  class:is-on={activeHeroFeed === 'capricorn'}
                  onclick={() => (activeHeroFeed = 'capricorn')}
                >
                  Geely #300468A
                </button>
              </div>
            </div>

            <div class="ent-table-wrap">
              <table class="ent-table">
                <thead>
                  <tr>
                    <th scope="col">Part Description</th>
                    <th scope="col">OEM List</th>
                    <th scope="col">{activeHeroFeed === 'ranger' ? 'Live Wrecker / eBay AU' : 'Capricorn Trade Net'}</th>
                    <th scope="col">Audit Status</th>
                  </tr>
                </thead>
                <tbody>
                  {#each activeHeroFeed === 'ranger' ? RANGER_FEED_ROWS : CAPRICORN_FEED_ROWS as row}
                    <tr>
                      <td class="c-part">{row.part}</td>
                      <td class="c-num">{row.oem}</td>
                      <td class="c-mkt">{row.market}</td>
                      <td>
                        <span class={`ent-status ent-status--${row.tone}`}>[{row.status}]</span>
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>

            <div class="ent-feed__foot">
              <span class="ent-api-chip">
                {activeHeroFeed === 'ranger'
                  ? 'eBay AU + Wrecker API: 14 Live Matches'
                  : 'List A$3,458.62 vs Net A$3,150.44 · Margin A$308.18 (8.9%)'}
              </span>
              <button type="button" class="ent-link-amber" onclick={() => onOpenAuth('trial')}>
                Run Your PDF →
              </button>
            </div>
          </div>
        </div>

        <!-- FULL-WIDTH BOTTOM TELEMETRY STRIP (ATO INVOICE + 90m vs 88s BAR + EDGE PING) -->
        <div class="ent-strip">
          <div class="ent-strip__doc">
            <img
              src="/media/autoquote-a4-proof.webp"
              alt="ATO Tax Invoice A4 proof preview"
              width="64"
              height="44"
              loading="lazy"
              decoding="async"
            />
            <div>
              <strong>ATO TAX INVOICE · A$8,789.68 INC-GST</strong>
              <span class="ent-sync-badge">XERO &amp; MYOB SYNCED · CAPRICORN APPROVED</span>
            </div>
          </div>

          <div class="ent-strip__speed" aria-label="90 minutes manual estimation versus 88 seconds AutoQuote AU">
            <div class="speed-row">
              <span class="speed-lbl"><strong>90m</strong> MANUAL ESTIMATION</span>
              <div class="speed-ticks" aria-hidden="true">
                {#each TICKS as t}
                  <i class="tick-old" data-i={t}></i>
                {/each}
              </div>
              <span class="speed-end">90m</span>
            </div>
            <div class="speed-row speed-row--new">
              <span class="speed-lbl speed-lbl--amber"><strong>88s</strong> AUTOQUOTE</span>
              <div class="speed-ticks speed-ticks--new" aria-hidden="true">
                <i class="tick-new"></i><i class="tick-new"></i><i class="tick-new"></i>
              </div>
              <span class="speed-breakdown">
                Photo Triage (18s) · Live Parts Matching (24s) · Capricorn Audit (14s) · Compliance Verification (32s)
              </span>
            </div>
          </div>

          <div class="ent-strip__edge">
            <span>0.4s Cloudflare Edge · Melbourne, VIC</span>
          </div>
        </div>
      </div>
    </section>

    <!-- OPEN HAIRLINE METRIC RIBBON (NO BOX-IN-BOX CARDS) -->
    <section class="ent-ribbon" aria-label="Australian compliance and platform scale">
      <div class="ent-wrap ent-ribbon__grid">
        <div class="ent-metric">
          <strong>163 AU Makes</strong>
          <span>2,047 models · 7,348+ local crash parts &amp; live eBay AU feed</span>
        </div>
        <div class="ent-metric">
          <strong>6 AU Insurers</strong>
          <span>IAG/NRMA, Suncorp, Allianz, QBE, RACQ/RAA, Youi + Salvage &amp; WOVR</span>
        </div>
        <div class="ent-metric">
          <strong>50 AU Labour Ops</strong>
          <span>NTAR/LTAR + AS 5732:2022 EV HV safety &amp; 1-click 2K paint</span>
        </div>
        <div class="ent-metric">
          <strong>Zero Lock-In</strong>
          <span>Works alongside iBodyshop, EstImage &amp; AudaNet · Xero &amp; MYOB CSV</span>
        </div>
      </div>
    </section>

    <!-- SEAMLESS 5-STAGE WORKFLOW EXPLORER (CLEAN SPLIT RAIL) -->
    <section class="ent-section" id="workflow" aria-labelledby="ent-workflow-title">
      <div class="ent-wrap">
        <div class="ent-sec-head">
          <div>
            <span class="ent-kicker">End-to-End Australian Assessing Pipeline</span>
            <h2 id="ent-workflow-title">90 Minutes of Quoting Grunt Work → 88-Second Pre-Audit.</h2>
          </div>
          <button
            type="button"
            class="ent-btn ent-btn--glass ent-btn--sm"
            aria-pressed={autoPlay}
            onclick={() => (autoPlay = !autoPlay)}
          >
            {autoPlay ? '❚❚ Pause Walkthrough' : '▶ Auto-Play 5 Stages'}
          </button>
        </div>

        <div class="ent-workflow-split">
          <div class="ent-rail" role="tablist" aria-label="5 AutoQuote AU workflow stages">
            {#each MOMENTS as m, idx (m.id)}
              <button
                type="button"
                role="tab"
                aria-selected={activeIdx === idx}
                class="ent-rail__item"
                class:is-active={activeIdx === idx}
                onclick={() => {
                  autoPlay = false;
                  activeIdx = idx;
                }}
              >
                <span class="rail-num">{m.stepNum}</span>
                <span class="rail-text">
                  <strong>{m.shortTab}</strong>
                  <small>{m.oldMinutes}m manual → {m.newSeconds}s draft</small>
                </span>
              </button>
            {/each}
          </div>

          <div class="ent-panel ent-stage-detail" role="tabpanel">
            <div class="detail-top">
              <span class="ent-mono-tag">STAGE {activeMoment.stepNum} / 05</span>
              <span class="detail-delta">{activeMoment.oldMinutes} min → {activeMoment.newSeconds} sec</span>
            </div>
            <h3>{activeMoment.title}</h3>

            <div class="detail-compare">
              <div class="cmp-col">
                <span class="cmp-lbl cmp-lbl--old">BEFORE · MANUAL PROCESS</span>
                <p>{activeMoment.oldPain}</p>
              </div>
              <div class="cmp-col">
                <span class="cmp-lbl cmp-lbl--new">NOW · AUTOQUOTE AU ENGINE</span>
                <p>{activeMoment.newMagic}</p>
              </div>
            </div>

            <ul class="detail-rows">
              {#each activeMoment.rows as r}
                <li>
                  <span>{r.label}</span>
                  <strong class={`tone-${r.tone}`}>{r.value}</strong>
                </li>
              {/each}
            </ul>
          </div>
        </div>
      </div>
    </section>

    <!-- VERIFIED PROOF PACKS & DOWNLOADS -->
    <section class="ent-section ent-section--dim" id="proof" aria-labelledby="ent-proof-title">
      <div class="ent-wrap">
        <div class="ent-sec-head">
          <div>
            <span class="ent-kicker">Verified Live Output · Zero Mockups</span>
            <h2 id="ent-proof-title">Inspect Unedited Australian A4 Proof Packs &amp; Specs.</h2>
          </div>
          <a href="tel:+61423269586" class="ent-link-muted">Melbourne Desk: +61 423 269 586</a>
        </div>

        <div class="ent-dl-strip">
          <a href="/downloads/AutoQuote_AU_Client_Sample_Pack.pdf" target="_blank" rel="noopener" class="ent-dl-row">
            <div>
              <span class="dl-meta">PDF PROOF #01 · 436 KB · 2020 FORD RANGER</span>
              <strong>Blind 3-Zone Vision + A$8,789.68 Inc-GST A4 Estimate &amp; Audit Stamp</strong>
            </div>
            <span class="dl-arrow">Download PDF ↓</span>
          </a>
          <a href="/downloads/AutoQuote_AU_BMW_3Series_Proof.pdf" target="_blank" rel="noopener" class="ent-dl-row">
            <div>
              <span class="dl-meta">PDF PROOF #02 · 413 KB · PRESTIGE EURO</span>
              <strong>BMW 3 Series OEM Panel Mapping, MPN Lookup &amp; 10% GST Breakdown</strong>
            </div>
            <span class="dl-arrow">Download PDF ↓</span>
          </a>
          <a href="/downloads/AutoQuote_AU_Platform_Specifications.pdf" target="_blank" rel="noopener" class="ent-dl-row">
            <div>
              <span class="dl-meta">TECHNICAL SPECIFICATION · 78 KB · AUSTRALIAN COVERAGE</span>
              <strong>163 AU Makes, 2,047 Models, 6 Insurer Rules &amp; Windows Desktop App</strong>
            </div>
            <span class="dl-arrow">Download PDF ↓</span>
          </a>
        </div>
      </div>
    </section>

    <!-- ENTERPRISE 30-DAY AUD PLANS (CLEAN HAIRLINE COLUMNS) -->
    <section class="ent-section" id="pricing" aria-labelledby="ent-pricing-title">
      <div class="ent-wrap">
        <div class="ent-sec-head">
          <div>
            <span class="ent-kicker">Transparent 30-Day AUD Licensing · Zero Lock-In</span>
            <h2 id="ent-pricing-title">Start Free for 2 Active Hours — Upgrade Only When It Pays for Itself.</h2>
          </div>
          <span class="ent-mono-tag">ALL PRICES AUD · 10% GST · WEB + WINDOWS DESKTOP</span>
        </div>

        <div class="ent-plans">
          {#each PLANS as plan (plan.tier)}
            <article class="ent-plan" class:is-pro={plan.featured}>
              <div class="plan-top">
                <span class="plan-tier">{plan.tier}</span>
                <span class="plan-badge">{plan.badge}</span>
              </div>
              <h3>{plan.name}</h3>
              <div class="plan-price">
                <strong>{plan.price}</strong>
                <span>{plan.cadence}</span>
              </div>
              <ul class="plan-list">
                {#each plan.features as feat}
                  <li>{feat}</li>
                {/each}
              </ul>
              {#if plan.tier === 'TRIAL'}
                <button type="button" class="ent-btn ent-btn--glass ent-btn--full" onclick={() => onOpenAuth('trial')}>
                  Start Free 2-Hour Trial →
                </button>
                <button type="button" class="plan-sub-link" onclick={() => onOpenAuth('key')}>
                  Already issued an AQAU-... key? Unlock here
                </button>
              {:else}
                <button
                  type="button"
                  class={`ent-btn ent-btn--full ${plan.featured ? 'ent-btn--amber' : 'ent-btn--glass'}`}
                  onclick={() => onOpenAuth('buy', plan.tier)}
                >
                  Activate {plan.tier} ({plan.price}) →
                </button>
              {/if}
            </article>
          {/each}
        </div>
      </div>
    </section>

    <!-- ACCESSIBLE NATIVE <details> FAQ ACCORDION (MODERN WEB GUIDANCE) -->
    <section class="ent-section ent-section--dim" id="faq" aria-labelledby="ent-faq-title">
      <div class="ent-wrap ent-narrow">
        <span class="ent-kicker">Straight Answers · Melbourne, Sydney &amp; Brisbane</span>
        <h2 id="ent-faq-title" class="ent-faq-title">Frequently Asked Questions</h2>

        <div class="ent-accordion">
          {#each FAQS as item}
            <details class="ent-faq">
              <summary>{item.q}</summary>
              <div class="ent-faq__body">
                <p>{item.a}</p>
              </div>
            </details>
          {/each}
        </div>
      </div>
    </section>
  </main>

  <!-- ENTERPRISE MINIMAL FOOTER + AUSTRALIAN SEO CLUSTER -->
  <footer class="ent-footer">
    <div class="ent-wrap">
      <div class="ent-footer__seo" aria-label="Australian Collision Estimating Solutions">
        <a href="/smash-repair-quoting-software-australia/">Smash Repair Quoting Software AU</a>
        <a href="/capricorn-pdf-quote-auditor/">Capricorn &amp; Pentana PDF Auditor</a>
        <a href="/motor-assessor-software-australia/">Motor Assessor Software Australia</a>
        <a href="/ibodyshop-estimage-companion/">iBodyshop &amp; EstImage Companion</a>
        <a href="/smash-repair-software-melbourne/">Melbourne VIC Panel Shops</a>
      </div>

      <div class="ent-footer__bottom">
        <div class="ent-footer__brand">
          <strong>Auto Quote Service (AutoQuote AU) · Melbourne VIC, Australia</strong>
          <span>autoquoteservice.com.au · <a href="tel:+61423269586">+61 423 269 586</a></span>
        </div>
        <div class="ent-footer__links">
          <a href="https://digitalworldau.com/autoquote-au/" target="_blank" rel="noopener">
            ROI Calculator &amp; Partner Guide ↗
          </a>
          <button type="button" onclick={() => onOpenAuth('key')}>License Key</button>
          <button type="button" onclick={() => onOpenAuth('login')}>Sign In</button>
          <button type="button" onclick={() => openLegal('privacy')}>Privacy (APPs)</button>
          <button type="button" onclick={() => openLegal('terms')}>Terms &amp; ACL</button>
        </div>
      </div>
    </div>
  </footer>

  <!-- FLOATING WHATSAPP DESK (DESKTOP) & STICKY MOBILE BAR -->
  <a
    href="https://wa.me/61423269586?text=G%27day%20Melbourne%20Desk%2C%20I%27m%20checking%20out%20AutoQuote%20AU%20and%20have%20a%20quick%20question."
    target="_blank"
    rel="noopener"
    class="ent-wa-float"
    onclick={() => trackAutoQuoteEvent('autoquote_whatsapp_click')}
  >
    <i aria-hidden="true"></i>
    <span>WhatsApp Melbourne Desk ↗</span>
  </a>

  <nav class="ent-mobile-bar" aria-label="Quick mobile actions">
    <a href="tel:+61423269586" class="mbar mbar--call">Call AU</a>
    <a
      href="https://wa.me/61423269586?text=G%27day%20Melbourne%20Desk%2C%20I%27d%20like%20to%20test%20AutoQuote%20AU%20(Free%202-Hour%20Trial)."
      target="_blank"
      rel="noopener"
      class="mbar mbar--wa"
      onclick={() => trackAutoQuoteEvent('autoquote_whatsapp_click')}
    >
      WhatsApp
    </a>
    <button type="button" class="mbar mbar--trial" onclick={() => onOpenAuth('trial')}>
      Free 2-Hr Trial →
    </button>
  </nav>
</div>

<LegalComplianceModal
  open={legalOpen}
  initialSection={legalSection}
  onClose={() => (legalOpen = false)}
/>

<style lang="scss">
  .ent-page {
    min-height: 100vh;
    background: #06080c;
    color: #f8fafc;
    font-family: 'Inter', system-ui, -apple-system, sans-serif;
    overflow-x: clip;
    padding-bottom: 68px;

    @media (min-width: 768px) {
      padding-bottom: 0;
    }
  }

  .ent-wrap {
    width: 100%;
    max-width: 1240px;
    margin: 0 auto;
    padding: 0 1rem;

    @media (min-width: 640px) {
      padding: 0 1.25rem;
    }
  }

  .ent-narrow {
    max-width: 820px;
  }

  /* GLASS ENTERPRISE NAV */
  .ent-nav {
    position: sticky;
    top: 0;
    z-index: 60;
    background: rgba(7, 10, 15, 0.88);
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    backdrop-filter: blur(18px) saturate(160%);

    &__inner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      min-height: 64px;
    }

    &__tabs {
      display: none;
      align-items: center;
      gap: 1.45rem;
      height: 64px;

      @media (min-width: 1040px) {
        display: flex;
      }
    }

    &__tab {
      position: relative;
      height: 100%;
      background: none;
      border: none;
      padding: 0;
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      color: #8b949e;
      font-size: 0.83rem;
      font-weight: 500;
      cursor: pointer;
      transition: color 0.16s ease;

      .tab-dot {
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: rgba(148, 163, 184, 0.45);
      }

      &:hover {
        color: #f8fafc;
      }

      &.is-active {
        color: #ffffff;
        font-weight: 600;

        .tab-dot {
          background: #f8fafc;
        }

        &::after {
          content: '';
          position: absolute;
          left: 0;
          right: 0;
          bottom: 0;
          height: 2px;
          background: #f8fafc;
        }
      }
    }

    &__actions {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      flex-shrink: 0;

      @media (min-width: 640px) {
        gap: 0.6rem;
      }
    }
  }

  .ent-brand {
    display: inline-flex;
    align-items: center;
    gap: 0.55rem;
    text-decoration: none;
    color: #fff;
    min-width: 0;

    &__copy {
      display: flex;
      flex-direction: column;
      line-height: 1.15;
    }

    &__name {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      font-weight: 700;
      font-size: 0.9rem;
      letter-spacing: -0.01em;
      white-space: nowrap;

      @media (min-width: 480px) {
        font-size: 0.94rem;
      }
    }

    &__dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #f5a623;
      display: inline-block;
    }

    &__meta {
      display: none;
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.64rem;
      color: #7d8590;
      letter-spacing: 0.04em;

      @media (min-width: 480px) {
        display: block;
      }
    }
  }

  .ent-status-pill {
    display: none;

    @media (min-width: 780px) {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.34rem 0.65rem;
      border-radius: 6px;
      background: rgba(16, 185, 129, 0.08);
      border: 1px solid rgba(16, 185, 129, 0.25);
      color: #34d399;
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.7rem;
      font-weight: 600;

      i {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #10b981;
      }
    }
  }

  /* BUTTONS */
  .ent-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.45rem;
    padding: 0.68rem 1.15rem;
    border-radius: 8px;
    font-size: 0.86rem;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    border: 1px solid transparent;
    transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease;

    &:hover {
      transform: translateY(-1px);
    }

    &--sm {
      padding: 0.42rem 0.65rem;
      font-size: 0.74rem;
      white-space: nowrap;

      @media (min-width: 480px) {
        padding: 0.46rem 0.85rem;
        font-size: 0.8rem;
      }
    }

    &--full {
      width: 100%;
    }

    &--amber {
      background: #f5a623;
      color: #06080c;
      font-weight: 700;

      &:hover {
        background: #fbbf24;
      }
    }

    &--glass {
      background: rgba(255, 255, 255, 0.05);
      border-color: rgba(255, 255, 255, 0.14);
      color: #f8fafc;

      &:hover {
        background: rgba(255, 255, 255, 0.1);
        border-color: rgba(255, 255, 255, 0.28);
      }
    }

    &--ghost {
      background: transparent;
      border-color: rgba(255, 255, 255, 0.12);
      color: #cbd5e1;

      &:hover {
        color: #fff;
        border-color: rgba(255, 255, 255, 0.25);
      }
    }
  }

  /* HERO */
  .ent-hero {
    padding: 3rem 0 2.6rem;
    background:
      radial-gradient(ellipse 65% 45% at 50% -10%, rgba(245, 166, 35, 0.09), transparent 70%),
      radial-gradient(ellipse 50% 40% at 85% 20%, rgba(16, 185, 129, 0.05), transparent 65%),
      #06080c;
  }

  .ent-ref-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.8rem;
    padding: 0.5rem 1rem;
    margin: 0 auto 1.6rem;
    max-width: fit-content;
    border-radius: 999px;
    background: rgba(245, 166, 35, 0.08);
    border: 1px solid rgba(245, 166, 35, 0.28);
    font-size: 0.8rem;
    color: #fde68a;
  }

  .ent-link-amber {
    background: none;
    border: none;
    padding: 0;
    color: #f5a623;
    font-size: 0.8rem;
    font-weight: 700;
    cursor: pointer;

    &:hover {
      text-decoration: underline;
    }
  }

  .ent-link-muted {
    color: #94a3b8;
    font-size: 0.84rem;
    text-decoration: none;

    &:hover {
      color: #f8fafc;
    }
  }

  .ent-hero__head {
    text-align: center;
    max-width: 780px;
    margin: 0 auto 2.4rem;

    h1 {
      font-family: 'Space Grotesk', 'Inter', sans-serif;
      font-size: clamp(2.15rem, 4.6vw, 3.7rem);
      font-weight: 700;
      letter-spacing: -0.035em;
      line-height: 1.07;
      margin: 0 0 0.85rem;
      color: #ffffff;
    }
  }

  .ent-hero__sub {
    margin: 0 auto 1.55rem;
    max-width: 650px;
    font-size: clamp(0.95rem, 1.35vw, 1.06rem);
    line-height: 1.55;
    color: #94a3b8;
  }

  .ent-hero__ctas {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.7rem;
  }

  /* 2-COLUMN ENTERPRISE BENTO */
  .ent-bento {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.9rem;

    @media (min-width: 980px) {
      grid-template-columns: minmax(0, 1.48fr) minmax(0, 1fr);
      align-items: stretch;
    }
  }

  .ent-panel {
    background: #0c1017;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 14px;
    overflow: hidden;
    min-width: 0;
  }

  .ent-stage {
    display: flex;
    flex-direction: column;
    padding: 0.95rem 1rem 0.85rem;
    background: radial-gradient(circle at 46% 58%, rgba(30, 41, 59, 0.35), #0b0e13 72%);

    &__top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-bottom: 0.5rem;

      @media (min-width: 1120px) {
        flex-wrap: nowrap;
      }
    }
  }

  .ent-mono-tag {
    display: inline-flex;
    align-items: center;
    padding: 0.27rem 0.58rem;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid rgba(255, 255, 255, 0.09);
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.64rem;
    color: #cbd5e1;
    letter-spacing: 0.02em;
    max-width: 100%;
  }

  .ent-telemetry-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.38rem;
    padding: 0.27rem 0.58rem;
    border-radius: 6px;
    background: rgba(16, 185, 129, 0.07);
    border: 1px solid rgba(16, 185, 129, 0.24);
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.64rem;
    color: #a7f3d0;
    max-width: 100%;

    i {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #10b981;
      flex-shrink: 0;
    }
  }

  .ent-vehicle-canvas {
    position: relative;
    flex: 1;
    min-height: 280px;
    display: grid;
    place-items: center;
    overflow: hidden;
  }

  .ent-vehicle-img {
    width: 100%;
    height: auto;
    max-height: 360px;
    object-fit: contain;
    display: block;
    mask-image: radial-gradient(ellipse 84% 84% at 50% 52%, #000 68%, transparent 100%);
  }

  .ent-callout {
    position: absolute;
    padding: 0.48rem 0.68rem;
    border-radius: 7px;
    backdrop-filter: blur(10px);
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.65rem;
    line-height: 1.4;
    display: none;

    @media (min-width: 620px) {
      display: flex;
      flex-direction: column;
    }

    strong {
      font-size: 0.68rem;
      letter-spacing: 0.03em;
      margin-bottom: 1px;
    }

    &--red {
      left: 10px;
      top: 38%;
      background: rgba(35, 12, 16, 0.84);
      border: 1px solid rgba(239, 68, 68, 0.52);
      color: #fca5a5;

      strong {
        color: #fecaca;
      }
    }

    &--amber {
      right: 12px;
      top: 12%;
      background: rgba(34, 24, 10, 0.84);
      border: 1px solid rgba(245, 158, 11, 0.52);
      color: #fde68a;

      strong {
        color: #fef3c7;
      }
    }

    &--green {
      right: 14px;
      bottom: 10%;
      background: rgba(8, 30, 22, 0.86);
      border: 1px solid rgba(16, 185, 129, 0.5);
      color: #a7f3d0;

      strong {
        color: #d1fae5;
      }
    }
  }

  /* RIGHT PANEL: CAPRICORN / PARTS TABLE */
  .ent-feed {
    display: flex;
    flex-direction: column;
    padding: 1rem 1.1rem;

    &__head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-bottom: 0.85rem;

      h2 {
        margin: 0;
        font-family: 'JetBrains Mono', monospace;
        font-size: 0.74rem;
        font-weight: 700;
        letter-spacing: 0.05em;
        color: #e2e8f0;
      }
    }

    &__switch {
      display: inline-flex;
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid rgba(255, 255, 255, 0.09);
      border-radius: 6px;
      padding: 2px;

      button {
        background: none;
        border: none;
        padding: 0.22rem 0.55rem;
        border-radius: 4px;
        font-size: 0.68rem;
        font-weight: 600;
        color: #8b949e;
        cursor: pointer;

        &.is-on {
          background: rgba(245, 166, 35, 0.16);
          color: #fde68a;
        }
      }
    }

    &__foot {
      margin-top: auto;
      padding-top: 0.9rem;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }
  }

  .ent-table-wrap {
    overflow-x: auto;
  }

  .ent-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.75rem;

    th {
      text-align: left;
      padding: 0.55rem 0.45rem;
      color: #7d8590;
      font-weight: 600;
      font-size: 0.69rem;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      background: rgba(255, 255, 255, 0.02);
    }

    td {
      padding: 0.72rem 0.45rem;
      border-bottom: 1px solid rgba(255, 255, 255, 0.06);
      color: #cbd5e1;
      vertical-align: middle;
    }

    .c-part {
      color: #f8fafc;
      font-weight: 500;
    }

    .c-num {
      font-family: 'JetBrains Mono', monospace;
      color: #94a3b8;
      white-space: nowrap;
    }

    .c-mkt {
      font-family: 'JetBrains Mono', monospace;
      color: #e2e8f0;
      font-size: 0.71rem;
    }
  }

  .ent-status {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.67rem;
    font-weight: 700;
    white-space: nowrap;

    &--emerald {
      color: #34d399;
    }

    &--amber {
      color: #fbbf24;
    }

    &--crimson {
      color: #f87171;
    }
  }

  .ent-api-chip {
    display: inline-flex;
    align-items: center;
    padding: 0.34rem 0.65rem;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid rgba(255, 255, 255, 0.08);
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    color: #94a3b8;
  }

  /* FULL-WIDTH BOTTOM TELEMETRY STRIP */
  .ent-strip {
    margin-top: 0.9rem;
    padding: 0.9rem 1.1rem;
    background: #0c1017;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 14px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
    align-items: center;

    @media (min-width: 1020px) {
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: 1.5rem;
    }

    &__doc {
      display: flex;
      align-items: center;
      gap: 0.75rem;

      img {
        width: 44px;
        height: 54px;
        object-fit: cover;
        border-radius: 4px;
        border: 1px solid rgba(255, 255, 255, 0.14);
      }

      strong {
        display: block;
        font-family: 'JetBrains Mono', monospace;
        font-size: 0.78rem;
        color: #f8fafc;
        letter-spacing: 0.02em;
      }
    }

    &__speed {
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
      padding: 0 0.5rem;

      @media (min-width: 1020px) {
        border-left: 1px solid rgba(255, 255, 255, 0.08);
        border-right: 1px solid rgba(255, 255, 255, 0.08);
        padding: 0 1.4rem;
      }
    }

    &__edge {
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.72rem;
      color: #94a3b8;
      padding: 0.42rem 0.75rem;
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.03);
      border: 1px solid rgba(255, 255, 255, 0.08);
      white-space: nowrap;
      text-align: center;
    }
  }

  .ent-sync-badge {
    display: inline-block;
    margin-top: 0.28rem;
    padding: 0.18rem 0.5rem;
    border-radius: 4px;
    background: rgba(16, 185, 129, 0.12);
    border: 1px solid rgba(16, 185, 129, 0.28);
    color: #34d399;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.63rem;
    font-weight: 700;
  }

  .speed-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.65rem;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.69rem;
    color: #8b949e;
  }

  .speed-lbl {
    min-width: 140px;

    strong {
      color: #cbd5e1;
    }

    &--amber {
      color: #f5a623;

      strong {
        color: #fbbf24;
      }
    }
  }

  .speed-ticks {
    display: flex;
    align-items: center;
    gap: 3px;
    flex: 1;
    min-width: 0;
    overflow: hidden;

    &--new {
      flex: 0 0 auto;
      min-width: auto;
      overflow: visible;
    }
  }

  .tick-old {
    width: 2px;
    height: 12px;
    background: rgba(148, 163, 184, 0.35);
    display: inline-block;
  }

  .tick-new {
    width: 2.5px;
    height: 12px;
    background: #f5a623;
    display: inline-block;
  }

  .speed-end {
    color: #94a3b8;
    font-weight: 700;
  }

  .speed-breakdown {
    font-family: 'Inter', sans-serif;
    font-size: 0.72rem;
    color: #94a3b8;
  }

  /* OPEN HAIRLINE METRIC RIBBON */
  .ent-ribbon {
    border-top: 1px solid rgba(255, 255, 255, 0.07);
    border-bottom: 1px solid rgba(255, 255, 255, 0.07);
    background: #080b10;

    &__grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    }
  }

  .ent-metric {
    padding: 1.4rem 1.2rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);

    @media (min-width: 900px) {
      border-bottom: none;
      border-right: 1px solid rgba(255, 255, 255, 0.06);

      &:last-child {
        border-right: none;
      }
    }

    strong {
      display: block;
      font-family: 'Space Grotesk', sans-serif;
      font-size: 1.25rem;
      color: #ffffff;
      margin-bottom: 0.25rem;
    }

    span {
      font-size: 0.8rem;
      color: #8b949e;
      line-height: 1.45;
    }
  }

  /* SECTIONS */
  .ent-section {
    padding: 4rem 0;

    &--dim {
      background: #090d14;
      border-top: 1px solid rgba(255, 255, 255, 0.06);
      border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    }
  }

  .ent-sec-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 2rem;

    h2 {
      margin: 0.35rem 0 0;
      font-family: 'Space Grotesk', sans-serif;
      font-size: clamp(1.45rem, 2.7vw, 2.15rem);
      letter-spacing: -0.025em;
      color: #fff;
    }
  }

  .ent-kicker {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #f5a623;
  }

  /* WORKFLOW SPLIT */
  .ent-workflow-split {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.2rem;

    @media (min-width: 900px) {
      grid-template-columns: 330px minmax(0, 1fr);
    }
  }

  .ent-rail {
    display: flex;
    flex-direction: column;
    border-top: 1px solid rgba(255, 255, 255, 0.08);

    &__item {
      background: transparent;
      border: none;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      border-left: 2px solid transparent;
      padding: 0.95rem 0.9rem;
      display: flex;
      align-items: center;
      gap: 0.85rem;
      text-align: left;
      cursor: pointer;
      color: #8b949e;
      transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;

      &:hover {
        background: rgba(255, 255, 255, 0.025);
        color: #e2e8f0;
      }

      &.is-active {
        background: rgba(245, 166, 35, 0.06);
        border-left-color: #f5a623;
        color: #fff;

        .rail-num {
          color: #f5a623;
        }
      }
    }
  }

  .rail-num {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.8rem;
    font-weight: 700;
    color: #64748b;
  }

  .rail-text {
    strong {
      display: block;
      font-size: 0.9rem;
      font-weight: 600;
    }

    small {
      display: block;
      margin-top: 0.15rem;
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.7rem;
      color: #7d8590;
    }
  }

  .ent-stage-detail {
    padding: 1.5rem;

    h3 {
      margin: 0.8rem 0 1.1rem;
      font-family: 'Space Grotesk', sans-serif;
      font-size: 1.35rem;
      color: #fff;
    }
  }

  .detail-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
  }

  .detail-delta {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.78rem;
    color: #34d399;
    font-weight: 700;
  }

  .detail-compare {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.1rem;
    padding: 1rem 0;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    margin-bottom: 1rem;

    @media (min-width: 640px) {
      grid-template-columns: 1fr 1fr;
    }

    p {
      margin: 0.35rem 0 0;
      font-size: 0.87rem;
      line-height: 1.55;
      color: #cbd5e1;
    }
  }

  .cmp-lbl {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.67rem;
    font-weight: 700;
    letter-spacing: 0.05em;

    &--old {
      color: #f87171;
    }

    &--new {
      color: #34d399;
    }
  }

  .detail-rows {
    list-style: none;
    margin: 0;
    padding: 0;

    li {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      padding: 0.58rem 0;
      border-bottom: 1px solid rgba(255, 255, 255, 0.05);
      font-size: 0.83rem;

      span {
        color: #94a3b8;
      }

      strong {
        font-family: 'JetBrains Mono', monospace;
        font-size: 0.78rem;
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

  .tone-muted {
    color: #cbd5e1;
  }

  /* DOWNLOAD STRIP */
  .ent-dl-strip {
    border-top: 1px solid rgba(255, 255, 255, 0.09);
  }

  .ent-dl-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 1.25rem 0.5rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.09);
    text-decoration: none;
    color: #f8fafc;
    transition: background 0.14s ease, padding-left 0.14s ease;

    &:hover {
      background: rgba(255, 255, 255, 0.025);
      padding-left: 1rem;

      .dl-arrow {
        color: #f5a623;
      }
    }

    strong {
      display: block;
      font-size: 1rem;
      margin-top: 0.25rem;
    }
  }

  .dl-meta {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.69rem;
    color: #7d8590;
    letter-spacing: 0.04em;
  }

  .dl-arrow {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.8rem;
    font-weight: 700;
    color: #cbd5e1;
  }

  /* PRICING */
  .ent-plans {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(255px, 1fr));
    border: 1px solid rgba(255, 255, 255, 0.09);
    border-radius: 14px;
    overflow: hidden;
    background: #0c1017;
  }

  .ent-plan {
    padding: 1.6rem 1.35rem;
    display: flex;
    flex-direction: column;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);

    @media (min-width: 1020px) {
      border-bottom: none;
      border-right: 1px solid rgba(255, 255, 255, 0.08);

      &:last-child {
        border-right: none;
      }
    }

    &.is-pro {
      background: linear-gradient(180deg, rgba(245, 166, 35, 0.08), rgba(12, 16, 23, 0.96) 36%);
      box-shadow: inset 0 2px 0 #f5a623;
    }

    h3 {
      margin: 0.6rem 0 0.5rem;
      font-size: 1.05rem;
      color: #fff;
    }
  }

  .plan-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .plan-tier {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    font-weight: 700;
    color: #f5a623;
    letter-spacing: 0.05em;
  }

  .plan-badge {
    font-size: 0.7rem;
    color: #94a3b8;
  }

  .plan-price {
    display: flex;
    align-items: baseline;
    gap: 0.45rem;
    margin-bottom: 1.15rem;

    strong {
      font-family: 'Space Grotesk', sans-serif;
      font-size: 2rem;
      color: #fff;
    }

    span {
      font-size: 0.78rem;
      color: #8b949e;
    }
  }

  .plan-list {
    list-style: none;
    margin: 0 0 1.4rem;
    padding: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;

    li {
      position: relative;
      padding-left: 1.15rem;
      font-size: 0.82rem;
      line-height: 1.45;
      color: #cbd5e1;

      &::before {
        content: '✓';
        position: absolute;
        left: 0;
        color: #10b981;
        font-weight: 700;
      }
    }
  }

  .plan-sub-link {
    margin-top: 0.6rem;
    background: none;
    border: none;
    color: #8b949e;
    font-size: 0.75rem;
    cursor: pointer;

    &:hover {
      color: #fde68a;
      text-decoration: underline;
    }
  }

  /* NATIVE <details> ACCORDION (Modern Web Guidance) */
  .ent-faq-title {
    margin: 0.4rem 0 1.5rem;
    font-family: 'Space Grotesk', sans-serif;
    font-size: clamp(1.45rem, 2.5vw, 2rem);
    color: #fff;
  }

  .ent-accordion {
    border-top: 1px solid rgba(255, 255, 255, 0.1);
  }

  .ent-faq {
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);

    summary {
      list-style: none;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 1.1rem 0;
      cursor: pointer;
      font-weight: 600;
      font-size: 0.96rem;
      color: #f8fafc;

      &::-webkit-details-marker {
        display: none;
      }

      &::before {
        content: '▸';
        color: #f5a623;
        font-size: 0.9rem;
        display: inline-block;
        transition: rotate 0.2s ease;
      }
    }

    &[open] > summary::before {
      rotate: 90deg;
    }

    &::details-content {
      interpolate-size: allow-keywords;
      overflow: clip;
      contain: layout;
    }

    &:not([open])::details-content {
      block-size: 0;
    }

    @media (prefers-reduced-motion: no-preference) {
      &::details-content {
        transition-property: block-size, content-visibility, display;
        transition-duration: 0.28s;
        transition-timing-function: ease-in-out;
        transition-behavior: allow-discrete;
      }
    }

    &__body {
      padding: 0 0 1.15rem 1.45rem;

      p {
        margin: 0;
        font-size: 0.89rem;
        line-height: 1.65;
        color: #94a3b8;
      }
    }
  }

  /* FOOTER */
  .ent-footer {
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    padding: 2rem 0 2.5rem;
    background: #06080c;

    &__seo {
      display: flex;
      flex-wrap: wrap;
      gap: 0.7rem 1.35rem;
      padding-bottom: 1.25rem;
      margin-bottom: 1.25rem;
      border-bottom: 1px solid rgba(255, 255, 255, 0.07);

      a {
        color: #7d8590;
        font-size: 0.79rem;
        font-weight: 500;
        text-decoration: none;

        &:hover {
          color: #f5a623;
        }
      }
    }

    &__bottom {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
    }

    &__brand {
      strong {
        display: block;
        font-size: 0.86rem;
        color: #e2e8f0;
      }

      span {
        font-size: 0.78rem;
        color: #7d8590;

        a {
          color: #cbd5e1;
          text-decoration: none;
        }
      }
    }

    &__links {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 1rem;

      a,
      button {
        background: none;
        border: none;
        padding: 0;
        color: #8b949e;
        font-size: 0.79rem;
        cursor: pointer;
        text-decoration: none;

        &:hover {
          color: #fff;
        }
      }
    }
  }

  /* WHATSAPP FLOATING PILL & MOBILE BAR */
  .ent-wa-float {
    display: none;

    @media (min-width: 768px) {
      position: fixed;
      right: 16px;
      bottom: 14px;
      z-index: 80;
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.48rem 0.85rem;
      border-radius: 999px;
      background: rgba(12, 16, 23, 0.92);
      border: 1px solid rgba(16, 185, 129, 0.42);
      color: #f8fafc;
      font-size: 0.75rem;
      font-weight: 600;
      text-decoration: none;
      backdrop-filter: blur(12px);
      box-shadow: 0 10px 26px rgba(0, 0, 0, 0.55);

      i {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #10b981;
      }

      &:hover {
        border-color: #10b981;
        background: rgba(6, 78, 59, 0.85);
      }
    }
  }

  .ent-mobile-bar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 85;
    display: grid;
    grid-template-columns: 0.85fr 1fr 1.35fr;
    gap: 0.45rem;
    padding: 0.55rem 0.65rem calc(0.55rem + env(safe-area-inset-bottom, 0px));
    background: rgba(7, 10, 15, 0.96);
    border-top: 1px solid rgba(255, 255, 255, 0.1);
    backdrop-filter: blur(12px);

    @media (min-width: 768px) {
      display: none;
    }
  }

  .mbar {
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    font-size: 0.82rem;
    font-weight: 700;
    text-decoration: none;
    border: none;
    cursor: pointer;

    &--call {
      background: #161b22;
      color: #f8fafc;
    }

    &--wa {
      background: #059669;
      color: #fff;
    }

    &--trial {
      background: #f5a623;
      color: #06080c;
    }
  }
</style>
