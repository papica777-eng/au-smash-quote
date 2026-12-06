import autoquote_vision_consensus as consensus

pub fn main() {
  // 1. BFT Consensus Test (3 offline engines in strong agreement)
  let v3 =
    consensus.arbitrate_bft_damage_consensus(7600, 8100, 7800, 0, False)
  let assert True = v3.quorum_reached
  let assert False = v3.byzantine_damped
  let assert 3 = v3.active_voters
  let assert 3 = v3.severity_tier

  // 2. BFT Byzantine Outlier Damping Test (glare fools Scharr=1200, while Zig+Mojo+CLIP=8200)
  let v4 =
    consensus.arbitrate_bft_damage_consensus(1200, 8300, 7900, 8600, True)
  let assert True = v4.byzantine_damped
  let assert True = v4.quorum_reached
  let assert 4 = v4.active_voters
  let assert True = v4.consensus_bps >= 7000

  // 3. Panel Arbitration + New Car Genuine OEM Mandate
  let arb =
    consensus.arbitrate_panel_decision(
      False,
      True,
      7800,
      6800,
      1000,
      5600,
      2,
      3,
    )
  let assert 4 = arb.action_code
  let assert "OEM_MANDATORY" = arb.supply_mandate
  let assert True = arb.requires_hidden_inspection

  // 4. Forensic Merkle Evidence Root Determinism
  let r1 =
    consensus.compute_evidence_merkle_root([
      "PHOTO:rear-1.jpg:8100",
      "PANEL:RR-BUMP:REPLACE",
      "PANEL:RR-TAILGATE:REPLACE",
    ])
  let r2 =
    consensus.compute_evidence_merkle_root([
      "PHOTO:rear-1.jpg:8100",
      "PANEL:RR-BUMP:REPLACE",
      "PANEL:RR-TAILGATE:REPLACE",
    ])
  let r3 =
    consensus.compute_evidence_merkle_root([
      "PHOTO:rear-1.jpg:8100",
      "PANEL:RR-BUMP:REPAIR",
      "PANEL:RR-TAILGATE:REPLACE",
    ])
  let assert True = r1 == r2
  let assert False = r1 == r3

  // 5. Macro Scan Governor
  let plan_fast = consensus.govern_scan_resolution(1, 35)
  let assert 320 = plan_fast.scan_max_dim
  let plan_batch = consensus.govern_scan_resolution(12, 95)
  let assert 192 = plan_batch.scan_max_dim
}
