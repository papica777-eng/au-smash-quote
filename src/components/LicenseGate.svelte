<script lang="ts">
  import { onMount } from 'svelte';
  import {
    createStripeCheckout,
    fetchSaasPlans,
    loginAccountWithServer,
    registerAccountWithServer,
    setStoredLicenseKey,
    setStoredSessionToken,
    verifyLicenseWithServer,
  } from '../lib/apiClient';
  import { trackAutoQuoteEvent } from '../lib/analytics';
  import type { LicenseSession, SaasPlan, UserAccount, UserRole } from '../lib/apiClient';
  import AqBrandMark from './AqBrandMark.svelte';
  import LegalComplianceModal from './LegalComplianceModal.svelte';

  export interface AuthSuccessPayload {
    licenseKey: string;
    sessionToken?: string;
    session: LicenseSession;
    user?: UserAccount | null;
    role?: UserRole;
  }

  type AuthTab = 'trial' | 'key' | 'buy' | 'login';

  interface Props {
    open?: boolean;
    initialError?: string;
    initialTab?: AuthTab;
    initialRefCode?: string;
    initialPrefill?: string;
    onBackToHome?: () => void;
    onAuthenticated: (payload: AuthSuccessPayload) => void;
  }

  let {
    open = false,
    initialError = '',
    initialTab,
    initialRefCode = '',
    initialPrefill = '',
    onBackToHome,
    onAuthenticated,
  }: Props = $props();

  let dialogEl = $state<HTMLDialogElement | null>(null);
  let pointerDownOnBackdrop = false;

  let activeTab = $state<AuthTab>('trial');
  let submitting = $state(false);
  let errorMsg = $state('');
  let legalOpen = $state(false);
  let legalSection = $state<'privacy' | 'terms'>('privacy');

  // Tab 0: Instant Free 2-Hour Trial Registration (No Credit Card)
  let trialFullName = $state('');
  let trialCompany = $state('');
  let trialPhone = $state('');
  let trialEmail = $state('');
  let trialPassword = $state('');
  let trialResellerCode = $state('');
  let showTrialPassword = $state(false);
  let showOptionalTrialFields = $state(false);

  // Tab 1: Direct License Key
  let licenseInput = $state('');

  // Tab 2: Direct Stripe AUD Checkout (Buy / Generate Key Instantly)
  let plans = $state<SaasPlan[]>([]);
  let stripeEnabled = $state(false);
  let buyEmail = $state('');
  let buyClientName = $state('');
  let buyResellerCode = $state('');
  let buyingTier = $state('');

  // Tab 3: Manager / Partner Sign In
  let loginEmail = $state('');
  let loginPassword = $state('');

  $effect(() => {
    if (initialError) errorMsg = initialError;
  });

  $effect(() => {
    if (open && initialTab) {
      activeTab = initialTab;
      errorMsg = initialError || '';
      const pf = (initialPrefill || '').trim();
      if (pf) {
        if (initialTab === 'key' || pf.toUpperCase().startsWith('AQAU-')) {
          licenseInput = pf;
        } else if (pf.includes('@')) {
          trialEmail = pf;
          buyEmail = pf;
          loginEmail = pf;
        }
      }
    }
  });

  $effect(() => {
    if (initialRefCode) {
      const cleanRef = initialRefCode.trim().toUpperCase();
      if (!buyResellerCode) buyResellerCode = cleanRef;
      if (!trialResellerCode) trialResellerCode = cleanRef;
    }
  });

  // Sync native top-layer <dialog> open state via showModal() / close()
  $effect(() => {
    const el = dialogEl;
    if (!el) return;
    if (open) {
      if (!el.open) {
        try {
          el.showModal();
        } catch {
          el.setAttribute('open', '');
        }
      }
    } else if (el.open) {
      el.close();
    }
  });

  function requestClose() {
    if (dialogEl?.open) {
      dialogEl.close();
    }
    onBackToHome?.();
  }

  function handleDialogClose() {
    if (open) {
      onBackToHome?.();
    }
  }

  // Safari fallback for closedby="any" backdrop clicks without false-closing on drag selection
  function handleDialogPointerDown(e: PointerEvent) {
    pointerDownOnBackdrop = e.target === dialogEl;
  }

  function handleDialogPointerUp(e: PointerEvent) {
    if (pointerDownOnBackdrop && e.target === dialogEl && !legalOpen) {
      requestClose();
    }
    pointerDownOnBackdrop = false;
  }

  function switchTab(next: AuthTab) {
    activeTab = next;
    errorMsg = '';
  }

  async function handleStartFreeTrial(e: Event) {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trialEmail.trim())) {
      errorMsg = 'Enter a valid work email address.';
      return;
    }
    if (trialPassword.length < 8) {
      errorMsg = 'Choose a password of at least 8 characters.';
      return;
    }
    const rawName = trialFullName.trim();
    if (rawName.length < 2) {
      errorMsg = 'Enter your name or workshop to start your free 2-Hour Trial.';
      return;
    }
    let parsedName = rawName;
    let parsedCompany = trialCompany.trim();
    if (!parsedCompany) {
      const sepMatch = rawName.split(/\s+(?:—|–|-|\/)\s+/);
      if (sepMatch.length >= 2 && sepMatch[0].trim().length >= 2) {
        parsedName = sepMatch[0].trim();
        parsedCompany = sepMatch.slice(1).join(' — ').trim();
      }
    }
    submitting = true;
    errorMsg = '';
    try {
      const cleanRef = trialResellerCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      const res = await registerAccountWithServer({
        fullName: parsedName,
        companyName: parsedCompany || undefined,
        phone: trialPhone.trim() || undefined,
        email: trialEmail.trim(),
        password: trialPassword,
        resellerCode: cleanRef || undefined,
      });
      if (!res.ok) {
        errorMsg = res.error || 'Could not start your 2-Hour Trial. If you already registered, sign in on the Sign In tab.';
        return;
      }
      if (res.sessionToken) setStoredSessionToken(res.sessionToken);
      if (res.licenseKey) setStoredLicenseKey(res.licenseKey);
      trackAutoQuoteEvent('autoquote_trial_started', {
        tier: 'TRIAL',
        valueAud: 0,
        partnerCode: cleanRef,
        licenseId: res.license?.id || '',
      });
      if (dialogEl?.open) dialogEl.close();
      onAuthenticated({
        licenseKey: res.licenseKey || '',
        sessionToken: res.sessionToken,
        session: res.license || {
          valid: true,
          tier: 'TRIAL',
          remainingSeconds: 7200,
          client: trialCompany.trim() || trialFullName.trim(),
        },
        user: res.user || null,
        role: res.user?.role || 'USER',
      });
    } finally {
      submitting = false;
    }
  }

  async function handleUnlockKey(e?: Event) {
    e?.preventDefault();
    const cleaned = licenseInput.trim();
    if (!cleaned) {
      errorMsg = 'Enter the AQAU-... license key issued by Auto Quote Service.';
      return;
    }
    submitting = true;
    errorMsg = '';
    try {
      const result = await verifyLicenseWithServer(cleaned);
      if (result.valid) {
        setStoredLicenseKey(cleaned);
        if (dialogEl?.open) dialogEl.close();
        onAuthenticated({
          licenseKey: cleaned,
          session: result,
          user: result.user || null,
          role: result.role || (result.tier === 'ADMIN' ? 'SUPERADMIN' : 'USER'),
        });
      } else {
        errorMsg = result.message || 'Invalid or expired license key.';
      }
    } finally {
      submitting = false;
    }
  }

  async function handleLogin(e: Event) {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) {
      errorMsg = 'Enter both your email address and password.';
      return;
    }
    submitting = true;
    errorMsg = '';
    try {
      const res = await loginAccountWithServer(loginEmail.trim(), loginPassword);
      if (!res.ok) {
        errorMsg = res.error || 'Invalid email or password.';
        return;
      }
      if (res.sessionToken) setStoredSessionToken(res.sessionToken);
      if (res.licenseKey) setStoredLicenseKey(res.licenseKey);

      const lic = res.license;
      if (dialogEl?.open) dialogEl.close();
      if (lic && lic.valid) {
        onAuthenticated({
          licenseKey: res.licenseKey || '',
          sessionToken: res.sessionToken,
          session: lic,
          user: res.user || null,
          role: res.user?.role || 'USER',
        });
      } else if (res.user?.role === 'SUPERADMIN' || res.user?.role === 'RESELLER') {
        onAuthenticated({
          licenseKey: res.licenseKey || '',
          sessionToken: res.sessionToken,
          session: lic || { valid: true, code: 'SESSION_ONLY', tier: res.user.role === 'SUPERADMIN' ? 'ADMIN' : 'TRIAL' },
          user: res.user,
          role: res.user.role,
        });
      } else {
        onAuthenticated({
          licenseKey: res.licenseKey || '',
          sessionToken: res.sessionToken,
          session: {
            valid: false,
            code: lic?.code || 'LICENSE_EXPIRED',
            message: lic?.message || 'Your license expired. Choose a monthly plan in Billing to reactivate.',
            tier: lic?.tier || 'TRIAL',
            remainingSeconds: 0,
            client: res.user?.fullName || res.user?.email || '',
          },
          user: res.user || null,
          role: res.user?.role || 'USER',
        });
      }
    } finally {
      submitting = false;
    }
  }

  async function handleBuyWithStripe(tier: string) {
    if (!buyClientName.trim() || !buyEmail.trim()) {
      errorMsg = 'Enter your Workshop / Assessor Name and Email so we can bind your new license key.';
      return;
    }
    buyingTier = tier;
    errorMsg = '';
    try {
      const cleanRef = buyResellerCode.trim().toUpperCase() || undefined;
      const res = await createStripeCheckout({
        tier,
        email: buyEmail.trim(),
        clientName: buyClientName.trim(),
        resellerCode: cleanRef,
      });
      trackAutoQuoteEvent('autoquote_checkout_started', {
        tier,
        partnerCode: cleanRef || '',
      });
      window.location.href = res.checkoutUrl;
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Unable to open Stripe Checkout.';
      buyingTier = '';
    }
  }

  onMount(async () => {
    try {
      const planRes = await fetchSaasPlans();
      plans = planRes.plans;
      stripeEnabled = planRes.stripeEnabled;
    } catch {
      // Non-fatal
    }

    if (initialRefCode) {
      const cleanRef = initialRefCode.trim().toUpperCase();
      buyResellerCode = cleanRef;
      trialResellerCode = cleanRef;
    }
    if (initialTab) {
      activeTab = initialTab;
    }

    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const urlKey = params.get('key');
    const urlRef = params.get('ref');
    const urlMode = params.get('mode');

    if (urlRef) {
      const cleanRef = urlRef.trim().toUpperCase();
      buyResellerCode = cleanRef;
      trialResellerCode = cleanRef;
      if (!initialTab && !urlMode) {
        activeTab = 'trial';
      }
    }
    if (urlMode === 'trial') {
      activeTab = 'trial';
    } else if (urlMode === 'login') {
      activeTab = 'login';
    } else if (urlMode === 'buy') {
      activeTab = 'buy';
    } else if (urlMode === 'key') {
      activeTab = 'key';
    }

    if (urlKey && urlKey.startsWith('AQAU-')) {
      activeTab = 'key';
      licenseInput = urlKey.trim();
      window.history.replaceState({}, '', window.location.pathname);
      void handleUnlockKey();
    }
  });
</script>

<dialog
  bind:this={dialogEl}
  class="gate-dialog"
  closedby="any"
  aria-labelledby="gate-dialog-title"
  onclose={handleDialogClose}
  onpointerdown={handleDialogPointerDown}
  onpointerup={handleDialogPointerUp}
>
  <section class="gate-card">
    <header class="gate-card__top">
      <div class="gate-brand" id="gate-dialog-title">
        <AqBrandMark size={30} subtitle="AUTOQUOTESERVICE.COM.AU · AU-MEL / SYD EDGE" />
      </div>
      <div class="gate-top-actions">
        <span class="gate-status"><span class="gate-status__dot"></span>AU-MEL / SYD</span>
        <button
          type="button"
          class="gate-close-btn"
          aria-label="Close portal dialog"
          onclick={requestClose}
        >
          ✕
        </button>
      </div>
    </header>

    <nav class="gate-tabs" aria-label="Authentication Mode">
      <button
        type="button"
        class="gate-tab"
        class:gate-tab--active={activeTab === 'trial'}
        onclick={() => switchTab('trial')}
      >
        Free 2-Hr Trial
      </button>
      <button
        type="button"
        class="gate-tab"
        class:gate-tab--active={activeTab === 'key'}
        onclick={() => switchTab('key')}
      >
        License Key
      </button>
      <button
        type="button"
        class="gate-tab"
        class:gate-tab--active={activeTab === 'buy'}
        onclick={() => switchTab('buy')}
      >
        Buy Plan (AUD)
      </button>
      <button
        type="button"
        class="gate-tab"
        class:gate-tab--active={activeTab === 'login'}
        onclick={() => switchTab('login')}
      >
        Sign In
      </button>
    </nav>

    <div class="gate-card__body">
      {#if activeTab === 'trial'}
        <h3 class="gate-heading">Launch Your Free 2-Hour Trial (No Card)</h3>
        <p class="gate-lead">
          Instant access to the full Australian collision engine: <strong>88-sec yard photo drafts</strong>, <strong>1-click Capricorn/Pentana PDF audit</strong> (pre-loaded Geely #300468A sample), <strong>6 AU insurer write-off rules</strong>, and <strong>Xero / MYOB AU CSV</strong>.
        </p>

        <form class="gate-form" onsubmit={handleStartFreeTrial} aria-label="Free 2-Hour Trial Registration">
          <div class="gate-field">
            <label class="gate-field__label" for="trial-work-email">Work Email *</label>
            <input
              id="trial-work-email"
              name="email"
              class="gate-field__input"
              type="email"
              bind:value={trialEmail}
              oninput={() => { if (errorMsg) errorMsg = ''; }}
              placeholder="estimator@workshop.com.au"
              autocomplete="username"
              spellcheck="false"
              enterkeyhint="next"
              required
            />
          </div>

          <div class="gate-field">
            <div class="gate-field__row">
              <label class="gate-field__label" for="trial-new-password">Create Password (8+ chars) *</label>
              <button
                type="button"
                class="gate-pass-toggle"
                aria-pressed={showTrialPassword}
                aria-label={showTrialPassword ? 'Hide password' : 'Show password'}
                onclick={() => (showTrialPassword = !showTrialPassword)}
              >
                {showTrialPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            <input
              id="trial-new-password"
              name="new-password"
              class="gate-field__input"
              type={showTrialPassword ? 'text' : 'password'}
              bind:value={trialPassword}
              oninput={() => { if (errorMsg) errorMsg = ''; }}
              placeholder="Min. 8 characters"
              autocomplete="new-password"
              enterkeyhint="next"
              minlength="8"
              required
            />
          </div>

          <div class="gate-field">
            <label class="gate-field__label" for="trial-name-workshop">Your Name / Workshop *</label>
            <input
              id="trial-name-workshop"
              name="name"
              class="gate-field__input"
              type="text"
              bind:value={trialFullName}
              oninput={() => { if (errorMsg) errorMsg = ''; }}
              placeholder="e.g. Mark Thompson — Dandenong Smash"
              autocomplete="name"
              enterkeyhint="done"
              required
            />
          </div>

          <div class="gate-opt-bar">
            <button
              type="button"
              class="gate-opt-toggle"
              aria-expanded={showOptionalTrialFields}
              aria-controls="gate-trial-optional"
              onclick={() => (showOptionalTrialFields = !showOptionalTrialFields)}
            >
              {showOptionalTrialFields ? '− Hide optional phone or partner code' : '+ Add optional phone or partner code'}
            </button>
            {#if trialResellerCode.trim() && !showOptionalTrialFields}
              <span class="gate-ref-applied">✓ Partner code: {trialResellerCode.trim().toUpperCase()}</span>
            {/if}
          </div>

          {#if showOptionalTrialFields}
            <div class="gate-grid" id="gate-trial-optional">
              <div class="gate-field">
                <label class="gate-field__label" for="trial-au-phone">AU Mobile (Optional)</label>
                <input
                  id="trial-au-phone"
                  name="phone"
                  class="gate-field__input"
                  type="tel"
                  bind:value={trialPhone}
                  placeholder="04XX XXX XXX"
                  autocomplete="tel"
                />
              </div>
              <div class="gate-field">
                <label class="gate-field__label" for="trial-partner-code">Partner / Referral Code</label>
                <input
                  id="trial-partner-code"
                  name="partner_code"
                  class="gate-field__input gate-field__input--mono"
                  type="text"
                  bind:value={trialResellerCode}
                  placeholder="e.g. MELBOURNE"
                  autocorrect="off"
                  autocapitalize="characters"
                  spellcheck="false"
                />
              </div>
            </div>
          {/if}

          {#if errorMsg}
            <div class="gate-error" role="alert">{errorMsg}</div>
          {/if}

          <button class="gate-submit" type="submit" disabled={submitting}>
            {submitting ? 'Setting up workshop session...' : 'Launch Free 2-Hour Trial →'}
          </button>
        </form>
      {:else if activeTab === 'key'}
        <h3 class="gate-heading">Unlock Workbench with License Key</h3>
        <p class="gate-lead">
          Enter your <strong>AQAU-...</strong> license key once — this workstation is bound securely and remembered automatically on next visit.
        </p>

        <form class="gate-form" onsubmit={handleUnlockKey}>
          <label class="gate-field">
            <span class="gate-field__label">License Key (AQAU-...)</span>
            <textarea
              class="gate-field__input gate-field__input--mono"
              rows="3"
              bind:value={licenseInput}
              placeholder="Paste your AQAU-... license key here"
              spellcheck="false"
              autocomplete="off"
            ></textarea>
          </label>

          {#if errorMsg}
            <div class="gate-error" role="alert">{errorMsg}</div>
          {/if}

          <button class="gate-submit" type="submit" disabled={submitting}>
            {submitting ? 'Securing workshop session...' : 'Unlock AutoQuote AU Workbench →'}
          </button>
        </form>
      {:else if activeTab === 'buy'}
        <h3 class="gate-heading">Activate Monthly AUD License (Stripe)</h3>
        <p class="gate-lead">
          Instant Stripe AUD checkout — your personal <strong>AQAU-...</strong> key activates immediately on this PC, and extra 30-day blocks stack automatically onto your remaining days.
        </p>

        <div class="gate-form">
          <div class="gate-grid">
            <label class="gate-field">
              <span class="gate-field__label">Assessor / Workshop Name *</span>
              <input
                class="gate-field__input"
                type="text"
                bind:value={buyClientName}
                placeholder="Melbourne Smash Assessing"
              />
            </label>
            <label class="gate-field">
              <span class="gate-field__label">Email (Tax Receipt &amp; Key) *</span>
              <input
                class="gate-field__input"
                type="email"
                bind:value={buyEmail}
                placeholder="assessor@workshop.com.au"
              />
            </label>
          </div>

          <label class="gate-field">
            <span class="gate-field__label">Partner / Distributor Code (Optional)</span>
            <input
              class="gate-field__input gate-field__input--mono"
              type="text"
              bind:value={buyResellerCode}
              placeholder="e.g. JUSTIN"
            />
          </label>

          {#if errorMsg}
            <div class="gate-error" role="alert">{errorMsg}</div>
          {/if}

          <div class="buy-tier-list">
            {#each plans as plan (plan.tier)}
              <button
                type="button"
                class="buy-tier-btn"
                class:buy-tier-btn--featured={plan.tier === 'PRO'}
                disabled={!stripeEnabled || Boolean(buyingTier)}
                onclick={() => handleBuyWithStripe(plan.tier)}
              >
                <div>
                  <strong>{plan.tier} · A${(plan.priceAudCents / 100).toFixed(0)} AUD Inc-GST / 30 days</strong>
                  <div class="buy-tier-sub">
                    {plan.weeklyLimit} lookups/wk · {plan.maxSeats} PC{plan.maxSeats === 1 ? '' : 's'}{plan.tier === 'PRO' ? ' · Unlimited Capricorn PDF Auditor' : ''}
                  </div>
                </div>
                <span class="buy-tier-cta">{buyingTier === plan.tier ? 'Opening Stripe...' : 'Stripe →'}</span>
              </button>
            {/each}
          </div>
        </div>
      {:else}
        <h3 class="gate-heading">Workshop, Assessor &amp; Partner Sign In</h3>
        <p class="gate-lead">
          Sign in to resume your active collision workbench, manage bound workshop PCs, or access your Partner / Manager Console.
        </p>

        <form class="gate-form" onsubmit={handleLogin}>
          <label class="gate-field">
            <span class="gate-field__label">Email Address</span>
            <input
              class="gate-field__input"
              type="email"
              required
              bind:value={loginEmail}
              placeholder="estimator@workshop.com.au"
              autocomplete="email"
            />
          </label>

          <label class="gate-field">
            <span class="gate-field__label">Password</span>
            <input
              class="gate-field__input"
              type="password"
              required
              bind:value={loginPassword}
              placeholder="••••••••"
              autocomplete="current-password"
            />
          </label>

          {#if errorMsg}
            <div class="gate-error" role="alert">{errorMsg}</div>
          {/if}

          <button class="gate-submit" type="submit" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign In to AutoQuote AU →'}
          </button>
        </form>
      {/if}
    </div>

    <footer class="gate-card__footer">
      <span>Auto Quote Service · DigitalWorld AU (ABN 45 652 310 793) · Melbourne VIC · +61 423 269 586</span>
      <div class="gate-footer-links">
        <button
          type="button"
          class="gate-link"
          onclick={() => {
            legalSection = 'privacy';
            legalOpen = true;
          }}
        >
          Privacy (APPs)
        </button>
        <button
          type="button"
          class="gate-link"
          onclick={() => {
            legalSection = 'terms';
            legalOpen = true;
          }}
        >
          Terms &amp; ACL
        </button>
      </div>
    </footer>
  </section>

  <!-- Rendered inside the top-layer dialog so Privacy / ACL overlay stacks cleanly above -->
  <LegalComplianceModal
    open={legalOpen}
    initialSection={legalSection}
    onClose={() => (legalOpen = false)}
  />
</dialog>

<style lang="scss">
  /* Modern Web Guidance: Native top-layer <dialog> with smooth entry/exit & scroll containment */
  .gate-dialog {
    margin: auto;
    padding: 0;
    border: none;
    background: transparent;
    width: min(560px, calc(100vw - 2rem));
    max-width: 100%;
    max-height: calc(100dvh - 2rem);
    overflow: visible;
    color: #f8fafc;

    /* Exit state (closed) */
    opacity: 0;
    transform: translateY(10px) scale(0.98);
    transition-property: opacity, transform, display, overlay;
    transition-duration: 0.22s;
    transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
    transition-behavior: allow-discrete;

    &:modal {
      overscroll-behavior: contain;
    }

    &[open] {
      opacity: 1;
      transform: translateY(0) scale(1);

      @starting-style {
        opacity: 0;
        transform: translateY(10px) scale(0.98);
      }
    }

    &::backdrop {
      background: rgba(3, 5, 9, 0.78);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      overflow: hidden;
      overscroll-behavior: contain;
      opacity: 0;
      transition-property: opacity, display, overlay;
      transition-duration: 0.22s;
      transition-timing-function: ease;
      transition-behavior: allow-discrete;
    }

    &[open]::backdrop {
      opacity: 1;

      @starting-style {
        opacity: 0;
      }
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .gate-dialog,
    .gate-dialog::backdrop {
      transition-duration: 0.001ms !important;
      transform: none !important;
    }
  }

  .gate-card {
    width: 100%;
    max-height: calc(100dvh - 2rem);
    display: flex;
    flex-direction: column;
    background: #0c1017;
    border: 1px solid rgba(255, 255, 255, 0.11);
    border-radius: 14px;
    box-shadow:
      0 32px 80px rgba(0, 0, 0, 0.72),
      0 0 0 1px rgba(245, 166, 35, 0.08);
    color: #e2e8f0;
    overflow: hidden;

    &__top {
      padding: 1.05rem 1.35rem;
      background: #070a0f;
      border-bottom: 1px solid rgba(255, 255, 255, 0.07);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem 1rem;
    }

    &__body {
      padding: 1.35rem 1.35rem 1.4rem;
      display: flex;
      flex-direction: column;
      gap: 0.9rem;
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    &__footer {
      padding: 0.85rem 1.35rem;
      background: #070a0f;
      border-top: 1px solid rgba(255, 255, 255, 0.07);
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.5rem;
      font-size: 0.73rem;
      color: #64748b;
    }
  }

  .gate-footer-links {
    display: flex;
    gap: 0.85rem;
    align-items: center;
  }

  .gate-tabs {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    background: #090d14;
    border-bottom: 1px solid rgba(255, 255, 255, 0.07);

    @media (max-width: 520px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .gate-tab {
    padding: 0.76rem 0.5rem;
    border: none;
    background: transparent;
    color: #94a3b8;
    font-size: 0.78rem;
    font-weight: 600;
    border-bottom: 2px solid transparent;
    cursor: pointer;
    transition: color 130ms ease, background 130ms ease, border-color 130ms ease;

    &:hover {
      color: #f8fafc;
      background: rgba(255, 255, 255, 0.025);
    }

    &--active {
      color: #f8fafc;
      background: rgba(245, 166, 35, 0.08);
      border-bottom-color: #f5a623;
    }
  }

  .gate-brand {
    display: flex;
    align-items: center;
    gap: 0.72rem;

    &__logo {
      flex-shrink: 0;
    }

    &__title {
      font-family: 'Space Grotesk', 'Inter', sans-serif;
      font-size: 1.02rem;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: #f8fafc;
      line-height: 1.1;
      margin: 0;
    }

    &__domain {
      margin: 0.14rem 0 0;
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.64rem;
      letter-spacing: 0.06em;
      color: #64748b;
    }
  }

  .gate-top-actions {
    display: flex;
    align-items: center;
    gap: 0.55rem;
  }

  .gate-status {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.24rem 0.55rem;
    border-radius: 6px;
    background: rgba(16, 185, 129, 0.09);
    border: 1px solid rgba(16, 185, 129, 0.28);
    color: #34d399;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.66rem;
    font-weight: 600;

    &__dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: #10b981;
      box-shadow: 0 0 6px #10b981;
    }
  }

  .gate-close-btn {
    width: 30px;
    height: 30px;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    background: rgba(255, 255, 255, 0.03);
    color: #94a3b8;
    font-size: 0.85rem;
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: color 130ms ease, background 130ms ease, border-color 130ms ease;

    &:hover {
      color: #f8fafc;
      background: rgba(255, 255, 255, 0.09);
      border-color: rgba(255, 255, 255, 0.25);
    }
  }

  .gate-heading {
    margin: 0;
    font-family: 'Space Grotesk', 'Inter', sans-serif;
    font-size: 1.08rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #f8fafc;
  }

  .gate-lead {
    margin: 0;
    font-size: 0.83rem;
    color: #94a3b8;
    line-height: 1.52;

    strong {
      color: #e2e8f0;
      font-weight: 600;
    }
  }

  .gate-form {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }

  .gate-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.72rem;

    @media (max-width: 520px) {
      grid-template-columns: 1fr;
    }
  }

  .gate-field {
    display: flex;
    flex-direction: column;
    gap: 0.32rem;

    &__row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }

    &__label {
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.67rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #94a3b8;
    }

    &__input {
      width: 100%;
      min-height: 44px;
      padding: 0.64rem 0.78rem;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.11);
      background: #06080c;
      color: #f8fafc;
      font-size: 1rem;
      resize: vertical;
      transition: border-color 130ms ease, box-shadow 130ms ease;

      &::placeholder {
        color: #475569;
      }

      &:focus {
        outline: none;
        border-color: rgba(245, 166, 35, 0.65);
        box-shadow: 0 0 0 3px rgba(245, 166, 35, 0.12);
      }

      &--mono {
        font-family: 'JetBrains Mono', monospace;
        font-size: 0.9rem;
      }
    }
  }

  .gate-pass-toggle {
    background: none;
    border: none;
    padding: 0 2px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    font-weight: 600;
    color: #94a3b8;
    cursor: pointer;

    &:hover {
      color: #f8fafc;
    }
  }

  .gate-opt-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .gate-opt-toggle {
    background: none;
    border: none;
    padding: 2px 0;
    font-size: 0.77rem;
    font-weight: 600;
    color: #94a3b8;
    cursor: pointer;
    text-align: left;

    &:hover {
      color: #f5a623;
    }
  }

  .gate-ref-applied {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.7rem;
    font-weight: 600;
    color: #10b981;
  }

  .gate-error {
    padding: 0.68rem 0.85rem;
    border-radius: 8px;
    background: rgba(239, 68, 68, 0.1);
    border: 1px solid rgba(239, 68, 68, 0.32);
    color: #fca5a5;
    font-size: 0.8rem;
    line-height: 1.45;
  }

  .gate-submit {
    margin-top: 0.15rem;
    width: 100%;
    padding: 0.82rem 1.15rem;
    border-radius: 8px;
    border: none;
    background: #f5a623;
    color: #06080c;
    font-size: 0.88rem;
    font-weight: 800;
    letter-spacing: -0.01em;
    cursor: pointer;
    transition: background 130ms ease, transform 130ms ease, opacity 130ms ease;

    &:hover:not(:disabled) {
      background: #fbbf24;
      transform: translateY(-1px);
    }

    &:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
  }

  .buy-tier-list {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .buy-tier-btn {
    width: 100%;
    text-align: left;
    padding: 0.82rem 0.95rem;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.09);
    background: #06080c;
    color: #f8fafc;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    cursor: pointer;
    transition: border-color 140ms ease, background 140ms ease;

    &:hover:not(:disabled) {
      border-color: rgba(245, 166, 35, 0.48);
      background: rgba(245, 166, 35, 0.04);
    }

    &--featured {
      border-color: rgba(245, 166, 35, 0.45);
      background: rgba(245, 166, 35, 0.06);
    }

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    strong {
      font-size: 0.86rem;
      font-weight: 700;
      color: #f8fafc;
    }
  }

  .buy-tier-sub {
    font-size: 0.74rem;
    color: #94a3b8;
    margin-top: 0.18rem;
  }

  .buy-tier-cta {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.74rem;
    font-weight: 700;
    color: #f5a623;
    white-space: nowrap;
  }

  .gate-link {
    background: none;
    border: none;
    padding: 0;
    color: #94a3b8;
    font-size: 0.73rem;
    font-weight: 600;
    cursor: pointer;

    &:hover {
      color: #f5a623;
    }
  }
</style>
