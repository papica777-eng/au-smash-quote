import type {
  CatalogPart,
  PartSearchQuery,
  PartSearchResult,
  PartSupplyType,
  PartsProvider,
  ProviderHealth,
} from '../types';
import { parseDollarsToCents } from '../wasmEngine.ts';
import { scoreCatalogMatch } from './seedCatalogProvider.ts';

export const SAMPLE_SUPPLIER_CSV = `Part No,Description,Make,Model,Year,Category,Supply Type,Supplier,Price AUD,In Stock
MI-6402A397,FRONT BUMPER LOWER VALANCE,Mitsubishi,Outlander ZL MY19,2018-2021,Front Bumper,OEM,Pakenham Dealer Pricebook,318.50,true
MI-8301D149,L/H LED HEADLAMP ASSY,Mitsubishi,Outlander ZL MY19,2018-2021,Lighting,OEM,Pakenham Dealer Pricebook,1145.00,true
MI-5900A722,BONNET PANEL ASSY (PRIMED),Mitsubishi,Outlander ZL MY19,2018-2021,Panels,OEM,Pakenham Dealer Pricebook,968.40,true
TY-521590K945,REAR STEP BUMPER CHROME BAR,Toyota,Hilux GUN126R,2020-2024,Rear Bumper,OEM,Melbourne Toyota Trade,745.00,true
SUB-57704SJ000,FRONT BUMPER BAR COVER,Subaru,Forester SK,2019-2024,Front Bumper,OEM,VIC Subaru Trade,692.20,true
AM-MZ-CX5-GUARD-LH,L/H FRONT GUARD PANEL (CAPA),Mazda,CX-5 KF,2017-2024,Panels,Aftermarket,AU Panel Wholesale,265.00,true`;

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normalizeSupplyType(raw: string): PartSupplyType {
  const up = raw.trim().toUpperCase();
  if (up.includes('AFTER') || up === 'AM' || up === 'CAPA' || up === 'NSF') return 'Aftermarket';
  if (up.includes('RECYC') || up.includes('USED') || up.includes('SECOND')) return 'Recycled';
  if (up.includes('STOCK') || up.includes('SUNDR')) return 'Stock';
  if (up.includes('SUBLET')) return 'Sublet';
  return 'OEM';
}

export function parseSupplierPricebookText(
  rawText: string,
  defaultSupplier = 'Uploaded CSV Pricebook'
): { parts: CatalogPart[]; skippedRows: number } {
  const trimmed = rawText.trim();
  if (!trimmed) return { parts: [], skippedRows: 0 };

  // JSON array support
  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed) as Array<Record<string, unknown>>;
      const parts: CatalogPart[] = [];
      let skipped = 0;
      arr.forEach((row, idx) => {
        const partNo = String(row.partNo ?? row.part_no ?? row.sku ?? row.code ?? '').trim();
        const description = String(row.description ?? row.name ?? row.title ?? '').trim();
        if (!partNo || !description) {
          skipped++;
          return;
        }
        const priceCents =
          typeof row.unitPriceCents === 'number'
            ? Math.round(row.unitPriceCents)
            : parseDollarsToCents(String(row.price ?? row.priceAud ?? row.tradePrice ?? '0'));
        parts.push({
          id: `csv-json-${idx}-${partNo}`,
          partNo: partNo.toUpperCase(),
          description: description.toUpperCase(),
          make: String(row.make ?? 'Universal').trim() || 'Universal',
          model: String(row.model ?? 'All Models').trim() || 'All Models',
          yearRange: String(row.yearRange ?? row.year ?? 'ALL').trim() || 'ALL',
          category: String(row.category ?? 'General').trim() || 'General',
          supplyType: normalizeSupplyType(String(row.supplyType ?? row.type ?? 'OEM')),
          supplier: String(row.supplier ?? defaultSupplier).trim() || defaultSupplier,
          unitPriceCents: priceCents,
          inStock: row.inStock !== false,
          leadTimeDays: Number(row.leadTimeDays ?? 1) || 1,
          providerId: 'csv-pricebook',
          providerKind: 'csv-pricebook',
        });
      });
      return { parts, skippedRows: skipped };
    } catch {
      return { parts: [], skippedRows: 1 };
    }
  }

  // CSV / TSV parsing
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return { parts: [], skippedRows: lines.length };

  const headerLine = lines[0];
  const delimiter = headerLine.includes('\t')
    ? '\t'
    : headerLine.includes(';') && !headerLine.includes(',')
      ? ';'
      : ',';
  const headers = splitCsvLine(headerLine, delimiter).map((h) =>
    h.toLowerCase().replace(/[^a-z0-9]/g, '')
  );

  const findCol = (aliases: string[]): number =>
    headers.findIndex((h) => aliases.some((a) => h === a || h.includes(a)));

  const colPartNo = findCol(['partno', 'partnumber', 'oem', 'sku', 'code']);
  const colDesc = findCol(['description', 'partname', 'name', 'item', 'title']);
  const colPrice = findCol(['priceaud', 'unitprice', 'tradeprice', 'price', 'rrp', 'cost', 'aud']);
  const colMake = findCol(['make', 'brand', 'manufacturer']);
  const colModel = findCol(['model', 'series', 'vehicle']);
  const colYear = findCol(['year', 'yearrange', 'my']);
  const colCat = findCol(['category', 'group', 'section']);
  const colType = findCol(['supplytype', 'type', 'grade', 'origin']);
  const colSupplier = findCol(['supplier', 'vendor', 'dealer']);
  const colStock = findCol(['instock', 'stock', 'avail']);

  const parts: CatalogPart[] = [];
  let skippedRows = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    const partNo = (colPartNo >= 0 ? cols[colPartNo] : cols[0] ?? '').trim();
    const description = (colDesc >= 0 ? cols[colDesc] : cols[1] ?? '').trim();
    const rawPrice = (colPrice >= 0 ? cols[colPrice] : cols[2] ?? '0').trim();

    if (!partNo || !description) {
      skippedRows++;
      continue;
    }

    const stockVal = colStock >= 0 ? (cols[colStock] ?? '').toLowerCase() : 'true';
    const inStock = !['false', '0', 'no', 'out', 'backorder'].includes(stockVal);

    parts.push({
      id: `csv-${i}-${partNo}`,
      partNo: partNo.toUpperCase(),
      description: description.toUpperCase(),
      make: (colMake >= 0 ? cols[colMake] : '')?.trim() || 'Universal',
      model: (colModel >= 0 ? cols[colModel] : '')?.trim() || 'All Models',
      yearRange: (colYear >= 0 ? cols[colYear] : '')?.trim() || 'ALL',
      category: (colCat >= 0 ? cols[colCat] : '')?.trim() || 'General',
      supplyType: normalizeSupplyType(colType >= 0 ? (cols[colType] ?? 'OEM') : 'OEM'),
      supplier: (colSupplier >= 0 ? cols[colSupplier] : '')?.trim() || defaultSupplier,
      unitPriceCents: parseDollarsToCents(rawPrice),
      inStock,
      leadTimeDays: inStock ? 1 : 5,
      providerId: 'csv-pricebook',
      providerKind: 'csv-pricebook',
    });
  }

  return { parts, skippedRows };
}

export type PricebookSyncMode = 'upsert' | 'replace' | 'append';

export interface PricebookMergeResult {
  parts: CatalogPart[];
  updatedCount: number;
  addedCount: number;
  totalCount: number;
  syncedAt: string;
}

/**
 * Merges a monthly supplier pricebook upload into the workshop's local catalog.
 * - `upsert` (default): matches by normalized Part No, updates price/stock/supplier/description in place without duplicates.
 * - `replace`: replaces the entire pricebook with the new monthly file (deduplicating any duplicate Part Nos inside the file).
 * - `append`: appends rows as-is.
 */
export function mergeCsvPricebook(
  existing: CatalogPart[],
  incoming: CatalogPart[],
  mode: PricebookSyncMode = 'upsert',
  syncedAt = new Date().toISOString()
): PricebookMergeResult {
  const stampPart = (p: CatalogPart): CatalogPart => ({
    ...p,
    partNo: p.partNo.trim().toUpperCase(),
    updatedAt: syncedAt,
  });

  if (mode === 'append') {
    const stamped = incoming.map(stampPart);
    const merged = [...existing, ...stamped];
    return {
      parts: merged,
      updatedCount: 0,
      addedCount: stamped.length,
      totalCount: merged.length,
      syncedAt,
    };
  }

  const byPartNo = new Map<string, CatalogPart>();
  if (mode === 'upsert') {
    for (const row of existing) {
      const key = row.partNo.trim().toUpperCase();
      if (key) byPartNo.set(key, row);
    }
  }

  let updatedCount = 0;
  let addedCount = 0;

  for (const raw of incoming) {
    const next = stampPart(raw);
    const key = next.partNo;
    if (!key) continue;
    const prev = byPartNo.get(key);
    if (prev && mode === 'upsert') {
      updatedCount++;
      byPartNo.set(key, {
        ...prev,
        ...next,
        id: prev.id,
        make: next.make && next.make !== 'Universal' ? next.make : prev.make,
        model: next.model && next.model !== 'All Models' ? next.model : prev.model,
        yearRange: next.yearRange && next.yearRange !== 'ALL' ? next.yearRange : prev.yearRange,
        category: next.category && next.category !== 'General' ? next.category : prev.category,
      });
    } else {
      if (!prev) addedCount++;
      byPartNo.set(key, next);
    }
  }

  const merged = Array.from(byPartNo.values());
  return {
    parts: merged,
    updatedCount,
    addedCount,
    totalCount: merged.length,
    syncedAt,
  };
}

export class CsvPricebookProvider implements PartsProvider {
  readonly id = 'csv-pricebook';
  readonly name = 'Workshop CSV / Dealer Pricebook';
  readonly kind = 'csv-pricebook' as const;
  readonly enabled: boolean;
  private items: CatalogPart[];

  constructor(items: CatalogPart[], enabled = true) {
    this.items = items;
    this.enabled = enabled && items.length > 0;
  }

  async searchParts(query: PartSearchQuery): Promise<PartSearchResult[]> {
    if (!this.enabled || this.items.length === 0) return [];
    const results: PartSearchResult[] = [];
    for (const part of this.items) {
      const score = scoreCatalogMatch(part, query);
      if (score >= 0) {
        results.push({ ...part, matchScore: score + 25 }); // Slight priority to workshop's own pricebook
      }
    }
    results.sort((a, b) => b.matchScore - a.matchScore || a.partNo.localeCompare(b.partNo));
    return results.slice(0, query.limit ?? 50);
  }

  async healthCheck(): Promise<ProviderHealth> {
    return {
      ok: this.items.length > 0,
      latencyMs: 0,
      itemCount: this.items.length,
      message:
        this.items.length > 0
          ? `${this.items.length} custom supplier rows indexed locally`
          : 'No CSV/JSON pricebook uploaded yet',
    };
  }
}
