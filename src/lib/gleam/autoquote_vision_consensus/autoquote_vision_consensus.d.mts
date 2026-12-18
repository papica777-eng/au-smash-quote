import type * as _ from "./gleam.d.mts";

export class BftVerdict extends _.CustomType {
  /** @deprecated */
  constructor(
    consensus_bps: number,
    agreement_bps: number,
    quorum_reached: boolean,
    byzantine_damped: boolean,
    active_voters: number,
    severity_tier: number
  );
  /** @deprecated */
  consensus_bps: number;
  /** @deprecated */
  agreement_bps: number;
  /** @deprecated */
  quorum_reached: boolean;
  /** @deprecated */
  byzantine_damped: boolean;
  /** @deprecated */
  active_voters: number;
  /** @deprecated */
  severity_tier: number;
}
export function BftVerdict$BftVerdict(
  consensus_bps: number,
  agreement_bps: number,
  quorum_reached: boolean,
  byzantine_damped: boolean,
  active_voters: number,
  severity_tier: number,
): BftVerdict$;
export function BftVerdict$isBftVerdict(value: any): value is BftVerdict$;
export function BftVerdict$BftVerdict$0(value: BftVerdict$): number;
export function BftVerdict$BftVerdict$consensus_bps(value: BftVerdict$): number;
export function BftVerdict$BftVerdict$1(value: BftVerdict$): number;
export function BftVerdict$BftVerdict$agreement_bps(value: BftVerdict$): number;
export function BftVerdict$BftVerdict$2(value: BftVerdict$): boolean;
export function BftVerdict$BftVerdict$quorum_reached(value: BftVerdict$): boolean;
export function BftVerdict$BftVerdict$3(
  value: BftVerdict$,
): boolean;
export function BftVerdict$BftVerdict$byzantine_damped(value: BftVerdict$): boolean;
export function BftVerdict$BftVerdict$4(
  value: BftVerdict$,
): number;
export function BftVerdict$BftVerdict$active_voters(value: BftVerdict$): number;
export function BftVerdict$BftVerdict$5(value: BftVerdict$): number;
export function BftVerdict$BftVerdict$severity_tier(value: BftVerdict$): number;

export type BftVerdict$ = BftVerdict;

export class PanelArbitration extends _.CustomType {
  /** @deprecated */
  constructor(
    action_label: string,
    action_code: number,
    supply_mandate: string,
    labour_multiplier_bps: number,
    requires_blend: boolean,
    requires_hidden_inspection: boolean
  );
  /** @deprecated */
  action_label: string;
  /** @deprecated */
  action_code: number;
  /** @deprecated */
  supply_mandate: string;
  /** @deprecated */
  labour_multiplier_bps: number;
  /** @deprecated */
  requires_blend: boolean;
  /** @deprecated */
  requires_hidden_inspection: boolean;
}
export function PanelArbitration$PanelArbitration(
  action_label: string,
  action_code: number,
  supply_mandate: string,
  labour_multiplier_bps: number,
  requires_blend: boolean,
  requires_hidden_inspection: boolean,
): PanelArbitration$;
export function PanelArbitration$isPanelArbitration(
  value: any,
): value is PanelArbitration$;
export function PanelArbitration$PanelArbitration$0(value: PanelArbitration$): string;
export function PanelArbitration$PanelArbitration$action_label(
  value: PanelArbitration$,
): string;
export function PanelArbitration$PanelArbitration$1(value: PanelArbitration$): number;
export function PanelArbitration$PanelArbitration$action_code(
  value: PanelArbitration$,
): number;
export function PanelArbitration$PanelArbitration$2(value: PanelArbitration$): string;
export function PanelArbitration$PanelArbitration$supply_mandate(
  value: PanelArbitration$,
): string;
export function PanelArbitration$PanelArbitration$3(value: PanelArbitration$): number;
export function PanelArbitration$PanelArbitration$labour_multiplier_bps(
  value: PanelArbitration$,
): number;
export function PanelArbitration$PanelArbitration$4(value: PanelArbitration$): boolean;
export function PanelArbitration$PanelArbitration$requires_blend(
  value: PanelArbitration$,
): boolean;
export function PanelArbitration$PanelArbitration$5(value: PanelArbitration$): boolean;
export function PanelArbitration$PanelArbitration$requires_hidden_inspection(
  value: PanelArbitration$,
): boolean;

export type PanelArbitration$ = PanelArbitration;

export class ScanGovernorPlan extends _.CustomType {
  /** @deprecated */
  constructor(scan_max_dim: number, mode_label: string, use_heavy_ao: boolean);
  /** @deprecated */
  scan_max_dim: number;
  /** @deprecated */
  mode_label: string;
  /** @deprecated */
  use_heavy_ao: boolean;
}
export function ScanGovernorPlan$ScanGovernorPlan(
  scan_max_dim: number,
  mode_label: string,
  use_heavy_ao: boolean,
): ScanGovernorPlan$;
export function ScanGovernorPlan$isScanGovernorPlan(
  value: any,
): value is ScanGovernorPlan$;
export function ScanGovernorPlan$ScanGovernorPlan$0(value: ScanGovernorPlan$): number;
export function ScanGovernorPlan$ScanGovernorPlan$scan_max_dim(
  value: ScanGovernorPlan$,
): number;
export function ScanGovernorPlan$ScanGovernorPlan$1(value: ScanGovernorPlan$): string;
export function ScanGovernorPlan$ScanGovernorPlan$mode_label(
  value: ScanGovernorPlan$,
): string;
export function ScanGovernorPlan$ScanGovernorPlan$2(value: ScanGovernorPlan$): boolean;
export function ScanGovernorPlan$ScanGovernorPlan$use_heavy_ao(
  value: ScanGovernorPlan$,
): boolean;

export type ScanGovernorPlan$ = ScanGovernorPlan;

export function govern_scan_resolution(batch_size: number, last_scan_ms: number): ScanGovernorPlan$;

export function arbitrate_bft_damage_consensus(
  rust_scharr_bps: number,
  zig_geom_bps: number,
  mojo_bayesian_bps: number,
  neural_clip_bps: number,
  neural_active: boolean
): BftVerdict$;

export function arbitrate_bft_surface_consensus(
  rust_scharr_bps: number,
  zig_geom_bps: number,
  mojo_bayesian_bps: number,
  surface_integrity_bps: number,
  neural_clip_bps: number,
  surface_active: boolean,
  neural_active: boolean
): BftVerdict$;

export function arbitrate_panel_decision(
  is_glass_or_lamp: boolean,
  is_structural_panel: boolean,
  consensus_bps: number,
  cavity_bps: number,
  glass_bps: number,
  hidden_risk_bps: number,
  vehicle_age_years: number,
  insurer_oem_max_years: number
): PanelArbitration$;

export function forensic_digest_hex(payload: string): string;

export function compute_evidence_merkle_root(evidence_leaves: _.List<string>): string;
