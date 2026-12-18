<script lang="ts">
  import { onMount } from 'svelte';
  import {
    fetchLearningProfileWithServer,
    resetLearningProfileWithServer,
    type AssessorLearningProfile,
  } from '../lib/apiClient';
  import {
    parseSupplierPricebookText,
    SAMPLE_SUPPLIER_CSV,
  } from '../lib/providers/csvPricebookProvider';
  import { RestApiPartsProvider } from '../lib/providers/restApiAdapter';
  import type {
    CatalogPart,
    ProviderHealth,
    RestConnectorConfig,
    WorkshopProfile,
  } from '../lib/types';
  import { fallbackEngine, formatPlainAud, parseDollarsToCents } from '../lib/wasmEngine';
  import type { SmashWasmEngine } from '../lib/wasmEngine';

  interface Props {
    workshop: WorkshopProfile;
    csvParts: CatalogPart[];
    connectors: RestConnectorConfig[];
    engine?: SmashWasmEngine;
    onSaveWorkshop: (profile: WorkshopProfile) => void;
    onUpdateCsvParts: (parts: CatalogPart[]) => void;
    onUpdateConnectors: (configs: RestConnectorConfig[]) => void;
    onToast: (msg: string) => void;
  }

  let {
    workshop,
    csvParts,
    connectors,
    engine = fallbackEngine,
    onSaveWorkshop,
    onUpdateCsvParts,
    onUpdateConnectors,
    onToast,
  }: Props = $props();

  const workshopAbnValid = $derived(
    workshop.abn.trim() ? engine.validateAbnAto(workshop.abn) : false
  );

  let csvPaste = $state('');
  let supplierLabel = $state('Dealer Trade Pricebook');
  let healthMap = $state<Record<string, ProviderHealth | null>>({});
  let testingId = $state<string | null>(null);

  // Per-Workshop Isolated AI Self-Learning Profile (APP-compliant)
  let learningProfile = $state<AssessorLearningProfile>({
    privatePartsCount: 0,
    panelPriors: {},
    totalSamples: 0,
  });
  let resettingMemory = $state(false);

  const learnedPriorList = $derived(Object.values(learningProfile.panelPriors || {}));

  onMount(async () => {
    const prof = await fetchLearningProfileWithServer();
    if (prof) {
      learningProfile = prof;
    }
  });

  async function handleResetAiMemory() {
    resettingMemory = true;
    try {
      const res = await resetLearningProfileWithServer();
      if (res) {
        learningProfile = res;
        onToast('Private Workshop AI memory cleared (0 private parts, 0 panel priors).');
      } else {
        onToast('Could not reset AI memory — check your session and try again.');
      }
    } finally {
      resettingMemory = false;
    }
  }

  function handleCsvFile(files: FileList | null) {
    if (!files || files.length === 0) return;
    const file = files[0];
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const { parts, skippedRows } = parseSupplierPricebookText(text, supplierLabel || file.name);
      if (parts.length === 0) {
        onToast('No valid rows found. Ensure columns include Part No, Description, and Price AUD.');
        return;
      }
      onUpdateCsvParts([...csvParts, ...parts]);
      onToast(`Imported ${parts.length} parts from ${file.name}${skippedRows ? ` (${skippedRows} skipped)` : ''}`);
    };
    reader.readAsText(file);
  }

  function importPastedCsv() {
    const { parts, skippedRows } = parseSupplierPricebookText(csvPaste, supplierLabel);
    if (parts.length === 0) {
      onToast('Paste CSV/TSV/JSON with Part No, Description, Price AUD columns first.');
      return;
    }
    onUpdateCsvParts([...csvParts, ...parts]);
    csvPaste = '';
    onToast(`Indexed ${parts.length} parts into local supplier pricebook${skippedRows ? ` (${skippedRows} skipped)` : ''}`);
  }

  function loadSampleCsv() {
    const { parts } = parseSupplierPricebookText(SAMPLE_SUPPLIER_CSV, 'AU Dealer Trade Sample');
    onUpdateCsvParts(parts);
    onToast(`Loaded ${parts.length} sample AU dealer pricebook rows — now live in Parts Lookup!`);
  }

  async function testConnector(cfg: RestConnectorConfig) {
    testingId = cfg.id;
    try {
      const adapter = new RestApiPartsProvider({ ...cfg, enabled: true });
      healthMap[cfg.id] = await adapter.healthCheck();
    } finally {
      testingId = null;
    }
  }
</script>

<!-- 1. Workshop White-Label Profile -->
<section class="card">
  <div class="card__header">
    <div>
      <h2 class="card__title">Workshop White-Label Profile & Default Rates</h2>
      <small style="color:#64748b;font-size:0.76rem;">
        Updates the printable A4 PDF header, ABN, default hourly labour rate, and default parts markup immediately.
      </small>
    </div>
  </div>
  <div class="card__body" style="display:flex;flex-direction:column;gap:0.9rem;">
    <div class="grid-3">
      <label class="field">
        <span class="field__label">Workshop Trading Name</span>
        <input class="field__input" bind:value={workshop.businessName} oninput={() => onSaveWorkshop(workshop)} />
      </label>
      <label class="field">
        <span class="field__label">Legal Entity (Pty Ltd)</span>
        <input class="field__input" bind:value={workshop.legalEntity} oninput={() => onSaveWorkshop(workshop)} />
      </label>
      <label class="field">
        <span class="field__label">Australian Business Number (ABN)</span>
        <input class="field__input field__input--mono" bind:value={workshop.abn} oninput={() => onSaveWorkshop(workshop)} placeholder="45 652 310 793" />
        {#if workshop.abn.trim()}
          <small style={workshopAbnValid ? 'color:#15803d;font-size:0.72rem;font-weight:600;' : 'color:#b45309;font-size:0.72rem;font-weight:600;'}>
            {workshopAbnValid ? '✓ Valid ATO ABN (Modulus-89 Verified)' : '⚠ Invalid ABN checksum (enter 11-digit ATO ABN)'}
          </small>
        {/if}
      </label>
    </div>

    <div class="grid-3">
      <label class="field">
        <span class="field__label">Workshop Street Address</span>
        <input class="field__input" bind:value={workshop.address} oninput={() => onSaveWorkshop(workshop)} />
      </label>
      <label class="field">
        <span class="field__label">Phone</span>
        <input class="field__input field__input--mono" bind:value={workshop.phone} oninput={() => onSaveWorkshop(workshop)} />
      </label>
      <label class="field">
        <span class="field__label">Email</span>
        <input class="field__input" bind:value={workshop.email} oninput={() => onSaveWorkshop(workshop)} />
      </label>
    </div>

    <div class="grid-3">
      <label class="field">
        <span class="field__label">Default Hourly Labour Rate ($ AUD/hr)</span>
        <input
          class="field__input field__input--mono"
          value={formatPlainAud(workshop.defaultLabourRateCents)}
          onchange={(e) => {
            workshop.defaultLabourRateCents = parseDollarsToCents((e.currentTarget as HTMLInputElement).value);
            onSaveWorkshop(workshop);
          }}
        />
      </label>
      <label class="field">
        <span class="field__label">Default Parts Markup (%)</span>
        <input
          class="field__input field__input--mono"
          type="number"
          min="0"
          max="200"
          step="0.5"
          value={(workshop.defaultPartsMarkupBps / 100).toFixed(1)}
          onchange={(e) => {
            const pct = Math.max(0, Math.min(200, Number((e.currentTarget as HTMLInputElement).value) || 0));
            workshop.defaultPartsMarkupBps = Math.round(pct * 100);
            onSaveWorkshop(workshop);
          }}
        />
      </label>
      <label class="field">
        <span class="field__label">Tax Regime</span>
        <input class="field__input" value="Australian GST (10%)" disabled />
      </label>
    </div>
  </div>
</section>

<!-- 1B. Private Workshop AI Self-Learning Memory (APP-Compliant & Isolated) -->
<section class="card">
  <div class="card__header">
    <div>
      <h2 class="card__title">
        Private Workshop AI Self-Learning Memory
        <span class="pill--emerald">100% Tenant-Isolated · APP Compliant</span>
      </h2>
      <small style="color:#64748b;font-size:0.76rem;">
        AutoQuote AU automatically learns your workshop's own Capricorn/Pentana OEM prices, edited quotes, and assessor Replace vs Repair preferences as you work — strictly locked to your account and NEVER shared with any other workshop.
      </small>
    </div>
    <button
      class="btn btn--sm btn--danger"
      type="button"
      disabled={resettingMemory || (learningProfile.privatePartsCount === 0 && learningProfile.totalSamples === 0)}
      onclick={handleResetAiMemory}
    >
      {resettingMemory ? 'Resetting...' : 'Reset My AI Memory'}
    </button>
  </div>
  <div class="card__body" style="display:flex;flex-direction:column;gap:0.75rem;">
    <div class="grid-3">
      <div style="border:1px solid #dbe3ee;border-radius:8px;padding:0.75rem;background:#f8fafc;">
        <div style="font-size:0.72rem;text-transform:uppercase;color:#64748b;font-weight:700;">Learned Private OEM Parts</div>
        <div style="font-size:1.35rem;font-weight:800;color:#0f172a;margin-top:0.2rem;">{learningProfile.privatePartsCount}</div>
        <small style="color:#475569;font-size:0.72rem;">Auto-memorised from your Capricorn PDFs &amp; saved quotes</small>
      </div>
      <div style="border:1px solid #dbe3ee;border-radius:8px;padding:0.75rem;background:#f8fafc;">
        <div style="font-size:0.72rem;text-transform:uppercase;color:#64748b;font-weight:700;">Assessor Panel Priors</div>
        <div style="font-size:1.35rem;font-weight:800;color:#0f172a;margin-top:0.2rem;">{learnedPriorList.length}</div>
        <small style="color:#475569;font-size:0.72rem;">{learningProfile.totalSamples} recorded Step 4 panel decisions</small>
      </div>
      <div style="border:1px solid #dbe3ee;border-radius:8px;padding:0.75rem;background:#f0fdf4;">
        <div style="font-size:0.72rem;text-transform:uppercase;color:#15803d;font-weight:700;">Privacy Boundary</div>
        <div style="font-size:0.9rem;font-weight:700;color:#166534;margin-top:0.25rem;">Zero Cross-Tenant Leakage</div>
        <small style="color:#166534;font-size:0.72rem;">Scoped exclusively to your workshop owner_key in AU SQLite</small>
      </div>
    </div>

    {#if learnedPriorList.length > 0}
      <div style="display:flex;flex-wrap:wrap;gap:0.4rem;">
        {#each learnedPriorList as pr (pr.panelCode)}
          <span class="pill--stock" style="font-size:0.72rem;">
            {pr.panelCode}: {pr.preferredAction || 'Learned'} ({pr.replaceVotes}R / {pr.repairVotes}Rep · n={pr.samplesCount})
          </span>
        {/each}
      </div>
    {/if}
  </div>
</section>

<!-- 2. Instant CSV / Dealer Pricebook Importer -->
<section class="card">
  <div class="card__header">
    <div>
      <h2 class="card__title">
        Dealer CSV / JSON Pricebook Importer (Day-1 Data Integration)
        <span class="pill--oem">{csvParts.length} custom rows indexed</span>
      </h2>
      <small style="color:#64748b;font-size:0.76rem;">
        Drop any Australian OEM dealer or aftermarket wholesaler price list (.csv, .tsv, or .json) to make it instantly searchable in Parts Lookup.
      </small>
    </div>
    <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
      <button class="btn btn--sm btn--teal" type="button" onclick={loadSampleCsv}>
        Load Sample AU Dealer CSV
      </button>
      {#if csvParts.length > 0}
        <button
          class="btn btn--sm btn--danger"
          type="button"
          onclick={() => {
            onUpdateCsvParts([]);
            onToast('Cleared custom CSV pricebook');
          }}
        >
          Clear Pricebook
        </button>
      {/if}
    </div>
  </div>

  <div class="card__body" style="display:flex;flex-direction:column;gap:0.85rem;">
    <div style="display:flex;gap:0.75rem;flex-wrap:wrap;align-items:flex-end;">
      <label class="field" style="min-width:240px;">
        <span class="field__label">Default Supplier Name for Import</span>
        <input class="field__input" bind:value={supplierLabel} />
      </label>
      <label class="btn btn--primary" style="position:relative;overflow:hidden;">
        + Upload Supplier .CSV / .JSON
        <input
          type="file"
          accept=".csv,.tsv,.txt,.json"
          style="position:absolute;inset:0;opacity:0;cursor:pointer;"
          onchange={(e) => handleCsvFile((e.currentTarget as HTMLInputElement).files)}
        />
      </label>
    </div>

    <label class="field">
      <span class="field__label">Or Paste CSV / TSV / JSON Rows Directly</span>
      <textarea
        class="field__textarea field__input--mono"
        rows="4"
        bind:value={csvPaste}
        placeholder="Part No,Description,Make,Model,Price AUD,Supply Type&#10;MI-6402A397,FRONT BUMPER LOWER VALANCE,Mitsubishi,Outlander ZL,318.50,OEM"
      ></textarea>
    </label>
    <div>
      <button class="btn btn--sm" type="button" onclick={importPastedCsv}>
        Parse & Index Pasted Rows
      </button>
    </div>
  </div>
</section>

<!-- 3. Pluggable Live Supplier REST API Connectors -->
<section class="card">
  <div class="card__header">
    <div>
      <h2 class="card__title">
        Live Australian Supplier API Connectors (Plug & Play Slots)
      </h2>
      <small style="color:#64748b;font-size:0.76rem;">
        Pre-wired REST/Proxy adapters for PartsCheck, Burson EzyParts, Repco Navigator, and OEM Dealer feeds. Drop in credentials once the client confirms his suppliers.
      </small>
    </div>
  </div>

  <div class="card__body" style="display:flex;flex-direction:column;gap:0.9rem;">
    {#each connectors as cfg (cfg.id)}
      {@const health = healthMap[cfg.id]}
      <div style="border:1px solid #dbe3ee;border-radius:8px;padding:0.9rem;background:#f8fafc;display:flex;flex-direction:column;gap:0.7rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:0.6rem;">
            <input
              type="checkbox"
              bind:checked={cfg.enabled}
              onchange={() => onUpdateConnectors(connectors)}
              id={`en-${cfg.id}`}
            />
            <label for={`en-${cfg.id}`} style="font-weight:700;cursor:pointer;">{cfg.name}</label>
            <span class={cfg.enabled && cfg.endpointUrl ? 'pill--emerald' : 'pill--stock'}>
              {cfg.enabled && cfg.endpointUrl ? 'Enabled' : 'Standby Slot'}
            </span>
          </div>
          <button
            class="btn btn--sm"
            type="button"
            disabled={testingId === cfg.id}
            onclick={() => testConnector(cfg)}
          >
            {testingId === cfg.id ? 'Testing...' : 'Test Connection'}
          </button>
        </div>

        <div class="grid-3">
          <label class="field">
            <span class="field__label">Endpoint URL (Direct or Proxy Worker)</span>
            <input
              class="field__input field__input--mono"
              bind:value={cfg.endpointUrl}
              oninput={() => onUpdateConnectors(connectors)}
              placeholder="https://api.your-proxy.au/v1/parts/search"
            />
          </label>
          <label class="field">
            <span class="field__label">Auth Mode</span>
            <select class="field__select" bind:value={cfg.authMode} onchange={() => onUpdateConnectors(connectors)}>
              <option value="bearer">Bearer Token</option>
              <option value="api-key-header">API Key Header ({cfg.authHeaderName})</option>
              <option value="none">None (Open / Local Proxy)</option>
            </select>
          </label>
          <label class="field">
            <span class="field__label">API Key / Token (Stored Locally Only)</span>
            <input
              class="field__input field__input--mono"
              type="password"
              bind:value={cfg.apiKey}
              oninput={() => onUpdateConnectors(connectors)}
              placeholder="••••••••••••"
            />
          </label>
        </div>

        <div style="font-size:0.74rem;color:#64748b;display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.4rem;">
          <span>
            JSON Mapping: <code>{cfg.responseMapping.itemsPath}</code> →
            <code>{cfg.responseMapping.partNoField}</code>,
            <code>{cfg.responseMapping.descriptionField}</code>,
            <code>{cfg.responseMapping.priceAudField}</code>
          </span>
          {#if health}
            <span style="font-weight:600;color:{health.ok ? '#15803d' : '#b91c1c'};">
              {health.message} ({health.latencyMs} ms)
            </span>
          {/if}
        </div>
      </div>
    {/each}
  </div>
</section>
