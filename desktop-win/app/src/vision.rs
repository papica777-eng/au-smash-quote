use crate::security;
use base64::Engine as _;
use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView, Rgb, RgbImage};
use serde::Serialize;
use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};

const YOLO_SEG_ONNX_URL: &str =
    "https://huggingface.co/unileon-robotics/YOLO8-ONNX/resolve/main/yolov8n-seg.onnx";
const YOLO_INPUT_SIZE: u32 = 640;

#[derive(Clone, Copy)]
struct PanelSpec {
    code: &'static str,
    name: &'static str,
    zone: &'static str,
    part_keyword: &'static str,
}

const PANEL_SPECS: &[PanelSpec] = &[
    PanelSpec { code: "FR-BUMP", name: "Front Bumper Bar", zone: "Front", part_keyword: "front bumper" },
    PanelSpec { code: "FR-BONNET", name: "Bonnet / Hood Panel", zone: "Front", part_keyword: "bonnet" },
    PanelSpec { code: "FR-GUARD", name: "Front Guard / Fender", zone: "Front", part_keyword: "front guard" },
    PanelSpec { code: "FR-HEADL", name: "Headlamp Assembly", zone: "Front", part_keyword: "headlight" },
    PanelSpec { code: "FR-GRILLE", name: "Front Grille & Badge", zone: "Front", part_keyword: "grille" },
    PanelSpec { code: "FR-RADSUP", name: "Radiator Support & Core", zone: "Front", part_keyword: "radiator support" },
    PanelSpec { code: "RR-BUMP", name: "Rear Bumper Bar", zone: "Rear", part_keyword: "rear bumper" },
    PanelSpec { code: "RR-TAILGATE", name: "Tailgate / Bootlid", zone: "Rear", part_keyword: "tailgate" },
    PanelSpec { code: "RR-QTR-REP", name: "Rear Quarter Panel", zone: "Rear", part_keyword: "quarter panel" },
    PanelSpec { code: "RR-TAILLAMP", name: "Tail Lamp Assembly", zone: "Rear", part_keyword: "tail light" },
    PanelSpec { code: "SD-FDOOR-REP", name: "Front Door Panel", zone: "Side", part_keyword: "front door" },
    PanelSpec { code: "SD-RDOOR-REP", name: "Rear Door Panel", zone: "Side", part_keyword: "rear door" },
    PanelSpec { code: "SD-MIRROR", name: "Exterior Door Mirror", zone: "Side", part_keyword: "door mirror" },
    PanelSpec { code: "SD-SILL", name: "Sill / Rocker Panel", zone: "Side", part_keyword: "rocker panel" },
    PanelSpec { code: "GL-WIND", name: "Front Windscreen Glass", zone: "Glass", part_keyword: "windscreen" },
];

fn panel_spec_by_code(code: &str) -> Option<&'static PanelSpec> {
    PANEL_SPECS.iter().find(|p| p.code == code)
}

// 21-class body-panel localizer class IDs (aligned with kadireks/cardamagepanel-originals):
//   0: back-bumper, 1: back-door, 2: back-windshield, 3: tail-light, 4: front-bumper,
//   5: front-door, 6: windshield, 7: headlight, 8: hood, 9: mirror, 10: trunk,
//   11: front-wheel, 12: fender, 13: quarter-panel, 14: roof, 15: front-window,
//   16: back-window, 17: rocker-panel, 18: back-wheel, 19: grille, 20: license-plate
fn panel_class_to_au_code(cls_id: usize) -> Option<&'static str> {
    match cls_id {
        0 => Some("RR-BUMP"),
        1 => Some("SD-RDOOR-REP"),
        3 => Some("RR-TAILLAMP"),
        4 => Some("FR-BUMP"),
        5 => Some("SD-FDOOR-REP"),
        6 => Some("GL-WIND"),
        7 => Some("FR-HEADL"),
        8 => Some("FR-BONNET"),
        9 => Some("SD-MIRROR"),
        10 => Some("RR-TAILGATE"),
        12 => Some("FR-GUARD"),
        13 => Some("RR-QTR-REP"),
        17 => Some("SD-SILL"),
        19 => Some("FR-GRILLE"),
        _ => None,
    }
}

// 6-class CarDD damage detector classes (0-indexed):
//   0: dent, 1: scratch, 2: crack, 3: glass_shatter, 4: lamp_broken, 5: tire_flat
const DAMAGE_CLASS_NAMES: [&str; 6] = [
    "dent",
    "scratch",
    "crack",
    "glass_shatter",
    "lamp_broken",
    "tire_flat",
];

// Calibrated per-class confidence thresholds (tuned to reject glossy reflections while keeping high recall)
const DAMAGE_CLASS_MIN_CONF: [f32; 6] = [0.28, 0.30, 0.28, 0.30, 0.30, 0.36];

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct NeuralDamageBox {
    pub x0: u32,
    pub y0: u32,
    pub x1: u32,
    pub y1: u32,
    pub damage_class: String,
    pub damage_type_code: u8,
    pub damage_type: String,
    pub confidence_pct: u8,
    pub panel_code: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DetectedPanel {
    pub code: String,
    pub name: String,
    pub zone: String,
    pub part_keyword: String,
    pub confidence_pct: u8,
    pub action: String,
    pub spatial_crop: String,
    pub bbox: Option<[u32; 4]>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VisionAnalysisResult {
    pub ok: bool,
    pub engine: String,
    pub segmentation_engine: String,
    pub overall_damage_bps: u32,
    pub dominant_damage_type: String,
    pub vehicle_class_guess: String,
    pub inferred_zone: String,
    pub detected_panels: Vec<DetectedPanel>,
    pub neural_damage_boxes: Vec<NeuralDamageBox>,
    pub vehicle_mask_width: u32,
    pub vehicle_mask_height: u32,
    pub vehicle_mask_b64: Option<String>,
    pub exclusion_mask_b64: Option<String>,
    pub vehicle_bbox: Option<[u32; 4]>,
    pub vehicle_class: Option<String>,
    pub vehicle_coverage_bps: u32,
    pub segmentation_error: Option<String>,
    pub error: Option<String>,
}

struct LoadedOnnxModel {
    model: std::sync::Arc<tract_onnx::prelude::TypedRunnableModel>,
    input_h: u32,
    input_w: u32,
}

struct VehicleSegOutput {
    width: u32,
    height: u32,
    mask: Vec<u8>,
    mask_b64: String,
    bbox_norm: [f32; 4],
    bbox_1000: [u32; 4],
    class_name: String,
    coverage_bps: u32,
    isolated_img: DynamicImage,
    crop_px: [u32; 4], // [cx0, cy0, cx1, cy1] in original image pixels
}

#[derive(Clone)]
struct RawBoxDet {
    box_norm: [f32; 4], // normalized [0..1] in ORIGINAL photo coordinates
    cls_id: usize,
    conf: f32,
}

static SEG_ENGINE: OnceLock<Mutex<Result<LoadedOnnxModel, String>>> = OnceLock::new();
static DAMAGE_ENGINE: OnceLock<Mutex<Result<LoadedOnnxModel, String>>> = OnceLock::new();
static PANEL_ENGINE: OnceLock<Mutex<Result<LoadedOnnxModel, String>>> = OnceLock::new();

fn ensure_file_downloaded(url: &str, dest: &PathBuf, min_bytes: u64) -> Result<(), String> {
    if let Ok(meta) = std::fs::metadata(dest) {
        if meta.len() >= min_bytes {
            return Ok(());
        }
    }
    if let Some(parent) = dest.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let tmp = dest.with_extension("part");
    let status = Command::new("curl.exe")
        .args(["-sSL", "--fail", "--retry", "2", "-o"])
        .arg(&tmp)
        .arg(url)
        .status()
        .map_err(|e| format!("failed to launch curl.exe: {e}"))?;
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

fn resolve_model_path(file_name: &str, appdata_subdir: &str) -> Option<PathBuf> {
    if let Ok(dir) = std::env::var("AUTOQUOTE_MODELS_DIR") {
        let p = PathBuf::from(dir).join(file_name);
        if p.exists() {
            return Some(p);
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            for rel in [
                exe_dir.join("models").join(file_name),
                exe_dir.join("..").join("..").join("..").join("server").join("models").join(file_name),
            ] {
                if rel.exists() {
                    return Some(rel);
                }
            }
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        for cand in [
            cwd.join("server").join("models").join(file_name),
            cwd.join("models").join(file_name),
        ] {
            if cand.exists() {
                return Some(cand);
            }
        }
    }
    let local_p = security::app_data_dir()
        .join("models")
        .join(appdata_subdir)
        .join(file_name);
    if local_p.exists() {
        return Some(local_p);
    }
    None
}

fn load_onnx_yolo(onnx_path: &Path) -> Result<LoadedOnnxModel, String> {
    use tract_onnx::prelude::*;
    use tract_onnx::tract_hir::infer::Factoid;

    let raw_model = tract_onnx::onnx()
        .model_for_path(onnx_path)
        .map_err(|e| format!("tract_onnx model_for_path({}) failed: {e}", onnx_path.display()))?;

    let mut input_h = YOLO_INPUT_SIZE;
    let mut input_w = YOLO_INPUT_SIZE;
    if let Ok(fact) = raw_model.input_fact(0) {
        if fact.shape.rank().concretize() == Some(4) {
            if let Some(h) = fact.shape.dims().nth(2).and_then(|d| d.concretize()).and_then(|d| d.to_i64().ok()) {
                if h > 0 { input_h = h as u32; }
            }
            if let Some(w) = fact.shape.dims().nth(3).and_then(|d| d.concretize()).and_then(|d| d.to_i64().ok()) {
                if w > 0 { input_w = w as u32; }
            }
        }
    }

    let model = raw_model
        .with_input_fact(
            0,
            InferenceFact::dt_shape(f32::datum_type(), tvec!(1usize, 3, input_h as usize, input_w as usize)),
        )
        .map_err(|e| format!("tract_onnx with_input_fact failed: {e}"))?
        .into_optimized()
        .map_err(|e| format!("tract_onnx into_optimized failed: {e}"))?
        .into_runnable()
        .map_err(|e| format!("tract_onnx into_runnable failed: {e}"))?;

    Ok(LoadedOnnxModel {
        model,
        input_h,
        input_w,
    })
}

fn load_yolo_seg_engine() -> Result<LoadedOnnxModel, String> {
    let onnx_path = if let Some(p) = resolve_model_path("yolov8n-seg.onnx", "yolov8n-seg") {
        p
    } else {
        let dest = security::app_data_dir()
            .join("models")
            .join("yolov8n-seg")
            .join("yolov8n-seg.onnx");
        ensure_file_downloaded(YOLO_SEG_ONNX_URL, &dest, 10_000_000)?;
        dest
    };
    load_onnx_yolo(&onnx_path)
}

fn load_damage_engine() -> Result<LoadedOnnxModel, String> {
    let onnx_path = resolve_model_path("autoquote_damage.onnx", "autoquote-damage")
        .ok_or_else(|| "autoquote_damage.onnx not found in server/models or AppData/AutoQuoteAU/models".to_string())?;
    load_onnx_yolo(&onnx_path)
}

fn load_panel_engine() -> Result<LoadedOnnxModel, String> {
    let onnx_path = resolve_model_path("autoquote_panels.onnx", "autoquote-panels")
        .ok_or_else(|| "autoquote_panels.onnx not found in server/models or AppData/AutoQuoteAU/models".to_string())?;
    load_onnx_yolo(&onnx_path)
}

fn box_iou(a: [f32; 4], b: [f32; 4]) -> f32 {
    let ix0 = a[0].max(b[0]);
    let iy0 = a[1].max(b[1]);
    let ix1 = a[2].min(b[2]);
    let iy1 = a[3].min(b[3]);
    let iw = (ix1 - ix0).max(0.0);
    let ih = (iy1 - iy0).max(0.0);
    let inter = iw * ih;
    let area_a = (a[2] - a[0]).max(0.0) * (a[3] - a[1]).max(0.0);
    let area_b = (b[2] - b[0]).max(0.0) * (b[3] - b[1]).max(0.0);
    let union = area_a + area_b - inter;
    if union <= 1e-6 { 0.0 } else { inter / union }
}

fn box_containment_ratio(inner: [f32; 4], container: [f32; 4]) -> f32 {
    let ix0 = inner[0].max(container[0]);
    let iy0 = inner[1].max(container[1]);
    let ix1 = inner[2].min(container[2]);
    let iy1 = inner[3].min(container[3]);
    let inter = (ix1 - ix0).max(0.0) * (iy1 - iy0).max(0.0);
    let inner_area = ((inner[2] - inner[0]).max(0.0) * (inner[3] - inner[1]).max(0.0)).max(1e-6);
    inter / inner_area
}

fn letterbox_to_chw(img: &DynamicImage, in_w: u32, in_h: u32) -> (Vec<f32>, u32, u32, u32, u32) {
    let orig_w = img.width().max(1);
    let orig_h = img.height().max(1);
    let scale = (in_w as f32 / orig_w as f32).min(in_h as f32 / orig_h as f32);
    let new_w = ((orig_w as f32 * scale).round().max(1.0) as u32).min(in_w);
    let new_h = ((orig_h as f32 * scale).round().max(1.0) as u32).min(in_h);
    let pad_x = (in_w - new_w) / 2;
    let pad_y = (in_h - new_h) / 2;

    let resized = img.resize_exact(new_w, new_h, FilterType::Triangle).to_rgb8();
    let raw = resized.as_raw();
    let in_w_u = in_w as usize;
    let in_h_u = in_h as usize;
    let hw = in_w_u * in_h_u;
    let mut chw = vec![114.0f32 / 255.0; 3 * hw];
    for y in 0..new_h as usize {
        let dy = y + pad_y as usize;
        for x in 0..new_w as usize {
            let dx = x + pad_x as usize;
            let src_i = (y * new_w as usize + x) * 3;
            let dst_i = dy * in_w_u + dx;
            chw[dst_i] = raw[src_i] as f32 / 255.0;
            chw[hw + dst_i] = raw[src_i + 1] as f32 / 255.0;
            chw[2 * hw + dst_i] = raw[src_i + 2] as f32 / 255.0;
        }
    }
    (chw, new_w, new_h, pad_x, pad_y)
}

/// Keep ONLY the largest connected component in a binary mask and fill interior holes
/// (so dark windshields/grilles inside the target car stay 1 while stray background dots vanish).
fn clean_primary_mask(mask: &mut [u8], w: usize, h: usize) {
    let total = w * h;
    let mut visited = vec![false; total];
    let mut best_comp: Vec<usize> = Vec::new();
    let mut queue = VecDeque::new();

    for start in 0..total {
        if mask[start] == 0 || visited[start] {
            continue;
        }
        visited[start] = true;
        queue.push_back(start);
        let mut comp = Vec::new();
        while let Some(cur) = queue.pop_front() {
            comp.push(cur);
            let x = cur % w;
            let y = cur / w;
            let nbrs = [
                (x > 0).then(|| cur - 1),
                (x + 1 < w).then(|| cur + 1),
                (y > 0).then(|| cur - w),
                (y + 1 < h).then(|| cur + w),
            ];
            for n in nbrs.into_iter().flatten() {
                if mask[n] != 0 && !visited[n] {
                    visited[n] = true;
                    queue.push_back(n);
                }
            }
        }
        if comp.len() > best_comp.len() {
            best_comp = comp;
        }
    }

    mask.fill(0);
    for idx in best_comp {
        mask[idx] = 1;
    }

    // Flood-fill exterior background from image borders so any enclosed interior hole becomes 1
    let mut ext_bg = vec![false; total];
    for x in 0..w {
        for &idx in &[x, (h - 1) * w + x] {
            if mask[idx] == 0 && !ext_bg[idx] {
                ext_bg[idx] = true;
                queue.push_back(idx);
            }
        }
    }
    for y in 0..h {
        for &idx in &[y * w, y * w + (w - 1)] {
            if mask[idx] == 0 && !ext_bg[idx] {
                ext_bg[idx] = true;
                queue.push_back(idx);
            }
        }
    }
    while let Some(cur) = queue.pop_front() {
        let x = cur % w;
        let y = cur / w;
        let nbrs = [
            (x > 0).then(|| cur - 1),
            (x + 1 < w).then(|| cur + 1),
            (y > 0).then(|| cur - w),
            (y + 1 < h).then(|| cur + w),
        ];
        for n in nbrs.into_iter().flatten() {
            if mask[n] == 0 && !ext_bg[n] {
                ext_bg[n] = true;
                queue.push_back(n);
            }
        }
    }
    for i in 0..total {
        if !ext_bg[i] {
            mask[i] = 1;
        }
    }
}

/// Builds a tight, background-neutralized crop of ONLY the primary target vehicle
/// (background replaced with studio neutral grey [114, 114, 114]) so neural detectors
/// never see trees, sky, road clutter, or neighboring parked cars.
fn build_isolated_vehicle_crop(
    img: &DynamicImage,
    mask: &[u8],
    mask_w: u32,
    mask_h: u32,
    bbox_norm: [f32; 4],
) -> (DynamicImage, [u32; 4]) {
    let orig_w = img.width().max(1);
    let orig_h = img.height().max(1);
    let bw = (bbox_norm[2] - bbox_norm[0]) * orig_w as f32;
    let bh = (bbox_norm[3] - bbox_norm[1]) * orig_h as f32;
    let pad_x = (bw * 0.04).round() as i32;
    let pad_y = (bh * 0.04).round() as i32;
    let cx0 = ((bbox_norm[0] * orig_w as f32).floor() as i32 - pad_x).clamp(0, orig_w as i32 - 1) as u32;
    let cy0 = ((bbox_norm[1] * orig_h as f32).floor() as i32 - pad_y).clamp(0, orig_h as i32 - 1) as u32;
    let cx1 = ((bbox_norm[2] * orig_w as f32).ceil() as i32 + pad_x).clamp((cx0 + 1) as i32, orig_w as i32) as u32;
    let cy1 = ((bbox_norm[3] * orig_h as f32).ceil() as i32 + pad_y).clamp((cy0 + 1) as i32, orig_h as i32) as u32;

    // 1-px dilated mask on mask grid so painted fender edges aren't shaved off
    let mw = mask_w as usize;
    let mh = mask_h as usize;
    let mut dil = vec![0u8; mw * mh];
    for y in 0..mh {
        for x in 0..mw {
            if mask[y * mw + x] != 0 {
                let y0 = y.saturating_sub(2);
                let y1 = (y + 2).min(mh - 1);
                let x0 = x.saturating_sub(2);
                let x1 = (x + 2).min(mw - 1);
                for yy in y0..=y1 {
                    for xx in x0..=x1 {
                        dil[yy * mw + xx] = 1;
                    }
                }
            }
        }
    }

    let cw = cx1 - cx0;
    let ch = cy1 - cy0;
    let rgb_src = img.to_rgb8();
    let mut out = RgbImage::from_pixel(cw, ch, Rgb([114, 114, 114]));
    for y in 0..ch {
        let oy = cy0 + y;
        let my = ((oy as u64 * mask_h as u64) / orig_h as u64).min(mask_h as u64 - 1) as usize;
        for x in 0..cw {
            let ox = cx0 + x;
            let mx = ((ox as u64 * mask_w as u64) / orig_w as u64).min(mask_w as u64 - 1) as usize;
            if dil[my * mw + mx] != 0 {
                out.put_pixel(x, y, *rgb_src.get_pixel(ox, oy));
            }
        }
    }
    (DynamicImage::ImageRgb8(out), [cx0, cy0, cx1, cy1])
}

/// STAGE 1: Primary Foreground Vehicle Instance Segmentation (`yolov8n-seg.onnx`).
/// Isolates ONLY the primary foreground car and subtracts any adjacent parked cars.
fn segment_foreground_vehicle(img: &DynamicImage) -> Result<VehicleSegOutput, String> {
    let lock = SEG_ENGINE.get_or_init(|| Mutex::new(load_yolo_seg_engine()));
    let guard = lock.lock().map_err(|_| "YOLOv8n-seg lock poisoned".to_string())?;
    let seg = guard.as_ref().map_err(|e| e.clone())?;

    let orig_w = img.width().max(1);
    let orig_h = img.height().max(1);
    let in_w = seg.input_w;
    let in_h = seg.input_h;
    let (chw, new_w, new_h, pad_x, pad_y) = letterbox_to_chw(img, in_w, in_h);

    use tract_onnx::prelude::*;
    let input_tensor = tract_ndarray::Array4::from_shape_vec((1, 3, in_h as usize, in_w as usize), chw)
        .map_err(|e| format!("yolo seg ndarray failed: {e}"))?
        .into_tensor();

    let outputs = seg
        .model
        .run(tvec!(input_tensor.into()))
        .map_err(|e| format!("yolov8n-seg tract eval failed: {e}"))?;
    if outputs.len() < 2 {
        return Err(format!("expected 2 yolov8n-seg outputs, got {}", outputs.len()));
    }

    let det_arr = outputs[0]
        .to_plain_array_view::<f32>()
        .map_err(|e| format!("det output view failed: {e}"))?;
    let det_dims = det_arr.shape();
    if det_dims.len() != 3 {
        return Err(format!("unexpected det dims: {det_dims:?}"));
    }
    let det_transposed = det_dims[1] > det_dims[2];
    let feat_dim = if det_transposed { det_dims[2] } else { det_dims[1] };
    let num_anchors = if det_transposed { det_dims[1] } else { det_dims[2] };
    if feat_dim < 116 {
        return Err(format!("expected >=116 feature rows, got {feat_dim}"));
    }
    let det_val = |feat: usize, anchor: usize| -> f32 {
        if det_transposed { det_arr[[0, anchor, feat]] } else { det_arr[[0, feat, anchor]] }
    };

    let proto_arr = outputs[1]
        .to_plain_array_view::<f32>()
        .map_err(|e| format!("proto output view failed: {e}"))?;
    let proto_dims = proto_arr.shape();
    if proto_dims.len() != 4 || proto_dims[1] != 32 {
        return Err(format!("unexpected proto dims: {proto_dims:?}"));
    }
    let ph = proto_dims[2];
    let pw = proto_dims[3];
    let proto_flat: Vec<f32> = proto_arr.iter().copied().collect();

    struct DetCand {
        box_norm: [f32; 4],
        conf: f32,
        class_name: &'static str,
        coeffs: [f32; 32],
    }

    const VEHICLE_CLASSES: &[(usize, &str)] = &[(2, "car"), (7, "truck"), (5, "bus")];
    let mut cands: Vec<DetCand> = Vec::new();
    for a in 0..num_anchors {
        let mut best_conf = 0.0f32;
        let mut best_cls = "car";
        for &(cid, cname) in VEHICLE_CLASSES {
            let s = det_val(4 + cid, a);
            if s > best_conf {
                best_conf = s;
                best_cls = cname;
            }
        }
        if best_conf < 0.20 {
            continue;
        }
        let cx = det_val(0, a);
        let cy = det_val(1, a);
        let bw = det_val(2, a);
        let bh = det_val(3, a);
        let nx0 = ((cx - bw * 0.5 - pad_x as f32) / new_w as f32).clamp(0.0, 1.0);
        let ny0 = ((cy - bh * 0.5 - pad_y as f32) / new_h as f32).clamp(0.0, 1.0);
        let nx1 = ((cx + bw * 0.5 - pad_x as f32) / new_w as f32).clamp(0.0, 1.0);
        let ny1 = ((cy + bh * 0.5 - pad_y as f32) / new_h as f32).clamp(0.0, 1.0);
        if nx1 <= nx0 + 0.03 || ny1 <= ny0 + 0.03 {
            continue;
        }
        let mut coeffs = [0.0f32; 32];
        for c in 0..32 {
            coeffs[c] = det_val(84 + c, a);
        }
        cands.push(DetCand {
            box_norm: [nx0, ny0, nx1, ny1],
            conf: best_conf,
            class_name: best_cls,
            coeffs,
        });
    }

    if cands.is_empty() {
        return Err("no COCO vehicle instance detected".to_string());
    }

    cands.sort_by(|a, b| b.conf.total_cmp(&a.conf));
    let mut kept: Vec<DetCand> = Vec::new();
    for cand in cands {
        if kept.iter().all(|k| box_iou(k.box_norm, cand.box_norm) < 0.45) {
            kept.push(cand);
        }
    }

    let primary_score = |d: &DetCand| -> f32 {
        let area = (d.box_norm[2] - d.box_norm[0]) * (d.box_norm[3] - d.box_norm[1]);
        let icx = (d.box_norm[0] + d.box_norm[2]) * 0.5;
        let icy = (d.box_norm[1] + d.box_norm[3]) * 0.5;
        let dist = ((icx - 0.5).powi(2) + (icy - 0.52).powi(2)).sqrt();
        area * (1.35 - dist).max(0.10) * (0.60 + 0.40 * d.conf)
    };
    kept.sort_by(|a, b| primary_score(b).total_cmp(&primary_score(a)));
    let best = &kept[0];

    let p_plane = ph * pw;
    let eval_proto = |coeffs: &[f32; 32]| -> Vec<f32> {
        let mut proto_logit = vec![0.0f32; p_plane];
        for c in 0..32 {
            let w_c = coeffs[c];
            let slice = &proto_flat[c * p_plane..(c + 1) * p_plane];
            for i in 0..p_plane {
                proto_logit[i] += w_c * slice[i];
            }
        }
        proto_logit
    };

    let best_proto = eval_proto(&best.coeffs);
    // Competing background vehicles (non-primary cars parked behind/beside)
    let neighbor_protos: Vec<([f32; 4], Vec<f32>)> = kept
        .iter()
        .skip(1)
        .filter(|other| box_iou(other.box_norm, best.box_norm) < 0.35)
        .take(4)
        .map(|other| (other.box_norm, eval_proto(&other.coeffs)))
        .collect();

    let mscale = (320.0 / orig_w.max(orig_h) as f32).min(1.0);
    let mask_w = ((orig_w as f32 * mscale).round() as u32).clamp(32, 320);
    let mask_h = ((orig_h as f32 * mscale).round() as u32).clamp(32, 320);
    let mut mask = vec![0u8; (mask_w * mask_h) as usize];

    let sx_proto = pw as f32 / in_w as f32;
    let sy_proto = ph as f32 / in_h as f32;

    let sample_proto = |proto_logit: &[f32], u: f32, v: f32| -> f32 {
        let py_f = ((v * new_h as f32 + pad_y as f32) * sy_proto - 0.5).clamp(0.0, (ph - 1) as f32);
        let py0 = py_f.floor() as usize;
        let py1 = (py0 + 1).min(ph - 1);
        let wy = py_f - py0 as f32;
        let px_f = ((u * new_w as f32 + pad_x as f32) * sx_proto - 0.5).clamp(0.0, (pw - 1) as f32);
        let px0 = px_f.floor() as usize;
        let px1 = (px0 + 1).min(pw - 1);
        let wx = px_f - px0 as f32;
        let top = proto_logit[py0 * pw + px0] * (1.0 - wx) + proto_logit[py0 * pw + px1] * wx;
        let bot = proto_logit[py1 * pw + px0] * (1.0 - wx) + proto_logit[py1 * pw + px1] * wx;
        top * (1.0 - wy) + bot * wy
    };

    for y in 0..mask_h {
        let v = (y as f32 + 0.5) / mask_h as f32;
        if v < best.box_norm[1] || v > best.box_norm[3] {
            continue;
        }
        for x in 0..mask_w {
            let u = (x as f32 + 0.5) / mask_w as f32;
            if u < best.box_norm[0] || u > best.box_norm[2] {
                continue;
            }
            let logit = sample_proto(&best_proto, u, v);
            let prob = 1.0 / (1.0 + (-logit).exp());
            if prob < 0.45 {
                continue;
            }
            // Subtract neighboring parked vehicle if it clearly owns this pixel
            let mut owned_by_neighbor = false;
            for (nbox, nproto) in &neighbor_protos {
                if u >= nbox[0] && u <= nbox[2] && v >= nbox[1] && v <= nbox[3] {
                    let nlogit = sample_proto(nproto, u, v);
                    if nlogit > logit + 0.35 && nlogit > 0.2 {
                        owned_by_neighbor = true;
                        break;
                    }
                }
            }
            if !owned_by_neighbor {
                mask[(y * mask_w + x) as usize] = 1;
            }
        }
    }

    clean_primary_mask(&mut mask, mask_w as usize, mask_h as usize);

    let mut fg_count: u32 = 0;
    let mut min_x = mask_w;
    let mut min_y = mask_h;
    let mut max_x = 0u32;
    let mut max_y = 0u32;
    for y in 0..mask_h {
        for x in 0..mask_w {
            if mask[(y * mask_w + x) as usize] != 0 {
                fg_count += 1;
                if x < min_x { min_x = x; }
                if y < min_y { min_y = y; }
                if x > max_x { max_x = x; }
                if y > max_y { max_y = y; }
            }
        }
    }
    if fg_count < 32 {
        return Err("segmented foreground vehicle too small".to_string());
    }

    let tight_norm = [
        min_x as f32 / mask_w as f32,
        min_y as f32 / mask_h as f32,
        (max_x + 1) as f32 / mask_w as f32,
        (max_y + 1) as f32 / mask_h as f32,
    ];
    let bbox_1000 = [
        (tight_norm[0] * 1000.0).round() as u32,
        (tight_norm[1] * 1000.0).round() as u32,
        (tight_norm[2] * 1000.0).round() as u32,
        (tight_norm[3] * 1000.0).round() as u32,
    ];

    let total_px = (mask_w * mask_h).max(1) as f32;
    let coverage_bps = ((fg_count as f32 / total_px) * 10_000.0).round() as u32;
    let mask_b64 = base64::engine::general_purpose::STANDARD.encode(&mask);
    let (isolated_img, crop_px) = build_isolated_vehicle_crop(img, &mask, mask_w, mask_h, tight_norm);

    Ok(VehicleSegOutput {
        width: mask_w,
        height: mask_h,
        mask,
        mask_b64,
        bbox_norm: tight_norm,
        bbox_1000,
        class_name: best.class_name.to_string(),
        coverage_bps,
        isolated_img,
        crop_px,
    })
}

/// Generic YOLOv8 detection runner mapped back from crop coords into original photo `[0..1]` coords.
fn run_yolo_det(
    loaded: &LoadedOnnxModel,
    crop_img: &DynamicImage,
    crop_px: [u32; 4],
    orig_w: u32,
    orig_h: u32,
    num_classes: usize,
    min_conf_per_class: &[f32],
    nms_iou: f32,
) -> Result<Vec<RawBoxDet>, String> {
    let (chw, new_w, new_h, pad_x, pad_y) = letterbox_to_chw(crop_img, loaded.input_w, loaded.input_h);
    use tract_onnx::prelude::*;
    let input_tensor =
        tract_ndarray::Array4::from_shape_vec((1, 3, loaded.input_h as usize, loaded.input_w as usize), chw)
            .map_err(|e| format!("yolo det ndarray failed: {e}"))?
            .into_tensor();

    let outputs = loaded
        .model
        .run(tvec!(input_tensor.into()))
        .map_err(|e| format!("yolo det eval failed: {e}"))?;
    let det_arr = outputs[0]
        .to_plain_array_view::<f32>()
        .map_err(|e| format!("yolo det view failed: {e}"))?;
    let dims = det_arr.shape();
    if dims.len() != 3 {
        return Err(format!("unexpected yolo det dims: {dims:?}"));
    }
    let transposed = dims[1] > dims[2];
    let feat_dim = if transposed { dims[2] } else { dims[1] };
    let num_anchors = if transposed { dims[1] } else { dims[2] };
    if feat_dim < 4 + num_classes {
        return Err(format!("expected >={} features, got {feat_dim}", 4 + num_classes));
    }
    let val = |feat: usize, anchor: usize| -> f32 {
        if transposed { det_arr[[0, anchor, feat]] } else { det_arr[[0, feat, anchor]] }
    };

    let crop_w = (crop_px[2] - crop_px[0]).max(1) as f32;
    let crop_h = (crop_px[3] - crop_px[1]).max(1) as f32;
    let ow = orig_w.max(1) as f32;
    let oh = orig_h.max(1) as f32;

    let mut cands: Vec<RawBoxDet> = Vec::new();
    for a in 0..num_anchors {
        let mut best_c = 0usize;
        let mut best_s = 0.0f32;
        for c in 0..num_classes {
            let s = val(4 + c, a);
            if s > best_s {
                best_s = s;
                best_c = c;
            }
        }
        let thresh = min_conf_per_class.get(best_c).copied().unwrap_or(0.25);
        if best_s < thresh {
            continue;
        }
        let cx = val(0, a);
        let cy = val(1, a);
        let bw = val(2, a);
        let bh = val(3, a);

        // Normalize inside crop [0..1]
        let lx0 = ((cx - bw * 0.5 - pad_x as f32) / new_w as f32).clamp(0.0, 1.0);
        let ly0 = ((cy - bh * 0.5 - pad_y as f32) / new_h as f32).clamp(0.0, 1.0);
        let lx1 = ((cx + bw * 0.5 - pad_x as f32) / new_w as f32).clamp(0.0, 1.0);
        let ly1 = ((cy + bh * 0.5 - pad_y as f32) / new_h as f32).clamp(0.0, 1.0);
        if lx1 <= lx0 + 0.008 || ly1 <= ly0 + 0.008 {
            continue;
        }
        // Project back into original photo [0..1]
        let ox0 = ((crop_px[0] as f32 + lx0 * crop_w) / ow).clamp(0.0, 1.0);
        let oy0 = ((crop_px[1] as f32 + ly0 * crop_h) / oh).clamp(0.0, 1.0);
        let ox1 = ((crop_px[0] as f32 + lx1 * crop_w) / ow).clamp(0.0, 1.0);
        let oy1 = ((crop_px[1] as f32 + ly1 * crop_h) / oh).clamp(0.0, 1.0);

        cands.push(RawBoxDet {
            box_norm: [ox0, oy0, ox1, oy1],
            cls_id: best_c,
            conf: best_s,
        });
    }

    cands.sort_by(|a, b| b.conf.total_cmp(&a.conf));
    let mut kept: Vec<RawBoxDet> = Vec::new();
    for cand in cands {
        let suppressed = kept.iter().any(|k| {
            let iou = box_iou(k.box_norm, cand.box_norm);
            (k.cls_id == cand.cls_id && iou >= nms_iou) || iou >= 0.78
        });
        if !suppressed {
            kept.push(cand);
        }
    }
    Ok(kept)
}

fn fg_mask_overlap(mask: &[u8], mw: u32, mh: u32, b: [f32; 4]) -> (f32, bool) {
    let x0 = ((b[0] * mw as f32).floor() as i32).clamp(0, mw as i32 - 1) as usize;
    let y0 = ((b[1] * mh as f32).floor() as i32).clamp(0, mh as i32 - 1) as usize;
    let x1 = ((b[2] * mw as f32).ceil() as i32).clamp(x0 as i32 + 1, mw as i32) as usize;
    let y1 = ((b[3] * mh as f32).ceil() as i32).clamp(y0 as i32 + 1, mh as i32) as usize;
    let mut hit = 0u32;
    let mut tot = 0u32;
    for y in y0..y1 {
        for x in x0..x1 {
            tot += 1;
            if mask[y * mw as usize + x] != 0 {
                hit += 1;
            }
        }
    }
    let cx = (((b[0] + b[2]) * 0.5 * mw as f32).round() as i32).clamp(0, mw as i32 - 1) as usize;
    let cy = (((b[1] + b[3]) * 0.5 * mh as f32).round() as i32).clamp(0, mh as i32 - 1) as usize;
    let center_in = mask[cy * mw as usize + cx] != 0;
    (hit as f32 / tot.max(1) as f32, center_in)
}

/// Checks if a low-confidence candidate box sits predominantly on a blown-out glossy white specular highlight.
fn box_specular_glare_ratio(img: &DynamicImage, b: [f32; 4]) -> f32 {
    let (w, h) = img.dimensions();
    let x0 = ((b[0] * w as f32).floor() as u32).min(w.saturating_sub(1));
    let y0 = ((b[1] * h as f32).floor() as u32).min(h.saturating_sub(1));
    let x1 = ((b[2] * w as f32).ceil() as u32).clamp(x0 + 1, w);
    let y1 = ((b[3] * h as f32).ceil() as u32).clamp(y0 + 1, h);
    let step_x = ((x1 - x0) / 16).max(1);
    let step_y = ((y1 - y0) / 16).max(1);
    let mut glare = 0u32;
    let mut total = 0u32;
    let mut y = y0;
    while y < y1 {
        let mut x = x0;
        while x < x1 {
            let px = img.get_pixel(x, y);
            let r = px[0] as f32 / 255.0;
            let g = px[1] as f32 / 255.0;
            let bl = px[2] as f32 / 255.0;
            let lum = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
            let cmax = r.max(g).max(bl);
            let cmin = r.min(g).min(bl);
            let sat = if cmax > 0.001 { (cmax - cmin) / cmax } else { 0.0 };
            if lum > 0.85 && sat < 0.14 {
                glare += 1;
            }
            total += 1;
            x += step_x;
        }
        y += step_y;
    }
    glare as f32 / total.max(1) as f32
}

fn damage_class_to_label(cls_id: usize, conf: f32, area_frac: f32) -> (u8, &'static str) {
    match cls_id {
        0 => {
            if conf >= 0.72 || area_frac >= 0.06 {
                (2, "Sharp Crease / Buckle")
            } else {
                (1, "Panel Dent")
            }
        }
        1 => (0, "Light Scuff / Scratch"),
        2 => (3, "Cracked Plastic / Trim"),
        3 => (4, "Shattered Glass / Lamp"),
        4 => (4, "Shattered Glass / Lamp"),
        5 => (5, "Severe Structural Crush"),
        _ => (1, "Panel Dent"),
    }
}

fn fallback_panel_from_vehicle_coords(
    rel_cx: f32,
    rel_cy: f32,
    dmg_cls: usize,
    inferred_zone: &str,
) -> &'static str {
    if dmg_cls == 3 && rel_cy < 0.48 {
        return "GL-WIND";
    }
    match inferred_zone {
        "Rear" => {
            if dmg_cls == 4 {
                "RR-TAILLAMP"
            } else if rel_cy > 0.62 {
                "RR-BUMP"
            } else if rel_cx < 0.26 || rel_cx > 0.74 {
                "RR-QTR-REP"
            } else {
                "RR-TAILGATE"
            }
        }
        "LH Side" => {
            if rel_cy > 0.76 {
                "SD-SILL"
            } else if rel_cx < 0.28 {
                "FR-GUARD"
            } else if rel_cx < 0.52 {
                "SD-FDOOR-REP"
            } else if rel_cx < 0.75 {
                "SD-RDOOR-REP"
            } else {
                "RR-QTR-REP"
            }
        }
        "RH Side" => {
            if rel_cy > 0.76 {
                "SD-SILL"
            } else if rel_cx > 0.72 {
                "FR-GUARD"
            } else if rel_cx > 0.48 {
                "SD-FDOOR-REP"
            } else if rel_cx > 0.25 {
                "SD-RDOOR-REP"
            } else {
                "RR-QTR-REP"
            }
        }
        _ => {
            if dmg_cls == 4 {
                "FR-HEADL"
            } else if rel_cy > 0.60 {
                "FR-BUMP"
            } else if rel_cy < 0.36 && rel_cx > 0.22 && rel_cx < 0.78 {
                "FR-BONNET"
            } else if rel_cx < 0.26 || rel_cx > 0.74 {
                "FR-GUARD"
            } else {
                "FR-GRILLE"
            }
        }
    }
}

fn decode_data_url_image(data_url: &str) -> Result<DynamicImage, String> {
    let b64 = match data_url.split_once(',') {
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
        engine: "aeterna-yolov8-damage-panel-v5".to_string(),
        segmentation_engine: "yolov8n-seg-coco".to_string(),
        overall_damage_bps: 0,
        dominant_damage_type: String::new(),
        vehicle_class_guess: "sedan".to_string(),
        inferred_zone: "Front".to_string(),
        detected_panels: Vec::new(),
        neural_damage_boxes: Vec::new(),
        vehicle_mask_width: 0,
        vehicle_mask_height: 0,
        vehicle_mask_b64: None,
        exclusion_mask_b64: None,
        vehicle_bbox: None,
        vehicle_class: None,
        vehicle_coverage_bps: 0,
        segmentation_error: None,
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
pub fn analyze_damage_file(path: &Path, zone_hint: &str) -> VisionAnalysisResult {
    let img = match image::open(path) {
        Ok(i) => i,
        Err(err) => return empty_error(format!("image open failed: {err}")),
    };
    analyze_damage_dynamic_image(&img, zone_hint)
}

pub fn analyze_damage_dynamic_image(img: &DynamicImage, zone_hint: &str) -> VisionAnalysisResult {
    let (orig_w, orig_h) = img.dimensions();

    // ── STAGE 1 (FIRST!): Primary Foreground Vehicle Isolation (YOLOv8n-seg) ──
    // Eliminates trees, sky, road lines, buildings & adjacent parked cars BEFORE damage/panel models run.
    let seg_res = segment_foreground_vehicle(img);
    let (seg_opt, seg_err) = match seg_res {
        Ok(s) => (Some(s), None),
        Err(e) => (None, Some(e)),
    };

    let (work_img, crop_px, veh_bbox_norm) = if let Some(ref s) = seg_opt {
        (&s.isolated_img, s.crop_px, s.bbox_norm)
    } else {
        (img, [0, 0, orig_w, orig_h], [0.0, 0.0, 1.0, 1.0])
    };

    // ── STAGE 2: Trained 6-Class Car Damage Detector (on foreground-isolated target car ONLY!) ──
    let dmg_lock = DAMAGE_ENGINE.get_or_init(|| Mutex::new(load_damage_engine()));
    let raw_damage_dets = match dmg_lock.lock() {
        Ok(g) => match g.as_ref() {
            Ok(m) => match run_yolo_det(
                m,
                work_img,
                crop_px,
                orig_w,
                orig_h,
                6,
                &DAMAGE_CLASS_MIN_CONF,
                0.45,
            ) {
                Ok(v) => v,
                Err(e) => return empty_error(e),
            },
            Err(e) => return empty_error(e.clone()),
        },
        Err(_) => return empty_error("damage engine lock poisoned".to_string()),
    };

    // ── STAGE 3: Trained 21-Class Body-Panel & Wheel/Window/Plate Localizer ──
    let panel_lock = PANEL_ENGINE.get_or_init(|| Mutex::new(load_panel_engine()));
    let panel_min_conf = [0.22f32; 21];
    let raw_panel_dets: Vec<RawBoxDet> = match panel_lock.lock() {
        Ok(g) => match g.as_ref() {
            Ok(m) => run_yolo_det(m, work_img, crop_px, orig_w, orig_h, 21, &panel_min_conf, 0.45)
                .unwrap_or_default(),
            Err(_) => Vec::new(),
        },
        Err(_) => Vec::new(),
    };

    // Filter panels to target vehicle foreground mask (when active)
    let panel_dets: Vec<RawBoxDet> = raw_panel_dets
        .into_iter()
        .filter(|d| {
            if let Some(ref s) = seg_opt {
                let (ov, _) = fg_mask_overlap(&s.mask, s.width, s.height, d.box_norm);
                ov >= 0.30
            } else {
                true
            }
        })
        .collect();

    // Collect wheel/license-plate exclusion boxes & window boxes from Stage 3
    let excl_hard_boxes: Vec<[f32; 4]> = panel_dets
        .iter()
        .filter(|d| matches!(d.cls_id, 11 | 18 | 20) && d.conf >= 0.25)
        .map(|d| d.box_norm)
        .collect();
    let window_boxes: Vec<[f32; 4]> = panel_dets
        .iter()
        .filter(|d| matches!(d.cls_id, 2 | 6 | 15 | 16) && d.conf >= 0.25)
        .map(|d| d.box_norm)
        .collect();

    // Build neural exclusion mask aligned with fg_mask for Zig 0.15 3D-CV
    let exclusion_mask_b64 = if let Some(ref s) = seg_opt {
        let mw = s.width as usize;
        let mh = s.height as usize;
        let mut emask = vec![0u8; mw * mh];
        let mut paint_box = |b: [f32; 4], val: u8, pad: f32| {
            let x0 = (((b[0] - pad).clamp(0.0, 1.0) * mw as f32).floor() as usize).min(mw.saturating_sub(1));
            let y0 = (((b[1] - pad).clamp(0.0, 1.0) * mh as f32).floor() as usize).min(mh.saturating_sub(1));
            let x1 = (((b[2] + pad).clamp(0.0, 1.0) * mw as f32).ceil() as usize).min(mw);
            let y1 = (((b[3] + pad).clamp(0.0, 1.0) * mh as f32).ceil() as usize).min(mh);
            for y in y0..y1 {
                for x in x0..x1 {
                    if s.mask[y * mw + x] != 0 && (val == 1 || emask[y * mw + x] == 0) {
                        emask[y * mw + x] = val;
                    }
                }
            }
        };
        for &wb in &window_boxes {
            paint_box(wb, 2, 0.0);
        }
        for &hb in &excl_hard_boxes {
            paint_box(hb, 1, 0.01);
        }
        Some(base64::engine::general_purpose::STANDARD.encode(&emask))
    } else {
        None
    };

    // Filter Stage 2 damage detections strictly onto primary foreground vehicle & veto glare/wheels/intact glass
    let mut verified_dmg: Vec<RawBoxDet> = Vec::new();
    for det in raw_damage_dets {
        if let Some(ref s) = seg_opt {
            let (ov, center_in) = fg_mask_overlap(&s.mask, s.width, s.height, det.box_norm);
            if ov < 0.42 || (!center_in && ov < 0.60) {
                continue;
            }
        }
        // Reject wheel-rim/license-plate false scratches/dents (preserve tire_flat class=5)
        if det.cls_id != 5
            && excl_hard_boxes
                .iter()
                .any(|&eb| box_containment_ratio(det.box_norm, eb) > 0.62)
        {
            continue;
        }
        // Reject glossy sky/tree reflections on intact glass windows when NOT glass_shatter (class=3)
        if det.cls_id != 3
            && det.conf < 0.58
            && window_boxes
                .iter()
                .any(|&wb| box_containment_ratio(det.box_norm, wb) > 0.72)
        {
            continue;
        }
        // Specular blowout sanity check on low-confidence marginal boxes
        if det.conf < 0.44 && !matches!(det.cls_id, 3 | 4) {
            let glare_r = box_specular_glare_ratio(img, det.box_norm);
            if glare_r > 0.52 {
                continue;
            }
        }
        verified_dmg.push(det);
    }
    verified_dmg.truncate(10);

    // ── Infer exact Impact Zone (Front / Rear / LH Side / RH Side) from visible & damaged Stage 3 panels ──
    let mut front_vote = 0.0f32;
    let mut rear_vote = 0.0f32;
    let mut side_vote = 0.0f32;
    let mut front_x_sum = 0.0f32;
    let mut front_x_w = 0.0f32;
    let mut rear_x_sum = 0.0f32;
    let mut rear_x_w = 0.0f32;

    for p in &panel_dets {
        let dmg_hit_boost = if verified_dmg
            .iter()
            .any(|d| box_containment_ratio(d.box_norm, p.box_norm) >= 0.14 || box_iou(d.box_norm, p.box_norm) >= 0.08)
        {
            3.0
        } else {
            1.0
        };
        let w_v = p.conf * dmg_hit_boost;
        let pcx = (p.box_norm[0] + p.box_norm[2]) * 0.5;
        match p.cls_id {
            4 | 7 | 8 | 19 => {
                front_vote += w_v;
                front_x_sum += pcx * p.conf;
                front_x_w += p.conf;
            }
            12 => {
                front_vote += w_v * 0.85;
                front_x_sum += pcx * p.conf;
                front_x_w += p.conf;
            }
            6 => {
                front_vote += w_v * 0.45;
            }
            0 | 2 | 3 | 10 => {
                rear_vote += w_v;
                rear_x_sum += pcx * p.conf;
                rear_x_w += p.conf;
            }
            13 => {
                rear_vote += w_v * 0.85;
                rear_x_sum += pcx * p.conf;
                rear_x_w += p.conf;
            }
            1 | 5 | 9 | 17 => {
                side_vote += w_v * if matches!(p.cls_id, 1 | 5 | 17) { 0.90 } else { 0.50 };
                if matches!(p.cls_id, 5 | 9) {
                    front_x_sum += pcx * p.conf;
                    front_x_w += p.conf;
                } else if p.cls_id == 1 {
                    rear_x_sum += pcx * p.conf;
                    rear_x_w += p.conf;
                }
            }
            11 => {
                front_x_sum += pcx * p.conf;
                front_x_w += p.conf;
            }
            18 => {
                rear_x_sum += pcx * p.conf;
                rear_x_w += p.conf;
            }
            _ => {}
        }
    }

    let inferred_zone = if rear_vote > front_vote && rear_vote >= side_vote {
        "Rear"
    } else if side_vote > front_vote && side_vote > rear_vote {
        let fx = if front_x_w > 0.0 { front_x_sum / front_x_w } else { 0.35 };
        let rx = if rear_x_w > 0.0 { rear_x_sum / rear_x_w } else { 0.65 };
        if fx <= rx { "LH Side" } else { "RH Side" }
    } else {
        "Front"
    };

    // Honor explicit non-Auto zone hint only when Stage 3 had weak votes
    let hint_low = zone_hint.trim().to_ascii_lowercase();
    let effective_zone = if (front_vote + rear_vote + side_vote) < 0.8 && !hint_low.is_empty() && !hint_low.contains("auto") {
        if hint_low.contains("rear") {
            "Rear"
        } else if hint_low.contains("lh") {
            "LH Side"
        } else if hint_low.contains("rh") {
            "RH Side"
        } else {
            "Front"
        }
    } else {
        inferred_zone
    };

    // ── Map every verified Stage 2 damage box onto Stage 3 body panels (geometric intersection!) ──
    let mut panel_scores: HashMap<&'static str, (f32, u8, Option<[f32; 4]>, String)> = HashMap::new();
    let mut neural_boxes_out: Vec<NeuralDamageBox> = Vec::new();
    let veh_w = (veh_bbox_norm[2] - veh_bbox_norm[0]).max(0.05);
    let veh_h = (veh_bbox_norm[3] - veh_bbox_norm[1]).max(0.05);
    let mut dominant_dmg_type = "Light Scuff / Scratch".to_string();
    let mut best_dmg_rank = 0.0f32;
    let mut front_severe_hits = 0u32;

    for dmg in &verified_dmg {
        let area_frac = ((dmg.box_norm[2] - dmg.box_norm[0]) * (dmg.box_norm[3] - dmg.box_norm[1])) / (veh_w * veh_h);
        let (type_code, type_label) = damage_class_to_label(dmg.cls_id, dmg.conf, area_frac);
        let rank = dmg.conf * (0.7 + area_frac.sqrt().min(0.8));
        if rank > best_dmg_rank {
            best_dmg_rank = rank;
            dominant_dmg_type = type_label.to_string();
        }

        // Find all intersecting repairable Stage 3 panels
        let mut matched_panels: Vec<(&'static str, f32, [f32; 4])> = Vec::new();
        for p in &panel_dets {
            let Some(au_code) = panel_class_to_au_code(p.cls_id) else {
                continue;
            };
            // Hard class-to-panel physics alignment:
            if dmg.cls_id == 4 && !matches!(au_code, "FR-HEADL" | "RR-TAILLAMP") {
                continue;
            }
            if dmg.cls_id == 3 && !matches!(au_code, "GL-WIND" | "FR-HEADL" | "RR-TAILLAMP") {
                continue;
            }
            let contain = box_containment_ratio(dmg.box_norm, p.box_norm);
            let iou = box_iou(dmg.box_norm, p.box_norm);
            if contain >= 0.14 || iou >= 0.08 {
                let score = (dmg.conf * 0.72 + p.conf * 0.28) * (0.70 + 0.30 * contain.min(1.0));
                matched_panels.push((au_code, score, p.box_norm));
            }
        }
        matched_panels.sort_by(|a, b| b.1.total_cmp(&a.1));

        let primary_code: &'static str = if let Some(first) = matched_panels.first() {
            first.0
        } else {
            let dcx = ((dmg.box_norm[0] + dmg.box_norm[2]) * 0.5 - veh_bbox_norm[0]) / veh_w;
            let dcy = ((dmg.box_norm[1] + dmg.box_norm[3]) * 0.5 - veh_bbox_norm[1]) / veh_h;
            fallback_panel_from_vehicle_coords(dcx.clamp(0.0, 1.0), dcy.clamp(0.0, 1.0), dmg.cls_id, effective_zone)
        };

        if matched_panels.is_empty() {
            matched_panels.push((primary_code, dmg.conf * 0.88, dmg.box_norm));
        }

        // Keep top 2 strongly overlapping panels per damage box so a corner smash hitting bumper+guard catches both
        for &(au_code, pscore, pbox) in matched_panels.iter().take(2) {
            if au_code == "FR-BUMP" || au_code == "FR-GRILLE" || au_code == "FR-BONNET" {
                if matches!(dmg.cls_id, 0 | 2) && (dmg.conf >= 0.58 || area_frac >= 0.05) {
                    front_severe_hits += 1;
                }
            }
            let entry = panel_scores.entry(au_code).or_insert((0.0, type_code, Some(pbox), DAMAGE_CLASS_NAMES[dmg.cls_id].to_string()));
            if pscore > entry.0 {
                *entry = (pscore, type_code, Some(pbox), DAMAGE_CLASS_NAMES[dmg.cls_id].to_string());
            }
        }

        neural_boxes_out.push(NeuralDamageBox {
            x0: (dmg.box_norm[0] * 1000.0).round() as u32,
            y0: (dmg.box_norm[1] * 1000.0).round() as u32,
            x1: (dmg.box_norm[2] * 1000.0).round() as u32,
            y1: (dmg.box_norm[3] * 1000.0).round() as u32,
            damage_class: DAMAGE_CLASS_NAMES[dmg.cls_id].to_string(),
            damage_type_code: type_code,
            damage_type: type_label.to_string(),
            confidence_pct: (dmg.conf.clamp(0.0, 0.99) * 100.0).round() as u8,
            panel_code: Some(primary_code.to_string()),
        });
    }

    // Structural causal rule: severe front bumper + bonnet/grille crush triggers radiator support check
    if front_severe_hits >= 2 && !panel_scores.contains_key("FR-RADSUP") {
        let peak_f = panel_scores
            .get("FR-BUMP")
            .map(|x| x.0)
            .unwrap_or(0.60)
            .max(panel_scores.get("FR-BONNET").map(|x| x.0).unwrap_or(0.0));
        panel_scores.insert(
            "FR-RADSUP",
            ((peak_f * 0.85).clamp(0.50, 0.92), 5, None, "structural_core".to_string()),
        );
    }

    let mut detected_panels: Vec<DetectedPanel> = panel_scores
        .into_iter()
        .filter_map(|(code, (score, type_code, pbox, dmg_cls_str))| {
            let spec = panel_spec_by_code(code)?;
            let pct = (score.clamp(0.0, 0.99) * 100.0).round() as u8;
            let action = if matches!(type_code, 3 | 4 | 5) || pct >= 76 {
                "Replace + Paint"
            } else if pct >= 55 {
                "Panel Repair + Paint"
            } else {
                "Minor Repair / Blend"
            };
            Some(DetectedPanel {
                code: spec.code.to_string(),
                name: spec.name.to_string(),
                zone: spec.zone.to_string(),
                part_keyword: spec.part_keyword.to_string(),
                confidence_pct: pct,
                action: action.to_string(),
                spatial_crop: format!("YOLO-Damage:{dmg_cls_str}"),
                bbox: pbox.map(|b| [
                    (b[0] * 1000.0).round() as u32,
                    (b[1] * 1000.0).round() as u32,
                    (b[2] * 1000.0).round() as u32,
                    (b[3] * 1000.0).round() as u32,
                ]),
            })
        })
        .collect();
    detected_panels.sort_by(|a, b| b.confidence_pct.cmp(&a.confidence_pct));
    detected_panels.truncate(8);

    // ── Calibrated Overall Damage Score (0..9900 bps) ──
    let overall_damage_bps = if verified_dmg.is_empty() {
        0u32
    } else {
        let max_conf = verified_dmg.iter().map(|d| d.conf).fold(0.0f32, f32::max);
        let multi_bonus = ((verified_dmg.len().saturating_sub(1)) as f32 * 0.07).min(0.22);
        let severity_bonus = if verified_dmg.iter().any(|d| matches!(d.cls_id, 3 | 4 | 5)) {
            0.08
        } else {
            0.0
        };
        (((max_conf + multi_bonus + severity_bonus).clamp(0.0, 0.99)) * 10_000.0).round() as u32
    };

    // Vehicle class guess from COCO label + aspect ratio
    let vehicle_class_guess = if let Some(ref s) = seg_opt {
        if s.class_name == "truck" {
            "ute".to_string()
        } else {
            let aspect = (s.bbox_norm[3] - s.bbox_norm[1]) / (s.bbox_norm[2] - s.bbox_norm[0]).max(0.05);
            if aspect > 0.72 { "suv".to_string() } else { "sedan".to_string() }
        }
    } else {
        "sedan".to_string()
    };

    let (mw, mh, mask_b64, vbbox, vcls, vcov) = if let Some(s) = seg_opt {
        (s.width, s.height, Some(s.mask_b64), Some(s.bbox_1000), Some(s.class_name), s.coverage_bps)
    } else {
        (0, 0, None, None, None, 0)
    };

    VisionAnalysisResult {
        ok: true,
        engine: "aeterna-yolov8-damage-panel-v5".to_string(),
        segmentation_engine: "yolov8n-seg-coco".to_string(),
        overall_damage_bps,
        dominant_damage_type: dominant_dmg_type,
        vehicle_class_guess,
        inferred_zone: effective_zone.to_string(),
        detected_panels,
        neural_damage_boxes: neural_boxes_out,
        vehicle_mask_width: mw,
        vehicle_mask_height: mh,
        vehicle_mask_b64: mask_b64,
        exclusion_mask_b64,
        vehicle_bbox: vbbox,
        vehicle_class: vcls,
        vehicle_coverage_bps: vcov,
        segmentation_error: seg_err,
        error: None,
    }
}
