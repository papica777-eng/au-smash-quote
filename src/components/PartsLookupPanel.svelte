<script lang="ts">
  import { onMount } from 'svelte';
  import { apiFetch } from '../lib/apiClient';
  import type { FederatedSearchResponse, PartsProviderRegistry } from '../lib/providers/providerRegistry';
  import type { Estimate, PartSearchResult, PartSupplyType, WorkshopProfile } from '../lib/types';
  import { formatAud } from '../lib/wasmEngine';

  interface Props {
    registry: PartsProviderRegistry;
    activeEstimate: Estimate;
    workshop: WorkshopProfile;
    catalogRevision: number;
    onAddPartToEstimate: (part: PartSearchResult, qty: number, markupBps: number) => void;
    onOpenIntegrations: () => void;
  }

  let {
    registry,
    activeEstimate,
    workshop,
    catalogRevision,
    onAddPartToEstimate,
    onOpenIntegrations,
  }: Props = $props();

  let searchText = $state('');
  let makeFilter = $state('');
  let modelFilter = $state('');
  let supplyFilter = $state<PartSupplyType | 'ALL'>('ALL');
  let qtyMap = $state<Record<string, number>>({});
  let loading = $state(false);
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let availableMakes = $state<string[]>([
    'Mitsubishi',
    'Toyota',
    'Ford',
    'Mazda',
    'Hyundai',
    'Kia',
    'Nissan',
    'Subaru',
    'Holden',
  ]);
  let availableModels = $state<string[]>([]);
  let masterDbStats = $state<{ makesCount: number; modelsCount: number; partsCount: number } | null>(null);
  let response = $state<FederatedSearchResponse>({
    results: [],
    elapsedMs: 0,
    providerSummaries: [],
  });

  async function loadModelsForMake(make: string) {
    if (!make) {
      availableModels = [];
      return;
    }
    try {
      const res = await apiFetch(`/api/vehicles/models?make=${encodeURIComponent(make)}`);
      if (res.ok) {
        const json = (await res.json()) as { models?: string[] };
        availableModels = Array.isArray(json.models) ? json.models : [];
      }
    } catch {
      availableModels = [];
    }
  }

  onMount(async () => {
    try {
      const [makesRes, statsRes] = await Promise.all([
        apiFetch('/api/vehicles/makes'),
        apiFetch('/api/catalog/stats'),
      ]);
      if (makesRes.ok) {
        const mJson = (await makesRes.json()) as { makes?: Array<{ make: string }> };
        if (Array.isArray(mJson.makes) && mJson.makes.length > 0) {
          availableMakes = mJson.makes.map((m) => m.make);
        }
      }
      if (statsRes.ok) {
        masterDbStats = (await statsRes.json()) as {
          makesCount: number;
          modelsCount: number;
          partsCount: number;
        };
      }
    } catch {
      // Fallback to default core makes if local proxy is offline
    }
  });

  const SUPPLY_OPTIONS: Array<PartSupplyType | 'ALL'> = [
    'ALL',
    'OEM',
    'Aftermarket',
    'Recycled',
    'Stock',
  ];

  const liveMarketStats = $derived.by(() => {
    const liveItems = response.results.filter((r) => r.providerKind === 'rest-api' && r.unitPriceCents > 0);
    if (liveItems.length === 0) return null;
    const sorted = liveItems.map((i) => i.unitPriceCents).sort((a, b) => a - b);
    return {
      count: sorted.length,
      minCents: sorted[0],
      medianCents: sorted[Math.floor(sorted.length / 2)],
      maxCents: sorted[sorted.length - 1],
    };
  });

  async function runSearch(includeLive = true) {
    loading = true;
    try {
      const enabledIds = registry
        .getProviders()
        .filter((p) => p.enabled && (includeLive || p.kind !== 'rest-api'))
        .map((p) => p.id);

      response = await registry.search({
        text: searchText,
        make: makeFilter,
        model: modelFilter,
        supplyType: supplyFilter,
        providerIds: enabledIds,
        limit: 80,
      });
    } finally {
      loading = false;
    }
  }

  $effect(() => {
    const mk = makeFilter;
    void loadModelsForMake(mk);
  });

  $effect(() => {
    const q = searchText.trim();
    const hasVehicleFilter = Boolean(makeFilter || modelFilter);
    void supplyFilter;
    void catalogRevision;

    if (debounceTimer) clearTimeout(debounceTimer);
    // Browse SQLite Master DB immediately when Make/Model is picked; debounce live text search >= 3 chars
    if (q.length === 0 && hasVehicleFilter) {
      void runSearch(true);
      return;
    }
    if (q.length < 3) {
      void runSearch(false);
      return;
    }
    debounceTimer = setTimeout(() => {
      void runSearch(true);
    }, 380);
  });

  function filterByActiveVehicle() {
    makeFilter = activeEstimate.header.make || '';
    const firstWordModel = (activeEstimate.header.model || '').split(/\s+/)[0] || '';
    modelFilter = firstWordModel;
    searchText = '';
  }

  function getQty(id: string): number {
    return Math.max(1, qtyMap[id] ?? 1);
  }

  function pillClass(st: PartSupplyType): string {
    if (st === 'OEM') return 'pill--oem';
    if (st === 'Aftermarket') return 'pill--aftermarket';
    if (st === 'Recycled') return 'pill--recycled';
    return 'pill--stock';
  }
</script>

<section class="card">
  <div class="card__header">
    <div>
      <h2 class="card__title">
        OEM & Live eBay Australia Parts Lookup
        <span class="pill--emerald">{response.results.length} matches in {response.elapsedMs} ms</span>
        {#if masterDbStats}
          <span class="pill--oem">
            AU Master DB: {masterDbStats.makesCount} makes · {masterDbStats.modelsCount} models · {masterDbStats.partsCount} parts
          </span>
        {/if}
      </h2>
      <small style="color:#64748b;font-size:0.76rem;">
        Type an OEM Part No. (e.g. <code>MI-6410F220</code>, <code>8651A253WB</code>, <code>5257A967</code>) or vehicle + part name to query Seed, CSV, and Live eBay Australia (<code>EBAY_AU</code>).
      </small>
    </div>
    <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
      {#if activeEstimate.header.make}
        <button class="btn btn--sm btn--teal" type="button" onclick={filterByActiveVehicle}>
          Match Active Vehicle ({activeEstimate.header.make})
        </button>
      {/if}
      <button class="btn btn--sm btn--primary" type="button" onclick={() => runSearch(true)}>
        Search Live eBay AU Now
      </button>
      {#if activeEstimate.header.vin.trim().length === 17}
        {@const vinEnc = encodeURIComponent(activeEstimate.header.vin.trim().toUpperCase())}
        <a
          class="btn btn--sm"
          style="text-decoration:none;"
          href={`https://partsouq.com/en/search/all?q=${vinEnc}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          PartSouq Diagrams ↗
        </a>
        <a
          class="btn btn--sm"
          style="text-decoration:none;"
          href={`https://7zap.com/en/search/?q=${vinEnc}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          7zap VIN ↗
        </a>
        <a
          class="btn btn--sm"
          style="text-decoration:none;"
          href="https://partsnavigator.com.au/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Parts Navigator AU ↗
        </a>
      {/if}
      <button class="btn btn--sm" type="button" onclick={onOpenIntegrations}>
        Supplier APIs & CSV
      </button>
    </div>
  </div>

  <div class="card__body" style="display:flex;flex-direction:column;gap:0.85rem;">
    <div class="grid-4">
      <label class="field">
        <span class="field__label">Search OEM Part No. / Keyword</span>
        <input
          class="field__input"
          bind:value={searchText}
          onkeydown={(e) => {
            if (e.key === 'Enter') void runSearch(true);
          }}
          placeholder="e.g. MI-6410F220, headlamp, bumper..."
        />
      </label>
      <label class="field">
        <span class="field__label">Vehicle Make ({availableMakes.length} AU)</span>
        <select
          class="field__select"
          bind:value={makeFilter}
          onchange={() => {
            modelFilter = '';
          }}
        >
          <option value="">All Makes</option>
          {#each availableMakes as mk}
            <option value={mk}>{mk}</option>
          {/each}
        </select>
      </label>
      <label class="field">
        <span class="field__label">Vehicle Model ({availableModels.length || 'Pick Make'})</span>
        <select class="field__select" bind:value={modelFilter} disabled={!makeFilter}>
          <option value="">All Models</option>
          {#each availableModels as md}
            <option value={md}>{md}</option>
          {/each}
        </select>
      </label>
      <label class="field">
        <span class="field__label">Supply Type</span>
        <select class="field__select" bind:value={supplyFilter}>
          {#each SUPPLY_OPTIONS as st}
            <option value={st}>{st === 'ALL' ? 'All Supply Types' : st}</option>
          {/each}
        </select>
      </label>
    </div>

    <!-- Live Australian Market Price Summary Bar -->
    {#if liveMarketStats}
      <div style="display:flex;gap:1rem;flex-wrap:wrap;align-items:center;padding:0.65rem 0.9rem;border-radius:8px;background:#f0fdfa;border:1px solid rgba(15,118,110,0.28);font-size:0.82rem;">
        <strong style="color:#0f766e;">Live eBay AU Market Benchmark ({liveMarketStats.count} listings, Ex-GST):</strong>
        <span>Min: <strong style="font-family:var(--mono,monospace);">{formatAud(liveMarketStats.minCents)}</strong></span>
        <span>Median: <strong style="font-family:var(--mono,monospace);">{formatAud(liveMarketStats.medianCents)}</strong></span>
        <span>Max: <strong style="font-family:var(--mono,monospace);">{formatAud(liveMarketStats.maxCents)}</strong></span>
      </div>
    {/if}

    <!-- Provider Provenance Bar -->
    <div style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:center;">
      <span style="font-size:0.72rem;font-weight:700;color:#64748b;text-transform:uppercase;">Active Sources:</span>
      {#each response.providerSummaries as ps (ps.id)}
        <span class={ps.error ? 'pill--crimson' : ps.kind === 'rest-api' ? 'pill--emerald' : 'pill--stock'}>
          {ps.name}: {ps.error ? 'Proxy offline (run npm run proxy)' : `${ps.count} hits`}
        </span>
      {/each}
    </div>
  </div>

  <div class="data-table-wrap">
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:155px;">OEM / Part No.</th>
          <th>Part Description</th>
          <th style="width:155px;">Vehicle / Scope</th>
          <th style="width:105px;">Type</th>
          <th style="width:175px;">Supplier / Source</th>
          <th class="col-num" style="width:120px;">Ex-GST AUD</th>
          <th class="col-num" style="width:62px;">Qty</th>
          <th style="width:132px;">Action</th>
        </tr>
      </thead>
      <tbody>
        {#if loading}
          <tr>
            <td colspan="8" style="text-align:center;padding:1.5rem;color:#64748b;">
              Querying local catalog & live eBay Australia (<code>EBAY_AU</code>)...
            </td>
          </tr>
        {:else if response.results.length === 0}
          <tr>
            <td colspan="8" style="text-align:center;padding:1.5rem;color:#64748b;">
              No matching parts found. Try another OEM part number or check that <code>npm run proxy</code> is running.
            </td>
          </tr>
        {:else}
          {#each response.results as item (item.id)}
            <tr>
              <td style="font-family:var(--mono,monospace);font-weight:700;color:#0f172a;">
                {item.partNo}
              </td>
              <td>
                <div style="display:flex;align-items:center;gap:0.6rem;">
                  {#if item.imageUrl}
                    <img
                      src={item.imageUrl}
                      alt={item.partNo}
                      style="width:42px;height:42px;object-fit:cover;border-radius:4px;border:1px solid #dbe3ee;flex-shrink:0;"
                    />
                  {/if}
                  <div>
                    <div style="font-weight:600;">{item.description}</div>
                    <small style="color:#64748b;font-size:0.72rem;">
                      {item.category} · {item.inStock ? 'In Stock' : 'Backorder'}
                      {#if item.sourceUrl}
                        · <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" style="color:#1d4ed8;font-weight:600;">View Listing ↗</a>
                      {/if}
                    </small>
                  </div>
                </div>
              </td>
              <td>
                <div>{item.make} {item.model}</div>
                <small style="color:#64748b;font-size:0.72rem;">{item.yearRange}</small>
              </td>
              <td>
                <span class={pillClass(item.supplyType)}>{item.supplyType}</span>
              </td>
              <td>
                <div style="font-size:0.8rem;">{item.supplier}</div>
                <small style="color:#64748b;font-size:0.7rem;text-transform:uppercase;">{item.providerKind}</small>
              </td>
              <td class="col-num" style="font-weight:700;">
                {formatAud(item.unitPriceCents)}
                {#if item.priceIncGstCents}
                  <div style="font-size:0.68rem;color:#64748b;font-weight:500;">inc {formatAud(item.priceIncGstCents)}</div>
                {/if}
              </td>
              <td class="col-num">
                <input
                  class="inline-input inline-input--num"
                  type="number"
                  min="1"
                  max="99"
                  value={getQty(item.id)}
                  onchange={(e) => {
                    qtyMap[item.id] = Math.max(1, Number((e.currentTarget as HTMLInputElement).value) || 1);
                  }}
                />
              </td>
              <td>
                <button
                  class="btn btn--sm btn--primary"
                  type="button"
                  onclick={() =>
                    onAddPartToEstimate(item, getQty(item.id), workshop.defaultPartsMarkupBps)
                  }
                >
                  + Add to Quote
                </button>
              </td>
            </tr>
          {/each}
        {/if}
      </tbody>
    </table>
  </div>
</section>
