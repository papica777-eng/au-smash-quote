import type { Estimate, QuoteTotals } from '../lib/types';
import type { SmashWasmEngine } from '../lib/wasmEngine';
import { decodeVinDetails } from '../lib/auRegoLookup.ts';

/**
 * Mirrors `soul/au_insurer_rules.soul` — executed deterministically via Rust/Wasm integer-cent math.
 */
export type AuInsurerProfileId =
  | 'IAG_NRMA'
  | 'SUNCORP_AAMI'
  | 'ALLIANZ_AU'
  | 'QBE_ELDERS'
  | 'RACQ_RAA_CLUBS'
  | 'YOUI_PRIVATE';

export interface AuInsurerRuleProfile {
  id: AuInsurerProfileId;
  label: string;
  writeoffThresholdBps: number; // e.g. 6500 = 65.00% of Pre-Accident Book Value (PABV)
  defaultSalvageRecoveryBps: number; // Typical Pickles / Manheim auction salvage recovery (e.g. 2200 = 22%)
  newCarOemOnlyYears: number;
  maxPartsMarkupBps: number;
  maxHourlyRateCents: number;
  overquoteFlagBps: number;
}

export const AU_INSURER_PROFILES: AuInsurerRuleProfile[] = [
  {
    id: 'IAG_NRMA',
    label: 'IAG / NRMA / CGU / SGIO / RACV',
    writeoffThresholdBps: 6500,
    defaultSalvageRecoveryBps: 2200,
    newCarOemOnlyYears: 3,
    maxPartsMarkupBps: 1500,
    maxHourlyRateCents: 12500,
    overquoteFlagBps: 1500,
  },
  {
    id: 'SUNCORP_AAMI',
    label: 'Suncorp / AAMI / GIO / Apia / Shannons',
    writeoffThresholdBps: 6800,
    defaultSalvageRecoveryBps: 2000,
    newCarOemOnlyYears: 2,
    maxPartsMarkupBps: 1500,
    maxHourlyRateCents: 12000,
    overquoteFlagBps: 1500,
  },
  {
    id: 'ALLIANZ_AU',
    label: 'Allianz Australia / TIO',
    writeoffThresholdBps: 6500,
    defaultSalvageRecoveryBps: 2200,
    newCarOemOnlyYears: 3,
    maxPartsMarkupBps: 1800,
    maxHourlyRateCents: 12800,
    overquoteFlagBps: 1500,
  },
  {
    id: 'QBE_ELDERS',
    label: 'QBE Australia / Elders Insurance',
    writeoffThresholdBps: 6500,
    defaultSalvageRecoveryBps: 2100,
    newCarOemOnlyYears: 3,
    maxPartsMarkupBps: 1500,
    maxHourlyRateCents: 12600,
    overquoteFlagBps: 1500,
  },
  {
    id: 'RACQ_RAA_CLUBS',
    label: 'RACQ / RAA / RACWA / RACT Clubs',
    writeoffThresholdBps: 6700,
    defaultSalvageRecoveryBps: 2100,
    newCarOemOnlyYears: 3,
    maxPartsMarkupBps: 1600,
    maxHourlyRateCents: 12500,
    overquoteFlagBps: 1500,
  },
  {
    id: 'YOUI_PRIVATE',
    label: 'Youi / Budget Direct / Private & Fleet',
    writeoffThresholdBps: 7000,
    defaultSalvageRecoveryBps: 1800,
    newCarOemOnlyYears: 2,
    maxPartsMarkupBps: 2000,
    maxHourlyRateCents: 13500,
    overquoteFlagBps: 1500,
  },
];

export interface SalvageEconomicsSummary {
  salvageValueCents: number;
  hireCarExposureCents: number;
  supplementBufferCents: number;
  totalEconomicExposureCents: number;
  netWriteOffCeilingCents: number;
  economicLossExceeded: boolean;
  wovrClassification: 'NONE' | 'REPAIRABLE_WRITE_OFF_VIV' | 'STATUTORY_WRITE_OFF_RISK';
}

export interface ComplianceFlag {
  severity: 'ok' | 'warn' | 'critical';
  code: string;
  title: string;
  detail: string;
}

export interface InsurerComplianceVerdict {
  profile: AuInsurerRuleProfile;
  pabvCents: number;
  writeoffRatioBps: number;
  writeoffStatus: 0 | 1 | 2; // 0 = OK, 1 = Borderline, 2 = Write-Off
  vehicleYear: number | null;
  flags: ComplianceFlag[];
  salvageEconomics: SalvageEconomicsSummary;
}

export function evaluateInsurerCompliance(
  estimate: Estimate,
  totals: QuoteTotals,
  profile: AuInsurerRuleProfile,
  pabvCents: number,
  engine: SmashWasmEngine,
  opts?: { salvageBps?: number; hireCarDays?: number; dailyHireCents?: number }
): InsurerComplianceVerdict {
  const flags: ComplianceFlag[] = [];
  const salvageBps = opts?.salvageBps ?? profile.defaultSalvageRecoveryBps;
  const hireCarDays = Math.max(0, Math.round(opts?.hireCarDays ?? 0));
  const dailyHireCents = Math.max(0, Math.round(opts?.dailyHireCents ?? 9500));

  const salvageValueCents = pabvCents > 0 ? Math.round((pabvCents * salvageBps) / 10000) : 0;
  const hireCarExposureCents = hireCarDays * dailyHireCents;
  const supplementBufferCents = Math.round(totals.grandTotalCents * 0.1); // 10% hidden strip-down reserve
  const totalEconomicExposureCents = totals.grandTotalCents + hireCarExposureCents + supplementBufferCents;
  const netWriteOffCeilingCents = Math.max(0, pabvCents - salvageValueCents);
  const economicLossExceeded = pabvCents > 0 && totalEconomicExposureCents >= netWriteOffCeilingCents;

  // Austroads National WOVR Structural Zone Check (≥3 major structural zones or HV floor breach => Statutory Write-Off risk)
  const allText = [
    ...estimate.rr.map((x) => x.description),
    ...estimate.repair.map((x) => x.description),
    ...estimate.parts.map((x) => x.description),
  ].join(' ');
  let structZones = 0;
  if (/chassis\s*rail|frame\s*rail|subframe/i.test(allText)) structZones++;
  if (/pillar|a-pillar|b-pillar|cant\s*rail|turret|roof\s*rail/i.test(allText)) structZones++;
  if (/floor\s*pan|boot\s*floor|firewall|bulkhead/i.test(allText)) structZones++;
  if (/radiator\s*support.*weld|apron|strut\s*tower/i.test(allText)) structZones++;
  const hvBatteryBreach = /hv\s*battery\s*(?:case|pack|tray)|battery\s*enclosure\s*crush/i.test(allText);

  const writeoffRatioBps =
    pabvCents > 0 ? engine.evalWriteoffRatioBps(totals.grandTotalCents, pabvCents) : 0;
  const writeoffStatus =
    pabvCents > 0
      ? engine.evalInsurerWriteoffStatus(
          totals.grandTotalCents,
          pabvCents,
          profile.writeoffThresholdBps
        )
      : 0;

  const wovrClassification: SalvageEconomicsSummary['wovrClassification'] =
    hvBatteryBreach || structZones >= 3
      ? 'STATUTORY_WRITE_OFF_RISK'
      : writeoffStatus === 2 || economicLossExceeded
        ? 'REPAIRABLE_WRITE_OFF_VIV'
        : 'NONE';

  if (pabvCents > 0) {
    const pct = (writeoffRatioBps / 100).toFixed(1);
    const threshPct = (profile.writeoffThresholdBps / 100).toFixed(0);
    if (writeoffStatus === 2) {
      flags.push({
        severity: 'critical',
        code: 'TOTAL_LOSS_WRITEOFF',
        title: `Total Loss / Write-Off Triggered (${pct}% of PABV)`,
        detail: `Exceeds ${profile.label} threshold of ${threshPct}%. Recommend economic/statutory write-off assessment.`,
      });
    } else if (writeoffStatus === 1) {
      flags.push({
        severity: 'warn',
        code: 'BORDERLINE_WRITEOFF',
        title: `Borderline Write-Off Zone (${pct}% of PABV)`,
        detail: `Within 10% of ${profile.label} ${threshPct}% threshold. Watch closely for hidden structural supplements.`,
      });
    } else {
      flags.push({
        severity: 'ok',
        code: 'REPAIRABLE_OK',
        title: `Economically Repairable (${pct}% of PABV)`,
        detail: `Safely below ${profile.label} ${threshPct}% write-off threshold.`,
      });
    }
  }

  // Vehicle age OEM mandate check via ISO-3779 VIN year decoder
  const vinInfo = decodeVinDetails(estimate.header.vin);
  const currentYear = new Date().getFullYear();
  if (vinInfo.modelYear) {
    const age = currentYear - vinInfo.modelYear;
    if (age <= profile.newCarOemOnlyYears) {
      const nonOem = estimate.parts.filter(
        (p) => p.supplyType !== 'OEM' && p.partNo.toUpperCase() !== 'STOCK'
      );
      if (nonOem.length > 0) {
        flags.push({
          severity: 'warn',
          code: 'NEW_CAR_OEM_MANDATE',
          title: `New-Vehicle Genuine OEM Policy (${vinInfo.modelYear} model)`,
          detail: `${profile.label} requires genuine OEM parts for vehicles ≤${profile.newCarOemOnlyYears} years old (${nonOem.length} non-OEM part line${nonOem.length === 1 ? '' : 's'} flagged).`,
        });
      } else {
        flags.push({
          severity: 'ok',
          code: 'OEM_POLICY_PASS',
          title: `Genuine OEM Policy Compliant (${vinInfo.modelYear} model)`,
          detail: `All major replacement parts comply with ${profile.label} new-vehicle OEM policy.`,
        });
      }
    }
  }

  // Parts markup ceiling check
  const overMarkup = estimate.parts.filter((p) => p.markupBps > profile.maxPartsMarkupBps);
  if (overMarkup.length > 0) {
    flags.push({
      severity: 'warn',
      code: 'MARKUP_EXCEEDS_CAP',
      title: `Parts Markup Exceeds ${(profile.maxPartsMarkupBps / 100).toFixed(0)}% Cap`,
      detail: `${overMarkup.length} part line(s) exceed ${profile.label} maximum parts markup allowance.`,
    });
  }

  // Hourly labour rate check
  const allLabour = [...estimate.rr, ...estimate.repair, ...estimate.paint];
  const overRate = allLabour.filter(
    (l) => l.hoursHundredths > 0 && l.rateCents > profile.maxHourlyRateCents
  );
  if (overRate.length > 0) {
    flags.push({
      severity: 'warn',
      code: 'LABOUR_RATE_ABOVE_BENCHMARK',
      title: `Hourly Rate Above A$${(profile.maxHourlyRateCents / 100).toFixed(0)}/hr Benchmark`,
      detail: `${overRate.length} labour line(s) exceed ${profile.label} standard hourly rate benchmark.`,
    });
  }

  if (wovrClassification === 'STATUTORY_WRITE_OFF_RISK') {
    flags.push({
      severity: 'critical',
      code: 'AUSTROADS_WOVR_STATUTORY',
      title: 'Austroads WOVR Statutory Write-Off (SWO) Structural Alert',
      detail: '3+ structural zones or HV battery enclosure impact detected. Verify against Austroads National Damage Assessment Criteria (non-re-registerable in NSW/VIC/QLD).',
    });
  } else if (economicLossExceeded && writeoffStatus < 2) {
    flags.push({
      severity: 'warn',
      code: 'SALVAGE_HIRE_BREAKEVEN_EXCEEDED',
      title: 'Salvage + Credit-Hire Break-Even Ceiling Exceeded',
      detail: `Repair + 10% supplement reserve + ${hireCarDays}d hire car exceeds PABV minus ${(salvageBps / 100).toFixed(0)}% Pickles/Manheim salvage recovery. Recommend Cash-in-Lieu or Total Loss negotiation.`,
    });
  }

  // AS 5732:2022 EV / Hybrid High-Voltage De-Power Compliance Check
  const isEvOrHybrid =
    /\b(EV|HYBRID|PHEV|BYD|TESLA|GEELY|EX5|ATTO|SEAL|MG4|IONIQ|EV5|EV6|POLESTAR)\b/i.test(
      `${estimate.header.vehicle} ${estimate.header.make} ${estimate.header.model}`
    ) || /^L6T|^LRW|^5YJ|^LGX/i.test(estimate.header.vin || '');
  if (isEvOrHybrid && (estimate.rr.length > 0 || estimate.repair.length > 0 || estimate.paint.length > 0)) {
    const hasAs5732 = [...estimate.rr, ...estimate.other].some((l) =>
      /5732|DE-?POWER|HIGH-?VOLTAGE|HV\s+ISOLAT|BATTERY\s+ISOLAT/i.test(l.description)
    );
    if (!hasAs5732) {
      flags.push({
        severity: 'warn',
        code: 'AS5732_EV_DEPOWER_MISSING',
        title: 'AS 5732:2022 EV / Hybrid HV Isolation Line Missing',
        detail: 'Australian Standard AS 5732:2022 mandates High-Voltage LOTO de-powering & <60°C spray-booth thermal monitoring on EV/Hybrid structural or bake repairs (~A$165–A$330 unbilled).',
      });
    }
  }

  return {
    profile,
    pabvCents,
    writeoffRatioBps,
    writeoffStatus,
    vehicleYear: vinInfo.modelYear,
    flags,
    salvageEconomics: {
      salvageValueCents,
      hireCarExposureCents,
      supplementBufferCents,
      totalEconomicExposureCents,
      netWriteOffCeilingCents,
      economicLossExceeded,
      wovrClassification,
    },
  };
}
