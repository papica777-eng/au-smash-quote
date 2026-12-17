<script lang="ts">
  import { onMount } from 'svelte';
  import {
    createStripeCheckout,
    fetchSaasPlans,
    formatRemainingCountdown,
    getStoredLicenseKey,
    stackTopUpKeyWithServer,
  } from '../lib/apiClient';
  import type { LicenseSession, SaasPlan, UserAccount, UserRole } from '../lib/apiClient';
  import { trackAutoQuoteEvent } from '../lib/analytics';
  import { formatAud } from '../lib/wasmEngine';

  interface Props {
    licenseSession: LicenseSession;
    remainingSeconds: number;
    user: UserAccount | null;
    role: UserRole;
    onRefreshSession: () => Promise<void>;
    onToast: (msg: string) => void;
  }

  let { licenseSession, remainingSeconds, user, role, onRefreshSession, onToast }: Props = $props();

  let loadingPlans = $state(true);
  let stripeEnabled = $state(false);
  let plans = $state<SaasPlan[]>([]);
  let checkoutTier = $state('');
  let billingEmail = $state('');
  let billingClient = $state('');
  let partnerCode = $state('');
  let topUpKeyInput = $state('');
  let stackingKey = $state(false);
  let errorMsg = $state('');

  const storedKey = $derived(getStoredLicenseKey());
  const remainingDaysDisplay = $derived(
    remainingSeconds > 0 ? (remainingSeconds / 86400).toFixed(1) : '0.0'
  );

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
      const cleanRef = partnerCode.trim().toUpperCase() || undefined;
      const res = await createStripeCheckout({
        tier,
        email: billingEmail.trim() || undefined,
        clientName: billingClient.trim() || undefined,
        resellerCode: cleanRef,
        existingLicenseId:
          licenseSession.id && licenseSession.tier !== 'ADMIN' ? licenseSession.id : undefined,
      });
      trackAutoQuoteEvent('autoquote_checkout_started', {
        tier,
        partnerCode: cleanRef || '',
      });
      window.location.href = res.checkoutUrl;
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Unable to start Stripe checkout.';
      checkoutTier = '';
    }
  }

  async function handleStackTopUpKey(e: Event) {
    e.preventDefault();
    const clean = topUpKeyInput.trim();
    if (!clean.startsWith('AQAU-')) {
      errorMsg = 'Paste a valid AQAU-... top-up key to stack its days onto your active license.';
      return;
    }
    stackingKey = true;
    errorMsg = '';
    try {
      const res = await stackTopUpKeyWithServer(clean);
      if (!res.ok) {
        errorMsg = res.error || 'Could not stack this license key.';
        return;
      }
      topUpKeyInput = '';
      await onRefreshSession();
      onToast(
        `Stacked +${res.addedDays} days (${res.redeemedTier}) onto your license! New balance: ${res.remainingDays} days remaining.`
      );
    } finally {
      stackingKey = false;
    }
  }

  async function copyMyKey() {
    if (!storedKey) return;
    try {
      await navigator.clipboard.writeText(storedKey);
      onToast('Copied your personal AQAU license key');
    } catch {
      onToast('License key ready to copy');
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
          <span class="meta-label">Accumulated Balance</span>
          <strong class="mono" style="color:#0f766e;">
            {licenseSession.valid
              ? `${remainingDaysDisplay} days (${formatRemainingCountdown(remainingSeconds)})`
              : 'Expired — Buy / Stack Below'}
          </strong>
        </div>
        <div>
          <span class="meta-label">Bound Computers (HWID)</span>
          <strong class="mono">
            {licenseSession.boundDevices ?? 1} / {licenseSession.maxSeats ? licenseSession.maxSeats : '∞'} PCs
          </strong>
        </div>
      </div>

      {#if storedKey}
        <div class="my-key-bar">
          <div>
            <span class="meta-label">Your Saved License Key (Remembered on This PC)</span>
            <code class="mono" style="font-size:0.74rem;color:#0f172a;word-break:break-all;">{storedKey}</code>
          </div>
          <button type="button" class="btn btn--sm" onclick={copyMyKey}>Copy My Key</button>
        </div>
      {/if}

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

  <!-- Stack / Top-Up License Key & Accumulated Days Ledger -->
  {#if licenseSession.tier !== 'ADMIN'}
    <div class="card">
      <div class="card__header">
        <div class="card__title">Stack / Redeem Top-Up Key (+Days Added to Your Balance)</div>
        <span class="pill--oem">Zero Lost Days</span>
      </div>
      <div class="card__body">
        <p style="margin:0 0 0.7rem;font-size:0.82rem;color:#475569;">
          Have another <strong>AQAU-...</strong> key or purchased an extra 30-day renewal? Paste it below to <strong>stack all remaining days</strong> directly onto your active license key (and automatically upgrade your tier if higher).
        </p>
        <form class="stack-form" onsubmit={handleStackTopUpKey}>
          <input
            class="field__input field__input--mono"
            type="text"
            bind:value={topUpKeyInput}
            placeholder="Paste AQAU-... top-up license key to stack +days onto your account"
          />
          <button type="submit" class="btn btn--teal" disabled={stackingKey}>
            {stackingKey ? 'Stacking Days...' : '+ Stack Key & Add Days'}
          </button>
        </form>

        {#if licenseSession.creditHistory && licenseSession.creditHistory.length > 0}
          <div class="data-table-wrap" style="margin-top:0.85rem;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Source</th>
                  <th>Added Time</th>
                  <th>Tier After</th>
                  <th>New Expiry</th>
                </tr>
              </thead>
              <tbody>
                {#each licenseSession.creditHistory as entry (entry.id)}
                  <tr>
                    <td style="font-size:0.78rem;">{new Date(entry.created_at).toLocaleDateString('en-AU')}</td>
                    <td class="mono" style="font-size:0.76rem;">
                      {entry.source_type === 'stripe_checkout' ? 'Stripe AUD Checkout' : 'Stacked License Key'} ({entry.source_ref})
                    </td>
                    <td class="mono" style="color:#15803d;font-weight:700;">
                      +{Number((entry.added_hours / 24).toFixed(1))} days
                    </td>
                    <td><span class="pill--oem">{entry.tier_after}</span></td>
                    <td class="mono" style="font-size:0.76rem;">{new Date(entry.new_expires_at).toLocaleDateString('en-AU')}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {/if}
      </div>
    </div>
  {/if}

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
                {:else if licenseSession.tier !== 'ADMIN' && licenseSession.valid}
                  Stack +30 Days ({plan.tier}) — {formatAud(plan.priceAudCents)}
                {:else}
                  Buy {plan.tier} (30 Days) — {formatAud(plan.priceAudCents)} AUD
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

  .my-key-bar {
    margin-bottom: 0.9rem;
    padding: 0.65rem 0.85rem;
    border-radius: 8px;
    background: #f8fafc;
    border: 1px solid #dbe2ea;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .stack-form {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.6rem;

    @media (max-width: 680px) {
      grid-template-columns: 1fr;
    }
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
