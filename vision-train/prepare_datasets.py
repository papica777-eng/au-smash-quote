#!/usr/bin/env python3
"""
AutoQuote AU — Production Dataset Preparation & Foreground Car Isolation Pipeline

Downloads and prepares strictly leak-free datasets for training and blind evaluation:
  1. Panel Localizer (`training_data/panels_ds`):
     - Source: `kadireks/cardamagepanel-originals` (train=415, val=103; test=47 HELD OUT)
     - 21 vehicle body parts + wheels + windows + license plate
     - Generates BOTH original and YOLOv8n-seg Foreground-Isolated neutral-bg copies
  2. Collision Damage Detector (`training_data/damage_ds`):
     - Positives: `shawnmichael/CarDD` (train=2816, val=810; test=374 HELD OUT)
       6 physical classes: 0=dent, 1=scratch, 2=crack, 3=glass_shatter, 4=lamp_broken, 5=tire_flat
     - Hard Negatives (ZERO damage labels):
       - Clean intact glossy/reflective cars from `tanganke/stanford_cars` train shard (~900 cars)
       - Synthetic clearcoat glare, sunlight flare, fluorescent strip & tree-shadow reflection
         augmentations on clean intact cars (~350 hard-negative glare cars)
     - Applies YOLOv8n-seg foreground car isolation (background -> neutral grey [114,114,114])
       and filters out any stray boxes outside the primary vehicle silhouette so the model
       focuses 100% on the target car without background or neighboring cars.
  3. Held-Out Blind Benchmark Corpus (`tests/benchmark_corpus`):
     - `crashed_images` + `crashed_labels`: 47 held-out panel-annotated test crashes
     - `cardd_test_images` + `cardd_test_labels`: 120 held-out CarDD damage-annotated test crashes
     - `intact_controls`: 80 held-out intact glossy/reflective cars (Stanford Cars TEST split +
       20 synthetic extreme-glare/reflection stress variants)
"""

from __future__ import annotations

import io
import json
import math
import os
import random
import shutil
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Optional

import cv2
import numpy as np
import onnxruntime as ort
import pyarrow.parquet as pq
from huggingface_hub import hf_hub_download, snapshot_download
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
TRAIN_DATA = ROOT / "training_data"
RAW_DIR = TRAIN_DATA / "raw"
PANELS_DS = TRAIN_DATA / "panels_ds"
DAMAGE_DS = TRAIN_DATA / "damage_ds"
BENCH_DIR = ROOT / "tests" / "benchmark_corpus"

YOLO_SEG_CACHE = Path(os.environ.get("LOCALAPPDATA", "")) / "AutoQuoteAU" / "models" / "yolov8n-seg" / "yolov8n-seg.onnx"

RNG = random.Random(20261211)
NP_RNG = np.random.default_rng(20261211)

PANEL_NAMES = [
    "back-bumper",
    "back-door",
    "back-windshield",
    "tail-light",
    "front-bumper",
    "front-door",
    "windshield",
    "headlight",
    "hood",
    "mirror",
    "trunk",
    "front-wheel",
    "fender",
    "quarter-panel",
    "roof",
    "front-window",
    "back-window",
    "rocker-panel",
    "back-wheel",
    "grille",
    "license-plate",
]

DAMAGE_NAMES = [
    "dent",
    "scratch",
    "crack",
    "glass_shatter",
    "lamp_broken",
    "tire_flat",
]


class VehicleSegmenter:
    """YOLOv8n-seg primary foreground vehicle isolator (mirrors vision.rs bit-for-bit)."""

    def __init__(self, onnx_path: Path):
        if not onnx_path.exists():
            onnx_path.parent.mkdir(parents=True, exist_ok=True)
            downloaded = hf_hub_download(
                repo_id="unileon-robotics/YOLO8-ONNX",
                filename="yolov8n-seg.onnx",
                repo_type="model",
            )
            shutil.copy2(downloaded, onnx_path)
        providers = ["CUDAExecutionProvider", "CPUExecutionProvider"]
        avail = ort.get_available_providers()
        use_providers = [p for p in providers if p in avail] or ["CPUExecutionProvider"]
        self.sess = ort.InferenceSession(str(onnx_path), providers=use_providers)
        self.in_name = self.sess.get_inputs()[0].name
        shape = self.sess.get_inputs()[0].shape
        self.in_h = int(shape[2]) if isinstance(shape[2], int) else 640
        self.in_w = int(shape[3]) if isinstance(shape[3], int) else 640
        print(f"[SEG] Loaded YOLOv8n-seg ({self.in_w}x{self.in_h}) via {self.sess.get_providers()[0]}")

    def segment_primary_vehicle(
        self, bgr: np.ndarray
    ) -> Optional[tuple[np.ndarray, tuple[int, int, int, int]]]:
        """
        Returns `(binary_mask_uint8_HxW, (x0, y0, x1, y1))` for ONLY the primary foreground
        vehicle, with background vehicles subtracted and interior holes filled.
        Returns None if image is an extreme close-up with no full COCO vehicle silhouette.
        """
        orig_h, orig_w = bgr.shape[:2]
        if orig_h < 16 or orig_w < 16:
            return None

        scale = min(self.in_w / orig_w, self.in_h / orig_h)
        new_w = max(1, min(self.in_w, int(round(orig_w * scale))))
        new_h = max(1, min(self.in_h, int(round(orig_h * scale))))
        pad_x = (self.in_w - new_w) // 2
        pad_y = (self.in_h - new_h) // 2

        resized = cv2.resize(bgr, (new_w, new_h), interpolation=cv2.INTER_LINEAR)
        rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB)
        canvas = np.full((self.in_h, self.in_w, 3), 114, dtype=np.uint8)
        canvas[pad_y : pad_y + new_h, pad_x : pad_x + new_w] = rgb
        inp = (canvas.astype(np.float32) / 255.0).transpose(2, 0, 1)[None, ...]

        outputs = self.sess.run(None, {self.in_name: inp})
        det = outputs[0][0]  # [116, 8400] or [8400, 116]
        if det.shape[0] < det.shape[1]:
            det = det.T  # [N, 116]
        proto = outputs[1][0]  # [32, ph, pw]
        ph, pw = proto.shape[1], proto.shape[2]

        # COCO vehicle classes: 2=car, 5=bus, 7=truck
        veh_scores = det[:, [4 + 2, 4 + 5, 4 + 7]]
        best_conf = veh_scores.max(axis=1)
        keep_idx = np.where(best_conf >= 0.22)[0]
        if len(keep_idx) == 0:
            return None

        cands = []
        for idx in keep_idx:
            cx, cy, bw, bh = det[idx, :4]
            nx0 = float(np.clip((cx - bw * 0.5 - pad_x) / new_w, 0.0, 1.0))
            ny0 = float(np.clip((cy - bh * 0.5 - pad_y) / new_h, 0.0, 1.0))
            nx1 = float(np.clip((cx + bw * 0.5 - pad_x) / new_w, 0.0, 1.0))
            ny1 = float(np.clip((cy + bh * 0.5 - pad_y) / new_h, 0.0, 1.0))
            if nx1 <= nx0 + 0.03 or ny1 <= ny0 + 0.03:
                continue
            cands.append((float(best_conf[idx]), (nx0, ny0, nx1, ny1), det[idx, 84:116]))

        if not cands:
            return None

        cands.sort(key=lambda x: x[0], reverse=True)
        kept = []
        for conf, box, coeff in cands:
            ok = True
            for _, kbox, _ in kept:
                ix0, iy0 = max(box[0], kbox[0]), max(box[1], kbox[1])
                ix1, iy1 = min(box[2], kbox[2]), min(box[3], kbox[3])
                inter = max(0.0, ix1 - ix0) * max(0.0, iy1 - iy0)
                ua = (box[2] - box[0]) * (box[3] - box[1])
                ub = (kbox[2] - kbox[0]) * (kbox[3] - kbox[1])
                if inter / max(1e-6, ua + ub - inter) >= 0.45:
                    ok = False
                    break
            if ok:
                kept.append((conf, box, coeff))

        def primary_score(item):
            conf, b, _ = item
            area = (b[2] - b[0]) * (b[3] - b[1])
            icx = (b[0] + b[2]) * 0.5
            icy = (b[1] + b[3]) * 0.5
            dist = math.hypot(icx - 0.5, icy - 0.52)
            return area * max(0.10, 1.35 - dist) * (0.60 + 0.40 * conf)

        kept.sort(key=primary_score, reverse=True)
        best_conf, best_box, best_coeff = kept[0]
        area_frac = (best_box[2] - best_box[0]) * (best_box[3] - best_box[1])
        if area_frac < 0.04:
            return None

        def render_mask(box, coeff) -> np.ndarray:
            logits = np.tensordot(coeff, proto, axes=(0, 0))  # [ph, pw]
            # Crop proto to unpadded region then resize to orig_w x orig_h
            px0 = int(round(pad_x * pw / self.in_w))
            py0 = int(round(pad_y * ph / self.in_h))
            px1 = max(px0 + 1, int(round((pad_x + new_w) * pw / self.in_w)))
            py1 = max(py0 + 1, int(round((pad_y + new_h) * ph / self.in_h)))
            sub = logits[py0:py1, px0:px1]
            full_logits = cv2.resize(sub, (orig_w, orig_h), interpolation=cv2.INTER_LINEAR)
            m = (full_logits >= -0.15).astype(np.uint8)  # sigmoid >= ~0.46
            bx0 = max(0, int(math.floor(box[0] * orig_w)))
            by0 = max(0, int(math.floor(box[1] * orig_h)))
            bx1 = min(orig_w, int(math.ceil(box[2] * orig_w)))
            by1 = min(orig_h, int(math.ceil(box[3] * orig_h)))
            clipped = np.zeros_like(m)
            clipped[by0:by1, bx0:bx1] = m[by0:by1, bx0:bx1]
            return clipped

        primary_mask = render_mask(best_box, best_coeff)

        # Keep largest connected component + close small interior holes (dark glass/grille)
        num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(primary_mask, connectivity=8)
        if num_labels > 1:
            largest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
            primary_mask = (labels == largest).astype(np.uint8)

        k_close = max(5, int(round(min(orig_w, orig_h) * 0.018)) | 1)
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k_close, k_close))
        primary_mask = cv2.morphologyEx(primary_mask, cv2.MORPH_CLOSE, kernel)

        # Fill interior holes cleanly
        contours, _ = cv2.findContours(primary_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if contours:
            primary_mask = np.zeros_like(primary_mask)
            cv2.drawContours(primary_mask, contours, -1, 1, thickness=cv2.FILLED)

        ys, xs = np.where(primary_mask > 0)
        if len(xs) < 64:
            return None
        bbox = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
        return primary_mask, bbox


def isolate_vehicle_crop(
    bgr: np.ndarray,
    mask: np.ndarray,
    bbox: tuple[int, int, int, int],
    pad_ratio: float = 0.04,
) -> tuple[np.ndarray, tuple[int, int, int, int]]:
    """
    Neutralizes everything outside the primary vehicle mask to studio grey [114, 114, 114]
    (with soft 2px anti-aliased edge) and crops tightly around the target vehicle.
    """
    h, w = bgr.shape[:2]
    x0, y0, x1, y1 = bbox
    bw, bh = x1 - x0, y1 - y0
    px = int(round(bw * pad_ratio))
    py = int(round(bh * pad_ratio))
    cx0 = max(0, x0 - px)
    cy0 = max(0, y0 - py)
    cx1 = min(w, x1 + px)
    cy1 = min(h, y1 + py)

    # Dilate mask slightly (3px) so painted panel edges are never clipped away
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    mask_dil = cv2.dilate(mask, k, iterations=1)
    bg = np.full_like(bgr, 114)
    isolated = np.where(mask_dil[:, :, None] > 0, bgr, bg)
    crop = isolated[cy0:cy1, cx0:cx1].copy()
    return crop, (cx0, cy0, cx1, cy1)


def remap_yolo_boxes_to_crop(
    boxes: list[tuple[int, float, float, float, float]],
    orig_w: int,
    orig_h: int,
    crop_box: tuple[int, int, int, int],
    mask: Optional[np.ndarray] = None,
    min_mask_overlap: float = 0.25,
) -> list[tuple[int, float, float, float, float]]:
    """Remaps normalized YOLO xywh boxes into tight vehicle crop & drops off-car boxes."""
    cx0, cy0, cx1, cy1 = crop_box
    cw = max(1, cx1 - cx0)
    ch = max(1, cy1 - cy0)
    out = []
    for cls_id, xc, yc, bw, bh in boxes:
        ax0 = (xc - bw * 0.5) * orig_w
        ay0 = (yc - bh * 0.5) * orig_h
        ax1 = (xc + bw * 0.5) * orig_w
        ay1 = (yc + bh * 0.5) * orig_h

        # Verify box belongs to the primary foreground vehicle (if mask given)
        if mask is not None:
            ix0 = max(0, int(math.floor(ax0)))
            iy0 = max(0, int(math.floor(ay0)))
            ix1 = min(orig_w, int(math.ceil(ax1)))
            iy1 = min(orig_h, int(math.ceil(ay1)))
            if ix1 <= ix0 or iy1 <= iy0:
                continue
            sub_m = mask[iy0:iy1, ix0:ix1]
            if float(sub_m.mean()) < min_mask_overlap:
                continue

        nx0 = max(0.0, min(float(cw), ax0 - cx0))
        ny0 = max(0.0, min(float(ch), ay0 - cy0))
        nx1 = max(0.0, min(float(cw), ax1 - cx0))
        ny1 = max(0.0, min(float(ch), ay1 - cy0))
        nbw = (nx1 - nx0) / cw
        nbh = (ny1 - ny0) / ch
        if nbw < 0.008 or nbh < 0.008:
            continue
        nxc = (nx0 + nx1) * 0.5 / cw
        nyc = (ny0 + ny1) * 0.5 / ch
        out.append((cls_id, nxc, nyc, nbw, nbh))
    return out


def parse_yolo_txt_as_boxes(
    lbl_path: Path, class_offset: int = 0, max_class_id: int = 99
) -> list[tuple[int, float, float, float, float]]:
    """Parses either YOLO xywh box lines OR YOLO polygon segmentation lines into xywh boxes."""
    if not lbl_path.exists():
        return []
    boxes = []
    for raw in lbl_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        parts = raw.strip().split()
        if len(parts) < 5:
            continue
        cls_id = int(float(parts[0])) + class_offset
        if cls_id < 0 or cls_id > max_class_id:
            continue
        vals = [float(v) for v in parts[1:]]
        if len(vals) == 4:
            xc, yc, bw, bh = vals
        else:
            xs = vals[0::2]
            ys = vals[1::2]
            x0, x1 = max(0.0, min(xs)), min(1.0, max(xs))
            y0, y1 = max(0.0, min(ys)), min(1.0, max(ys))
            bw, bh = x1 - x0, y1 - y0
            xc, yc = (x0 + x1) * 0.5, (y0 + y1) * 0.5
        if bw > 0.005 and bh > 0.005:
            boxes.append((cls_id, xc, yc, bw, bh))
    return boxes


def write_yolo_boxes(lbl_path: Path, boxes: list[tuple[int, float, float, float, float]]) -> None:
    lbl_path.parent.mkdir(parents=True, exist_ok=True)
    lines = [f"{c} {x:.6f} {y:.6f} {w:.6f} {h:.6f}" for c, x, y, w, h in boxes]
    lbl_path.write_text("\n".join(lines), encoding="utf-8")


def synthesize_glossy_reflection_hard_negative(bgr: np.ndarray, mask: Optional[np.ndarray]) -> np.ndarray:
    """
    Applies physically realistic glossy clearcoat reflections, overhead fluorescent light bars,
    sun glare blooms, and soft tree/sky horizon bands onto an INTACT car so the model learns
    with near-zero false positives that reflections are NOT dents or scratches.
    """
    out = bgr.astype(np.float32)
    h, w = out.shape[:2]
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    car_m = mask.astype(np.float32) if mask is not None else np.ones((h, w), dtype=np.float32)

    mode = int(NP_RNG.integers(0, 4))
    if mode in (0, 3):
        # Diagonal / curved glossy showroom light bar reflection
        cx = float(NP_RNG.uniform(0.25, 0.75)) * w
        cy = float(NP_RNG.uniform(0.25, 0.72)) * h
        angle = float(NP_RNG.uniform(-0.65, 0.65))
        dx = (xs - cx) * math.cos(angle) + (ys - cy) * math.sin(angle)
        dy = -(xs - cx) * math.sin(angle) + (ys - cy) * math.cos(angle)
        sx = float(NP_RNG.uniform(0.08, 0.24)) * w
        sy = float(NP_RNG.uniform(0.018, 0.055)) * h
        streak = np.exp(-0.5 * ((dx / sx) ** 2 + (dy / sy) ** 2))
        strength = float(NP_RNG.uniform(90.0, 195.0))
        tint = np.array([1.0, 0.99, 0.96], dtype=np.float32)  # BGR slightly warm/white
        out += (streak * car_m * strength)[:, :, None] * tint

    if mode in (1, 3):
        # Smooth sky-horizon / tree-silhouette clearcoat band across door/bonnet
        y_band = float(NP_RNG.uniform(0.35, 0.68)) * h
        wave = np.sin(xs / max(12.0, w * 0.14) + float(NP_RNG.uniform(0, 6.28))) * (h * 0.03)
        dist_y = (ys - (y_band + wave)) / max(6.0, h * 0.06)
        refl = np.tanh(dist_y) * 0.5 + 0.5  # 0 above (bright sky), 1 below (darker ground)
        delta = (0.5 - refl) * float(NP_RNG.uniform(35.0, 75.0))
        out += (delta * car_m)[:, :, None] * np.array([1.08, 1.02, 0.92], dtype=np.float32)

    if mode == 2:
        # Intense circular sunlight specular starburst / lens bloom on fender/bonnet
        cx = float(NP_RNG.uniform(0.22, 0.78)) * w
        cy = float(NP_RNG.uniform(0.24, 0.68)) * h
        r = np.hypot(xs - cx, ys - cy)
        sigma = float(NP_RNG.uniform(0.04, 0.12)) * min(w, h)
        bloom = np.exp(-0.5 * (r / sigma) ** 2) * float(NP_RNG.uniform(130.0, 220.0))
        halo = np.exp(-0.5 * (r / (sigma * 2.8)) ** 2) * float(NP_RNG.uniform(35.0, 70.0))
        out += ((bloom + halo) * car_m)[:, :, None]

    return np.clip(out, 0, 255).astype(np.uint8)


def download_datasets() -> tuple[Path, Path, Path, Path]:
    RAW_DIR.mkdir(parents=True, exist_ok=True)

    print("[1/4] Downloading kadireks/cardamagepanel-originals (163 MB)...")
    panels_raw = RAW_DIR / "cardamagepanel"
    snapshot_download(
        repo_id="kadireks/cardamagepanel-originals",
        repo_type="dataset",
        local_dir=str(panels_raw),
        allow_patterns=["images/*", "labels/*", "data.yaml"],
    )

    print("[2/4] Downloading shawnmichael/CarDD (images + labels + COCO json)...")
    cardd_raw = RAW_DIR / "cardd"
    snapshot_download(
        repo_id="shawnmichael/CarDD",
        repo_type="dataset",
        local_dir=str(cardd_raw),
        allow_patterns=["images/*", "labels/*", "annotations/instances_*.json"],
    )

    print("[3/4] Downloading Stanford Cars intact train + test shards (1 shard each)...")
    sc_train = Path(
        hf_hub_download(
            repo_id="tanganke/stanford_cars",
            filename="data/train-00000-of-00002.parquet",
            repo_type="dataset",
            local_dir=str(RAW_DIR / "stanford_cars"),
        )
    )
    sc_test = Path(
        hf_hub_download(
            repo_id="tanganke/stanford_cars",
            filename="data/test-00000-of-00002.parquet",
            repo_type="dataset",
            local_dir=str(RAW_DIR / "stanford_cars"),
        )
    )
    return panels_raw, cardd_raw, sc_train, sc_test


def prepare_panels_dataset(panels_raw: Path, seg: VehicleSegmenter) -> None:
    print("[PANELS] Preparing 21-class vehicle body-panel localizer dataset (train + val ONLY)...")
    for split in ("train", "val"):
        (PANELS_DS / "images" / split).mkdir(parents=True, exist_ok=True)
        (PANELS_DS / "labels" / split).mkdir(parents=True, exist_ok=True)

    counts = {"train": 0, "val": 0, "isolated": 0}
    for split in ("train", "val"):
        img_dir = panels_raw / "images" / split
        lbl_dir = panels_raw / "labels" / split
        for img_path in sorted(img_dir.glob("*")):
            if img_path.suffix.lower() not in (".jpg", ".jpeg", ".png", ".webp"):
                continue
            stem = img_path.stem
            lbl_path = lbl_dir / f"{stem}.txt"
            boxes = parse_yolo_txt_as_boxes(lbl_path)
            if not boxes:
                continue

            bgr = cv2.imread(str(img_path))
            if bgr is None:
                continue
            h, w = bgr.shape[:2]

            # 1. Save full-scene image
            out_img = PANELS_DS / "images" / split / f"{stem}.jpg"
            out_lbl = PANELS_DS / "labels" / split / f"{stem}.txt"
            cv2.imwrite(str(out_img), bgr, [cv2.IMWRITE_JPEG_QUALITY, 92])
            write_yolo_boxes(out_lbl, boxes)
            counts[split] += 1

            # 2. Save foreground-isolated primary vehicle copy (background neutralized -> [114,114,114])
            seg_res = seg.segment_primary_vehicle(bgr)
            if seg_res is not None:
                mask, bbox = seg_res
                crop, crop_box = isolate_vehicle_crop(bgr, mask, bbox, pad_ratio=0.05)
                remapped = remap_yolo_boxes_to_crop(boxes, w, h, crop_box, mask=mask, min_mask_overlap=0.20)
                if remapped:
                    cv2.imwrite(
                        str(PANELS_DS / "images" / split / f"{stem}_iso.jpg"),
                        crop,
                        [cv2.IMWRITE_JPEG_QUALITY, 92],
                    )
                    write_yolo_boxes(PANELS_DS / "labels" / split / f"{stem}_iso.txt", remapped)
                    counts[split] += 1
                    counts["isolated"] += 1

    yaml_text = (
        f"path: {PANELS_DS.as_posix()}\n"
        "train: images/train\n"
        "val: images/val\n"
        f"nc: {len(PANEL_NAMES)}\n"
        "names:\n"
        + "".join(f"  {i}: {name}\n" for i, name in enumerate(PANEL_NAMES))
    )
    (PANELS_DS / "data.yaml").write_text(yaml_text, encoding="utf-8")
    print(f"[PANELS] Ready: train={counts['train']} val={counts['val']} (incl. {counts['isolated']} car-isolated)")


def prepare_damage_dataset(cardd_raw: Path, sc_train_pq: Path, seg: VehicleSegmenter) -> None:
    print("[DAMAGE] Preparing 6-class CarDD + Glossy Intact Hard-Negative dataset (train + val ONLY)...")
    for split in ("train", "val"):
        (DAMAGE_DS / "images" / split).mkdir(parents=True, exist_ok=True)
        (DAMAGE_DS / "labels" / split).mkdir(parents=True, exist_ok=True)

    # 1. Positives from CarDD (train=2816, val=810; test=374 strictly HELD OUT)
    pos_counts = {"train": 0, "val": 0, "iso_train": 0, "iso_val": 0}
    for split in ("train", "val"):
        img_dir = cardd_raw / "images" / split
        lbl_dir = cardd_raw / "labels" / split
        imgs = sorted(p for p in img_dir.glob("*") if p.suffix.lower() in (".jpg", ".jpeg", ".png"))
        for idx, img_path in enumerate(imgs):
            stem = img_path.stem
            # shawnmichael/CarDD labels are 1-indexed (1..6); map cleanly to 0..5
            boxes = parse_yolo_txt_as_boxes(lbl_dir / f"{stem}.txt", class_offset=-1, max_class_id=5)
            if not boxes:
                continue
            bgr = cv2.imread(str(img_path))
            if bgr is None:
                continue
            h, w = bgr.shape[:2]

            # Save original (supports close-ups & full-context)
            # Resize huge >1280px images to max 1024px to speed up training I/O cleanly
            max_side = max(w, h)
            if max_side > 1024:
                sc = 1024.0 / max_side
                bgr_save = cv2.resize(bgr, (int(round(w * sc)), int(round(h * sc))), interpolation=cv2.INTER_AREA)
            else:
                bgr_save = bgr

            cv2.imwrite(
                str(DAMAGE_DS / "images" / split / f"cardd_{stem}.jpg"),
                bgr_save,
                [cv2.IMWRITE_JPEG_QUALITY, 90],
            )
            write_yolo_boxes(DAMAGE_DS / "labels" / split / f"cardd_{stem}.txt", boxes)
            pos_counts[split] += 1

            # Also produce foreground-isolated car version (neutral studio grey bg!)
            # For train: generate for 70% of photos; for val: 100% so val tracks isolated performance!
            if split == "val" or (idx % 10) < 7:
                seg_res = seg.segment_primary_vehicle(bgr)
                if seg_res is not None:
                    mask, bbox = seg_res
                    crop, crop_box = isolate_vehicle_crop(bgr, mask, bbox, pad_ratio=0.04)
                    remapped = remap_yolo_boxes_to_crop(
                        boxes, w, h, crop_box, mask=mask, min_mask_overlap=0.22
                    )
                    if remapped:
                        ch, cw = crop.shape[:2]
                        if max(cw, ch) > 1024:
                            sc2 = 1024.0 / max(cw, ch)
                            crop = cv2.resize(
                                crop,
                                (int(round(cw * sc2)), int(round(ch * sc2))),
                                interpolation=cv2.INTER_AREA,
                            )
                        cv2.imwrite(
                            str(DAMAGE_DS / "images" / split / f"cardd_{stem}_iso.jpg"),
                            crop,
                            [cv2.IMWRITE_JPEG_QUALITY, 90],
                        )
                        write_yolo_boxes(
                            DAMAGE_DS / "labels" / split / f"cardd_{stem}_iso.txt", remapped
                        )
                        pos_counts[f"iso_{split}"] += 1

            if (idx + 1) % 500 == 0:
                print(f"  [CarDD {split}] processed {idx + 1}/{len(imgs)}...")

    # 2. Intact Glossy/Reflective Hard Negatives from Stanford Cars TRAIN shard (EMPTY label files!)
    print("[DAMAGE] Extracting clean intact & glossy reflection hard negatives from Stanford Cars train...")
    table = pq.read_table(sc_train_pq, columns=["image"])
    total_rows = table.num_rows
    indices = list(range(total_rows))
    RNG.shuffle(indices)

    neg_train_target = 900
    neg_val_target = 220
    neg_glare_target = 350
    neg_saved_train = 0
    neg_saved_val = 0
    neg_glare_saved = 0

    for row_i in indices:
        if neg_saved_train >= neg_train_target and neg_saved_val >= neg_val_target:
            break
        item = table["image"][row_i].as_py()
        raw_bytes = item["bytes"] if isinstance(item, dict) else item
        arr = np.frombuffer(raw_bytes, dtype=np.uint8)
        bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if bgr is None or min(bgr.shape[:2]) < 160:
            continue

        seg_res = seg.segment_primary_vehicle(bgr)
        if seg_res is None:
            continue
        mask, bbox = seg_res
        crop, _ = isolate_vehicle_crop(bgr, mask, bbox, pad_ratio=0.05)

        split = "train" if neg_saved_train < neg_train_target else "val"
        tag = f"intact_sc_{row_i:05d}"

        # Save BOTH isolated intact car (50%) and full-background intact car (50%)
        use_iso = (row_i % 2 == 0)
        img_out = crop if use_iso else bgr
        if max(img_out.shape[:2]) > 960:
            sc = 960.0 / max(img_out.shape[:2])
            img_out = cv2.resize(
                img_out,
                (int(round(img_out.shape[1] * sc)), int(round(img_out.shape[0] * sc))),
                interpolation=cv2.INTER_AREA,
            )
        cv2.imwrite(
            str(DAMAGE_DS / "images" / split / f"{tag}.jpg"),
            img_out,
            [cv2.IMWRITE_JPEG_QUALITY, 90],
        )
        write_yolo_boxes(DAMAGE_DS / "labels" / split / f"{tag}.txt", [])

        if split == "train":
            neg_saved_train += 1
            # Synthesize heavy glossy glare / reflection hard-negative twin on intact car
            if neg_glare_saved < neg_glare_target:
                glare_img = synthesize_glossy_reflection_hard_negative(crop, None)
                cv2.imwrite(
                    str(DAMAGE_DS / "images" / "train" / f"{tag}_glare.jpg"),
                    glare_img,
                    [cv2.IMWRITE_JPEG_QUALITY, 90],
                )
                write_yolo_boxes(DAMAGE_DS / "labels" / "train" / f"{tag}_glare.txt", [])
                neg_glare_saved += 1
        else:
            neg_saved_val += 1

    yaml_text = (
        f"path: {DAMAGE_DS.as_posix()}\n"
        "train: images/train\n"
        "val: images/val\n"
        f"nc: {len(DAMAGE_NAMES)}\n"
        "names:\n"
        + "".join(f"  {i}: {name}\n" for i, name in enumerate(DAMAGE_NAMES))
    )
    (DAMAGE_DS / "data.yaml").write_text(yaml_text, encoding="utf-8")
    print(
        f"[DAMAGE] Ready: pos_train={pos_counts['train']} (+{pos_counts['iso_train']} iso), "
        f"pos_val={pos_counts['val']} (+{pos_counts['iso_val']} iso), "
        f"neg_train={neg_saved_train} (+{neg_glare_saved} synthetic glare), neg_val={neg_saved_val}"
    )


def prepare_held_out_benchmark(
    panels_raw: Path, cardd_raw: Path, sc_test_pq: Path, seg: VehicleSegmenter
) -> None:
    print("[BENCH] Preparing strictly HELD-OUT blind benchmark corpus (zero training leakage)...")
    crash_img_dir = BENCH_DIR / "crashed_images"
    crash_lbl_dir = BENCH_DIR / "crashed_labels"
    cardd_test_img_dir = BENCH_DIR / "cardd_test_images"
    cardd_test_lbl_dir = BENCH_DIR / "cardd_test_labels"
    intact_dir = BENCH_DIR / "intact_controls"

    for d in (crash_img_dir, crash_lbl_dir, cardd_test_img_dir, cardd_test_lbl_dir, intact_dir):
        if d.exists():
            shutil.rmtree(d)
        d.mkdir(parents=True, exist_ok=True)

    # 1. All 47 held-out panel-annotated crashes from kadireks/cardamagepanel-originals test split
    p_count = 0
    for img_path in sorted((panels_raw / "images" / "test").glob("*")):
        if img_path.suffix.lower() not in (".jpg", ".jpeg", ".png"):
            continue
        lbl_path = panels_raw / "labels" / "test" / f"{img_path.stem}.txt"
        shutil.copy2(img_path, crash_img_dir / img_path.name)
        if lbl_path.exists():
            shutil.copy2(lbl_path, crash_lbl_dir / lbl_path.name)
        p_count += 1

    # 2. 120 held-out CarDD test crashes (strictly from CarDD test split, never seen in train/val!)
    cardd_test_imgs = sorted(
        p for p in (cardd_raw / "images" / "test").glob("*") if p.suffix.lower() in (".jpg", ".jpeg", ".png")
    )
    c_count = 0
    for img_path in cardd_test_imgs[:120]:
        lbl_path = cardd_raw / "labels" / "test" / f"{img_path.stem}.txt"
        boxes = parse_yolo_txt_as_boxes(lbl_path, class_offset=-1, max_class_id=5)
        if not boxes:
            continue
        shutil.copy2(img_path, cardd_test_img_dir / img_path.name)
        write_yolo_boxes(cardd_test_lbl_dir / f"{img_path.stem}.txt", boxes)
        c_count += 1

    # 3. 60 real held-out intact glossy cars from Stanford Cars TEST split + 20 synthetic glare stress tests
    table = pq.read_table(sc_test_pq, columns=["image"])
    indices = list(range(table.num_rows))
    RNG.shuffle(indices)
    i_count = 0
    g_count = 0
    for row_i in indices:
        if i_count >= 60:
            break
        item = table["image"][row_i].as_py()
        raw_bytes = item["bytes"] if isinstance(item, dict) else item
        arr = np.frombuffer(raw_bytes, dtype=np.uint8)
        bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if bgr is None or min(bgr.shape[:2]) < 200:
            continue
        seg_res = seg.segment_primary_vehicle(bgr)
        if seg_res is None:
            continue
        mask, _ = seg_res
        cv2.imwrite(str(intact_dir / f"intact_test_{i_count:03d}.jpg"), bgr, [cv2.IMWRITE_JPEG_QUALITY, 92])
        i_count += 1
        if g_count < 20:
            glare_bgr = synthesize_glossy_reflection_hard_negative(bgr, mask)
            cv2.imwrite(
                str(intact_dir / f"intact_glare_stress_{g_count:03d}.jpg"),
                glare_bgr,
                [cv2.IMWRITE_JPEG_QUALITY, 92],
            )
            g_count += 1

    print(
        f"[BENCH] Held-out corpus ready: {p_count} panel-GT crashes | {c_count} CarDD-GT crashes | "
        f"{i_count} real intact cars + {g_count} heavy glare/reflection stress cars"
    )


def main() -> None:
    panels_raw, cardd_raw, sc_train, sc_test = download_datasets()
    seg = VehicleSegmenter(YOLO_SEG_CACHE)
    prepare_panels_dataset(panels_raw, seg)
    prepare_damage_dataset(cardd_raw, sc_train, seg)
    prepare_held_out_benchmark(panels_raw, cardd_raw, sc_test, seg)
    print("[OK] All training and blind benchmark datasets prepared cleanly.")


if __name__ == "__main__":
    main()
