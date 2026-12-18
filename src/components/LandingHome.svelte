<script lang="ts">
  import AqBrandMark from './AqBrandMark.svelte';
  import AqAssistantWidget from './AqAssistantWidget.svelte';
  import CollisionCockpit3D from './CollisionCockpit3D.svelte';
  import LegalComplianceModal from './LegalComplianceModal.svelte';
  import { trackAutoQuoteEvent } from '../lib/analytics';

  type AuthTab = 'trial' | 'key' | 'buy' | 'login';

  interface Props {
    resellerCode?: string;
    onOpenAuth: (tab: AuthTab, preselectTier?: string, prefillValue?: string) => void;
    onInstallDesktopApp?: () => void;
  }

  let { resellerCode = '', onOpenAuth, onInstallDesktopApp }: Props = $props();

  let legalOpen = $state(false);
  let legalSection = $state<'privacy' | 'terms'>('privacy');
  let mobileMenuOpen = $state(false);

  let partnerCodeInput = $state('MELBOURNE');
  let partnerCopied = $state(false);
  let horizonInput = $state('');

  $effect(() => {
    if (resellerCode) {
      partnerCodeInput = resellerCode.toUpperCase();
    }
  });

  const DEMO_PARTNER_CODES = new Set(['MELBOURNE', 'YOURCODE', 'EXAMPLE', 'DEMO', 'SAMPLE', 'PARTNER', 'DIRECT']);
  const cleanPartnerCode = $derived(
    (partnerCodeInput || 'MELBOURNE')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '') || 'MELBOURNE'
  );
  const isDemoPartnerPreview = $derived(DEMO_PARTNER_CODES.has(cleanPartnerCode));
  const trackedPartnerUrl = $derived(
    isDemoPartnerPreview
      ? 'https://autoquoteservice.com.au/'
      : `https://autoquoteservice.com.au/?ref=${cleanPartnerCode}`
  );
  const whatsappInviteUrl = $derived(
    `https://wa.me/?text=${encodeURIComponent(
      `G'day! Test AutoQuote AU free for 14 days (no card required) — 88-second collision drafts + 1-click Capricorn PDF audit: ${trackedPartnerUrl}`
    )}`
  );

  const MOMENTS = [
    { num: '01', title: '01. Photo → Draft', seconds: '18s', desc: 'Yard capture & 3-zone visual triage', isFinal: false },
    { num: '02', title: '02. Live AU Parts', seconds: '24s', desc: 'eBay AU & live wrecker feeds across 163 makes', isFinal: false },
    { num: '03', title: '03. Capricorn PDF Audit', seconds: '14s', desc: '1-click automated supplier invoice diffing', isFinal: false },
    { num: '04', title: '04. Salvage & WOVR', seconds: '12s', desc: 'State write-off & salvage valuation lookup', isFinal: false },
    { num: '05', title: '05. A4 + Xero Export', seconds: '20s', desc: 'Instant ATO-compliant PDF & Xero sync', isFinal: true },
  ];

  const SPECTRO_TICKS = Array.from({ length: 68 }, (_, i) => i);

  const A4_LEDGER_ROWS = [
    { no: '1', desc: 'Front Bumper Bar Assy — NSW Wrecker', qty: '1', unit: '1,420.00', amt: '1,420.00' },
    { no: '2', desc: 'R/H Front Guard Panel — VIC Salvage', qty: '1', unit: '680.00', amt: '680.00' },
    { no: '3', desc: 'ADAS Radar Calibration & Scan Cert', qty: '1', unit: '580.00', amt: '580.00' },
    { no: '4', desc: 'NTAR R&R / Panel Labour @ A$110/hr', qty: '28.4', unit: '110.00', amt: '3,124.00' },
    { no: '5', desc: '2K Refinish & Paint Materials', qty: '1', unit: '1,584.00', amt: '1,584.00' },
    { no: '6', desc: 'Sundries, Clips & Pre/Post Scan', qty: '1', unit: '602.62', amt: '602.62' },
  ];

  const FAQS: Array<{ q: string; a: string }> = [
    {
      q: 'Does AutoQuote AU replace iBodyshop, EstImage or AudaNet?',
      a: 'No. AutoQuote AU sits cleanly alongside iBodyshop, IAG ORM, EstImage, AudaNet, and PartsCheck as an 88-second front-end AI triage and Capricorn pre-audit desk — while exporting clean CSVs and A4 ATO Tax Invoices for private and fleet jobs.',
    },
    {
      q: 'Can AI see hidden structural damage behind a bumper?',
      a: 'Never — and we do not pretend to. Visible panels are localised in Crimson (Replace) or Amber (Repair), while hidden crush zones behind plastic bars trigger an explicit Strip-Down & ADAS Radar Check prompt marked Estimator Final Sign-Off.',
    },
    {
      q: 'Web + Standalone Windows Desktop App',
      a: 'Run anywhere in Chrome or Edge, or click Download Windows App to pin AutoQuote AU directly to your Windows 10/11 Taskbar & Desktop as a fast standalone workshop client with zero IT installation.',
    },
    {
      q: 'ATO Tax Invoice, 10% GST & Xero/MYOB AU Compliance',
      a: 'Every calculation uses exact integer-cent AUD arithmetic with automatic 10% GST breakdown, MTAA MVIRI Code sign-off blocks, 50 NTAR/LTAR & AS 5732:2022 EV high-voltage ops, and 1-click Xero AU, MYOB AU & Universal DMS CSV exports.',
    },
    {
      q: 'How does the Free 14-Day Trial work?',
      a: 'No credit card required. Register in 15 seconds for 14 days of access including 25 live AU parts lookups, 1 free Capricorn/Pentana PDF audit (pre-loaded Geely #300468A sample ready to test), Mobile QR Yard Capture, Cloud Sync, and 6 insurer write-off checks.',
    },
    {
      q: 'How are Capricorn Trade Net vs Dealer List RRP handled?',
      a: 'Drop any multi-page Capricorn or Pentana DMS dealer PDF into Step 2. In 1.4 seconds AutoQuote AU splits List RRP vs Trade Net margin, flags EX CHINA / NO ETA backorders, and estimates 45-day credit-hire demurrage risk before strip-down.',
    },
  ];

  function jumpTo(hash: string) {
    mobileMenuOpen = false;
    if (typeof document !== 'undefined') {
      document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function openLegal(section: 'privacy' | 'terms') {
    legalSection = section;
    legalOpen = true;
  }

  async function copyPartnerLink() {
    try {
      await navigator.clipboard.writeText(trackedPartnerUrl);
    } catch {
      // Clipboard may be blocked in insecure contexts
    }
    partnerCopied = true;
    setTimeout(() => {
      partnerCopied = false;
    }, 2000);
  }

  function handleHorizonSubmit(e: Event) {
    e.preventDefault();
    const val = horizonInput.trim();
    if (val.toUpperCase().startsWith('AQAU-')) {
      onOpenAuth('key', undefined, val);
    } else if (val.includes('@')) {
      onOpenAuth('trial', undefined, val);
    } else {
      onOpenAuth('trial');
    }
  }
</script>

<div class="ob-page">
  <!-- 1. FLOATING MINIMAL GLASS HEADER -->
  <header class="ob-header">
    <div class="ob-header__inner">
      <a href="#top" class="ob-brand" aria-label="AutoQuote AU Home">
        <AqBrandMark size={22} subtitle="AU-MEL / SYD EDGE · 163 MAKES LIVE" />
      </a>

      <nav class="ob-nav" aria-label="Primary sections">
        <button type="button" onclick={() => jumpTo('#telemetry-stage')}>
          <i aria-hidden="true"></i>Collision Engine
        </button>
        <button type="button" onclick={() => jumpTo('#moments')}>
          <i aria-hidden="true"></i>Capricorn PDF Auditing
        </button>
        <button type="button" onclick={() => jumpTo('#proof')}>
          <i aria-hidden="true"></i>A4 Proof Packs
        </button>
        <button type="button" onclick={() => jumpTo('#pricing')}>
          <i aria-hidden="true"></i>Pricing
        </button>
      </nav>

      <div class="ob-header__right">
        <span class="ob-edge-pill" title="Melbourne & Sydney Workshop Edge">
          <i aria-hidden="true"></i>MELBOURNE DESK • LIVE
        </span>
        <button type="button" class="ob-signin-link" onclick={() => onOpenAuth('login')}>
          Sign In / Key
        </button>
        <button type="button" class="nav-trial-desktop" onclick={() => onOpenAuth('trial')}>
          Launch 14-Day Trial →
        </button>
        <button type="button" class="mobile-trial-btn" onclick={() => onOpenAuth('trial')}>
          Trial
        </button>
        <button
          type="button"
          class="ob-burger"
          aria-label="Toggle navigation menu"
          aria-expanded={mobileMenuOpen}
          onclick={() => (mobileMenuOpen = !mobileMenuOpen)}
        >
          <span></span>
          <span></span>
          <span></span>
        </button>
      </div>
    </div>

    {#if mobileMenuOpen}
      <div class="ob-mobile-drawer">
        <button type="button" onclick={() => jumpTo('#telemetry-stage')}>Collision Engine</button>
        <button type="button" onclick={() => jumpTo('#moments')}>01 • The 5 Moments (88s)</button>
        <button type="button" onclick={() => jumpTo('#proof')}>02 • A4 Proof Packs (PDF)</button>
        <button type="button" onclick={() => jumpTo('#pricing')}>03 • AUD Pricing</button>
        <button type="button" onclick={() => jumpTo('#partner')}>04 • 25% Partner Program</button>
        <button type="button" onclick={() => jumpTo('#faq')}>05 • FAQ</button>
        <button type="button" onclick={() => { mobileMenuOpen = false; onOpenAuth('login'); }}>Sign In / License Key</button>
      </div>
    {/if}
  </header>

  <main id="top">
    <!-- 2. HERO — FULL-BLEED 100dvh NEED FOR SPEED AQ-88 CONCRETE SHOWROOM -->
    <section class="ob-hero" aria-labelledby="ob-hero-title">
      <CollisionCockpit3D
        {resellerCode}
        onOpenTrial={() => onOpenAuth('trial')}
        onJumpToProof={() => jumpTo('#proof')}
        onJumpToMoments={() => jumpTo('#moments')}
      />
    </section>

    <!-- 3. SECTION 01 — THE 5 MOMENTS (no STAGE box) -->
    <section class="enterprise-section" id="moments" aria-labelledby="ob-moments-title">
      <div class="sec-head">
        <span class="eyebrow-pill">01 • THE 5 MOMENTS</span>
        <h2 id="ob-moments-title">90 Minutes Manual → 88 Seconds AutoQuote.</h2>
        <p>Every step from yard photo to ATO/Xero-ready compliance draft, automated in real time.</p>
      </div>

      <div class="timeline" aria-label="5 automated collision estimating moments">
        <div class="timeline__track" aria-hidden="true"></div>
        {#each MOMENTS as step (step.num)}
          <div class="node" class:is-final={step.isFinal}>
            <span class="node__outer" aria-hidden="true">
              <span class="node__inner">
                <i class="node__dot"></i>
              </span>
            </span>
            <div class="node__text">
              <strong>{step.title}</strong>
              <em class="node__sec">{step.seconds}</em>
              <small>{step.desc}</small>
            </div>
          </div>
        {/each}
      </div>

      <!-- 68-tick SVG spectrogram -->
      <div class="hud-card spectro">
        <div class="sp-row">
          <span class="sp-lbl">MANUAL METHOD: 90 MIN</span>
          <svg class="sp-svg" viewBox="0 0 680 14" preserveAspectRatio="none" aria-hidden="true">
            {#each SPECTRO_TICKS as i}
              <rect x={i * 10} y="0" width="2" height="14" fill="#334155" />
            {/each}
          </svg>
          <span class="sp-val">90m</span>
        </div>
        <div class="sp-row">
          <span class="sp-lbl sp-lbl--emerald">AUTOQUOTE AI: 88 SEC</span>
          <svg class="sp-svg sp-svg--glow" viewBox="0 0 680 14" preserveAspectRatio="none" aria-hidden="true">
            {#each SPECTRO_TICKS as i}
              <rect x={i * 10} y="0" width="2" height="14" fill="#10B981" />
            {/each}
          </svg>
          <span class="sp-val sp-val--emerald">88s • 98.4% TIME SAVED</span>
        </div>
      </div>
      <p class="spectro-caption">★ Estimators save average 88 minutes per crash quote.</p>
    </section>

    <!-- 4. SECTION 02 — REALISTIC MICRO-PRINT A4 SHEET + 2 GLASS DOWNLOAD ROWS -->
    <section class="enterprise-section" id="proof" aria-labelledby="ob-proof-title">
      <div class="sec-head">
        <span class="eyebrow-pill">02 • COMPLIANCE EVIDENCE</span>
        <h2 id="ob-proof-title">Court &amp; Insurer-Ready A4 Proof Packs.</h2>
        <p>Unambiguous documentation that assessors, insurers, and court auditors accept without friction.</p>
      </div>

      <div class="proof-grid">
        <div class="a4-stage">
          <a
            href="/downloads/AutoQuote_AU_Client_Sample_Pack.pdf"
            target="_blank"
            rel="noopener"
            class="a4-sheet"
            aria-label="Open Ford Ranger PX3 Sample A4 PDF Pack"
          >
            <div class="a4-head">
              <div>
                <strong>AUTOQUOTE AU · ATO TAX INVOICE</strong>
                <span>Auto Quote Service · Melbourne VIC · autoquoteservice.com.au</span>
                <span>ABN: White-Label Workshop Header (Ref ABN 45 652 310 793)</span>
              </div>
              <div class="a4-ref">
                <small>Estimate Ref</small>
                <strong>AQ-RGR-088</strong>
              </div>
            </div>

            <div class="a4-meta-row">
              <div class="a4-meta-grid">
                <div><small>Vehicle</small><span>2020 Ford Ranger PX3 3.2L 4x4 (RHD)</span></div>
                <div><small>Rego</small><span>VIC-AQ88</span></div>
                <div><small>Insurer</small><span>Private / Fleet</span></div>
                <div><small>Sign-off</small><span>Estimator Final</span></div>
              </div>
              <div class="a4-total-box">
                <small>TOTAL INC-GST</small>
                <strong>A$8,789.68</strong>
              </div>
            </div>

            <table class="a4-ledger">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Description</th>
                  <th class="r">Qty</th>
                  <th class="r">Unit</th>
                  <th class="r">Amount</th>
                </tr>
              </thead>
              <tbody>
                {#each A4_LEDGER_ROWS as r (r.no)}
                  <tr>
                    <td class="m">{r.no}</td>
                    <td>{r.desc}</td>
                    <td class="r m">{r.qty}</td>
                    <td class="r m">{r.unit}</td>
                    <td class="r m">{r.amt}</td>
                  </tr>
                {/each}
              </tbody>
            </table>

            <div class="a4-sums">
              <div><span>Subtotal ex-GST</span><span>A$7,990.62</span></div>
              <div><span>GST 10%</span><span>A$799.06</span></div>
              <div class="a4-sums__grand"><span>TOTAL DUE (AUD)</span><span>A$8,789.68</span></div>
            </div>

            <div class="a4-foot">
              <div>Payment terms 14 days · MTAA MVIRI Code sign-off</div>
              <div class="a4-sig">Estimator Final Sign-Off ______________________</div>
              <div class="a4-hash">SHA-256: 9f86d081...884c2a1b</div>
            </div>

            <div class="a4-stamp" aria-hidden="true">
              <span>SHA-256</span>
              <strong>AUDIT</strong>
              <span>VERIFIED</span>
            </div>
          </a>
        </div>

        <div class="proof-list">
          <h3>Download verified A4 reference packs:</h3>

          <a href="/downloads/AutoQuote_AU_Client_Sample_Pack.pdf" target="_blank" rel="noopener" class="dl-row dl-row--primary">
            <span class="dl-row__ico" aria-hidden="true">↓</span>
            <span class="dl-row__body">
              <strong>Ford Ranger PX3 Sample Pack (PDF)</strong>
              <span>A$8,789.68 Inc-GST · 436 KB</span>
            </span>
          </a>

          <a href="/downloads/AutoQuote_AU_BMW_3Series_Proof.pdf" target="_blank" rel="noopener" class="dl-row">
            <span class="dl-row__ico" aria-hidden="true">↓</span>
            <span class="dl-row__body">
              <strong>BMW 3 Series Prestige Pack (PDF)</strong>
              <span>Euro OEM Panel Mapping · 413 KB</span>
            </span>
          </a>

          <div class="hud-card cap-diff" aria-label="Before and after Capricorn PDF audit example">
            <div class="cap-diff__head">
              <span>1-CLICK CAPRICORN PDF CATCH</span>
              <em>1.4s AUDIT</em>
            </div>
            <div class="cap-diff__row cap-diff__row--before">
              <small>BEFORE (DEALER PDF)</small>
              <span>List RRP <strong>A$4,090</strong> · Radar Bracket: <b>EX CHINA (NO ETA)</b></span>
            </div>
            <div class="cap-diff__row cap-diff__row--after">
              <small>AFTER (AUTOQUOTE AU)</small>
              <span>AU Trade / Salvage <strong>A$2,100</strong> · Local VIC Stock <em>(-A$1,990 &amp; 45d hire saved)</em></span>
            </div>
          </div>

          <p class="proof-note">
            Includes full line-by-line Capricorn audit, wrecker part matches, and original yard photos.
          </p>
        </div>
      </div>
    </section>

    <!-- 5. SECTION 03 — TRANSPARENT AUD PRICING -->
    <section class="enterprise-section" id="pricing" aria-labelledby="ob-pricing-title">
      <div class="sec-head">
        <span class="eyebrow-pill">03 • TRANSPARENT AUD PRICING</span>
        <h2 id="ob-pricing-title">Built for AU Repairers. Simple Pricing.</h2>
      </div>

      <div class="hud-card trial-strip">
        <div>
          <strong>14-DAY FREE TRIAL • A$0</strong>
          <span>Test the full workbench immediately. No credit card required. Timer starts only on your first sign-in.</span>
        </div>
        <button type="button" class="ob-ghost-btn" onclick={() => onOpenAuth('trial')}>
          Launch Free Trial →
        </button>
      </div>

      <div class="pricing-grid">
        <article class="hud-card tier">
          <span class="tier-label">STARTER</span>
          <div class="tier-price"><strong>A$299</strong><span>AUD Inc-GST</span></div>
          <p class="tier-sub">Billed per 30 days (10% GST Tax Invoice) · Cancel anytime</p>
          <ul>
            <li>150 live AU lookups / week</li>
            <li>1 workshop PC seat</li>
            <li>Live AU Parts Feed (163 makes)</li>
            <li>Standard A4 PDF &amp; Xero/MYOB CSV</li>
          </ul>
          <button type="button" class="ob-ghost-btn ob-btn-full" onclick={() => onOpenAuth('buy', 'STARTER')}>
            Get Started
          </button>
        </article>

        <article class="hud-card tier tier--pro">
          <div class="tier-top">
            <span class="tier-label tier-label--amber">PRO</span>
            <span class="tier-pop">Most Popular</span>
          </div>
          <div class="tier-price"><strong>A$449</strong><span>AUD Inc-GST</span></div>
          <p class="tier-sub">Billed per 30 days (10% GST Tax Invoice) · Zero lock-in</p>
          <ul>
            <li>400 live AU lookups / week</li>
            <li>2 PC seats included</li>
            <li>Unlimited 1-Click Capricorn &amp; Pentana PDF Auditor</li>
            <li>6 AU Insurer Write-Off + WOVR rules</li>
            <li>Priority Melbourne Desk QA &amp; onboarding</li>
          </ul>
          <button type="button" class="ob-amber-solid ob-btn-full" onclick={() => onOpenAuth('buy', 'PRO')}>
            Activate PRO
          </button>
        </article>

        <article class="hud-card tier">
          <span class="tier-label">TEAM</span>
          <div class="tier-price"><strong>A$799</strong><span>AUD Inc-GST</span></div>
          <p class="tier-sub">Billed per 30 days (10% GST Tax Invoice) · Multi-bay teams</p>
          <ul>
            <li>1,000 live AU lookups / week</li>
            <li>Up to 5 workshop / assessor PCs</li>
            <li>Multi-shop &amp; Assessor Groups</li>
            <li>Unlimited PDF Auditor &amp; Custom SLA</li>
            <li>Priority Melbourne Desk Engineer</li>
          </ul>
          <button type="button" class="ob-ghost-btn ob-btn-full" onclick={() => onOpenAuth('buy', 'TEAM')}>
            Activate TEAM
          </button>
        </article>
      </div>

      <!-- WORKSHOP FIELD FEEDBACK & AUSTRALIAN DATA SOVEREIGNTY -->
      <div class="trust-grid" aria-label="Australian workshop feedback and data privacy">
        <article class="hud-card trust-card">
          <span class="trust-card__tag">PANEL SHOP WORKFLOW · DANDENONG SOUTH VIC</span>
          <p>
            “Snapping a Ranger or Hilux in the yard gives our estimator a clean NTAR first draft and local VIC salvage matches in under two minutes — we knock off on time instead of quoting at 9 PM.”
          </p>
          <footer>Mark T. — Senior Estimator · Multi-Bay Collision Centre (Dandenong South, VIC)</footer>
        </article>

        <article class="hud-card trust-card">
          <span class="trust-card__tag">INDEPENDENT ASSESSING · WESTERN SYDNEY NSW</span>
          <p>
            “Dropping a 4-page Capricorn or Pentana PDF in and catching List RRP vs Trade Net margin plus an EX CHINA radar bracket before strip-down pays for the monthly seat in a single job.”
          </p>
          <footer>Darren K. — Principal Motor Assessor · Fleet &amp; Light-Commercial (Western Sydney, NSW)</footer>
        </article>

        <article class="hud-card trust-card trust-card--privacy">
          <span class="trust-card__tag trust-card__tag--emerald">AU DATA SOVEREIGNTY · AU-MEL / SYD</span>
          <p>
            Your Capricorn trade discounts, client Rego photos, and VINs are <strong>never shared with insurers or third parties</strong> and never used to train public AI. Operated under Australian Privacy Principles (APPs).
          </p>
          <footer>Auto Quote Service · ABN 45 652 310 793 · Melbourne, VIC</footer>
        </article>
      </div>
    </section>

    <!-- 6. SECTION 04 — AUSTRALIAN PARTNER PROGRAM -->
    <section class="enterprise-section" id="partner" aria-labelledby="ob-partner-title">
      <div class="partner-inner">
        <span class="plain-kicker">04 • AUSTRALIAN PARTNER PROGRAM</span>
        <h2 id="ob-partner-title">25% Recurring AUD Commission.</h2>
        <p class="partner-lead">
          Introduce smash repairers or assessors. Earn recurring revenue on every active 30-day subscription.
        </p>

        <div class="hubs">
          <span class="hubs__lbl">Active Partner Hubs:</span>
          <span><i aria-hidden="true"></i>Melbourne</span>
          <span><i aria-hidden="true"></i>Sydney</span>
          <span><i aria-hidden="true"></i>Brisbane</span>
          <span><i aria-hidden="true"></i>Perth</span>
          <span><i aria-hidden="true"></i>Adelaide</span>
        </div>

        <div class="hud-card ref-box">
          <label for="partner-code-field" class="ref-prefix">Partner Code</label>
          <input
            id="partner-code-field"
            name="partner_code"
            type="text"
            bind:value={partnerCodeInput}
            maxlength="24"
            autocorrect="off"
            autocapitalize="characters"
            spellcheck="false"
          />
          <button type="button" class="ref-copy-btn" onclick={copyPartnerLink}>
            {partnerCopied ? 'Copied ✓' : 'Copy Link'}
          </button>
        </div>
        <p class="ref-live-url">
          Live referral URL: <output for="partner-code-field">autoquoteservice.com.au/?ref={cleanPartnerCode}</output>
          {#if isDemoPartnerPreview}
            <small class="ref-demo-note">(Sample preview — type your issued Partner Code above; public demo codes do not deduct commission on direct ad traffic)</small>
          {/if}
        </p>

        <div class="partner-actions">
          <a
            href={whatsappInviteUrl}
            target="_blank"
            rel="noopener"
            class="wa-link"
            onclick={() => trackAutoQuoteEvent('autoquote_whatsapp_click')}
          >
            1-Click WhatsApp 14-Day Trial Invite ↗
          </a>
          <button type="button" class="desk-link" onclick={() => onOpenAuth('login')}>
            Partner Console Sign In →
          </button>
        </div>

        <div class="payout">
          <span class="payout__kicker">↗ 25% Recurring Stripe Payout</span>
          <strong>A$112.25 / mo <em>per Pro account</em> · A$199.75 / mo <em>per Team account</em></strong>
          <small>Paid monthly via Stripe AU Direct Deposit · No payout caps</small>
        </div>
      </div>
    </section>

    <!-- 7. SECTION 05 — 2-COLUMN HAIRLINE FAQ -->
    <section class="enterprise-section" id="faq" aria-labelledby="ob-faq-title">
      <span class="plain-kicker">05 • STRAIGHT ANSWERS</span>
      <h2 id="ob-faq-title" class="faq-h2">Questions &amp; Clear Answers.</h2>

      <div class="faq-grid">
        {#each FAQS as item, idx}
          <details class="faq" open={idx === 0}>
            <summary>{item.q}</summary>
            <div class="faq__body">
              <p>{item.a}</p>
            </div>
          </details>
        {/each}
      </div>
    </section>

    <!-- 8. FINAL CONVERSION HORIZON -->
    <section class="ob-horizon" aria-labelledby="ob-horizon-title">
      <div class="ob-horizon__inner">
        <span class="plain-kicker">READY TO UNLOCK YOUR WORKBENCH</span>
        <h2 id="ob-horizon-title">Ready to Unlock Your AutoQuote AU Workbench?</h2>
        <p>Stop Quoting at 9 PM. Start your free 14-day assessment trial instantly — no credit card required.</p>

        <form class="horizon-form" onsubmit={handleHorizonSubmit}>
          <input
            type="text"
            bind:value={horizonInput}
            placeholder="Enter AQAU-... License Key or Email"
            aria-label="Enter AQAU license key or email"
          />
          <button type="submit" class="ob-amber-solid">
            Start Free 14-Day Trial (No Card) →
          </button>
        </form>

        <div class="horizon-links">
          <button type="button" onclick={() => onOpenAuth('login')}>Partner / Manager Login</button>
          <span aria-hidden="true">·</span>
          <button type="button" onclick={() => (onInstallDesktopApp ? onInstallDesktopApp() : onOpenAuth('trial'))}>
            Download Windows App
          </button>
        </div>
      </div>
    </section>
  </main>

  <!-- MINIMAL 1-LINE ENTERPRISE FOOTER (standalone Auto Quote Service + Call/WhatsApp SVG pills) -->
  <footer class="ob-footer">
    <div class="ob-footer__inner">
      <div class="ob-footer__left">
        <AqBrandMark size={18} />
        <span class="ob-footer__entity">Auto Quote Service · ABN 45 652 310 793 · Melbourne, VIC</span>
      </div>
      <div class="ob-footer__meta">
        <a
          href="tel:+61423269586"
          class="ob-contact-pill"
          aria-label="Call Melbourne Desk"
          title="Call Melbourne Desk"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
          </svg>
          <span>Call Desk</span>
        </a>
        <a
          href="https://wa.me/61423269586?text=G%27day%20Melbourne%20Desk%2C%20I%27d%20like%20to%20test%20AutoQuote%20AU."
          target="_blank"
          rel="noopener"
          class="ob-contact-pill ob-contact-pill--wa"
          aria-label="Chat on WhatsApp"
          title="WhatsApp Melbourne Desk"
          onclick={() => trackAutoQuoteEvent('autoquote_whatsapp_click')}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M20.52 3.48A11.82 11.82 0 0 0 12.06 0C5.52 0 .2 5.32.2 11.86c0 2.09.55 4.13 1.59 5.93L0 24l6.38-1.67a11.84 11.84 0 0 0 5.68 1.45h.01c6.54 0 11.86-5.32 11.86-11.86 0-3.17-1.23-6.15-3.41-8.44ZM12.07 21.78h-.01a9.86 9.86 0 0 1-5.03-1.38l-.36-.21-3.79.99 1.01-3.69-.24-.38a9.85 9.85 0 0 1-1.51-5.25c0-5.45 4.44-9.89 9.92-9.89 2.64 0 5.13 1.03 7 2.9a9.83 9.83 0 0 1 2.9 7c0 5.46-4.44 9.91-9.89 9.91Zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Z" />
          </svg>
          <span>WhatsApp</span>
        </a>
        <span class="sep" aria-hidden="true">·</span>
        <button type="button" class="ob-legal-btn" onclick={() => openLegal('privacy')}>Privacy (APPs)</button>
        <span class="sep" aria-hidden="true">·</span>
        <button type="button" class="ob-legal-btn" onclick={() => openLegal('terms')}>Terms &amp; ACL</button>
      </div>
    </div>
  </footer>
</div>

<LegalComplianceModal
  open={legalOpen}
  initialSection={legalSection}
  onClose={() => (legalOpen = false)}
/>

<AqAssistantWidget
  variant="obsidian"
  context="landing"
  onOpenAuth={(tab) => onOpenAuth(tab)}
/>

<style lang="scss">
  .ob-page {
    min-height: 100vh;
    background: #050608;
    color: #f8fafc;
    overflow-x: clip;
  }

  /* 1. HEADER (overlays top of 100dvh concrete showroom) */
  .ob-header {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    z-index: 60;
    background: linear-gradient(180deg, rgba(4, 6, 10, 0.84) 0%, rgba(4, 6, 10, 0.42) 100%);
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);

    &__inner {
      max-width: 1440px;
      margin: 0 auto;
      padding: 0 18px;
      height: 54px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;

      @media (min-width: 768px) {
        padding: 0 clamp(24px, 4vw, 60px);
        height: 60px;
      }
    }

    &__right {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-shrink: 0;
    }
  }

  .ob-brand {
    text-decoration: none;
    color: #f8fafc;
    display: inline-flex;
    align-items: center;
  }

  .ob-nav {
    display: none;
    align-items: center;
    gap: 22px;

    @media (min-width: 1020px) {
      display: flex;
    }

    button {
      background: none;
      border: none;
      padding: 0;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12.5px;
      font-weight: 500;
      color: #8b95a5;
      cursor: pointer;
      transition: color 140ms ease;

      i {
        width: 4px;
        height: 4px;
        border-radius: 50%;
        background: rgba(148, 163, 184, 0.4);
        transition: background 140ms ease;
      }

      &:hover {
        color: #f8fafc;
        i { background: #f8fafc; }
      }
    }
  }

  .ob-edge-pill {
    display: none;

    @media (min-width: 860px) {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 9px;
      border-radius: 6px;
      border: 1px solid rgba(16, 185, 129, 0.24);
      background: rgba(16, 185, 129, 0.08);
      color: #10b981;
      font-family: 'JetBrains Mono', monospace;
      font-variant-numeric: tabular-nums;
      font-size: 10.5px;
      font-weight: 600;
      white-space: nowrap;

      i {
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: #10b981;
        box-shadow: 0 0 8px rgba(16, 185, 129, 0.85);
      }
    }
  }

  .ob-signin-link {
    display: none;
    background: none;
    border: none;
    padding: 0;
    color: #8b95a5;
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;

    @media (min-width: 768px) {
      display: inline-flex;
    }

    &:hover { color: #f8fafc; }
  }

  .nav-trial-desktop {
    display: none;
    align-items: center;
    height: 32px;
    padding: 0 13px;
    border: none;
    border-radius: 7px;
    background: #f59e0b;
    color: #050608;
    font-size: 12.5px;
    font-weight: 700;
    white-space: nowrap;
    cursor: pointer;
    transition: background 140ms ease;

    &:hover { background: #fbbf24; }
  }

  .mobile-trial-btn {
    display: inline-flex;
    align-items: center;
    height: 30px;
    padding: 0 12px;
    border: none;
    border-radius: 7px;
    background: #f59e0b;
    color: #050608;
    font-size: 12px;
    font-weight: 700;
    white-space: nowrap;
    cursor: pointer;
  }

  @media (min-width: 768px) {
    .nav-trial-desktop { display: inline-flex !important; }
    .mobile-trial-btn { display: none !important; }
  }

  .ob-burger {
    width: 32px;
    height: 32px;
    background: transparent;
    border: 1px solid rgba(255, 255, 255, 0.11);
    border-radius: 7px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: 4px;
    cursor: pointer;

    @media (min-width: 1020px) {
      display: none;
    }

    span {
      width: 15px;
      height: 1.5px;
      background: #e2e8f0;
      display: block;
    }
  }

  .ob-mobile-drawer {
    display: flex;
    flex-direction: column;
    background: rgba(5, 6, 8, 0.98);
    border-top: 1px solid rgba(255, 255, 255, 0.065);
    padding: 6px 18px 14px;

    button {
      background: none;
      border: none;
      border-bottom: 1px solid rgba(255, 255, 255, 0.055);
      padding: 13px 0;
      text-align: left;
      color: #e2e8f0;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;

      &:last-child { border-bottom: none; color: #f59e0b; }
    }
  }

  /* 2. HERO (Full-Bleed 100dvh Need for Speed AQ-88 Concrete Showroom) */
  .ob-hero {
    position: relative;
    padding: 0;
    background: #030406;
  }

  /* SHARED SECTION HEADERS & BUTTONS */
  .sec-head {
    text-align: center;
    max-width: 720px;
    margin: 0 auto 56px;

    h2 {
      margin: 0 0 12px;
      font-size: clamp(1.65rem, 3.1vw, 2.45rem);
      font-weight: 700;
      letter-spacing: -0.03em;
      line-height: 1.12;
      color: #f8fafc;
    }

    p {
      margin: 0;
      font-size: 15px;
      line-height: 1.6;
      color: #8b95a5;
    }
  }

  .plain-kicker {
    display: block;
    font-family: 'JetBrains Mono', monospace;
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.12em;
    color: #5b6472;
    margin-bottom: 14px;
  }

  .ob-amber-solid {
    min-height: 44px;
    padding: 0 22px;
    border: none;
    border-radius: 8px;
    background: #f59e0b;
    color: #050608;
    font-size: 13.5px;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
    transition: background 140ms ease;

    &:hover { background: #fbbf24; }
  }

  .ob-ghost-btn {
    min-height: 42px;
    padding: 0 18px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.03);
    color: #e2e8f0;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    transition: border-color 140ms ease, background 140ms ease;

    &:hover {
      border-color: rgba(255, 255, 255, 0.24);
      background: rgba(255, 255, 255, 0.06);
    }
  }

  .ob-btn-full {
    width: 100%;
  }

  /* 3. SECTION 01 — 5-NODE TIMELINE + 68-TICK SVG SPECTROGRAM */
  .timeline {
    position: relative;
    display: grid;
    grid-template-columns: 1fr;
    gap: 22px;
    max-width: 1040px;
    margin: 0 auto;

    @media (min-width: 900px) {
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 14px;
    }

    &__track {
      position: absolute;
      left: 18px;
      top: 19px;
      bottom: 19px;
      width: 1px;
      background: linear-gradient(180deg, #f59e0b 0%, #f59e0b 70%, #10b981 100%);
      opacity: 0.75;

      @media (min-width: 900px) {
        left: 10%;
        right: 10%;
        top: 19px;
        bottom: auto;
        width: auto;
        height: 1px;
        background: linear-gradient(90deg, #f59e0b 0%, #f59e0b 70%, #10b981 100%);
      }
    }
  }

  .node {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: flex-start;
    gap: 16px;
    text-align: left;

    @media (min-width: 900px) {
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 14px;
    }

    &__outer {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      flex-shrink: 0;
      display: grid;
      place-items: center;
      background: #050608;
      border: 1px solid rgba(245, 158, 11, 0.45);
      box-shadow: 0 0 22px rgba(245, 158, 11, 0.22);
    }

    &__inner {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      border: 1px solid rgba(245, 158, 11, 0.55);
    }

    &__dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #f59e0b;
    }

    &.is-final {
      .node__outer {
        border-color: rgba(16, 185, 129, 0.55);
        box-shadow: 0 0 24px rgba(16, 185, 129, 0.28);
      }
      .node__inner { border-color: rgba(16, 185, 129, 0.65); }
      .node__dot { background: #10b981; }
      .node__sec { color: #10b981; }
    }

    &__text {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 3px;

      @media (min-width: 900px) {
        align-items: center;
      }

      strong {
        font-size: 12px;
        font-weight: 600;
        color: #f8fafc;
      }

      small {
        font-size: 11px;
        line-height: 1.45;
        color: #64748b;
        max-width: 170px;
      }
    }

    &__sec {
      font-style: normal;
      font-family: 'JetBrains Mono', monospace;
      font-variant-numeric: tabular-nums;
      font-size: 14px;
      font-weight: 700;
      color: #f59e0b;
    }
  }

  .spectro {
    max-width: 880px;
    margin: 44px auto 0;
    padding: 18px 22px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .sp-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px 14px;
    align-items: center;
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: 10.5px;

    @media (min-width: 720px) {
      grid-template-columns: 168px minmax(0, 1fr) auto;
    }
  }

  .sp-lbl {
    color: #8b95a5;
    font-weight: 600;
    grid-column: 1;
    &--emerald { color: #10b981; }
  }

  .sp-svg {
    width: 100%;
    height: 14px;
    display: block;
    grid-column: 1 / -1;
    grid-row: 2;

    @media (min-width: 720px) {
      grid-column: 2;
      grid-row: 1;
    }

    &--glow {
      filter: drop-shadow(0 0 3px rgba(16, 185, 129, 0.55));
    }
  }

  .sp-val {
    color: #8b95a5;
    font-weight: 600;
    white-space: nowrap;
    grid-column: 2;
    grid-row: 1;

    @media (min-width: 720px) {
      grid-column: 3;
      min-width: 168px;
      text-align: right;
    }

    &--emerald { color: #10b981; }
  }

  .spectro-caption {
    margin: 18px 0 0;
    text-align: center;
    font-size: 12.5px;
    color: #8b95a5;
  }

  /* 4. SECTION 02 — PHYSICAL MICRO-PRINT A4 SHEET */
  .proof-grid {
    max-width: 960px;
    margin: 0 auto;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 52px;
    align-items: center;

    @media (min-width: 860px) {
      grid-template-columns: 0.96fr 1fr;
      gap: 64px;
    }
  }

  .a4-stage {
    display: flex;
    justify-content: center;
    padding: 12px 0;
  }

  .a4-sheet {
    position: relative;
    width: 330px;
    max-width: 86vw;
    aspect-ratio: 210 / 297;
    background: #ffffff;
    color: #0f172a;
    padding: 26px 24px;
    border-radius: 3px;
    transform: rotate(-3.5deg);
    box-shadow: 0 40px 100px rgba(0, 0, 0, 0.92), 0 0 1px rgba(255, 255, 255, 0.4);
    text-decoration: none;
    display: flex;
    flex-direction: column;
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
    transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);

    &:hover {
      transform: rotate(-1.5deg);
    }
  }

  .a4-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 10px;
    padding-bottom: 10px;
    border-bottom: 1.5px solid #0f172a;

    strong {
      display: block;
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: #0f172a;
    }

    span {
      display: block;
      font-size: 7.5px;
      color: #64748b;
      margin-top: 2px;
    }
  }

  .a4-ref {
    text-align: right;
    white-space: nowrap;

    small {
      display: block;
      font-size: 6.5px;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }

    strong {
      font-family: 'JetBrains Mono', monospace;
      font-size: 8px;
      letter-spacing: 0.02em;
    }
  }

  .a4-meta-row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 10px;
    align-items: center;
    padding: 12px 0;
    border-bottom: 0.5px solid #e2e8f0;
  }

  .a4-meta-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px 10px;
    font-size: 7.5px;

    small {
      display: block;
      font-size: 6px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #64748b;
    }

    span {
      color: #0f172a;
      font-weight: 500;
    }
  }

  .a4-total-box {
    text-align: right;
    padding: 7px 10px;
    background: #f8fafc;
    border: 0.5px solid #e2e8f0;
    border-radius: 2px;

    small {
      display: block;
      font-size: 7px;
      letter-spacing: 0.06em;
      color: #64748b;
    }

    strong {
      font-family: 'JetBrains Mono', monospace;
      font-variant-numeric: tabular-nums;
      font-size: 14px;
      font-weight: 700;
      color: #0f172a;
    }
  }

  .a4-ledger {
    width: 100%;
    border-collapse: collapse;
    margin-top: 12px;
    font-size: 7.5px;

    th {
      text-align: left;
      font-size: 7px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #64748b;
      padding: 5px 4px;
      border-bottom: 0.75px solid #cbd5e1;
    }

    td {
      padding: 7px 4px;
      color: #1e293b;
      border-bottom: 0.5px solid #e2e8f0;
      vertical-align: top;
      line-height: 1.3;
    }

    .r { text-align: right; white-space: nowrap; }
    .m { font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums; }
  }

  .a4-sums {
    margin-left: auto;
    margin-top: 14px;
    width: 176px;
    display: flex;
    flex-direction: column;
    gap: 5px;
    font-size: 8px;
    color: #475569;

    div {
      display: flex;
      justify-content: space-between;
      gap: 8px;

      span:last-child {
        font-family: 'JetBrains Mono', monospace;
        font-variant-numeric: tabular-nums;
      }
    }

    &__grand {
      margin-top: 3px;
      padding-top: 6px;
      border-top: 1px solid #0f172a;
      font-size: 8.5px;
      font-weight: 700;
      color: #0f172a;
    }
  }

  .a4-foot {
    margin-top: auto;
    padding-top: 14px;
    border-top: 0.5px solid #e2e8f0;
    font-size: 6.5px;
    color: #64748b;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .a4-sig {
    font-size: 7px;
    color: #334155;
    padding-top: 6px;
  }

  .a4-hash {
    font-family: 'JetBrains Mono', monospace;
    font-size: 6.5px;
    letter-spacing: 0.04em;
    color: #64748b;
  }

  .a4-stamp {
    position: absolute;
    right: 20px;
    bottom: 14px;
    width: 58px;
    height: 58px;
    border-radius: 50%;
    border: 1.5px solid #059669;
    box-shadow: inset 0 0 0 3px #ffffff, inset 0 0 0 4px #059669;
    transform: rotate(-16deg);
    color: #047857;
    opacity: 0.85;
    mix-blend-mode: multiply;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    font-family: 'JetBrains Mono', monospace;
    line-height: 1.1;
    pointer-events: none;

    span { font-size: 6.5px; font-weight: 600; letter-spacing: 0.05em; }
    strong { font-size: 8px; font-weight: 800; letter-spacing: 0.06em; }
  }

  .proof-list {
    display: flex;
    flex-direction: column;
    gap: 12px;

    h3 {
      margin: 0 0 6px;
      font-size: 14px;
      font-weight: 600;
      color: #f8fafc;
    }
  }

  .dl-row {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 14px 16px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.025);
    border: 1px solid var(--border-hairline);
    box-shadow: var(--border-highlight);
    text-decoration: none;
    color: #f8fafc;
    transition: border-color 140ms ease, background 140ms ease;

    &:hover {
      border-color: rgba(255, 255, 255, 0.16);
      background: rgba(255, 255, 255, 0.045);
    }

    @media (max-width: 767px) {
      &--primary {
        border-color: rgba(245, 158, 11, 0.55);
      }
    }

    &__ico {
      width: 32px;
      height: 32px;
      border-radius: 7px;
      display: grid;
      place-items: center;
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid rgba(255, 255, 255, 0.08);
      font-size: 13px;
      color: #f59e0b;
      flex-shrink: 0;
    }

    &__body {
      strong {
        display: block;
        font-size: 13.5px;
        font-weight: 600;
        color: #f8fafc;
      }

      span {
        display: block;
        margin-top: 2px;
        font-family: 'JetBrains Mono', monospace;
        font-size: 11px;
        color: #8b95a5;
      }
    }
  }

  .cap-diff {
    padding: 13px 15px;
    display: flex;
    flex-direction: column;
    gap: 8px;

    &__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 7px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.06);
      font-family: 'JetBrains Mono', monospace;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: #94a3b8;

      em {
        font-style: normal;
        color: #10b981;
      }
    }

    &__row {
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 12px;
      line-height: 1.45;
      color: #cbd5e1;

      small {
        font-family: 'JetBrains Mono', monospace;
        font-size: 9.5px;
        font-weight: 600;
        letter-spacing: 0.06em;
        color: #64748b;
      }

      strong {
        font-family: 'JetBrains Mono', monospace;
        font-variant-numeric: tabular-nums;
        color: #f8fafc;
      }

      b {
        font-family: 'JetBrains Mono', monospace;
        font-size: 11px;
        color: #f87171;
      }

      em {
        font-style: normal;
        font-family: 'JetBrains Mono', monospace;
        font-size: 11px;
        color: #10b981;
      }
    }
  }

  .proof-note {
    margin: 6px 0 0;
    font-size: 12px;
    line-height: 1.5;
    color: #5b6472;
  }

  /* 5. SECTION 03 — PRICING */
  .trial-strip {
    max-width: 1040px;
    margin: 0 auto 20px;
    padding: 18px 22px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 16px;

    strong {
      display: block;
      font-family: 'JetBrains Mono', monospace;
      font-size: 12.5px;
      letter-spacing: 0.04em;
      color: #f59e0b;
    }

    span {
      display: block;
      margin-top: 4px;
      font-size: 13.5px;
      color: #8b95a5;
    }
  }

  .pricing-grid {
    max-width: 1040px;
    margin: 0 auto;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;

    @media (min-width: 860px) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  .tier {
    display: flex;
    flex-direction: column;
    padding: 28px 26px;

    &--pro {
      border-top: 1px solid rgba(245, 158, 11, 0.55);
      background:
        radial-gradient(ellipse 90% 45% at 50% 0%, rgba(245, 158, 11, 0.10), transparent 72%),
        var(--bg-card);
    }

    ul {
      list-style: none;
      margin: 0 0 26px;
      padding: 0;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 10px;

      li {
        position: relative;
        padding-left: 18px;
        font-size: 13.5px;
        color: #cbd5e1;
        line-height: 1.45;

        &::before {
          content: '✓';
          position: absolute;
          left: 0;
          color: #10b981;
          font-weight: 700;
        }
      }
    }
  }

  .tier-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .tier-label {
    font-family: 'JetBrains Mono', monospace;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: #8b95a5;

    &--amber { color: #f59e0b; }
  }

  .tier-pop {
    padding: 3px 9px;
    border-radius: 999px;
    background: rgba(245, 158, 11, 0.1);
    border: 1px solid rgba(245, 158, 11, 0.35);
    color: #f59e0b;
    font-size: 10px;
    font-weight: 700;
  }

  .tier-price {
    margin: 14px 0 4px;
    display: flex;
    align-items: baseline;
    gap: 6px;
    font-variant-numeric: tabular-nums;

    strong {
      font-size: 38px;
      font-weight: 700;
      letter-spacing: -0.03em;
      color: #f8fafc;
    }

    span {
      font-size: 14px;
      color: #5b6472;
    }
  }

  .tier-sub {
    margin: 0 0 22px;
    font-size: 12.5px;
    color: #8b95a5;
  }

  .trust-grid {
    max-width: 1040px;
    margin: 24px auto 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;

    @media (min-width: 860px) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  .trust-card {
    padding: 20px 22px;
    display: flex;
    flex-direction: column;
    gap: 10px;

    &--privacy {
      border-color: rgba(16, 185, 129, 0.22);
    }

    &__tag {
      font-family: 'JetBrains Mono', monospace;
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: #f59e0b;

      &--emerald {
        color: #10b981;
      }
    }

    p {
      margin: 0;
      flex: 1;
      font-size: 13px;
      line-height: 1.58;
      color: #cbd5e1;

      strong {
        color: #f8fafc;
        font-weight: 600;
      }
    }

    footer {
      padding-top: 10px;
      border-top: 1px solid rgba(255, 255, 255, 0.055);
      font-family: 'JetBrains Mono', monospace;
      font-size: 10.5px;
      color: #64748b;
    }
  }

  /* 6. SECTION 04 — PARTNER PROGRAM */
  .partner-inner {
    max-width: 960px;

    h2 {
      margin: 0 0 10px;
      font-size: clamp(1.7rem, 3.2vw, 2.5rem);
      font-weight: 700;
      letter-spacing: -0.03em;
      color: #f8fafc;
    }
  }

  .partner-lead {
    margin: 0 0 24px;
    font-size: 15px;
    color: #8b95a5;
    max-width: 640px;
    line-height: 1.55;
  }

  .hubs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 18px;
    margin-bottom: 24px;
    font-size: 13px;
    color: #e2e8f0;

    &__lbl { color: #5b6472; }

    span {
      display: inline-flex;
      align-items: center;
      gap: 6px;

      i {
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: #10b981;
      }
    }
  }

  .ref-box {
    max-width: 560px;
    display: flex;
    align-items: center;
    overflow: hidden;
    margin-bottom: 10px;
    border-radius: 9px;

    .ref-prefix {
      padding: 0 12px 0 14px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #8b95a5;
      white-space: nowrap;
      border-right: 1px solid rgba(255, 255, 255, 0.07);
    }

    input {
      flex: 1;
      min-width: 72px;
      background: transparent;
      border: none;
      color: #f8fafc;
      font-family: 'JetBrains Mono', monospace;
      font-size: 12.5px;
      font-weight: 600;
      padding: 12px 12px;

      &:focus { outline: none; }
    }

    .ref-copy-btn {
      padding: 12px 16px;
      border: none;
      border-left: 1px solid rgba(255, 255, 255, 0.08);
      background: rgba(255, 255, 255, 0.03);
      color: #e2e8f0;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;

      &:hover { color: #f59e0b; }
    }
  }

  .ref-live-url {
    margin: 0 0 20px;
    font-size: 12px;
    color: #8b95a5;

    output {
      font-family: 'JetBrains Mono', monospace;
      font-weight: 600;
      color: #10b981;
      word-break: break-all;
    }

    .ref-demo-note {
      display: block;
      margin-top: 5px;
      font-size: 11px;
      color: #64748b;
    }
  }

  .partner-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 20px;
    margin-bottom: 28px;
    font-size: 13px;
    font-weight: 600;
  }

  .wa-link {
    color: #10b981;
    text-decoration: none;

    &:hover { text-decoration: underline; }
  }

  .desk-link {
    background: none;
    border: none;
    padding: 0;
    color: #cbd5e1;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;

    &:hover { color: #f8fafc; }
  }

  .payout {
    padding-top: 22px;
    border-top: 1px solid rgba(255, 255, 255, 0.065);
    display: flex;
    flex-direction: column;
    gap: 5px;

    &__kicker {
      font-family: 'JetBrains Mono', monospace;
      font-size: 11.5px;
      font-weight: 600;
      color: #10b981;
    }

    strong {
      font-family: 'JetBrains Mono', monospace;
      font-variant-numeric: tabular-nums;
      font-size: 14.5px;
      color: #f8fafc;

      em {
        font-style: normal;
        font-family: 'Inter', sans-serif;
        font-weight: 400;
        color: #8b95a5;
        font-size: 13px;
      }
    }

    small {
      font-size: 12px;
      color: #5b6472;
    }
  }

  /* 7. SECTION 05 — 2-COLUMN FAQ */
  .faq-h2 {
    margin: 0 0 32px;
    font-size: clamp(1.65rem, 3vw, 2.3rem);
    font-weight: 700;
    letter-spacing: -0.03em;
    color: #f8fafc;
  }

  .faq-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0 48px;
    interpolate-size: allow-keywords;

    @media (min-width: 820px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .faq {
    border-top: 1px solid rgba(255, 255, 255, 0.065);

    &:last-child {
      border-bottom: 1px solid rgba(255, 255, 255, 0.065);
    }

    @media (min-width: 820px) {
      &:nth-last-child(2) {
        border-bottom: 1px solid rgba(255, 255, 255, 0.065);
      }
    }

    summary {
      list-style: none;
      cursor: pointer;
      padding: 18px 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      font-size: 14px;
      font-weight: 600;
      color: #f8fafc;

      &::-webkit-details-marker { display: none; }

      &::after {
        content: '+';
        font-family: 'JetBrains Mono', monospace;
        font-size: 17px;
        color: #8b95a5;
        flex-shrink: 0;
      }
    }

    &[open] summary::after {
      content: '−';
      color: #f59e0b;
    }

    &::details-content {
      block-size: 0;
      overflow-y: clip;
      transition:
        content-visibility 0.25s allow-discrete,
        block-size 0.25s ease;
    }

    &[open]::details-content {
      block-size: auto;
    }

    &__body {
      padding-bottom: 18px;

      p {
        margin: 0;
        font-size: 13.5px;
        line-height: 1.62;
        color: #8b95a5;
      }
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .faq::details-content {
      transition-duration: 0.001ms !important;
    }
  }

  /* 8. HORIZON */
  .ob-horizon {
    position: relative;
    padding: 128px 24px 112px;
    background:
      radial-gradient(ellipse 60% 50% at 50% 100%, rgba(245, 158, 11, 0.14), transparent 70%),
      #050608;

    &::before {
      content: '';
      position: absolute;
      top: 0;
      left: 5%;
      right: 5%;
      height: 1px;
      background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.07) 25%, rgba(255, 255, 255, 0.07) 75%, transparent);
    }

    @media (max-width: 767px) {
      padding: 88px 18px 80px;
    }

    &__inner {
      max-width: 680px;
      margin: 0 auto;
      text-align: center;
    }

    h2 {
      margin: 0 0 12px;
      font-size: clamp(1.75rem, 3.5vw, 2.75rem);
      font-weight: 700;
      letter-spacing: -0.03em;
      line-height: 1.1;
      color: #f8fafc;
    }

    p {
      margin: 0 0 28px;
      font-size: 15px;
      line-height: 1.55;
      color: #8b95a5;
    }
  }

  .horizon-form {
    display: flex;
    flex-direction: column;
    gap: 10px;
    max-width: 560px;
    margin: 0 auto 18px;

    @media (min-width: 620px) {
      flex-direction: row;
    }

    input {
      flex: 1;
      min-height: 44px;
      padding: 0 14px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: #0a0d12;
      color: #f8fafc;
      font-family: 'JetBrains Mono', monospace;
      font-size: 12.5px;

      &::placeholder { color: #5b6472; }
      &:focus {
        outline: none;
        border-color: rgba(245, 158, 11, 0.6);
      }
    }
  }

  .horizon-links {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 10px;
    color: #5b6472;

    button {
      background: none;
      border: none;
      padding: 0;
      color: #8b95a5;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;

      &:hover { color: #f8fafc; }
    }
  }

  /* MINIMAL 1-LINE FOOTER */
  .ob-footer {
    border-top: 1px solid rgba(255, 255, 255, 0.065);
    background: #050608;

    &__inner {
      max-width: 1160px;
      margin: 0 auto;
      padding: 22px 24px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px 20px;

      @media (max-width: 767px) {
        padding: 20px 18px;
      }
    }

    &__left {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 14px;
    }

    &__entity {
      font-size: 12px;
      color: #64748b;
    }

    &__meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 10px;
      font-size: 12px;
      color: #64748b;

      .sep {
        color: #334155;
      }
    }
  }

  .ob-contact-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 11px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.10);
    background: rgba(255, 255, 255, 0.03);
    color: #cbd5e1;
    font-size: 12px;
    font-weight: 500;
    text-decoration: none;
    transition: border-color 140ms ease, color 140ms ease, background 140ms ease;

    &:hover {
      border-color: rgba(255, 255, 255, 0.24);
      color: #ffffff;
      background: rgba(255, 255, 255, 0.06);
    }

    &--wa {
      svg {
        color: #10b981;
      }

      &:hover {
        border-color: rgba(16, 185, 129, 0.42);
      }
    }
  }

  .ob-legal-btn {
    background: none;
    border: none;
    padding: 0;
    color: #64748b;
    font-size: 12px;
    text-decoration: none;
    cursor: pointer;

    &:hover { color: #f8fafc; }
  }
</style>
