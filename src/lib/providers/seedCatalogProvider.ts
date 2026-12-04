import type {
  CatalogPart,
  PartSearchQuery,
  PartSearchResult,
  PartsProvider,
  ProviderHealth,
} from '../types';

export const AU_SEED_CATALOG: CatalogPart[] = [
  // Mitsubishi Outlander ZL MY19 (Exact Estimate #107 OEM Part Numbers)
  {
    id: 'seed-mi-1',
    partNo: 'MI-6410F220',
    description: 'REAR BUMPER BAR COVER',
    make: 'Mitsubishi',
    model: 'Outlander ZL MY19',
    yearRange: '2018-2021',
    category: 'Rear Bumper',
    supplyType: 'OEM',
    supplier: 'Mitsubishi Genuine AU',
    unitPriceCents: 87519,
    inStock: true,
    leadTimeDays: 1,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-mi-2',
    partNo: 'MI-85010W001P',
    description: 'REAR BUMPER BAR COVER LOWER',
    make: 'Mitsubishi',
    model: 'Outlander ZL MY19',
    yearRange: '2018-2021',
    category: 'Rear Bumper',
    supplyType: 'OEM',
    supplier: 'Mitsubishi Genuine AU',
    unitPriceCents: 43901,
    inStock: true,
    leadTimeDays: 1,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-mi-3',
    partNo: 'MI-8336A153',
    description: 'REAR BUMPER BAR L/H REFLECTOR',
    make: 'Mitsubishi',
    model: 'Outlander ZL MY19',
    yearRange: '2018-2021',
    category: 'Lighting',
    supplyType: 'OEM',
    supplier: 'Mitsubishi Genuine AU',
    unitPriceCents: 11258,
    inStock: true,
    leadTimeDays: 1,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-mi-4',
    partNo: 'MI-8337A138',
    description: 'REAR BUMPER BAR R/H REFLECTOR',
    make: 'Mitsubishi',
    model: 'Outlander ZL MY19',
    yearRange: '2018-2021',
    category: 'Lighting',
    supplyType: 'OEM',
    supplier: 'Mitsubishi Genuine AU',
    unitPriceCents: 10836,
    inStock: true,
    leadTimeDays: 1,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-mi-5',
    partNo: 'MI-8651A253WB',
    description: 'REAR BUMPER BAR CENTRE PARKING SENSOR (WHITE)',
    make: 'Mitsubishi',
    model: 'Outlander ZL MY19',
    yearRange: '2018-2021',
    category: 'ADAS / Sensors',
    supplyType: 'OEM',
    supplier: 'Mitsubishi Genuine AU',
    unitPriceCents: 49992,
    inStock: true,
    leadTimeDays: 2,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-mi-6',
    partNo: 'MI-8651A251WB',
    description: 'REAR BUMPER BAR SIDE PARKING SENSOR (WHITE)',
    make: 'Mitsubishi',
    model: 'Outlander ZL MY19',
    yearRange: '2018-2021',
    category: 'ADAS / Sensors',
    supplyType: 'OEM',
    supplier: 'Mitsubishi Genuine AU',
    unitPriceCents: 53504,
    inStock: true,
    leadTimeDays: 2,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-mi-7',
    partNo: 'MI-8781A163',
    description: 'REVERSE CAMERA ASSY',
    make: 'Mitsubishi',
    model: 'Outlander ZL MY19',
    yearRange: '2018-2021',
    category: 'ADAS / Sensors',
    supplyType: 'OEM',
    supplier: 'Mitsubishi Genuine AU',
    unitPriceCents: 74646,
    inStock: true,
    leadTimeDays: 2,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-mi-8',
    partNo: 'MI-8331A179',
    description: 'L/H TAILAMP ASSY',
    make: 'Mitsubishi',
    model: 'Outlander ZL MY19',
    yearRange: '2018-2021',
    category: 'Lighting',
    supplyType: 'OEM',
    supplier: 'Mitsubishi Genuine AU',
    unitPriceCents: 42813,
    inStock: true,
    leadTimeDays: 1,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-mi-9',
    partNo: 'MI-8331A180',
    description: 'R/H TAILAMP ASSY',
    make: 'Mitsubishi',
    model: 'Outlander ZL MY19',
    yearRange: '2018-2021',
    category: 'Lighting',
    supplyType: 'OEM',
    supplier: 'Mitsubishi Genuine AU',
    unitPriceCents: 42813,
    inStock: true,
    leadTimeDays: 1,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-mi-10',
    partNo: 'MI-5257A967',
    description: 'BEAVER PANEL (REAR END PANEL)',
    make: 'Mitsubishi',
    model: 'Outlander ZL MY19',
    yearRange: '2018-2021',
    category: 'Structural',
    supplyType: 'OEM',
    supplier: 'Mitsubishi Genuine AU',
    unitPriceCents: 30706,
    inStock: true,
    leadTimeDays: 3,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-mi-11',
    partNo: 'MI-5801C324',
    description: 'TAILGATE SHELL ASSY',
    make: 'Mitsubishi',
    model: 'Outlander ZL MY19',
    yearRange: '2018-2021',
    category: 'Panels',
    supplyType: 'OEM',
    supplier: 'Mitsubishi Genuine AU',
    unitPriceCents: 201101,
    inStock: true,
    leadTimeDays: 3,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-mi-12',
    partNo: 'MI-5817A265WB',
    description: 'TAIL GATE GARNISH (WHITE)',
    make: 'Mitsubishi',
    model: 'Outlander ZL MY19',
    yearRange: '2018-2021',
    category: 'Trim',
    supplyType: 'OEM',
    supplier: 'Mitsubishi Genuine AU',
    unitPriceCents: 56112,
    inStock: true,
    leadTimeDays: 2,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-mi-13',
    partNo: 'MI-6400J827',
    description: 'FRONT BUMPER BAR COVER (PRIMED)',
    make: 'Mitsubishi',
    model: 'Outlander ZL MY19',
    yearRange: '2018-2021',
    category: 'Front Bumper',
    supplyType: 'OEM',
    supplier: 'Mitsubishi Genuine AU',
    unitPriceCents: 79400,
    inStock: true,
    leadTimeDays: 1,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-mi-14',
    partNo: 'AM-MI-OUT19-RBAR',
    description: 'REAR BUMPER BAR COVER (NSF CERTIFIED AFTERMARKET)',
    make: 'Mitsubishi',
    model: 'Outlander ZL MY19',
    yearRange: '2018-2021',
    category: 'Rear Bumper',
    supplyType: 'Aftermarket',
    supplier: 'AU Collision Parts Direct',
    unitPriceCents: 46500,
    inStock: true,
    leadTimeDays: 1,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  // Toyota Hilux & RAV4 (Top AU Smash Repair Models)
  {
    id: 'seed-ty-1',
    partNo: 'TY-521190K992',
    description: 'FRONT BUMPER BAR COVER (SR5 / ROGUE)',
    make: 'Toyota',
    model: 'Hilux GUN126R',
    yearRange: '2020-2024',
    category: 'Front Bumper',
    supplyType: 'OEM',
    supplier: 'Toyota Genuine AU',
    unitPriceCents: 68450,
    inStock: true,
    leadTimeDays: 1,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-ty-2',
    partNo: 'TY-531000K410',
    description: 'FRONT RADIATOR GRILLE ASSY',
    make: 'Toyota',
    model: 'Hilux GUN126R',
    yearRange: '2020-2024',
    category: 'Front Bumper',
    supplyType: 'OEM',
    supplier: 'Toyota Genuine AU',
    unitPriceCents: 54200,
    inStock: true,
    leadTimeDays: 1,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-ty-3',
    partNo: 'TY-811700K790',
    description: 'L/H LED HEADLAMP ASSY',
    make: 'Toyota',
    model: 'Hilux GUN126R',
    yearRange: '2020-2024',
    category: 'Lighting',
    supplyType: 'OEM',
    supplier: 'Toyota Genuine AU',
    unitPriceCents: 134500,
    inStock: true,
    leadTimeDays: 2,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-ty-4',
    partNo: 'TY-5211942A10',
    description: 'FRONT BUMPER BAR COVER',
    make: 'Toyota',
    model: 'RAV4 XA50 Hybrid',
    yearRange: '2019-2024',
    category: 'Front Bumper',
    supplyType: 'OEM',
    supplier: 'Toyota Genuine AU',
    unitPriceCents: 71800,
    inStock: true,
    leadTimeDays: 1,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-ty-5',
    partNo: 'TY-882100R020',
    description: 'FRONT MILLIMETRE WAVE RADAR SENSOR',
    make: 'Toyota',
    model: 'RAV4 XA50 Hybrid',
    yearRange: '2019-2024',
    category: 'ADAS / Sensors',
    supplyType: 'OEM',
    supplier: 'Toyota Genuine AU',
    unitPriceCents: 112000,
    inStock: true,
    leadTimeDays: 2,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  // Ford Ranger PY / PX3
  {
    id: 'seed-fd-1',
    partNo: 'FD-N1WZ17D957B',
    description: 'FRONT BUMPER BAR COVER (WILDTRAK)',
    make: 'Ford',
    model: 'Ranger PY Next-Gen',
    yearRange: '2022-2025',
    category: 'Front Bumper',
    supplyType: 'OEM',
    supplier: 'Ford Genuine AU',
    unitPriceCents: 91200,
    inStock: true,
    leadTimeDays: 2,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-fd-2',
    partNo: 'FD-N1WZ13008D',
    description: 'R/H MATRIX LED HEADLAMP ASSY',
    make: 'Ford',
    model: 'Ranger PY Next-Gen',
    yearRange: '2022-2025',
    category: 'Lighting',
    supplyType: 'OEM',
    supplier: 'Ford Genuine AU',
    unitPriceCents: 189500,
    inStock: true,
    leadTimeDays: 3,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  // Mazda CX-5 KF
  {
    id: 'seed-mz-1',
    partNo: 'MZ-KB8A50221CBB',
    description: 'REAR BUMPER BAR COVER UPPER',
    make: 'Mazda',
    model: 'CX-5 KF',
    yearRange: '2017-2024',
    category: 'Rear Bumper',
    supplyType: 'OEM',
    supplier: 'Mazda Genuine AU',
    unitPriceCents: 64890,
    inStock: true,
    leadTimeDays: 1,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-mz-2',
    partNo: 'MZ-KB8A50222A',
    description: 'REAR BUMPER LOWER TEXTURED SKIRT',
    make: 'Mazda',
    model: 'CX-5 KF',
    yearRange: '2017-2024',
    category: 'Rear Bumper',
    supplyType: 'OEM',
    supplier: 'Mazda Genuine AU',
    unitPriceCents: 32410,
    inStock: true,
    leadTimeDays: 1,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-mz-3',
    partNo: 'MZ-KD4767UC1A',
    description: 'REAR PARKING SENSOR (EACH)',
    make: 'Mazda',
    model: 'CX-5 KF',
    yearRange: '2017-2024',
    category: 'ADAS / Sensors',
    supplyType: 'OEM',
    supplier: 'Mazda Genuine AU',
    unitPriceCents: 24800,
    inStock: true,
    leadTimeDays: 2,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  // Hyundai i30 / Tucson
  {
    id: 'seed-hy-1',
    partNo: 'HY-86511N9000',
    description: 'FRONT BUMPER COVER',
    make: 'Hyundai',
    model: 'Tucson NX4',
    yearRange: '2021-2025',
    category: 'Front Bumper',
    supplyType: 'OEM',
    supplier: 'Hyundai Genuine AU',
    unitPriceCents: 74200,
    inStock: true,
    leadTimeDays: 2,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-hy-2',
    partNo: 'REC-HY-TUC-TG22',
    description: 'TAILGATE COMPLETE (A-GRADE RECYCLED WHITE)',
    make: 'Hyundai',
    model: 'Tucson NX4',
    yearRange: '2021-2024',
    category: 'Panels',
    supplyType: 'Recycled',
    supplier: 'Melbourne Auto Recyclers',
    unitPriceCents: 118000,
    inStock: true,
    leadTimeDays: 1,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  // Universal Workshop Stock
  {
    id: 'seed-stock-1',
    partNo: 'STOCK',
    description: 'CLIPS AND WORKSHOP SUNDRIES',
    make: 'Universal',
    model: 'All Vehicles',
    yearRange: 'ALL',
    category: 'Sundries',
    supplyType: 'Stock',
    supplier: 'Workshop Stock',
    unitPriceCents: 3000,
    inStock: true,
    leadTimeDays: 0,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
  {
    id: 'seed-stock-2',
    partNo: 'STOCK-ADHESIVE',
    description: 'STRUCTURAL PANEL BOND & SEAM SEALER KIT',
    make: 'Universal',
    model: 'All Vehicles',
    yearRange: 'ALL',
    category: 'Sundries',
    supplyType: 'Stock',
    supplier: 'Workshop Stock',
    unitPriceCents: 6500,
    inStock: true,
    leadTimeDays: 0,
    providerId: 'au-seed-catalog',
    providerKind: 'local-seed',
  },
];

export function scoreCatalogMatch(part: CatalogPart, query: PartSearchQuery): number {
  const q = query.text.trim().toUpperCase();
  const makeFilter = (query.make || '').trim().toUpperCase();
  const modelFilter = (query.model || '').trim().toUpperCase();

  if (query.supplyType && query.supplyType !== 'ALL' && part.supplyType !== query.supplyType) {
    return -1;
  }
  if (makeFilter && part.make.toUpperCase() !== makeFilter && part.make !== 'Universal') {
    return -1;
  }
  if (modelFilter && !part.model.toUpperCase().includes(modelFilter) && part.make !== 'Universal') {
    return -1;
  }

  if (!q) {
    return part.make === 'Universal' ? 10 : 50;
  }

  const partNoUp = part.partNo.toUpperCase();
  const descUp = part.description.toUpperCase();
  const haystack = `${partNoUp} ${descUp} ${part.make.toUpperCase()} ${part.model.toUpperCase()} ${part.category.toUpperCase()} ${part.supplier.toUpperCase()}`;

  if (partNoUp === q) return 1000;
  if (partNoUp.includes(q)) return 600;
  if (descUp.includes(q)) return 400;

  const tokens = q.split(/\s+/).filter(Boolean);
  let matched = 0;
  let score = 0;
  for (const tok of tokens) {
    if (partNoUp.includes(tok)) {
      matched++;
      score += 140;
    } else if (descUp.includes(tok)) {
      matched++;
      score += 90;
    } else if (haystack.includes(tok)) {
      matched++;
      score += 50;
    }
  }

  if (matched === 0) return -1;
  return matched === tokens.length ? score + 100 : score;
}

export class SeedCatalogProvider implements PartsProvider {
  readonly id = 'au-seed-catalog';
  readonly name = 'AU Seed OEM & Aftermarket Catalog';
  readonly kind = 'local-seed' as const;
  readonly enabled: boolean;

  constructor(enabled = true) {
    this.enabled = enabled;
  }

  async searchParts(query: PartSearchQuery): Promise<PartSearchResult[]> {
    if (!this.enabled) return [];
    const results: PartSearchResult[] = [];
    for (const part of AU_SEED_CATALOG) {
      const score = scoreCatalogMatch(part, query);
      if (score >= 0) {
        results.push({ ...part, matchScore: score });
      }
    }
    results.sort((a, b) => b.matchScore - a.matchScore || a.partNo.localeCompare(b.partNo));
    return results.slice(0, query.limit ?? 50);
  }

  async healthCheck(): Promise<ProviderHealth> {
    return {
      ok: true,
      latencyMs: 0,
      itemCount: AU_SEED_CATALOG.length,
      message: `Loaded ${AU_SEED_CATALOG.length} seeded AU collision parts (offline ready)`,
    };
  }
}
