<script lang="ts">
  import { onMount } from 'svelte';
  import {
    createStripeCheckout,
    fetchSaasPlans,
    formatRemainingCountdown,
  } from '../lib/apiClient';
  import type { LicenseSession, SaasPlan, UserAccount, UserRole } from '../lib/apiClient';
  import { formatAud } from '../lib/wasmEngine';

  interface Props {
    licenseSession: LicenseSession;
    remainingSeconds: number;
    user: UserAccount | null;
    role: UserRole;
    onToast: (msg: string) => void;
  }

  let { licenseSession, remainingSeconds, user, role, onToast }: Props = $props();

  let loadingPlans = $state(true);
  let stripeEnabled = $state(false);
  let plans = $state<SaasPlan[]>([]);
  let checkoutTier = $state('');
  let billingEmail = $state('');
  let billingClient = $state('');
  let partnerCode = $state('');
  let errorMsg = $state('');

  $effect(() => {
    if (user?.email && !billingEmail) billingEmail = user.email;
    if ((user?.companyName || user?.fullName || licenseSession.client) && !billingClient) {
      billingClient = user?.companyName || user?.fullName || licenseSession.client || '';
    }
    if (user?.resellerCode && !partnerCode) partnerCode = user.resellerCode;
  });

  const weeklyLimit = $derived(Number(licenseSession.weeklyLimit || 0));
  const weeklyUsed = $derived(Number(licenseSession.weeklyUsed || 0));
  const quotaPct = $derived(
    weeklyLimit > 0 ? Math.min(100, Math.round((weeklyUsed / weeklyLimit) * 100)) : 0
  );

  const referralUrl = $derived(
    user?.ownResellerCode
      ? `https://autoquote.digitalworldau.com/?ref=${encodeURIComponent(user.ownResellerCode)}`
      : ''
  );

  async function handleCheckout(tier: string) {
    checkoutTier = tier;
    errorMsg = '';
    try {
      const res = await createStripeCheckout({
        tier,
        email: billingEmail.trim() || undefined,
        clientName: billingClient.trim() || undefined,
        resellerCode: partnerCode.trim().toUpperCase() || undefined,
      });
      window.location.href = res.checkoutUrl;
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Unable to start Stripe checkout.';
      checkoutTier = '';
    }
  }

  async function copyReferral() {
    if (!referralUrl) return;
    try {
      await navigator.clipboard.writeText(referralUrl);
      onToast(`Copied partner referral link (${user?.ownResellerCode})`);
    } catch {
      onToast(referralUrl);
    }
  }

  onMount(async () => {
    try {
      const data = await fetchSaasPlans();
      stripeEnabled = data.stripeEnabled;
      plans = data.plans;
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Failed to load plans.';
    } finally {
      loadingPlans = false;
    }
  });
</script>

<section class="billing-wrap">
  <!-- Current License & Quota Card -->
  <div class="card">
    <div class="card__header">
      <div class="card__title">
        <span>Active Subscription &amp; Weekly Lookup Allowance</span>
        <span class={licenseSession.valid ? 'pill--emerald' : 'pill--crimson'}>
          {licenseSession.tier || 'TRIAL'} {licenseSession.valid ? 'ACTIVE' : 'EXPIRED'}
        </span>
      </div>
      <span class="pill--stock">Role: {role}</span>
    </div>

    <div class="card__body">
      <div class="billing-meta">
        <div>
          <span class="meta-label">Licensed To</span>
          <strong>{licenseSession.client || user?.fullName || 'Guest Key'}</strong>
        </div>
        <div>
          <span class="meta-label">License ID</span>
          <strong class="mono">{licenseSession.id || 'N/A'}</strong>
        </div>
        <div>
          <span class="meta-label">Time Remaining</span>
          <strong class="mono">
            {licenseSession.valid ? formatRemainingCountdown(remainingSeconds) : 'Expired — Upgrade Below'}
          </strong>
        </div>
        <div>
          <span class="meta-label">Max Results / Query</span>
          <strong class="mono">{licenseSession.maxResultsPerQuery ?? 25} items</strong>
        </div>
      </div>

      {#if weeklyLimit > 0}
        <div class="quota-box">
          <div class="quota-box__top">
            <span>Rolling 7-Day Parts Lookup Quota</span>
            <strong class="mono">{weeklyUsed} / {weeklyLimit} used ({Math.max(0, weeklyLimit - weeklyUsed)} remaining)</strong>
          </div>
          <div class="quota-bar">
            <div
              class="quota-bar__fill"
              class:quota-bar__fill--warn={quotaPct >= 80}
              style={`width:${quotaPct}%`}
            ></div>
          </div>
        </div>
      {:else}
        <div class="quota-unlimited">
          Unlimited Australian Master DB &amp; Live eBay AU lookups active on this license tier.
        </div>
      {/if}

      {#if referralUrl}
        <div class="partner-banner">
          <div>
            <strong>Authorised Australian Distributor Link (25% Recurring Commission)</strong>
            <div class="mono partner-banner__url">{referralUrl}</div>
          </div>
          <button type="button" class="btn btn--sm btn--teal" onclick={copyReferral}>
            Copy Referral Link
          </button>
        </div>
      {/if}
    </div>
  </div>

  <!-- Checkout Attribution Details -->
  <div class="card">
    <div class="card__header">
      <div class="card__title">Choose or Upgrade Your Monthly AUD License (Instant Key Issuance)</div>
      <span class={stripeEnabled ? 'pill--emerald' : 'pill--aftermarket'}>
        {stripeEnabled ? 'Stripe Live Checkout (AUD)' : 'Stripe Checkout Pending Config'}
      </span>
    </div>

    <div class="card__body">
      <div class="checkout-fields">
        <label class="field">
          <span class="field__label">Receipt &amp; License Email</span>
          <input
            class="field__input"
            type="email"
            bind:value={billingEmail}
            placeholder="assessor@workshop.com.au"
          />
        </label>
        <label class="field">
          <span class="field__label">Workshop / Assessor Name on License</span>
          <input
            class="field__input"
            type="text"
            bind:value={billingClient}
            placeholder="Melbourne Smash Assessing Pty Ltd"
          />
        </label>
        <label class="field">
          <span class="field__label">Partner / Reseller Code (Optional)</span>
          <input
            class="field__input field__input--mono"
            type="text"
            bind:value={partnerCode}
            placeholder="e.g. JUSTIN-MELB"
          />
        </label>
      </div>

      {#if errorMsg}
        <div class="billing-error" role="alert">{errorMsg}</div>
      {/if}

      {#if loadingPlans}
        <p style="color:#64748b;font-size:0.86rem;">Loading Australian subscription tiers...</p>
      {:else}
        <div class="plan-grid">
          {#each plans as plan (plan.tier)}
            <article class="plan-card" class:plan-card--featured={plan.tier === 'PRO'}>
              <div class="plan-card__head">
                <div>
                  <div class="plan-card__tier">{plan.tier}</div>
                  <h3 class="plan-card__label">{plan.label}</h3>
                </div>
                {#if plan.tier === 'PRO'}
                  <span class="pill--crimson">Most Popular</span>
                {/if}
              </div>

              <div class="plan-card__price">
                <span class="plan-card__amount">{formatAud(plan.priceAudCents)}</span>
                <span class="plan-card__period">AUD / 30 days</span>
              </div>

              <div class="plan-card__caps">
                <span><strong>{plan.weeklyLimit}</strong> lookups / week</span>
                <span><strong>{plan.maxResultsPerQuery}</strong> results / query</span>
                <span><strong>{plan.maxSeats}</strong> {plan.maxSeats === 1 ? 'seat' : 'seats'}</span>
              </div>

              <ul class="plan-card__features">
                {#each plan.features as feat (feat)}
                  <li>{feat}</li>
                {/each}
              </ul>

              <button
                type="button"
                class={plan.tier === 'PRO' ? 'btn btn--primary plan-card__cta' : 'btn btn--teal plan-card__cta'}
                disabled={!stripeEnabled || Boolean(checkoutTier)}
                onclick={() => handleCheckout(plan.tier)}
              >
                {#if checkoutTier === plan.tier}
                  Redirecting to Stripe Checkout...
                {:else if licenseSession.tier === plan.tier && licenseSession.valid}
                  Renew {plan.tier} (+30 Days)
                {:else}
                  Activate {plan.tier} — {formatAud(plan.priceAudCents)} AUD
                {/if}
              </button>
            </article>
          {/each}
        </div>
      {/if}
    </div>
  </div>
</section>

<style lang="scss">
  .billing-wrap {
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
  }

  .billing-meta {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.85rem;
    margin-bottom: 1rem;

    @media (max-width: 780px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .meta-label {
    display: block;
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #64748b;
    margin-bottom: 0.2rem;
  }

  .mono {
    font-family: 'JetBrains Mono', monospace;
  }

  .quota-box {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 0.8rem 0.95rem;

    &__top {
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.5rem;
      font-size: 0.82rem;
      margin-bottom: 0.45rem;
    }
  }

  .quota-bar {
    height: 10px;
    border-radius: 999px;
    background: #e2e8f0;
    overflow: hidden;

    &__fill {
      height: 100%;
      background: linear-gradient(90deg, #0f766e, #14b8a6);
      transition: width 220ms ease;

      &--warn {
        background: linear-gradient(90deg, #b91c1c, #ef4444);
      }
    }
  }

  .quota-unlimited {
    padding: 0.65rem 0.85rem;
    border-radius: 8px;
    background: #ecfdf5;
    border: 1px solid #a7f3d0;
    color: #065f46;
    font-size: 0.83rem;
    font-weight: 600;
  }

  .partner-banner {
    margin-top: 0.9rem;
    padding: 0.8rem 0.95rem;
    border-radius: 8px;
    background: #f0fdfa;
    border: 1px solid #99f6e4;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem;
    font-size: 0.82rem;

    &__url {
      color: #0f766e;
      font-size: 0.78rem;
      margin-top: 0.2rem;
      word-break: break-all;
    }
  }

  .checkout-fields {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.85rem;
    margin-bottom: 1.15rem;

    @media (max-width: 860px) {
      grid-template-columns: 1fr;
    }
  }

  .billing-error {
    margin-bottom: 1rem;
    padding: 0.65rem 0.85rem;
    border-radius: 8px;
    background: #fef2f2;
    border: 1px solid #fecaca;
    color: #b91c1c;
    font-size: 0.83rem;
    font-weight: 600;
  }

  .plan-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1rem;

    @media (max-width: 960px) {
      grid-template-columns: 1fr;
    }
  }

  .plan-card {
    border: 1px solid #dbe2ea;
    border-radius: 10px;
    background: #fff;
    padding: 1.15rem;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;

    &--featured {
      border-color: rgba(185, 28, 28, 0.5);
      box-shadow: 0 10px 26px rgba(185, 28, 28, 0.08);
      background: linear-gradient(180deg, #fff 0%, #fff9f9 100%);
    }

    &__head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 0.5rem;
    }

    &__tier {
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.72rem;
      font-weight: 800;
      color: #b91c1c;
      letter-spacing: 0.06em;
    }

    &__label {
      font-size: 1rem;
      color: #0f172a;
      margin-top: 0.1rem;
    }

    &__price {
      display: flex;
      align-items: baseline;
      gap: 0.45rem;
    }

    &__amount {
      font-family: 'JetBrains Mono', monospace;
      font-size: 1.65rem;
      font-weight: 800;
      color: #0f172a;
    }

    &__period {
      font-size: 0.78rem;
      color: #64748b;
    }

    &__caps {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
      font-size: 0.75rem;
      color: #334155;
      padding: 0.45rem 0.6rem;
      border-radius: 6px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
    }

    &__features {
      margin: 0;
      padding-left: 1.1rem;
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
      font-size: 0.81rem;
      color: #334155;
      flex: 1;
    }

    &__cta {
      width: 100%;
      padding: 0.62rem 0.9rem;
    }
  }
</style>
