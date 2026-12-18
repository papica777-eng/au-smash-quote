/// <reference types="./autoquote_vision_consensus.d.mts" />
import {
  toList,
  Empty as $Empty,
  prepend as listPrepend,
  CustomType as $CustomType,
  divideInt,
  toBitArray,
  bitArraySlice,
  stringBits,
} from "./gleam.mjs";

export class BftVerdict extends $CustomType {
  constructor(consensus_bps, agreement_bps, quorum_reached, byzantine_damped, active_voters, severity_tier) {
    super();
    this.consensus_bps = consensus_bps;
    this.agreement_bps = agreement_bps;
    this.quorum_reached = quorum_reached;
    this.byzantine_damped = byzantine_damped;
    this.active_voters = active_voters;
    this.severity_tier = severity_tier;
  }
}
export const BftVerdict$BftVerdict = (consensus_bps, agreement_bps, quorum_reached, byzantine_damped, active_voters, severity_tier) =>
  new BftVerdict(consensus_bps,
  agreement_bps,
  quorum_reached,
  byzantine_damped,
  active_voters,
  severity_tier);
export const BftVerdict$isBftVerdict = (value) => value instanceof BftVerdict;
export const BftVerdict$BftVerdict$consensus_bps = (value) =>
  value.consensus_bps;
export const BftVerdict$BftVerdict$0 = (value) => value.consensus_bps;
export const BftVerdict$BftVerdict$agreement_bps = (value) =>
  value.agreement_bps;
export const BftVerdict$BftVerdict$1 = (value) => value.agreement_bps;
export const BftVerdict$BftVerdict$quorum_reached = (value) =>
  value.quorum_reached;
export const BftVerdict$BftVerdict$2 = (value) => value.quorum_reached;
export const BftVerdict$BftVerdict$byzantine_damped = (value) =>
  value.byzantine_damped;
export const BftVerdict$BftVerdict$3 = (value) => value.byzantine_damped;
export const BftVerdict$BftVerdict$active_voters = (value) =>
  value.active_voters;
export const BftVerdict$BftVerdict$4 = (value) => value.active_voters;
export const BftVerdict$BftVerdict$severity_tier = (value) =>
  value.severity_tier;
export const BftVerdict$BftVerdict$5 = (value) => value.severity_tier;

export class PanelArbitration extends $CustomType {
  constructor(action_label, action_code, supply_mandate, labour_multiplier_bps, requires_blend, requires_hidden_inspection) {
    super();
    this.action_label = action_label;
    this.action_code = action_code;
    this.supply_mandate = supply_mandate;
    this.labour_multiplier_bps = labour_multiplier_bps;
    this.requires_blend = requires_blend;
    this.requires_hidden_inspection = requires_hidden_inspection;
  }
}
export const PanelArbitration$PanelArbitration = (action_label, action_code, supply_mandate, labour_multiplier_bps, requires_blend, requires_hidden_inspection) =>
  new PanelArbitration(action_label,
  action_code,
  supply_mandate,
  labour_multiplier_bps,
  requires_blend,
  requires_hidden_inspection);
export const PanelArbitration$isPanelArbitration = (value) =>
  value instanceof PanelArbitration;
export const PanelArbitration$PanelArbitration$action_label = (value) =>
  value.action_label;
export const PanelArbitration$PanelArbitration$0 = (value) =>
  value.action_label;
export const PanelArbitration$PanelArbitration$action_code = (value) =>
  value.action_code;
export const PanelArbitration$PanelArbitration$1 = (value) => value.action_code;
export const PanelArbitration$PanelArbitration$supply_mandate = (value) =>
  value.supply_mandate;
export const PanelArbitration$PanelArbitration$2 = (value) =>
  value.supply_mandate;
export const PanelArbitration$PanelArbitration$labour_multiplier_bps = (value) =>
  value.labour_multiplier_bps;
export const PanelArbitration$PanelArbitration$3 = (value) =>
  value.labour_multiplier_bps;
export const PanelArbitration$PanelArbitration$requires_blend = (value) =>
  value.requires_blend;
export const PanelArbitration$PanelArbitration$4 = (value) =>
  value.requires_blend;
export const PanelArbitration$PanelArbitration$requires_hidden_inspection = (value) =>
  value.requires_hidden_inspection;
export const PanelArbitration$PanelArbitration$5 = (value) =>
  value.requires_hidden_inspection;

export class ScanGovernorPlan extends $CustomType {
  constructor(scan_max_dim, mode_label, use_heavy_ao) {
    super();
    this.scan_max_dim = scan_max_dim;
    this.mode_label = mode_label;
    this.use_heavy_ao = use_heavy_ao;
  }
}
export const ScanGovernorPlan$ScanGovernorPlan = (scan_max_dim, mode_label, use_heavy_ao) =>
  new ScanGovernorPlan(scan_max_dim, mode_label, use_heavy_ao);
export const ScanGovernorPlan$isScanGovernorPlan = (value) =>
  value instanceof ScanGovernorPlan;
export const ScanGovernorPlan$ScanGovernorPlan$scan_max_dim = (value) =>
  value.scan_max_dim;
export const ScanGovernorPlan$ScanGovernorPlan$0 = (value) =>
  value.scan_max_dim;
export const ScanGovernorPlan$ScanGovernorPlan$mode_label = (value) =>
  value.mode_label;
export const ScanGovernorPlan$ScanGovernorPlan$1 = (value) => value.mode_label;
export const ScanGovernorPlan$ScanGovernorPlan$use_heavy_ao = (value) =>
  value.use_heavy_ao;
export const ScanGovernorPlan$ScanGovernorPlan$2 = (value) =>
  value.use_heavy_ao;

function clamp_int(v, lo, hi) {
  let $ = v < lo;
  if ($) {
    return lo;
  } else {
    let $1 = v > hi;
    if ($1) {
      return hi;
    } else {
      return v;
    }
  }
}

function abs_int(v) {
  let $ = v < 0;
  if ($) {
    return 0 - v;
  } else {
    return v;
  }
}

function max_int(a, b) {
  let $ = a >= b;
  if ($) {
    return a;
  } else {
    return b;
  }
}

/**
 * Dynamically selects optimal scan resolution to preserve snappy UI latency
 * whether assessing 1 photo or a 20-photo insurance claim pack.
 */
export function govern_scan_resolution(batch_size, last_scan_ms) {
  let $ = (batch_size >= 10) || (last_scan_ms > 240);
  if ($) {
    return new ScanGovernorPlan(192, "BATCH_COOLDOWN_192", true);
  } else {
    let $1 = (batch_size >= 5) || (last_scan_ms > 150);
    if ($1) {
      return new ScanGovernorPlan(256, "BALANCED_256", true);
    } else {
      let $2 = (batch_size >= 3) || (last_scan_ms > 110);
      if ($2) {
        return new ScanGovernorPlan(320, "PRECISION_320", true);
      } else {
        return new ScanGovernorPlan(512, "PRECISION_512", true);
      }
    }
  }
}

function vote_weight(score_bps, base_weight, anchor_bps) {
  let $ = base_weight <= 0;
  if ($) {
    return [0, false];
  } else {
    let drift = abs_int(score_bps - anchor_bps);
    let $1 = drift > 3400;
    if ($1) {
      return [globalThis.Math.trunc(base_weight / 2), true];
    } else {
      return [base_weight, false];
    }
  }
}

function voter_agrees(score_bps, consensus_bps, weight) {
  let $ = weight <= 0;
  if ($) {
    return 0;
  } else {
    let $1 = abs_int(score_bps - consensus_bps) <= 2600;
    if ($1) {
      return weight;
    } else {
      return 0;
    }
  }
}

/**
 * Fuses votes from up to 4 independent vision engines with 66.7% BFT quorum check:
 *   - Rust/Wasm Scharr 3x3 Crease Engine (weight 220)
 *   - Zig 0.15 3D Differential Geometry / Normal / AO Engine (weight 320)
 *   - Mojo Bayesian Panel Probability Tensor (weight 260)
 *   - Neural Vision AI (Desktop Rust Candle CLIP ViT-B/32 or Server VLM, weight 400 when active)
 * Pass `neural_active = False` when running strictly offline in a standard web browser.
 */
export function arbitrate_bft_damage_consensus(
  rust_scharr_bps,
  zig_geom_bps,
  mojo_bayesian_bps,
  neural_clip_bps,
  neural_active
) {
  let s_rust = clamp_int(rust_scharr_bps, 0, 10_000);
  let s_zig = clamp_int(zig_geom_bps, 0, 10_000);
  let s_mojo = clamp_int(mojo_bayesian_bps, 0, 10_000);
  let s_neural = clamp_int(neural_clip_bps, 0, 10_000);
  let w_rust0 = 220;
  let w_zig0 = 320;
  let w_mojo0 = 260;
  let _block;
  if (neural_active) {
    _block = 400;
  } else {
    _block = 0;
  }
  let w_neural0 = _block;
  let base_total_w = ((w_rust0 + w_zig0) + w_mojo0) + w_neural0;
  let anchor_bps = divideInt(
    (((s_rust * w_rust0 + s_zig * w_zig0) + s_mojo * w_mojo0) + s_neural * w_neural0),
    max_int(1, base_total_w)
  );
  let $ = vote_weight(s_rust, w_rust0, anchor_bps);
  let w_rust;
  let d_rust;
  w_rust = $[0];
  d_rust = $[1];
  let $1 = vote_weight(s_zig, w_zig0, anchor_bps);
  let w_zig;
  let d_zig;
  w_zig = $1[0];
  d_zig = $1[1];
  let $2 = vote_weight(s_mojo, w_mojo0, anchor_bps);
  let w_mojo;
  let d_mojo;
  w_mojo = $2[0];
  d_mojo = $2[1];
  let $3 = vote_weight(s_neural, w_neural0, anchor_bps);
  let w_neural;
  let d_neural;
  w_neural = $3[0];
  d_neural = $3[1];
  let eff_total_w = max_int(1, ((w_rust + w_zig) + w_mojo) + w_neural);
  let consensus_bps = clamp_int(
    divideInt(
      (((s_rust * w_rust + s_zig * w_zig) + s_mojo * w_mojo) + s_neural * w_neural),
      eff_total_w
    ),
    0,
    10_000,
  );
  let agreeing_w = ((voter_agrees(s_rust, consensus_bps, w_rust) + voter_agrees(
    s_zig,
    consensus_bps,
    w_zig,
  )) + voter_agrees(s_mojo, consensus_bps, w_mojo)) + voter_agrees(
    s_neural,
    consensus_bps,
    w_neural,
  );
  let agreement_bps = clamp_int(
    divideInt(agreeing_w * 10_000, eff_total_w),
    0,
    10_000,
  );
  let quorum_reached = agreement_bps >= 6670;
  let byzantine_damped = ((d_rust || d_zig) || d_mojo) || d_neural;
  let _block$1;
  if (neural_active) {
    _block$1 = 4;
  } else {
    _block$1 = 3;
  }
  let active_voters = _block$1;
  let _block$2;
  let $4 = consensus_bps >= 7000;
  if ($4) {
    _block$2 = 3;
  } else {
    let $5 = consensus_bps >= 4800;
    if ($5) {
      _block$2 = 2;
    } else {
      let $6 = consensus_bps >= 2600;
      if ($6) {
        _block$2 = 1;
      } else {
        _block$2 = 0;
      }
    }
  }
  let severity_tier = _block$2;
  return new BftVerdict(
    consensus_bps,
    agreement_bps,
    quorum_reached,
    byzantine_damped,
    active_voters,
    severity_tier,
  );
}

/**
 * v6.0 5-Voter Trust-Weighted BFT Quorum Arbitration adding Surface Integrity
 * (Multi-Scale Hessian Gaussian Curvature + Frangi Ridgeness + Isophote Bending + Symmetry SSIM):
 *   - Rust/Wasm Scharr 3x3 (weight 190)
 *   - Zig 0.15 3D Differential Geometry (weight 280)
 *   - Mojo Bayesian Panel Tensor (weight 230)
 *   - Surface Integrity v6.0 Core (weight 280 when active)
 *   - Neural ONNX / VLM Engine (weight 420 when active)
 */
export function arbitrate_bft_surface_consensus(
  rust_scharr_bps,
  zig_geom_bps,
  mojo_bayesian_bps,
  surface_integrity_bps,
  neural_clip_bps,
  surface_active,
  neural_active
) {
  let s_rust = clamp_int(rust_scharr_bps, 0, 10_000);
  let s_zig = clamp_int(zig_geom_bps, 0, 10_000);
  let s_mojo = clamp_int(mojo_bayesian_bps, 0, 10_000);
  let s_surf = clamp_int(surface_integrity_bps, 0, 10_000);
  let s_neural = clamp_int(neural_clip_bps, 0, 10_000);
  let w_rust0 = 190;
  let w_zig0 = 280;
  let w_mojo0 = 230;
  let _block;
  if (surface_active) {
    _block = 280;
  } else {
    _block = 0;
  }
  let w_surf0 = _block;
  let _block$1;
  if (neural_active) {
    _block$1 = 420;
  } else {
    _block$1 = 0;
  }
  let w_neural0 = _block$1;
  let base_total_w = (((w_rust0 + w_zig0) + w_mojo0) + w_surf0) + w_neural0;
  let anchor_bps = divideInt(
    ((((s_rust * w_rust0 + s_zig * w_zig0) + s_mojo * w_mojo0) + s_surf * w_surf0) + s_neural * w_neural0),
    max_int(1, base_total_w)
  );
  let $ = vote_weight(s_rust, w_rust0, anchor_bps);
  let w_rust;
  let d_rust;
  w_rust = $[0];
  d_rust = $[1];
  let $1 = vote_weight(s_zig, w_zig0, anchor_bps);
  let w_zig;
  let d_zig;
  w_zig = $1[0];
  d_zig = $1[1];
  let $2 = vote_weight(s_mojo, w_mojo0, anchor_bps);
  let w_mojo;
  let d_mojo;
  w_mojo = $2[0];
  d_mojo = $2[1];
  let $3 = vote_weight(s_surf, w_surf0, anchor_bps);
  let w_surf;
  let d_surf;
  w_surf = $3[0];
  d_surf = $3[1];
  let $4 = vote_weight(s_neural, w_neural0, anchor_bps);
  let w_neural;
  let d_neural;
  w_neural = $4[0];
  d_neural = $4[1];
  let eff_total_w = max_int(
    1,
    (((w_rust + w_zig) + w_mojo) + w_surf) + w_neural,
  );
  let consensus_bps = clamp_int(
    divideInt(
      ((((s_rust * w_rust + s_zig * w_zig) + s_mojo * w_mojo) + s_surf * w_surf) + s_neural * w_neural),
      eff_total_w
    ),
    0,
    10_000,
  );
  let agreeing_w = (((voter_agrees(s_rust, consensus_bps, w_rust) + voter_agrees(
    s_zig,
    consensus_bps,
    w_zig,
  )) + voter_agrees(s_mojo, consensus_bps, w_mojo)) + voter_agrees(
    s_surf,
    consensus_bps,
    w_surf,
  )) + voter_agrees(s_neural, consensus_bps, w_neural);
  let agreement_bps = clamp_int(
    divideInt(agreeing_w * 10_000, eff_total_w),
    0,
    10_000,
  );
  let quorum_reached = agreement_bps >= 6670;
  let byzantine_damped = (((d_rust || d_zig) || d_mojo) || d_surf) || d_neural;
  let active_voters = (3 + (() => {
    if (surface_active) {
      return 1;
    } else {
      return 0;
    }
  })()) + (() => {
    if (neural_active) {
      return 1;
    } else {
      return 0;
    }
  })();
  let _block$2;
  let $5 = consensus_bps >= 7000;
  if ($5) {
    _block$2 = 3;
  } else {
    let $6 = consensus_bps >= 4800;
    if ($6) {
      _block$2 = 2;
    } else {
      let $7 = consensus_bps >= 2600;
      if ($7) {
        _block$2 = 1;
      } else {
        _block$2 = 0;
      }
    }
  }
  let severity_tier = _block$2;
  return new BftVerdict(
    consensus_bps,
    agreement_bps,
    quorum_reached,
    byzantine_damped,
    active_voters,
    severity_tier,
  );
}

/**
 * Determines the legally defensible Australian Smash Repair action per panel,
 * enforcing `.soul` new-vehicle Genuine OEM rules and hidden structural checks.
 */
export function arbitrate_panel_decision(
  is_glass_or_lamp,
  is_structural_panel,
  consensus_bps,
  cavity_bps,
  glass_bps,
  hidden_risk_bps,
  vehicle_age_years,
  insurer_oem_max_years
) {
  let _block;
  let $ = (vehicle_age_years >= 0) && (vehicle_age_years <= insurer_oem_max_years);
  if ($) {
    _block = "OEM_MANDATORY";
  } else {
    _block = "OEM_PREFERRED";
  }
  let supply_mandate = _block;
  let requires_hidden = (hidden_risk_bps >= 4200) || (cavity_bps >= 5200);
  if (is_glass_or_lamp) {
    let $1 = (consensus_bps >= 4600) || (glass_bps >= 4500);
    if ($1) {
      return new PanelArbitration(
        "Replace (Genuine OEM)",
        3,
        supply_mandate,
        10_000,
        false,
        requires_hidden,
      );
    } else {
      return new PanelArbitration(
        "Inspect & Aim / Test",
        1,
        supply_mandate,
        8500,
        false,
        requires_hidden,
      );
    }
  } else {
    let $1 = is_structural_panel && ((consensus_bps >= 6800) || (cavity_bps >= 6200));
    if ($1) {
      return new PanelArbitration(
        "Cut & Weld Replace + Align",
        4,
        supply_mandate,
        13_500,
        true,
        true,
      );
    } else {
      let $2 = (consensus_bps >= 7200) || (cavity_bps >= 6000);
      if ($2) {
        return new PanelArbitration(
          "Replace + Paint",
          3,
          supply_mandate,
          11_500,
          true,
          requires_hidden,
        );
      } else {
        let $3 = consensus_bps >= 4400;
        if ($3) {
          return new PanelArbitration(
            "Panel Repair + Paint",
            2,
            supply_mandate,
            10_500,
            true,
            requires_hidden,
          );
        } else {
          return new PanelArbitration(
            "Minor Repair / Blend",
            1,
            supply_mandate,
            8500,
            false,
            requires_hidden,
          );
        }
      }
    }
  }
}

function hex_nibble(n) {
  if (n === 0) {
    return "0";
  } else if (n === 1) {
    return "1";
  } else if (n === 2) {
    return "2";
  } else if (n === 3) {
    return "3";
  } else if (n === 4) {
    return "4";
  } else if (n === 5) {
    return "5";
  } else if (n === 6) {
    return "6";
  } else if (n === 7) {
    return "7";
  } else if (n === 8) {
    return "8";
  } else if (n === 9) {
    return "9";
  } else if (n === 10) {
    return "A";
  } else if (n === 11) {
    return "B";
  } else if (n === 12) {
    return "C";
  } else if (n === 13) {
    return "D";
  } else if (n === 14) {
    return "E";
  } else {
    return "F";
  }
}

function int_to_hex8(val) {
  let mask = 0xFFFFFFFF;
  let _block;
  let $ = val < 0;
  if ($) {
    _block = (0 - val) % 0x100000000;
  } else {
    _block = val % 0x100000000;
  }
  let v = _block;
  
  return ((((((hex_nibble(((globalThis.Math.trunc(v / 0x10000000))) % 16) + hex_nibble(
    ((globalThis.Math.trunc(v / 0x1000000))) % 16,
  )) + hex_nibble(((globalThis.Math.trunc(v / 0x100000))) % 16)) + hex_nibble(
    ((globalThis.Math.trunc(v / 0x10000))) % 16,
  )) + hex_nibble(((globalThis.Math.trunc(v / 0x1000))) % 16)) + hex_nibble(
    ((globalThis.Math.trunc(v / 0x100))) % 16,
  )) + hex_nibble(((globalThis.Math.trunc(v / 0x10))) % 16)) + hex_nibble(
    v % 16,
  );
}

function mix_bytes(loop$bits, loop$h1, loop$h2) {
  while (true) {
    let bits = loop$bits;
    let h1 = loop$h1;
    let h2 = loop$h2;
    if (bits.bitSize >= 8) {
      let b = bits.byteAt(0);
      let rest = bitArraySlice(bits, 8);
      let n1 = ((h1 * 16_777_619 + b) + 37) % 2_147_483_647;
      let n2 = ((h2 * 224_682_251 + b * 131) + 97) % 2_147_483_629;
      loop$bits = rest;
      loop$h1 = n1;
      loop$h2 = n2;
    } else {
      return [h1, h2];
    }
  }
}

/**
 * Deterministic 16-hex-character forensic digest over any UTF-8 evidence string.
 */
export function forensic_digest_hex(payload) {
  let bits = toBitArray([stringBits(payload)]);
  let $ = mix_bytes(bits, 1_103_515_245, 811_662_361);
  let h1;
  let h2;
  h1 = $[0];
  h2 = $[1];
  return int_to_hex8(h1) + int_to_hex8(h2);
}

function pair_hash_level(loop$nodes, loop$acc) {
  while (true) {
    let nodes = loop$nodes;
    let acc = loop$acc;
    if (nodes instanceof $Empty) {
      return acc;
    } else {
      let $ = nodes.tail;
      if ($ instanceof $Empty) {
        let single = nodes.head;
        return listPrepend(forensic_digest_hex((single + "|") + single), acc);
      } else {
        let left = nodes.head;
        let right = $.head;
        let rest = $.tail;
        loop$nodes = rest;
        loop$acc = listPrepend(forensic_digest_hex((left + "|") + right), acc);
      }
    }
  }
}

function reverse_list(loop$xs, loop$acc) {
  while (true) {
    let xs = loop$xs;
    let acc = loop$acc;
    if (xs instanceof $Empty) {
      return acc;
    } else {
      let head = xs.head;
      let tail = xs.tail;
      loop$xs = tail;
      loop$acc = listPrepend(head, acc);
    }
  }
}

function reduce_merkle(loop$nodes) {
  while (true) {
    let nodes = loop$nodes;
    if (nodes instanceof $Empty) {
      return forensic_digest_hex("EMPTY_EVIDENCE_PACK");
    } else {
      let $ = nodes.tail;
      if ($ instanceof $Empty) {
        let root = nodes.head;
        return root;
      } else {
        let next = reverse_list(pair_hash_level(nodes, toList([])), toList([]));
        loop$nodes = next;
      }
    }
  }
}

function hash_leaves(loop$leaves, loop$acc) {
  while (true) {
    let leaves = loop$leaves;
    let acc = loop$acc;
    if (leaves instanceof $Empty) {
      return reverse_list(acc, toList([]));
    } else {
      let head = leaves.head;
      let tail = leaves.tail;
      loop$leaves = tail;
      loop$acc = listPrepend(forensic_digest_hex(head), acc);
    }
  }
}

/**
 * Builds a tamper-evident Merkle Tree Root over all inspection photos,
 * detected panel codes, and integer-cent assessment lines.
 */
export function compute_evidence_merkle_root(evidence_leaves) {
  let hashed = hash_leaves(evidence_leaves, toList([]));
  return reduce_merkle(hashed);
}
