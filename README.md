# AutoQuote AU — Polyglot Collision Damage Vision & Australian OEM Quoting Engine

> **Zero-mock, bare-metal collision assessment & Australian smash-repair quoting workbench.**  
> Combines **v5.0 3-Stage ONNX Neural Vision** (**`yolov8n-seg`** Foreground Vehicle Isolation + **`autoquote_damage.onnx`** YOLOv8s 6-Class Damage Detector + **`autoquote_panels.onnx`** YOLOv8n 21-Panel Localizer), **Zig 0.15 Specular-Free 3D-CV Wasm**, **Rust/Wasm**, **Mojo Tensor math**, **Gleam 1.16 BFT consensus**, and a local **SQLite AU Master Catalog (163 makes · 2,047 models · 7,358 parts)** across both Web (`onnxruntime-node` `/api/vision/neural`) and Windows Desktop (`tract-onnx`).

---

## 1. Six-Engine Foreground-Isolated Polyglot Vision Pipeline (v5.0)

```mermaid
flowchart LR
    IMG["Collision Photo\n(RGB Canvas / File)"] --> SEG["Stage 1: YOLOv8n-seg\nPrimary Car Isolation\n(Erases Background & Neighbor Cars)"]
    SEG --> DMG["Stage 2: YOLOv8s Damage (640x640)\n6 CarDD Classes + Glare Hard Negatives\n(0.0% Background Leakage)"]
    SEG --> PNL["Stage 3: YOLOv8n Panels (640x640)\n21 Body Panels + Wheel/Window Mask\n(mAP50 = 89.5%)"]
    SEG --> ZIG["Zig 0.15 Wasm (SOUL v5.0)\nDichromatic Specular-Free 3D Normals\n& HBAO Cavity (2px Eroded Mask)"]
    SEG --> RUST_EDGE["Rust/Wasm\nMasked Scharr 3x3 Gradient\n(alpha=0 Background Excluded)"]

    DMG --> MOJO["Rust/Mojo 15-Panel\nVehicle-Box Normalized\nBayesian Tensor + ADAS/Jig Flags"]
    PNL --> MOJO
    ZIG --> MOJO
    DMG --> BFT["Gleam 1.16 BFT Consensus\n4-Voter Quorum + Outlier Damping\n& Merkle Evidence Root"]
    RUST_EDGE --> BFT
    MOJO --> BFT

    BFT --> TRIAGE{"3-Zone Confidence\nTriage"}
    TRIAGE -->|"< 22%: Clean"| CLEAN["Green Badge\nSuppress Auto-Parts"]
    TRIAGE -->|"22% - 40%: Review"| REVIEW["Yellow Badge\nCandidates Unchecked\n(Closer Photo / Review)"]
    TRIAGE -->|"> 40%: Confirmed"| CONF["Red Badge\nAuto-Select Panels"]

    CONF --> SQL["Node 24 SQLite AU DB\nStrict Same-Make OEM Lookup\n+ ESTIMATED_SIMILAR_MAKE_PART"]
    REVIEW --> SQL
    SQL --> QUOTE["Rust Integer-Cent AUD Engine\nA$110/hr · GST 10% · IAG 65% Write-Off\nFNV-1a Hash + A4 PDF/HTML Quote"]
    QUOTE --> UI["Astro 5 + Svelte 5 Cockpit\n& Printable Court/Assessor Pack"]
```

### Engine Roles & Guarantees
| Layer | Language / Artifact | Responsibility |
| :--- | :--- | :--- |
| **3-Stage Neural Vision (Desktop + Server)** | Rust `tract-onnx` ([`vision.rs`](desktop-win/app/src/vision.rs)) & Node `onnxruntime-node` ([`neural-vision.mjs`](server/neural-vision.mjs)) | **Stage 1:** `yolov8n-seg.onnx` isolates the primary car & subtracts background/yard cars *before* damage detection. **Stage 2:** GPU-trained `autoquote_damage.onnx` (`YOLOv8s`, mAP50 `70.6%`) detects `dent`, `scratch`, `crack`, `glass_shatter`, `lamp_broken`, `tire_flat` with glossy intact hard negatives. **Stage 3:** `autoquote_panels.onnx` (`YOLOv8n`, mAP50 `89.5%`) maps damage to 21 AU body panels & masks wheels/plates/windows. |
| **3D Micro-Geometry + `.soul` v5.0 Optical Guard** | Zig 0.15 (`vision-zig/src/damage_cv.zig` -> `.wasm`, governed by [`vision_anti_hallucination.soul`](soul/vision_anti_hallucination.soul)) | Shen-Cai dichromatic specular-free (`c - min`) channels, dual signed-vector + 2×2 structure-tensor reflection filtering (`SOUL-VIS-01`), neural + elliptical wheel/plate exclusion (`SOUL-VIS-02`), 2-px interior silhouette erosion (`SOUL-VIS-06`), and background suppression (`SOUL-VIS-07`). |
| **Posterior Inference & Finance** | Rust/Wasm + Mojo (`rust-engine/src/lib.rs`, `vision-mojo/damage_bayesian_tensor.mojo`) | Alpha-masked Scharr 3x3 edge heatmap, vehicle-bbox normalized 15-panel causal Bayesian hidden-damage propagation (`eval_bayesian_panel_tensor_in_vehicle_box`), integer-cent AUD arithmetic, and 64-bit FNV-1a quote integrity hashes. |
| **Byzantine Fault Tolerance** | Gleam 1.16 (`vision-gleam/src/autoquote_vision_consensus.gleam`) | 4-voter BFT consensus across engines with outlier damping, per-panel OEM/Repair/Blend arbitration, and SHA-style Merkle evidence root per quote. |
| **Australian OEM Catalog** | Node 24 native `node:sqlite` (`server/seed/au_parts_master.sqlite`) | Strict manufacturer isolation (`100% Same-Make Purity`). If an exact model shell is absent and it falls back to a sibling model of the same make (e.g., Ford Ranger -> Ford Everest front guard), it attaches `matchFlag: "ESTIMATED_SIMILAR_MAKE_PART"` so the assessor verifies dealer RRP before submission. |

---

## 2. Live UI — 3-Zone AI Vision Cockpit

Instead of a fragile binary cutoff, the workbench separates optical uncertainty into **Green (`< 22%` Clean)**, **Yellow (`22% – 40%` Manual Review / Closer Photo)**, and **Red (`> 40%` Confirmed Auto-Quote)** zones while preserving the Merkle audit trail and panel-level Bayesian confidence bars:

![AutoQuote AU — AI Vision Cockpit with 3-Zone Triage](docs/screenshots/ai-vision-cockpit-3zone.png)

---

## 3. Honest Zero-Leakage Blind Benchmark (v4 vs v5.0 — 247 Held-Out Photos)

Evaluated **blind (zero impact-zone hint)** across **247 strictly held-out unseen photos** (`120` CarDD held-out crashes + `47` `cardamagepanel` panel-GT + `60` clean Stanford Cars + `20` extreme glare-stress reflection controls) via `npm run benchmark:vision` -> [`BENCHMARK_REPORT.json`](tests/benchmark_corpus/BENCHMARK_REPORT.json):

| Metric | Old v4 Baseline (224px Zero-Shot CLIP) | New v5.0 Neural (Segmented 640px ONNX) | Notes |
| :--- | :---: | :---: | :--- |
| **CarDD True Crash Recall (120 unseen)** | — (`63.7%` overall old) | **90.8% Confirmed · 91.7% Total** (`110 / 120`) | `>= 22%` escalated, **91.7%** exact GT damage box localization hit |
| **Extreme Glare-Stress Controls (20 glossy cars)** | — | **0.0% Confirmed FP** (`19/20` Clean · `1/20` Review) | Reflections, sky streaks & wet clearcoat suppressed |
| **Clean Intact Controls (60 Stanford Cars)** | `11.1%` FP | **3.3% Confirmed FP** (`58 / 60` Clean) | Combined 80 intact+glare controls: **`77/80` Clean · `2.5%` Confirmed FP** |
| **Background Leakage Outside Car Mask** | Unmasked background | **0.0%** (`0 / 148` boxes outside bbox) | Trees, gravel & parked neighbor cars erased before Stage 2 |
| **Mean Crash vs Intact Separation** | `+30.0%` (`50.8% vs 20.8%`) | **`+79.8%`** (`81.6% vs 1.8%`) | Over 2.6× sharper separation between smashed & intact cars |
| **Blind Impact Zone Accuracy (Zero Hint)** | `46.3%` | **70.2%** (`33 / 47`) | Auto Front / Rear / LH Side / RH Side from visible damaged panels |
| **Blind Damaged-Panel Precision** | `52.7%` | **77.8%** | Strict geometric damage-to-panel intersection + same-zone guard |
| **Gleam 1.16 BFT Quorum Rate** | `76.3%` | **89.4%** | 66.7% multi-engine quorum with `.soul` v5.0 optical gating |
| **AU SQLite Make Purity** | `100% Same-Make` | **100% Same-Make** (`48.1%` matched) | `10 EXACT_MODEL` + `3 ESTIMATED_SIMILAR_MAKE_PART` · `30.8%` OEM MPNs |

> **Trained ONNX Artifacts (RTX 4050 GPU):**
> - [`autoquote_panels.onnx`](server/models/autoquote_panels.onnx) (`12.2 MB`, YOLOv8n 21-class body panels): **mAP50 = 89.53%**, Precision `86.13%`, Recall `86.71%`
> - [`autoquote_damage.onnx`](server/models/autoquote_damage.onnx) (`42.7 MB`, YOLOv8s 6-class CarDD + glossy hard negatives): **mAP50 = 70.56%**, `glass_shatter 98.5%`, `tire_flat 94.0%`, `lamp_broken 86.9%`

### Generated Client Proof & A4 Estimate Document (`29255ec9ed726b813b46822458b00f15_6.jpg`)
- **Grand Total:** Ex-GST `A$7,990.62` + GST `A$799.06` = **`A$8,789.68 Inc-GST`** (`2020 Ford Ranger`, Blind Zone: `Front`)
- **Foreground Isolation Proof:** Erases a parked white Mini Cooper and shed wall in the background, locking `#1 Sharp Crease / Buckle (86%)` strictly onto the crushed front guard (`FR-GUARD`) and matching `5` front panels (`FR-GUARD`, `FR-GRILLE`, `FR-BONNET`, `FR-RADSUP`, `FR-BUMP`).
- **Proof Pack:** [`AutoQuote_AU_Client_Sample_Pack.pdf`](docs/AutoQuote_AU_Client_Sample_Pack.pdf) · Blind Quote HTML: [`SAMPLE_GENERATED_ESTIMATE.html`](tests/benchmark_corpus/SAMPLE_GENERATED_ESTIMATE.html)

![Generated A4 Collision Repair Estimate with Merkle Proof](docs/screenshots/a4-estimate-merkle.png)

---

## 4. Verification & Reproducibility

```bash
# 1. Type-check Astro/Svelte 5 & build production bundle + modular SCSS
npm run check
npm run build

# 2. Run Zig & Rust/Wasm bare-metal vision unit tests + rebuild Wasm
npm run zig:test
npm run wasm:test
npm run polyglot:build

# 3. Rebuild standalone Windows desktop v5.0 ONNX engines & installer
cargo build -j 2 --manifest-path desktop-win/Cargo.toml --release

# 4. Run end-to-end test suite (Wasm integer math, VIN/ABN, RBAC/Stripe, PDF parser, Vision pipeline)
npm test

# 5. Reproduce the 247-photo zero-leakage blind benchmark & regenerate Client Proof PDF
npm run benchmark:vision
npm run export:client-pdf

# 6. Capture full-page UI & A4 PNGs directly via Bun + native Chrome CDP (zero Playwright)
npm run capture:ui
```
