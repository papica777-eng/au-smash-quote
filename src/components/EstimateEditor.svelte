<script lang="ts">
  import {
    QUICK_LABOUR_TEMPLATES,
    VEHICLE_REPAIR_PACKS,
  } from '../data/demoEstimate107';
  import {
    AU_LABOUR_TIMES,
    AU_VEHICLE_CLASSES,
    scaleLabourHours,
  } from '../data/auLabourTimes';
  import type { AuLabourTimeItem, LabourCategory } from '../data/auLabourTimes';
  import {
    AU_PPSR_URL,
    AU_STATE_REGO_PORTALS,
    getStatePortal,
  } from '../lib/auRegoLookup';
  import type { AuStateCode } from '../lib/auRegoLookup';
  import { apiFetch, consumeFeatureWithServer, getFeatureAccess } from '../lib/apiClient';
  import type { FeatureUsage, LicenseSession } from '../lib/apiClient';
  import type {
    Estimate,
    EstimateStatus,
    LabourSectionKey,
    PartSupplyType,
    QuoteTotals,
    VehicleRepairPack,
    WorkshopProfile,
  } from '../lib/types';
  import {
    decodeVinInfo,
    formatAud,
    formatHours,
    formatPlainAud,
    parseDollarsToCents,
  } from '../lib/wasmEngine';
  import type { SmashWasmEngine } from '../lib/wasmEngine';

  interface Props {
    estimate: Estimate;
    workshop: WorkshopProfile;
    totals: QuoteTotals;
    engine: SmashWasmEngine;
    licenseSession?: LicenseSession | null;
    onFeatureUsageUpdate?: (usage: FeatureUsage) => void;
    onOpenBilling?: () => void;
    onMutate: () => void;
    onOpenPartsLookup: () => void;
    onToast: (msg: string) => void;
  }

  let {
    estimate,
    workshop,
    totals,
    engine,
    licenseSession = null,
    onFeatureUsageUpdate,
    onOpenBilling,
    onMutate,
    onOpenPartsLookup,
    onToast,
  }: Props = $props();

  const bulkAuditAccess = $derived(getFeatureAccess(licenseSession, 'bulkAudit'));

  let headerOpen = $state(true);
  let activeQuickSection = $state<LabourSectionKey>('rr');
  let checkingLivePrices = $state(false);
  let selectedAuState = $state<AuStateCode>('VIC');
  let labourMatrixOpen = $state(false);
  let afcaOpen = $state(false);
  let labourMatrixCat = $state<LabourCategory>('Front End');
  let vehicleClassId = $state<'sedan' | 'suv' | 'ute' | 'prestige'>('suv');

  function lockOriginalSupplementarySnapshot() {
    estimate.supBaseline = {
      lockedAt: new Date().toISOString(),
      label: `Original Quote #${estimate.header.estimateNo}`,
      rrCents: totals.rrCents,
      repairCents: totals.repairCents,
      paintCents: totals.paintCents,
      partsWithMarkupCents: totals.partsWithMarkupCents,
      otherCents: totals.otherCents,
      exGstCents: totals.exGstCents,
      gstCents: totals.gstCents,
      grandTotalCents: totals.grandTotalCents,
      partNos: estimate.parts.map((p) => p.partNo).filter(Boolean),
      lineCount:
        estimate.rr.length +
        estimate.repair.length +
        estimate.paint.length +
        estimate.parts.length +
        estimate.other.length,
    };
    onMutate();
    onToast(`Locked Original Snapshot (${formatAud(totals.grandTotalCents)} Inc-GST) — add strip-down items to track Sup #1 Diff!`);
  }

  function clearSupplementarySnapshot() {
    estimate.supBaseline = undefined;
    onMutate();
    onToast('Cleared Supplementary Diff baseline.');
  }

  function ensureAfcaValuation() {
    if (!estimate.afcaValuation) {
      estimate.afcaValuation = {
        redbookAudCents: 0,
        glassGuideAudCents: 0,
        comp1Desc: '',
        comp1AudCents: 0,
        comp1Url: '',
        comp2Desc: '',
        comp2AudCents: 0,
        comp2Url: '',
        comp3Desc: '',
        comp3AudCents: 0,
        comp3Url: '',
        ppsrCertNo: '',
        ppsrDate: estimate.header.quoteDate || '',
        ppsrEncumbrance: 'Clear',
        wovrStatus: 'Not Written-Off',
        wovrState: 'VIC',
        assessorNotes: '',
      };
    }
    return estimate.afcaValuation;
  }

  const supDeltaIncGstCents = $derived(
    estimate.supBaseline ? totals.grandTotalCents - estimate.supBaseline.grandTotalCents : 0
  );
  const supAddedPartNos = $derived(
    estimate.supBaseline
      ? estimate.parts
          .map((p) => p.partNo)
          .filter((pn) => pn && !estimate.supBaseline!.partNos.includes(pn))
      : []
  );

  const afcaMedianPavCents = $derived.by(() => {
    const v = estimate.afcaValuation;
    if (!v) return 0;
    const vals = [
      v.redbookAudCents,
      v.glassGuideAudCents,
      v.comp1AudCents,
      v.comp2AudCents,
      v.comp3AudCents,
    ]
      .filter((n) => n > 0)
      .sort((a, b) => a - b);
    if (vals.length === 0) return 0;
    const mid = Math.floor(vals.length / 2);
    return vals.length % 2 === 1 ? vals[mid] : Math.round((vals[mid - 1] + vals[mid]) / 2);
  });

  const activeStatePortal = $derived(getStatePortal(selectedAuState));
  const activeVehicleClass = $derived(
    AU_VEHICLE_CLASSES.find((c) => c.id === vehicleClassId) || AU_VEHICLE_CLASSES[0]
  );

  function autoAdd2kPaintMaterials() {
    let paintHoursHundredths = 0;
    const rate = workshop.defaultLabourRateCents || 11000;
    for (const p of estimate.paint) {
      if (p.hoursHundredths > 0) {
        paintHoursHundredths += p.hoursHundredths;
      } else if (p.amountCents > 0) {
        paintHoursHundredths += Math.round((p.amountCents / rate) * 100);
      }
    }
    const hrs = Math.max(1.5, Math.round(paintHoursHundredths) / 100);
    // Australian smash repair standard paint & masking consumables rate: A$52.00/paint-hr ex-GST
    const matCents = Math.round(hrs * 5200);
    addLabourRow(
      'other',
      `2K PAINT, CLEARCOAT, PRIMER & BOOTH CONSUMABLES (${hrs.toFixed(1)} PNT HRS @ A$52/HR)`,
      matCents,
      0
    );
    onToast(`Added 2K Paint & Consumables Allowance: ${formatAud(matCents)} Ex-GST (${hrs.toFixed(1)} hrs)`);
  }

  function autoAddAs5732EvPack() {
    const rate = workshop.defaultLabourRateCents || 11000;
    addLabourRow(
      'rr',
      'AS 5732:2022 HIGH-VOLTAGE BATTERY DE-POWER, LOTO & RE-INITIALISE',
      engine.calcLabourLineCents(150, rate),
      150
    );
    addLabourRow(
      'other',
      'AS 5732:2022 HV INSULATION RESISTANCE, BMS HEALTH & <60°C BOOTH MONITOR',
      19500,
      0
    );
    onToast('Added Australian Standard AS 5732:2022 EV / Hybrid High-Voltage Safety Pack');
  }

  function insertStandardLabourItem(item: AuLabourTimeItem) {
    const mult = activeVehicleClass.multiplier;
    const rate = workshop.defaultLabourRateCents || 11000;
    const addedParts: string[] = [];

    if (item.rrHours > 0) {
      const h = scaleLabourHours(item.rrHours, mult);
      const hh = Math.round(h * 100);
      addLabourRow('rr', item.description, engine.calcLabourLineCents(hh, rate), hh);
      addedParts.push(`RR ${h}h`);
    }
    if (item.repairHours > 0) {
      const h = scaleLabourHours(item.repairHours, mult);
      const hh = Math.round(h * 100);
      addLabourRow('repair', item.description, engine.calcLabourLineCents(hh, rate), hh);
      addedParts.push(`Repair ${h}h`);
    }
    if (item.paintHours > 0) {
      const h = scaleLabourHours(item.paintHours, mult);
      const hh = Math.round(h * 100);
      addLabourRow('paint', item.description, engine.calcLabourLineCents(hh, rate), hh);
      addedParts.push(`Paint ${h}h`);
    }
    onToast(`Added AU Standard Labour: ${item.description} (${addedParts.join(' · ')})`);
  }

  interface LivePartAudit {
    count: number;
    bestExGstCents: number;
    bestSupplier: string;
    bestSupplyType: string;
    bestUrl: string;
  }
  let liveAuditMap = $state<Record<string, LivePartAudit | 'not-found' | 'offline'>>({});

  async function verifyAllPartsOnEbayAu() {
    if (licenseSession && !bulkAuditAccess.unlimited) {
      const gate = await consumeFeatureWithServer('bulkAudit');
      if (gate.featureUsage) onFeatureUsageUpdate?.(gate.featureUsage);
      if (!gate.allowed) {
        onToast(gate.message || '1 Free Bulk Audit preview used — upgrade to PRO (A$449/mo) for unlimited bulk audits.');
        onOpenBilling?.();
        return;
      }
      if (gate.wasFreeTaste) {
        onToast('Running your 1 FREE preview of Bulk eBay AU Parts Audit (unlimited on PRO A$449/mo)...');
      }
    }
    checkingLivePrices = true;
    let checked = 0;
    let matched = 0;
    let offline = false;

    try {
      for (const part of estimate.parts) {
        const pn = part.partNo.trim();
        if (!pn || pn.toUpperCase() === 'STOCK' || part.supplyType === 'Stock') continue;
        checked++;
        try {
          const resp = await apiFetch(`/api/parts/search?q=${encodeURIComponent(pn)}&limit=5`);
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const data = (await resp.json()) as {
            items?: Array<{
              priceAudExGst: number;
              supplier: string;
              supplyType: string;
              itemWebUrl: string;
            }>;
          };
          const first = data.items?.[0];
          if (first) {
            matched++;
            liveAuditMap[part.id] = {
              count: data.items?.length ?? 1,
              bestExGstCents: Math.round(first.priceAudExGst * 100),
              bestSupplier: first.supplier,
              bestSupplyType: first.supplyType,
              bestUrl: first.itemWebUrl,
            };
          } else {
            liveAuditMap[part.id] = 'not-found';
          }
        } catch {
          offline = true;
          liveAuditMap[part.id] = 'offline';
          break;
        }
      }

      if (offline) {
        onToast('eBay AU Proxy offline — run `npm run proxy` in au-smash-quote to enable live price verification.');
      } else {
        onToast(`Checked ${checked} OEM parts on eBay Australia — found live AUD prices for ${matched}.`);
      }
    } finally {
      checkingLivePrices = false;
    }
  }

  const vinInfo = $derived(decodeVinInfo(estimate.header.vin, engine));

  const STATUS_OPTIONS: EstimateStatus[] = ['Draft', 'Quoted', 'Submitted', 'Approved', 'Revision'];
  const SUPPLY_TYPES: PartSupplyType[] = ['OEM', 'Aftermarket', 'Recycled', 'Stock', 'Sublet'];
  const LABOUR_SECTIONS: Array<{ key: LabourSectionKey; title: string; subtitle: string }> = [
    { key: 'rr', title: 'RR — Remove & Refit', subtitle: 'Disassembly, strip & refit operations' },
    { key: 'repair', title: 'Repair — Panel & Structural', subtitle: 'Metal repair, chassis pull, alignment' },
    { key: 'paint', title: 'Paint — Refinish & Materials', subtitle: 'Booth, colour match, clearcoat & blend' },
    { key: 'other', title: 'Other — Sublets & Levies', subtitle: 'Diagnostics, ADAS calibration, environmental levy' },
  ];

  function addLabourRow(section: LabourSectionKey, description = '', amountCents = 0, hoursHundredths = 0) {
    estimate[section].push({
      id: `${section}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      description,
      hoursHundredths,
      rateCents: hoursHundredths > 0 ? workshop.defaultLabourRateCents : 0,
      amountCents,
    });
    onMutate();
  }

  function removeLabourRow(section: LabourSectionKey, id: string) {
    estimate[section] = estimate[section].filter((r) => r.id !== id);
    onMutate();
  }

  function updateLabourAmount(section: LabourSectionKey, id: string, rawDollars: string) {
    const row = estimate[section].find((r) => r.id === id);
    if (!row) return;
    row.amountCents = parseDollarsToCents(rawDollars);
    onMutate();
  }

  function updateLabourHours(section: LabourSectionKey, id: string, rawHours: string) {
    const row = estimate[section].find((r) => r.id === id);
    if (!row) return;
    const hrs = Math.max(0, Number(rawHours) || 0);
    row.hoursHundredths = Math.round(hrs * 100);
    if (row.hoursHundredths > 0) {
      const rate = row.rateCents > 0 ? row.rateCents : workshop.defaultLabourRateCents;
      row.rateCents = rate;
      row.amountCents = engine.calcLabourLineCents(row.hoursHundredths, rate);
    }
    onMutate();
  }

  function addPartRow() {
    estimate.parts.push({
      id: `prt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      description: '',
      partNo: '',
      supplyType: 'OEM',
      supplier: '',
      markupBps: workshop.defaultPartsMarkupBps,
      qty: 1,
      unitPriceCents: 0,
    });
    onMutate();
  }

  function removePartRow(id: string) {
    estimate.parts = estimate.parts.filter((p) => p.id !== id);
    onMutate();
  }

  function updatePartPrice(id: string, rawDollars: string) {
    const part = estimate.parts.find((p) => p.id === id);
    if (!part) return;
    part.unitPriceCents = parseDollarsToCents(rawDollars);
    onMutate();
  }

  function updatePartMarkupPct(id: string, rawPct: string) {
    const part = estimate.parts.find((p) => p.id === id);
    if (!part) return;
    const pct = Math.max(0, Math.min(200, Number(rawPct) || 0));
    part.markupBps = Math.round(pct * 100);
    onMutate();
  }

  function applyGlobalMarkup(pct: number) {
    const bps = Math.round(Math.max(0, pct) * 100);
    for (const part of estimate.parts) {
      if (part.supplyType !== 'Stock') {
        part.markupBps = bps;
      }
    }
    onMutate();
    onToast(`Applied ${pct}% markup to all non-stock parts`);
  }

  function applyVinMakeYear() {
    if (vinInfo.makeGuess) {
      estimate.header.make = vinInfo.makeGuess;
    }
    if (vinInfo.modelGuess) {
      estimate.header.model = vinInfo.modelGuess;
    }
    if (vinInfo.modelYearGuess) {
      estimate.header.year = vinInfo.modelYearGuess;
    }
    if (vinInfo.makeGuess && vinInfo.modelGuess) {
      const curVeh = (estimate.header.vehicle || '').toLowerCase();
      if (!curVeh || !curVeh.includes(vinInfo.makeGuess.toLowerCase())) {
        estimate.header.vehicle = `${vinInfo.modelYearGuess} ${vinInfo.makeGuess} ${vinInfo.modelGuess}`.trim().toUpperCase();
      }
    }
    onMutate();
    onToast(
      `Decoded VIN (${vinInfo.wmi}): ${[vinInfo.modelYearGuess, vinInfo.makeGuess || 'Unknown', vinInfo.modelGuess].filter(Boolean).join(' ')}`
    );
  }

  let lastAutoDecodedVin = $state('');
  function handleVinInput() {
    const clean = (estimate.header.vin || '').trim().toUpperCase();
    if (clean.length === 17 && clean !== lastAutoDecodedVin && vinInfo.makeGuess) {
      lastAutoDecodedVin = clean;
      const hadMake = Boolean(estimate.header.make.trim());
      if (!hadMake) estimate.header.make = vinInfo.makeGuess;
      if (!hadMake && !estimate.header.model.trim() && vinInfo.modelGuess) estimate.header.model = vinInfo.modelGuess;
      if (!hadMake && !estimate.header.year.trim() && vinInfo.modelYearGuess) estimate.header.year = vinInfo.modelYearGuess;
      const curVeh = (estimate.header.vehicle || '').trim();
      if (!curVeh && vinInfo.modelGuess) {
        estimate.header.vehicle = `${vinInfo.modelYearGuess} ${vinInfo.makeGuess} ${vinInfo.modelGuess}`.trim().toUpperCase();
      }
    }
    onMutate();
  }

  function applyRepairPack(pack: VehicleRepairPack) {
    const stamp = Date.now();
    pack.rr.forEach((r, i) =>
      estimate.rr.push({ id: `pk-rr-${stamp}-${i}`, description: r.description, hoursHundredths: 0, rateCents: 0, amountCents: r.amountCents })
    );
    pack.repair.forEach((r, i) =>
      estimate.repair.push({ id: `pk-rep-${stamp}-${i}`, description: r.description, hoursHundredths: 0, rateCents: 0, amountCents: r.amountCents })
    );
    pack.paint.forEach((r, i) =>
      estimate.paint.push({ id: `pk-pnt-${stamp}-${i}`, description: r.description, hoursHundredths: 0, rateCents: 0, amountCents: r.amountCents })
    );
    pack.parts.forEach((p, i) =>
      estimate.parts.push({
        id: `pk-prt-${stamp}-${i}`,
        description: p.description,
        partNo: p.partNo,
        supplyType: p.supplyType,
        supplier: p.supplier,
        markupBps: workshop.defaultPartsMarkupBps,
        qty: p.qty,
        unitPriceCents: p.unitPriceCents,
      })
    );
    pack.other.forEach((r, i) =>
      estimate.other.push({ id: `pk-oth-${stamp}-${i}`, description: r.description, hoursHundredths: 0, rateCents: 0, amountCents: r.amountCents })
    );
    if (!estimate.header.vehicle) {
      estimate.header.vehicle = pack.vehicleLabel;
    }
    onMutate();
    onToast(`Injected "${pack.title}" lines into active estimate`);
  }

  function getSectionSubtotal(key: LabourSectionKey): number {
    if (key === 'rr') return totals.rrCents;
    if (key === 'repair') return totals.repairCents;
    if (key === 'paint') return totals.paintCents;
    return totals.otherCents;
  }
</script>

<!-- KPI Overview Strip -->
<section class="kpi-strip" aria-label="Estimate financial summary">
  <div class="kpi-box">
    <span class="kpi-box__label">Total Labour (RR + Repair + Paint)</span>
    <span class="kpi-box__val">{formatAud(totals.totalLabourCents)}</span>
  </div>
  <div class="kpi-box">
    <span class="kpi-box__label">Parts + M/Up ({estimate.parts.length} lines)</span>
    <span class="kpi-box__val">{formatAud(totals.partsWithMarkupCents)}</span>
  </div>
  <div class="kpi-box">
    <span class="kpi-box__label">Other / Sublets</span>
    <span class="kpi-box__val">{formatAud(totals.otherCents)}</span>
  </div>
  <div class="kpi-box">
    <span class="kpi-box__label">Ex-GST / 10% GST</span>
    <span class="kpi-box__val">{formatAud(totals.exGstCents)} <small style="font-size:0.72rem;color:#64748b;">+{formatAud(totals.gstCents)}</small></span>
  </div>
  <div class="kpi-box kpi-box--highlight">
    <span class="kpi-box__label">Grand Total (Inc GST)</span>
    <span class="kpi-box__val">{formatAud(totals.grandTotalCents)}</span>
  </div>
</section>

<!-- Vehicle, Owner & Insurance Header Card -->
<section class="card">
  <div class="card__header">
    <h2 class="card__title">
      Vehicle, Owner & Insurance Details
      <span class="pill--crimson">Estimate #{estimate.header.estimateNo || 'NEW'}</span>
      {#if vinInfo.status > 0}
        <span class="pill--emerald">{vinInfo.label}</span>
      {:else if estimate.header.vin}
        <span class="pill--aftermarket">{vinInfo.label}</span>
      {/if}
    </h2>
    <div style="display:flex;gap:0.5rem;align-items:center;">
      <select
        class="field__select"
        style="width:auto;padding:0.28rem 0.6rem;font-size:0.78rem;font-weight:600;"
        bind:value={estimate.header.status}
        onchange={onMutate}
        aria-label="Estimate status"
      >
        {#each STATUS_OPTIONS as st}
          <option value={st}>{st}</option>
        {/each}
      </select>
      <button class="btn btn--sm" type="button" onclick={() => (headerOpen = !headerOpen)}>
        {headerOpen ? 'Collapse' : 'Expand'}
      </button>
    </div>
  </div>

  {#if headerOpen}
    <div class="card__body" style="display:flex;flex-direction:column;gap:0.95rem;">
      <div class="grid-4">
        <label class="field">
          <span class="field__label">Estimate No</span>
          <input class="field__input field__input--mono" bind:value={estimate.header.estimateNo} oninput={onMutate} />
        </label>
        <label class="field">
          <span class="field__label">Quote Date (DD/MM/YYYY)</span>
          <input class="field__input field__input--mono" bind:value={estimate.header.quoteDate} oninput={onMutate} />
        </label>
        <label class="field">
          <span class="field__label">Reg No (Rego) &amp; AU State</span>
          <div style="display:flex;gap:0.35rem;">
            <input class="field__input field__input--mono" style="text-transform:uppercase;" bind:value={estimate.header.regNo} oninput={onMutate} placeholder="e.g. BCC298" />
            <select
              class="field__select"
              style="width:78px;padding:0.4rem 0.35rem;font-weight:700;"
              bind:value={selectedAuState}
              aria-label="Australian State"
            >
              {#each AU_STATE_REGO_PORTALS as st (st.state)}
                <option value={st.state}>{st.state}</option>
              {/each}
            </select>
          </div>
          <div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-top:0.2rem;font-size:0.7rem;">
            <a
              href={activeStatePortal.checkUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="pill--oem"
              style="text-decoration:none;"
              title={activeStatePortal.agency}
            >
              {activeStatePortal.state} Rego Check ↗
            </a>
            <a
              href={AU_PPSR_URL}
              target="_blank"
              rel="noopener noreferrer"
              class="pill--aftermarket"
              style="text-decoration:none;"
              title="Official Australian Government PPSR Written-Off Vehicle Search"
            >
              PPSR Write-Off ↗
            </a>
          </div>
        </label>
        <label class="field">
          <span class="field__label">VIN (17-char ISO-3779)</span>
          <div style="display:flex;gap:0.35rem;">
            <input
              class="field__input field__input--mono"
              style="text-transform:uppercase;"
              maxlength="17"
              bind:value={estimate.header.vin}
              oninput={handleVinInput}
              placeholder="e.g. JMFXTGF8WKZ010280"
            />
            {#if vinInfo.makeGuess}
              <button class="btn btn--sm" type="button" onclick={applyVinMakeYear} title="Auto-fill Make & Year from WMI">
                Decode
              </button>
            {/if}
          </div>
          {#if vinInfo.makeGuess}
            <small style="font-size:0.71rem;color:#0f766e;">
              WMI {vinInfo.wmi}: {vinInfo.makeGuess} · {vinInfo.originGuess}{vinInfo.modelYearGuess ? ` · MY${vinInfo.modelYearGuess}` : ''}
            </small>
          {/if}
          {#if estimate.header.vin.trim().length === 17}
            {@const encodedVin = encodeURIComponent(estimate.header.vin.trim().toUpperCase())}
            <div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-top:0.2rem;font-size:0.7rem;">
              <a
                href={`https://partsouq.com/en/search/all?q=${encodedVin}`}
                target="_blank"
                rel="noopener noreferrer"
                class="pill--oem"
                style="text-decoration:none;"
              >
                PartSouq EPC ↗
              </a>
              <a
                href={`https://7zap.com/en/search/?q=${encodedVin}`}
                target="_blank"
                rel="noopener noreferrer"
                class="pill--recycled"
                style="text-decoration:none;"
              >
                7zap VIN ↗
              </a>
              <a
                href="https://partsnavigator.com.au/"
                target="_blank"
                rel="noopener noreferrer"
                class="pill--stock"
                style="text-decoration:none;"
              >
                Parts Navigator AU ↗
              </a>
            </div>
          {/if}
        </label>
      </div>

      <div class="grid-4">
        <label class="field" style="grid-column: span 2;">
          <span class="field__label">Vehicle Description (Full Line for PDF)</span>
          <input class="field__input" bind:value={estimate.header.vehicle} oninput={onMutate} placeholder="MITSUBISHI OUTLANDER LS 7 SEATER ZL MY19 WAGON" />
        </label>
        <label class="field">
          <span class="field__label">Make (for Parts Search)</span>
          <input class="field__input" bind:value={estimate.header.make} oninput={onMutate} placeholder="Mitsubishi" />
        </label>
        <label class="field">
          <span class="field__label">Model / Series</span>
          <input class="field__input" bind:value={estimate.header.model} oninput={onMutate} placeholder="Outlander ZL MY19" />
        </label>
      </div>

      <div class="grid-4">
        <label class="field">
          <span class="field__label">Colour / Paint Code</span>
          <input class="field__input" bind:value={estimate.header.colour} oninput={onMutate} />
        </label>
        <label class="field">
          <span class="field__label">Odometer (km)</span>
          <input class="field__input field__input--mono" bind:value={estimate.header.odometer} oninput={onMutate} placeholder="e.g. 84,210 km" />
        </label>
        <label class="field">
          <span class="field__label">Owner Name</span>
          <input class="field__input" bind:value={estimate.header.owner} oninput={onMutate} />
        </label>
        <label class="field">
          <span class="field__label">Owner Address</span>
          <input class="field__input" bind:value={estimate.header.ownerAddress} oninput={onMutate} />
        </label>
      </div>

      <div class="grid-4">
        <label class="field">
          <span class="field__label">Insurance Company</span>
          <input class="field__input" bind:value={estimate.header.insurance} oninput={onMutate} placeholder="PRIVATE / AAMI / RACV / Allianz" />
        </label>
        <label class="field">
          <span class="field__label">Claim #</span>
          <input class="field__input field__input--mono" bind:value={estimate.header.claimNo} oninput={onMutate} />
        </label>
        <label class="field">
          <span class="field__label">Estimator / Assessor</span>
          <input class="field__input" bind:value={estimate.header.estimator} oninput={onMutate} />
        </label>
        <label class="field">
          <span class="field__label">Policy Excess ($ AUD)</span>
          <input
            class="field__input field__input--mono"
            value={formatPlainAud(estimate.header.excessCents)}
            onchange={(e) => {
              estimate.header.excessCents = parseDollarsToCents((e.currentTarget as HTMLInputElement).value);
              onMutate();
            }}
          />
        </label>
      </div>
    </div>
  {/if}
</section>

<!-- Supplementary Quote (Sup #1 / Strip-Down Diff) & AFCA / PPSR / PAV Bar -->
<section class="card" style="border-color:rgba(15,118,110,0.32);">
  <div class="card__header">
    <div>
      <h2 class="card__title">
        Supplementary Quote (Sup #1) Diff &amp; AFCA / PPSR Court Valuation
        {#if estimate.supBaseline}
          <span class="pill--emerald">
            Sup Variance: {supDeltaIncGstCents >= 0 ? '+' : ''}{formatAud(supDeltaIncGstCents)} Inc-GST
          </span>
        {/if}
        {#if afcaMedianPavCents > 0}
          <span class="pill--oem">Median PAV: {formatAud(afcaMedianPavCents)}</span>
        {/if}
      </h2>
      <small style="color:#64748b;font-size:0.75rem;">
        Lock original quote before tear-down to generate insurer-proof Supplementary Diff + AFCA/Court Market PAV &amp; PPSR evidence on Step 5 PDF.
      </small>
    </div>
    <div style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:center;">
      {#if !estimate.supBaseline}
        <button type="button" class="btn btn--sm btn--teal" onclick={lockOriginalSupplementarySnapshot}>
          📌 Lock Original Snapshot (Sup #1 Diff)
        </button>
      {:else}
        <button type="button" class="btn btn--sm" onclick={lockOriginalSupplementarySnapshot}>
          ↻ Re-Lock Baseline
        </button>
        <button type="button" class="btn btn--sm btn--danger" onclick={clearSupplementarySnapshot}>
          Clear Sup Diff
        </button>
      {/if}
      <button
        type="button"
        class="btn btn--sm"
        onclick={() => {
          ensureAfcaValuation();
          afcaOpen = !afcaOpen;
        }}
      >
        {afcaOpen ? 'Hide AFCA / PPSR Panel' : '⚖️ AFCA Market PAV & PPSR / WOVR'}
      </button>
    </div>
  </div>

  {#if estimate.supBaseline}
    <div class="card__body" style="padding:0.7rem 1.1rem;background:#f0fdfa;border-bottom:1px solid #ccfbf1;display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;font-size:0.82rem;">
      <div>
        <strong>Original Baseline:</strong> {formatAud(estimate.supBaseline.grandTotalCents)} Inc-GST
        <span style="color:#64748b;">({estimate.supBaseline.lineCount} lines)</span>
      </div>
      <div>
        <strong>Revised Total:</strong> {formatAud(totals.grandTotalCents)} Inc-GST
      </div>
      <div style="font-weight:700;color:#0f766e;">
        Net Supplementary Delta: {supDeltaIncGstCents >= 0 ? '+' : ''}{formatAud(supDeltaIncGstCents)} Inc-GST
        {#if supAddedPartNos.length > 0}
          <span style="font-weight:500;color:#334155;"> · +{supAddedPartNos.length} new part(s): {supAddedPartNos.slice(0, 4).join(', ')}</span>
        {/if}
      </div>
    </div>
  {/if}

  {#if afcaOpen && estimate.afcaValuation}
    <div class="card__body" style="display:flex;flex-direction:column;gap:0.8rem;">
      <div class="grid-4">
        <label class="field">
          <span class="field__label">RedBook PAV ($ AUD)</span>
          <input
            class="field__input field__input--mono"
            value={estimate.afcaValuation.redbookAudCents ? formatPlainAud(estimate.afcaValuation.redbookAudCents) : ''}
            placeholder="28500.00"
            onchange={(e) => {
              ensureAfcaValuation().redbookAudCents = parseDollarsToCents((e.currentTarget as HTMLInputElement).value);
              onMutate();
            }}
          />
        </label>
        <label class="field">
          <span class="field__label">Glass's Guide PAV ($ AUD)</span>
          <input
            class="field__input field__input--mono"
            value={estimate.afcaValuation.glassGuideAudCents ? formatPlainAud(estimate.afcaValuation.glassGuideAudCents) : ''}
            placeholder="27900.00"
            onchange={(e) => {
              ensureAfcaValuation().glassGuideAudCents = parseDollarsToCents((e.currentTarget as HTMLInputElement).value);
              onMutate();
            }}
          />
        </label>
        <label class="field">
          <span class="field__label">PPSR Certificate #</span>
          <input
            class="field__input field__input--mono"
            bind:value={estimate.afcaValuation.ppsrCertNo}
            oninput={onMutate}
            placeholder="e.g. 20261218-0049182"
          />
        </label>
        <label class="field">
          <span class="field__label">PPSR Encumbrance</span>
          <select class="field__select" bind:value={estimate.afcaValuation.ppsrEncumbrance} onchange={onMutate}>
            <option value="Clear">Clear (No Finance Owing)</option>
            <option value="Encumbered">Encumbered (Financier Interest)</option>
            <option value="Pending">Pending Verification</option>
          </select>
        </label>
      </div>

      <div class="grid-4">
        <label class="field">
          <span class="field__label">State WOVR Status</span>
          <select class="field__select" bind:value={estimate.afcaValuation.wovrStatus} onchange={onMutate}>
            <option value="Not Written-Off">Not Written-Off (Clear)</option>
            <option value="Repairable Write-Off">Repairable Write-Off (RWO)</option>
            <option value="Statutory Write-Off">Statutory Write-Off (SWO)</option>
          </select>
        </label>
        <label class="field">
          <span class="field__label">WOVR Jurisdiction</span>
          <select class="field__select" bind:value={estimate.afcaValuation.wovrState} onchange={onMutate}>
            {#each ['VIC', 'NSW', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'] as st}
              <option value={st}>{st}</option>
            {/each}
          </select>
        </label>
        <label class="field" style="grid-column: span 2;">
          <span class="field__label">Live AU Comparable #1 (Carsales / Dealer · Price &amp; Description)</span>
          <div style="display:flex;gap:0.4rem;">
            <input
              class="field__input"
              bind:value={estimate.afcaValuation.comp1Desc}
              oninput={onMutate}
              placeholder="2025 Chery Tiggo 4 Pro Ultimate · 18,400 km (VIC)"
            />
            <input
              class="field__input field__input--mono"
              style="width:120px;flex-shrink:0;"
              value={estimate.afcaValuation.comp1AudCents ? formatPlainAud(estimate.afcaValuation.comp1AudCents) : ''}
              placeholder="27990"
              onchange={(e) => {
                ensureAfcaValuation().comp1AudCents = parseDollarsToCents((e.currentTarget as HTMLInputElement).value);
                onMutate();
              }}
            />
          </div>
        </label>
      </div>

      <div class="grid-2">
        <label class="field">
          <span class="field__label">Live AU Comparable #2 (Description &amp; AUD Price)</span>
          <div style="display:flex;gap:0.4rem;">
            <input
              class="field__input"
              bind:value={estimate.afcaValuation.comp2Desc}
              oninput={onMutate}
              placeholder="Comparable #2 · km &amp; state"
            />
            <input
              class="field__input field__input--mono"
              style="width:120px;flex-shrink:0;"
              value={estimate.afcaValuation.comp2AudCents ? formatPlainAud(estimate.afcaValuation.comp2AudCents) : ''}
              placeholder="28990"
              onchange={(e) => {
                ensureAfcaValuation().comp2AudCents = parseDollarsToCents((e.currentTarget as HTMLInputElement).value);
                onMutate();
              }}
            />
          </div>
        </label>
        <label class="field">
          <span class="field__label">Live AU Comparable #3 (Description &amp; AUD Price)</span>
          <div style="display:flex;gap:0.4rem;">
            <input
              class="field__input"
              bind:value={estimate.afcaValuation.comp3Desc}
              oninput={onMutate}
              placeholder="Comparable #3 · km &amp; state"
            />
            <input
              class="field__input field__input--mono"
              style="width:120px;flex-shrink:0;"
              value={estimate.afcaValuation.comp3AudCents ? formatPlainAud(estimate.afcaValuation.comp3AudCents) : ''}
              placeholder="29490"
              onchange={(e) => {
                ensureAfcaValuation().comp3AudCents = parseDollarsToCents((e.currentTarget as HTMLInputElement).value);
                onMutate();
              }}
            />
          </div>
        </label>
      </div>
    </div>
  {/if}
</section>

<!-- Standard Australian Collision Labour Times Matrix -->
<section class="card">
  <div class="card__header">
    <h2 class="card__title">
      AU Standard Collision &amp; AS 5732 EV Labour Matrix ({AU_LABOUR_TIMES.length} Operations)
      <span class="pill--oem">{activeVehicleClass.label}</span>
    </h2>
    <div style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;">
      <button class="btn btn--sm" type="button" onclick={autoAdd2kPaintMaterials} title="Calculate standard Australian A$52/paint-hr 2K paint & consumables allowance">
        + Auto 2K Paint Materials
      </button>
      <button class="btn btn--sm" type="button" onclick={autoAddAs5732EvPack} title="Add Australian Standard AS 5732:2022 EV/Hybrid HV De-Power & Insulation Pack">
        + AS 5732 EV Safety Pack
      </button>
      <select
        class="field__select"
        style="width:auto;padding:0.28rem 0.55rem;font-size:0.78rem;font-weight:600;"
        bind:value={vehicleClassId}
        aria-label="Vehicle Class Multiplier"
      >
        {#each AU_VEHICLE_CLASSES as vc (vc.id)}
          <option value={vc.id}>{vc.label}</option>
        {/each}
      </select>
      <button class="btn btn--sm btn--teal" type="button" onclick={() => (labourMatrixOpen = !labourMatrixOpen)}>
        {labourMatrixOpen ? 'Hide Labour Times' : 'Browse Standard AU Hours'}
      </button>
    </div>
  </div>
  {#if labourMatrixOpen}
    <div class="card__body" style="display:flex;flex-direction:column;gap:0.7rem;">
      <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
        {#each (['Front End', 'Rear End', 'Side & Doors', 'Glass, Paint & ADAS', 'EV / Hybrid (AS 5732)'] as LabourCategory[]) as cat}
          <button
            type="button"
            class={labourMatrixCat === cat ? 'btn btn--sm btn--primary' : 'btn btn--sm'}
            onclick={() => (labourMatrixCat = cat)}
          >
            {cat}
          </button>
        {/each}
      </div>
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Operation</th>
              <th class="col-num">R&amp;R (hrs)</th>
              <th class="col-num">Repair (hrs)</th>
              <th class="col-num">Paint (hrs)</th>
              <th class="col-num">Est. AUD (@ {formatAud(workshop.defaultLabourRateCents || 11000)}/hr)</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {#each AU_LABOUR_TIMES.filter((x) => x.category === labourMatrixCat) as item (item.code)}
              {@const rrH = scaleLabourHours(item.rrHours, activeVehicleClass.multiplier)}
              {@const repH = scaleLabourHours(item.repairHours, activeVehicleClass.multiplier)}
              {@const pntH = scaleLabourHours(item.paintHours, activeVehicleClass.multiplier)}
              {@const totCents = engine.calcLabourLineCents(Math.round((rrH + repH + pntH) * 100), workshop.defaultLabourRateCents || 11000)}
              <tr>
                <td style="font-weight:600;font-size:0.8rem;">{item.description}</td>
                <td class="col-num">{rrH > 0 ? rrH.toFixed(1) : '—'}</td>
                <td class="col-num">{repH > 0 ? repH.toFixed(1) : '—'}</td>
                <td class="col-num">{pntH > 0 ? pntH.toFixed(1) : '—'}</td>
                <td class="col-num" style="font-weight:700;">{formatAud(totCents)}</td>
                <td>
                  <button type="button" class="btn btn--sm btn--teal" onclick={() => insertStandardLabourItem(item)}>
                    + Add
                  </button>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </div>
  {/if}
</section>

<!-- Quick Templates & Repair Packs Bar -->
<section class="card">
  <div class="card__header">
    <h2 class="card__title">Quick Templates & Pre-Built Repair Packs</h2>
    <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
      {#each VEHICLE_REPAIR_PACKS as pack (pack.id)}
        <button
          class="btn btn--sm btn--teal"
          type="button"
          onclick={() => applyRepairPack(pack)}
          title={pack.summary}
        >
          + Pack: {pack.title}
        </button>
      {/each}
    </div>
  </div>
  <div class="card__body" style="display:flex;flex-direction:column;gap:0.6rem;">
    <div style="display:flex;gap:0.4rem;flex-wrap:wrap;align-items:center;">
      <span style="font-size:0.74rem;font-weight:700;color:#64748b;text-transform:uppercase;">Quick Line Add:</span>
      {#each (['rr', 'repair', 'paint', 'other'] as LabourSectionKey[]) as sec}
        <button
          class="btn btn--sm"
          class:btn--primary={activeQuickSection === sec}
          type="button"
          onclick={() => (activeQuickSection = sec)}
        >
          {sec.toUpperCase()}
        </button>
      {/each}
    </div>
    <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
      {#each QUICK_LABOUR_TEMPLATES.filter((t) => t.section === activeQuickSection) as tpl (tpl.id)}
        <button
          class="btn btn--sm"
          type="button"
          onclick={() => {
            addLabourRow(tpl.section, tpl.description, tpl.amountCents, tpl.hoursHundredths ?? 0);
            onToast(`Added "${tpl.description}" (${formatAud(tpl.amountCents)})`);
          }}
        >
          + {tpl.description} ({formatAud(tpl.amountCents)})
        </button>
      {/each}
    </div>
  </div>
</section>

<!-- PARTS TABLE (Hero Feature: OEM Part No. + Markup + Supplier Lookup) -->
<section class="card">
  <div class="card__header">
    <div>
      <h2 class="card__title">
        Parts & OEM Part Numbers
        <span class="pill--oem">{estimate.parts.length} items</span>
        <span class="pill--stock">Sub Total + M/Up: {formatAud(totals.partsWithMarkupCents)}</span>
      </h2>
    </div>
    <div style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:center;">
      <button class="btn btn--sm" type="button" onclick={() => applyGlobalMarkup(0)}>M/Up 0%</button>
      <button class="btn btn--sm" type="button" onclick={() => applyGlobalMarkup(10)}>M/Up 10%</button>
      <button class="btn btn--sm" type="button" onclick={() => applyGlobalMarkup(15)}>M/Up 15%</button>
      <button
        class="btn btn--sm btn--teal"
        type="button"
        disabled={checkingLivePrices}
        onclick={verifyAllPartsOnEbayAu}
      >
        {checkingLivePrices ? 'Checking eBay AU...' : 'Verify Parts on eBay AU'}
      </button>
      <button class="btn btn--sm" type="button" onclick={onOpenPartsLookup}>
        Search OEM / Supplier Catalog
      </button>
      <button class="btn btn--sm btn--primary" type="button" onclick={addPartRow}>
        + Add Part Row
      </button>
    </div>
  </div>

  <div class="data-table-wrap">
    <table class="data-table">
      <thead>
        <tr>
          <th style="min-width:240px;">Part Description</th>
          <th style="width:160px;">OEM / Part No.</th>
          <th style="width:118px;">Supply Type</th>
          <th style="width:140px;">Supplier</th>
          <th class="col-num" style="width:76px;">M/Up %</th>
          <th class="col-num" style="width:68px;">Qty</th>
          <th class="col-num" style="width:105px;">Unit $</th>
          <th class="col-num" style="width:110px;">Line $</th>
          <th style="width:44px;"></th>
        </tr>
      </thead>
      <tbody>
        {#if estimate.parts.length === 0}
          <tr>
            <td colspan="9" style="text-align:center;padding:1.4rem;color:#64748b;">
              No parts added yet. Click <strong>Search OEM / Supplier Catalog</strong> or <strong>+ Add Part Row</strong>.
            </td>
          </tr>
        {/if}
        {#each estimate.parts as part (part.id)}
          {@const lineBase = engine.calcPartLineCents(part.unitPriceCents, part.qty)}
          {@const lineMk = engine.calcMarkupCents(lineBase, part.markupBps)}
          {@const liveHit = liveAuditMap[part.id]}
          <tr>
            <td>
              <input
                class="inline-input"
                bind:value={part.description}
                oninput={onMutate}
                placeholder="PART DESCRIPTION"
              />
              {#if liveHit && typeof liveHit === 'object'}
                <div style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;padding:0.15rem 0.45rem;font-size:0.72rem;color:#0f766e;">
                  <span>
                    eBay AU ({liveHit.bestSupplyType}): <strong>{formatAud(liveHit.bestExGstCents)}</strong> ex-GST · {liveHit.bestSupplier}
                  </span>
                  <button
                    class="btn btn--sm"
                    style="padding:0.12rem 0.42rem;font-size:0.68rem;"
                    type="button"
                    onclick={() => {
                      part.unitPriceCents = liveHit.bestExGstCents;
                      part.supplier = liveHit.bestSupplier;
                      onMutate();
                      onToast(`Updated ${part.partNo} to eBay AU price ${formatAud(liveHit.bestExGstCents)}`);
                    }}
                  >
                    Apply
                  </button>
                  {#if liveHit.bestUrl}
                    <a href={liveHit.bestUrl} target="_blank" rel="noopener noreferrer" style="color:#1d4ed8;font-weight:600;">
                      Listing ↗
                    </a>
                  {/if}
                </div>
              {:else if liveHit === 'not-found'}
                <div style="padding:0.1rem 0.45rem;font-size:0.7rem;color:#64748b;">
                  eBay AU: No exact listing for {part.partNo}
                </div>
              {/if}
            </td>
            <td>
              <input
                class="inline-input inline-input--mono"
                bind:value={part.partNo}
                oninput={onMutate}
                placeholder="MI-6410F220"
              />
            </td>
            <td>
              <select class="inline-input" bind:value={part.supplyType} onchange={onMutate}>
                {#each SUPPLY_TYPES as st}
                  <option value={st}>{st}</option>
                {/each}
              </select>
            </td>
            <td>
              <input
                class="inline-input"
                bind:value={part.supplier}
                oninput={onMutate}
                placeholder="Dealer / Supplier"
              />
            </td>
            <td class="col-num">
              <input
                class="inline-input inline-input--num"
                type="number"
                min="0"
                max="200"
                step="0.5"
                value={(part.markupBps / 100).toFixed(1)}
                onchange={(e) => updatePartMarkupPct(part.id, (e.currentTarget as HTMLInputElement).value)}
              />
            </td>
            <td class="col-num">
              <input
                class="inline-input inline-input--num"
                type="number"
                min="1"
                step="1"
                bind:value={part.qty}
                oninput={onMutate}
              />
            </td>
            <td class="col-num">
              <input
                class="inline-input inline-input--num"
                value={formatPlainAud(part.unitPriceCents)}
                onchange={(e) => updatePartPrice(part.id, (e.currentTarget as HTMLInputElement).value)}
              />
            </td>
            <td class="col-num" style="font-weight:700;">
              {formatAud(lineBase + lineMk)}
              {#if lineMk > 0}
                <div style="font-size:0.68rem;color:#0f766e;font-weight:500;">+{formatAud(lineMk)} m/up</div>
              {/if}
            </td>
            <td>
              <button
                class="btn btn--ghost btn--sm"
                type="button"
                onclick={() => removePartRow(part.id)}
                title="Remove part"
              >
                ×
              </button>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</section>

<!-- LABOUR & OTHER SECTIONS (RR, Repair, Paint, Other) -->
{#each LABOUR_SECTIONS as sec (sec.key)}
  <section class="card">
    <div class="card__header">
      <div>
        <h2 class="card__title">
          {sec.title}
          <span class="pill--stock">{estimate[sec.key].length} rows</span>
          <span class="pill--crimson">{formatAud(getSectionSubtotal(sec.key))}</span>
        </h2>
        <small style="color:#64748b;font-size:0.75rem;">{sec.subtitle}</small>
      </div>
      <button class="btn btn--sm" type="button" onclick={() => addLabourRow(sec.key)}>
        + Add {sec.key.toUpperCase()} Row
      </button>
    </div>

    <div class="data-table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Operation Description</th>
            {#if sec.key !== 'other'}
              <th class="col-num" style="width:95px;">Hrs (opt)</th>
            {/if}
            <th class="col-num" style="width:125px;">Amount ($ AUD)</th>
            <th style="width:44px;"></th>
          </tr>
        </thead>
        <tbody>
          {#if estimate[sec.key].length === 0}
            <tr>
              <td colspan={sec.key !== 'other' ? 4 : 3} style="text-align:center;padding:1rem;color:#64748b;">
                No {sec.key.toUpperCase()} items yet.
              </td>
            </tr>
          {/if}
          {#each estimate[sec.key] as row (row.id)}
            <tr>
              <td>
                <input
                  class="inline-input"
                  bind:value={row.description}
                  oninput={onMutate}
                  placeholder="OPERATION DESCRIPTION"
                />
              </td>
              {#if sec.key !== 'other'}
                <td class="col-num">
                  <input
                    class="inline-input inline-input--num"
                    type="number"
                    min="0"
                    step="0.25"
                    value={row.hoursHundredths > 0 ? formatHours(row.hoursHundredths) : ''}
                    placeholder="0.00"
                    onchange={(e) => updateLabourHours(sec.key, row.id, (e.currentTarget as HTMLInputElement).value)}
                  />
                </td>
              {/if}
              <td class="col-num">
                <input
                  class="inline-input inline-input--num"
                  style="font-weight:600;"
                  value={formatPlainAud(row.amountCents)}
                  onchange={(e) => updateLabourAmount(sec.key, row.id, (e.currentTarget as HTMLInputElement).value)}
                />
              </td>
              <td>
                <button
                  class="btn btn--ghost btn--sm"
                  type="button"
                  onclick={() => removeLabourRow(sec.key, row.id)}
                  title="Remove row"
                >
                  ×
                </button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </section>
{/each}

<!-- Assessor Notes & Financial Reconciliation Footer -->
<section class="grid-2">
  <div class="card">
    <div class="card__header">
      <h2 class="card__title">Assessor Notes & Scope Remarks</h2>
    </div>
    <div class="card__body">
      <textarea
        class="field__textarea"
        rows="5"
        bind:value={estimate.header.notes}
        oninput={onMutate}
        placeholder="Internal inspection remarks, supplement expectations, OEM backorder notes..."
      ></textarea>
      <div style="margin-top:0.55rem;font-size:0.73rem;color:#64748b;display:flex;justify-content:space-between;">
        <span>Deterministic Integrity Hash: <code>{totals.integrityHashHex}</code></span>
        <span>Labour Rate Default: {formatAud(workshop.defaultLabourRateCents)}/hr</span>
      </div>
    </div>
  </div>

  <div class="card">
    <div class="card__header">
      <h2 class="card__title">Australian GST & Grand Total Reconciliation</h2>
    </div>
    <div class="card__body" style="display:flex;flex-direction:column;gap:0.45rem;font-size:0.88rem;">
      <div style="display:flex;justify-content:space-between;">
        <span>Total Labour ({formatHours(totals.totalLabourHoursHundredths)} hrs)</span>
        <strong style="font-family:var(--mono,monospace);">{formatAud(totals.totalLabourCents)}</strong>
      </div>
      <div style="display:flex;justify-content:space-between;">
        <span>Parts Sub Total</span>
        <strong style="font-family:var(--mono,monospace);">{formatAud(totals.partsBaseCents)}</strong>
      </div>
      <div style="display:flex;justify-content:space-between;">
        <span>Parts Markup</span>
        <strong style="font-family:var(--mono,monospace);">{formatAud(totals.partsMarkupCents)}</strong>
      </div>
      <div style="display:flex;justify-content:space-between;">
        <span>Other / Sublets</span>
        <strong style="font-family:var(--mono,monospace);">{formatAud(totals.otherCents)}</strong>
      </div>
      <hr style="border:none;border-top:1px solid #dbe3ee;margin:0.25rem 0;" />
      <div style="display:flex;justify-content:space-between;">
        <span>Total (Ex-GST)</span>
        <strong style="font-family:var(--mono,monospace);">{formatAud(totals.exGstCents)}</strong>
      </div>
      <div style="display:flex;justify-content:space-between;">
        <span>GST (10%)</span>
        <strong style="font-family:var(--mono,monospace);">{formatAud(totals.gstCents)}</strong>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:1.1rem;color:#b91c1c;padding-top:0.3rem;border-top:2px solid #0f172a;">
        <strong>Grand Total (AUD Inc GST)</strong>
        <strong style="font-family:var(--mono,monospace);">{formatAud(totals.grandTotalCents)}</strong>
      </div>
      {#if totals.excessCents > 0}
        <div style="display:flex;justify-content:space-between;color:#0f766e;font-size:0.84rem;">
          <span>Net Insurer Payable (after {formatAud(totals.excessCents)} excess)</span>
          <strong style="font-family:var(--mono,monospace);">{formatAud(totals.netInsurerCents)}</strong>
        </div>
      {/if}
    </div>
  </div>
</section>
