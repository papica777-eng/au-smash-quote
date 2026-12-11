#!/usr/bin/env python3
"""
AutoQuote AU — GPU Training & Static Opset-12 ONNX Export Pipeline (RTX 4050 CUDA)

Trains two specialized YOLOv8 models on strictly leak-free datasets:
  1. `autoquote_panels.onnx` (YOLOv8n, 640x640, 21 vehicle body parts + wheels/windows/plate)
     -> Enables exact panel localization, automatic Front/Rear/Side orientation, and
        pixel-accurate wheel/window/license-plate exclusion masks.
  2. `autoquote_damage.onnx` (YOLOv8s, 640x640, 6 collision damage classes:
     dent, scratch, crack, glass_shatter, lamp_broken, tire_flat)
     -> Trained on foreground-isolated + full-scene CarDD crashed cars AND 1,250+ intact
        glossy/reflective/glare-augmented hard-negative cars with ZERO damage labels.

Exports clean static-shape FP32 ONNX (opset=12, simplify=True) compatible with BOTH:
  - Rust `tract-onnx` inside `AutoQuoteAU.exe` & `AutoQuoteVision.exe`
  - `onnxruntime-node` inside `server/vision-engine.mjs` for live web users
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import time
from pathlib import Path

import onnx
import onnxruntime as ort
import numpy as np
import torch
from ultralytics import YOLO

ROOT = Path(__file__).resolve().parent.parent
TRAIN_DATA = ROOT / "training_data"
RUNS_DIR = ROOT / "training_runs"
EXPORT_DIR = ROOT / "server" / "models"
APPDATA_MODELS = Path(os.environ.get("LOCALAPPDATA", "")) / "AutoQuoteAU" / "models"


def verify_onnx_model(onnx_path: Path, expected_classes: int, label: str) -> dict:
    model = onnx.load(str(onnx_path))
    onnx.checker.check_model(model)
    sess = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    in_meta = sess.get_inputs()[0]
    out_meta = sess.get_outputs()[0]
    dummy = np.zeros((1, 3, 640, 640), dtype=np.float32)
    t0 = time.perf_counter()
    out = sess.run(None, {in_meta.name: dummy})[0]
    ms = (time.perf_counter() - t0) * 1000.0
    shape = list(out.shape)
    expected_feat = 4 + expected_classes
    assert expected_feat in shape, f"{label}: expected feature dim {expected_feat} in {shape}"
    size_mb = onnx_path.stat().st_size / (1024 * 1024)
    info = {
        "path": str(onnx_path),
        "size_mb": round(size_mb, 2),
        "input_shape": in_meta.shape,
        "output_shape": shape,
        "cpu_ms": round(ms, 1),
    }
    print(f"[ONNX OK] {label}: {info}")
    return info


def install_exported_onnx(src_onnx: Path, target_name: str, sub_dir: str) -> tuple[Path, Path]:
    EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    dst_repo = EXPORT_DIR / target_name
    shutil.copy2(src_onnx, dst_repo)

    dst_local = APPDATA_MODELS / sub_dir / target_name
    dst_local.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src_onnx, dst_local)
    print(f"[INSTALL] {target_name} -> {dst_repo} AND {dst_local}")
    return dst_repo, dst_local


def train_panels(epochs: int, batch: int, device: str) -> dict:
    data_yaml = TRAIN_DATA / "panels_ds" / "data.yaml"
    assert data_yaml.exists(), f"Missing {data_yaml}; run prepare_datasets.py first"
    print(f"\n=== [TRAIN 1/2] AutoQuote 21-Class Vehicle Body-Panel Localizer (YOLOv8n, {epochs} epochs) ===")
    model = YOLO("yolov8n.pt")
    results = model.train(
        data=str(data_yaml),
        epochs=epochs,
        imgsz=640,
        batch=batch,
        device=device,
        workers=0,
        project=str(RUNS_DIR),
        name="panels_v8n",
        exist_ok=True,
        pretrained=True,
        optimizer="AdamW",
        lr0=0.002,
        lrf=0.01,
        weight_decay=0.0005,
        cos_lr=True,
        warmup_epochs=3.0,
        hsv_h=0.02,
        hsv_s=0.60,
        hsv_v=0.45,
        degrees=6.0,
        translate=0.10,
        scale=0.50,
        fliplr=0.50,
        mosaic=0.85,
        close_mosaic=10,
        patience=20,
        amp=True,
        seed=2026,
        verbose=True,
    )
    best_pt = RUNS_DIR / "panels_v8n" / "weights" / "best.pt"
    best_model = YOLO(str(best_pt))
    val_metrics = best_model.val(data=str(data_yaml), imgsz=640, device=device, workers=0, verbose=False)
    exported = Path(
        best_model.export(
            format="onnx",
            imgsz=640,
            opset=12,
            simplify=True,
            dynamic=False,
            half=False,
        )
    )
    dst_repo, _ = install_exported_onnx(exported, "autoquote_panels.onnx", "autoquote-panels")
    onnx_info = verify_onnx_model(dst_repo, expected_classes=21, label="autoquote_panels.onnx")
    return {
        "mAP50": round(float(val_metrics.box.map50), 4),
        "mAP50_95": round(float(val_metrics.box.map), 4),
        "precision": round(float(val_metrics.box.mp), 4),
        "recall": round(float(val_metrics.box.mr), 4),
        "onnx": onnx_info,
    }


def train_damage(epochs: int, batch: int, device: str, arch: str, resume: bool = False) -> dict:
    data_yaml = TRAIN_DATA / "damage_ds" / "data.yaml"
    assert data_yaml.exists(), f"Missing {data_yaml}; run prepare_datasets.py first"
    print(f"\n=== [TRAIN 2/2] AutoQuote 6-Class Collision Damage Detector ({arch}, {epochs} epochs) ===")
    last_pt = RUNS_DIR / f"damage_{arch}" / "weights" / "last.pt"
    if resume and last_pt.exists():
        print(f"[RESUME] Resuming training from checkpoint: {last_pt}")
        model = YOLO(str(last_pt))
        results = model.train(resume=True, workers=0, device=device)
    else:
        model = YOLO(f"{arch}.pt")
        results = model.train(
            data=str(data_yaml),
            epochs=epochs,
            imgsz=640,
            batch=batch,
            device=device,
            workers=0,
            project=str(RUNS_DIR),
            name=f"damage_{arch}",
            exist_ok=True,
            pretrained=True,
            optimizer="AdamW",
            lr0=0.0015,
            lrf=0.01,
            weight_decay=0.0005,
            cos_lr=True,
            warmup_epochs=3.0,
            box=7.5,
            cls=0.65,
            dfl=1.5,
            hsv_h=0.025,
            hsv_s=0.65,
            hsv_v=0.45,
            degrees=5.0,
            translate=0.10,
            scale=0.55,
            fliplr=0.50,
            mosaic=0.90,
            mixup=0.05,
            erasing=0.12,
            close_mosaic=10,
            patience=15,
            amp=True,
            seed=2026,
            verbose=True,
        )
    best_pt = RUNS_DIR / f"damage_{arch}" / "weights" / "best.pt"
    best_model = YOLO(str(best_pt))
    val_metrics = best_model.val(data=str(data_yaml), imgsz=640, device=device, workers=0, verbose=False)
    exported = Path(
        best_model.export(
            format="onnx",
            imgsz=640,
            opset=12,
            simplify=True,
            dynamic=False,
            half=False,
        )
    )
    dst_repo, _ = install_exported_onnx(exported, "autoquote_damage.onnx", "autoquote-damage")
    onnx_info = verify_onnx_model(dst_repo, expected_classes=6, label="autoquote_damage.onnx")
    return {
        "mAP50": round(float(val_metrics.box.map50), 4),
        "mAP50_95": round(float(val_metrics.box.map), 4),
        "precision": round(float(val_metrics.box.mp), 4),
        "recall": round(float(val_metrics.box.mr), 4),
        "per_class_ap50": [round(float(x), 4) for x in val_metrics.box.ap50],
        "onnx": onnx_info,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", choices=["all", "panels", "damage"], default="all")
    parser.add_argument("--panel-epochs", type=int, default=65)
    parser.add_argument("--damage-epochs", type=int, default=45)
    parser.add_argument("--damage-arch", default="yolov8s")
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--resume-damage", action="store_true")
    args = parser.parse_args()

    device = "0" if torch.cuda.is_available() else "cpu"
    print(f"[GPU] Using device={device} ({torch.cuda.get_device_name(0) if device == '0' else 'CPU'})")

    summary: dict = {"device": device}
    if args.only in ("all", "panels"):
        summary["panels"] = train_panels(args.panel_epochs, args.batch, device)
    if args.only in ("all", "damage"):
        summary["damage"] = train_damage(args.damage_epochs, args.batch, device, args.damage_arch, resume=args.resume_damage)

    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    report_path = RUNS_DIR / "TRAINING_SUMMARY.json"
    report_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print("\n=== TRAINING SUMMARY ===")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
