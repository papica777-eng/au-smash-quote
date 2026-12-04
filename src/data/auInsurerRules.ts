import type { Estimate, QuoteTotals } from '../lib/types';
import type { SmashWasmEngine } from '../lib/wasmEngine';
import { decodeVinDetails } from '../lib/auRegoLookup';

/**
 * Mirrors `soul/au_insurer_rules.soul` — executed deterministically via Rust/Wasm integer-cent math.
 */
export interface AuInsurerRuleProfile {
  id: 'IAG_NRMA' | 'SUNCORP_AAMI' | 'ALLIANZ_AU' | 'YOUI_PRIVATE';
  label: string;
  writeoffThresholdBps: number; // e.g. 6500 = 65.00% of Pre-Accident Book Value (PABV)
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
    newCarOemOnlyYears: 3,
    maxPartsMarkupBps: 1500,
    maxHourlyRateCents: 12500,
    overquoteFlagBps: 1500,
  },
  {
    id: 'SUNCORP_AAMI',
    label: 'Suncorp / AAMI / GIO / Apia',
    writeoffThresholdBps: 6800,
    newCarOemOnlyYears: 2,
    maxPartsMarkupBps: 1500,
    maxHourlyRateCents: 12000,
    overquoteFlagBps: 1500,
  },
  {
    id: 'ALLIANZ_AU',
    label: 'Allianz Australia / Club Marine',
    writeoffThresholdBps: 6500,
    newCarOemOnlyYears: 3,
    maxPartsMarkupBps: 1800,
    maxHourlyRateCents: 12800,
    overquoteFlagBps: 1500,
  },
  {
    id: 'YOUI_PRIVATE',
    label: 'Youi / Budget Direct / Private Fleet',
    writeoffThresholdBps: 7000,
    newCarOemOnlyYears: 2,
    maxPartsMarkupBps: 2000,
    maxHourlyRateCents: 13500,
    overquoteFlagBps: 1500,
  },
];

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
}

export function evaluateInsurerCompliance(
  estimate: Estimate,
  totals: QuoteTotals,
  profile: AuInsurerRuleProfile,
  pabvCents: number,
  engine: SmashWasmEngine
): InsurerComplianceVerdict {
  const flags: ComplianceFlag[] = [];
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

  return {
    profile,
    pabvCents,
    writeoffRatioBps,
    writeoffStatus,
    vehicleYear: vinInfo.modelYear,
    flags,
  };
}
