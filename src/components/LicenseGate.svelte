<script lang="ts">
  import { onMount } from 'svelte';
  import {
    setStoredLicenseKey,
    verifyLicenseWithServer,
  } from '../lib/apiClient';
  import type { LicenseSession } from '../lib/apiClient';

  interface Props {
    initialError?: string;
    onAuthenticated: (key: string, session: LicenseSession) => void;
  }

  let { initialError = '', onAuthenticated }: Props = $props();

  let licenseInput = $state('');
  let submitting = $state(false);
  let errorMsg = $state('');

  $effect(() => {
    if (initialError) errorMsg = initialError;
  });

  async function handleUnlock(e?: Event) {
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
        onAuthenticated(cleaned, result);
      } else {
        errorMsg = result.message || 'Invalid or expired license key.';
      }
    } finally {
      submitting = false;
    }
  }

  onMount(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const urlKey = params.get('key');
    if (urlKey && urlKey.startsWith('AQAU-')) {
      licenseInput = urlKey.trim();
      // Remove key from visible URL bar immediately after reading
      window.history.replaceState({}, '', window.location.pathname);
      void handleUnlock();
    }
  });
</script>

<main class="gate-backdrop">
  <section class="gate-card" aria-label="AutoQuote AU License Login">
    <header class="gate-card__top">
      <div class="gate-brand">
        <div class="gate-brand__mark">AQ</div>
        <div>
          <h1 class="gate-brand__title">AutoQuote AU</h1>
          <p class="gate-brand__domain">autoquote.digitalworldau.com</p>
        </div>
      </div>
      <span class="gate-badge">Licensed Access</span>
    </header>

    <div class="gate-card__body">
      <h2 class="gate-heading">Australian Smash Repairs Assessor Portal</h2>
      <p class="gate-lead">
        Enter your time-limited preview or workshop license key to unlock the live Australian OEM parts database (163 makes · 2,047 models · 7,300+ crash parts), eBay Australia live pricing, and A4 PDF estimating engine.
      </p>

      <form class="gate-form" onsubmit={handleUnlock}>
        <label class="gate-field">
          <span class="gate-field__label">License Key (AQAU-...)</span>
          <textarea
            class="gate-field__input"
            rows="3"
            bind:value={licenseInput}
            placeholder="Paste your AQAU-... license key here"
            spellcheck="false"
            autocomplete="off"
          ></textarea>
        </label>

        {#if errorMsg}
          <div class="gate-error" role="alert">
            {errorMsg}
          </div>
        {/if}

        <button class="gate-submit" type="submit" disabled={submitting}>
          {submitting ? 'Verifying cryptographic license...' : 'Unlock AutoQuote AU Platform'}
        </button>
      </form>
    </div>

    <footer class="gate-card__footer">
      <span>DigitalWorld AU · Melbourne VIC</span>
      <span>HMAC-SHA256 Time-Limited Access</span>
    </footer>
  </section>
</main>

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
    max-width: 520px;
    background: #111a29;
    border: 1px solid rgba(255, 255, 255, 0.11);
    border-radius: 14px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
    color: #e2e8f0;
    overflow: hidden;

    &__top {
      padding: 1.2rem 1.4rem;
      background: #0d1420;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
    }

    &__body {
      padding: 1.5rem 1.4rem;
      display: flex;
      flex-direction: column;
      gap: 1rem;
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
    font-size: 1.15rem;
    color: #fff;
  }

  .gate-lead {
    font-size: 0.86rem;
    color: #cbd5e1;
    line-height: 1.5;
  }

  .gate-form {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .gate-field {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;

    &__label {
      font-size: 0.74rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #94a3b8;
    }

    &__input {
      width: 100%;
      padding: 0.75rem 0.85rem;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: #0b111c;
      color: #f8fafc;
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.82rem;
      resize: vertical;

      &:focus {
        outline: none;
        border-color: #ef4444;
        box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.2);
      }
    }
  }

  .gate-error {
    padding: 0.68rem 0.85rem;
    border-radius: 8px;
    background: rgba(185, 28, 28, 0.2);
    border: 1px solid rgba(248, 113, 113, 0.45);
    color: #fecaca;
    font-size: 0.82rem;
    font-weight: 500;
  }

  .gate-submit {
    width: 100%;
    padding: 0.8rem 1rem;
    border: none;
    border-radius: 8px;
    background: linear-gradient(135deg, #b91c1c, #dc2626);
    color: #fff;
    font-weight: 700;
    font-size: 0.92rem;
    transition: opacity 140ms ease, transform 80ms ease;

    &:hover:not(:disabled) {
      opacity: 0.94;
    }

    &:disabled {
      opacity: 0.6;
      cursor: wait;
    }
  }
</style>
