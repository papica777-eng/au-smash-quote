<script lang="ts">
  import { onMount } from 'svelte';
  import {
    fetchAdminOverview,
    issueAdminLicense,
    resetAdminLicenseDevices,
    updateAdminLicense,
    updateAdminUser,
  } from '../lib/apiClient';
  import type {
    AdminLicenseRow,
    AdminOverviewData,
    AdminUserRow,
    IssuedLicenseResponse,
    UserRole,
  } from '../lib/apiClient';
  import { formatAud } from '../lib/wasmEngine';

  interface Props {
    onToast: (msg: string) => void;
  }

  let { onToast }: Props = $props();

  let loading = $state(true);
  let errorMsg = $state('');
  let overview = $state<AdminOverviewData | null>(null);
  let activeSection = $state<'licenses' | 'users' | 'payments' | 'feedback'>('licenses');
  let searchFilter = $state('');

  // Key generator form state
  let genClient = $state('');
  let genTier = $state('TRIAL');
  let genHours = $state(2);
  let genWeeklyLimit = $state(25);
  let genResellerCode = $state('');
  let genFirstLogin = $state(true);
  let issuing = $state(false);
  let lastIssued = $state<IssuedLicenseResponse | null>(null);

  const isSuperAdmin = $derived(overview?.role === 'SUPERADMIN');

  const filteredLicenses = $derived(
    (overview?.licenses || []).filter((l) => {
      const q = searchFilter.trim().toLowerCase();
      if (!q) return true;
      return (
        l.id.toLowerCase().includes(q) ||
        l.client.toLowerCase().includes(q) ||
        l.tier.toLowerCase().includes(q) ||
        (l.reseller_code || '').toLowerCase().includes(q)
      );
    })
  );

  const activeLicenseCount = $derived(
    (overview?.licenses || []).filter(
      (l) => !l.revoked && Date.parse(l.expires_at) > Date.now()
    ).length
  );

  async function refreshOverview() {
    loading = true;
    errorMsg = '';
    try {
      const data = await fetchAdminOverview();
      overview = data;
      if (data.role === 'RESELLER') {
        genTier = 'TRIAL';
        genHours = 2;
        genWeeklyLimit = 25;
        genResellerCode = data.ownResellerCode;
      }
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Failed to load management overview.';
    } finally {
      loading = false;
    }
  }

  function onTierChange(nextTier: string) {
    genTier = nextTier;
    const plan = overview?.plans?.[nextTier];
    if (plan) {
      genHours = plan.durationHours;
      genWeeklyLimit = plan.weeklyLimit;
      genFirstLogin = nextTier !== 'ADMIN';
    }
  }

  async function handleIssueKey(e: Event) {
    e.preventDefault();
    if (!genClient.trim()) {
      onToast('Enter a client or workshop name first.');
      return;
    }
    issuing = true;
    try {
      const res = await issueAdminLicense({
        client: genClient.trim(),
        tier: isSuperAdmin ? genTier : 'TRIAL',
        hours: isSuperAdmin ? Number(genHours) : 2,
        weeklyLimit: isSuperAdmin ? Number(genWeeklyLimit) : 25,
        activateOnFirstLogin: genFirstLogin,
        resellerCode: genResellerCode.trim().toUpperCase(),
      });
      lastIssued = res;
      genClient = '';
      onToast(`Issued ${res.tier} key ${res.id} for ${res.client}`);
      await refreshOverview();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Key generation failed.');
    } finally {
      issuing = false;
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`Copied ${label}`);
    } catch {
      onToast(`Ready to copy: ${label}`);
    }
  }

  function formatDurationLabel(hours: number): string {
    if (hours >= 48 && hours % 24 === 0) return `${hours / 24} days`;
    return `${hours}h`;
  }

  function buildWhatsAppInvite(lic: IssuedLicenseResponse): string {
    const directLink = `https://autoquoteservice.com.au/?key=${encodeURIComponent(lic.key)}`;
    const limitLabel = lic.weeklyLimit > 0 ? `${lic.weeklyLimit} lookups/week` : 'Unlimited lookups';
    const durLabel = formatDurationLabel(lic.hours);
    if (lic.tier === 'PARTNER_7D') {
      return [
        `Hi ${lic.client}, here is your FREE 7-day AutoQuote AU Partner Pilot access (full PRO features unlocked):`,
        `1-Click Portal Link: ${directLink}`,
        `Allowance: 7-day timer starts on first login · ${limitLabel} · Unlimited Capricorn PDF Audit, Not-At-Fault Granular R&R & AFCA Court Pack`,
        `License Key: ${lic.key}`,
        `Test it on real jobs and click "Pilot Feedback" in the top bar anytime to tell us what to improve.`,
      ].join('\n');
    }
    return [
      `Hi ${lic.client}, here is your AutoQuote AU (${lic.tier}) access:`,
      `1-Click Portal Link: ${directLink}`,
      `Allowance: ${lic.activateOnFirstLogin ? `${durLabel} timer starts automatically on your first login` : `${durLabel} valid`} · ${limitLabel}`,
      `License Key: ${lic.key}`,
    ].join('\n');
  }

  async function handleLicenseUpdate(
    lic: AdminLicenseRow,
    patch: { tier?: string; weeklyLimit?: number; revoked?: boolean; extendHours?: number }
  ) {
    try {
      await updateAdminLicense({ id: lic.id, ...patch });
      onToast(`Updated license ${lic.id}`);
      await refreshOverview();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.');
    }
  }

  async function handleResetDevices(lic: AdminLicenseRow) {
    try {
      const r = await resetAdminLicenseDevices(lic.id);
      onToast(`Reset ${r.cleared} bound PC(s) for ${lic.id}`);
      await refreshOverview();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Device reset failed.');
    }
  }

  async function handleUserUpdate(
    u: AdminUserRow,
    patch: { role?: UserRole; status?: 'active' | 'suspended'; ownResellerCode?: string }
  ) {
    try {
      await updateAdminUser({ userId: u.id, ...patch });
      onToast(`Updated user ${u.email}`);
      await refreshOverview();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'User update failed.');
    }
  }

  function formatShortDate(iso: string): string {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-AU', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  onMount(() => {
    void refreshOverview();
  });
</script>

<section class="admin-wrap">
  <div class="admin-header">
    <div>
      <h2 style="font-size:1.05rem;">
        {isSuperAdmin ? 'Superadmin Manager Console' : 'Authorised Australian Partner / Reseller Portal'}
      </h2>
      <small style="color:#64748b;">
        {#if isSuperAdmin}
          Full RBAC control over registered users, multi-tier license keys, weekly lookup quotas, revocations, and Stripe AUD revenue.
        {:else}
          Partner Code: <strong class="mono">{overview?.ownResellerCode || 'PENDING'}</strong> · Issue 14-day trial keys and track your 25% recurring AUD commissions.
        {/if}
      </small>
    </div>
    <button type="button" class="btn btn--sm" onclick={refreshOverview} disabled={loading}>
      {loading ? 'Refreshing...' : 'Refresh Live Data'}
    </button>
  </div>

  {#if errorMsg}
    <div class="admin-error" role="alert">{errorMsg}</div>
  {:else if overview}
    <!-- KPI Strip -->
    <div class="kpi-strip">
      <div class="kpi-box">
        <span class="kpi-box__label">Registered Users</span>
        <span class="kpi-box__val">{overview.users.length}</span>
      </div>
      <div class="kpi-box">
        <span class="kpi-box__label">Active Licenses</span>
        <span class="kpi-box__val">{activeLicenseCount} / {overview.licenses.length}</span>
      </div>
      <div class="kpi-box kpi-box--highlight">
        <span class="kpi-box__label">Paid Revenue (AUD)</span>
        <span class="kpi-box__val">{formatAud(overview.revenueAudCents)}</span>
      </div>
      <div class="kpi-box">
        <span class="kpi-box__label">Partner Comm. ({Math.round(overview.commissionRate * 100)}%)</span>
        <span class="kpi-box__val">{formatAud(overview.resellerCommissionAudCents)}</span>
      </div>
      <div class="kpi-box">
        <span class="kpi-box__label">AU Master DB</span>
        <span class="kpi-box__val">{overview.masterDb.partsCount.toLocaleString()} parts</span>
      </div>
    </div>

    <!-- 1-Click License Key Generator -->
    <div class="card">
      <div class="card__header">
        <div class="card__title">1-Click Multi-Tier License Key Generator</div>
        <span class="pill--oem">HMAC-SHA256 Signed</span>
      </div>
      <div class="card__body">
        <form class="gen-form" onsubmit={handleIssueKey}>
          <label class="field">
            <span class="field__label">Client / Workshop Name *</span>
            <input
              class="field__input"
              type="text"
              required
              bind:value={genClient}
              placeholder="e.g. Pakenham Smash Repairs"
            />
          </label>

          <label class="field">
            <span class="field__label">License Tier</span>
            <select
              class="field__select"
              value={genTier}
              disabled={!isSuperAdmin}
              onchange={(e) => onTierChange((e.currentTarget as HTMLSelectElement).value)}
            >
              <option value="TRIAL">TRIAL (14d Free · 25/wk)</option>
              {#if isSuperAdmin}
                <option value="PARTNER_7D">PARTNER_7D (7d Free Pilot · 400/wk · Full PRO)</option>
                <option value="STARTER">STARTER (A$299 · 150/wk · 1 PC)</option>
                <option value="PRO">PRO (A$449 · 400/wk · 2 PCs)</option>
                <option value="TEAM">TEAM (A$799 · 1,000/wk · 5 PCs)</option>
                <option value="ADMIN">ADMIN (Unlimited)</option>
              {/if}
            </select>
          </label>

          <label class="field">
            <span class="field__label">Duration (Hours)</span>
            <input
              class="field__input field__input--mono"
              type="number"
              min="1"
              max="8760"
              disabled={!isSuperAdmin}
              bind:value={genHours}
            />
          </label>

          <label class="field">
            <span class="field__label">Weekly Limit (0 = Unlim)</span>
            <input
              class="field__input field__input--mono"
              type="number"
              min="0"
              max="10000"
              disabled={!isSuperAdmin}
              bind:value={genWeeklyLimit}
            />
          </label>

          <label class="field">
            <span class="field__label">Partner / Reseller Code</span>
            <input
              class="field__input field__input--mono"
              type="text"
              disabled={!isSuperAdmin}
              bind:value={genResellerCode}
              placeholder="e.g. JUSTIN-MELB"
            />
          </label>

          <div class="gen-form__actions">
            {#if genTier !== 'ADMIN'}
              <label class="checkbox-label">
                <input type="checkbox" bind:checked={genFirstLogin} />
                <span>Start timer on first login</span>
              </label>
            {/if}
            <button type="submit" class="btn btn--primary" disabled={issuing}>
              {issuing ? 'Signing Key...' : '+ Issue Signed Key'}
            </button>
          </div>
        </form>

        {#if lastIssued}
          <div class="issued-box">
            <div class="issued-box__head">
              <strong>Issued: {lastIssued.id} ({lastIssued.tier}) — {lastIssued.client}</strong>
              <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                <button
                  type="button"
                  class="btn btn--sm"
                  onclick={() => lastIssued && copyText(lastIssued.key, 'License Key')}
                >
                  Copy Key
                </button>
                <button
                  type="button"
                  class="btn btn--sm"
                  onclick={() =>
                    lastIssued &&
                    copyText(
                      `https://autoquoteservice.com.au/?key=${encodeURIComponent(lastIssued.key)}`,
                      '1-Click Portal Link'
                    )}
                >
                  Copy 1-Click Link
                </button>
                <button
                  type="button"
                  class="btn btn--sm btn--teal"
                  onclick={() => lastIssued && copyText(buildWhatsAppInvite(lastIssued), 'WhatsApp Invite')}
                >
                  Copy WhatsApp Invite
                </button>
              </div>
            </div>
            <code class="issued-box__key">{lastIssued.key}</code>
          </div>
        {/if}
      </div>
    </div>

    <!-- Section Switcher -->
    <div class="section-tabs">
      <button
        type="button"
        class={activeSection === 'licenses' ? 'btn btn--sm btn--primary' : 'btn btn--sm'}
        onclick={() => (activeSection = 'licenses')}
      >
        Licenses ({overview.licenses.length})
      </button>
      <button
        type="button"
        class={activeSection === 'users' ? 'btn btn--sm btn--primary' : 'btn btn--sm'}
        onclick={() => (activeSection = 'users')}
      >
        Users &amp; Roles ({overview.users.length})
      </button>
      <button
        type="button"
        class={activeSection === 'payments' ? 'btn btn--sm btn--primary' : 'btn btn--sm'}
        onclick={() => (activeSection = 'payments')}
      >
        Stripe Payments &amp; Commissions ({overview.payments.length})
      </button>
      {#if isSuperAdmin}
        <button
          type="button"
          class={activeSection === 'feedback' ? 'btn btn--sm btn--primary' : 'btn btn--sm'}
          onclick={() => (activeSection = 'feedback')}
        >
          Partner Feedback ({overview.feedback?.length || 0})
        </button>
      {/if}
    </div>

    {#if activeSection === 'licenses'}
      <div class="card">
        <div class="card__header">
          <div class="card__title">Issued License Keys &amp; Rolling Weekly Limits</div>
          <input
            class="field__input"
            style="max-width:260px;"
            type="search"
            bind:value={searchFilter}
            placeholder="Filter by client, ID, tier, partner..."
          />
        </div>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>License ID &amp; Client</th>
                <th>Tier</th>
                <th>Weekly Usage / Limit</th>
                <th>Bound PCs</th>
                <th>Status &amp; Expiry</th>
                <th>Partner Code</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {#each filteredLicenses as lic (lic.id)}
                <tr>
                  <td>
                    <div class="mono" style="font-weight:700;font-size:0.78rem;">{lic.id}</div>
                    <div style="color:#475569;font-size:0.8rem;">{lic.client}</div>
                  </td>
                  <td>
                    {#if isSuperAdmin}
                      <select
                        class="inline-select"
                        value={lic.tier}
                        onchange={(e) =>
                          handleLicenseUpdate(lic, {
                            tier: (e.currentTarget as HTMLSelectElement).value,
                          })}
                      >
                        <option value="TRIAL">TRIAL</option>
                        <option value="PARTNER_7D">PARTNER_7D</option>
                        <option value="STARTER">STARTER</option>
                        <option value="PRO">PRO</option>
                        <option value="TEAM">TEAM</option>
                        <option value="ADMIN">ADMIN</option>
                      </select>
                    {:else}
                      <span class="pill--stock">{lic.tier}</span>
                    {/if}
                  </td>
                  <td class="mono">
                    {#if isSuperAdmin}
                      <div style="display:flex;align-items:center;gap:0.35rem;">
                        <span>{lic.weekly_used} /</span>
                        <input
                          class="inline-num"
                          type="number"
                          min="0"
                          value={lic.weekly_limit}
                          onchange={(e) =>
                            handleLicenseUpdate(lic, {
                              weeklyLimit: Number((e.currentTarget as HTMLInputElement).value),
                            })}
                        />
                      </div>
                    {:else}
                      {lic.weekly_used} / {lic.weekly_limit || '∞'}
                    {/if}
                  </td>
                  <td class="mono">
                    {lic.bound_devices ?? 0} / {lic.max_seats ? lic.max_seats : '∞'}
                  </td>
                  <td>
                    {#if lic.revoked}
                      <span class="pill--crimson">Revoked</span>
                    {:else if lic.duration_seconds > 0 && !lic.activated_at}
                      <span class="pill--aftermarket">Waiting 1st Login ({formatDurationLabel(Math.round(lic.duration_seconds / 3600))})</span>
                    {:else if Date.parse(lic.expires_at) <= Date.now()}
                      <span class="pill--crimson">Expired</span>
                    {:else}
                      <span class="pill--emerald">Active</span>
                    {/if}
                    <div style="font-size:0.72rem;color:#64748b;margin-top:0.15rem;">
                      Exp: {formatShortDate(lic.expires_at)}
                    </div>
                  </td>
                  <td class="mono">{lic.reseller_code || '—'}</td>
                  <td>
                    <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
                      {#if lic.license_key}
                        <button
                          type="button"
                          class="btn btn--sm"
                          onclick={() => copyText(lic.license_key, lic.id)}
                        >
                          Copy Key
                        </button>
                      {/if}
                      {#if isSuperAdmin}
                        <button
                          type="button"
                          class="btn btn--sm btn--teal"
                          onclick={() => handleLicenseUpdate(lic, { extendHours: 720, revoked: false })}
                        >
                          +30d
                        </button>
                        {#if (lic.bound_devices ?? 0) > 0}
                          <button
                            type="button"
                            class="btn btn--sm"
                            onclick={() => handleResetDevices(lic)}
                            title="Unbind all PCs so client can move to a new computer"
                          >
                            Reset PCs
                          </button>
                        {/if}
                        <button
                          type="button"
                          class={lic.revoked ? 'btn btn--sm' : 'btn btn--sm btn--danger'}
                          onclick={() => handleLicenseUpdate(lic, { revoked: !lic.revoked })}
                        >
                          {lic.revoked ? 'Restore' : 'Revoke'}
                        </button>
                      {/if}
                    </div>
                  </td>
                </tr>
              {:else}
                <tr>
                  <td colspan="6" style="text-align:center;color:#64748b;padding:1.2rem;">
                    No licenses found.
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>
    {:else if activeSection === 'users'}
      <div class="card">
        <div class="card__header">
          <div class="card__title">Registered Accounts, Access Rights &amp; Reseller Codes</div>
        </div>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Account &amp; Workshop</th>
                <th>Role (RBAC)</th>
                <th>Own Partner Code</th>
                <th>Referred By</th>
                <th>License Tier</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {#each overview.users as u (u.id)}
                <tr>
                  <td>
                    <div style="font-weight:700;">{u.fullName}</div>
                    <div class="mono" style="font-size:0.75rem;color:#475569;">{u.email}</div>
                    {#if u.companyName || u.phone}
                      <div style="font-size:0.74rem;color:#64748b;">
                        {u.companyName}{u.abn ? ` · ABN ${u.abn}` : ''}{u.phone ? ` · ${u.phone}` : ''}
                      </div>
                    {/if}
                  </td>
                  <td>
                    {#if isSuperAdmin}
                      <select
                        class="inline-select"
                        value={u.role}
                        onchange={(e) =>
                          handleUserUpdate(u, {
                            role: (e.currentTarget as HTMLSelectElement).value as UserRole,
                          })}
                      >
                        <option value="USER">USER (Assessor)</option>
                        <option value="RESELLER">RESELLER (25% Partner)</option>
                        <option value="SUPERADMIN">SUPERADMIN (Manager)</option>
                      </select>
                    {:else}
                      <span class="pill--stock">{u.role}</span>
                    {/if}
                  </td>
                  <td>
                    {#if isSuperAdmin}
                      <input
                        class="inline-code"
                        type="text"
                        value={u.ownResellerCode}
                        placeholder="e.g. JUSTIN-MELB"
                        onchange={(e) =>
                          handleUserUpdate(u, {
                            ownResellerCode: (e.currentTarget as HTMLInputElement).value,
                          })}
                      />
                    {:else}
                      <span class="mono">{u.ownResellerCode || '—'}</span>
                    {/if}
                  </td>
                  <td class="mono">{u.resellerCode || '—'}</td>
                  <td>
                    <span class="pill--oem">{u.licenseTier}</span>
                  </td>
                  <td>
                    {#if isSuperAdmin}
                      <button
                        type="button"
                        class={u.status === 'active' ? 'btn btn--sm btn--danger' : 'btn btn--sm btn--teal'}
                        onclick={() =>
                          handleUserUpdate(u, {
                            status: u.status === 'active' ? 'suspended' : 'active',
                          })}
                      >
                        {u.status === 'active' ? 'Suspend' : 'Activate'}
                      </button>
                    {:else}
                      <span class={u.status === 'active' ? 'pill--emerald' : 'pill--crimson'}>
                        {u.status}
                      </span>
                    {/if}
                  </td>
                </tr>
              {:else}
                <tr>
                  <td colspan="6" style="text-align:center;color:#64748b;padding:1.2rem;">
                    No registered users yet.
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>
    {:else if activeSection === 'feedback' && isSuperAdmin}
      <div class="card">
        <div class="card__header">
          <div class="card__title">Partner Pilot Feedback (7-Day Testers &amp; Assessors)</div>
        </div>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Partner / Client</th>
                <th>Tier</th>
                <th>Rating &amp; Verdict</th>
                <th>Missing / Requested Features</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {#each overview.feedback || [] as fb (fb.id)}
                <tr>
                  <td class="mono">{formatShortDate(fb.createdAt)}</td>
                  <td>
                    <div style="font-weight:700;">{fb.clientName || '—'}</div>
                    <div style="font-size:0.75rem;color:#64748b;">{fb.email || fb.licenseId}</div>
                  </td>
                  <td><span class="pill--oem">{fb.tier || 'PILOT'}</span></td>
                  <td>
                    <div class="mono" style="font-weight:700;">{fb.rating}/5 ★</div>
                    <span class={fb.verdict === 'ready' ? 'pill--emerald' : fb.verdict === 'not_ready' ? 'pill--crimson' : 'pill--aftermarket'}>
                      {fb.verdict === 'ready' ? 'Ready' : fb.verdict === 'not_ready' ? 'Not Ready' : 'Needs Tweaks'}
                    </span>
                  </td>
                  <td style="max-width:220px;font-size:0.82rem;">{fb.missingFeatures || '—'}</td>
                  <td style="max-width:300px;font-size:0.82rem;">{fb.message || '—'}</td>
                </tr>
              {:else}
                <tr>
                  <td colspan="6" style="text-align:center;color:#64748b;padding:1.2rem;">
                    No partner feedback submitted yet.
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>
    {:else}
      <div class="card">
        <div class="card__header">
          <div class="card__title">Stripe AUD Payments &amp; 25% Partner Commissions</div>
        </div>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Customer Email</th>
                <th>Plan Tier</th>
                <th class="col-num">Amount (AUD)</th>
                <th>Status</th>
                <th>Issued License</th>
                <th>Partner</th>
                <th class="col-num">Partner Comm.</th>
              </tr>
            </thead>
            <tbody>
              {#each overview.payments as pay (pay.id)}
                <tr>
                  <td style="font-size:0.78rem;">{formatShortDate(pay.paid_at || pay.created_at)}</td>
                  <td class="mono" style="font-size:0.78rem;">{pay.email || '—'}</td>
                  <td><span class="pill--oem">{pay.plan_tier}</span></td>
                  <td class="col-num">{formatAud(pay.amount_aud_cents)}</td>
                  <td>
                    <span class={pay.status === 'paid' ? 'pill--emerald' : 'pill--aftermarket'}>
                      {pay.status}
                    </span>
                  </td>
                  <td class="mono" style="font-size:0.76rem;">{pay.issued_license_id || 'Pending'}</td>
                  <td class="mono">{pay.reseller_code || 'Direct'}</td>
                  <td class="col-num">
                    {pay.status === 'paid' && pay.reseller_code
                      ? formatAud(Math.round(pay.amount_aud_cents * overview.commissionRate))
                      : '—'}
                  </td>
                </tr>
              {:else}
                <tr>
                  <td colspan="8" style="text-align:center;color:#64748b;padding:1.2rem;">
                    No Stripe checkout transactions recorded yet.
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>
    {/if}
  {/if}
</section>

<style lang="scss">
  .admin-wrap {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .admin-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
  }

  .admin-error {
    padding: 0.75rem 1rem;
    border-radius: 8px;
    background: #fef2f2;
    border: 1px solid #fecaca;
    color: #b91c1c;
    font-size: 0.85rem;
    font-weight: 600;
  }

  .mono {
    font-family: 'JetBrains Mono', monospace;
  }

  .gen-form {
    display: grid;
    grid-template-columns: 1.5fr 1.2fr 0.8fr 0.8fr 1fr auto;
    gap: 0.7rem;
    align-items: end;

    @media (max-width: 1080px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    &__actions {
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
      align-items: flex-end;
    }
  }

  .checkbox-label {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.75rem;
    color: #475569;
    cursor: pointer;
    white-space: nowrap;
  }

  .issued-box {
    margin-top: 0.9rem;
    padding: 0.85rem 0.95rem;
    border-radius: 8px;
    background: #0f172a;
    color: #e2e8f0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;

    &__head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.5rem;
      font-size: 0.82rem;
    }

    &__key {
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.76rem;
      word-break: break-all;
      color: #5eead4;
      background: rgba(255, 255, 255, 0.06);
      padding: 0.55rem 0.7rem;
      border-radius: 6px;
    }
  }

  .section-tabs {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .inline-select,
  .inline-num,
  .inline-code {
    padding: 0.25rem 0.45rem;
    border: 1px solid #cbd5e1;
    border-radius: 5px;
    font-size: 0.78rem;
    background: #fff;
    color: #0f172a;
  }

  .inline-num {
    width: 72px;
    font-family: 'JetBrains Mono', monospace;
    text-align: right;
  }

  .inline-code {
    width: 130px;
    font-family: 'JetBrains Mono', monospace;
    text-transform: uppercase;
  }
</style>
