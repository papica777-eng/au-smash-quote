#!/usr/bin/env python3
"""
Generate a $0 photorealistic PBR 3D GLB mesh from the clean AQ-88 studio
reference photo using live Hugging Face ZeroGPU Spaces with automatic fallback:
  1. tencent/Hunyuan3D-2.1 (Full PBR Albedo/Roughness/Metallic/Normal)
  2. trellis-community/TRELLIS (MIT license)
  3. tencent/Hunyuan3D-2
"""

from __future__ import annotations

import shutil
import sys
import traceback
from pathlib import Path
from typing import Any

from gradio_client import Client, handle_file

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "scripts" / "assets"
REF_IMAGE = ASSETS_DIR / "aq88_ute_studio_ref.png"
OUT_GLB = ASSETS_DIR / "aq88_raw.glb"


def _extract_glb_path(obj: Any) -> Path | None:
    """Recursively locate a .glb file path returned by Gradio File/Litmodel3d."""
    if obj is None:
        return None
    if isinstance(obj, (str, Path)):
        p = Path(obj)
        if p.suffix.lower() == ".glb" and p.exists() and p.stat().st_size > 10_000:
            return p
        return None
    if isinstance(obj, dict):
        for key in ("path", "value", "name"):
            val = obj.get(key)
            found = _extract_glb_path(val)
            if found:
                return found
        for val in obj.values():
            found = _extract_glb_path(val)
            if found:
                return found
    if isinstance(obj, (list, tuple)):
        # Prefer later items in Hunyuan tuple: [white_mesh, textured_glb, ...]
        for item in reversed(obj):
            found = _extract_glb_path(item)
            if found:
                return found
    return None


def _verify_and_save(src: Path, dest: Path, label: str) -> None:
    with src.open("rb") as f:
        magic = f.read(4)
    if magic != b"glTF":
        raise RuntimeError(f"{label}: returned file is not valid GLB (magic={magic!r})")
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dest)
    size_mb = dest.stat().st_size / (1024 * 1024)
    print(f"[OK] {label} saved -> {dest} ({size_mb:.2f} MB)")


def try_hunyuan(space_id: str, ref_path: Path) -> Path:
    print(f"[TRY] Connecting to {space_id} ...")
    client = Client(space_id)
    print(f"[TRY] Submitting /generation_all on {space_id} (30 steps, octree=256) ...")
    res = client.predict(
        image=handle_file(str(ref_path)),
        mv_image_front=None,
        mv_image_back=None,
        mv_image_left=None,
        mv_image_right=None,
        steps=30,
        guidance_scale=5.0,
        seed=8801,
        octree_resolution=256,
        check_box_rembg=True,
        num_chunks=8000,
        randomize_seed=False,
        api_name="/generation_all",
    )
    print(f"[DEBUG] {space_id} raw return type: {type(res).__name__}, len={len(res) if isinstance(res, (list, tuple)) else 'n/a'}")
    # Hunyuan returns (white_mesh, textured_glb, html, stats, seed).
    # Explicitly prefer index 1 (textured PBR) if present and valid.
    glb = None
    if isinstance(res, (list, tuple)) and len(res) >= 2:
        glb = _extract_glb_path(res[1])
        if glb is None:
            print(f"[WARN] {space_id} index[1] did not yield textured GLB, scanning full tuple...")
            print(f"[DEBUG] tuple preview: {[type(x).__name__ + ':' + str(x)[:120] for x in res]}")
            glb = _extract_glb_path(res)
    else:
        glb = _extract_glb_path(res)
    if glb is None:
        raise RuntimeError(f"{space_id}: no valid .glb found in response: {str(res)[:400]}")
    return glb


def try_trellis(ref_path: Path) -> Path:
    space_id = "trellis-community/TRELLIS"
    print(f"[TRY] Connecting to {space_id} ...")
    client = Client(space_id)
    print(f"[TRY] Starting session on {space_id} ...")
    client.predict(api_name="/start_session")
    print(f"[TRY] Preprocessing image on {space_id} ...")
    pre = client.predict(image=handle_file(str(ref_path)), api_name="/preprocess_image")
    pre_arg = pre if isinstance(pre, dict) else handle_file(str(pre))
    print(f"[TRY] Running /generate_and_extract_glb on {space_id} ...")
    res = client.predict(
        image=pre_arg,
        multiimages=[],
        seed=88,
        ss_guidance_strength=7.5,
        ss_sampling_steps=12,
        slat_guidance_strength=3.0,
        slat_sampling_steps=12,
        multiimage_algo="stochastic",
        mesh_simplify=0.95,
        texture_size=1024,
        api_name="/generate_and_extract_glb",
    )
    print(f"[DEBUG] {space_id} raw return type: {type(res).__name__}")
    glb = _extract_glb_path(res)
    if glb is None:
        raise RuntimeError(f"{space_id}: no valid .glb found in response: {str(res)[:400]}")
    return glb


def main() -> int:
    ref_path = Path(sys.argv[1]) if len(sys.argv) > 1 else REF_IMAGE
    if not ref_path.exists():
        print(f"[ERR] Reference image not found: {ref_path}", file=sys.stderr)
        return 2

    print(f"[INFO] Reference image: {ref_path} ({ref_path.stat().st_size / 1024:.1f} KB)")
    providers = [
        ("tencent/Hunyuan3D-2.1", lambda: try_hunyuan("tencent/Hunyuan3D-2.1", ref_path)),
        ("trellis-community/TRELLIS", lambda: try_trellis(ref_path)),
        ("tencent/Hunyuan3D-2", lambda: try_hunyuan("tencent/Hunyuan3D-2", ref_path)),
    ]

    for label, fn in providers:
        try:
            glb = fn()
            _verify_and_save(glb, OUT_GLB, label)
            return 0
        except Exception as exc:
            print(f"[FAIL] {label}: {exc}", file=sys.stderr)
            traceback.print_exc(limit=3, file=sys.stderr)

    print("[ERR] All 3D generation Spaces failed.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
