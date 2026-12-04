<script lang="ts">
  import { onMount } from 'svelte';
  import {
    loginAccountWithServer,
    registerAccountWithServer,
    setStoredLicenseKey,
    setStoredSessionToken,
    verifyLicenseWithServer,
  } from '../lib/apiClient';
  import type { LicenseSession, UserAccount, UserRole } from '../lib/apiClient';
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
    onAuthenticated: (payload: AuthSuccessPayload) => void;
  }

  type AuthTab = 'key' | 'login' | 'register';

  let { initialError = '', onAuthenticated }: Props = $props();

  let activeTab = $state<AuthTab>('key');
  let submitting = $state(false);
  let errorMsg = $state('');
  let legalOpen = $state(false);
  let legalSection = $state<'privacy' | 'terms'>('privacy');

  // Tab 1: Direct License Key
  let licenseInput = $state('');

  // Tab 2: Email + Password Sign In
  let loginEmail = $state('');
  let loginPassword = $state('');

  // Tab 3: Self-Service Registration (auto-issues 2h TRIAL)
  let regFullName = $state('');
  let regEmail = $state('');
  let regPassword = $state('');
  let regCompany = $state('');
  let regAbn = $state('');
  let regPhone = $state('');
  let regResellerCode = $state('');

  $effect(() => {
    if (initialError) errorMsg = initialError;
  });

  function switchTab(next: AuthTab) {
    activeTab = next;
    errorMsg = '';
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

  async function handleRegister(e: Event) {
    e.preventDefault();
    if (!regFullName.trim() || !regEmail.trim() || regPassword.length < 8) {
      errorMsg = 'Enter your full name, valid email, and a password (at least 8 characters).';
      return;
    }
    submitting = true;
    errorMsg = '';
    try {
      const res = await registerAccountWithServer({
        fullName: regFullName.trim(),
        email: regEmail.trim(),
        password: regPassword,
        companyName: regCompany.trim(),
        abn: regAbn.trim(),
        phone: regPhone.trim(),
        resellerCode: regResellerCode.trim(),
      });
      if (!res.ok || !res.license) {
        errorMsg = res.error || 'Registration failed. Please check your details.';
        return;
      }
      if (res.sessionToken) setStoredSessionToken(res.sessionToken);
      if (res.licenseKey) setStoredLicenseKey(res.licenseKey);

      onAuthenticated({
        licenseKey: res.licenseKey || '',
        sessionToken: res.sessionToken,
        session: res.license,
        user: res.user || null,
        role: res.user?.role || 'USER',
      });
    } finally {
      submitting = false;
    }
  }

  onMount(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const urlKey = params.get('key');
    const urlRef = params.get('ref');
    const urlMode = params.get('mode');

    if (urlRef) {
      regResellerCode = urlRef.trim().toUpperCase();
      activeTab = 'register';
    }
    if (urlMode === 'login') {
      activeTab = 'login';
    } else if (urlMode === 'register') {
      activeTab = 'register';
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
      <span class="gate-badge">SaaS Portal</span>
    </header>

    <nav class="gate-tabs" aria-label="Authentication Mode">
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
        class:gate-tab--active={activeTab === 'login'}
        onclick={() => switchTab('login')}
      >
        Sign In
      </button>
      <button
        type="button"
        class="gate-tab"
        class:gate-tab--active={activeTab === 'register'}
        onclick={() => switchTab('register')}
      >
        Register (2h Trial)
      </button>
    </nav>

    <div class="gate-card__body">
      {#if activeTab === 'key'}
        <h2 class="gate-heading">Unlock with License Key</h2>
        <p class="gate-lead">
          Paste your <strong>AQAU-...</strong> preview or monthly workshop license key to unlock the live Australian OEM parts database (163 makes · 2,047 models · 7,348+ crash parts), eBay Australia live pricing, and A4 PDF engine.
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
      {:else if activeTab === 'login'}
        <h2 class="gate-heading">Assessor, Manager &amp; Partner Sign In</h2>
        <p class="gate-lead">
          Sign in with your registered email and password to access your active license, Stripe billing, or Manager / Partner dashboard.
        </p>

        <form class="gate-form" onsubmit={handleLogin}>
          <label class="gate-field">
            <span class="gate-field__label">Email Address</span>
            <input
              class="gate-field__input"
              type="email"
              required
              bind:value={loginEmail}
              placeholder="assessor@workshop.com.au"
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
            {submitting ? 'Signing in...' : 'Sign In to AutoQuote AU'}
          </button>
        </form>
      {:else}
        <h2 class="gate-heading">Create Assessor Account (Free 2h Trial)</h2>
        <p class="gate-lead">
          Instant registration automatically issues a protected 2-hour trial license (25 lookups) — upgrade anytime to Starter (A$149), Pro (A$249), or Team (A$449) via Stripe AUD.
        </p>

        <form class="gate-form" onsubmit={handleRegister}>
          <div class="gate-grid">
            <label class="gate-field">
              <span class="gate-field__label">Full Name *</span>
              <input
                class="gate-field__input"
                type="text"
                required
                bind:value={regFullName}
                placeholder="Justin Smith"
                autocomplete="name"
              />
            </label>

            <label class="gate-field">
              <span class="gate-field__label">Workshop / Company</span>
              <input
                class="gate-field__input"
                type="text"
                bind:value={regCompany}
                placeholder="Melbourne Assessing Pty Ltd"
              />
            </label>
          </div>

          <div class="gate-grid">
            <label class="gate-field">
              <span class="gate-field__label">Email Address *</span>
              <input
                class="gate-field__input"
                type="email"
                required
                bind:value={regEmail}
                placeholder="name@workshop.com.au"
                autocomplete="email"
              />
            </label>

            <label class="gate-field">
              <span class="gate-field__label">Password (min 8 chars) *</span>
              <input
                class="gate-field__input"
                type="password"
                required
                minlength="8"
                bind:value={regPassword}
                placeholder="Min 8 characters"
                autocomplete="new-password"
              />
            </label>
          </div>

          <div class="gate-grid">
            <label class="gate-field">
              <span class="gate-field__label">Phone (AU)</span>
              <input
                class="gate-field__input"
                type="tel"
                bind:value={regPhone}
                placeholder="+61 4XX XXX XXX"
              />
            </label>

            <label class="gate-field">
              <span class="gate-field__label">ABN (Optional)</span>
              <input
                class="gate-field__input gate-field__input--mono"
                type="text"
                bind:value={regAbn}
                placeholder="XX XXX XXX XXX"
              />
            </label>
          </div>

          <label class="gate-field">
            <span class="gate-field__label">Partner / Distributor Referral Code (Optional)</span>
            <input
              class="gate-field__input gate-field__input--mono"
              type="text"
              bind:value={regResellerCode}
              placeholder="e.g. JUSTIN-MELB"
            />
          </label>

          {#if errorMsg}
            <div class="gate-error" role="alert">{errorMsg}</div>
          {/if}

          <button class="gate-submit" type="submit" disabled={submitting}>
            {submitting ? 'Creating account & issuing trial key...' : 'Create Account & Start 2-Hour Trial'}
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
      gap: 1rem;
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
</style>
