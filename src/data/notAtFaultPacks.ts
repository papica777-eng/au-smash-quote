import type { DamageZone, LabourLineItem, PartLineItem } from '../lib/types';

export type ClaimScenarioId = 'rear-heavy' | 'rear-medium' | 'front-heavy' | 'side-quarter';

export interface GranularClaimTemplate {
  id: ClaimScenarioId;
  title: string;
  zone: DamageZone;
  summary: string;
  partKeywords: string[];
  rr: Array<{ description: string; amountCents: number }>;
  repair: Array<{ description: string; amountCents: number }>;
  paint: Array<{ description: string; amountCents: number }>;
  other: Array<{ description: string; amountCents: number }>;
  fallbackParts: Array<{ description: string; partNo: string; qty: number; unitPriceCents: number }>;
}

/**
 * Granular Not-At-Fault / 3rd-Party Independent Assessor Claim Templates.
 * Every single R&R, retainer, reflector, seam seal, cavity wax, denib, and jig item is listed
 * separately so at-fault insurer assessors cannot easily lump or slash legitimate repair operations.
 */
export const NOT_AT_FAULT_CLAIM_PACKS: GranularClaimTemplate[] = [
  {
    id: 'rear-heavy',
    title: 'Rear-End Smash — Heavy (Bumper + Tailgate + Beaver + Boot Floor)',
    zone: 'Rear',
    summary: '38 granular R&R lines · 5 structural repair lines · 20 paint lines · 7 sublet/other lines (Estimate #107 blueprint)',
    partKeywords: ['rear bumper', 'tailgate', 'tail lamp', 'reflector', 'parking sensor', 'reverse camera', 'beaver'],
    rr: [
      { description: 'REAR BUMPER BAR COVER', amountCents: 22000 },
      { description: 'REAR BUMPER BAR LOWER VALANCE', amountCents: 6000 },
      { description: 'REAR BUMPER BAR R/H SIDE RETAINER', amountCents: 2500 },
      { description: 'REAR BUMPER BAR L/H SIDE RETAINER', amountCents: 2500 },
      { description: 'REAR BUMPER BAR R/H REFLECTOR', amountCents: 3000 },
      { description: 'REAR BUMPER BAR L/H REFLECTOR', amountCents: 3000 },
      { description: 'REAR BUMPER BAR PARKING SENSORS & HARNESS', amountCents: 8000 },
      { description: 'L/H TAILAMP ASSY', amountCents: 4000 },
      { description: 'R/H TAILAMP ASSY', amountCents: 4000 },
      { description: 'BOOT TRIMS & LUGGAGE FLOOR PANELS', amountCents: 18000 },
      { description: 'BEAVER PANEL NEC H/WARE', amountCents: 5000 },
      { description: 'BEAVER PANEL CUT AND REWELD', amountCents: 88000 },
      { description: 'TAILGATE REMOVE AND REHANG & RE-SHELL', amountCents: 68000 },
      { description: 'TAILGATE GLASS REMOVE & REFIT', amountCents: 20000 },
      { description: 'TAILGATE UPPER SPOILER & CENTRE STOP LIGHT', amountCents: 12000 },
      { description: 'TAILGATE WEATHERSTRIP & SEAL', amountCents: 2500 },
      { description: 'TAILGATE L/H INNER LAMP', amountCents: 4000 },
      { description: 'TAILGATE R/H INNER LAMP', amountCents: 4000 },
      { description: 'TAILGATE GARNISH & BADGE TRANSFER', amountCents: 4000 },
      { description: 'SPARE WHEEL AND HOLDER', amountCents: 6000 },
      { description: 'L/H/R QTR PANEL HARDWARE', amountCents: 8000 },
      { description: 'L/H/R QTR PANEL WHEEL ARCH LINER', amountCents: 4000 },
      { description: 'L/H/R QTR PANEL WHEEL ARCH MOULD', amountCents: 6000 },
      { description: 'L/H/R QTR PANEL MUDFLAP', amountCents: 2500 },
      { description: 'L/H/R WHEEL R&R', amountCents: 2000 },
      { description: 'L/H TURRET MOULD', amountCents: 6000 },
      { description: 'L/H SILL PANEL COVER', amountCents: 12000 },
      { description: 'R/H/R QTR PANEL HARDWARE', amountCents: 8000 },
      { description: 'R/H/R QTR PANEL WHEEL ARCH LINER', amountCents: 4000 },
      { description: 'R/H/R QTR PANEL WHEEL ARCH MOULD', amountCents: 6000 },
      { description: 'R/H/R QTR PANEL MUDFLAP', amountCents: 2500 },
      { description: 'R/H/R WHEEL R&R', amountCents: 2000 },
      { description: 'R/H TURRET MOULD', amountCents: 6000 },
      { description: 'R/H SILL PANEL COVER', amountCents: 12000 },
      { description: 'REAR WIRING HARNESS & GROMMETS', amountCents: 8000 },
      { description: 'REAR MUFFLER & TAILPIPE', amountCents: 12000 },
      { description: 'REAR MUFFLER HEAT SHIELD', amountCents: 3500 },
      { description: 'REAR NUMBER PLATE & LAMP', amountCents: 1500 },
    ],
    repair: [
      { description: 'TAILGATE HINGES ALIGN & SET', amountCents: 5000 },
      { description: 'BOOT FLOOR PULL & STRAIGHTEN', amountCents: 50000 },
      { description: 'N/S/R CHASSIS RAIL ALIGNMENT', amountCents: 25000 },
      { description: 'O/S/R CHASSIS RAIL ALIGNMENT', amountCents: 25000 },
      { description: 'SQUARE UP & ADJUST ALL GAPS AND TRIAL FIT PARTS', amountCents: 20000 },
    ],
    paint: [
      { description: 'MIX & MATCH COLOUR TINT', amountCents: 8000 },
      { description: 'SPRAY BOOTH ALLOWANCE', amountCents: 18000 },
      { description: 'FLEX AIDE PLASTICISER', amountCents: 4000 },
      { description: 'INJECT CAVITY WAX RUSTPROOFING', amountCents: 4000 },
      { description: 'REAR BUMPER BAR COVER', amountCents: 38000 },
      { description: 'REAR BUMPER BAR PARKING SENSORS', amountCents: 8000 },
      { description: 'BEAVER PANEL IN & OUT', amountCents: 25000 },
      { description: 'TAILGATE OUT & IN', amountCents: 55000 },
      { description: 'TAILGATE APERTURES', amountCents: 10000 },
      { description: 'TAILGATE HINGES', amountCents: 5000 },
      { description: 'BOOT FLOOR INTERNAL', amountCents: 12000 },
      { description: 'L/H/R QTR PANEL BLEND & CLEAR', amountCents: 38000 },
      { description: 'FUEL DOOR', amountCents: 3500 },
      { description: 'L/H CANT RAIL BLEND', amountCents: 18000 },
      { description: 'R/H/R QTR PANEL BLEND & CLEAR', amountCents: 38000 },
      { description: 'R/H CANT RAIL BLEND', amountCents: 18000 },
      { description: 'BLACKEN UNDER', amountCents: 5000 },
      { description: 'BRUSH TOUCH UP BOLTS', amountCents: 2000 },
      { description: 'SEAM SEAL BEAVER PANELS', amountCents: 8000 },
      { description: 'DENIB & POLISH ALLOWANCE', amountCents: 15000 },
    ],
    other: [
      { description: 'HOIST INSPECTION & ROAD TEST', amountCents: 8000 },
      { description: 'ENVIRONMENTAL LEVY', amountCents: 2000 },
      { description: 'PRE & POST DIAGNOSTIC CHECK AND CLEAR CODES', amountCents: 30000 },
      { description: 'SETUP ON PULLING SYSTEM', amountCents: 10000 },
      { description: 'WASH AND DETAIL VEHICLE AFTER REPAIRS', amountCents: 14000 },
      { description: 'WRAP, LABEL AND STORE UNDAMAGED PARTS', amountCents: 5000 },
      { description: 'DISCONNECT & RECONNECT BATTERY', amountCents: 2000 },
    ],
    fallbackParts: [
      { description: 'REAR BUMPER BAR COVER (GENUINE OEM)', partNo: 'OEM-RR-BUMP', qty: 1, unitPriceCents: 87519 },
      { description: 'REAR BUMPER BAR LOWER VALANCE', partNo: 'OEM-RR-LOWER', qty: 1, unitPriceCents: 43901 },
      { description: 'REAR BUMPER L/H & R/H REFLECTORS', partNo: 'OEM-RR-REFL', qty: 2, unitPriceCents: 11000 },
      { description: 'REAR PARKING SENSORS', partNo: 'OEM-RR-SENS', qty: 4, unitPriceCents: 26000 },
      { description: 'L/H TAIL LAMP ASSEMBLY', partNo: 'OEM-LH-TAIL', qty: 1, unitPriceCents: 42813 },
      { description: 'BEAVER / REAR BODY PANEL', partNo: 'OEM-BEAVER', qty: 1, unitPriceCents: 30706 },
      { description: 'TAILGATE SHELL ASSEMBLY', partNo: 'OEM-TAILGATE', qty: 1, unitPriceCents: 201101 },
      { description: 'CLIPS AND WORKSHOP SUNDRIES', partNo: 'STOCK', qty: 1, unitPriceCents: 3000 },
    ],
  },
  {
    id: 'rear-medium',
    title: 'Rear-End Smash — Medium (Bumper, Reo Bar, Sensors & Beaver)',
    zone: 'Rear',
    summary: '16 granular R&R lines · 2 structural pull lines · 9 paint lines · 5 sublet/other lines',
    partKeywords: ['rear bumper', 'reinforcement', 'reflector', 'parking sensor', 'tail lamp'],
    rr: [
      { description: 'REAR BUMPER BAR COVER', amountCents: 20000 },
      { description: 'REAR BUMPER LOWER VALANCE / DIFFUSER', amountCents: 6000 },
      { description: 'REAR BUMPER IMPACT REINFORCEMENT BAR', amountCents: 12000 },
      { description: 'REAR BUMPER L/H SIDE RETAINER BRACKET', amountCents: 2500 },
      { description: 'REAR BUMPER R/H SIDE RETAINER BRACKET', amountCents: 2500 },
      { description: 'REAR BUMPER L/H REFLECTOR', amountCents: 3000 },
      { description: 'REAR BUMPER R/H REFLECTOR', amountCents: 3000 },
      { description: 'REAR PARKING SENSORS & WIRING HARNESS', amountCents: 8000 },
      { description: 'L/H OUTER TAIL LAMP ASSY', amountCents: 4000 },
      { description: 'R/H OUTER TAIL LAMP ASSY', amountCents: 4000 },
      { description: 'BOOT FLOOR TRIMS & SEAL', amountCents: 9500 },
      { description: 'REAR NUMBER PLATE & LAMP', amountCents: 1500 },
    ],
    repair: [
      { description: 'BEAVER PANEL ALIGN & STRAIGHTEN', amountCents: 28000 },
      { description: 'TRIAL FIT BUMPER & CHECK BOOT GAP', amountCents: 12000 },
    ],
    paint: [
      { description: 'MIX & MATCH COLOUR TINT', amountCents: 8000 },
      { description: 'SPRAY BOOTH ALLOWANCE', amountCents: 16000 },
      { description: 'FLEX AIDE PLASTICISER', amountCents: 4000 },
      { description: 'REAR BUMPER BAR COVER', amountCents: 38000 },
      { description: 'REAR PARKING SENSORS COLOUR MATCH', amountCents: 8000 },
      { description: 'BEAVER PANEL RUSTPROOF & SEAL', amountCents: 14000 },
      { description: 'BLACKEN UNDER & TOUCH UP BOLTS', amountCents: 4500 },
      { description: 'DENIB & POLISH ALLOWANCE', amountCents: 12000 },
    ],
    other: [
      { description: 'PRE & POST DIAGNOSTIC SCAN & SENSOR CALIBRATION', amountCents: 26000 },
      { description: 'ENVIRONMENTAL LEVY', amountCents: 2000 },
      { description: 'DISCONNECT & RECONNECT BATTERY', amountCents: 2000 },
      { description: 'WRAP, LABEL AND STORE PARTS', amountCents: 4500 },
      { description: 'WASH & DETAIL VEHICLE', amountCents: 12000 },
    ],
    fallbackParts: [
      { description: 'REAR BUMPER BAR COVER (GENUINE OEM)', partNo: 'OEM-RR-BUMP', qty: 1, unitPriceCents: 87519 },
      { description: 'REAR BUMPER REINFORCEMENT IMPACT BEAM', partNo: 'OEM-RR-REO', qty: 1, unitPriceCents: 46500 },
      { description: 'REAR PARKING SENSORS', partNo: 'OEM-RR-SENS', qty: 4, unitPriceCents: 24500 },
      { description: 'CLIPS AND WORKSHOP SUNDRIES', partNo: 'STOCK', qty: 1, unitPriceCents: 3000 },
    ],
  },
  {
    id: 'front-heavy',
    title: 'Front-End Smash — Heavy (Bumper, Headlamps, Bonnet, Guards & Rad Support)',
    zone: 'Front',
    summary: '21 granular R&R lines · 3 structural lines · 11 paint lines · 6 ADAS/sublet lines',
    partKeywords: ['front bumper', 'headlamp', 'bonnet', 'grille', 'radiator support', 'condenser', 'guard'],
    rr: [
      { description: 'FRONT BUMPER BAR COVER', amountCents: 22000 },
      { description: 'FRONT RADIATOR GRILLE & BADGE', amountCents: 6500 },
      { description: 'FRONT BUMPER REINFORCEMENT IMPACT BEAM', amountCents: 14000 },
      { description: 'FRONT BUMPER L/H & R/H BRACKETS / RETAINERS', amountCents: 5000 },
      { description: 'L/H HEADLAMP ASSEMBLY (R&R + AIM)', amountCents: 9500 },
      { description: 'R/H HEADLAMP ASSEMBLY (R&R + AIM)', amountCents: 9500 },
      { description: 'L/H FOG LAMP / DRL BEZEL', amountCents: 4500 },
      { description: 'R/H FOG LAMP / DRL BEZEL', amountCents: 4500 },
      { description: 'BONNET PANEL R&R + HINGES & LATCH', amountCents: 18500 },
      { description: 'L/H FRONT GUARD / FENDER & LINER', amountCents: 19500 },
      { description: 'R/H FRONT GUARD / FENDER & LINER', amountCents: 19500 },
      { description: 'RADIATOR SUPPORT PANEL & COOLING PACK R&I', amountCents: 48000 },
      { description: 'A/C CONDENSER & RADIATOR DEGASS / RECHARGE', amountCents: 22000 },
      { description: 'UNDERBODY SPLASH SHIELD / ENGINE TRAY', amountCents: 6500 },
      { description: 'FRONT RADAR / AEB SENSOR BRACKET & HARNESS', amountCents: 11000 },
    ],
    repair: [
      { description: 'FRONT RAIL ENDS & APRON ALIGNMENT', amountCents: 42000 },
      { description: 'SQUARE UP BONNET, GUARDS & HEADLAMP GAPS', amountCents: 18000 },
    ],
    paint: [
      { description: 'MIX & MATCH COLOUR TINT', amountCents: 8000 },
      { description: 'SPRAY BOOTH ALLOWANCE', amountCents: 18000 },
      { description: 'FLEX AIDE PLASTICISER', amountCents: 4000 },
      { description: 'FRONT BUMPER BAR COVER', amountCents: 38000 },
      { description: 'BONNET PANEL IN & OUT', amountCents: 48000 },
      { description: 'L/H FRONT GUARD', amountCents: 28000 },
      { description: 'R/H FRONT GUARD', amountCents: 28000 },
      { description: 'RADIATOR SUPPORT UPPER TIE BAR', amountCents: 14000 },
      { description: 'INJECT CAVITY WAX & TOUCH UP BOLTS', amountCents: 6000 },
      { description: 'DENIB & POLISH ALLOWANCE', amountCents: 15000 },
    ],
    other: [
      { description: 'PRE & POST DIAGNOSTIC SCAN & CLEAR CODES', amountCents: 28000 },
      { description: 'FRONT RADAR / AEB ADAS STATIC & DYNAMIC CALIBRATION', amountCents: 35000 },
      { description: 'A/C RE-GAS & PRESSURE TEST', amountCents: 24000 },
      { description: '4-WHEEL ALIGNMENT & SUSPENSION CHECK', amountCents: 15000 },
      { description: 'ENVIRONMENTAL LEVY & COOLANT DISPOSAL', amountCents: 3500 },
      { description: 'WASH AND DETAIL VEHICLE AFTER REPAIRS', amountCents: 14000 },
    ],
    fallbackParts: [
      { description: 'FRONT BUMPER BAR COVER (GENUINE OEM)', partNo: 'OEM-FR-BUMP', qty: 1, unitPriceCents: 89000 },
      { description: 'FRONT RADIATOR GRILLE ASSEMBLY', partNo: 'OEM-FR-GRILLE', qty: 1, unitPriceCents: 42000 },
      { description: 'L/H & R/H LED HEADLAMP ASSEMBLIES', partNo: 'OEM-HEADLAMP', qty: 2, unitPriceCents: 115000 },
      { description: 'BONNET PANEL (GENUINE OEM)', partNo: 'OEM-BONNET', qty: 1, unitPriceCents: 128000 },
      { description: 'CLIPS AND WORKSHOP SUNDRIES', partNo: 'STOCK', qty: 1, unitPriceCents: 3500 },
    ],
  },
  {
    id: 'side-quarter',
    title: 'Side / Quarter Impact — Doors, Mirror, Sill & Rear Quarter',
    zone: 'LH Side',
    summary: '16 granular R&R lines · 3 panel repair lines · 10 paint/blend lines · 5 sublet/other lines',
    partKeywords: ['door', 'mirror', 'quarter panel', 'sill', 'wheel arch'],
    rr: [
      { description: 'FRONT DOOR SHELL / TRIM, GLASS & REGULATOR', amountCents: 46000 },
      { description: 'REAR DOOR SHELL / TRIM, GLASS & HANDLE', amountCents: 44000 },
      { description: 'EXTERIOR DOOR MIRROR ASSY & BLIND SPOT SENSOR', amountCents: 8500 },
      { description: 'DOOR BELT MOULDINGS & WEATHERSTRIPS', amountCents: 7000 },
      { description: 'SILL / ROCKER PANEL MOULDING & CLIPS', amountCents: 11000 },
      { description: 'REAR QUARTER PANEL WHEEL ARCH MOULD & LINER', amountCents: 9500 },
      { description: 'REAR QUARTER GLASS REMOVE & REFIT', amountCents: 18000 },
      { description: 'FUEL DOOR / FLAP & ACTUATOR', amountCents: 4000 },
    ],
    repair: [
      { description: 'REAR QUARTER PANEL METAL REPAIR & FILE FINISH', amountCents: 42000 },
      { description: 'B-PILLAR / SILL APERTURE PULL & ALIGN', amountCents: 28000 },
      { description: 'DOOR HINGES ALIGN & CHECK GAPS', amountCents: 9000 },
    ],
    paint: [
      { description: 'MIX & MATCH COLOUR TINT', amountCents: 8000 },
      { description: 'SPRAY BOOTH ALLOWANCE', amountCents: 18000 },
      { description: 'FRONT DOOR IN & OUT', amountCents: 42000 },
      { description: 'REAR DOOR IN & OUT', amountCents: 42000 },
      { description: 'REAR QUARTER PANEL & CANT RAIL BLEND', amountCents: 46000 },
      { description: 'FRONT GUARD ADJACENT COLOUR BLEND', amountCents: 22000 },
      { description: 'MIRROR CAP & SILL MOULDING', amountCents: 14000 },
      { description: 'INJECT CAVITY WAX & SEAM SEAL', amountCents: 8000 },
      { description: 'DENIB & POLISH ALLOWANCE', amountCents: 15000 },
    ],
    other: [
      { description: 'PRE & POST DIAGNOSTIC SCAN (BSM / AIRBAG CHECK)', amountCents: 26000 },
      { description: '4-WHEEL ALIGNMENT CHECK', amountCents: 14000 },
      { description: 'ENVIRONMENTAL LEVY', amountCents: 2000 },
      { description: 'DISCONNECT & RECONNECT BATTERY', amountCents: 2000 },
      { description: 'WASH AND DETAIL VEHICLE', amountCents: 12000 },
    ],
    fallbackParts: [
      { description: 'FRONT DOOR SHELL (GENUINE OEM)', partNo: 'OEM-FDOOR', qty: 1, unitPriceCents: 145000 },
      { description: 'REAR DOOR SHELL (GENUINE OEM)', partNo: 'OEM-RDOOR', qty: 1, unitPriceCents: 138000 },
      { description: 'EXTERIOR DOOR MIRROR ASSEMBLY', partNo: 'OEM-MIRROR', qty: 1, unitPriceCents: 48500 },
      { description: 'CLIPS AND WORKSHOP SUNDRIES', partNo: 'STOCK', qty: 1, unitPriceCents: 3000 },
    ],
  },
];

export function buildGeneratedClaimLines(
  template: GranularClaimTemplate,
  matchedAuParts: Array<{
    description: string;
    partNo: string;
    supplyType: 'OEM' | 'Aftermarket' | 'Recycled';
    supplier: string;
    priceAudExGst: number;
    itemWebUrl?: string;
  }>,
  defaultMarkupBps = 0
): {
  rr: LabourLineItem[];
  repair: LabourLineItem[];
  paint: LabourLineItem[];
  other: LabourLineItem[];
  parts: PartLineItem[];
} {
  const stamp = Date.now();
  const rr: LabourLineItem[] = template.rr.map((r, i) => ({
    id: `naf-rr-${stamp}-${i}`,
    description: r.description,
    hoursHundredths: 0,
    rateCents: 0,
    amountCents: r.amountCents,
  }));
  const repair: LabourLineItem[] = template.repair.map((r, i) => ({
    id: `naf-rep-${stamp}-${i}`,
    description: r.description,
    hoursHundredths: 0,
    rateCents: 0,
    amountCents: r.amountCents,
  }));
  const paint: LabourLineItem[] = template.paint.map((r, i) => ({
    id: `naf-pnt-${stamp}-${i}`,
    description: r.description,
    hoursHundredths: 0,
    rateCents: 0,
    amountCents: r.amountCents,
  }));
  const other: LabourLineItem[] = template.other.map((r, i) => ({
    id: `naf-oth-${stamp}-${i}`,
    description: r.description,
    hoursHundredths: 0,
    rateCents: 0,
    amountCents: r.amountCents,
  }));

  const parts: PartLineItem[] =
    matchedAuParts.length > 0
      ? matchedAuParts.map((p, i) => ({
          id: `naf-prt-${stamp}-${i}`,
          description: p.description,
          partNo: p.partNo,
          supplyType: p.supplyType,
          supplier: p.supplier,
          markupBps: defaultMarkupBps,
          qty: 1,
          unitPriceCents: Math.round(p.priceAudExGst * 100),
          sourceUrl: p.itemWebUrl || '',
        }))
      : template.fallbackParts.map((p, i) => ({
          id: `naf-prt-${stamp}-${i}`,
          description: p.description,
          partNo: p.partNo,
          supplyType: p.partNo === 'STOCK' ? 'Stock' : 'OEM',
          supplier: p.partNo === 'STOCK' ? 'Workshop Consumables' : 'AU OEM Benchmark (Verify RRP)',
          markupBps: p.partNo === 'STOCK' ? 0 : defaultMarkupBps,
          qty: p.qty,
          unitPriceCents: p.unitPriceCents,
        }));

  // Always include Workshop Clips & Sundries on real matched packs if not already present
  if (matchedAuParts.length > 0 && !parts.some((p) => p.partNo === 'STOCK')) {
    parts.push({
      id: `naf-prt-${stamp}-sundries`,
      description: 'CLIPS, FASTENERS AND WORKSHOP SUNDRIES',
      partNo: 'STOCK',
      supplyType: 'Stock',
      supplier: 'Workshop Consumables',
      markupBps: 0,
      qty: 1,
      unitPriceCents: 3500,
    });
  }

  return { rr, repair, paint, other, parts };
}
