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

  interface TimeMoment {
    id: string;
    stepNum: string;
    shortTab: string;
    title: string;
    dreamLine: string;
    oldMinutes: number;
    newSeconds: number;
    oldPain: string;
    newMagic: string;
    previewTitle: string;
    screenshot?: string;
    screenshotAlt?: string;
    rows: Array<{ label: string; value: string; tone: 'emerald' | 'cyan' | 'amber' | 'rose' }>;
    impactQuote: string;
  }

  const BENCHMARKS = [
    {
      value: '91.7%',
      label: 'Blind Crash Recall',
      sub: '247 unseen collision & control photos (zero zone hint)',
    },
    {
      value: '0.0%',
      label: 'Glare False Positives',
      sub: 'Sky glare, wet clearcoat & background yard cars isolated out',
    },
    {
      value: '163 AU Makes',
      label: 'Live AU Wrecker, eBay AU & OEM Feed',
      sub: '2,047 AU models · local crash-parts seed + Dealer / PartsCheck CSV & REST',
    },
    {
      value: '88-Sec Draft',
      label: 'First Draft & Pre-Audit',
      sub: 'Estimator stays in control · 10% GST, Xero AU CSV & Tamper-Proof Audit Stamp',
    },
  ];

  const MOMENTS: TimeMoment[] = [
    {
      id: 'photo-first-draft',
      stepNum: '01',
      shortTab: 'Photo → First Draft',
      title: 'Snap 1 Yard Photo. Get an 88-Sec First Draft & Hidden-Damage Prompts.',
      dreamLine:
        'No more starting from a blank screen — AI drafts visible panels while your estimator keeps final sign-off.',
      oldMinutes: 12,
      newSeconds: 18,
      oldPain:
        '12 min sorting 20 phone photos, keying visible panels one by one & risking missed ADAS or sensor checks.',
      newMagic:
        '18 sec — AI erases yard clutter & glare, drafts visible panels with 3-zone confidence, and prompts behind-the-bumper strip-down checks.',
      previewTitle: '2020 Ford Ranger · First-Draft Triage (Estimator Stays in Control)',
      screenshot: '/media/autoquote-cockpit-hero.webp',
      screenshotAlt:
        'AutoQuote AU 3-Zone AI Vision isolating visible front-guard damage on a 2020 Ford Ranger with strip-down verification prompts',
      rows: [
        { label: 'Background Yard Car & Shed', value: 'Erased (0.0% Leakage)', tone: 'cyan' },
        { label: '#1 Crushed Front Guard (FR-GUARD)', value: '86% Confirmed · Draft Replace', tone: 'emerald' },
        { label: 'Behind-the-Bumper Check', value: 'Strip-Down & ADAS Prompt Flagged', tone: 'amber' },
      ],
      impactQuote:
        'Builds the visible-panel first draft before the customer leaves — while your estimator verifies hidden rail damage.',
    },
    {
      id: 'live-au-parts',
      stepNum: '02',
      shortTab: 'Live AU Parts Feed',
      title: 'Stop Calling 5 Wreckers & Opening 14 eBay Tabs for Every Job.',
      dreamLine:
        'Live AU wrecker & eBay AU market pricing, 163-make local catalog, plus dealer & PartsCheck-compatible CSV imports.',
      oldMinutes: 18,
      newSeconds: 24,
      oldPain:
        '18 min sitting on hold with dealerships & wreckers, hunting MPNs across tabs & risking wrong-make mistakes.',
      newMagic:
        '24 sec — Pulls live AU wrecker & eBay AU listings, same-make OEM/aftermarket seed parts (163 makes), and custom dealer or PartsCheck-format CSVs.',
      previewTitle: 'Live AU Wrecker & eBay AU Feed · Dealer / PartsCheck CSV Ready',
      rows: [
        { label: 'Ford Ranger FR-GUARD (OEM MPN)', value: 'A$485.00 · Exact Make Match', tone: 'emerald' },
        { label: 'Live AU Wrecker & eBay AU Feed', value: '12 Verified AU Listings Checked', tone: 'cyan' },
        { label: 'Dealer & PartsCheck-Format CSV', value: 'Custom Pricebooks & REST Ready', tone: 'emerald' },
        { label: 'NTAR / LTAR + AS 5732 EV Matrix', value: '50 AU Ops + Auto 2K Paint ($52/hr)', tone: 'amber' },
      ],
      impactQuote:
        'Built for independent shops & assessors — cuts parts-sourcing phone tag by up to 80% alongside your existing suppliers.',
    },
    {
      id: 'pdf-overquote-audit',
      stepNum: '03',
      shortTab: '1-Click PDF Audit',
      title: 'Audit Capricorn List vs Trade Net & EX CHINA NO ETA Backorders.',
      dreamLine:
        'Built for 30-year independent motor assessors & quote auditors: List-vs-Net margin split, hire-car demurrage alerts & live AU parts variance.',
      oldMinutes: 35,
      newSeconds: 14,
      oldPain:
        '35 min printing 2-page Capricorn/Pentana sheets, checking List vs Net margins & missing EX CHINA NO ETA backorder traps.',
      newMagic:
        '14 sec — Drop any Capricorn/Pentana or shop PDF to reveal List vs Trade Net margins, flag EX CHINA NO ETA hire-car blowouts & benchmark live AU pricing.',
      previewTitle: 'PDF Quote Auditor · Capricorn List-vs-Net & Backorder Demurrage',
      rows: [
        { label: 'Capricorn List vs Trade Net', value: 'A$3,458.62 List vs A$3,150.44 Net', tone: 'cyan' },
        { label: 'Workshop Trade Margin Captured', value: 'A$308.18 Margin · 1-Click Toggle', tone: 'emerald' },
        { label: '7 Backorders · EX CHINA NO ETA', value: '45d Hire-Car Exposure (A$4,275)', tone: 'rose' },
        { label: 'Assessor Variance & Counter CSV', value: '1-Click Disputed Lines Schedule', tone: 'emerald' },
      ],
      impactQuote:
        'Catching just ONE inflated claim pays for your entire PRO assessor subscription for the month.',
    },
    {
      id: 'insurer-pre-audit',
      stepNum: '04',
      shortTab: 'Salvage & WOVR',
      title: '6-Insurer Write-Off, Pickles/Manheim Salvage & Austroads WOVR Pre-Audit.',
      dreamLine:
        'Calculates true Australian net total-loss economics (PABV − Salvage vs Repair + 10% Supplement + Hire Car) alongside iBodyshop, ORM, EstImage & AudaNet.',
      oldMinutes: 10,
      newSeconds: 12,
      oldPain:
        '10+ min calculating salvage break-evens by hand — or stripping an EV before catching AS 5732 HV isolation & WOVR thresholds.',
      newMagic:
        '12 sec — Audits IAG, Suncorp, Allianz, QBE, RACQ/RAA & Youi caps, Pickles/Manheim salvage ceiling, Austroads WOVR structural rules & AS 5732 EV HV safety.',
      previewTitle: 'Salvage + Credit-Hire + WOVR Engine · 6 AU Insurer Profiles',
      rows: [
        { label: '6 AU Insurers (IAG/Suncorp/QBE/RACV)', value: '65%–70% Caps + Salvage Break-Even', tone: 'emerald' },
        { label: 'Austroads WOVR & AS 5732:2022 EV', value: 'Statutory SWO & HV LOTO Checks', tone: 'cyan' },
        { label: 'BMS & Portal Compatibility', value: 'Alongside iBodyshop / ORM / EstImage', tone: 'cyan' },
        { label: 'Integer-Cent 10% GST Check', value: 'Ex A$7,990.62 + GST A$799.06', tone: 'emerald' },
      ],
      impactQuote:
        'Flags borderline economic write-offs early — saving bays, strip-down hours, and back-and-forth rework.',
    },
    {
      id: 'one-click-xero-stamp',
      stepNum: '05',
      shortTab: 'A4 + Xero/MYOB',
      title: '1-Click MVIRI A4 Tax Invoice, Xero AU, MYOB AU & DMS CSV.',
      dreamLine:
        'MVIRI Code-aligned A4 paperwork + instant exports for Xero, MYOB Business/AccountRight, and workshop DMS schedules.',
      oldMinutes: 15,
      newSeconds: 20,
      oldPain:
        '15 min re-typing approved lines into Xero or MYOB, fixing GST rounding & emailing plain PDFs with no MVIRI sign-off or audit hash.',
      newMagic:
        '20 sec — Prints white-label MVIRI A4 Estimate / ATO Tax Invoice with Tamper-Proof Hash + 1-click Xero AU, MYOB AU & DMS Schedule CSVs.',
      previewTitle: 'MVIRI A4 Audit Stamp + 1-Click Xero AU, MYOB AU & DMS CSV',
      screenshot: '/media/autoquote-a4-proof.webp',
      screenshotAlt:
        'A4 Australian collision estimate with Tamper-Proof Audit Stamp for 2020 Ford Ranger totalling A$8,789.68 Inc-GST',
      rows: [
        { label: 'Grand Total (Exact AUD Cents)', value: 'A$8,789.68 Inc-GST · MVIRI Sign-Off', tone: 'emerald' },
        { label: 'Tamper-Proof Audit Stamp', value: 'FNV-1a + Merkle Root Attached', tone: 'cyan' },
        { label: 'Xero AU + MYOB AU + DMS CSV', value: '1-Click Tax Invoice & Schedule CSVs', tone: 'emerald' },
      ],
      impactQuote:
        'Ready-to-send paperwork for private clients, fleets & insurers — finish your day on time.',
    },
  ];

  const PLANS = [
    {
      tier: 'TRIAL',
      name: '2-Hour Preview Trial',
      price: 'A$0',
      cadence: '2 active hours from first login',
      badge: 'No Card Required',
      featured: false,
      features: [
        'Timer starts ONLY on your first sign-in (zero wasted time)',
        '25 part lookups + full Rego / VIN estimating workbench',
        '1 free taste of Capricorn PDF Auditor & 6-Insurer Write-Off Pre-Audit',
        '1 free taste of Bulk eBay AU Audit + ATO, Xero & MYOB AU CSV',
        '50 NTAR/LTAR & AS 5732:2022 EV AU labour operations',
      ],
    },
    {
      tier: 'STARTER',
      name: 'Solo Assessor (Starter)',
      price: 'A$299',
      cadence: 'per 30 days · Ex-lock-in',
      badge: 'Private & Fleet Shops',
      featured: false,
      features: [
        '150 part lookups/week (rolling 7 days · 1 bound PC)',
        '163 AU makes · 2,047 models + local AU crash-parts seed',
        'Live AU Wrecker & eBay AU Feed + 50 NTAR/LTAR & EV labour times',
        'Unlimited White-Label A4 Estimate, ATO Tax Invoice, Xero AU & MYOB AU CSV',
        'Dealer / PartsCheck-format CSV Importer + 1 free PDF Auditor taste',
      ],
    },
    {
      tier: 'PRO',
      name: 'High-Volume Assessor (Pro)',
      price: 'A$449',
      cadence: 'per 30 days · Most Popular',
      badge: 'Best ROI for Assessors',
      featured: true,
      features: [
        '400 part lookups/week (rolling 7 days · 2 bound PCs)',
        'UNLIMITED 1-Click Capricorn & Pentana PDF Auditor (List-vs-Net + NO ETA flags)',
        'UNLIMITED 6-Insurer Write-Off, Salvage Break-Even & Austroads WOVR Pre-Audit',
        'UNLIMITED Bulk eBay AU Audit + Xero AU, MYOB AU & Universal DMS CSV',
        'Custom B2B / Dealer / PartsCheck-compatible CSV & REST Connectors',
      ],
    },
    {
      tier: 'TEAM',
      name: 'Workshop & Assessing Team',
      price: 'A$799',
      cadence: 'per 30 days · Multi-Seat',
      badge: 'Multi-Desk & Fleets',
      featured: false,
      features: [
        '1,000 part lookups/week (rolling 7 days · up to 5 bound PCs)',
        'UNLIMITED Capricorn PDF Auditor, 6-Insurer WOVR Pre-Audit & Bulk AU Audit',
        'UNLIMITED White-Label ATO Tax Invoices + Xero AU, MYOB AU & DMS CSV',
        'UNLIMITED Custom B2B / Dealer / PartsCheck-compatible CSV & REST Slots',
        'Priority Melbourne Desk Support & Team Onboarding',
      ],
    },
  ];

  const FAQS = [
    {
      q: 'Does AutoQuote AU replace iBodyshop, IAG ORM, EstImage, AudaNet, or PartsCheck?',
      a: 'No — it fits around how Australian shops actually work. For Private, Cash, Fleet jobs and Independent Motor Assessors, AutoQuote AU runs end-to-end from photo to ATO Tax Invoice and Xero AU CSV. For insurer-portal jobs, it works alongside iBodyshop, IAG ORM, EstImage and AudaNet as an 88-second NTAR/LTAR-aligned first draft, 65% write-off pre-audit, and Capricorn/Pentana PDF auditor with Dealer / PartsCheck-compatible CSV & REST pricebooks.',
    },
    {
      q: 'Can AI really see hidden structural damage behind a bumper from one photo?',
      a: 'No software can X-ray hidden rail damage from an exterior photo — and we never claim otherwise. AutoQuote AU isolates the primary car (0.0% background leakage), strips sky glare and wet clearcoat reflections (0.0% glare false positives), separates visible damage into Green Clean, Yellow Review, and Red Confirmed zones, and flags behind-the-bumper strip-down prompts so your estimator always keeps final sign-off.',
    },
    {
      q: 'How does the free 2-Hour Preview Trial work?',
      a: 'Ask our Melbourne Desk for a signed AQAU-... trial key (or unlock one issued by an Authorised AU Partner). Your 2-hour countdown stays paused in "Waiting 1st Login" state until the exact second you enter your key, so zero preview time is wasted.',
    },
    {
      q: 'Does AutoQuote AU run on Windows workshop PCs as well as in the browser?',
      a: 'Yes. Log in right here at autoquoteservice.com.au or install the standalone Windows Desktop app with local ONNX vision on your workshop PCs.',
    },
    {
      q: 'Is AutoQuote AU compliant with Australian GST, ATO Tax Invoices, and Xero?',
      a: 'Yes. All totals use exact integer-cent AUD arithmetic with automatic 10% GST, A$110/hr default (editable) NTAR/LTAR-aligned labour rates, white-label A4 ATO Tax Invoices stamped with a Tamper-Proof Audit Stamp, and 1-click Xero Australia Sales Invoice CSV export (with custom REST API connectors on PRO & TEAM).',
    },
    {
      q: 'How does the 25% Recurring Australian Reseller / Partner Program work?',
      a: 'Partners working with panel shops, paint/parts reps, or motor assessors in Melbourne, Sydney, Brisbane, Perth, or Adelaide get a tracked referral link (/?ref=YOURCODE), 1-click WhatsApp 2-Hour Trial invites, and 25% recurring AUD commission on every Stripe checkout in the Partner Portal.',
    },
  ];

  const TOTAL_OLD_MINS = MOMENTS.reduce((sum, m) => sum + m.oldMinutes, 0);
  const TOTAL_NEW_SECS = MOMENTS.reduce((sum, m) => sum + m.newSeconds, 0);

  let activeIdx = $state(0);
  let autoPlay = $state(false);

  const activeMoment = $derived(MOMENTS[activeIdx]);
  const cumulativeNewSecs = $derived(
    MOMENTS.slice(0, activeIdx + 1).reduce((sum, m) => sum + m.newSeconds, 0)
  );
  const cumulativeOldMins = $derived(
    MOMENTS.slice(0, activeIdx + 1).reduce((sum, m) => sum + m.oldMinutes, 0)
  );
  const progressPct = $derived(Math.round(((activeIdx + 1) / MOMENTS.length) * 100));

  $effect(() => {
    if (!autoPlay || typeof window === 'undefined') return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setInterval(() => {
      activeIdx = (activeIdx + 1) % MOMENTS.length;
    }, reduced ? 5500 : 3800);
    return () => window.clearInterval(timer);
  });

  function selectStep(idx: number) {
    activeIdx = idx;
    autoPlay = false;
  }

  function formatStopwatch(totalSec: number): string {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function openLegal(section: 'privacy' | 'terms') {
    legalSection = section;
    legalOpen = true;
  }
</script>

<div class="lp-shell">
  <!-- STICKY HEADER -->
  <header class="lp-header">
    <div class="lp-container lp-header__inner">
      <a href="#top" class="lp-brand">
        <span class="lp-brand__mark">AQ</span>
        <span class="lp-brand__meta">
          <strong>AutoQuote AU</strong>
          <span>autoquoteservice.com.au</span>
        </span>
      </a>

      <nav class="lp-nav" aria-label="Homepage sections">
        <a href="#moments">5 Moments</a>
        <a href="#proof">Proof Packs</a>
        <a href="#pricing">Pricing</a>
        <a href="#faq">FAQ</a>
      </nav>

      <div class="lp-header__actions">
        <button type="button" class="lp-btn lp-btn--ghost lp-btn--sm" onclick={() => onOpenAuth('key')}>
          Sign In / License Key
        </button>
        <button type="button" class="lp-btn lp-btn--subtle lp-btn--sm lp-hide-sm" onclick={() => onOpenAuth('login')}>
          Manager / Partner Login
        </button>
        <button type="button" class="lp-btn lp-btn--primary lp-btn--sm" onclick={() => onOpenAuth('trial')}>
          Free 2-Hr Trial →
        </button>
      </div>
    </div>
  </header>

  <main id="top">
    <!-- HERO -->
    <section class="lp-hero" aria-labelledby="lp-hero-title">
      <div class="lp-container">
        {#if resellerCode}
          <div class="lp-ref-banner" role="status">
            <span>Partner Referral Active: <strong>{resellerCode}</strong> — applied automatically to your Free Trial &amp; Checkout</span>
            <button type="button" class="lp-ref-cta" onclick={() => onOpenAuth('trial')}>
              Start Free 2-Hr Trial →
            </button>
          </div>
        {/if}

        <div class="lp-hero__grid">
          <div class="lp-hero__copy">
            <span class="lp-pill">
              <span class="lp-pill__dot" aria-hidden="true"></span>
              Australian Automotive SaaS · Web + Windows Desktop · DigitalWorld AU
            </span>

            <h1 id="lp-hero-title" class="lp-hero__title">
              Stop Quoting at 9 PM. Get an 88-Second First Draft &amp; Pre-Audit — While Your Estimator Stays in Control.
            </h1>

            <p class="lp-hero__lead">
              Built for Australian <strong>independent motor assessors</strong> and <strong>private / fleet smash repairers</strong>. Pull live AU wrecker &amp; eBay AU pricing across <strong>163 makes</strong>, audit Capricorn/Pentana PDFs in one click, and generate NTAR/LTAR-aligned drafts that work seamlessly alongside <strong>iBodyshop, IAG ORM, EstImage &amp; AudaNet</strong>.
            </p>

            <div class="lp-cta-row">
              <button type="button" class="lp-btn lp-btn--primary" onclick={() => onOpenAuth('trial')}>
                Start Free 2-Hour Trial (No Card) →
              </button>
              <button type="button" class="lp-btn lp-btn--teal" onclick={() => onOpenAuth('buy')}>
                Activate Plan (Stripe AUD)
              </button>
              <a
                href="/downloads/AutoQuote_AU_Client_Sample_Pack.pdf"
                target="_blank"
                rel="noopener"
                class="lp-btn lp-btn--ghost"
              >
                Download A4 Sample PDF
              </a>
            </div>

            <div class="lp-hero__meta">
              <span>Already have a key or login?</span>
              <button type="button" class="lp-text-link" onclick={() => onOpenAuth('key')}>
                Enter License Key →
              </button>
              <span class="lp-meta-sep" aria-hidden="true">·</span>
              <button type="button" class="lp-text-link" onclick={() => onOpenAuth('login')}>
                Sign In →
              </button>
              <span class="lp-meta-sep" aria-hidden="true">·</span>
              <a href="tel:+61423269586" class="lp-text-link">Melbourne Desk: +61 423 269 586</a>
            </div>
          </div>

          <figure class="lp-hero__stage">
            <div class="lp-stage-bar" aria-hidden="true">
              <span class="dot dot--red"></span>
              <span class="dot dot--amber"></span>
              <span class="dot dot--green"></span>
              <span class="lp-stage-url">autoquoteservice.com.au — 3-Zone AI Vision Cockpit</span>
            </div>
            <img
              src="/media/autoquote-cockpit-hero.webp"
              alt="AutoQuote AU 3-Zone AI Vision Cockpit isolating front-guard collision damage on a 2020 Ford Ranger"
              width="1440"
              height="900"
              fetchpriority="high"
            />
            <figcaption class="lp-stage-cap">
              Real production output: 3-Zone confidence triage (Green Clean / Yellow Review / Red Confirmed) with strip-down prompts.
            </figcaption>
          </figure>
        </div>

        <!-- BENCHMARK STRIP -->
        <div class="lp-bench-grid" aria-label="Verified Australian benchmark highlights">
          {#each BENCHMARKS as item}
            <article class="lp-bench-card">
              <strong>{item.value}</strong>
              <h2>{item.label}</h2>
              <p>{item.sub}</p>
            </article>
          {/each}
        </div>
      </div>
    </section>

    <!-- 5 TIME-SAVING MOMENTS -->
    <section class="lp-section" id="moments" aria-labelledby="lp-moments-title">
      <div class="lp-container">
        <div class="lp-moments-head">
          <div>
            <span class="lp-eyebrow">88-Second First Draft &amp; Pre-Audit · Estimator Stays in Control</span>
            <h2 id="lp-moments-title" class="lp-section-title">
              90 Minutes of Quoting Grunt Work → 88-Second First Draft &amp; Pre-Audit.
            </h2>
            <p class="lp-section-lead">
              Click any step below to see where AutoQuote AU clears repetitive wrecker calls, manual PDF auditing, and late-night Xero re-typing.
            </p>
          </div>

          <div class="lp-sw-box">
            <div class="lp-sw-item lp-sw-item--old">
              <span>Manual Way</span>
              <strong>{TOTAL_OLD_MINS} min</strong>
            </div>
            <span class="lp-sw-arrow" aria-hidden="true">→</span>
            <div class="lp-sw-item lp-sw-item--new">
              <span>AutoQuote AU</span>
              <strong>{TOTAL_NEW_SECS} sec</strong>
            </div>
            <button
              type="button"
              class="lp-play-btn"
              class:is-playing={autoPlay}
              aria-pressed={autoPlay}
              onclick={() => (autoPlay = !autoPlay)}
            >
              {autoPlay ? '❚❚ Pause' : '▶ Auto-Play 5 Moments'}
            </button>
          </div>
        </div>

        <div class="lp-tabs" role="tablist" aria-label="5 time-saving workflow moments">
          {#each MOMENTS as m, idx (m.id)}
            <button
              type="button"
              role="tab"
              id={`tab-${m.id}`}
              aria-selected={activeIdx === idx}
              aria-controls={`panel-${m.id}`}
              class="lp-tab"
              class:is-active={activeIdx === idx}
              class:is-done={idx < activeIdx}
              onclick={() => selectStep(idx)}
            >
              <span class="lp-tab__top">
                <span class="lp-tab__num">{m.stepNum}</span>
                <span class="lp-tab__time">{m.oldMinutes}m → {m.newSeconds}s</span>
              </span>
              <strong>{m.shortTab}</strong>
            </button>
          {/each}
        </div>

        <div
          id={`panel-${activeMoment.id}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeMoment.id}`}
          class="lp-moment-stage"
        >
          <div class="lp-progress-track" aria-hidden="true">
            <div class="lp-progress-fill" style={`--pct: ${progressPct}%;`}></div>
          </div>

          <div class="lp-moment-grid">
            <div class="lp-moment-copy">
              <div class="lp-moment-meta">
                <span class="lp-moment-step">Moment {activeMoment.stepNum} of 05</span>
                <span class="lp-moment-clock">
                  Stopwatch: <strong>{formatStopwatch(cumulativeNewSecs)}</strong> vs {cumulativeOldMins} min manual
                </span>
              </div>

              <h3>{activeMoment.title}</h3>
              <p class="lp-moment-dream">{activeMoment.dreamLine}</p>

              <div class="lp-vs-grid">
                <div class="lp-vs-card lp-vs-card--old">
                  <span class="lp-vs-tag">Before · Manual Way</span>
                  <strong>{activeMoment.oldMinutes} min wasted</strong>
                  <p>{activeMoment.oldPain}</p>
                </div>
                <div class="lp-vs-card lp-vs-card--new">
                  <span class="lp-vs-tag">Now · AutoQuote AU Draft</span>
                  <strong>{activeMoment.newSeconds} sec draft</strong>
                  <p>{activeMoment.newMagic}</p>
                </div>
              </div>

              <p class="lp-impact">
                <strong>Workshop Impact:</strong> {activeMoment.impactQuote}
              </p>

              <div class="lp-cta-row">
                <button
                  type="button"
                  class="lp-btn lp-btn--ghost lp-btn--sm"
                  onclick={() => selectStep((activeIdx - 1 + MOMENTS.length) % MOMENTS.length)}
                >
                  ← Previous
                </button>
                <button
                  type="button"
                  class="lp-btn lp-btn--primary lp-btn--sm"
                  onclick={() => selectStep((activeIdx + 1) % MOMENTS.length)}
                >
                  {activeIdx === MOMENTS.length - 1 ? 'Replay 01 ↻' : `Next: ${MOMENTS[activeIdx + 1].shortTab} →`}
                </button>
              </div>
            </div>

            <div class="lp-preview">
              <div class="lp-preview__head">
                <span class="lp-pill__dot" aria-hidden="true"></span>
                <strong>{activeMoment.previewTitle}</strong>
              </div>

              {#if activeMoment.screenshot}
                <div class="lp-preview__shot">
                  <img
                    src={activeMoment.screenshot}
                    alt={activeMoment.screenshotAlt ?? activeMoment.title}
                    width="1100"
                    height="688"
                    loading="lazy"
                    decoding="async"
                  />
                </div>
              {/if}

              <ul class="lp-preview__rows">
                {#each activeMoment.rows as row}
                  <li>
                    <span>{row.label}</span>
                    <strong class={`tone-${row.tone}`}>{row.value}</strong>
                  </li>
                {/each}
              </ul>

              <div class="lp-preview__foot">
                <span>Web + Windows Desktop</span>
                <button type="button" class="lp-text-link" onclick={() => onOpenAuth('key')}>
                  Unlock Portal to Test →
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- PROOF PACKS -->
    <section class="lp-section lp-section--alt" id="proof" aria-labelledby="lp-proof-title">
      <div class="lp-container">
        <div class="lp-section-head">
          <span class="lp-eyebrow">Verified Live Output · Zero Mockups</span>
          <h2 id="lp-proof-title" class="lp-section-title">
            Inspect Real Output &amp; Download Unedited Australian A4 Proof Packs.
          </h2>
          <p class="lp-section-lead">
            Generated directly by AutoQuote AU v5.0 on unseen crash photos — showing isolated foreground matching, 10% GST totals, and a Tamper-Proof Audit Stamp.
          </p>
        </div>

        <div class="lp-proof-grid">
          <figure class="lp-proof-card">
            <img
              src="/media/autoquote-cockpit-hero.webp"
              alt="AutoQuote AU 3-Zone AI Vision Cockpit showing Green Clean, Yellow Review, and Red Confirmed triage"
              width="1440"
              height="900"
              loading="lazy"
              decoding="async"
            />
            <figcaption>
              <span class="lp-proof-tag">3-Zone AI Vision Triage</span>
              <h3>Green Clean · Yellow Review · Red Confirmed</h3>
              <p>
                Separates optical certainty into three transparent zones while erasing background yard cars and paint glare before panel matching.
              </p>
            </figcaption>
          </figure>

          <figure class="lp-proof-card">
            <img
              src="/media/autoquote-a4-proof.webp"
              alt="2020 Ford Ranger A4 Australian collision estimate totalling A$8,789.68 Inc-GST with Tamper-Proof Audit Stamp"
              width="1100"
              height="688"
              loading="lazy"
              decoding="async"
            />
            <figcaption>
              <span class="lp-proof-tag">Court &amp; Insurer-Ready A4 PDF</span>
              <h3>2020 Ford Ranger — A$8,789.68 Inc-GST</h3>
              <p>
                Blindly isolated the damaged Ford Ranger from a parked background Mini Cooper, matched 5 front OEM panels, calculated 10% GST, and applied a Tamper-Proof Audit Stamp.
              </p>
            </figcaption>
          </figure>
        </div>

        <div class="lp-dl-grid">
          <a href="/downloads/AutoQuote_AU_Client_Sample_Pack.pdf" target="_blank" rel="noopener" class="lp-dl-card">
            <div>
              <span>PDF Proof #01 · 436 KB</span>
              <strong>2020 Ford Ranger Sample Pack (A$8,789.68)</strong>
              <p>Full blind vision breakdown + printable A4 estimate &amp; Audit Stamp</p>
            </div>
            <span class="lp-dl-badge">↓ PDF</span>
          </a>
          <a href="/downloads/AutoQuote_AU_BMW_3Series_Proof.pdf" target="_blank" rel="noopener" class="lp-dl-card">
            <div>
              <span>PDF Proof #02 · 413 KB</span>
              <strong>BMW 3 Series Prestige Assessment Pack</strong>
              <p>Prestige European panel mapping, OEM MPN lookup &amp; GST breakdown</p>
            </div>
            <span class="lp-dl-badge">↓ PDF</span>
          </a>
          <a href="/downloads/AutoQuote_AU_Platform_Specifications.pdf" target="_blank" rel="noopener" class="lp-dl-card">
            <div>
              <span>Technical Spec · 78 KB</span>
              <strong>Platform &amp; Australian Fleet Coverage</strong>
              <p>163 AU makes, 2,047 models, insurer pre-audit rules &amp; Windows app</p>
            </div>
            <span class="lp-dl-badge">↓ PDF</span>
          </a>
        </div>
      </div>
    </section>

    <!-- PRICING -->
    <section class="lp-section" id="pricing" aria-labelledby="lp-pricing-title">
      <div class="lp-container">
        <div class="lp-section-head">
          <span class="lp-eyebrow">Transparent 30-Day AUD Plans · Zero Lock-In</span>
          <h2 id="lp-pricing-title" class="lp-section-title">
            Start Free for 2 Hours or Activate Instant Stripe AUD Access.
          </h2>
          <p class="lp-section-lead">
            Every paid licence unlocks both the web portal here on autoquoteservice.com.au and the standalone Windows Desktop app.
          </p>
        </div>

        <div class="lp-plans-grid">
          {#each PLANS as plan (plan.tier)}
            <article class="lp-plan-card" class:is-featured={plan.featured}>
              <div class="lp-plan-top">
                <span class="lp-plan-tier">{plan.tier}</span>
                <span class="lp-plan-badge">{plan.badge}</span>
              </div>
              <h3>{plan.name}</h3>
              <div class="lp-plan-price">
                <strong>{plan.price}</strong>
                <span>{plan.cadence}</span>
              </div>
              <ul>
                {#each plan.features as feat}
                  <li>{feat}</li>
                {/each}
              </ul>
              {#if plan.tier === 'TRIAL'}
                <div class="lp-plan-actions">
                  <button type="button" class="lp-btn lp-btn--primary lp-btn--full" onclick={() => onOpenAuth('trial')}>
                    Start Instant 2-Hour Trial (No Card) →
                  </button>
                  <button type="button" class="lp-trial-req lp-trial-req--btn" onclick={() => onOpenAuth('key')}>
                    Already issued an AQAU-... key? Unlock here
                  </button>
                </div>
              {:else}
                <button
                  type="button"
                  class={`lp-btn lp-btn--full ${plan.featured ? 'lp-btn--primary' : 'lp-btn--teal'}`}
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

    <!-- FAQ -->
    <section class="lp-section lp-section--alt" id="faq" aria-labelledby="lp-faq-title">
      <div class="lp-container lp-faq-narrow">
        <span class="lp-eyebrow">Straight Answers for Australian Workshops &amp; Assessors</span>
        <h2 id="lp-faq-title" class="lp-section-title">Frequently Asked Questions</h2>
        <div class="lp-accordion">
          {#each FAQS as item}
            <details class="lp-faq-item">
              <summary>{item.q}</summary>
              <div class="lp-faq-body">
                <p>{item.a}</p>
              </div>
            </details>
          {/each}
        </div>
      </div>
    </section>

    <!-- FINAL LOGIN / ACCESS CTA BAND -->
    <section class="lp-final-cta" aria-label="Ready to enter AutoQuote AU">
      <div class="lp-container lp-final-cta__inner">
        <div>
          <h2>Ready to Unlock Your AutoQuote AU Workbench?</h2>
          <p>
            Enter your issued <strong>AQAU-...</strong> license key, buy an instant 30-day Stripe AUD licence, or sign in to the Manager / 25% Partner Console.
          </p>
        </div>
        <div class="lp-cta-row">
          <button type="button" class="lp-btn lp-btn--primary" onclick={() => onOpenAuth('trial')}>
            Start Free 2-Hour Trial (No Card) →
          </button>
          <button type="button" class="lp-btn lp-btn--ghost" onclick={() => onOpenAuth('key')}>
            Enter License Key
          </button>
          <button type="button" class="lp-btn lp-btn--ghost" onclick={() => onOpenAuth('login')}>
            Sign In
          </button>
        </div>
      </div>
    </section>
  </main>

  <footer class="lp-footer">
    <div class="lp-container lp-footer__seo-cluster" aria-label="Australian SEO Solutions">
      <a href="/smash-repair-quoting-software-australia/">Smash Repair Quoting Software AU</a>
      <a href="/capricorn-pdf-quote-auditor/">Capricorn &amp; Pentana PDF Auditor</a>
      <a href="/motor-assessor-software-australia/">Motor Assessor Software Australia</a>
      <a href="/ibodyshop-estimage-companion/">iBodyshop &amp; EstImage Companion</a>
      <a href="/smash-repair-software-melbourne/">Melbourne VIC Panel Shops</a>
    </div>
    <div class="lp-container lp-footer__inner">
      <div class="lp-footer__brand">
        <strong>DigitalWorld AU · Melbourne VIC</strong>
        <span>AutoQuote AU — Web &amp; Windows Desktop · <a href="tel:+61423269586">+61 423 269 586</a></span>
      </div>
      <div class="lp-footer__links">
        <a href="https://digitalworldau.com/autoquote-au/" target="_blank" rel="noopener">
          Full ROI Calculator &amp; Partner Guide ↗
        </a>
        <button type="button" class="lp-footer-link" onclick={() => onOpenAuth('login')}>
          Manager / Partner Sign In
        </button>
        <button type="button" class="lp-footer-link" onclick={() => openLegal('privacy')}>
          Privacy (APPs)
        </button>
        <button type="button" class="lp-footer-link" onclick={() => openLegal('terms')}>
          Terms &amp; ACL
        </button>
      </div>
    </div>
  </footer>

  <!-- Floating Melbourne WhatsApp Desk Pill (Desktop) & Mobile Sticky Conversion Bar -->
  <a
    href="https://wa.me/61423269586?text=G%27day%20Melbourne%20Desk%2C%20I%27m%20checking%20out%20AutoQuote%20AU%20and%20have%20a%20quick%20question."
    target="_blank"
    rel="noopener"
    class="lp-wa-float"
    onclick={() => trackAutoQuoteEvent('autoquote_whatsapp_click')}
  >
    <span class="lp-wa-dot" aria-hidden="true"></span>
    <span>WhatsApp Melbourne Desk ↗</span>
  </a>

  <nav class="lp-mobile-bar" aria-label="Quick mobile actions">
    <a href="tel:+61423269586" class="lp-mbar-btn lp-mbar-btn--call">Call AU</a>
    <a
      href="https://wa.me/61423269586?text=G%27day%20Melbourne%20Desk%2C%20I%27d%20like%20to%20test%20AutoQuote%20AU%20(Free%202-Hour%20Trial)."
      target="_blank"
      rel="noopener"
      class="lp-mbar-btn lp-mbar-btn--wa"
      onclick={() => trackAutoQuoteEvent('autoquote_whatsapp_click')}
    >
      WhatsApp
    </a>
    <button type="button" class="lp-mbar-btn lp-mbar-btn--trial" onclick={() => onOpenAuth('trial')}>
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
  @use '../styles/tokens' as *;

  .lp-shell {
    min-height: 100vh;
    background:
      radial-gradient(circle at 14% 8%, rgba(185, 28, 28, 0.2), transparent 36%),
      radial-gradient(circle at 86% 18%, rgba(15, 118, 110, 0.22), transparent 40%),
      #0b111c;
    color: #e2e8f0;
    font-family: $font-sans;
  }

  .lp-container {
    width: min(1240px, 100% - 2rem);
    margin-inline: auto;
  }

  /* HEADER */
  .lp-header {
    position: sticky;
    top: 0;
    z-index: 40;
    background: rgba(11, 17, 28, 0.9);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);

    &__inner {
      min-height: 66px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.9rem;
      padding-block: 0.55rem;
      flex-wrap: wrap;
    }

    &__actions {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
  }

  .lp-brand {
    display: inline-flex;
    align-items: center;
    gap: 0.65rem;
    text-decoration: none;
    color: #fff;

    &__mark {
      width: 36px;
      height: 36px;
      border-radius: 8px;
      background: linear-gradient(135deg, $accent-crimson, #ef4444);
      display: grid;
      place-items: center;
      font-family: $font-display;
      font-weight: 700;
      font-size: 0.92rem;
      color: #fff;
      flex-shrink: 0;
    }

    &__meta {
      display: flex;
      flex-direction: column;
      line-height: 1.15;

      strong {
        font-family: $font-display;
        font-size: 0.98rem;
      }

      span {
        font-family: $font-mono;
        font-size: 0.66rem;
        color: $rail-muted;
      }
    }
  }

  .lp-nav {
    display: none;
    align-items: center;
    gap: 1.25rem;

    @media (min-width: 980px) {
      display: flex;
    }

    a {
      color: #cbd5e1;
      text-decoration: none;
      font-size: 0.85rem;
      font-weight: 600;
      transition: color 140ms ease;

      &:hover {
        color: #fff;
      }
    }
  }

  .lp-hide-sm {
    @media (max-width: 680px) {
      display: none;
    }
  }

  /* BUTTONS */
  .lp-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    padding: 0.72rem 1.2rem;
    border-radius: 8px;
    border: 1px solid transparent;
    font-family: $font-sans;
    font-size: 0.88rem;
    font-weight: 700;
    text-decoration: none;
    cursor: pointer;
    transition: transform 140ms ease, background 140ms ease, border-color 140ms ease;

    &:hover {
      transform: translateY(-1px);
    }

    &--sm {
      padding: 0.48rem 0.82rem;
      font-size: 0.78rem;
    }

    &--full {
      width: 100%;
    }

    &--primary {
      background: linear-gradient(135deg, $accent-crimson, #dc2626);
      color: #fff;
      box-shadow: 0 8px 22px rgba(185, 28, 28, 0.34);

      &:hover {
        background: linear-gradient(135deg, $accent-crimson-hover, #b91c1c);
      }
    }

    &--teal {
      background: linear-gradient(135deg, $accent-teal, #0d9488);
      color: #fff;
      box-shadow: 0 8px 22px rgba(15, 118, 110, 0.3);

      &:hover {
        background: linear-gradient(135deg, #115e59, #0f766e);
      }
    }

    &--ghost {
      background: rgba(255, 255, 255, 0.05);
      border-color: rgba(255, 255, 255, 0.16);
      color: #f8fafc;

      &:hover {
        background: rgba(255, 255, 255, 0.11);
        border-color: rgba(255, 255, 255, 0.32);
      }
    }

    &--subtle {
      background: transparent;
      border-color: rgba(148, 163, 184, 0.25);
      color: #cbd5e1;

      &:hover {
        color: #fff;
        border-color: rgba(255, 255, 255, 0.4);
      }
    }
  }

  .lp-text-link {
    background: none;
    border: none;
    padding: 0;
    color: #5eead4;
    font-weight: 600;
    font-size: 0.82rem;
    text-decoration: none;
    cursor: pointer;

    &:hover {
      text-decoration: underline;
    }
  }

  /* HERO */
  .lp-hero {
    padding-block: clamp(2.2rem, 5vw, 4rem) clamp(2rem, 4vw, 3.25rem);

    &__grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 2rem;
      align-items: center;

      @media (min-width: 980px) {
        grid-template-columns: 1.06fr 1fr;
        gap: 2.75rem;
      }
    }

    &__title {
      font-family: $font-display;
      font-size: clamp(1.85rem, 3.7vw, 2.9rem);
      line-height: 1.1;
      letter-spacing: -0.025em;
      color: #fff;
      margin: 0 0 1rem;
    }

    &__lead {
      font-size: clamp(0.95rem, 1.25vw, 1.06rem);
      line-height: 1.62;
      color: #cbd5e1;
      margin: 0 0 1.4rem;

      strong {
        color: #fff;
      }
    }

    &__meta {
      margin-top: 1.05rem;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.45rem 0.65rem;
      font-size: 0.8rem;
      color: $rail-muted;
    }

    &__stage {
      margin: 0;
      background: #111a29;
      border: 1px solid rgba(255, 255, 255, 0.13);
      border-radius: 14px;
      overflow: hidden;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);

      img {
        display: block;
        width: 100%;
        height: auto;
        aspect-ratio: 16 / 10;
        object-fit: cover;
        object-position: top center;
      }
    }
  }

  .lp-ref-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    margin-bottom: 1.4rem;
    padding: 0.7rem 1rem;
    border-radius: 10px;
    background: rgba(16, 185, 129, 0.12);
    border: 1px solid rgba(16, 185, 129, 0.4);
    font-size: 0.84rem;
    color: #d1fae5;

    strong {
      font-family: $font-mono;
      color: #6ee7b7;
    }
  }

  .lp-ref-cta {
    background: none;
    border: none;
    color: #6ee7b7;
    font-weight: 700;
    cursor: pointer;
    font-size: 0.82rem;
    text-decoration: underline;
  }

  .lp-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.36rem 0.78rem;
    border-radius: 999px;
    background: rgba(16, 185, 129, 0.11);
    border: 1px solid rgba(16, 185, 129, 0.35);
    font-family: $font-mono;
    font-size: 0.7rem;
    color: #a7f3d0;
    margin-bottom: 1.05rem;

    &__dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #10b981;
      box-shadow: 0 0 10px rgba(16, 185, 129, 0.9);
      flex-shrink: 0;
    }
  }

  .lp-cta-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.65rem;
    align-items: center;
  }

  .lp-meta-sep {
    color: rgba(148, 163, 184, 0.45);
  }

  .lp-stage-bar {
    display: flex;
    align-items: center;
    gap: 0.38rem;
    padding: 0.58rem 0.85rem;
    background: #0d1420;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);

    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;

      &--red { background: #ef4444; }
      &--amber { background: #f59e0b; }
      &--green { background: #10b981; }
    }
  }

  .lp-stage-url {
    margin-left: 0.38rem;
    font-family: $font-mono;
    font-size: 0.68rem;
    color: $rail-muted;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .lp-stage-cap {
    padding: 0.68rem 0.9rem;
    font-size: 0.76rem;
    color: $rail-muted;
    background: #0d1420;
    border-top: 1px solid rgba(255, 255, 255, 0.07);
  }

  /* BENCHMARKS */
  .lp-bench-grid {
    margin-top: 2rem;
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.85rem;

    @media (min-width: 640px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    @media (min-width: 1024px) {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }

  .lp-bench-card {
    padding: 1.15rem 1.2rem;
    border-radius: 12px;
    background: #111a29;
    border: 1px solid rgba(255, 255, 255, 0.1);

    strong {
      display: block;
      font-family: $font-display;
      font-size: 1.55rem;
      color: #34d399;
      margin-bottom: 0.25rem;
    }

    h2 {
      font-size: 0.88rem;
      font-weight: 700;
      color: #fff;
      margin: 0 0 0.28rem;
    }

    p {
      margin: 0;
      font-size: 0.78rem;
      line-height: 1.45;
      color: $rail-muted;
    }
  }

  /* SECTIONS */
  .lp-section {
    padding-block: clamp(2.6rem, 5vw, 4rem);
    border-top: 1px solid rgba(255, 255, 255, 0.06);

    &--alt {
      background: rgba(13, 20, 32, 0.72);
    }
  }

  .lp-section-head {
    max-width: 740px;
    margin-bottom: 1.85rem;
  }

  .lp-eyebrow {
    display: inline-block;
    font-family: $font-mono;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #5eead4;
    margin-bottom: 0.48rem;
  }

  .lp-section-title {
    font-family: $font-display;
    font-size: clamp(1.5rem, 2.8vw, 2.2rem);
    line-height: 1.15;
    color: #fff;
    margin: 0 0 0.65rem;
  }

  .lp-section-lead {
    margin: 0;
    font-size: 0.94rem;
    line-height: 1.6;
    color: #cbd5e1;
  }

  /* 5 MOMENTS */
  .lp-moments-head {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    margin-bottom: 1.4rem;

    @media (min-width: 980px) {
      flex-direction: row;
      align-items: flex-end;
      justify-content: space-between;
    }
  }

  .lp-sw-box {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem 1rem;
    padding: 0.85rem 1.05rem;
    border-radius: 12px;
    background: #111a29;
    border: 1px solid rgba(16, 185, 129, 0.35);
    flex-shrink: 0;
  }

  .lp-sw-item {
    display: flex;
    flex-direction: column;

    span {
      font-family: $font-mono;
      font-size: 0.64rem;
      text-transform: uppercase;
      color: $rail-muted;
    }

    strong {
      font-family: $font-display;
      font-size: 1.15rem;
    }

    &--old strong {
      color: #fda4af;
      text-decoration: line-through;
    }

    &--new strong {
      color: #34d399;
    }
  }

  .lp-sw-arrow {
    color: $rail-muted;
    font-family: $font-mono;
  }

  .lp-play-btn {
    padding: 0.45rem 0.82rem;
    border-radius: 999px;
    border: 1px solid rgba(94, 234, 212, 0.45);
    background: rgba(15, 118, 110, 0.25);
    color: #fff;
    font-family: $font-mono;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;

    &.is-playing {
      background: rgba(16, 185, 129, 0.22);
      border-color: #34d399;
      color: #6ee7b7;
    }
  }

  .lp-tabs {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.55rem;
    margin-bottom: 1rem;

    @media (min-width: 820px) {
      grid-template-columns: repeat(5, minmax(0, 1fr));
    }
  }

  .lp-tab {
    text-align: left;
    padding: 0.75rem 0.85rem;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.035);
    border: 1px solid rgba(255, 255, 255, 0.09);
    color: #cbd5e1;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
    transition: border-color 140ms ease, background 140ms ease;

    &__top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.35rem;
    }

    &__num {
      font-family: $font-mono;
      font-size: 0.66rem;
      font-weight: 700;
      padding: 0.1rem 0.38rem;
      border-radius: 5px;
      background: rgba(255, 255, 255, 0.09);
      color: #e2e8f0;
    }

    &__time {
      font-family: $font-mono;
      font-size: 0.65rem;
      color: #34d399;
      white-space: nowrap;
    }

    strong {
      font-family: $font-display;
      font-size: 0.78rem;
      color: #e2e8f0;
    }

    &.is-done {
      border-color: rgba(16, 185, 129, 0.28);
    }

    &.is-active {
      background: linear-gradient(145deg, rgba(185, 28, 28, 0.2), rgba(15, 118, 110, 0.25));
      border-color: #34d399;

      .lp-tab__num {
        background: #34d399;
        color: #0b111c;
      }

      strong {
        color: #fff;
      }
    }
  }

  .lp-moment-stage {
    border-radius: 14px;
    background: #111a29;
    border: 1px solid rgba(255, 255, 255, 0.12);
    overflow: hidden;
  }

  .lp-progress-track {
    height: 4px;
    background: rgba(255, 255, 255, 0.07);
  }

  .lp-progress-fill {
    height: 100%;
    width: var(--pct, 20%);
    background: linear-gradient(90deg, $accent-crimson, $accent-teal, #34d399);
    transition: width 280ms ease;
  }

  .lp-moment-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.5rem;
    padding: clamp(1.2rem, 2.8vw, 2rem);

    @media (min-width: 980px) {
      grid-template-columns: 1.08fr 1fr;
      align-items: center;
    }
  }

  .lp-moment-meta {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.45rem;
    margin-bottom: 0.7rem;
    font-family: $font-mono;
    font-size: 0.72rem;
  }

  .lp-moment-step {
    color: #5eead4;
    text-transform: uppercase;
    font-weight: 700;
  }

  .lp-moment-clock {
    color: $rail-muted;

    strong {
      color: #34d399;
    }
  }

  .lp-moment-copy {
    h3 {
      font-family: $font-display;
      font-size: clamp(1.2rem, 2.1vw, 1.55rem);
      color: #fff;
      margin: 0 0 0.55rem;
      line-height: 1.22;
    }
  }

  .lp-moment-dream {
    margin: 0 0 1rem;
    font-size: 0.9rem;
    line-height: 1.55;
    color: #cbd5e1;
  }

  .lp-vs-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.75rem;
    margin-bottom: 1rem;

    @media (min-width: 600px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .lp-vs-card {
    padding: 0.85rem 0.95rem;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.08);

    .lp-vs-tag {
      display: block;
      font-family: $font-mono;
      font-size: 0.64rem;
      text-transform: uppercase;
      margin-bottom: 0.2rem;
    }

    strong {
      display: block;
      font-family: $font-display;
      font-size: 0.92rem;
      margin-bottom: 0.35rem;
    }

    p {
      margin: 0;
      font-size: 0.8rem;
      line-height: 1.45;
      color: #cbd5e1;
    }

    &--old {
      background: rgba(185, 28, 28, 0.12);
      border-color: rgba(239, 68, 68, 0.3);

      .lp-vs-tag { color: #fca5a5; }
      strong { color: #fda4af; }
    }

    &--new {
      background: rgba(16, 185, 129, 0.1);
      border-color: rgba(52, 211, 153, 0.35);

      .lp-vs-tag { color: #a7f3d0; }
      strong { color: #34d399; }
    }
  }

  .lp-impact {
    margin: 0 0 1.15rem;
    padding: 0.68rem 0.9rem;
    border-left: 3px solid #34d399;
    background: rgba(255, 255, 255, 0.035);
    border-radius: 0 8px 8px 0;
    font-size: 0.82rem;
    line-height: 1.48;
    color: #e2e8f0;

    strong {
      color: #34d399;
    }
  }

  .lp-preview {
    background: #0d1420;
    border: 1px solid rgba(255, 255, 255, 0.11);
    border-radius: 12px;
    overflow: hidden;

    &__head {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.72rem 0.9rem;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      font-family: $font-mono;
      font-size: 0.72rem;
      color: #f8fafc;
    }

    &__shot {
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);

      img {
        display: block;
        width: 100%;
        height: auto;
        aspect-ratio: 16 / 9;
        object-fit: cover;
        object-position: top center;
      }
    }

    &__rows {
      list-style: none;
      margin: 0;
      padding: 0.8rem 0.9rem;
      display: flex;
      flex-direction: column;
      gap: 0.52rem;

      li {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 0.3rem 0.6rem;
        padding: 0.58rem 0.72rem;
        border-radius: 8px;
        background: rgba(255, 255, 255, 0.035);
        font-size: 0.78rem;

        span {
          color: #cbd5e1;
        }

        strong {
          font-family: $font-mono;
          font-size: 0.74rem;
        }
      }
    }

    &__foot {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 0.5rem;
      padding: 0.68rem 0.9rem;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      background: rgba(15, 118, 110, 0.12);
      font-size: 0.75rem;
      color: $rail-muted;
    }
  }

  .tone-emerald { color: #34d399; }
  .tone-cyan { color: #38bdf8; }
  .tone-amber { color: #fbbf24; }
  .tone-rose { color: #fda4af; }

  /* PROOF PACKS */
  .lp-proof-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.25rem;
    margin-bottom: 1.25rem;

    @media (min-width: 900px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .lp-proof-card {
    margin: 0;
    background: #111a29;
    border: 1px solid rgba(255, 255, 255, 0.11);
    border-radius: 12px;
    overflow: hidden;

    img {
      display: block;
      width: 100%;
      height: auto;
      aspect-ratio: 16 / 10;
      object-fit: cover;
      object-position: top center;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    }

    figcaption {
      padding: 1.15rem 1.25rem;
    }

    h3 {
      font-family: $font-display;
      font-size: 1rem;
      color: #fff;
      margin: 0.32rem 0 0.45rem;
    }

    p {
      margin: 0;
      font-size: 0.84rem;
      line-height: 1.52;
      color: #cbd5e1;
    }
  }

  .lp-proof-tag {
    font-family: $font-mono;
    font-size: 0.68rem;
    text-transform: uppercase;
    color: #5eead4;
  }

  .lp-dl-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.85rem;

    @media (min-width: 920px) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  .lp-dl-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.85rem;
    padding: 1rem 1.1rem;
    border-radius: 10px;
    background: rgba(15, 118, 110, 0.14);
    border: 1px solid rgba(94, 234, 212, 0.3);
    text-decoration: none;
    color: #e2e8f0;
    transition: transform 140ms ease, border-color 140ms ease;

    &:hover {
      transform: translateY(-2px);
      border-color: #34d399;
    }

    span {
      font-family: $font-mono;
      font-size: 0.66rem;
      color: #5eead4;
      text-transform: uppercase;
    }

    strong {
      display: block;
      font-size: 0.88rem;
      color: #fff;
      margin: 0.2rem 0;
    }

    p {
      margin: 0;
      font-size: 0.76rem;
      color: #cbd5e1;
      line-height: 1.38;
    }
  }

  .lp-dl-badge {
    flex-shrink: 0;
    padding: 0.36rem 0.62rem;
    border-radius: 999px;
    background: rgba(16, 185, 129, 0.18);
    border: 1px solid rgba(52, 211, 153, 0.45);
    font-family: $font-mono;
    font-size: 0.7rem;
    font-weight: 700;
    color: #6ee7b7;
  }

  /* PLANS */
  .lp-plans-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1rem;

    @media (min-width: 640px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    @media (min-width: 1120px) {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }

  .lp-plan-card {
    display: flex;
    flex-direction: column;
    padding: 1.35rem;
    border-radius: 14px;
    background: #111a29;
    border: 1px solid rgba(255, 255, 255, 0.11);

    &.is-featured {
      background: linear-gradient(165deg, rgba(185, 28, 28, 0.2), #111a29 48%);
      border-color: rgba(239, 68, 68, 0.55);
      box-shadow: 0 18px 44px rgba(0, 0, 0, 0.45);
    }

    h3 {
      font-family: $font-display;
      font-size: 0.98rem;
      color: #fff;
      margin: 0.55rem 0 0.7rem;
    }

    ul {
      list-style: none;
      padding: 0;
      margin: 0 0 1.25rem;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      flex: 1;

      li {
        position: relative;
        padding-left: 1.1rem;
        font-size: 0.8rem;
        line-height: 1.42;
        color: #cbd5e1;

        &::before {
          content: '✓';
          position: absolute;
          left: 0;
          color: #34d399;
          font-weight: 700;
        }
      }
    }
  }

  .lp-plan-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
  }

  .lp-plan-tier {
    font-family: $font-mono;
    font-size: 0.7rem;
    font-weight: 700;
    color: #5eead4;
    letter-spacing: 0.06em;
  }

  .lp-plan-badge {
    font-size: 0.66rem;
    padding: 0.2rem 0.52rem;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.08);
    color: #e2e8f0;
  }

  .lp-plan-price {
    padding-bottom: 0.9rem;
    margin-bottom: 0.9rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);

    strong {
      display: block;
      font-family: $font-display;
      font-size: 1.85rem;
      color: #fff;
    }

    span {
      font-size: 0.76rem;
      color: $rail-muted;
    }
  }

  .lp-plan-actions {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    text-align: center;
  }

  .lp-trial-req {
    font-size: 0.75rem;
    color: #5eead4;
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }
  }

  /* FAQ (Native <details> + ::details-content) */
  .lp-faq-narrow {
    max-width: 840px;
  }

  .lp-accordion {
    display: flex;
    flex-direction: column;
    gap: 0.68rem;
    margin-top: 1.35rem;
  }

  .lp-faq-item {
    border-radius: 12px;
    background: #111a29;
    border: 1px solid rgba(255, 255, 255, 0.1);
    overflow: hidden;

    summary {
      list-style: none;
      display: flex;
      align-items: center;
      gap: 0.68rem;
      padding: 1rem 1.15rem;
      cursor: pointer;
      font-weight: 600;
      font-size: 0.92rem;
      color: #fff;

      &::-webkit-details-marker {
        display: none;
      }

      &::before {
        content: '▸';
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 1.15em;
        height: 1.15em;
        flex-shrink: 0;
        color: #5eead4;
        rotate: 0deg;
      }

      &:hover {
        background: rgba(255, 255, 255, 0.035);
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
      summary::before {
        transition: rotate 0.2s ease;
      }

      &::details-content {
        transition: block-size 0.26s ease, content-visibility 0.26s ease;
        transition-behavior: allow-discrete;
      }
    }
  }

  .lp-faq-body {
    padding: 0 1.15rem 1.05rem 2.45rem;

    p {
      margin: 0;
      font-size: 0.86rem;
      line-height: 1.6;
      color: #cbd5e1;
    }
  }

  /* FINAL CTA */
  .lp-final-cta {
    padding-block: clamp(2.2rem, 4.5vw, 3.2rem);
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    background: linear-gradient(135deg, rgba(185, 28, 28, 0.16), rgba(15, 118, 110, 0.22));

    &__inner {
      display: flex;
      flex-direction: column;
      gap: 1.25rem;

      @media (min-width: 860px) {
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
      }

      h2 {
        font-family: $font-display;
        font-size: clamp(1.25rem, 2.2vw, 1.65rem);
        color: #fff;
        margin: 0 0 0.35rem;
      }

      p {
        margin: 0;
        font-size: 0.88rem;
        color: #e2e8f0;
      }
    }
  }

  /* FOOTER */
  .lp-footer {
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    background: #0d1420;
    padding-block: 1.35rem;

    &__inner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.85rem;
      font-size: 0.78rem;
      color: $rail-muted;
    }

    &__brand {
      display: flex;
      flex-direction: column;
      gap: 0.18rem;

      strong {
        color: #fff;
      }

      a {
        color: #5eead4;
        text-decoration: none;
      }
    }

    &__links {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.9rem;

      a {
        color: #cbd5e1;
        text-decoration: none;

        &:hover {
          color: #fff;
        }
      }
    }
  }

  .lp-footer-link {
    background: none;
    border: none;
    padding: 0;
    color: #cbd5e1;
    font-size: 0.78rem;
    cursor: pointer;

    &:hover {
      color: #fff;
      text-decoration: underline;
    }
  }

  .lp-footer__seo-cluster {
    display: flex;
    flex-wrap: wrap;
    gap: 0.65rem 1.2rem;
    padding-bottom: 1rem;
    margin-bottom: 1rem;
    border-bottom: 1px solid rgba(148, 163, 184, 0.16);

    a {
      color: #94a3b8;
      font-size: 0.78rem;
      font-weight: 600;
      text-decoration: none;

      &:hover {
        color: #fde68a;
        text-decoration: underline;
      }
    }
  }

  .lp-trial-req--btn {
    background: none;
    border: none;
    cursor: pointer;
    font-family: inherit;
    padding: 0.25rem 0;
  }

  .lp-wa-float {
    display: none;

    @media (min-width: 768px) {
      position: fixed;
      right: 22px;
      bottom: 22px;
      z-index: 95;
      display: inline-flex;
      align-items: center;
      gap: 0.55rem;
      padding: 0.72rem 1.15rem;
      border-radius: 999px;
      background: #0b1528;
      border: 1.5px solid #10b981;
      color: #f8fafc;
      font-size: 0.84rem;
      font-weight: 700;
      text-decoration: none;
      box-shadow: 0 14px 32px rgba(2, 6, 23, 0.45);
      transition: transform 0.16s ease, background 0.16s ease;

      &:hover {
        transform: translateY(-2px);
        background: #064e3b;
      }
    }
  }

  .lp-wa-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: #10b981;
    box-shadow: 0 0 0 4px rgba(16, 185, 129, 0.24);
  }

  .lp-mobile-bar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 96;
    display: grid;
    grid-template-columns: 0.9fr 1fr 1.35fr;
    gap: 0.45rem;
    padding: 0.55rem 0.65rem calc(0.55rem + env(safe-area-inset-bottom, 0px));
    background: rgba(11, 21, 40, 0.96);
    border-top: 1px solid rgba(245, 158, 11, 0.35);
    backdrop-filter: blur(10px);

    @media (min-width: 768px) {
      display: none;
    }
  }

  .lp-mbar-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    border-radius: 8px;
    font-size: 0.82rem;
    font-weight: 800;
    text-decoration: none;
    border: none;
    cursor: pointer;

    &--call {
      background: #1e293b;
      color: #f8fafc;
    }

    &--wa {
      background: #059669;
      color: #ffffff;
    }

    &--trial {
      background: #f59e0b;
      color: #0b1528;
    }
  }
</style>
