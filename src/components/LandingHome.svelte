<script lang="ts">
  import AqBrandMark from './AqBrandMark.svelte';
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
  let activeMomentIdx = $state(0);

  let partnerCodeInput = $state('YOURCODE');
  let partnerCopied = $state(false);
  let horizonInput = $state('');

  $effect(() => {
    if (resellerCode) {
      partnerCodeInput = resellerCode.toUpperCase();
    }
  });

  const cleanPartnerCode = $derived(
    (partnerCodeInput || 'YOURCODE')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '') || 'YOURCODE'
  );
  const trackedPartnerUrl = $derived(`https://autoquoteservice.com.au/?ref=${cleanPartnerCode}`);
  const whatsappInviteUrl = $derived(
    `https://wa.me/?text=${encodeURIComponent(
      `G'day! Test AutoQuote AU free for 2 active hours (no card required) — 88-second collision drafts + 1-click Capricorn PDF audit: ${trackedPartnerUrl}`
    )}`
  );

  interface MomentStep {
    num: string;
    title: string;
    seconds: string;
    desc: string;
    detail: string;
    isFinal?: boolean;
  }

  const MOMENTS: MomentStep[] = [
    {
      num: '01',
      title: '01. Photo → Draft',
      seconds: '18s',
      desc: 'Yard capture & 3-zone visual triage',
      detail: 'Honest optical localisation isolates visible front bumper/guard damage, flags hidden ADAS strip-down checks, and prepares a NTAR-aligned draft in 18s.',
    },
    {
      num: '02',
      title: '02. Live AU Parts',
      seconds: '24s',
      desc: 'eBay AU & live wrecker feeds across 163 makes',
      detail: 'Normalises OEM part prefixes (EB3B, MI-, TY-, MZ-, GE-) and pulls live Victorian, NSW & national wrecker + eBay Australia pricing automatically.',
    },
    {
      num: '03',
      title: '03. Capricorn PDF Audit',
      seconds: '14s',
      desc: '1-click automated supplier invoice diffing',
      detail: 'Splits Dealer List RRP vs Capricorn Trade Net margin on multi-page PDFs and flags EX CHINA / NO ETA backorders carrying 45-day credit-hire risk.',
    },
    {
      num: '04',
      title: '04. Salvage & WOVR',
      seconds: '12s',
      desc: 'State write-off & salvage valuation lookup',
      detail: 'Benchmarks repair cost against 6 AU insurer thresholds (IAG/NRMA, Suncorp, Allianz, QBE, RACQ/RAA, Youi) with Pickles/Manheim salvage break-even.',
    },
    {
      num: '05',
      title: '05. A4 + Xero Export',
      seconds: '20s',
      desc: 'Instant ATO-compliant PDF & Xero sync',
      detail: 'Outputs exact integer-cent 10% GST ATO Tax Invoice with MTAA MVIRI Code sign-off, SHA-256 stamp, Xero AU CSV, MYOB AU CSV & Universal DMS CSV.',
      isFinal: true,
    },
  ];

  const WAVE_TICKS_64 = Array.from({ length: 64 }, (_, i) => i);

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
      q: 'How does the Free 2-Hour Preview Trial work?',
      a: 'No credit card required. Register in 15 seconds for 25 live AU parts lookups, 1 free Capricorn/Pentana PDF audit (pre-loaded Geely #300468A sample ready to test), and 6 insurer write-off checks. Your 2-hour active timer starts only on first login.',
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
      // Fallback noop if clipboard blocked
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
  <!-- 1. FLOATING MINIMAL GLASS HEADER (56px desktop / 52px mobile) -->
  <header class="ob-header">
    <div class="ob-wrap ob-header__inner">
      <a href="#top" class="ob-brand" aria-label="AutoQuote AU Home">
        <AqBrandMark
          size={24}
          compactMobile={true}
          statusDot={true}
          subtitle="AU-SYD EDGE • 163 MAKES LIVE"
        />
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
        <span class="ob-edge-pill" title="Live Cloudflare Australia Edge Latency">
          <i aria-hidden="true"></i>STABLE • 12ms API
        </span>
        <button type="button" class="ob-signin-link" onclick={() => onOpenAuth('login')}>
          Sign In / Key
        </button>
        <button type="button" class="ob-amber-btn ob-amber-btn--nav" onclick={() => onOpenAuth('trial')}>
          <span class="desk-lbl">Launch 2-Hr Trial →</span>
          <span class="mob-lbl">Trial</span>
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
        <button type="button" onclick={() => jumpTo('#telemetry-stage')}>Collision Engine &amp; 3D Scan</button>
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
    <!-- 2. HERO — BORDERLESS COMMAND VIEW -->
    <section class="ob-hero" aria-labelledby="ob-hero-title">
      <div class="ob-wrap">
        {#if resellerCode}
          <div class="ob-ref-line" role="status">
            <span>Partner Attribution Active: <strong>{resellerCode}</strong> — auto-applied to Trial &amp; Checkout</span>
            <button type="button" onclick={() => onOpenAuth('trial')}>Launch Trial →</button>
          </div>
        {/if}

        <div class="ob-hero__head">
          <h1 id="ob-hero-title">88-Second Collision Intelligence.</h1>
          <p class="ob-hero__sub">
            Stop Quoting at 9 PM — AI visual triage, live AU wrecker feeds, and 1-click Capricorn PDF auditing.
          </p>

          <div class="ob-hero__ctas">
            <button type="button" class="ob-cta-primary" onclick={() => onOpenAuth('trial')}>
              Launch 2-Hr Free Trial (No Card)
            </button>
            <a
              href="/downloads/AutoQuote_AU_Client_Sample_Pack.pdf"
              target="_blank"
              rel="noopener"
              class="ob-cta-ghost"
            >
              Download A4 Sample PDF ↓
            </a>
          </div>
        </div>

        <div id="telemetry-stage">
          <CollisionCockpit3D {onOpenAuth} onJumpToProof={() => jumpTo('#proof')} />
        </div>
      </div>
    </section>

    <!-- 3. SECTION 01 — THE 5 MOMENTS (HORIZONTAL GLOWING AMBER-TO-EMERALD TIMELINE) -->
    <section class="ob-section" id="moments" aria-labelledby="ob-moments-title">
      <div class="ob-wrap">
        <div class="ob-sec-head">
          <span class="ob-eyebrow-pill">01 • THE 5 MOMENTS</span>
          <h2 id="ob-moments-title">90 Minutes Manual → 88 Seconds AutoQuote.</h2>
          <p>Every step from yard photo to ATO/Xero-ready compliance draft, automated in real time.</p>
        </div>

        <div class="ob-timeline" role="tablist" aria-label="5 automated collision estimating moments">
          <div class="ob-timeline__track" aria-hidden="true"></div>
          {#each MOMENTS as step, idx (step.num)}
            <button
              type="button"
              role="tab"
              aria-selected={activeMomentIdx === idx}
              class="ob-node"
              class:is-final={step.isFinal}
              class:is-active={activeMomentIdx === idx}
              onclick={() => (activeMomentIdx = idx)}
            >
              <span class="ob-node__ring" aria-hidden="true">
                <i class="ob-node__dot"></i>
              </span>
              <span class="ob-node__text">
                <strong>{step.title}</strong>
                <em class="ob-node__sec">{step.seconds}</em>
                <small>{step.desc}</small>
              </span>
            </button>
          {/each}
        </div>

        <div class="ob-moment-detail" role="tabpanel">
          <span class="md-num">STAGE {MOMENTS[activeMomentIdx].num} · {MOMENTS[activeMomentIdx].seconds}</span>
          <p>{MOMENTS[activeMomentIdx].detail}</p>
        </div>

        <!-- 64-Tick Dual Waveform Speed Comparison -->
        <div class="ob-wave-compare">
          <div class="wc-row">
            <span class="wc-lbl">MANUAL METHOD: 90 MIN</span>
            <span class="wc-ticks" aria-hidden="true">
              {#each WAVE_TICKS_64 as t}
                <i class="wt-slate" data-i={t}></i>
              {/each}
            </span>
            <span class="wc-val">90m</span>
          </div>
          <div class="wc-row">
            <span class="wc-lbl wc-lbl--emerald">AUTOQUOTE AI: 88 SEC</span>
            <span class="wc-ticks" aria-hidden="true">
              {#each WAVE_TICKS_64 as t}
                <i class="wt-emerald" data-i={t}></i>
              {/each}
            </span>
            <span class="wc-val wc-val--emerald">88s • 98.4% TIME SAVED</span>
          </div>
        </div>
        <p class="ob-wave-caption">★ Estimators save average 88 minutes per crash quote.</p>
      </div>
    </section>

    <!-- 4. SECTION 02 — COURT & INSURER-READY A4 PROOF PACKS -->
    <section class="ob-section" id="proof" aria-labelledby="ob-proof-title">
      <div class="ob-wrap">
        <div class="ob-sec-head">
          <span class="ob-eyebrow-pill">02 • COMPLIANCE EVIDENCE</span>
          <h2 id="ob-proof-title">Court &amp; Insurer-Ready A4 Proof Packs.</h2>
          <p>Unambiguous documentation that assessors, insurers, and court auditors accept without friction.</p>
        </div>

        <div class="ob-proof-grid">
          <!-- Physical Floating Tilted White A4 Sheet -->
          <a
            href="/downloads/AutoQuote_AU_Client_Sample_Pack.pdf"
            target="_blank"
            rel="noopener"
            class="ob-a4-stage"
            aria-label="Open Ford Ranger PX3 Sample A4 PDF Pack"
          >
            <article class="ob-a4-sheet">
              <header class="a4-top">
                <div>
                  <strong>AUTOQUOTE AU — ATO TAX INVOICE</strong>
                  <span>Auto Quote Service · Melbourne VIC · ABN Ready</span>
                </div>
                <div class="a4-amt">
                  <small>TOTAL INC-GST</small>
                  <strong>A$8,789.68</strong>
                </div>
              </header>
              <div class="a4-sub">
                <span>2020 Ford Ranger PX3 3.2L 4x4 (RHD)</span>
                <span>REG: VIC-AQ88</span>
              </div>
              <div class="a4-rows">
                <div><span>Front Bumper Bar Assy (NSW Wrecker)</span><span>A$1,420.00</span></div>
                <div><span>R/H Front Guard Panel (VIC Salvage)</span><span>A$680.00</span></div>
                <div><span>ADAS Radar Calib &amp; Scan Cert</span><span>A$580.00</span></div>
                <div><span>NTAR Labour &amp; 2K Refinish (42.8 hrs)</span><span>A$4,708.00</span></div>
                <div><span>Sundries, Clips &amp; Pre-Scan</span><span>A$602.62</span></div>
                <div class="a4-gst"><span>Australian GST (10%)</span><span>A$799.06</span></div>
                <div class="a4-grand"><span>TOTAL DUE (AUD)</span><span>A$8,789.68</span></div>
              </div>
              <img
                src="/media/autoquote-a4-proof.webp"
                alt="Verified collision inspection proof extract"
                width="240"
                height="130"
                loading="lazy"
                decoding="async"
                class="a4-mini-photo"
              />
              <div class="a4-stamp" aria-hidden="true">
                <span>SHA-256</span>
                <strong>AUDIT</strong>
                <span>VERIFIED</span>
              </div>
            </article>
          </a>

          <!-- Borderless Hairline PDF Download Stack -->
          <div class="ob-proof-list">
            <h3>Download verified A4 reference packs:</h3>

            <a href="/downloads/AutoQuote_AU_Client_Sample_Pack.pdf" target="_blank" rel="noopener" class="ob-dl-row ob-dl-row--primary">
              <div>
                <strong>Ford Ranger PX3 Sample Pack (PDF)</strong>
                <span>A$8,789.68 Inc-GST · Blind 3-Zone Vision &amp; Audit Stamp · 436 KB</span>
              </div>
              <span class="dl-ico">PDF ↓</span>
            </a>

            <a href="/downloads/AutoQuote_AU_BMW_3Series_Proof.pdf" target="_blank" rel="noopener" class="ob-dl-row">
              <div>
                <strong>BMW 3 Series Prestige Pack (PDF)</strong>
                <span>Euro OEM Panel Mapping &amp; 10% GST Breakdown · 413 KB</span>
              </div>
              <span class="dl-ico">PDF ↓</span>
            </a>

            <a href="/downloads/AutoQuote_AU_Platform_Specifications.pdf" target="_blank" rel="noopener" class="ob-dl-row">
              <div>
                <strong>Platform &amp; Fleet Technical Spec (PDF)</strong>
                <span>163 AU Makes · 2,047 Models · 6 AU Insurers · 78 KB</span>
              </div>
              <span class="dl-ico">PDF ↓</span>
            </a>

            <p class="ob-proof-note">
              Includes full line-by-line Capricorn audit, wrecker part matches, and original yard photos.
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- 5. SECTION 03 — TRANSPARENT AUD PRICING -->
    <section class="ob-section" id="pricing" aria-labelledby="ob-pricing-title">
      <div class="ob-wrap">
        <div class="ob-sec-head">
          <span class="ob-eyebrow-pill">03 • TRANSPARENT AUD PRICING</span>
          <h2 id="ob-pricing-title">Built for AU Repairers. Simple Pricing.</h2>
        </div>

        <!-- Full-Width A$0 Trial Strip -->
        <div class="ob-trial-strip">
          <div>
            <strong>2-HOUR FREE PREVIEW TRIAL • A$0</strong>
            <span>Test the full workbench immediately. No credit card required. Timer starts only on your first sign-in.</span>
          </div>
          <button type="button" class="ob-ghost-btn" onclick={() => onOpenAuth('trial')}>
            Launch Free Trial →
          </button>
        </div>

        <!-- 3 Spacious Borderless Columns separated by 1px vertical hairlines -->
        <div class="ob-pricing-grid">
          <article class="ob-tier">
            <span class="tier-label">STARTER</span>
            <div class="tier-price"><strong>A$299</strong><span>/ mo</span></div>
            <p class="tier-sub">Billed per 30 days · Cancel anytime</p>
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

          <article class="ob-tier ob-tier--pro">
            <div class="tier-top">
              <span class="tier-label tier-label--amber">PRO</span>
              <span class="tier-pop">Most Popular</span>
            </div>
            <div class="tier-price"><strong>A$449</strong><span>/ mo</span></div>
            <p class="tier-sub">Billed per 30 days · Zero lock-in</p>
            <ul>
              <li>400 live AU lookups / week</li>
              <li>2 PC seats included</li>
              <li>Unlimited 1-Click Capricorn &amp; Pentana PDF Auditor</li>
              <li>6 AU Insurer Write-Off + WOVR rules</li>
              <li>Priority 0.0% Glare QA support</li>
            </ul>
            <button type="button" class="ob-cta-primary ob-btn-full" onclick={() => onOpenAuth('buy', 'PRO')}>
              Activate PRO
            </button>
          </article>

          <article class="ob-tier">
            <span class="tier-label">TEAM</span>
            <div class="tier-price"><strong>A$799</strong><span>/ mo</span></div>
            <p class="tier-sub">Billed per 30 days · Multi-bay teams</p>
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
      </div>
    </section>

    <!-- 6. SECTION 04 — AUSTRALIAN PARTNER PROGRAM (25% RECURRING) -->
    <section class="ob-section" id="partner" aria-labelledby="ob-partner-title">
      <div class="ob-wrap ob-partner-wrap">
        <span class="ob-kicker-plain">04 • AUSTRALIAN PARTNER PROGRAM</span>
        <h2 id="ob-partner-title">25% Recurring AUD Commission.</h2>
        <p class="ob-partner-lead">
          Introduce smash repairers or assessors. Earn recurring revenue on every active 30-day subscription.
        </p>

        <div class="ob-hubs">
          <span class="hubs-lbl">Active Partner Hubs:</span>
          <span><i aria-hidden="true"></i>Melbourne</span>
          <span><i aria-hidden="true"></i>Sydney</span>
          <span><i aria-hidden="true"></i>Brisbane</span>
          <span><i aria-hidden="true"></i>Perth</span>
          <span><i aria-hidden="true"></i>Adelaide</span>
        </div>

        <div class="ob-ref-box">
          <label for="partner-code-field" class="ref-prefix">autoquoteservice.com.au/?ref=</label>
          <input
            id="partner-code-field"
            type="text"
            bind:value={partnerCodeInput}
            maxlength="24"
            aria-label="Custom partner referral code"
            spellcheck="false"
          />
          <button type="button" class="ref-copy-btn" onclick={copyPartnerLink}>
            {partnerCopied ? 'Copied ✓' : 'Copy'}
          </button>
        </div>

        <div class="ob-partner-actions">
          <a
            href={whatsappInviteUrl}
            target="_blank"
            rel="noopener"
            class="ob-wa-link"
            onclick={() => trackAutoQuoteEvent('autoquote_whatsapp_click')}
          >
            1-Click WhatsApp 2-Hr Trial Invite ↗
          </a>
          <button type="button" class="ob-desk-link" onclick={() => onOpenAuth('login')}>
            Partner Console Sign In →
          </button>
        </div>

        <div class="ob-payout">
          <span class="payout-kicker">↗ 25% Recurring Stripe Payout</span>
          <strong>A$112.25 / mo <em>per Pro account</em> · A$199.75 / mo <em>per Team account</em></strong>
          <small>Paid monthly via Stripe AU Direct Deposit · No payout caps</small>
        </div>
      </div>
    </section>

    <!-- 7. SECTION 05 — 2-COLUMN HAIRLINE FAQ ACCORDION (Modern Web Guidance) -->
    <section class="ob-section" id="faq" aria-labelledby="ob-faq-title">
      <div class="ob-wrap">
        <span class="ob-kicker-plain">05 • STRAIGHT ANSWERS</span>
        <h2 id="ob-faq-title" class="ob-faq-h2">Questions &amp; Clear Answers.</h2>

        <div class="ob-faq-grid">
          {#each FAQS as item, idx}
            <details class="ob-faq" open={idx === 0}>
              <summary>{item.q}</summary>
              <div class="ob-faq__body">
                <p>{item.a}</p>
              </div>
            </details>
          {/each}
        </div>
      </div>
    </section>

    <!-- 8. FINAL CONVERSION HORIZON (AMBER SPOTLIGHT FROM BOTTOM) -->
    <section class="ob-horizon" aria-labelledby="ob-horizon-title">
      <div class="ob-wrap ob-horizon__inner">
        <span class="ob-kicker-plain">READY TO UNLOCK YOUR WORKBENCH</span>
        <h2 id="ob-horizon-title">Ready to Unlock Your AutoQuote AU Workbench?</h2>
        <p>Start your free 2-hour assessment trial instantly. No credit card required.</p>

        <form class="ob-horizon-form" onsubmit={handleHorizonSubmit}>
          <input
            type="text"
            bind:value={horizonInput}
            placeholder="Enter AQAU-... License Key or Work Email"
            aria-label="Enter AQAU license key or work email"
          />
          <button type="submit" class="ob-cta-primary">
            Start Free 2-Hr Trial (No Card) →
          </button>
        </form>

        <div class="ob-horizon-links">
          <button type="button" onclick={() => onOpenAuth('login')}>Partner / Manager Login</button>
          <span aria-hidden="true">·</span>
          <button type="button" onclick={() => onInstallDesktopApp ? onInstallDesktopApp() : onOpenAuth('trial')}>
            Download Windows App
          </button>
        </div>
        <small class="ob-horizon-note">
          ★ Free 2-Hr Trial starts only on your first sign-in · Zero commitment
        </small>
      </div>
    </section>
  </main>

  <!-- MINIMAL ARCHITECTURAL FOOTER + SEO CLUSTER LINKS -->
  <footer class="ob-footer">
    <div class="ob-wrap">
      <div class="ob-footer__seo" aria-label="Australian Collision Estimating Guides">
        <a href="/smash-repair-quoting-software-australia/">Smash Repair Quoting Software AU</a>
        <a href="/capricorn-pdf-quote-auditor/">Capricorn PDF Auditor</a>
        <a href="/motor-assessor-software-australia/">Motor Assessor Software AU</a>
        <a href="/ibodyshop-estimage-companion/">iBodyshop &amp; EstImage Companion</a>
        <a href="/smash-repair-software-melbourne/">Melbourne VIC Panel Shops</a>
      </div>

      <div class="ob-footer__row">
        <div class="ob-footer__brand">
          <AqBrandMark variant="badge" />
        </div>

        <div class="ob-footer__meta">
          <span>DigitalWorld AU • Melbourne VIC • <a href="tel:+61423269586">+61 423 269 586</a></span>
          <a
            href="https://wa.me/61423269586?text=G%27day%20Melbourne%20Desk%2C%20I%27d%20like%20to%20test%20AutoQuote%20AU."
            target="_blank"
            rel="noopener"
            onclick={() => trackAutoQuoteEvent('autoquote_whatsapp_click')}
          >
            WhatsApp Melbourne Desk
          </a>
          <button type="button" onclick={() => openLegal('privacy')}>Privacy (APPs)</button>
          <button type="button" onclick={() => openLegal('terms')}>Terms &amp; ACL</button>
        </div>
      </div>
    </div>
  </footer>
</div>

<LegalComplianceModal
  open={legalOpen}
  initialSection={legalSection}
  onClose={() => (legalOpen = false)}
/>

<style lang="scss">
  .ob-page {
    min-height: 100vh;
    background: #050608;
    color: #f8fafc;
    font-family: 'Inter', system-ui, -apple-system, sans-serif;
    overflow-x: clip;
    -webkit-font-smoothing: antialiased;
  }

  .ob-wrap {
    width: 100%;
    max-width: 1220px;
    margin: 0 auto;
    padding: 0 1.15rem;

    @media (min-width: 640px) {
      padding: 0 1.5rem;
    }
  }

  /* 1. FLOATING MINIMAL GLASS HEADER */
  .ob-header {
    position: sticky;
    top: 0;
    z-index: 60;
    background: rgba(5, 6, 8, 0.84);
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    backdrop-filter: blur(16px);
    -webkit-backdrop-filter: blur(16px);

    &__inner {
      height: 52px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;

      @media (min-width: 768px) {
        height: 58px;
      }
    }

    &__right {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      flex-shrink: 0;
    }
  }

  .ob-brand {
    text-decoration: none;
    color: #fff;
    display: inline-flex;
    align-items: center;
  }

  .ob-nav {
    display: none;
    align-items: center;
    gap: 1.35rem;

    @media (min-width: 1020px) {
      display: flex;
    }

    button {
      background: none;
      border: none;
      padding: 0;
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      font-size: 0.8rem;
      font-weight: 500;
      color: #94a3b8;
      cursor: pointer;
      transition: color 140ms ease;

      i {
        width: 4px;
        height: 4px;
        border-radius: 50%;
        background: rgba(148, 163, 184, 0.45);
      }

      &:hover {
        color: #ffffff;
        i { background: #f59e0b; }
      }
    }
  }

  .ob-edge-pill {
    display: none;

    @media (min-width: 820px) {
      display: inline-flex;
      align-items: center;
      gap: 0.38rem;
      padding: 0.24rem 0.56rem;
      border-radius: 6px;
      border: 1px solid rgba(16, 185, 129, 0.26);
      background: rgba(16, 185, 129, 0.08);
      color: #10b981;
      font-family: 'JetBrains Mono', monospace;
      font-variant-numeric: tabular-nums;
      font-size: 0.66rem;
      font-weight: 600;

      i {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #10b981;
        box-shadow: 0 0 8px rgba(16, 185, 129, 0.8);
      }
    }
  }

  .ob-signin-link {
    display: none;
    background: none;
    border: none;
    color: #cbd5e1;
    font-size: 0.79rem;
    font-weight: 500;
    cursor: pointer;

    @media (min-width: 768px) {
      display: inline-flex;
    }

    &:hover {
      color: #f59e0b;
    }
  }

  .ob-amber-btn {
    border: none;
    border-radius: 7px;
    background: #f59e0b;
    color: #050608;
    font-weight: 700;
    font-size: 0.78rem;
    padding: 0.46rem 0.88rem;
    cursor: pointer;
    box-shadow: 0 0 24px rgba(245, 158, 11, 0.22);
    transition: background 140ms ease, transform 140ms ease;

    &:hover {
      background: #fbbf24;
      transform: translateY(-1px);
    }

    &--nav {
      padding: 0.38rem 0.78rem;

      @media (min-width: 768px) {
        padding: 0.46rem 0.9rem;
      }
    }
  }

  .desk-lbl {
    display: none;
    @media (min-width: 768px) { display: inline; }
  }
  .mob-lbl {
    display: inline;
    @media (min-width: 768px) { display: none; }
  }

  .ob-burger {
    width: 34px;
    height: 34px;
    background: transparent;
    border: 1px solid rgba(255, 255, 255, 0.12);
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
      width: 16px;
      height: 1.5px;
      background: #e2e8f0;
      display: block;
    }
  }

  .ob-mobile-drawer {
    display: flex;
    flex-direction: column;
    background: rgba(5, 6, 8, 0.98);
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    padding: 0.4rem 1.15rem 0.9rem;

    button {
      background: none;
      border: none;
      border-bottom: 1px solid rgba(255, 255, 255, 0.06);
      padding: 0.85rem 0;
      text-align: left;
      color: #e2e8f0;
      font-size: 0.9rem;
      font-weight: 500;
      cursor: pointer;

      &:last-child { border-bottom: none; color: #f59e0b; }
    }
  }

  /* BUTTONS */
  .ob-cta-primary {
    min-height: 44px;
    padding: 0.7rem 1.3rem;
    border-radius: 8px;
    border: none;
    background: #f59e0b;
    color: #050608;
    font-weight: 700;
    font-size: 0.86rem;
    cursor: pointer;
    box-shadow: 0 0 28px rgba(245, 158, 11, 0.24);
    transition: background 140ms ease, transform 140ms ease;

    &:hover {
      background: #fbbf24;
      transform: translateY(-1px);
    }
  }

  .ob-cta-ghost {
    min-height: 44px;
    padding: 0.7rem 1.25rem;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.025);
    color: #f8fafc;
    font-weight: 600;
    font-size: 0.85rem;
    text-decoration: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: border-color 140ms ease, background 140ms ease;

    &:hover {
      border-color: rgba(255, 255, 255, 0.3);
      background: rgba(255, 255, 255, 0.06);
    }
  }

  .ob-ghost-btn {
    min-height: 42px;
    padding: 0.62rem 1.15rem;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.15);
    background: transparent;
    color: #f8fafc;
    font-size: 0.83rem;
    font-weight: 600;
    cursor: pointer;
    transition: border-color 140ms ease, background 140ms ease;

    &:hover {
      border-color: rgba(245, 158, 11, 0.55);
      background: rgba(245, 158, 11, 0.06);
    }
  }

  .ob-btn-full {
    width: 100%;
  }

  /* 2. HERO */
  .ob-hero {
    padding: 2.6rem 0 2.6rem;
    background:
      radial-gradient(ellipse 68% 42% at 50% 0%, rgba(245, 158, 11, 0.08), transparent 68%),
      radial-gradient(ellipse 46% 35% at 80% 35%, rgba(16, 185, 129, 0.04), transparent 70%),
      #050608;

    @media (min-width: 768px) {
      padding: 3.2rem 0 3rem;
    }

    &__head {
      text-align: center;
      max-width: 760px;
      margin: 0 auto 2.4rem;

      h1 {
        margin: 0 0 0.8rem;
        font-family: 'Inter', 'Space Grotesk', sans-serif;
        font-size: clamp(2.1rem, 4.4vw, 3.65rem);
        font-weight: 700;
        letter-spacing: -0.03em;
        line-height: 1.07;
        color: #ffffff;
      }
    }

    &__sub {
      margin: 0 auto 1.45rem;
      max-width: 610px;
      font-size: clamp(0.94rem, 1.3vw, 1.05rem);
      line-height: 1.55;
      color: #94a3b8;
    }

    &__ctas {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 0.65rem;

      @media (min-width: 600px) {
        flex-direction: row;
        justify-content: center;
        align-items: center;
      }
    }
  }

  .ob-ref-line {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 0.7rem;
    margin: 0 auto 1.4rem;
    padding: 0.42rem 0.9rem;
    max-width: fit-content;
    border-radius: 999px;
    border: 1px solid rgba(245, 158, 11, 0.3);
    background: rgba(245, 158, 11, 0.08);
    font-size: 0.78rem;
    color: #fde68a;

    button {
      background: none;
      border: none;
      padding: 0;
      color: #f59e0b;
      font-weight: 700;
      cursor: pointer;
    }
  }

  /* SECTIONS (Borderless hairline separation only) */
  .ob-section {
    padding: 4.4rem 0;
    border-top: 1px solid rgba(255, 255, 255, 0.06);

    @media (min-width: 768px) {
      padding: 5.4rem 0;
    }
  }

  .ob-sec-head {
    text-align: center;
    max-width: 700px;
    margin: 0 auto 2.8rem;

    h2 {
      margin: 0.85rem 0 0.6rem;
      font-size: clamp(1.65rem, 3.2vw, 2.5rem);
      font-weight: 700;
      letter-spacing: -0.03em;
      line-height: 1.12;
      color: #ffffff;
    }

    p {
      margin: 0;
      font-size: 0.95rem;
      line-height: 1.6;
      color: #94a3b8;
    }
  }

  .ob-eyebrow-pill {
    display: inline-block;
    padding: 0.28rem 0.74rem;
    border-radius: 999px;
    border: 1px solid rgba(245, 158, 11, 0.35);
    background: rgba(245, 158, 11, 0.09);
    color: #f59e0b;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.66rem;
    font-weight: 700;
    letter-spacing: 0.08em;
  }

  .ob-kicker-plain {
    display: block;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: #f59e0b;
    margin-bottom: 0.65rem;
  }

  /* 3. SECTION 01 — 5-NODE HORIZONTAL / VERTICAL GLOWING TIMELINE */
  .ob-timeline {
    position: relative;
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.1rem;
    max-width: 1080px;
    margin: 0 auto;

    @media (min-width: 900px) {
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 0.9rem;
    }

    &__track {
      position: absolute;
      left: 16px;
      top: 18px;
      bottom: 18px;
      width: 2px;
      background: linear-gradient(180deg, #f59e0b 0%, #f59e0b 72%, #10b981 100%);
      opacity: 0.55;

      @media (min-width: 900px) {
        left: 10%;
        right: 10%;
        top: 19px;
        bottom: auto;
        width: auto;
        height: 2px;
        background: linear-gradient(90deg, #f59e0b 0%, #f59e0b 74%, #10b981 100%);
      }
    }
  }

  .ob-node {
    position: relative;
    z-index: 2;
    background: none;
    border: none;
    padding: 0;
    display: flex;
    align-items: flex-start;
    gap: 1rem;
    text-align: left;
    cursor: pointer;

    @media (min-width: 900px) {
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 0.85rem;
    }

    &__ring {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      flex-shrink: 0;
      display: grid;
      place-items: center;
      background: #050608;
      border: 1px solid rgba(245, 158, 11, 0.55);
      box-shadow: 0 0 18px rgba(245, 158, 11, 0.2);
      transition: transform 160ms ease, box-shadow 160ms ease;

      @media (min-width: 900px) {
        width: 38px;
        height: 38px;
      }
    }

    &__dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #f59e0b;
    }

    &.is-final {
      .ob-node__ring {
        border-color: rgba(16, 185, 129, 0.65);
        box-shadow: 0 0 22px rgba(16, 185, 129, 0.28);
      }

      .ob-node__dot {
        background: #10b981;
      }

      .ob-node__sec {
        color: #10b981;
      }
    }

    &.is-active .ob-node__ring {
      transform: scale(1.12);
      box-shadow: 0 0 28px rgba(245, 158, 11, 0.45);
    }

    &.is-final.is-active .ob-node__ring {
      box-shadow: 0 0 28px rgba(16, 185, 129, 0.5);
    }

    &__text {
      display: flex;
      flex-direction: column;
      gap: 0.22rem;

      strong {
        font-size: 0.86rem;
        font-weight: 600;
        color: #f8fafc;
      }

      small {
        font-size: 0.74rem;
        line-height: 1.42;
        color: #64748b;
      }
    }

    &__sec {
      font-style: normal;
      font-family: 'JetBrains Mono', monospace;
      font-variant-numeric: tabular-nums;
      font-size: 0.82rem;
      font-weight: 700;
      color: #f59e0b;
    }
  }

  .ob-moment-detail {
    max-width: 880px;
    margin: 2.1rem auto 0;
    padding: 0.9rem 0;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem 1.25rem;

    .md-num {
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.7rem;
      font-weight: 700;
      color: #f59e0b;
      white-space: nowrap;
    }

    p {
      margin: 0;
      flex: 1;
      min-width: 240px;
      font-size: 0.85rem;
      color: #cbd5e1;
      line-height: 1.5;
    }
  }

  .ob-wave-compare {
    max-width: 880px;
    margin: 1.8rem auto 0;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .wc-row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.5rem 1rem;
    align-items: center;
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: 0.68rem;

    @media (min-width: 720px) {
      grid-template-columns: 170px minmax(0, 1fr) auto;
    }
  }

  .wc-lbl {
    color: #94a3b8;
    font-weight: 600;
    &--emerald { color: #10b981; }
  }

  .wc-ticks {
    display: none;
    align-items: center;
    gap: 3px;
    overflow: hidden;

    @media (min-width: 720px) {
      display: flex;
    }
  }

  .wt-slate {
    width: 2px;
    height: 14px;
    background: rgba(148, 163, 184, 0.28);
    display: inline-block;
    flex-shrink: 0;
  }

  .wt-emerald {
    width: 2px;
    height: 14px;
    background: rgba(16, 185, 129, 0.72);
    display: inline-block;
    flex-shrink: 0;
  }

  .wc-val {
    color: #cbd5e1;
    font-weight: 700;
    white-space: nowrap;
    &--emerald { color: #10b981; }
  }

  .ob-wave-caption {
    margin: 1rem 0 0;
    text-align: center;
    font-size: 0.78rem;
    color: #94a3b8;
  }

  /* 4. SECTION 02 — FLOATING TILTED PHYSICAL A4 PROOF */
  .ob-proof-grid {
    max-width: 980px;
    margin: 0 auto;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2.8rem;
    align-items: center;

    @media (min-width: 860px) {
      grid-template-columns: 0.96fr 1fr;
      gap: 3.4rem;
    }
  }

  .ob-a4-stage {
    display: flex;
    justify-content: center;
    text-decoration: none;
    padding: 0.6rem 0;
  }

  .ob-a4-sheet {
    position: relative;
    width: 100%;
    max-width: 340px;
    background: #fcfcfd;
    color: #0f172a;
    border-radius: 5px;
    padding: 1.2rem 1.25rem;
    box-shadow:
      0 32px 72px rgba(0, 0, 0, 0.88),
      0 0 0 1px rgba(255, 255, 255, 0.14);
    transform: rotate(-3.2deg);
    transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);

    &:hover {
      transform: rotate(-1.1deg) translateY(-4px);
    }
  }

  .a4-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.6rem;
    padding-bottom: 0.65rem;
    border-bottom: 2px solid #0f172a;

    strong {
      display: block;
      font-size: 0.67rem;
      letter-spacing: 0.03em;
      color: #0f172a;
    }

    span {
      display: block;
      font-size: 0.56rem;
      color: #64748b;
      margin-top: 2px;
    }
  }

  .a4-amt {
    text-align: right;
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;

    small {
      display: block;
      font-size: 0.5rem;
      color: #64748b;
    }

    strong {
      font-size: 0.84rem;
      color: #0f172a;
    }
  }

  .a4-sub {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.45rem 0;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.55rem;
    font-weight: 700;
    color: #334155;
    border-bottom: 1px solid #e2e8f0;
  }

  .a4-rows {
    padding: 0.5rem 0;
    display: flex;
    flex-direction: column;
    gap: 0.32rem;
    font-size: 0.58rem;
    color: #334155;

    div {
      display: flex;
      justify-content: space-between;
      gap: 0.4rem;

      span:last-child {
        font-family: 'JetBrains Mono', monospace;
        font-variant-numeric: tabular-nums;
      }
    }

    .a4-gst {
      padding-top: 0.3rem;
      border-top: 1px solid #e2e8f0;
      color: #475569;
    }

    .a4-grand {
      font-weight: 800;
      font-size: 0.65rem;
      color: #0f172a;
      padding-top: 0.25rem;
      border-top: 1.5px solid #0f172a;
    }
  }

  .a4-mini-photo {
    width: 100%;
    height: 76px;
    object-fit: cover;
    border-radius: 3px;
    border: 1px solid #cbd5e1;
    margin-top: 0.45rem;
    display: block;
  }

  .a4-stamp {
    position: absolute;
    right: 14px;
    bottom: 14px;
    width: 58px;
    height: 58px;
    border-radius: 50%;
    border: 2px solid #059669;
    background: rgba(236, 253, 245, 0.94);
    color: #047857;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    transform: rotate(-14deg);
    font-family: 'JetBrains Mono', monospace;
    line-height: 1.08;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.16);

    span { font-size: 0.42rem; font-weight: 700; letter-spacing: 0.05em; }
    strong { font-size: 0.58rem; font-weight: 800; }
  }

  .ob-proof-list {
    h3 {
      margin: 0 0 1rem;
      font-size: 0.96rem;
      font-weight: 600;
      color: #e2e8f0;
    }
  }

  .ob-dl-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 1rem 0.25rem;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    text-decoration: none;
    color: #f8fafc;
    transition: border-color 140ms ease, padding-left 140ms ease;

    &:last-of-type {
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    }

    &:hover {
      padding-left: 0.55rem;
      .dl-ico { color: #f59e0b; }
    }

    @media (max-width: 767px) {
      &--primary {
        padding: 0.95rem 1rem;
        border: 1px solid rgba(245, 158, 11, 0.55);
        border-radius: 8px;
        background: rgba(245, 158, 11, 0.07);
        margin-bottom: 0.65rem;
      }
    }

    strong {
      display: block;
      font-size: 0.9rem;
      font-weight: 600;
    }

    span {
      display: block;
      margin-top: 0.2rem;
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.68rem;
      color: #94a3b8;
    }

    .dl-ico {
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.72rem;
      font-weight: 700;
      color: #cbd5e1;
      white-space: nowrap;
    }
  }

  .ob-proof-note {
    margin: 1rem 0 0;
    font-size: 0.8rem;
    color: #64748b;
  }

  /* 5. SECTION 03 — TRIAL STRIP + 3 SPACIOUS HAIRLINE PRICING COLUMNS */
  .ob-trial-strip {
    max-width: 1040px;
    margin: 0 auto 2.2rem;
    padding: 1.35rem 0;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;

    strong {
      display: block;
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.82rem;
      color: #f59e0b;
      letter-spacing: 0.04em;
    }

    span {
      display: block;
      margin-top: 0.28rem;
      font-size: 0.84rem;
      color: #94a3b8;
    }
  }

  .ob-pricing-grid {
    max-width: 1040px;
    margin: 0 auto;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2.2rem 0;

    @media (min-width: 860px) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0;
    }
  }

  .ob-tier {
    display: flex;
    flex-direction: column;
    padding: 1.65rem 0.25rem;
    border-top: 1px solid rgba(255, 255, 255, 0.08);

    @media (min-width: 860px) {
      padding: 2rem 2rem 1.8rem;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      border-right: 1px solid rgba(255, 255, 255, 0.06);

      &:last-child {
        border-right: none;
      }
    }

    &--pro {
      border-top: 2px solid #f59e0b;
      background: radial-gradient(ellipse 90% 45% at 50% 0%, rgba(245, 158, 11, 0.11), transparent 72%);
    }

    ul {
      list-style: none;
      margin: 0 0 1.8rem;
      padding: 0;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 0.65rem;

      li {
        position: relative;
        padding-left: 1.15rem;
        font-size: 0.84rem;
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
    gap: 0.5rem;
  }

  .tier-label {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: #94a3b8;

    &--amber { color: #f59e0b; }
  }

  .tier-pop {
    padding: 0.18rem 0.52rem;
    border-radius: 999px;
    background: rgba(245, 158, 11, 0.14);
    border: 1px solid rgba(245, 158, 11, 0.45);
    color: #fbbf24;
    font-size: 0.64rem;
    font-weight: 700;
  }

  .tier-price {
    margin: 0.9rem 0 0.2rem;
    display: flex;
    align-items: baseline;
    gap: 0.35rem;
    font-variant-numeric: tabular-nums;

    strong {
      font-size: 2.35rem;
      font-weight: 700;
      letter-spacing: -0.03em;
      color: #ffffff;
    }

    span {
      font-size: 0.86rem;
      color: #64748b;
    }
  }

  .tier-sub {
    margin: 0 0 1.35rem;
    font-size: 0.78rem;
    color: #64748b;
  }

  /* 6. SECTION 04 — PARTNER PROGRAM */
  .ob-partner-wrap {
    max-width: 960px;

    h2 {
      margin: 0 0 0.6rem;
      font-size: clamp(1.7rem, 3.2vw, 2.55rem);
      font-weight: 700;
      letter-spacing: -0.03em;
      color: #ffffff;
    }
  }

  .ob-partner-lead {
    margin: 0 0 1.4rem;
    font-size: 0.96rem;
    color: #94a3b8;
    max-width: 640px;
  }

  .ob-hubs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.55rem 1rem;
    margin-bottom: 1.5rem;
    font-size: 0.82rem;
    color: #e2e8f0;

    .hubs-lbl {
      color: #64748b;
      margin-right: 0.25rem;
    }

    span {
      display: inline-flex;
      align-items: center;
      gap: 0.36rem;

      i {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #10b981;
      }
    }
  }

  .ob-ref-box {
    max-width: 560px;
    display: flex;
    align-items: center;
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 9px;
    background: rgba(255, 255, 255, 0.025);
    overflow: hidden;
    margin-bottom: 1.15rem;

    .ref-prefix {
      padding-left: 0.85rem;
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.78rem;
      color: #64748b;
      white-space: nowrap;
    }

    input {
      flex: 1;
      min-width: 80px;
      background: transparent;
      border: none;
      color: #f8fafc;
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.8rem;
      font-weight: 700;
      padding: 0.72rem 0.4rem 0.72rem 0;

      &:focus { outline: none; }
    }

    .ref-copy-btn {
      padding: 0.72rem 1rem;
      border: none;
      border-left: 1px solid rgba(255, 255, 255, 0.1);
      background: rgba(255, 255, 255, 0.04);
      color: #e2e8f0;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;

      &:hover { color: #f59e0b; }
    }
  }

  .ob-partner-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.25rem;
    margin-bottom: 1.7rem;
    font-size: 0.84rem;
    font-weight: 600;
  }

  .ob-wa-link {
    color: #34d399;
    text-decoration: none;

    &:hover { text-decoration: underline; }
  }

  .ob-desk-link {
    background: none;
    border: none;
    padding: 0;
    color: #cbd5e1;
    font-size: 0.84rem;
    font-weight: 600;
    cursor: pointer;

    &:hover { color: #f59e0b; }
  }

  .ob-payout {
    padding-top: 1.25rem;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    display: flex;
    flex-direction: column;
    gap: 0.3rem;

    .payout-kicker {
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.74rem;
      font-weight: 700;
      color: #10b981;
    }

    strong {
      font-family: 'JetBrains Mono', monospace;
      font-variant-numeric: tabular-nums;
      font-size: 0.94rem;
      color: #f8fafc;

      em {
        font-style: normal;
        font-family: 'Inter', sans-serif;
        font-weight: 400;
        color: #94a3b8;
        font-size: 0.84rem;
      }
    }

    small {
      font-size: 0.78rem;
      color: #64748b;
    }
  }

  /* 7. SECTION 05 — 2-COLUMN HAIRLINE ACCORDION */
  .ob-faq-h2 {
    margin: 0 0 2rem;
    font-size: clamp(1.65rem, 3vw, 2.3rem);
    font-weight: 700;
    letter-spacing: -0.03em;
    color: #ffffff;
  }

  .ob-faq-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0 3rem;
    interpolate-size: allow-keywords;

    @media (min-width: 820px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .ob-faq {
    border-top: 1px solid rgba(255, 255, 255, 0.08);

    &:last-child {
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    }

    @media (min-width: 820px) {
      &:nth-last-child(2) {
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      }
    }

    summary {
      list-style: none;
      cursor: pointer;
      padding: 1.15rem 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      font-size: 0.92rem;
      font-weight: 600;
      color: #f8fafc;

      &::-webkit-details-marker { display: none; }

      &::after {
        content: '+';
        font-family: 'JetBrains Mono', monospace;
        font-size: 1.1rem;
        color: #94a3b8;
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
      padding-bottom: 1.15rem;

      p {
        margin: 0;
        font-size: 0.85rem;
        line-height: 1.62;
        color: #94a3b8;
      }
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ob-faq::details-content {
      transition-duration: 0.001ms !important;
    }
  }

  /* 8. FINAL CONVERSION HORIZON */
  .ob-horizon {
    padding: 5.2rem 0 4.6rem;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
    background:
      radial-gradient(ellipse 68% 62% at 50% 100%, rgba(245, 158, 11, 0.16), transparent 72%),
      #050608;

    &__inner {
      text-align: center;
      max-width: 680px;
    }

    h2 {
      margin: 0 0 0.7rem;
      font-size: clamp(1.75rem, 3.6vw, 2.75rem);
      font-weight: 700;
      letter-spacing: -0.03em;
      line-height: 1.1;
      color: #ffffff;
    }

    p {
      margin: 0 0 1.8rem;
      font-size: 0.94rem;
      color: #94a3b8;
    }
  }

  .ob-horizon-form {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    max-width: 560px;
    margin: 0 auto 1.1rem;

    @media (min-width: 620px) {
      flex-direction: row;
    }

    input {
      flex: 1;
      min-height: 44px;
      padding: 0 0.9rem;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(5, 6, 8, 0.85);
      color: #f8fafc;
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.8rem;

      &::placeholder { color: #64748b; }
      &:focus {
        outline: none;
        border-color: rgba(245, 158, 11, 0.65);
      }
    }
  }

  .ob-horizon-links {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 0.65rem;
    margin-bottom: 0.8rem;
    color: #475569;

    button {
      background: none;
      border: none;
      padding: 0;
      color: #cbd5e1;
      font-size: 0.8rem;
      font-weight: 500;
      cursor: pointer;

      &:hover { color: #f59e0b; }
    }
  }

  .ob-horizon-note {
    display: block;
    font-size: 0.72rem;
    color: #64748b;
  }

  /* MINIMAL ARCHITECTURAL FOOTER */
  .ob-footer {
    border-top: 1px solid rgba(255, 255, 255, 0.06);
    padding: 1.8rem 0 2.2rem;
    background: #050608;

    &__seo {
      display: flex;
      flex-wrap: wrap;
      gap: 0.6rem 1.4rem;
      padding-bottom: 1.25rem;
      margin-bottom: 1.25rem;
      border-bottom: 1px solid rgba(255, 255, 255, 0.06);

      a {
        color: #64748b;
        font-size: 0.76rem;
        text-decoration: none;

        &:hover { color: #f59e0b; }
      }
    }

    &__row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
    }

    &__meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.6rem 1.25rem;
      font-size: 0.76rem;
      color: #64748b;

      a,
      button {
        background: none;
        border: none;
        padding: 0;
        color: #94a3b8;
        font-size: 0.76rem;
        text-decoration: none;
        cursor: pointer;

        &:hover { color: #f59e0b; }
      }
    }
  }
</style>
