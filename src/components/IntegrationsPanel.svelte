<script lang="ts">
  import { onMount } from 'svelte';
  import {
    fetchLearningProfileWithServer,
    resetLearningProfileWithServer,
    type AssessorLearningProfile,
    type LicenseSession,
  } from '../lib/apiClient';
  import {
    mergeCsvPricebook,
    parseSupplierPricebookText,
    SAMPLE_SUPPLIER_CSV,
    type PricebookSyncMode,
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
    licenseSession?: LicenseSession | null;
    onOpenBilling?: () => void;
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
    licenseSession = null,
    onOpenBilling,
    onSaveWorkshop,
    onUpdateCsvParts,
    onUpdateConnectors,
    onToast,
  }: Props = $props();

  const BRAND_COLOR_PRESETS = [
    { label: 'Crimson', hex: '#b91c1c' },
    { label: 'Navy', hex: '#0f172a' },
    { label: 'Teal', hex: '#0f766e' },
    { label: 'Cobalt', hex: '#1d4ed8' },
    { label: 'Amber', hex: '#b45309' },
    { label: 'Slate', hex: '#334155' },
  ];

  const isWhiteLabelSubscribed = $derived(
    Boolean(
      licenseSession?.valid &&
        ['STARTER', 'PRO', 'TEAM', 'PARTNER_7D', 'ADMIN'].includes(licenseSession.tier)
    )
  );

  const workshopAbnValid = $derived(
    workshop.abn.trim() ? engine.validateAbnAto(workshop.abn) : false
  );

  let csvPaste = $state('');
  let supplierLabel = $state('Dealer Trade Pricebook');
  let pricebookSyncMode = $state<PricebookSyncMode>('upsert');
  let healthMap = $state<Record<string, ProviderHealth | null>>({});
  let testingId = $state<string | null>(null);
  let uploadingLogo = $state(false);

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

  function applyMonthlyPricebookMerge(incoming: CatalogPart[], sourceName: string, skippedRows = 0) {
    const result = mergeCsvPricebook(csvParts, incoming, pricebookSyncMode);
    onUpdateCsvParts(result.parts);
    workshop.pricebookSyncedAt = result.syncedAt;
    workshop.pricebookSyncSource = sourceName;
    onSaveWorkshop(workshop);

    const modeMsg =
      pricebookSyncMode === 'upsert'
        ? `Monthly Upsert Sync: ${result.updatedCount} prices updated, ${result.addedCount} new SKUs added (${result.totalCount} total)`
        : pricebookSyncMode === 'replace'
          ? `Replaced pricebook with ${result.totalCount} unique SKUs from ${sourceName}`
          : `Appended ${result.addedCount} rows (${result.totalCount} total)`;
    onToast(`${modeMsg}${skippedRows ? ` · ${skippedRows} skipped` : ''}`);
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
      applyMonthlyPricebookMerge(parts, file.name, skippedRows);
    };
    reader.readAsText(file);
  }

  function importPastedCsv() {
    const { parts, skippedRows } = parseSupplierPricebookText(csvPaste, supplierLabel);
    if (parts.length === 0) {
      onToast('Paste CSV/TSV/JSON with Part No, Description, Price AUD columns first.');
      return;
    }
    applyMonthlyPricebookMerge(parts, supplierLabel || 'Pasted Monthly Pricebook', skippedRows);
    csvPaste = '';
  }

  function loadSampleCsv() {
    const { parts } = parseSupplierPricebookText(SAMPLE_SUPPLIER_CSV, 'AU Dealer Trade Sample');
    applyMonthlyPricebookMerge(parts, 'AU Dealer Trade Sample');
  }

  async function handleLogoUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (!file.type.startsWith('image/')) {
      onToast('Please upload a PNG, JPG, WebP, or SVG workshop logo image.');
      return;
    }
    uploadingLogo = true;
    try {
      const rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file'));
        reader.readAsDataURL(file);
      });

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Invalid image format'));
        el.src = rawDataUrl;
      });

      // Downscale cleanly to max 360x130px PNG for sharp 300-DPI A4 printing + fast cloud sync
      const maxW = 360;
      const maxH = 130;
      const ratio = Math.min(1, maxW / Math.max(1, img.width), maxH / Math.max(1, img.height));
      const targetW = Math.max(1, Math.round(img.width * ratio));
      const targetH = Math.max(1, Math.round(img.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      workshop.logoDataUrl = canvas.toDataURL('image/png');
      if (!workshop.brandAccentColor) workshop.brandAccentColor = '#b91c1c';
      onSaveWorkshop(workshop);
      onToast('Workshop logo saved & synced — active on all A4 PDF Estimates & Tax Invoices!');
    } catch {
      onToast('Could not process logo image. Try a standard PNG or JPG file.');
    } finally {
      uploadingLogo = false;
    }
  }

  function removeWorkshopLogo() {
    workshop.logoDataUrl = '';
    onSaveWorkshop(workshop);
    onToast('Removed workshop logo from PDF header.');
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

    <!-- White-Label PDF Logo & Brand Kit (Subscribers) -->
    <div style="border:1px solid #cbd5e1;border-radius:10px;padding:0.95rem;background:#f8fafc;display:flex;flex-direction:column;gap:0.8rem;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">
        <div>
          <strong style="font-size:0.92rem;color:#0f172a;">White-Label PDF Logo &amp; Workshop Branding</strong>
          <div style="font-size:0.75rem;color:#64748b;">
            Print every A4 Repair Estimate, ATO Tax Invoice &amp; Court Pack under your own workshop logo, accent colour, and EFT footer.
          </div>
        </div>
        {#if isWhiteLabelSubscribed}
          <span class="pill--emerald">White-Label PDF Active ({licenseSession?.tier})</span>
        {:else}
          <div style="display:flex;align-items:center;gap:0.45rem;">
            <span class="pill--aftermarket">Paid Plan Feature (Starter / Pro / Team)</span>
            {#if onOpenBilling}
              <button type="button" class="btn btn--sm btn--primary" onclick={onOpenBilling}>
                Unlock White-Label PDF →
              </button>
            {/if}
          </div>
        {/if}
      </div>

      <div style="display:flex;gap:1rem;flex-wrap:wrap;align-items:center;">
        <div style="min-width:190px;height:76px;border:1px dashed #94a3b8;border-radius:8px;background:#ffffff;display:flex;align-items:center;justify-content:center;padding:0.45rem 0.75rem;">
          {#if workshop.logoDataUrl}
            <img
              src={workshop.logoDataUrl}
              alt="Workshop Logo Preview"
              style="max-width:175px;max-height:62px;object-fit:contain;"
            />
          {:else}
            <span style="font-size:0.74rem;color:#64748b;text-align:center;">
              No workshop logo uploaded yet
            </span>
          {/if}
        </div>

        <div style="display:flex;flex-direction:column;gap:0.45rem;">
          <div style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:center;">
            <label class="btn btn--sm btn--primary" style="position:relative;overflow:hidden;">
              {uploadingLogo ? 'Optimizing Logo...' : '+ Upload Workshop Logo (PNG/JPG/SVG)'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                style="position:absolute;inset:0;opacity:0;cursor:pointer;"
                disabled={uploadingLogo}
                onchange={(e) => handleLogoUpload((e.currentTarget as HTMLInputElement).files)}
              />
            </label>
            {#if workshop.logoDataUrl}
              <button type="button" class="btn btn--sm btn--danger" onclick={removeWorkshopLogo}>
                Remove Logo
              </button>
            {/if}
          </div>
          <div style="display:flex;gap:0.35rem;flex-wrap:wrap;align-items:center;">
            <span style="font-size:0.74rem;color:#475569;font-weight:600;">PDF Accent Colour:</span>
            {#each BRAND_COLOR_PRESETS as preset (preset.hex)}
              <button
                type="button"
                title={preset.label}
                onclick={() => {
                  workshop.brandAccentColor = preset.hex;
                  onSaveWorkshop(workshop);
                }}
                style={`width:20px;height:20px;border-radius:999px;background:${preset.hex};border:${(workshop.brandAccentColor || '#b91c1c').toLowerCase() === preset.hex ? '2.5px solid #0f172a' : '1px solid #cbd5e1'};cursor:pointer;`}
              ></button>
            {/each}
            <input
              type="color"
              aria-label="Custom Brand Accent Colour"
              value={workshop.brandAccentColor || '#b91c1c'}
              onchange={(e) => {
                workshop.brandAccentColor = (e.currentTarget as HTMLInputElement).value;
                onSaveWorkshop(workshop);
              }}
              style="width:28px;height:22px;padding:0;border:none;background:transparent;cursor:pointer;"
            />
            <code style="font-size:0.72rem;color:#475569;">{workshop.brandAccentColor || '#b91c1c'}</code>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <label class="field">
          <span class="field__label">Workshop Tagline / Accreditation (Printed Under Name)</span>
          <input
            class="field__input"
            bind:value={workshop.brandTagline}
            oninput={() => onSaveWorkshop(workshop)}
            placeholder="e.g. VACC Accredited Collision & EV Repair Specialist"
          />
        </label>
        <label class="field">
          <span class="field__label">Custom PDF EFT / Bank / Warranty Footer Note</span>
          <input
            class="field__input"
            bind:value={workshop.brandFooterNote}
            oninput={() => onSaveWorkshop(workshop)}
            placeholder="e.g. EFT: BSB 063-000 | Acc 1234 5678 | Lifetime Workmanship Warranty"
          />
        </label>
      </div>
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

<!-- 2. Monthly CSV / Dealer Pricebook Sync -->
<section class="card">
  <div class="card__header">
    <div>
      <h2 class="card__title">
        Monthly Dealer CSV / JSON Pricebook Sync (Upsert by Part No)
        <span class="pill--oem">{csvParts.length} SKUs indexed</span>
        {#if workshop.pricebookSyncedAt}
          <span class="pill--emerald">
            Last Synced: {new Date(workshop.pricebookSyncedAt).toLocaleDateString('en-AU')} ({workshop.pricebookSyncSource || 'CSV'})
          </span>
        {/if}
      </h2>
      <small style="color:#64748b;font-size:0.76rem;">
        Upload your updated monthly dealer or PartsCheck price list (.csv, .tsv, or .json). Default <strong>Upsert Mode</strong> updates existing prices by Part No and adds new SKUs without creating duplicates.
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
            workshop.pricebookSyncedAt = undefined;
            workshop.pricebookSyncSource = undefined;
            onSaveWorkshop(workshop);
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
      <label class="field" style="min-width:220px;">
        <span class="field__label">Monthly Sync Mode</span>
        <select class="field__select" bind:value={pricebookSyncMode}>
          <option value="upsert">Upsert / Update Prices by Part No (Recommended)</option>
          <option value="replace">Replace Entire Pricebook (Full Monthly Wipe)</option>
          <option value="append">Append Rows Only</option>
        </select>
      </label>
      <label class="field" style="min-width:210px;">
        <span class="field__label">Default Supplier Name for Import</span>
        <input class="field__input" bind:value={supplierLabel} />
      </label>
      <label class="btn btn--primary" style="position:relative;overflow:hidden;">
        + Upload Monthly .CSV / .JSON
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
