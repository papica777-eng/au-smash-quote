import {
  createDemoEstimate107,
  DEFAULT_WORKSHOP_PROFILE,
} from '../data/demoEstimate107';
import { DEFAULT_REST_CONNECTORS } from './providers/restApiAdapter';
import type {
  CatalogPart,
  Estimate,
  RestConnectorConfig,
  WorkshopProfile,
} from './types';

const KEYS = {
  estimates: 'au_smash_quote_estimates_v1',
  workshop: 'au_smash_quote_workshop_v1',
  csvParts: 'au_smash_quote_csv_parts_v1',
  connectors: 'au_smash_quote_connectors_v1',
} as const;

function hasStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export function loadEstimates(): Estimate[] {
  if (!hasStorage()) return [createDemoEstimate107()];
  try {
    const raw = window.localStorage.getItem(KEYS.estimates);
    if (!raw) return [createDemoEstimate107()];
    const parsed = JSON.parse(raw) as Estimate[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : [createDemoEstimate107()];
  } catch {
    return [createDemoEstimate107()];
  }
}

export function saveEstimates(list: Estimate[]): boolean {
  if (!hasStorage()) return false;
  try {
    window.localStorage.setItem(KEYS.estimates, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function loadWorkshopProfile(): WorkshopProfile {
  if (!hasStorage()) return { ...DEFAULT_WORKSHOP_PROFILE };
  try {
    const raw = window.localStorage.getItem(KEYS.workshop);
    if (!raw) return { ...DEFAULT_WORKSHOP_PROFILE };
    return { ...DEFAULT_WORKSHOP_PROFILE, ...(JSON.parse(raw) as Partial<WorkshopProfile>) };
  } catch {
    return { ...DEFAULT_WORKSHOP_PROFILE };
  }
}

export function saveWorkshopProfile(profile: WorkshopProfile): void {
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(KEYS.workshop, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadCsvParts(): CatalogPart[] {
  if (!hasStorage()) return [];
  try {
    const raw = window.localStorage.getItem(KEYS.csvParts);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CatalogPart[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCsvParts(parts: CatalogPart[]): void {
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(KEYS.csvParts, JSON.stringify(parts));
  } catch {
    // Ignore quota errors
  }
}

export function loadConnectors(): RestConnectorConfig[] {
  if (!hasStorage()) return structuredClone(DEFAULT_REST_CONNECTORS);
  try {
    const raw = window.localStorage.getItem(KEYS.connectors);
    if (!raw) return structuredClone(DEFAULT_REST_CONNECTORS);
    const parsed = JSON.parse(raw) as RestConnectorConfig[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return structuredClone(DEFAULT_REST_CONNECTORS);
    }
    const hasEbay = parsed.some((c) => c.id === 'conn-ebay-au-live');
    return hasEbay ? parsed : [structuredClone(DEFAULT_REST_CONNECTORS[0]), ...parsed];
  } catch {
    return structuredClone(DEFAULT_REST_CONNECTORS);
  }
}

export function saveConnectors(configs: RestConnectorConfig[]): void {
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(KEYS.connectors, JSON.stringify(configs));
  } catch {
    // Ignore quota errors
  }
}

export function computeNextEstimateNumber(list: Estimate[]): string {
  let maxNum = 107;
  for (const est of list) {
    const parsed = parseInt(est.header.estimateNo.replace(/\D/g, ''), 10);
    if (Number.isFinite(parsed) && parsed > maxNum) {
      maxNum = parsed;
    }
  }
  return String(maxNum + 1);
}
