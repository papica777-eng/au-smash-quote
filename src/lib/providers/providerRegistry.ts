import type {
  CatalogPart,
  PartSearchQuery,
  PartSearchResult,
  PartsProvider,
  RestConnectorConfig,
} from '../types';
import { CsvPricebookProvider } from './csvPricebookProvider';
import { RestApiPartsProvider } from './restApiAdapter';
import { SeedCatalogProvider } from './seedCatalogProvider';

export interface FederatedSearchResponse {
  results: PartSearchResult[];
  elapsedMs: number;
  providerSummaries: Array<{
    id: string;
    name: string;
    kind: string;
    count: number;
    error?: string;
  }>;
}

export class PartsProviderRegistry {
  private providers: PartsProvider[] = [];

  constructor(csvParts: CatalogPart[], restConfigs: RestConnectorConfig[], enableSeed = true) {
    this.rebuild(csvParts, restConfigs, enableSeed);
  }

  rebuild(csvParts: CatalogPart[], restConfigs: RestConnectorConfig[], enableSeed = true): void {
    const next: PartsProvider[] = [
      new SeedCatalogProvider(enableSeed),
      new CsvPricebookProvider(csvParts, true),
    ];
    for (const cfg of restConfigs) {
      next.push(new RestApiPartsProvider(cfg));
    }
    this.providers = next;
  }

  getProviders(): PartsProvider[] {
    return this.providers;
  }

  async search(query: PartSearchQuery): Promise<FederatedSearchResponse> {
    const start = performance.now();
    const active = this.providers.filter((p) => {
      if (!p.enabled) return false;
      if (query.providerIds && query.providerIds.length > 0) {
        return query.providerIds.includes(p.id);
      }
      return true;
    });

    const settled = await Promise.allSettled(active.map((p) => p.searchParts(query)));

    const merged: PartSearchResult[] = [];
    const seenKeys = new Set<string>();
    const providerSummaries: FederatedSearchResponse['providerSummaries'] = [];

    settled.forEach((res, idx) => {
      const prov = active[idx];
      if (res.status === 'fulfilled') {
        providerSummaries.push({
          id: prov.id,
          name: prov.name,
          kind: prov.kind,
          count: res.value.length,
        });
        for (const item of res.value) {
          const dedupKey = `${item.providerId}::${item.partNo}::${item.description}`;
          if (!seenKeys.has(dedupKey)) {
            seenKeys.add(dedupKey);
            merged.push(item);
          }
        }
      } else {
        providerSummaries.push({
          id: prov.id,
          name: prov.name,
          kind: prov.kind,
          count: 0,
          error: res.reason instanceof Error ? res.reason.message : 'Provider query failed',
        });
      }
    });

    merged.sort((a, b) => b.matchScore - a.matchScore || a.unitPriceCents - b.unitPriceCents);

    return {
      results: merged.slice(0, query.limit ?? 80),
      elapsedMs: Math.max(0.1, Number((performance.now() - start).toFixed(1))),
      providerSummaries,
    };
  }
}
