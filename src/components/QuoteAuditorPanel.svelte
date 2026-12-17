<script lang="ts">
  import {
    AU_INSURER_PROFILES,
    evaluateInsurerCompliance,
  } from '../data/auInsurerRules';
  import {
    apiFetch,
    consumeFeatureWithServer,
    getFeatureAccess,
    parsePdfQuoteWithServer,
  } from '../lib/apiClient';
  import type {
    FeatureUsage,
    LicenseSession,
    ParsedPdfQuoteResponse,
  } from '../lib/apiClient';
  import { buildXeroInvoiceCsv, triggerCsvDownload } from '../lib/accountingExport';
  import { decodeVinDetails } from '../lib/auRegoLookup';
  import type { Estimate, QuoteTotals, WorkshopProfile } from '../lib/types';
  import {
    computeEstimateTotals,
    formatAud,
    parseDollarsToCents,
  } from '../lib/wasmEngine';
  import type { SmashWasmEngine } from '../lib/wasmEngine';

  interface Props {
    activeEstimate: Estimate;
    workshop: WorkshopProfile;
    engine: SmashWasmEngine;
    licenseSession: LicenseSession;
    onFeatureUsageUpdate: (usage: FeatureUsage) => void;
    onOpenBilling: () => void;
    onImportParsedEstimate: (est: Estimate) => void;
    onToast: (msg: string) => void;
  }

  let {
    activeEstimate,
    workshop,
    engine,
    licenseSession,
    onFeatureUsageUpdate,
    onOpenBilling,
    onImportParsedEstimate,
    onToast,
  }: Props = $props();

  const pdfAccess = $derived(getFeatureAccess(licenseSession, 'pdfAuditor'));
  const xeroAccess = $derived(getFeatureAccess(licenseSession, 'xeroTaxInvoice'));

  interface AuditedPartRow {
    description: string;
    partNo: string;
    qty: number;
    quotedUnitCents: number;
    quotedLineCents: number;
    supplyType: 'OEM' | 'Aftermarket' | 'Recycled';
    status: 'pending' | 'checking' | 'matched' | 'no-match' | 'skipped';
    marketMinCents: number;
    marketMedianCents: number;
    marketSupplier: string;
    marketUrl: string;
    varianceBps: number;
    savingsLineCents: number;
  }

  let uploading = $state(false);
  let auditing = $state(false);
  let auditProgress = $state('');
  let errorMsg = $state('');
  let sourceFileName = $state('');
  let parsedPdf = $state<ParsedPdfQuoteResponse | null>(null);
  let auditRows = $state<AuditedPartRow[]>([]);

  // .soul Insurer Compliance controls
  let selectedInsurerId = $state<'IAG_NRMA' | 'SUNCORP_AAMI' | 'ALLIANZ_AU' | 'YOUI_PRIVATE'>('IAG_NRMA');
  let pabvDollarsInput = $state('28000');

  const selectedProfile = $derived(
    AU_INSURER_PROFILES.find((p) => p.id === selectedInsurerId) || AU_INSURER_PROFILES[0]
  );

  const pabvCents = $derived(parseDollarsToCents(pabvDollarsInput));

  function parsedToEstimate(p: ParsedPdfQuoteResponse): Estimate {
    const stamp = Date.now();
    const vinDec = decodeVinDetails(p.header.vin);
    return {
      id: `est-pdf-${stamp}`,
      updatedAt: new Date().toISOString(),
      header: {
        estimateNo: p.header.estimateNo || String(Math.floor(100 + Math.random() * 900)),
        quoteDate: p.header.quoteDate || new Date().toLocaleDateString('en-AU'),
        status: 'Quoted',
        owner: p.header.owner || '',
        ownerAddress: p.header.ownerAddress || '',
        phone: '',
        mobile: '',
        ownerEmail: '',
        vehicle: p.header.vehicle || (vinDec.make ? `${vinDec.modelYear ? `${vinDec.modelYear} ` : ''}${vinDec.make}` : ''),
        make: vinDec.make || '',
        model: '',
        year: vinDec.modelYear ? String(vinDec.modelYear) : '',
        regNo: p.header.regNo || '',
        vin: p.header.vin || '',
        colour: p.header.colour || '',
        odometer: '',
        insurance: p.header.insurance || 'PRIVATE',
        insuranceAbn: '',
        insuranceEmail: '',
        claimNo: p.header.claimNo || '',
        estimator: '',
        excessCents: 0,
      },
      rr: p.rr.map((r, i) => ({
        id: `pdf-rr-${stamp}-${i}`,
        description: r.description,
        hoursHundredths: 0,
        rateCents: 0,
        amountCents: r.amountCents,
      })),
      repair: p.repair.map((r, i) => ({
        id: `pdf-rep-${stamp}-${i}`,
        description: r.description,
        hoursHundredths: 0,
        rateCents: 0,
        amountCents: r.amountCents,
      })),
      paint: p.paint.map((r, i) => ({
        id: `pdf-pnt-${stamp}-${i}`,
        description: r.description,
        hoursHundredths: 0,
        rateCents: 0,
        amountCents: r.amountCents,
      })),
      parts: p.parts.map((pt, i) => ({
        id: `pdf-prt-${stamp}-${i}`,
        description: pt.description,
        partNo: pt.partNo,
        supplyType: pt.partNo === 'STOCK' ? 'Stock' : pt.supplyType,
        supplier: p.header.shopName || 'Quoted Shop',
        markupBps: 0,
        qty: pt.qty,
        unitPriceCents: pt.unitPriceCents,
      })),
      other: p.other.map((o, i) => ({
        id: `pdf-oth-${stamp}-${i}`,
        description: o.description,
        hoursHundredths: 0,
        rateCents: 0,
        amountCents: o.amountCents,
      })),
      photos: [],
      notes: p.header.shopName ? `Imported & audited from ${p.header.shopName} PDF` : 'Imported from PDF',
    };
  }

  const workingEstimate = $derived(parsedPdf ? parsedToEstimate(parsedPdf) : activeEstimate);
  const workingTotals = $derived<QuoteTotals>(computeEstimateTotals(workingEstimate, engine));
  const complianceVerdict = $derived(
    evaluateInsurerCompliance(workingEstimate, workingTotals, selectedProfile, pabvCents, engine)
  );

  const auditSummary = $derived.by(() => {
    let quotedMatchedCents = 0;
    let marketMatchedCents = 0;
    let potentialSavingsExGstCents = 0;
    let overquotedCount = 0;
    let matchedCount = 0;

    for (const row of auditRows) {
      if (row.status === 'matched') {
        matchedCount++;
        quotedMatchedCents += row.quotedLineCents;
        const marketLineCents = row.marketMedianCents * row.qty;
        marketMatchedCents += marketLineCents;
        if (row.savingsLineCents > 0) {
          potentialSavingsExGstCents += row.savingsLineCents;
        }
        if (row.varianceBps >= selectedProfile.overquoteFlagBps) {
          overquotedCount++;
        }
      }
    }
    const potentialSavingsIncGstCents =
      potentialSavingsExGstCents + engine.calcAuGstExCents(potentialSavingsExGstCents);
    return {
      matchedCount,
      overquotedCount,
      quotedMatchedCents,
      marketMatchedCents,
      potentialSavingsExGstCents,
      potentialSavingsIncGstCents,
    };
  });

  function loadRowsFromParsed(p: ParsedPdfQuoteResponse) {
    auditRows = p.parts.map((pt) => ({
      description: pt.description,
      partNo: pt.partNo,
      qty: pt.qty,
      quotedUnitCents: pt.unitPriceCents,
      quotedLineCents: pt.lineTotalCents,
      supplyType: pt.supplyType,
      status: pt.partNo === 'STOCK' ? 'skipped' : 'pending',
      marketMinCents: 0,
      marketMedianCents: 0,
      marketSupplier: '',
      marketUrl: '',
      varianceBps: 0,
      savingsLineCents: 0,
    }));
  }

  function loadActiveEstimateForAudit() {
    parsedPdf = null;
    sourceFileName = `Active Estimate #${activeEstimate.header.estimateNo || 'NEW'}`;
    errorMsg = '';
    auditRows = activeEstimate.parts.map((pt) => {
      const lineCents = engine.calcPartLineCents(pt.unitPriceCents, pt.qty);
      return {
        description: pt.description,
        partNo: pt.partNo,
        qty: pt.qty,
        quotedUnitCents: pt.unitPriceCents,
        quotedLineCents: lineCents,
        supplyType: pt.supplyType === 'Recycled' ? 'Recycled' : pt.supplyType === 'Aftermarket' ? 'Aftermarket' : 'OEM',
        status: !pt.partNo || pt.partNo.toUpperCase() === 'STOCK' || pt.supplyType === 'Stock' ? 'skipped' : 'pending',
        marketMinCents: 0,
        marketMedianCents: 0,
        marketSupplier: '',
        marketUrl: '',
        varianceBps: 0,
        savingsLineCents: 0,
      };
    });
    onToast(`Loaded ${auditRows.length} parts from Estimate #${activeEstimate.header.estimateNo} for live AU audit`);
  }

  async function handleFileSelect(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    await processPdfFile(file);
    input.value = '';
  }

  async function processPdfFile(file: File) {
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      errorMsg = 'Please upload a valid .pdf smash repair quote file.';
      return;
    }
    uploading = true;
    errorMsg = '';
    try {
      const res = await parsePdfQuoteWithServer(file);
      if (res.entitlement?.featureUsage) {
        onFeatureUsageUpdate(res.entitlement.featureUsage);
      }
      parsedPdf = res;
      sourceFileName = file.name;
      loadRowsFromParsed(res);
      onToast(
        res.entitlement?.wasFreeTaste
          ? `1 Free PDF Audit Preview used! Extracted ${res.summary.partsCount} OEM parts — upgrade to PRO for unlimited audits.`
          : `Parsed ${file.name}: ${res.summary.partsCount} OEM parts · ${res.summary.rrCount + res.summary.repairCount + res.summary.paintCount} labour lines`
      );
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'PDF parsing failed.';
    } finally {
      uploading = false;
    }
  }

  async function runLiveMarketAudit() {
    if (auditRows.length === 0) {
      loadActiveEstimateForAudit();
    }
    auditing = true;
    errorMsg = '';
    let done = 0;
    const targets = auditRows.filter((r) => r.status !== 'skipped');

    try {
      for (const row of targets) {
        row.status = 'checking';
        done++;
        auditProgress = `Auditing ${done}/${targets.length}: ${row.partNo}...`;
        try {
          const resp = await apiFetch(
            `/api/parts/search?q=${encodeURIComponent(row.partNo)}&limit=10`
          );
          if (resp.status === 429) {
            const errJson = (await resp.json()) as { error?: string };
            errorMsg = errJson.error || 'Weekly search quota or rate limit reached.';
            row.status = 'pending';
            break;
          }
          if (!resp.ok) {
            row.status = 'no-match';
            continue;
          }
          const data = (await resp.json()) as {
            stats?: { minExGstAud?: number; medianExGstAud?: number };
            items?: Array<{
              priceAudExGst: number;
              supplier: string;
              itemWebUrl: string;
            }>;
          };
          const first = data.items?.[0];
          if (!first) {
            row.status = 'no-match';
            continue;
          }
          const minCents = Math.round((data.stats?.minExGstAud ?? first.priceAudExGst) * 100);
          const medCents = Math.round((data.stats?.medianExGstAud ?? first.priceAudExGst) * 100);
          row.marketMinCents = minCents;
          row.marketMedianCents = medCents;
          row.marketSupplier = first.supplier || 'AU Market';
          row.marketUrl = first.itemWebUrl || '';
          row.varianceBps = engine.evalPriceVarianceBps(row.quotedUnitCents, medCents);
          row.savingsLineCents = Math.max(0, (row.quotedUnitCents - medCents) * row.qty);
          row.status = 'matched';
        } catch {
          row.status = 'no-match';
        }
      }
      onToast(
        `AU Market Audit finished: ${auditSummary.matchedCount} matched · ${auditSummary.overquotedCount} overquoted · potential savings ${formatAud(auditSummary.potentialSavingsIncGstCents)} Inc-GST`
      );
    } finally {
      auditing = false;
      auditProgress = '';
    }
  }

  function handleImportToEditor() {
    if (!parsedPdf) return;
    const est = parsedToEstimate(parsedPdf);
    onImportParsedEstimate(est);
  }

  async function handleExportXero() {
    if (!xeroAccess.unlimited) {
      const check = await consumeFeatureWithServer('xeroTaxInvoice');
      if (check.featureUsage) onFeatureUsageUpdate(check.featureUsage);
      if (!check.allowed) {
        errorMsg = check.message || 'Upgrade to STARTER or PRO for unlimited Xero CSV exports.';
        onToast('Xero CSV limit reached — upgrade to STARTER (A$299/mo) or PRO (A$449/mo).');
        return;
      }
    }
    const csv = buildXeroInvoiceCsv(workingEstimate, workingTotals, workshop);
    triggerCsvDownload(`xero-invoice-${workingEstimate.header.estimateNo || 'audit'}.csv`, csv);
    onToast(`Exported Xero Australia Sales Invoice CSV (${workingEstimate.header.estimateNo})`);
  }
</script>

<section class="auditor-wrap">
  <!-- Upload & Action Header -->
  <div class="card">
    <div class="card__header">
      <div>
        <div class="card__title">
          <span>Insurer Counter-Offer Check &amp; Legal Price Proof</span>
          {#if pdfAccess.unlimited}
            <span class="pill--emerald">PRO Unlocked</span>
          {:else if pdfAccess.remaining > 0}
            <span class="pill--aftermarket">PRO Feature · {pdfAccess.remaining} Free Preview Left</span>
          {:else}
            <span class="pill--crimson">PRO Plan Required (A$449/mo)</span>
          {/if}
        </div>
        <small style="color:#64748b;">
          Drop any Australian smash repair shop PDF quote (QuotePlus, iBodyshop, Estimage, Crashzone) to extract every OEM Part No., benchmark against live AU pricing, and calculate exact savings.
        </small>
      </div>
      <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
        <button type="button" class="btn btn--sm" onclick={loadActiveEstimateForAudit}>
          Load Active Estimate #{activeEstimate.header.estimateNo}
        </button>
        <button type="button" class="btn btn--sm btn--teal" onclick={handleExportXero}>
          Export Xero CSV
        </button>
      </div>
    </div>

    <div class="card__body">
      {#if !pdfAccess.unlimited && pdfAccess.locked}
        <div class="upgrade-banner">
          <div>
            <strong>Your 1 Free PDF Quote Auditor Preview Has Been Used</strong>
            <div style="font-size:0.82rem;color:#475569;margin-top:0.15rem;">
              Unlock <strong>unlimited PDF shop quote uploads</strong>, live AU overquote flagging, and <strong>.soul Insurer Write-Off auditing</strong> with <strong>PRO (A$449/mo · 2 PCs)</strong> or <strong>TEAM (A$799/mo · 5 PCs)</strong>.
            </div>
          </div>
          <button type="button" class="btn btn--primary" onclick={onOpenBilling}>
            Upgrade to PRO (A$449/mo) →
          </button>
        </div>
      {/if}

      <div class="upload-zone">
        <label class="upload-drop" style={!pdfAccess.unlimited && pdfAccess.locked ? 'opacity:0.55;pointer-events:none;' : ''}>
          <input type="file" accept=".pdf,application/pdf" onchange={handleFileSelect} disabled={uploading || (!pdfAccess.unlimited && pdfAccess.locked)} />
          <div class="upload-drop__title">
            {uploading ? 'Extracting PDF text & OEM part numbers...' : 'Click or Drop Any Australian Shop Quote PDF Here'}
          </div>
          <div class="upload-drop__sub">
            Automatically parses Shop Name, ABN, VIN, Rego, RR / Repair / Paint labour, and all OEM Part Numbers + AUD totals (max 10 MB)
          </div>
          {#if sourceFileName}
            <span class="pill--oem" style="margin-top:0.35rem;">Loaded: {sourceFileName}</span>
          {/if}
        </label>

        <div class="auditor-actions">
          <button
            type="button"
            class="btn btn--primary"
            disabled={auditing || uploading}
            onclick={runLiveMarketAudit}
          >
            {auditing ? auditProgress || 'Auditing Live AU Market...' : 'Run Live AU Market Price Audit'}
          </button>

          {#if parsedPdf}
            <button type="button" class="btn btn--teal" onclick={handleImportToEditor}>
              Import Parsed PDF Into Editor
            </button>
          {/if}
        </div>
      </div>

      {#if errorMsg}
        <div class="auditor-error" role="alert">{errorMsg}</div>
      {/if}
    </div>
  </div>

  <!-- .soul Insurer Compliance & Total Loss / Write-Off Verdict -->
  <div class="card">
    <div class="card__header">
      <div class="card__title">
        <span>.soul Deterministic Insurer Policy &amp; Write-Off Engine</span>
        <span class="pill--oem">Rust/Wasm Kernel</span>
      </div>
      <div style="display:flex;gap:0.6rem;flex-wrap:wrap;align-items:center;">
        <label class="inline-ctrl">
          <span>Insurer Policy:</span>
          <select class="field__select" style="width:auto;" bind:value={selectedInsurerId}>
            {#each AU_INSURER_PROFILES as prof (prof.id)}
              <option value={prof.id}>{prof.label}</option>
            {/each}
          </select>
        </label>
        <label class="inline-ctrl">
          <span>Vehicle PABV (A$):</span>
          <input
            class="field__input field__input--mono"
            style="width:120px;"
            type="text"
            bind:value={pabvDollarsInput}
            placeholder="28000"
          />
        </label>
      </div>
    </div>

    <div class="card__body">
      <div class="compliance-grid">
        <div class="kpi-box">
          <span class="kpi-box__label">Quote Grand Total (Inc-GST)</span>
          <span class="kpi-box__val">{formatAud(workingTotals.grandTotalCents)}</span>
        </div>
        <div
          class="kpi-box"
          class:kpi-box--highlight={complianceVerdict.writeoffStatus === 2}
        >
          <span class="kpi-box__label">Repair / PABV Ratio</span>
          <span class="kpi-box__val">
            {pabvCents > 0 ? `${(complianceVerdict.writeoffRatioBps / 100).toFixed(1)}%` : 'Enter PABV'}
          </span>
        </div>
        <div class="kpi-box">
          <span class="kpi-box__label">Policy Write-Off Cap</span>
          <span class="kpi-box__val">{(selectedProfile.writeoffThresholdBps / 100).toFixed(0)}%</span>
        </div>
        <div class="kpi-box">
          <span class="kpi-box__label">Parts Overquoted Flagged</span>
          <span class="kpi-box__val">{auditSummary.overquotedCount} / {auditSummary.matchedCount}</span>
        </div>
        <div class="kpi-box kpi-box--highlight">
          <span class="kpi-box__label">Est. Parts Savings (Inc-GST)</span>
          <span class="kpi-box__val">{formatAud(auditSummary.potentialSavingsIncGstCents)}</span>
        </div>
      </div>

      <div class="flag-list">
        {#each complianceVerdict.flags as f (f.code)}
          <div class={`flag-item flag-item--${f.severity}`}>
            <strong>{f.title}</strong>
            <span>{f.detail}</span>
          </div>
        {/each}
      </div>
    </div>
  </div>

  <!-- Extracted Parts Variance Audit Table -->
  {#if auditRows.length > 0}
    <div class="card">
      <div class="card__header">
        <div class="card__title">
          Parts Price Variance Audit ({auditRows.length} lines · Flag threshold ≥ +{(selectedProfile.overquoteFlagBps / 100).toFixed(0)}%)
        </div>
        {#if parsedPdf}
          <span class="pill--stock">
            {parsedPdf.header.vehicle || 'Vehicle'} {parsedPdf.header.vin ? `· VIN ${parsedPdf.header.vin}` : ''}
          </span>
        {/if}
      </div>

      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Part Description</th>
              <th>OEM Part No.</th>
              <th class="col-num">Qty</th>
              <th class="col-num">Shop Unit (Ex-GST)</th>
              <th class="col-num">AU Median (Ex-GST)</th>
              <th class="col-num">Variance</th>
              <th class="col-num">Potential Saving</th>
              <th>Audit Verdict</th>
            </tr>
          </thead>
          <tbody>
            {#each auditRows as row (row.partNo + row.description)}
              <tr>
                <td>
                  <div style="font-weight:600;">{row.description}</div>
                  {#if row.marketSupplier}
                    <div style="font-size:0.73rem;color:#64748b;">
                      {#if row.marketUrl}
                        <a href={row.marketUrl} target="_blank" rel="noopener noreferrer" style="color:#0f766e;">
                          {row.marketSupplier} ↗
                        </a>
                      {:else}
                        {row.marketSupplier}
                      {/if}
                    </div>
                  {/if}
                </td>
                <td style="font-family:'JetBrains Mono',monospace;font-weight:700;font-size:0.78rem;">
                  {row.partNo}
                </td>
                <td class="col-num">{row.qty}</td>
                <td class="col-num">{formatAud(row.quotedUnitCents)}</td>
                <td class="col-num">
                  {#if row.status === 'matched'}
                    {formatAud(row.marketMedianCents)}
                  {:else if row.status === 'checking'}
                    <span style="color:#64748b;">Checking...</span>
                  {:else}
                    —
                  {/if}
                </td>
                <td class="col-num">
                  {#if row.status === 'matched'}
                    <strong
                      style={row.varianceBps >= selectedProfile.overquoteFlagBps
                        ? 'color:#b91c1c;'
                        : row.varianceBps > 500
                          ? 'color:#b45309;'
                          : 'color:#15803d;'}
                    >
                      {row.varianceBps > 0 ? '+' : ''}{(row.varianceBps / 100).toFixed(1)}%
                    </strong>
                  {:else}
                    —
                  {/if}
                </td>
                <td class="col-num">
                  {#if row.savingsLineCents > 0}
                    <strong style="color:#b91c1c;">{formatAud(row.savingsLineCents)}</strong>
                  {:else}
                    —
                  {/if}
                </td>
                <td>
                  {#if row.status === 'matched'}
                    {#if row.varianceBps >= selectedProfile.overquoteFlagBps}
                      <span class="pill--crimson">OVERQUOTED</span>
                    {:else if row.varianceBps > 500}
                      <span class="pill--aftermarket">REVIEW</span>
                    {:else}
                      <span class="pill--emerald">FAIR MARKET</span>
                    {/if}
                  {:else if row.status === 'skipped'}
                    <span class="pill--stock">Sundry / Stock</span>
                  {:else if row.status === 'no-match'}
                    <span class="pill--stock">Verify OEM RRP</span>
                  {:else if row.status === 'checking'}
                    <span class="pill--aftermarket">Scanning...</span>
                  {:else}
                    <span class="pill--stock">Ready</span>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <div style="padding:0.65rem 1.1rem;font-size:0.74rem;color:#64748b;border-top:1px solid #edf1f7;background:#f8fafc;">
        <strong>ACL &amp; MVRICC Benchmark Notice:</strong> Live Australian market prices reflect indicative public AU listings (Ex-GST) for assessor price-verification guidance. Confirm final OEM RRP and manufacturer repair methods with your supplier/insurer before repair authorisation.
      </div>
    </div>
  {/if}
</section>

<style lang="scss">
  .auditor-wrap {
    display: flex;
    flex-direction: column;
    gap: 1.05rem;
  }

  .upload-zone {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 1rem;
    align-items: center;

    @media (max-width: 820px) {
      grid-template-columns: 1fr;
    }
  }

  .upload-drop {
    border: 2px dashed #cbd5e1;
    border-radius: 10px;
    padding: 1.15rem 1.25rem;
    background: #f8fafc;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.25rem;
    transition: border-color 140ms ease, background 140ms ease;

    &:hover {
      border-color: #b91c1c;
      background: #fff8f8;
    }

    input[type='file'] {
      display: none;
    }

    &__title {
      font-weight: 700;
      font-size: 0.92rem;
      color: #0f172a;
    }

    &__sub {
      font-size: 0.79rem;
      color: #64748b;
    }
  }

  .auditor-actions {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .auditor-error {
    margin-top: 0.8rem;
    padding: 0.65rem 0.85rem;
    border-radius: 8px;
    background: #fef2f2;
    border: 1px solid #fecaca;
    color: #b91c1c;
    font-size: 0.83rem;
    font-weight: 600;
  }

  .upgrade-banner {
    margin-bottom: 0.9rem;
    padding: 0.9rem 1.05rem;
    border-radius: 10px;
    background: linear-gradient(135deg, #fff5f5 0%, #fffbeb 100%);
    border: 1px solid rgba(185, 28, 28, 0.35);
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
  }

  .inline-ctrl {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.78rem;
    font-weight: 600;
    color: #475569;
  }

  .compliance-grid {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0.75rem;
    margin-bottom: 0.9rem;

    @media (max-width: 960px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .flag-list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .flag-item {
    padding: 0.65rem 0.85rem;
    border-radius: 8px;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    font-size: 0.82rem;

    &--ok {
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      color: #065f46;
    }

    &--warn {
      background: #fffbeb;
      border: 1px solid #fde68a;
      color: #92400e;
    }

    &--critical {
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #991b1b;
    }
  }
</style>
