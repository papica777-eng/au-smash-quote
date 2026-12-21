export type EstimateStatus = 'Draft' | 'Quoted' | 'Submitted' | 'Approved' | 'Revision';

export type LabourSectionKey = 'rr' | 'repair' | 'paint' | 'other';

export type PartSupplyType = 'OEM' | 'Aftermarket' | 'Recycled' | 'Stock' | 'Sublet';

export type ProviderKind = 'local-seed' | 'csv-pricebook' | 'rest-api';

export type DamageZone =
  | 'Auto-Detect (AI)'
  | 'Front'
  | 'Rear'
  | 'LH Side'
  | 'RH Side'
  | 'Roof / Glass'
  | 'Underbody / Mechanical'
  | 'VIN / Compliance'
  | 'Odometer';

export interface WorkshopProfile {
  businessName: string;
  legalEntity: string;
  address: string;
  phone: string;
  email: string;
  abn: string;
  defaultLabourRateCents: number; // e.g. 11000 = $110.00/hr
  defaultPartsMarkupBps: number; // e.g. 0 = 0.00%, 1500 = 15.00%
  gstRatePercent: number; // 10 in Australia
  logoDataUrl?: string; // White-label workshop logo (PNG/WebP data URL, synced per workshop)
  brandAccentColor?: string; // Hex accent color for PDF header, estimate # & totals
  brandTagline?: string; // e.g. "VACC Accredited Collision & EV Specialist"
  brandFooterNote?: string; // Custom EFT / BSB / warranty note printed on A4 PDFs
  pricebookSyncedAt?: string; // ISO timestamp of last monthly CSV/JSON pricebook sync
  pricebookSyncSource?: string; // Last imported supplier pricebook label/file
}

export interface EstimateHeader {
  estimateNo: string;
  quoteDate: string; // DD/MM/YYYY Australian format
  status: EstimateStatus;
  owner: string;
  ownerAddress: string;
  phone: string;
  mobile: string;
  ownerEmail: string;
  vehicle: string;
  make: string;
  model: string;
  year: string;
  regNo: string;
  vin: string;
  colour: string;
  odometer: string;
  insurance: string;
  insuranceAbn: string;
  insuranceEmail: string;
  claimNo: string;
  estimator: string;
  excessCents: number;
  notes: string;
}

export interface LabourLineItem {
  id: string;
  description: string;
  /** Optional hours in hundredths (e.g. 250 = 2.50 hrs). If 0, uses flat `amountCents`. */
  hoursHundredths: number;
  /** Optional hourly rate override in cents; 0 uses flat amountCents. */
  rateCents: number;
  /** Final AUD line amount in integer cents. */
  amountCents: number;
}

export interface PartLineItem {
  id: string;
  description: string;
  partNo: string;
  supplyType: PartSupplyType;
  supplier: string;
  /** Markup in basis points (e.g. 1500 = 15.00%). */
  markupBps: number;
  qty: number;
  /** Unit price ex-GST in integer cents. */
  unitPriceCents: number;
  /** Verified Australian supplier / OEM market URL for Letter of Demand & Court evidence. */
  sourceUrl?: string;
}

export type DamageTypeLabel =
  | 'Light Scuff / Scratch'
  | 'Panel Dent'
  | 'Sharp Crease / Buckle'
  | 'Cracked Plastic / Trim'
  | 'Shattered Glass / Lamp'
  | 'Severe Structural Crush';

export type PanelRepairAction =
  | 'Replace + Paint'
  | 'Replace (No Paint)'
  | 'Replace & Calibrate ADAS'
  | 'Cut & Weld Replace + Align'
  | 'Replace (Genuine OEM)'
  | 'Replace (Aftermarket)'
  | 'Panel Repair + Paint'
  | 'Minor Repair / Blend'
  | 'Inspect & Aim / Test';

export interface DamageBoundingBox {
  id: string;
  x0: number; // 0..1000 normalized
  y0: number; // 0..1000 normalized
  x1: number; // 0..1000 normalized
  y1: number; // 0..1000 normalized
  damageTypeCode: number; // 0..5
  damageType: DamageTypeLabel;
  severityBps: number; // 0..10000
  areaBps: number; // 0..10000
  cavityDepthBps: number; // 0..10000
  paintLossBps: number; // 0..10000
  glassShatterBps: number; // 0..10000
  creaseBps: number; // 0..10000
  confidenceBps: number; // 0..10000
}

export interface DetectedDamagedPanel {
  code: string; // e.g. 'RR-BUMP', 'FR-HEADL'
  name: string;
  zone: string;
  partKeyword: string;
  confidencePct: number; // 0..100
  bayesianProbBps: number; // 0..10000
  hiddenRiskBps: number; // 0..10000
  action: PanelRepairAction;
  actionCode: number; // 1..4
  supplyMandate: 'OEM_MANDATORY' | 'OEM_PREFERRED';
  labourMultiplierBps: number; // 10000 = 1.00x
  requiresBlend: boolean;
  requiresHiddenInspection: boolean;
  sources: string[]; // e.g. ['Zig-3D', 'Mojo-Bayes', 'Candle-CLIP', 'Gleam-BFT']
  selected: boolean;
  estimatedRrHours: number;
  estimatedRepairHours: number;
  estimatedPaintHours: number;
  matchedPart?: {
    description: string;
    partNo: string;
    supplyType: PartSupplyType;
    supplier: string;
    priceAudExGst: number;
    itemWebUrl?: string;
    matchFlag?: 'EXACT_MODEL' | 'ESTIMATED_SIMILAR_MAKE_PART';
    matchedMake?: string;
    matchedModel?: string;
  };
}

export type DamageTriageZone = 'clean' | 'review' | 'confirmed';

export interface SurfaceIntegrityMetrics {
  surfaceScoreBps: number;
  gaussianDentBps: number;
  frangiScratchBps: number;
  isophoteBendBps: number;
  hotspotBox1000?: [number, number, number, number] | null;
  symmetryApplicable?: boolean;
  symmetrySsim?: number | null;
  symmetryAsymmetryBps?: number;
}

export interface BftConsensusReport {
  consensusBps: number;
  agreementBps: number;
  quorumReached: boolean;
  byzantineDamped: boolean;
  activeVoters: number;
  severityTier: 0 | 1 | 2 | 3;
  merkleEvidenceRoot: string;
  scanGovernorMode: string;
  enginesUsed: string[];
  latencyMs: number;
  voterScores: {
    rustScharrBps: number;
    zigGeometryBps: number;
    mojoBayesianBps: number;
    surfaceIntegrityBps?: number;
    neuralClipBps: number | null;
  };
}

export interface DamagePixelMetrics {
  severityScore: number; // 0..10000
  creasePct: number; // 0.0..100.0
  severityTier: 0 | 1 | 2; // 0=Light, 1=Medium, 2=Heavy
  heatmapDataUrl?: string;
  normalMapDataUrl?: string;
  aoCavityDataUrl?: string;
  zigHeatmapDataUrl?: string;
  surfaceIntegrityDataUrl?: string;
  surfaceIntegrity?: SurfaceIntegrityMetrics;
  regions?: DamageBoundingBox[];
  detectedPanels?: DetectedDamagedPanel[];
  consensus?: BftConsensusReport;
  shannonEntropyBits?: number;
  adasCalibrationRequired?: boolean;
  structuralJigRequired?: boolean;
  focusSharpnessPct?: number;
  specularGlarePct?: number;
  dominantDamageType?: DamageTypeLabel;
  vehicleClassGuess?: 'sedan' | 'suv' | 'ute' | 'prestige';
  hiddenDamageAlerts?: string[];
  triageZone?: DamageTriageZone;
  triageScorePct?: number;
  inferredZone?: DamageZone;
  vehicleBbox?: [number, number, number, number];
  vehicleCoveragePct?: number;
  glareMaskedPct?: number;
  wheelMaskedPct?: number;
  wheelsExcludedCount?: number;
  soulGuardActive?: boolean;
}

export interface DamagePhoto {
  id: string;
  zone: DamageZone;
  caption: string;
  fileName: string;
  capturedAt: string;
  dataUrl: string;
  pixelAnalysis?: DamagePixelMetrics;
}

export interface SupplementaryBaseline {
  lockedAt: string;
  label: string;
  rrCents: number;
  repairCents: number;
  paintCents: number;
  partsWithMarkupCents: number;
  otherCents: number;
  exGstCents: number;
  gstCents: number;
  grandTotalCents: number;
  partNos: string[];
  lineCount: number;
}

export interface AfcaPavValuation {
  redbookAudCents: number;
  glassGuideAudCents: number;
  comp1Desc: string;
  comp1AudCents: number;
  comp1Url: string;
  comp2Desc: string;
  comp2AudCents: number;
  comp2Url: string;
  comp3Desc: string;
  comp3AudCents: number;
  comp3Url: string;
  ppsrCertNo: string;
  ppsrDate: string;
  ppsrEncumbrance: 'Clear' | 'Encumbered' | 'Pending';
  wovrStatus: 'Not Written-Off' | 'Repairable Write-Off' | 'Statutory Write-Off';
  wovrState: string;
  assessorNotes: string;
}

export interface Estimate {
  id: string;
  updatedAt: string;
  header: EstimateHeader;
  rr: LabourLineItem[];
  repair: LabourLineItem[];
  paint: LabourLineItem[];
  parts: PartLineItem[];
  other: LabourLineItem[];
  photos: DamagePhoto[];
  supBaseline?: SupplementaryBaseline;
  afcaValuation?: AfcaPavValuation;
}

export interface QuoteTotals {
  rrCents: number;
  repairCents: number;
  paintCents: number;
  totalLabourHoursHundredths: number;
  totalLabourCents: number;
  partsBaseCents: number;
  partsMarkupCents: number;
  partsWithMarkupCents: number;
  otherCents: number;
  exGstCents: number;
  gstCents: number;
  grandTotalCents: number;
  excessCents: number;
  netInsurerCents: number;
  integrityHashHex: string;
}

export interface CatalogPart {
  id: string;
  partNo: string;
  description: string;
  make: string;
  model: string;
  yearRange: string;
  category: string;
  supplyType: PartSupplyType;
  supplier: string;
  unitPriceCents: number;
  inStock: boolean;
  leadTimeDays: number;
  providerId: string;
  providerKind: ProviderKind;
  sourceUrl?: string;
  imageUrl?: string;
  priceIncGstCents?: number;
  updatedAt?: string;
}

export interface PartSearchQuery {
  text: string;
  make?: string;
  model?: string;
  supplyType?: PartSupplyType | 'ALL';
  strictMake?: boolean;
  providerIds?: string[];
  limit?: number;
}

export interface PartSearchResult extends CatalogPart {
  matchScore: number;
}

export interface ProviderHealth {
  ok: boolean;
  latencyMs: number;
  itemCount: number;
  message: string;
}

export interface PartsProvider {
  readonly id: string;
  readonly name: string;
  readonly kind: ProviderKind;
  readonly enabled: boolean;
  searchParts(query: PartSearchQuery): Promise<PartSearchResult[]>;
  healthCheck(): Promise<ProviderHealth>;
}

export interface RestConnectorConfig {
  id: string;
  name: string;
  vendorPreset: 'ebay-au-live' | 'partscheck' | 'burson-ezyparts' | 'repco-navigator' | 'capricorn-oem' | 'custom';
  enabled: boolean;
  endpointUrl: string;
  authMode: 'none' | 'bearer' | 'api-key-header';
  authHeaderName: string;
  apiKey: string;
  timeoutMs: number;
  responseMapping: {
    itemsPath: string;
    partNoField: string;
    descriptionField: string;
    priceAudField: string;
    makeField: string;
    modelField: string;
    stockField: string;
  };
}

export interface QuickLabourTemplate {
  id: string;
  section: LabourSectionKey;
  description: string;
  amountCents: number;
  hoursHundredths?: number;
}

export interface VehicleRepairPack {
  id: string;
  title: string;
  vehicleLabel: string;
  summary: string;
  rr: Array<{ description: string; amountCents: number }>;
  repair: Array<{ description: string; amountCents: number }>;
  paint: Array<{ description: string; amountCents: number }>;
  parts: Array<{
    description: string;
    partNo: string;
    supplyType: PartSupplyType;
    supplier: string;
    qty: number;
    unitPriceCents: number;
  }>;
  other: Array<{ description: string; amountCents: number }>;
}
