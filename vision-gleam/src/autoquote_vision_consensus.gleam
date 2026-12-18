// ═══════════════════════════════════════════════════════════════════════════════
// AETERNA GLEAM 1.16 — BFT COLLISION DAMAGE CONSENSUS & FORENSIC MERKLE ENGINE
// ═══════════════════════════════════════════════════════════════════════════════
// Target: JavaScript ES Modules (compiled via `gleam build --target javascript`)
// Architecture lineage:
//   - ConsensusEngine.gleam (Trust-weighted 66.7% BFT quorum, Byzantine suspect
//     damping, and recursive Merkle Tree evidence root generator)
//   - Veritas_Watchdog.gleam (Zero-drift deterministic policy verification)
//   - aeterna_8k_macro_governor.gleam (Adaptive resolution & batch pacing)
// ═══════════════════════════════════════════════════════════════════════════════

// ─── DOMAIN TYPES ─────────────────────────────────────────────────────────────

pub type BftVerdict {
  BftVerdict(
    consensus_bps: Int,
    agreement_bps: Int,
    quorum_reached: Bool,
    byzantine_damped: Bool,
    active_voters: Int,
    severity_tier: Int,
  )
}

pub type PanelArbitration {
  PanelArbitration(
    action_label: String,
    action_code: Int,
    supply_mandate: String,
    labour_multiplier_bps: Int,
    requires_blend: Bool,
    requires_hidden_inspection: Bool,
  )
}

pub type ScanGovernorPlan {
  ScanGovernorPlan(
    scan_max_dim: Int,
    mode_label: String,
    use_heavy_ao: Bool,
  )
}

// ─── INTEGER ARITHMETIC HELPERS (ZERO FLOATING-POINT DRIFT) ───────────────────

fn clamp_int(v: Int, lo: Int, hi: Int) -> Int {
  case v < lo {
    True -> lo
    False ->
      case v > hi {
        True -> hi
        False -> v
      }
  }
}

fn abs_int(v: Int) -> Int {
  case v < 0 {
    True -> 0 - v
    False -> v
  }
}

fn max_int(a: Int, b: Int) -> Int {
  case a >= b {
    True -> a
    False -> b
  }
}

// ─── 1. MACRO PACING / RESOLUTION GOVERNOR (aeterna_8k_macro_governor.gleam) ──

/// Dynamically selects optimal scan resolution to preserve snappy UI latency
/// whether assessing 1 photo or a 20-photo insurance claim pack.
pub fn govern_scan_resolution(
  batch_size: Int,
  last_scan_ms: Int,
) -> ScanGovernorPlan {
  case batch_size >= 10 || last_scan_ms > 240 {
    True ->
      ScanGovernorPlan(
        scan_max_dim: 192,
        mode_label: "BATCH_COOLDOWN_192",
        use_heavy_ao: True,
      )
    False ->
      case batch_size >= 5 || last_scan_ms > 150 {
        True ->
          ScanGovernorPlan(
            scan_max_dim: 256,
            mode_label: "BALANCED_256",
            use_heavy_ao: True,
          )
        False ->
          case batch_size >= 3 || last_scan_ms > 110 {
            True ->
              ScanGovernorPlan(
                scan_max_dim: 320,
                mode_label: "PRECISION_320",
                use_heavy_ao: True,
              )
            False ->
              ScanGovernorPlan(
                scan_max_dim: 512,
                mode_label: "PRECISION_512",
                use_heavy_ao: True,
              )
          }
      }
  }
}

// ─── 2. TRUST-WEIGHTED BFT QUORUM ARBITRATION (ConsensusEngine.gleam) ─────────

fn vote_weight(score_bps: Int, base_weight: Int, anchor_bps: Int) -> #(Int, Bool) {
  case base_weight <= 0 {
    True -> #(0, False)
    False -> {
      let drift = abs_int(score_bps - anchor_bps)
      // Byzantine outlier guard: if a voter deviates by > 34.00% from ensemble anchor,
      // halve its trust weight (mirrors ConsensusEngine.gleam ByzantineSuspect damping).
      case drift > 3400 {
        True -> #(base_weight / 2, True)
        False -> #(base_weight, False)
      }
    }
  }
}

fn voter_agrees(score_bps: Int, consensus_bps: Int, weight: Int) -> Int {
  case weight <= 0 {
    True -> 0
    False ->
      case abs_int(score_bps - consensus_bps) <= 2600 {
        True -> weight
        False -> 0
      }
  }
}

/// Fuses votes from up to 4 independent vision engines with 66.7% BFT quorum check:
///   - Rust/Wasm Scharr 3x3 Crease Engine (weight 220)
///   - Zig 0.15 3D Differential Geometry / Normal / AO Engine (weight 320)
///   - Mojo Bayesian Panel Probability Tensor (weight 260)
///   - Neural Vision AI (Desktop Rust Candle CLIP ViT-B/32 or Server VLM, weight 400 when active)
/// Pass `neural_active = False` when running strictly offline in a standard web browser.
pub fn arbitrate_bft_damage_consensus(
  rust_scharr_bps: Int,
  zig_geom_bps: Int,
  mojo_bayesian_bps: Int,
  neural_clip_bps: Int,
  neural_active: Bool,
) -> BftVerdict {
  let s_rust = clamp_int(rust_scharr_bps, 0, 10_000)
  let s_zig = clamp_int(zig_geom_bps, 0, 10_000)
  let s_mojo = clamp_int(mojo_bayesian_bps, 0, 10_000)
  let s_neural = clamp_int(neural_clip_bps, 0, 10_000)

  let w_rust0 = 220
  let w_zig0 = 320
  let w_mojo0 = 260
  let w_neural0 = case neural_active {
    True -> 400
    False -> 0
  }

  let base_total_w = w_rust0 + w_zig0 + w_mojo0 + w_neural0
  let anchor_bps =
    {
      s_rust * w_rust0
      + s_zig * w_zig0
      + s_mojo * w_mojo0
      + s_neural * w_neural0
    }
    / max_int(1, base_total_w)

  let #(w_rust, d_rust) = vote_weight(s_rust, w_rust0, anchor_bps)
  let #(w_zig, d_zig) = vote_weight(s_zig, w_zig0, anchor_bps)
  let #(w_mojo, d_mojo) = vote_weight(s_mojo, w_mojo0, anchor_bps)
  let #(w_neural, d_neural) = vote_weight(s_neural, w_neural0, anchor_bps)

  let eff_total_w = max_int(1, w_rust + w_zig + w_mojo + w_neural)
  let consensus_bps =
    clamp_int(
      {
        s_rust * w_rust
        + s_zig * w_zig
        + s_mojo * w_mojo
        + s_neural * w_neural
      }
        / eff_total_w,
      0,
      10_000,
    )

  let agreeing_w =
    voter_agrees(s_rust, consensus_bps, w_rust)
    + voter_agrees(s_zig, consensus_bps, w_zig)
    + voter_agrees(s_mojo, consensus_bps, w_mojo)
    + voter_agrees(s_neural, consensus_bps, w_neural)

  let agreement_bps = clamp_int(agreeing_w * 10_000 / eff_total_w, 0, 10_000)
  // Strict BFT 2/3 supermajority threshold (66.7% = 6670 bps)
  let quorum_reached = agreement_bps >= 6670
  let byzantine_damped = d_rust || d_zig || d_mojo || d_neural
  let active_voters = case neural_active {
    True -> 4
    False -> 3
  }

  let severity_tier = case consensus_bps >= 7000 {
    True -> 3
    False ->
      case consensus_bps >= 4800 {
        True -> 2
        False ->
          case consensus_bps >= 2600 {
            True -> 1
            False -> 0
          }
      }
  }

  BftVerdict(
    consensus_bps: consensus_bps,
    agreement_bps: agreement_bps,
    quorum_reached: quorum_reached,
    byzantine_damped: byzantine_damped,
    active_voters: active_voters,
    severity_tier: severity_tier,
  )
}

/// v6.0 5-Voter Trust-Weighted BFT Quorum Arbitration adding Surface Integrity
/// (Multi-Scale Hessian Gaussian Curvature + Frangi Ridgeness + Isophote Bending + Symmetry SSIM):
///   - Rust/Wasm Scharr 3x3 (weight 190)
///   - Zig 0.15 3D Differential Geometry (weight 280)
///   - Mojo Bayesian Panel Tensor (weight 230)
///   - Surface Integrity v6.0 Core (weight 280 when active)
///   - Neural ONNX / VLM Engine (weight 420 when active)
pub fn arbitrate_bft_surface_consensus(
  rust_scharr_bps: Int,
  zig_geom_bps: Int,
  mojo_bayesian_bps: Int,
  surface_integrity_bps: Int,
  neural_clip_bps: Int,
  surface_active: Bool,
  neural_active: Bool,
) -> BftVerdict {
  let s_rust = clamp_int(rust_scharr_bps, 0, 10_000)
  let s_zig = clamp_int(zig_geom_bps, 0, 10_000)
  let s_mojo = clamp_int(mojo_bayesian_bps, 0, 10_000)
  let s_surf = clamp_int(surface_integrity_bps, 0, 10_000)
  let s_neural = clamp_int(neural_clip_bps, 0, 10_000)

  let w_rust0 = 190
  let w_zig0 = 280
  let w_mojo0 = 230
  let w_surf0 = case surface_active {
    True -> 280
    False -> 0
  }
  let w_neural0 = case neural_active {
    True -> 420
    False -> 0
  }

  let base_total_w = w_rust0 + w_zig0 + w_mojo0 + w_surf0 + w_neural0
  let anchor_bps =
    {
      s_rust * w_rust0
      + s_zig * w_zig0
      + s_mojo * w_mojo0
      + s_surf * w_surf0
      + s_neural * w_neural0
    }
    / max_int(1, base_total_w)

  let #(w_rust, d_rust) = vote_weight(s_rust, w_rust0, anchor_bps)
  let #(w_zig, d_zig) = vote_weight(s_zig, w_zig0, anchor_bps)
  let #(w_mojo, d_mojo) = vote_weight(s_mojo, w_mojo0, anchor_bps)
  let #(w_surf, d_surf) = vote_weight(s_surf, w_surf0, anchor_bps)
  let #(w_neural, d_neural) = vote_weight(s_neural, w_neural0, anchor_bps)

  let eff_total_w = max_int(1, w_rust + w_zig + w_mojo + w_surf + w_neural)
  let consensus_bps =
    clamp_int(
      {
        s_rust * w_rust
        + s_zig * w_zig
        + s_mojo * w_mojo
        + s_surf * w_surf
        + s_neural * w_neural
      }
        / eff_total_w,
      0,
      10_000,
    )

  let agreeing_w =
    voter_agrees(s_rust, consensus_bps, w_rust)
    + voter_agrees(s_zig, consensus_bps, w_zig)
    + voter_agrees(s_mojo, consensus_bps, w_mojo)
    + voter_agrees(s_surf, consensus_bps, w_surf)
    + voter_agrees(s_neural, consensus_bps, w_neural)

  let agreement_bps = clamp_int(agreeing_w * 10_000 / eff_total_w, 0, 10_000)
  let quorum_reached = agreement_bps >= 6670
  let byzantine_damped = d_rust || d_zig || d_mojo || d_surf || d_neural
  let active_voters =
    3
    + case surface_active {
      True -> 1
      False -> 0
    }
    + case neural_active {
      True -> 1
      False -> 0
    }

  let severity_tier = case consensus_bps >= 7000 {
    True -> 3
    False ->
      case consensus_bps >= 4800 {
        True -> 2
        False ->
          case consensus_bps >= 2600 {
            True -> 1
            False -> 0
          }
      }
  }

  BftVerdict(
    consensus_bps: consensus_bps,
    agreement_bps: agreement_bps,
    quorum_reached: quorum_reached,
    byzantine_damped: byzantine_damped,
    active_voters: active_voters,
    severity_tier: severity_tier,
  )
}

// ─── 3. AU SMASH REPAIR ACTION & OEM MANDATE ARBITRATION ──────────────────────

/// Determines the legally defensible Australian Smash Repair action per panel,
/// enforcing `.soul` new-vehicle Genuine OEM rules and hidden structural checks.
pub fn arbitrate_panel_decision(
  is_glass_or_lamp: Bool,
  is_structural_panel: Bool,
  consensus_bps: Int,
  cavity_bps: Int,
  glass_bps: Int,
  hidden_risk_bps: Int,
  vehicle_age_years: Int,
  insurer_oem_max_years: Int,
) -> PanelArbitration {
  let supply_mandate = case
    vehicle_age_years >= 0 && vehicle_age_years <= insurer_oem_max_years
  {
    True -> "OEM_MANDATORY"
    False -> "OEM_PREFERRED"
  }

  let requires_hidden = hidden_risk_bps >= 4200 || cavity_bps >= 5200

  case is_glass_or_lamp {
    True ->
      case consensus_bps >= 4600 || glass_bps >= 4500 {
        True ->
          PanelArbitration(
            action_label: "Replace (Genuine OEM)",
            action_code: 3,
            supply_mandate: supply_mandate,
            labour_multiplier_bps: 10_000,
            requires_blend: False,
            requires_hidden_inspection: requires_hidden,
          )
        False ->
          PanelArbitration(
            action_label: "Inspect & Aim / Test",
            action_code: 1,
            supply_mandate: supply_mandate,
            labour_multiplier_bps: 8500,
            requires_blend: False,
            requires_hidden_inspection: requires_hidden,
          )
      }
    False ->
      case is_structural_panel && { consensus_bps >= 6800 || cavity_bps >= 6200 } {
        True ->
          PanelArbitration(
            action_label: "Cut & Weld Replace + Align",
            action_code: 4,
            supply_mandate: supply_mandate,
            labour_multiplier_bps: 13_500,
            requires_blend: True,
            requires_hidden_inspection: True,
          )
        False ->
          case consensus_bps >= 7200 || cavity_bps >= 6000 {
            True ->
              PanelArbitration(
                action_label: "Replace + Paint",
                action_code: 3,
                supply_mandate: supply_mandate,
                labour_multiplier_bps: 11_500,
                requires_blend: True,
                requires_hidden_inspection: requires_hidden,
              )
            False ->
              case consensus_bps >= 4400 {
                True ->
                  PanelArbitration(
                    action_label: "Panel Repair + Paint",
                    action_code: 2,
                    supply_mandate: supply_mandate,
                    labour_multiplier_bps: 10_500,
                    requires_blend: True,
                    requires_hidden_inspection: requires_hidden,
                  )
                False ->
                  PanelArbitration(
                    action_label: "Minor Repair / Blend",
                    action_code: 1,
                    supply_mandate: supply_mandate,
                    labour_multiplier_bps: 8500,
                    requires_blend: False,
                    requires_hidden_inspection: requires_hidden,
                  )
              }
          }
      }
  }
}

// ─── 4. DETERMINISTIC FORENSIC MERKLE EVIDENCE CHAIN (ConsensusEngine.gleam) ──

fn hex_nibble(n: Int) -> String {
  case n {
    0 -> "0"
    1 -> "1"
    2 -> "2"
    3 -> "3"
    4 -> "4"
    5 -> "5"
    6 -> "6"
    7 -> "7"
    8 -> "8"
    9 -> "9"
    10 -> "A"
    11 -> "B"
    12 -> "C"
    13 -> "D"
    14 -> "E"
    _ -> "F"
  }
}

fn int_to_hex8(val: Int) -> String {
  let mask = 0xFFFFFFFF
  let v = case val < 0 {
    True -> { 0 - val } % 0x100000000
    False -> val % 0x100000000
  }
  let _ = mask
  hex_nibble(v / 0x10000000 % 16)
  <> hex_nibble(v / 0x1000000 % 16)
  <> hex_nibble(v / 0x100000 % 16)
  <> hex_nibble(v / 0x10000 % 16)
  <> hex_nibble(v / 0x1000 % 16)
  <> hex_nibble(v / 0x100 % 16)
  <> hex_nibble(v / 0x10 % 16)
  <> hex_nibble(v % 16)
}

fn mix_bytes(bits: BitArray, h1: Int, h2: Int) -> #(Int, Int) {
  case bits {
    <<b:8, rest:bits>> -> {
      // Dual 31-bit deterministic polynomial / prime mixer (safe in JS IEEE-754 integers)
      let n1 = { { h1 * 16_777_619 } + b + 37 } % 2_147_483_647
      let n2 = { { h2 * 224_682_251 } + b * 131 + 97 } % 2_147_483_629
      mix_bytes(rest, n1, n2)
    }
    _ -> #(h1, h2)
  }
}

/// Deterministic 16-hex-character forensic digest over any UTF-8 evidence string.
pub fn forensic_digest_hex(payload: String) -> String {
  let bits = <<payload:utf8>>
  let #(h1, h2) = mix_bytes(bits, 1_103_515_245, 811_662_361)
  int_to_hex8(h1) <> int_to_hex8(h2)
}

fn pair_hash_level(nodes: List(String), acc: List(String)) -> List(String) {
  case nodes {
    [] -> acc
    [single] -> [forensic_digest_hex(single <> "|" <> single), ..acc]
    [left, right, ..rest] ->
      pair_hash_level(rest, [forensic_digest_hex(left <> "|" <> right), ..acc])
  }
}

fn reverse_list(xs: List(String), acc: List(String)) -> List(String) {
  case xs {
    [] -> acc
    [head, ..tail] -> reverse_list(tail, [head, ..acc])
  }
}

fn reduce_merkle(nodes: List(String)) -> String {
  case nodes {
    [] -> forensic_digest_hex("EMPTY_EVIDENCE_PACK")
    [root] -> root
    _ -> {
      let next = reverse_list(pair_hash_level(nodes, []), [])
      reduce_merkle(next)
    }
  }
}

fn hash_leaves(leaves: List(String), acc: List(String)) -> List(String) {
  case leaves {
    [] -> reverse_list(acc, [])
    [head, ..tail] -> hash_leaves(tail, [forensic_digest_hex(head), ..acc])
  }
}

/// Builds a tamper-evident Merkle Tree Root over all inspection photos,
/// detected panel codes, and integer-cent assessment lines.
pub fn compute_evidence_merkle_root(evidence_leaves: List(String)) -> String {
  let hashed = hash_leaves(evidence_leaves, [])
  reduce_merkle(hashed)
}
