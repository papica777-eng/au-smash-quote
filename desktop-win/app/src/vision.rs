use crate::security;
use base64::Engine as _;
use candle_core::{DType, Device, Tensor};
use candle_nn::VarBuilder;
use candle_transformers::models::clip::{ClipConfig, ClipModel};
use image::imageops::FilterType;
use serde::Serialize;
use std::path::PathBuf;
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use tokenizers::Tokenizer;

const CLIP_WEIGHTS_URL: &str =
    "https://huggingface.co/openai/clip-vit-base-patch32/resolve/refs%2Fpr%2F66/model.safetensors";
const CLIP_TOKENIZER_URL: &str =
    "https://huggingface.co/openai/clip-vit-base-patch32/resolve/main/tokenizer.json";
const IMAGE_SIZE: u32 = 224;
const CLIP_MEAN: [f32; 3] = [0.48145466, 0.4578275, 0.40821073];
const CLIP_STD: [f32; 3] = [0.26862954, 0.26130258, 0.27577711];

#[derive(Clone, Copy)]
struct PanelSpec {
    code: &'static str,
    name: &'static str,
    zone: &'static str,
    part_keyword: &'static str,
    damaged_prompt: &'static str,
    intact_prompt: &'static str,
}

const PANEL_SPECS: &[PanelSpec] = &[
    PanelSpec {
        code: "FR-BUMP",
        name: "Front Bumper Bar",
        zone: "Front",
        part_keyword: "front bumper",
        damaged_prompt: "a photo of a car with a dented, cracked or scraped front bumper",
        intact_prompt: "a photo of a car with an undamaged clean front bumper",
    },
    PanelSpec {
        code: "FR-BONNET",
        name: "Bonnet / Hood Panel",
        zone: "Front",
        part_keyword: "bonnet",
        damaged_prompt: "a photo of a car with a dented, buckled or bent hood bonnet",
        intact_prompt: "a photo of a car with a smooth undamaged hood bonnet",
    },
    PanelSpec {
        code: "FR-GUARD",
        name: "Front Guard / Fender",
        zone: "Front",
        part_keyword: "front guard",
        damaged_prompt: "a photo of a car with a dented or crumpled front fender guard above the wheel",
        intact_prompt: "a photo of a car with an undamaged front fender guard",
    },
    PanelSpec {
        code: "FR-HEADL",
        name: "Headlamp Assembly",
        zone: "Front",
        part_keyword: "headlight",
        damaged_prompt: "a photo of a car with a broken, cracked or smashed headlight",
        intact_prompt: "a photo of a car with an intact clear headlight",
    },
    PanelSpec {
        code: "FR-GRILLE",
        name: "Front Grille & Badge",
        zone: "Front",
        part_keyword: "grille",
        damaged_prompt: "a photo of a car with a broken or cracked front grille",
        intact_prompt: "a photo of a car with an intact undamaged front grille",
    },
    PanelSpec {
        code: "FR-RADSUP",
        name: "Radiator Support & Core",
        zone: "Front",
        part_keyword: "radiator support",
        damaged_prompt: "a photo of severe front end car crash damage exposing radiator support",
        intact_prompt: "a photo of a car with no structural front frame damage",
    },
    PanelSpec {
        code: "RR-BUMP",
        name: "Rear Bumper Bar",
        zone: "Rear",
        part_keyword: "rear bumper",
        damaged_prompt: "a photo of a car with a dented, cracked or scraped rear bumper",
        intact_prompt: "a photo of a car with an undamaged clean rear bumper",
    },
    PanelSpec {
        code: "RR-TAILGATE",
        name: "Tailgate / Bootlid",
        zone: "Rear",
        part_keyword: "tailgate",
        damaged_prompt: "a photo of a car with a dented or crushed rear tailgate bootlid",
        intact_prompt: "a photo of a car with an undamaged rear tailgate bootlid",
    },
    PanelSpec {
        code: "RR-QTR-REP",
        name: "Rear Quarter Panel",
        zone: "Rear",
        part_keyword: "quarter panel",
        damaged_prompt: "a photo of a car with a dented or creased rear quarter panel",
        intact_prompt: "a photo of a car with a smooth undamaged rear quarter panel",
    },
    PanelSpec {
        code: "RR-TAILLAMP",
        name: "Tail Lamp Assembly",
        zone: "Rear",
        part_keyword: "tail light",
        damaged_prompt: "a photo of a car with a broken or cracked rear tail light",
        intact_prompt: "a photo of a car with an intact undamaged rear tail light",
    },
    PanelSpec {
        code: "SD-FDOOR-REP",
        name: "Front Door Panel",
        zone: "Side",
        part_keyword: "front door",
        damaged_prompt: "a photo of a car with a dented or scraped front door",
        intact_prompt: "a photo of a car with a smooth undamaged front door",
    },
    PanelSpec {
        code: "SD-RDOOR-REP",
        name: "Rear Door Panel",
        zone: "Side",
        part_keyword: "rear door",
        damaged_prompt: "a photo of a car with a dented or scraped rear passenger door",
        intact_prompt: "a photo of a car with a smooth undamaged rear door",
    },
    PanelSpec {
        code: "SD-MIRROR",
        name: "Exterior Door Mirror",
        zone: "Side",
        part_keyword: "door mirror",
        damaged_prompt: "a photo of a car with a broken or hanging side mirror",
        intact_prompt: "a photo of a car with an intact side view mirror",
    },
    PanelSpec {
        code: "SD-SILL",
        name: "Sill / Rocker Panel",
        zone: "Side",
        part_keyword: "rocker panel",
        damaged_prompt: "a photo of a car with a dented or scraped lower rocker sill panel",
        intact_prompt: "a photo of a car with an undamaged lower rocker sill panel",
    },
    PanelSpec {
        code: "GL-WIND",
        name: "Front Windscreen Glass",
        zone: "Glass",
        part_keyword: "windscreen",
        damaged_prompt: "a photo of a car with a cracked or shattered windshield windscreen",
        intact_prompt: "a photo of a car with an intact clear windshield",
    },
];

// Global damage-type zero-shot prompts (6 classes)
const DAMAGE_TYPE_PROMPTS: &[(&str, &str)] = &[
    ("Light Scuff / Scratch", "a photo of a car with minor paint scratches and surface scuffing"),
    ("Panel Dent", "a photo of a car body panel with a medium collision dent"),
    ("Sharp Crease / Buckle", "a photo of a car with deeply creased and buckled sheet metal"),
    ("Cracked Plastic / Trim", "a photo of a car with a cracked or torn plastic bumper and broken trim"),
    ("Shattered Glass / Lamp", "a photo of a car with shattered windshield glass or smashed headlight lens"),
    ("Severe Structural Crush", "a photo of a severely wrecked crashed car with major structural crumple damage"),
];

// Intact reference prompts (diverse real-world scenes: parked, showroom, street, SUV/sedan)
const CLEAN_CAR_PROMPTS: &[&str] = &[
    "a photo of a clean undamaged car in perfect condition with smooth glossy paint",
    "a photo of a brand new car parked outside on a street with no dents or scratches",
    "a photo of an intact car in a showroom or driveway with undamaged bodywork and headlights",
    "a photo of a normal undamaged automobile with intact bumper, hood, doors and windows",
];

// Crash-confirmation prompts (close-up and full-car collision scenes)
const CRASH_CAR_PROMPTS: &[&str] = &[
    "a photo of a crashed damaged car with dented metal, crumpled bumper, or broken headlight",
    "a photo of a wrecked vehicle after a road traffic accident with visible collision damage",
    "a close-up photo of car body damage, deep dents, scratches, or shattered glass",
    "a photo of a smashed car with crushed front or rear panels",
];

// Vehicle body class prompts aligned with AU_VEHICLE_CLASSES
const VEHICLE_CLASS_PROMPTS: &[(&str, &str)] = &[
    ("sedan", "a photo of a passenger sedan or hatchback car"),
    ("suv", "a photo of an SUV crossover or 4WD station wagon vehicle"),
    ("ute", "a photo of a pickup truck utility ute or commercial van"),
    ("prestige", "a photo of a luxury European prestige sports car or electric vehicle"),
];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedPanel {
    pub code: String,
    pub name: String,
    pub zone: String,
    pub part_keyword: String,
    pub confidence_pct: u8,
    pub action: String,
    pub spatial_crop: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VisionAnalysisResult {
    pub ok: bool,
    pub engine: String,
    pub overall_damage_bps: u32,
    pub dominant_damage_type: String,
    pub vehicle_class_guess: String,
    pub detected_panels: Vec<DetectedPanel>,
    pub error: Option<String>,
}

struct LoadedClip {
    model: ClipModel,
    device: Device,
    /// Normalized text features:
    ///   [0 .. PANEL_SPECS*2] = panel damaged/intact pairs
    ///   [PANEL_SPECS*2 .. +6] = 6 damage type prompts
    ///   [+6] = clean intact reference prompt
    ///   [+7 .. +11] = 4 vehicle body class prompts
    text_features_norm: Tensor,
    logit_scale: f32,
}

static CLIP_ENGINE: OnceLock<Mutex<Result<LoadedClip, String>>> = OnceLock::new();

fn encode_prompts(tokenizer: &Tokenizer, prompts: &[&str], device: &Device) -> Result<Tensor, String> {
    let pad_id = *tokenizer
        .get_vocab(true)
        .get("<|endoftext|>")
        .unwrap_or(&49407);
    let max_len = 77usize;
    let mut flat_ids = Vec::with_capacity(prompts.len() * max_len);

    for p in prompts {
        let encoding = tokenizer
            .encode(*p, true)
            .map_err(|e| format!("tokenizer encode failed: {e}"))?;
        let ids = encoding.get_ids();
        let take = ids.len().min(max_len);
        flat_ids.extend_from_slice(&ids[..take]);
        for _ in take..max_len {
            flat_ids.push(pad_id);
        }
    }

    Tensor::from_vec(flat_ids, (prompts.len(), max_len), device)
        .map_err(|e| format!("input_ids tensor failed: {e}"))
}

fn ensure_file_downloaded(url: &str, dest: &PathBuf, min_bytes: u64) -> Result<(), String> {
    if let Ok(meta) = std::fs::metadata(dest) {
        if meta.len() >= min_bytes {
            return Ok(());
        }
    }
    let tmp = dest.with_extension("part");
    let status = Command::new("curl.exe")
        .args(["-sSL", "--fail", "--retry", "2", "-o"])
        .arg(&tmp)
        .arg(url)
        .status()
        .map_err(|e| format!("failed to launch curl.exe for CLIP download: {e}"))?;
    if !status.success() {
        let _ = std::fs::remove_file(&tmp);
        return Err(format!("curl.exe failed downloading {url} (exit {status})"));
    }
    let meta = std::fs::metadata(&tmp).map_err(|e| format!("missing downloaded file: {e}"))?;
    if meta.len() < min_bytes {
        let _ = std::fs::remove_file(&tmp);
        return Err(format!("downloaded file too small ({} bytes) for {url}", meta.len()));
    }
    std::fs::rename(&tmp, dest).map_err(|e| format!("rename downloaded file failed: {e}"))?;
    Ok(())
}

fn load_clip_engine() -> Result<LoadedClip, String> {
    let model_dir = security::app_data_dir()
        .join("models")
        .join("clip-vit-base-patch32");
    std::fs::create_dir_all(&model_dir)
        .map_err(|e| format!("create models dir failed: {e}"))?;

    let weights_path = model_dir.join("model.safetensors");
    let tokenizer_path = model_dir.join("tokenizer.json");

    ensure_file_downloaded(CLIP_TOKENIZER_URL, &tokenizer_path, 100_000)?;
    ensure_file_downloaded(CLIP_WEIGHTS_URL, &weights_path, 500_000_000)?;

    let tokenizer = Tokenizer::from_file(&tokenizer_path)
        .map_err(|e| format!("load tokenizer.json failed: {e}"))?;

    let device = Device::Cpu;
    let cfg = ClipConfig::vit_base_patch32();
    let vb = unsafe {
        VarBuilder::from_mmaped_safetensors(&[weights_path], DType::F32, &device)
            .map_err(|e| format!("mmap safetensors failed: {e}"))?
    };
    let model = ClipModel::new(vb.clone(), &cfg)
        .map_err(|e| format!("ClipModel::new failed: {e}"))?;

    let logit_scale = if vb.contains_tensor("logit_scale") {
        vb.get(&[], "logit_scale")
            .and_then(|t| t.exp())
            .and_then(|t| t.to_scalar::<f32>())
            .unwrap_or(100.0)
    } else {
        cfg.logit_scale_init_value.exp()
    };

    let mut prompts = Vec::with_capacity(
        PANEL_SPECS.len() * 2
            + DAMAGE_TYPE_PROMPTS.len()
            + CLEAN_CAR_PROMPTS.len()
            + CRASH_CAR_PROMPTS.len()
            + VEHICLE_CLASS_PROMPTS.len(),
    );
    for spec in PANEL_SPECS {
        prompts.push(spec.damaged_prompt);
        prompts.push(spec.intact_prompt);
    }
    for (_, p) in DAMAGE_TYPE_PROMPTS {
        prompts.push(*p);
    }
    for p in CLEAN_CAR_PROMPTS {
        prompts.push(*p);
    }
    for p in CRASH_CAR_PROMPTS {
        prompts.push(*p);
    }
    for (_, p) in VEHICLE_CLASS_PROMPTS {
        prompts.push(*p);
    }

    let input_ids = encode_prompts(&tokenizer, &prompts, &device)?;
    let text_features = model
        .get_text_features(&input_ids)
        .map_err(|e| format!("get_text_features failed: {e}"))?;
    let l2 = text_features
        .sqr()
        .and_then(|t| t.sum_keepdim(candle_core::D::Minus1))
        .and_then(|t| t.sqrt())
        .map_err(|e| format!("text l2 norm failed: {e}"))?;
    let text_features_norm = text_features
        .broadcast_div(&l2)
        .map_err(|e| format!("text normalize failed: {e}"))?;

    Ok(LoadedClip {
        model,
        device,
        text_features_norm,
        logit_scale,
    })
}

fn push_image_chw(img: &image::DynamicImage, dst: &mut Vec<f32>) {
    let resized = img.resize_exact(IMAGE_SIZE, IMAGE_SIZE, FilterType::Triangle);
    let rgb = resized.to_rgb8();
    let raw = rgb.as_raw();
    let hw = (IMAGE_SIZE * IMAGE_SIZE) as usize;
    let base = dst.len();
    dst.resize(base + 3 * hw, 0.0f32);

    for (idx, px) in raw.chunks_exact(3).enumerate() {
        dst[base + idx] = ((px[0] as f32 / 255.0) - CLIP_MEAN[0]) / CLIP_STD[0];
        dst[base + hw + idx] = ((px[1] as f32 / 255.0) - CLIP_MEAN[1]) / CLIP_STD[1];
        dst[base + 2 * hw + idx] = ((px[2] as f32 / 255.0) - CLIP_MEAN[2]) / CLIP_STD[2];
    }
}

/// Builds a 5-crop multi-scale batch [5, 3, 224, 224]:
///   0 = Full frame, 1 = Upper-Left, 2 = Upper-Right, 3 = Lower-Left, 4 = Lower-Right
/// Overlapping 65% quadrant crops catch localized broken lamps, mirrors, and bumper tears.
fn image_to_5crop_batch(img: &image::DynamicImage, device: &Device) -> Result<Tensor, String> {
    let w = img.width().max(2);
    let h = img.height().max(2);
    let cw = ((w as f32) * 0.65).round().max(1.0) as u32;
    let ch = ((h as f32) * 0.65).round().max(1.0) as u32;
    let rx = w.saturating_sub(cw);
    let ry = h.saturating_sub(ch);

    let mut batch = Vec::with_capacity(5 * 3 * (IMAGE_SIZE * IMAGE_SIZE) as usize);
    push_image_chw(img, &mut batch);
    push_image_chw(&img.crop_imm(0, 0, cw, ch), &mut batch);
    push_image_chw(&img.crop_imm(rx, 0, cw, ch), &mut batch);
    push_image_chw(&img.crop_imm(0, ry, cw, ch), &mut batch);
    push_image_chw(&img.crop_imm(rx, ry, cw, ch), &mut batch);

    Tensor::from_vec(batch, (5, 3, IMAGE_SIZE as usize, IMAGE_SIZE as usize), device)
        .map_err(|e| format!("5-crop image batch tensor failed: {e}"))
}

fn decode_data_url_image(data_url: &str) -> Result<image::DynamicImage, String> {
    let b64 = match data_url.split_once(",") {
        Some((_, rhs)) => rhs,
        None => data_url,
    };
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(b64.trim())
        .map_err(|e| format!("base64 decode failed: {e}"))?;
    image::load_from_memory(&bytes).map_err(|e| format!("image decode failed: {e}"))
}

fn empty_error(msg: String) -> VisionAnalysisResult {
    VisionAnalysisResult {
        ok: false,
        engine: "candle-clip-vit-b32-5crop".to_string(),
        overall_damage_bps: 0,
        dominant_damage_type: String::new(),
        vehicle_class_guess: "sedan".to_string(),
        detected_panels: Vec::new(),
        error: Some(msg),
    }
}

pub fn analyze_damage_data_url(data_url: &str, zone_hint: &str) -> VisionAnalysisResult {
    let img = match decode_data_url_image(data_url) {
        Ok(i) => i,
        Err(err) => return empty_error(err),
    };
    analyze_damage_dynamic_image(&img, zone_hint)
}

#[allow(dead_code)]
pub fn analyze_damage_file(path: &std::path::Path, zone_hint: &str) -> VisionAnalysisResult {
    let img = match image::open(path) {
        Ok(i) => i,
        Err(err) => return empty_error(format!("image open failed: {err}")),
    };
    analyze_damage_dynamic_image(&img, zone_hint)
}

pub fn analyze_damage_dynamic_image(
    img: &image::DynamicImage,
    zone_hint: &str,
) -> VisionAnalysisResult {
    let lock = CLIP_ENGINE.get_or_init(|| Mutex::new(load_clip_engine()));
    let guard = match lock.lock() {
        Ok(g) => g,
        Err(_) => return empty_error("Vision engine lock poisoned".to_string()),
    };

    let engine = match guard.as_ref() {
        Ok(e) => e,
        Err(err) => return empty_error(err.clone()),
    };

    let pixel_values = match image_to_5crop_batch(img, &engine.device) {
        Ok(t) => t,
        Err(err) => return empty_error(err),
    };

    let img_feat = match engine.model.get_image_features(&pixel_values) {
        Ok(f) => f,
        Err(err) => return empty_error(format!("get_image_features failed: {err}")),
    };

    let sims_2d = match (|| -> candle_core::Result<Vec<Vec<f32>>> {
        let l2 = img_feat
            .sqr()?
            .sum_keepdim(candle_core::D::Minus1)?
            .sqrt()?;
        let img_norm = img_feat.broadcast_div(&l2)?;
        let logits = img_norm.matmul(&engine.text_features_norm.t()?)?;
        logits.to_vec2::<f32>()
    })() {
        Ok(v) => v,
        Err(err) => return empty_error(format!("similarity matmul failed: {err}")),
    };

    if sims_2d.is_empty() {
        return empty_error("empty CLIP similarity matrix".to_string());
    }

    let crop_names = ["Full Frame", "Upper-Left", "Upper-Right", "Lower-Left", "Lower-Right"];
    let zone_lower = zone_hint.to_ascii_lowercase();
    let scale = engine.logit_scale.min(35.0);
    let mut detected = Vec::new();

    for (idx, spec) in PANEL_SPECS.iter().enumerate() {
        let mut best_score = 0.0f32;
        let mut best_sim = 0.0f32;
        let mut best_crop = "Full Frame";

        for (c_idx, row) in sims_2d.iter().enumerate() {
            let sim_dmg = row.get(idx * 2).copied().unwrap_or(0.0);
            let sim_ok = row.get(idx * 2 + 1).copied().unwrap_or(0.0);
            let d_scaled = (sim_dmg - sim_ok) * scale;
            let prob_damaged = 1.0 / (1.0 + (-d_scaled).exp());
            let crop_weight = if c_idx == 0 { 1.0 } else { 0.94 };
            let eff_score = prob_damaged * crop_weight;

            if eff_score > best_score {
                best_score = eff_score;
                best_sim = sim_dmg.max(sim_ok);
                best_crop = crop_names.get(c_idx).copied().unwrap_or("Full Frame");
            }
        }

        let zone_boost =
            if !zone_lower.is_empty() && zone_lower.contains(&spec.zone.to_ascii_lowercase()) {
                0.05
            } else {
                0.0
            };

        let score = (best_score + zone_boost).clamp(0.0, 0.99);
        if best_sim >= 0.17 && score >= 0.54 {
            let pct = (score * 100.0).round() as u8;
            let action = if pct >= 78 {
                "Replace + Paint"
            } else if pct >= 62 {
                "Repair / R&R"
            } else {
                "Inspect / Blend"
            };
            detected.push(DetectedPanel {
                code: spec.code.to_string(),
                name: spec.name.to_string(),
                zone: spec.zone.to_string(),
                part_keyword: spec.part_keyword.to_string(),
                confidence_pct: pct,
                action: action.to_string(),
                spatial_crop: best_crop.to_string(),
            });
        }
    }

    detected.sort_by(|a, b| b.confidence_pct.cmp(&a.confidence_pct));
    detected.truncate(8);

    // Global crash-vs-intact contrastive calibration (ensemble across full frame + peak crop)
    let full_row = &sims_2d[0];
    let dmg_base = PANEL_SPECS.len() * 2;
    let clean_base = dmg_base + DAMAGE_TYPE_PROMPTS.len();
    let crash_base = clean_base + CLEAN_CAR_PROMPTS.len();
    let cls_base = crash_base + CRASH_CAR_PROMPTS.len();

    let mean_clean: f32 = (0..CLEAN_CAR_PROMPTS.len())
        .map(|i| full_row.get(clean_base + i).copied().unwrap_or(0.22))
        .sum::<f32>()
        / (CLEAN_CAR_PROMPTS.len() as f32);
    let mean_crash: f32 = (0..CRASH_CAR_PROMPTS.len())
        .map(|i| full_row.get(crash_base + i).copied().unwrap_or(0.20))
        .sum::<f32>()
        / (CRASH_CAR_PROMPTS.len() as f32);

    // Also compute best crop crash margin so localized corner damage isn't washed out
    let mut best_crop_margin = mean_crash - mean_clean;
    for row in sims_2d.iter().skip(1) {
        let mc: f32 = (0..CLEAN_CAR_PROMPTS.len())
            .map(|i| row.get(clean_base + i).copied().unwrap_or(0.22))
            .sum::<f32>()
            / (CLEAN_CAR_PROMPTS.len() as f32);
        let md: f32 = (0..CRASH_CAR_PROMPTS.len())
            .map(|i| row.get(crash_base + i).copied().unwrap_or(0.20))
            .sum::<f32>()
            / (CRASH_CAR_PROMPTS.len() as f32);
        let m = (md - mc) * 0.88;
        if m > best_crop_margin {
            best_crop_margin = m;
        }
    }
    let fused_margin = (mean_crash - mean_clean) * 0.60 + best_crop_margin * 0.40;
    let cal_scale = engine.logit_scale.clamp(70.0, 100.0);
    // +0.018 bias centers the decision boundary midway between intact (mean -0.04) and crashed (mean +0.005)
    let overall_prob = 1.0 / (1.0 + (-((fused_margin + 0.018) * cal_scale)).exp());
    let overall_damage_bps = (overall_prob.clamp(0.0, 1.0) * 10_000.0).round() as u32;

    let mut best_dmg_label = "Panel Dent";
    let mut best_dmg_sim = -1.0f32;
    for (i, (label, _)) in DAMAGE_TYPE_PROMPTS.iter().enumerate() {
        let s = full_row.get(dmg_base + i).copied().unwrap_or(0.0);
        if s > best_dmg_sim {
            best_dmg_sim = s;
            best_dmg_label = *label;
        }
    }

    // 3-zone triage gating:
    //   < 18% (1800 bps): cleanly intact -> suppress panels
    //   18% - 35% (1800..3500 bps): borderline / light cosmetic -> surface high-confidence candidates for manual review
    //   > 35%: confirmed damage
    if overall_damage_bps < 1800 {
        detected.clear();
    } else if overall_damage_bps < 3500 {
        detected.retain(|p| p.confidence_pct >= 62);
    }

    // Vehicle body class guess
    let mut best_cls = "sedan";
    let mut best_cls_sim = -1.0f32;
    for (i, (cls_id, _)) in VEHICLE_CLASS_PROMPTS.iter().enumerate() {
        let s = full_row.get(cls_base + i).copied().unwrap_or(0.0);
        if s > best_cls_sim {
            best_cls_sim = s;
            best_cls = *cls_id;
        }
    }

    VisionAnalysisResult {
        ok: true,
        engine: "candle-clip-vit-b32-5crop".to_string(),
        overall_damage_bps,
        dominant_damage_type: best_dmg_label.to_string(),
        vehicle_class_guess: best_cls.to_string(),
        detected_panels: detected,
        error: None,
    }
}
