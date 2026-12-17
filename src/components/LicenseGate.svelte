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
  import LegalComplianceModal from './LegalComplianceModal.svelte';

  export interface AuthSuccessPayload {
    licenseKey: string;
    sessionToken?: string;
    session: LicenseSession;
    user?: UserAccount | null;
    role?: UserRole;
  }

  interface Props {
    initialError?: string;
    initialTab?: AuthTab;
    initialRefCode?: string;
    onBackToHome?: () => void;
    onAuthenticated: (payload: AuthSuccessPayload) => void;
  }

  type AuthTab = 'trial' | 'key' | 'buy' | 'login';

  let {
    initialError = '',
    initialTab,
    initialRefCode = '',
    onBackToHome,
    onAuthenticated,
  }: Props = $props();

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

  function switchTab(next: AuthTab) {
    activeTab = next;
    errorMsg = '';
  }

  async function handleStartFreeTrial(e: Event) {
    e.preventDefault();
    if (trialFullName.trim().length < 2) {
      errorMsg = 'Enter your name (or estimator name) to start your free 2-Hour Trial.';
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trialEmail.trim())) {
      errorMsg = 'Enter a valid work email address.';
      return;
    }
    if (trialPassword.length < 8) {
      errorMsg = 'Choose a password of at least 8 characters.';
      return;
    }
    submitting = true;
    errorMsg = '';
    try {
      const cleanRef = trialResellerCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      const res = await registerAccountWithServer({
        fullName: trialFullName.trim(),
        companyName: trialCompany.trim() || undefined,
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
      errorMsg = 'Enter the AQAU-... license key issued by DigitalWorld AU.';
      return;
    }
    submitting = true;
    errorMsg = '';
    try {
      const result = await verifyLicenseWithServer(cleaned);
      if (result.valid) {
        setStoredLicenseKey(cleaned);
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
      if (lic && lic.valid) {
        onAuthenticated({
          licenseKey: res.licenseKey || '',
          sessionToken: res.sessionToken,
          session: lic,
          user: res.user || null,
          role: res.user?.role || 'USER',
        });
      } else if (res.user?.role === 'SUPERADMIN' || res.user?.role === 'RESELLER') {
        // Superadmin / Reseller can still enter management console even if key needs renewal
        onAuthenticated({
          licenseKey: res.licenseKey || '',
          sessionToken: res.sessionToken,
          session: lic || { valid: true, code: 'SESSION_ONLY', tier: res.user.role === 'SUPERADMIN' ? 'ADMIN' : 'TRIAL' },
          user: res.user,
          role: res.user.role,
        });
      } else {
        // User has a valid account whose trial/plan expired -> allow entry directly to Billing upgrade screen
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

<main class="gate-backdrop">
  <section class="gate-card" aria-label="AutoQuote AU Portal Access">
    <header class="gate-card__top">
      <div class="gate-brand">
        <div class="gate-brand__mark">AQ</div>
        <div>
          <h1 class="gate-brand__title">AutoQuote AU</h1>
          <p class="gate-brand__domain">autoquote.digitalworldau.com</p>
        </div>
      </div>
      <div class="gate-top-actions">
        {#if onBackToHome}
          <button type="button" class="gate-home-btn" onclick={onBackToHome}>
            ← Home
          </button>
        {/if}
        <span class="gate-badge">SaaS Portal</span>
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
        <h2 class="gate-heading">Start Your Free 2-Hour Trial (No Credit Card)</h2>
        <p class="gate-lead">
          Instant access to the full Australian workbench: <strong>88-sec yard photo drafts</strong>, <strong>1-click Capricorn/Pentana PDF audit</strong> (with pre-loaded Geely #300468A sample), <strong>6 AU insurer write-off rules</strong>, and <strong>Xero / MYOB AU CSV</strong>.
        </p>

        <form class="gate-form" onsubmit={handleStartFreeTrial}>
          <div class="gate-grid">
            <label class="gate-field">
              <span class="gate-field__label">Your Name *</span>
              <input
                class="gate-field__input"
                type="text"
                bind:value={trialFullName}
                placeholder="e.g. Mark Thompson"
                required
              />
            </label>
            <label class="gate-field">
              <span class="gate-field__label">Workshop / Assessing Business</span>
              <input
                class="gate-field__input"
                type="text"
                bind:value={trialCompany}
                placeholder="e.g. Dandenong Smash Repairs"
              />
            </label>
          </div>

          <div class="gate-grid">
            <label class="gate-field">
              <span class="gate-field__label">Work Email *</span>
              <input
                class="gate-field__input"
                type="email"
                bind:value={trialEmail}
                placeholder="estimator@workshop.com.au"
                required
              />
            </label>
            <label class="gate-field">
              <span class="gate-field__label">AU Mobile / Phone (for support)</span>
              <input
                class="gate-field__input"
                type="tel"
                bind:value={trialPhone}
                placeholder="04XX XXX XXX"
              />
            </label>
          </div>

          <div class="gate-grid">
            <label class="gate-field">
              <span class="gate-field__label">Create Password (8+ chars) *</span>
              <input
                class="gate-field__input"
                type="password"
                bind:value={trialPassword}
                placeholder="Min. 8 characters"
                minlength="8"
                required
              />
            </label>
            <label class="gate-field">
              <span class="gate-field__label">Partner / Referral Code (optional)</span>
              <input
                class="gate-field__input"
                type="text"
                bind:value={trialResellerCode}
                placeholder="e.g. JUSTIN or MELBOURNE"
              />
            </label>
          </div>

          {#if errorMsg}
            <div class="gate-error" role="alert">{errorMsg}</div>
          {/if}

          <button class="gate-submit" type="submit" disabled={submitting}>
            {submitting ? 'Setting up your workshop session...' : 'Start Instant Free 2-Hour Trial →'}
          </button>
        </form>
      {:else if activeTab === 'key'}
        <h2 class="gate-heading">Unlock AutoQuote AU with Your License Key</h2>
        <p class="gate-lead">
          Your <strong>AQAU-...</strong> license key is your account and direct link to DigitalWorld AU. Enter it once — this computer is remembered automatically and bound securely to your license.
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
            {submitting ? 'Verifying cryptographic license...' : 'Unlock AutoQuote AU Platform'}
          </button>
        </form>
      {:else if activeTab === 'buy'}
        <h2 class="gate-heading">Buy License Key via Stripe (AUD)</h2>
        <p class="gate-lead">
          Pay securely via <strong>Stripe (AUD)</strong> — your personal <strong>AQAU-...</strong> license key is generated and activated on this computer immediately upon payment (and extra 30-day purchases automatically stack onto your remaining days).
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
              <span class="gate-field__label">Email (Receipt &amp; Key) *</span>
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
              placeholder="e.g. JUSTIN-MELB"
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
                  <strong>{plan.tier} — A${(plan.priceAudCents / 100).toFixed(0)} AUD / 30 days</strong>
                  <div class="buy-tier-sub">
                    {plan.weeklyLimit} lookups/wk · {plan.maxSeats} PC{plan.maxSeats === 1 ? '' : 's'}{plan.tier === 'PRO' ? ' · Unlimited PDF Quote Auditor' : ''}
                  </div>
                </div>
                <span class="buy-tier-cta">{buyingTier === plan.tier ? 'Opening Stripe...' : 'Pay via Stripe →'}</span>
              </button>
            {/each}
          </div>
        </div>
      {:else}
        <h2 class="gate-heading">Manager &amp; Partner Sign In</h2>
        <p class="gate-lead">
          Sign in with your Manager or Authorised Partner account to issue keys, manage bound PCs, and view Stripe AUD revenue &amp; commissions.
        </p>

        <form class="gate-form" onsubmit={handleLogin}>
          <label class="gate-field">
            <span class="gate-field__label">Email Address</span>
            <input
              class="gate-field__input"
              type="email"
              required
              bind:value={loginEmail}
              placeholder="manager@digitalworldau.com"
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
            {submitting ? 'Signing in...' : 'Sign In to Manager Console'}
          </button>
        </form>
      {/if}
    </div>

    <footer class="gate-card__footer">
      <span>DigitalWorld AU · Melbourne VIC</span>
      <div style="display:flex;gap:0.75rem;align-items:center;">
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
</main>

<LegalComplianceModal
  open={legalOpen}
  initialSection={legalSection}
  onClose={() => (legalOpen = false)}
/>

<style lang="scss">
  .gate-backdrop {
    min-height: 100vh;
    display: grid;
    place-items: center;
    padding: 1.5rem;
    background:
      radial-gradient(circle at 18% 20%, rgba(185, 28, 28, 0.22), transparent 45%),
      radial-gradient(circle at 82% 80%, rgba(15, 118, 110, 0.18), transparent 45%),
      #0b111c;
  }

  .gate-card {
    width: 100%;
    max-width: 560px;
    background: #111a29;
    border: 1px solid rgba(255, 255, 255, 0.11);
    border-radius: 14px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
    color: #e2e8f0;
    overflow: hidden;

    &__top {
      padding: 1.15rem 1.4rem;
      background: #0d1420;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.75rem 1rem;
    }

    &__body {
      padding: 1.35rem 1.4rem;
      display: flex;
      flex-direction: column;
      gap: 0.9rem;
    }

    &__footer {
      padding: 0.85rem 1.4rem;
      background: #0d1420;
      border-top: 1px solid rgba(255, 255, 255, 0.07);
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.5rem;
      font-size: 0.74rem;
      color: #94a3b8;
    }
  }

  .gate-tabs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    background: #09101a;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }

  .gate-tab {
    padding: 0.72rem 0.5rem;
    border: none;
    background: transparent;
    color: #94a3b8;
    font-size: 0.8rem;
    font-weight: 700;
    border-bottom: 2px solid transparent;
    cursor: pointer;
    transition: color 120ms ease, background 120ms ease, border-color 120ms ease;

    &:hover {
      color: #f8fafc;
      background: rgba(255, 255, 255, 0.03);
    }

    &--active {
      color: #fff;
      background: rgba(185, 28, 28, 0.14);
      border-bottom-color: #ef4444;
    }
  }

  .gate-brand {
    display: flex;
    align-items: center;
    gap: 0.75rem;

    &__mark {
      width: 40px;
      height: 40px;
      border-radius: 8px;
      background: linear-gradient(135deg, #b91c1c, #ef4444);
      display: grid;
      place-items: center;
      font-weight: 800;
      font-size: 1rem;
      color: #fff;
    }

    &__title {
      font-size: 1.1rem;
      color: #fff;
      line-height: 1.15;
    }

    &__domain {
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.74rem;
      color: #94a3b8;
    }
  }

  .gate-top-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .gate-home-btn {
    padding: 0.28rem 0.65rem;
    border-radius: 6px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(255, 255, 255, 0.05);
    color: #cbd5e1;
    font-size: 0.74rem;
    font-weight: 700;
    cursor: pointer;
    transition: color 120ms ease, background 120ms ease, border-color 120ms ease;

    &:hover {
      color: #fff;
      background: rgba(255, 255, 255, 0.12);
      border-color: rgba(255, 255, 255, 0.45);
    }
  }

  .gate-badge {
    font-size: 0.72rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    padding: 0.25rem 0.6rem;
    border-radius: 999px;
    background: rgba(15, 118, 110, 0.2);
    border: 1px solid rgba(45, 212, 191, 0.35);
    color: #5eead4;
  }

  .gate-heading {
    font-size: 1.08rem;
    color: #fff;
  }

  .gate-lead {
    font-size: 0.84rem;
    color: #cbd5e1;
    line-height: 1.48;
  }

  .gate-form {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }

  .gate-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.7rem;

    @media (max-width: 520px) {
      grid-template-columns: 1fr;
    }
  }

  .gate-field {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;

    &__label {
      font-size: 0.71rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #94a3b8;
    }

    &__input {
      width: 100%;
      padding: 0.65rem 0.8rem;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: #0b111c;
      color: #f8fafc;
      font-size: 0.84rem;
      resize: vertical;

      &--mono {
        font-family: 'JetBrains Mono', monospace;
        font-size: 0.8rem;
      }

      &:focus {
        outline: none;
        border-color: #ef4444;
        box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.2);
      }
    }
  }

  .gate-error {
    padding: 0.65rem 0.85rem;
    border-radius: 8px;
    background: rgba(185, 28, 28, 0.2);
    border: 1px solid rgba(248, 113, 113, 0.45);
    color: #fecaca;
    font-size: 0.82rem;
    font-weight: 500;
  }

  .gate-submit {
    width: 100%;
    padding: 0.78rem 1rem;
    border: none;
    border-radius: 8px;
    background: linear-gradient(135deg, #b91c1c, #dc2626);
    color: #fff;
    font-weight: 700;
    font-size: 0.9rem;
    cursor: pointer;
    transition: opacity 140ms ease, transform 80ms ease;

    &:hover:not(:disabled) {
      opacity: 0.94;
    }

    &:disabled {
      opacity: 0.6;
      cursor: wait;
    }
  }

  .gate-link {
    background: none;
    border: none;
    padding: 0;
    color: #94a3b8;
    font-size: 0.74rem;
    text-decoration: underline;
    cursor: pointer;

    &:hover {
      color: #f8fafc;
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
    padding: 0.72rem 0.9rem;
    border-radius: 9px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: #0d1626;
    color: #f8fafc;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    cursor: pointer;
    transition: border-color 140ms ease, background 140ms ease;

    &:hover:not(:disabled) {
      border-color: #14b8a6;
      background: #132136;
    }

    &--featured {
      border-color: rgba(239, 68, 68, 0.65);
      background: rgba(185, 28, 28, 0.16);
    }

    &:disabled {
      opacity: 0.6;
      cursor: wait;
    }
  }

  .buy-tier-sub {
    font-size: 0.74rem;
    color: #94a3b8;
    margin-top: 0.15rem;
  }

  .buy-tier-cta {
    font-size: 0.78rem;
    font-weight: 700;
    color: #5eead4;
    white-space: nowrap;
  }
</style>
