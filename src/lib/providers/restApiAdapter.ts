import { buildApiUrl, getStoredLicenseKey } from '../apiClient';
import type {
  PartSearchQuery,
  PartSearchResult,
  PartsProvider,
  ProviderHealth,
  RestConnectorConfig,
} from '../types';
import { parseDollarsToCents } from '../wasmEngine';

function readNestedPath(obj: unknown, dotPath: string): unknown {
  if (!dotPath.trim()) return obj;
  let current: unknown = obj;
  for (const seg of dotPath.split('.')) {
    if (current && typeof current === 'object' && seg in (current as Record<string, unknown>)) {
      current = (current as Record<string, unknown>)[seg];
    } else {
      return undefined;
    }
  }
  return current;
}

/**
 * Production-ready pluggable REST / Proxy API adapter.
 * Connect any Australian parts network (PartsCheck, Burson EzyParts, Repco Navigator,
 * Capricorn OEM Dealer API, or a thin CORS proxy worker) via config — zero UI rewrites.
 */
export class RestApiPartsProvider implements PartsProvider {
  readonly id: string;
  readonly name: string;
  readonly kind = 'rest-api' as const;
  readonly enabled: boolean;
  private readonly config: RestConnectorConfig;

  constructor(config: RestConnectorConfig) {
    this.config = config;
    this.id = config.id;
    this.name = config.name;
    this.enabled = config.enabled && Boolean(config.endpointUrl.trim());
  }

  private buildHeaders(): HeadersInit {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    const licenseKey = getStoredLicenseKey();
    if (licenseKey && this.config.vendorPreset === 'ebay-au-live') {
      headers['X-AutoQuote-License'] = licenseKey;
    }
    if (this.config.authMode === 'bearer' && this.config.apiKey.trim()) {
      headers['Authorization'] = `Bearer ${this.config.apiKey.trim()}`;
    } else if (this.config.authMode === 'api-key-header' && this.config.apiKey.trim()) {
      const headerName = this.config.authHeaderName.trim() || 'X-API-Key';
      headers[headerName] = this.config.apiKey.trim();
    }
    return headers;
  }

  private resolveEndpoint(): URL {
    const raw = this.config.endpointUrl.trim();
    if (raw.startsWith('/')) {
      const resolved = buildApiUrl(raw);
      return new URL(resolved, typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:4323');
    }
    if (
      this.config.vendorPreset === 'ebay-au-live' &&
      raw.includes('127.0.0.1:4323/api/parts/search')
    ) {
      const resolved = buildApiUrl('/api/parts/search');
      return new URL(resolved, typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:4323');
    }
    return new URL(raw);
  }

  async searchParts(query: PartSearchQuery): Promise<PartSearchResult[]> {
    if (!this.enabled) return [];

    const url = this.resolveEndpoint();
    if (query.text.trim()) url.searchParams.set('q', query.text.trim());
    if (query.make?.trim()) url.searchParams.set('make', query.make.trim());
    if (query.model?.trim()) url.searchParams.set('model', query.model.trim());
    if (query.strictMake) url.searchParams.set('strictMake', '1');
    if (query.limit) url.searchParams.set('limit', String(query.limit));

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1500, this.config.timeoutMs || 6000));

    try {
      const res = await fetch(url.toString(), {
        method: 'GET',
        headers: this.buildHeaders(),
        signal: controller.signal,
      });
      if (!res.ok) {
        let serverMsg = `HTTP ${res.status} from ${this.name}`;
        try {
          const errJson = (await res.json()) as { error?: string };
          if (errJson?.error) serverMsg = errJson.error;
        } catch {
          // keep default
        }
        throw new Error(serverMsg);
      }
      const json = (await res.json()) as unknown;
      const rawItems = readNestedPath(json, this.config.responseMapping.itemsPath);
      const list = Array.isArray(rawItems) ? rawItems : Array.isArray(json) ? json : [];

      const map = this.config.responseMapping;
      const out: PartSearchResult[] = [];
      list.forEach((item, idx) => {
        if (!item || typeof item !== 'object') return;
        const partNo = String(readNestedPath(item, map.partNoField) ?? '').trim();
        const description = String(readNestedPath(item, map.descriptionField) ?? '').trim();
        if (!partNo && !description) return;
        const rawPrice = readNestedPath(item, map.priceAudField);
        const unitPriceCents =
          typeof rawPrice === 'number'
            ? Math.round(rawPrice * 100)
            : parseDollarsToCents(String(rawPrice ?? '0'));
        const stockVal = readNestedPath(item, map.stockField);
        const rawSupply = String(readNestedPath(item, 'supplyType') ?? 'OEM');
        const supplyType =
          rawSupply === 'OEM' ||
          rawSupply === 'Aftermarket' ||
          rawSupply === 'Recycled' ||
          rawSupply === 'Stock' ||
          rawSupply === 'Sublet'
            ? rawSupply
            : 'OEM';

        if (query.supplyType && query.supplyType !== 'ALL' && supplyType !== query.supplyType) {
          return;
        }

        const rawIncGst = readNestedPath(item, 'priceAudIncGst');
        const priceIncGstCents =
          typeof rawIncGst === 'number' && rawIncGst > 0 ? Math.round(rawIncGst * 100) : undefined;
        const supplierStr = String(readNestedPath(item, 'supplier') ?? this.name).trim() || this.name;
        const sourceUrl = String(readNestedPath(item, 'itemWebUrl') ?? '').trim() || undefined;
        const imageUrl = String(readNestedPath(item, 'imageUrl') ?? '').trim() || undefined;

        out.push({
          id: `${this.id}-${idx}-${partNo}`,
          partNo: (partNo || 'LIVE-API').toUpperCase(),
          description: (description || partNo).toUpperCase(),
          make: String(readNestedPath(item, map.makeField) ?? query.make ?? 'OEM').trim() || 'OEM',
          model: String(readNestedPath(item, map.modelField) ?? query.model ?? '').trim(),
          yearRange: 'LIVE AU',
          category: String(readNestedPath(item, 'condition') ?? 'Live Supplier API'),
          supplyType,
          supplier: supplierStr,
          unitPriceCents,
          priceIncGstCents,
          sourceUrl,
          imageUrl,
          inStock: stockVal !== false && stockVal !== 0 && stockVal !== 'out',
          leadTimeDays: 1,
          providerId: this.id,
          providerKind: 'rest-api',
          matchScore: 980 - idx,
        });
      });

      return out.slice(0, query.limit ?? 40);
    } finally {
      clearTimeout(timer);
    }
  }

  async healthCheck(): Promise<ProviderHealth> {
    if (!this.config.endpointUrl.trim()) {
      return {
        ok: false,
        latencyMs: 0,
        itemCount: 0,
        message: 'Awaiting supplier endpoint URL & credentials',
      };
    }

    const start = performance.now();
    try {
      const items = await this.searchParts({ text: 'BUMPER', limit: 3 });
      return {
        ok: true,
        latencyMs: Math.round(performance.now() - start),
        itemCount: items.length,
        message: `Connected (${items.length} sample parts returned)`,
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - start),
        itemCount: 0,
        message: err instanceof Error ? err.message : 'Connection failed (check CORS/proxy or API key)',
      };
    }
  }
}

export const DEFAULT_REST_CONNECTORS: RestConnectorConfig[] = [
  {
    id: 'conn-ebay-au-live',
    name: 'eBay Australia Live (EBAY_AU Official API)',
    vendorPreset: 'ebay-au-live',
    enabled: true,
    endpointUrl: '/api/parts/search',
    authMode: 'none',
    authHeaderName: 'Authorization',
    apiKey: '',
    timeoutMs: 9000,
    responseMapping: {
      itemsPath: 'items',
      partNoField: 'partNo',
      descriptionField: 'description',
      priceAudField: 'priceAudExGst',
      makeField: 'make',
      modelField: 'model',
      stockField: 'inStock',
    },
  },
  {
    id: 'conn-partscheck',
    name: 'PartsCheck AU (Proxy Slot)',
    vendorPreset: 'partscheck',
    enabled: false,
    endpointUrl: '',
    authMode: 'bearer',
    authHeaderName: 'Authorization',
    apiKey: '',
    timeoutMs: 6000,
    responseMapping: {
      itemsPath: 'data.parts',
      partNoField: 'oemPartNumber',
      descriptionField: 'description',
      priceAudField: 'listPriceAud',
      makeField: 'make',
      modelField: 'model',
      stockField: 'available',
    },
  },
  {
    id: 'conn-burson',
    name: 'Burson EzyParts (Trade API Slot)',
    vendorPreset: 'burson-ezyparts',
    enabled: false,
    endpointUrl: '',
    authMode: 'api-key-header',
    authHeaderName: 'X-API-Key',
    apiKey: '',
    timeoutMs: 6000,
    responseMapping: {
      itemsPath: 'items',
      partNoField: 'sku',
      descriptionField: 'name',
      priceAudField: 'tradePriceExGst',
      makeField: 'make',
      modelField: 'model',
      stockField: 'inStock',
    },
  },
  {
    id: 'conn-repco',
    name: 'Repco Navigator Pro (Trade API Slot)',
    vendorPreset: 'repco-navigator',
    enabled: false,
    endpointUrl: '',
    authMode: 'bearer',
    authHeaderName: 'Authorization',
    apiKey: '',
    timeoutMs: 6000,
    responseMapping: {
      itemsPath: 'results',
      partNoField: 'partNo',
      descriptionField: 'description',
      priceAudField: 'price',
      makeField: 'make',
      modelField: 'model',
      stockField: 'inStock',
    },
  },
  {
    id: 'conn-oem-dealer',
    name: 'Custom OEM Dealer / Capricorn Proxy',
    vendorPreset: 'capricorn-oem',
    enabled: false,
    endpointUrl: '',
    authMode: 'api-key-header',
    authHeaderName: 'X-Dealer-Token',
    apiKey: '',
    timeoutMs: 6000,
    responseMapping: {
      itemsPath: 'parts',
      partNoField: 'partNo',
      descriptionField: 'description',
      priceAudField: 'priceAud',
      makeField: 'make',
      modelField: 'model',
      stockField: 'inStock',
    },
  },
];
