<script lang="ts">
  interface Props {
    open: boolean;
    initialSection?: 'privacy' | 'terms';
    onClose: () => void;
  }

  let { open, initialSection = 'privacy', onClose }: Props = $props();
  let tab = $state<'privacy' | 'terms'>('privacy');

  $effect(() => {
    if (open) tab = initialSection;
  });
</script>

{#if open}
  <div class="legal-backdrop" role="dialog" aria-modal="true" aria-label="Australian Privacy & Terms of Service">
    <div class="legal-modal">
      <header class="legal-modal__head">
        <div>
          <h3>AutoQuote AU — Australian Compliance &amp; Legal Notice</h3>
          <small>Auto Quote Service (ABN 45 652 310 793) · Melbourne, VIC · Privacy Act 1988 (Cth) &amp; Australian Consumer Law</small>
        </div>
        <button type="button" class="btn btn--sm" onclick={onClose}>Close ✕</button>
      </header>

      <div class="legal-tabs">
        <button
          type="button"
          class={tab === 'privacy' ? 'btn btn--sm btn--primary' : 'btn btn--sm'}
          onclick={() => (tab = 'privacy')}
        >
          Privacy Policy (APPs)
        </button>
        <button
          type="button"
          class={tab === 'terms' ? 'btn btn--sm btn--primary' : 'btn btn--sm'}
          onclick={() => (tab = 'terms')}
        >
          Terms of Service &amp; ACL / MVRICC
        </button>
      </div>

      <div class="legal-body">
        {#if tab === 'privacy'}
          <h4>1. Privacy Act 1988 (Cth) &amp; Australian Privacy Principles (APPs)</h4>
          <p>
            AutoQuote AU (operated by Auto Quote Service, ABN 45 652 310 793, Melbourne, VIC) adheres to the Australian Privacy Principles (APPs) under the <em>Privacy Act 1988 (Cth)</em>.
          </p>

          <h4>2. Local-First Client &amp; Vehicle Estimate Storage</h4>
          <p>
            All customer names, addresses, vehicle details, damage photos, and saved repair estimates created in the Estimator remain <strong>locally in your own browser storage</strong> on your device. Uploaded shop quote PDFs processed by the PDF Quote Auditor are parsed transiently in memory and are <strong>not stored permanently</strong> on our servers.
          </p>

          <h4>3. Server-Side Account &amp; Billing Records</h4>
          <p>
            Our servers store only the minimum data necessary to operate your SaaS subscription: account email, workshop/assessor name, optional ABN/phone, <code>scrypt</code> salted password hash, HMAC-SHA256 license metadata, rolling 7-day search quota counters, and Stripe payment session references. Payment card details are processed exclusively by Stripe (PCI-DSS Level 1) and never touch our servers.
          </p>

          <h4>4. Access, Correction &amp; Deletion Requests</h4>
          <p>
            You may request access to, correction of, or deletion of your account record at any time by contacting <strong>papica777@gmail.com</strong>. We never sell, rent, or broker user data to third parties or insurers.
          </p>
        {:else}
          <h4>1. Indicative Australian Market Benchmarks (ACL &amp; MVRICC)</h4>
          <p>
            AutoQuote AU provides real-time Australian market pricing benchmarks (sourced via the official eBay Australia API and catalogued AU crash-repair listings) alongside standard indicative collision labour times. Unless imported directly from an authorised dealership pricebook or OEM supplier API, displayed prices and labour hours are <strong>indicative assessment benchmarks only</strong> and do not constitute manufacturer-certified RRP or official OEM repair methodology. Assessors and repairers must verify final OEM RRP, safety/ADAS procedures, and insurer authorisation in accordance with the <em>Motor Vehicle Insurance and Repair Industry Code of Conduct (MVRICC)</em>.
          </p>

          <h4>2. Australian Consumer Law (ACL)</h4>
          <p>
            Nothing in these terms excludes, restricts, or modifies any consumer guarantee, right, or remedy conferred on you by the <em>Competition and Consumer Act 2010 (Cth)</em> (Australian Consumer Law) or any other applicable Australian legislation that cannot be lawfully excluded.
          </p>

          <h4>3. Licensing, Fair-Use Quotas &amp; Anti-Scraping</h4>
          <p>
            Subscriptions are billed in Australian Dollars (AUD) per 30-day access period and governed by rolling 7-day lookup quotas (TRIAL: 25/wk, STARTER: 150/wk, PRO: 400/wk, TEAM: 1,000/wk). Automated scraping, credential sharing outside licensed seats, or bulk catalog extraction is strictly prohibited and may result in immediate key revocation.
          </p>

          <h4>4. ATO Tax Invoice Responsibility</h4>
          <p>
            AutoQuote AU includes ATO Modulus-89 ABN checksum validation and 10% Australian GST accounting (Ex-GST and Inc-GST). Issuing compliant Tax Invoices under <em>A New Tax System (Goods and Services Tax) Act 1999 (Cth)</em> remains the responsibility of the GST-registered workshop or assessor.
          </p>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style lang="scss">
  .legal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 90;
    background: rgba(11, 17, 28, 0.72);
    backdrop-filter: blur(4px);
    display: grid;
    place-items: center;
    padding: 1.25rem;
  }

  .legal-modal {
    width: 100%;
    max-width: 680px;
    max-height: 85vh;
    background: #fff;
    border-radius: 12px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    color: #0f172a;

    &__head {
      padding: 1rem 1.2rem;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.75rem;

      h3 {
        font-size: 1rem;
        margin: 0;
      }

      small {
        font-size: 0.75rem;
        color: #64748b;
      }
    }
  }

  .legal-tabs {
    padding: 0.75rem 1.2rem;
    border-bottom: 1px solid #e2e8f0;
    display: flex;
    gap: 0.5rem;
  }

  .legal-body {
    padding: 1.1rem 1.25rem;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    font-size: 0.84rem;
    line-height: 1.55;
    color: #334155;

    h4 {
      font-size: 0.88rem;
      color: #0f172a;
      margin: 0.35rem 0 0;
    }

    p {
      margin: 0;
    }
  }
</style>
