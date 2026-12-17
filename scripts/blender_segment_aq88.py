#!/usr/bin/env python3
"""
Blender 4.x / 5.x headless pipeline for AQ-88 RHD 4x4 Dual-Cab Ute:
  1. --inspect-only: imports aq88_raw.glb, normalizes to origin, prints bounds
     & triangle count, and renders 4 orthographic/elevated views so orientation
     can be verified visually before slicing panels.
  2. --build --yaw <deg>: rotates raw mesh so:
       - Front nose points along Blender -Y  (exports to glTF +Z)
       - R/H side (AU Driver) is Blender -X  (exports to glTF -X)
       - Ground / tyres sit at Blender Z = 0 (exports to glTF Y = 0)
     Scales uniformly to 5.37 m real length, decimates if > 90k tris, slices
     UV-preserving non-overlapping panels:
       - Panel_FrontBumper
       - Sensor_ADAS_Grille
       - Panel_RH_FrontGuard
       - Chassis_Sill_RH
       - Chassis_MainBody
     Optionally reinforces a crisp localized collision dent on the front-right
     corner (--dent-depth), places flush raycasted AQ-88 VIC plates and stealth
     AQ grille badge, exports scripts/assets/aq88_segmented.glb, and renders
     color-coded segmentation + clean PBR verification PNGs.

Usage:
  blender --background --python scripts/blender_segment_aq88.py -- --inspect-only
  blender --background --python scripts/blender_segment_aq88.py -- --build --yaw 0 --dent-depth 0.025
"""

from __future__ import annotations

import argparse
import math
import os
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Vector

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "scripts" / "assets"
RAW_GLB = ASSETS_DIR / "aq88_raw.glb"
OUT_GLB = ASSETS_DIR / "aq88_segmented.glb"
PLATE_TEX = ASSETS_DIR / "plate_aq88_vic.png"
SCRATCH_DIR = Path(
    r"C:\Users\papic\.gemini\antigravity\brain\d0237851-5081-4b92-95b2-fd1851111986\scratch"
)


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    p = argparse.ArgumentParser()
    p.add_argument("--inspect-only", action="store_true")
    p.add_argument("--build", action="store_true")
    p.add_argument("--yaw", type=float, default=0.0, help="Z-axis rotation degrees before export")
    p.add_argument("--dent-depth", type=float, default=0.0, help="Optional Gaussian dent depth (m)")
    p.add_argument("--input", type=str, default=str(RAW_GLB))
    p.add_argument("--output", type=str, default=str(OUT_GLB))
    p.add_argument("--preview-dir", type=str, default=str(SCRATCH_DIR))
    # Panel slicing normalized thresholds (overrideable after visual verification)
    p.add_argument("--bumper-len-min", type=float, default=0.885)
    p.add_argument("--bumper-ht-min", type=float, default=0.14)
    p.add_argument("--bumper-ht-max", type=float, default=0.425)
    p.add_argument("--grille-len-min", type=float, default=0.91)
    p.add_argument("--grille-ht-min", type=float, default=0.43)
    p.add_argument("--grille-ht-max", type=float, default=0.60)
    p.add_argument("--grille-side-max", type=float, default=0.40)
    p.add_argument("--guard-len-min", type=float, default=0.705)
    p.add_argument("--guard-len-max", type=float, default=0.905)
    p.add_argument("--guard-ht-min", type=float, default=0.39)
    p.add_argument("--guard-ht-max", type=float, default=0.635)
    p.add_argument("--guard-side-min", type=float, default=0.52)
    p.add_argument("--door-len-min", type=float, default=0.495)
    p.add_argument("--door-len-max", type=float, default=0.705)
    p.add_argument("--door-ht-min", type=float, default=0.28)
    p.add_argument("--door-ht-max", type=float, default=0.645)
    p.add_argument("--door-side-min", type=float, default=0.55)
    p.add_argument("--sill-len-min", type=float, default=0.315)
    p.add_argument("--sill-len-max", type=float, default=0.715)
    p.add_argument("--sill-ht-min", type=float, default=0.13)
    p.add_argument("--sill-ht-max", type=float, default=0.275)
    p.add_argument("--sill-side-min", type=float, default=0.58)
    return p.parse_args(argv)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_render_engine(scene: bpy.types.Scene, prefer_eevee: bool = True) -> None:
    if prefer_eevee:
        for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT", "CYCLES"):
            try:
                scene.render.engine = eng
                return
            except Exception:
                continue
    scene.render.engine = "BLENDER_WORKBENCH"


def import_and_join(glb_path: Path) -> bpy.types.Object:
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh objects imported from {glb_path}")
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = "AQ88_BaseMesh"
    # Remove any leftover empties/lights/cameras
    for o in list(bpy.context.scene.objects):
        if o != obj:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def world_bbox(obj: bpy.types.Object) -> tuple[Vector, Vector]:
    corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    xs = [c.x for c in corners]
    ys = [c.y for c in corners]
    zs = [c.z for c in corners]
    return Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs)))


def normalize_transform(obj: bpy.types.Object, yaw_deg: float, target_length: float = 5.37) -> None:
    # Apply requested Z yaw so front points along Blender -Y and R/H side is -X
    obj.rotation_euler = Euler((0.0, 0.0, math.radians(yaw_deg)), "XYZ")
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    bmin, bmax = world_bbox(obj)
    dims = bmax - bmin
    # Use larger horizontal extent as vehicle length
    cur_len = max(dims.x, dims.y)
    scale = target_length / max(cur_len, 1e-4)
    obj.scale = (scale, scale, scale)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    bmin, bmax = world_bbox(obj)
    center_x = (bmin.x + bmax.x) * 0.5
    center_y = (bmin.y + bmax.y) * 0.5
    obj.location = Vector((-center_x, -center_y, -bmin.z))
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    bmin, bmax = world_bbox(obj)
    dims = bmax - bmin
    tri_count = sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)
    print(f"[NORM] yaw={yaw_deg} deg | bbox min={tuple(round(v, 3) for v in bmin)} max={tuple(round(v, 3) for v in bmax)}")
    print(f"[NORM] dims=(X={dims.x:.3f}m, Y={dims.y:.3f}m, Z={dims.z:.3f}m) | tris={tri_count} | mats={len(obj.data.materials)}")


def ensure_tri_budget(obj: bpy.types.Object, max_tris: int = 90000, target_tris: int = 65000) -> None:
    tri_count = sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)
    if tri_count <= max_tris:
        print(f"[DECIMATE] Skipping — tris={tri_count} <= {max_tris}")
        return
    ratio = max(0.08, min(0.95, target_tris / float(tri_count)))
    print(f"[DECIMATE] Reducing {tri_count} -> ~{target_tris} tris (ratio={ratio:.4f})")
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new(name="AQ88_Decimate", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = False
    bpy.ops.object.modifier_apply(modifier=mod.name)
    new_tris = sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)
    print(f"[DECIMATE] Result tris={new_tris}")


def setup_studio_world_and_lights(scene: bpy.types.Scene) -> None:
    world = bpy.data.worlds.new("AQ88_PreviewWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.14, 0.16, 0.21, 1.0)
        bg.inputs[1].default_value = 2.6

    def add_area(name: str, loc: tuple[float, float, float], energy: float, size: float, color=(1, 1, 1)) -> None:
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        direction = Vector((0.0, 0.0, 0.85)) - Vector(loc)
        lo.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    add_area("KeyTop", (0.0, -0.5, 6.2), 2600.0, 6.0, (0.97, 0.98, 1.0))
    add_area("FillFrontRight", (-5.8, -5.5, 3.0), 2200.0, 4.5, (1.0, 1.0, 1.0))
    add_area("RimRearLeft", (5.5, 5.0, 3.2), 1800.0, 4.5, (0.76, 0.90, 1.0))
    add_area("LowSideRH", (-5.5, -0.5, 1.1), 1100.0, 4.0, (1.0, 0.95, 0.88))


def make_camera(scene: bpy.types.Scene, name: str, loc: tuple[float, float, float], target=(0.0, 0.0, 0.9), lens: float = 42.0) -> bpy.types.Object:
    cd = bpy.data.cameras.new(name)
    cd.lens = lens
    cd.clip_start = 0.05
    cd.clip_end = 100.0
    co = bpy.data.objects.new(name, cd)
    scene.collection.objects.link(co)
    co.location = loc
    direction = Vector(target) - Vector(loc)
    co.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return co


def render_view(scene: bpy.types.Scene, cam: bpy.types.Object, out_path: Path, width: int = 800, height: int = 500) -> None:
    scene.camera = cam
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"[RENDER] Saved {out_path}")


def _in_wheel_cylinder(centroid: Vector, bmin: Vector, bmax: Vector) -> bool:
    """Exclude front and rear wheels/tyres from body panel highlights."""
    dy = max(bmax.y - bmin.y, 1e-4)
    dz = max(bmax.z - bmin.z, 1e-4)
    wheel_r = dz * 0.278  # covers full tyre tread edge on front bumper seam
    front_axle_y = bmax.y - dy * 0.818
    rear_axle_y = bmax.y - dy * 0.205
    wheel_z = bmin.z + dz * 0.215
    dist_front = math.hypot(centroid.y - front_axle_y, centroid.z - wheel_z)
    dist_rear = math.hypot(centroid.y - rear_axle_y, centroid.z - wheel_z)
    return dist_front <= wheel_r or dist_rear <= wheel_r


def classify_panel(centroid: Vector, bmin: Vector, bmax: Vector, args: argparse.Namespace) -> str:
    dx = max(bmax.x - bmin.x, 1e-4)
    dy = max(bmax.y - bmin.y, 1e-4)
    dz = max(bmax.z - bmin.z, 1e-4)

    # Normalized bounds:
    #   u_len: 0.0 = rear (+Y), 1.0 = front nose (-Y)
    #   u_ht : 0.0 = ground (Z min), 1.0 = roof (Z max)
    #   u_side: -1.0 = R/H outermost (-X), +1.0 = L/H outermost (+X)
    u_len = (bmax.y - centroid.y) / dy
    u_ht = (centroid.z - bmin.z) / dz
    u_side = ((centroid.x - bmin.x) / dx) * 2.0 - 1.0

    # Keep wheels/tyres strictly attached to Chassis_MainBody
    if _in_wheel_cylinder(centroid, bmin, bmax):
        return "Chassis_MainBody"

    # Priority order: Grille -> FrontBumper -> FrontGuard (LH & RH) -> FrontDoor (LH & RH) -> Sill (LH & RH) -> MainBody
    if (
        u_len >= args.grille_len_min
        and args.grille_ht_min < u_ht <= args.grille_ht_max
        and abs(u_side) <= args.grille_side_max
    ):
        return "Sensor_ADAS_Grille"

    if (
        u_len >= args.bumper_len_min
        and args.bumper_ht_min <= u_ht <= args.bumper_ht_max
    ):
        return "Panel_FrontBumper"

    if (
        args.guard_len_min <= u_len <= args.guard_len_max
        and args.guard_ht_min <= u_ht <= args.guard_ht_max
        and abs(u_side) >= args.guard_side_min
    ):
        return "Panel_LH_FrontGuard" if u_side > 0 else "Panel_RH_FrontGuard"

    if (
        args.door_len_min <= u_len < args.door_len_max
        and args.door_ht_min <= u_ht <= args.door_ht_max
        and abs(u_side) >= args.door_side_min
    ):
        return "Panel_LH_FrontDoor" if u_side > 0 else "Panel_RH_FrontDoor"

    if (
        args.sill_len_min <= u_len <= args.sill_len_max
        and args.sill_ht_min <= u_ht <= args.sill_ht_max
        and abs(u_side) >= args.sill_side_min
    ):
        return "Chassis_Sill_LH" if u_side > 0 else "Chassis_Sill_RH"

    return "Chassis_MainBody"


def subdivide_for_clean_seams(base_obj: bpy.types.Object) -> None:
    """Apply 1 SIMPLE subdivide pass so planar cuts hug panel edges cleanly without rounding geometry."""
    bpy.ops.object.select_all(action="DESELECT")
    base_obj.select_set(True)
    bpy.context.view_layer.objects.active = base_obj
    mod = base_obj.modifiers.new(name="AQ88_SeamRefine", type="SUBSURF")
    mod.subdivision_type = "SIMPLE"
    mod.levels = 1
    mod.render_levels = 1
    bpy.ops.object.modifier_apply(modifier=mod.name)
    tris = sum(max(0, len(p.vertices) - 2) for p in base_obj.data.polygons)
    print(f"[REFINE] Applied SIMPLE subsurf (level 1) -> tris={tris}")


def split_into_panels(base_obj: bpy.types.Object, args: argparse.Namespace) -> dict[str, bpy.types.Object]:
    subdivide_for_clean_seams(base_obj)
    bmin, bmax = world_bbox(base_obj)
    dx, dy, dz = bmax.x - bmin.x, bmax.y - bmin.y, bmax.z - bmin.z

    # Bisect along exact automotive panel cut planes for laser-straight CAD seams (preserving UVs!)
    bm_cut = bmesh.new()
    bm_cut.from_mesh(base_obj.data)
    cut_planes = [
        # Length planes (Y = bmax.y - dy * u_len)
        (Vector((0.0, bmax.y - dy * args.bumper_len_min, 0.0)), Vector((0.0, 1.0, 0.0))),
        (Vector((0.0, bmax.y - dy * args.grille_len_min, 0.0)), Vector((0.0, 1.0, 0.0))),
        (Vector((0.0, bmax.y - dy * args.guard_len_min, 0.0)), Vector((0.0, 1.0, 0.0))),
        (Vector((0.0, bmax.y - dy * args.guard_len_max, 0.0)), Vector((0.0, 1.0, 0.0))),
        (Vector((0.0, bmax.y - dy * args.door_len_min, 0.0)), Vector((0.0, 1.0, 0.0))),
        (Vector((0.0, bmax.y - dy * args.sill_len_min, 0.0)), Vector((0.0, 1.0, 0.0))),
        (Vector((0.0, bmax.y - dy * args.sill_len_max, 0.0)), Vector((0.0, 1.0, 0.0))),
        # Height planes (Z = bmin.z + dz * u_ht)
        (Vector((0.0, 0.0, bmin.z + dz * args.bumper_ht_max)), Vector((0.0, 0.0, 1.0))),
        (Vector((0.0, 0.0, bmin.z + dz * args.grille_ht_min)), Vector((0.0, 0.0, 1.0))),
        (Vector((0.0, 0.0, bmin.z + dz * args.grille_ht_max)), Vector((0.0, 0.0, 1.0))),
        (Vector((0.0, 0.0, bmin.z + dz * args.guard_ht_min)), Vector((0.0, 0.0, 1.0))),
        (Vector((0.0, 0.0, bmin.z + dz * args.guard_ht_max)), Vector((0.0, 0.0, 1.0))),
        (Vector((0.0, 0.0, bmin.z + dz * args.door_ht_min)), Vector((0.0, 0.0, 1.0))),
        (Vector((0.0, 0.0, bmin.z + dz * args.door_ht_max)), Vector((0.0, 0.0, 1.0))),
        (Vector((0.0, 0.0, bmin.z + dz * args.sill_ht_max)), Vector((0.0, 0.0, 1.0))),
        # Width planes (X = bmin.x + dx * (u_side + 1) * 0.5)
        (Vector((bmin.x + dx * (args.grille_side_max + 1.0) * 0.5, 0.0, 0.0)), Vector((1.0, 0.0, 0.0))),
        (Vector((bmin.x + dx * (-args.grille_side_max + 1.0) * 0.5, 0.0, 0.0)), Vector((1.0, 0.0, 0.0))),
    ]
    for plane_co, plane_no in cut_planes:
        geom = list(bm_cut.verts) + list(bm_cut.edges) + list(bm_cut.faces)
        bmesh.ops.bisect_plane(
            bm_cut,
            geom=geom,
            plane_co=plane_co,
            plane_no=plane_no,
            clear_inner=False,
            clear_outer=False,
        )
    bm_cut.to_mesh(base_obj.data)
    bm_cut.free()
    base_obj.data.update()
    mesh = base_obj.data
    print(f"[BISECT] Laser-cut seam planes applied -> polys={len(mesh.polygons)}")

    # Group polygon indices by panel name
    buckets: dict[str, list[int]] = {
        "Panel_FrontBumper": [],
        "Sensor_ADAS_Grille": [],
        "Panel_RH_FrontGuard": [],
        "Panel_LH_FrontGuard": [],
        "Panel_RH_FrontDoor": [],
        "Panel_LH_FrontDoor": [],
        "Chassis_Sill_RH": [],
        "Chassis_Sill_LH": [],
        "Chassis_MainBody": [],
    }
    for poly in mesh.polygons:
        name = classify_panel(poly.center, bmin, bmax, args)
        buckets[name].append(poly.index)

    for k, idxs in buckets.items():
        print(f"[SLICE] {k}: {len(idxs)} polys")

    # Ensure every interactive zone exists with meaningful geometry
    for key in (
        "Panel_FrontBumper",
        "Sensor_ADAS_Grille",
        "Panel_RH_FrontGuard",
        "Panel_LH_FrontGuard",
        "Panel_RH_FrontDoor",
        "Panel_LH_FrontDoor",
        "Chassis_Sill_RH",
        "Chassis_Sill_LH",
    ):
        if len(buckets[key]) < 20:
            print(f"[WARN] {key} only has {len(buckets[key])} polygons — check thresholds!")

    # Build clean separate Mesh objects preserving all UV maps & materials
    created: dict[str, bpy.types.Object] = {}
    for part_name, poly_indices in buckets.items():
        if not poly_indices:
            continue
        keep = set(poly_indices)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bm.faces.ensure_lookup_table()
        to_del = [f for f in bm.faces if f.index not in keep]
        bmesh.ops.delete(bm, geom=to_del, context="FACES")
        # Remove loose verts/edges
        loose_verts = [v for v in bm.verts if not v.link_faces]
        if loose_verts:
            bmesh.ops.delete(bm, geom=loose_verts, context="VERTS")
        new_mesh = bpy.data.meshes.new(part_name)
        bm.to_mesh(new_mesh)
        bm.free()

        # Copy exact original material slots so PBR textures remain 100% seamless
        new_mesh.materials.clear()
        for mat in mesh.materials:
            new_mesh.materials.append(mat)
        # Keep smooth shading
        for p in new_mesh.polygons:
            p.use_smooth = True

        new_obj = bpy.data.objects.new(part_name, new_mesh)
        bpy.context.scene.collection.objects.link(new_obj)
        created[part_name] = new_obj

        pmin, pmax = world_bbox(new_obj)
        pcenter = (pmin + pmax) * 0.5
        print(
            f"[PANEL] {part_name}: verts={len(new_mesh.vertices)} polys={len(new_mesh.polygons)} "
            f"center=({pcenter.x:.3f}, {pcenter.y:.3f}, {pcenter.z:.3f})"
        )

    bpy.data.objects.remove(base_obj, do_unlink=True)
    return created


def apply_corner_dent(objs: dict[str, bpy.types.Object], depth: float) -> None:
    if depth <= 0.0:
        return
    # Target front-right bumper/guard crease area in normalized Blender coords (X < 0, Y < 0)
    guard = objs.get("Panel_RH_FrontGuard")
    bumper = objs.get("Panel_FrontBumper")
    ref_obj = guard or bumper
    if not ref_obj:
        return
    gmin, gmax = world_bbox(ref_obj)
    dent_center = Vector((gmin.x + 0.04, gmin.y + 0.14, (gmin.z + gmax.z) * 0.48))
    radius = 0.28
    inward = Vector((0.88, 0.42, -0.10)).normalized()
    affected = 0
    for target_name in ("Panel_RH_FrontGuard", "Panel_FrontBumper"):
        obj = objs.get(target_name)
        if not obj:
            continue
        mesh = obj.data
        for v in mesh.vertices:
            d = (v.co - dent_center).length
            if d < radius:
                w = math.exp(-((d / (radius * 0.52)) ** 2))
                v.co += inward * (depth * w)
                affected += 1
        mesh.update()
    print(f"[DENT] Reinforced front-right crease: depth={depth:.3f}m verts_shifted={affected} center={tuple(round(c,3) for c in dent_center)}")


def build_plate_material(tex_path: Path) -> bpy.types.Material:
    mat = bpy.data.materials.new("Mat_Plate_AQ88_VIC")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if tex_path.exists() and bsdf:
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        img = bpy.data.images.load(str(tex_path))
        img.pack()
        tex_node.image = img
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.28
        bsdf.inputs["Metallic"].default_value = 0.35
    elif bsdf:
        bsdf.inputs["Base Color"].default_value = (0.04, 0.05, 0.07, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.3
    return mat


def build_dark_anodized_material(name: str) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.05, 0.06, 0.08, 1.0)
        bsdf.inputs["Metallic"].default_value = 0.85
        bsdf.inputs["Roughness"].default_value = 0.24
    return mat


def create_uv_plate(name: str, width: float, height: float, thickness: float, mat: bpy.types.Material) -> bpy.types.Object:
    # Local orientation: front textured face points along -Y (facing forward)
    hw, hh, ht = width * 0.5, height * 0.5, thickness * 0.5
    verts = [
        (-hw, -ht, -hh),
        (hw, -ht, -hh),
        (hw, -ht, hh),
        (-hw, -ht, hh),
        (-hw, ht, -hh),
        (hw, ht, -hh),
        (hw, ht, hh),
        (-hw, ht, hh),
    ]
    faces = [
        (0, 1, 2, 3),  # front (-Y)
        (5, 4, 7, 6),  # back (+Y)
        (4, 0, 3, 7),
        (1, 5, 6, 2),
        (3, 2, 6, 7),
        (4, 5, 1, 0),
    ]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    uv_layer = mesh.uv_layers.new(name="UVMap")
    # Looking from outside (-Y) toward +Y: (-hw) is viewer's LEFT, (+hw) is viewer's RIGHT.
    face_uvs = [
        [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)],
        [(0.0, 0.0), (0.0, 0.0), (0.0, 0.0), (0.0, 0.0)],
        [(0.0, 0.0), (0.0, 0.0), (0.0, 0.0), (0.0, 0.0)],
        [(0.0, 0.0), (0.0, 0.0), (0.0, 0.0), (0.0, 0.0)],
        [(0.0, 0.0), (0.0, 0.0), (0.0, 0.0), (0.0, 0.0)],
        [(0.0, 0.0), (0.0, 0.0), (0.0, 0.0), (0.0, 0.0)],
    ]
    for fi, poly in enumerate(mesh.polygons):
        for li, loop_idx in enumerate(poly.loop_indices):
            uv_layer.data[loop_idx].uv = face_uvs[fi][li]

    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def attach_brand_props(objs: dict[str, bpy.types.Object]) -> None:
    scene = bpy.context.scene
    depsgraph = bpy.context.evaluated_depsgraph_get()
    all_objs = list(objs.values())
    xs = [c.x for o in all_objs for c in (o.matrix_world @ Vector(v) for v in o.bound_box)]
    ys = [c.y for o in all_objs for c in (o.matrix_world @ Vector(v) for v in o.bound_box)]
    zs = [c.z for o in all_objs for c in (o.matrix_world @ Vector(v) for v in o.bound_box)]
    min_y, max_y = min(ys), max(ys)
    min_z, max_z = min(zs), max(zs)
    dz = max_z - min_z

    plate_mat = build_plate_material(PLATE_TEX)

    # Front plate raycast from Y = min_y - 1.5 toward +Y right onto blank plate recess
    front_origin = Vector((0.0, min_y - 1.5, min_z + dz * 0.392))
    hit_f, loc_f, norm_f, *_ = scene.ray_cast(depsgraph, front_origin, Vector((0.0, 1.0, 0.0)))
    if hit_f:
        pf = create_uv_plate("Plate_Front_AQ88", 0.395, 0.128, 0.015, plate_mat)
        pf.location = loc_f + Vector((0.0, -0.014, 0.0))
        print(f"[PROP] Plate_Front_AQ88 placed at {tuple(round(v, 3) for v in pf.location)}")
    else:
        print("[WARN] Front plate raycast missed — skipping Plate_Front_AQ88")

    # Rear plate raycast from Y = max_y + 1.5 toward -Y at tailgate/bumper height
    rear_origin = Vector((0.0, max_y + 1.5, min_z + dz * 0.335))
    hit_r, loc_r, norm_r, *_ = scene.ray_cast(depsgraph, rear_origin, Vector((0.0, -1.0, 0.0)))
    if hit_r:
        pr = create_uv_plate("Plate_Rear_AQ88", 0.395, 0.128, 0.015, plate_mat)
        pr.rotation_euler = Euler((0.0, 0.0, math.pi), "XYZ")
        pr.location = loc_r + Vector((0.0, 0.014, 0.0))
        print(f"[PROP] Plate_Rear_AQ88 placed at {tuple(round(v, 3) for v in pr.location)}")
    else:
        print("[WARN] Rear plate raycast missed — skipping Plate_Rear_AQ88")

    # Stealth dark anodized AQ oval badge flush on grille center
    grille_origin = Vector((0.0, min_y - 1.5, min_z + dz * 0.528))
    hit_g, loc_g, *_ = scene.ray_cast(depsgraph, grille_origin, Vector((0.0, 1.0, 0.0)))
    if hit_g:
        bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.068, depth=0.016, location=loc_g + Vector((0.0, -0.012, 0.0)), rotation=(math.pi * 0.5, 0.0, 0.0))
        badge = bpy.context.active_object
        badge.name = "Badge_Stealth_AQ"
        badge.scale = (1.55, 1.0, 0.72)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        badge.data.materials.append(build_dark_anodized_material("Mat_Stealth_AQ_Badge"))
        print(f"[PROP] Badge_Stealth_AQ placed at {tuple(round(v, 3) for v in badge.location)}")

    # Next-Gen C-Clamp Emissive LED DRL Headlight Tubes (Need for Speed Showroom Signature)
    drl_mat = bpy.data.materials.new("Mat_LED_DRL")
    drl_mat.use_nodes = True
    drl_bsdf = drl_mat.node_tree.nodes.get("Principled BSDF")
    if drl_bsdf:
        drl_bsdf.inputs["Base Color"].default_value = (0.94, 0.97, 1.0, 1.0)
        drl_bsdf.inputs["Roughness"].default_value = 0.08
        if "Emission Color" in drl_bsdf.inputs:
            drl_bsdf.inputs["Emission Color"].default_value = (0.90, 0.96, 1.0, 1.0)
        if "Emission Strength" in drl_bsdf.inputs:
            drl_bsdf.inputs["Emission Strength"].default_value = 4.5

    bm_drl = bmesh.new()
    max_x = max(abs(min(xs)), abs(max(xs)))
    for side_sign in (-1.0, 1.0):
        # Trace factory headlight LED DRL contour: inner lower brow -> outer corner -> upper outer hook
        x_in = side_sign * (max_x * 0.415)
        x_mid = side_sign * (max_x * 0.545)
        x_out = side_sign * (max_x * 0.648)
        z_top = min_z + dz * 0.584
        z_mid = min_z + dz * 0.544
        z_bot = min_z + dz * 0.506
        ctrl_pts_2d = [
            (x_in, z_bot + 0.006),
            (x_mid, z_bot),
            (x_out * 0.96, z_bot + 0.008),
            (x_out, z_mid),
            (x_out * 0.97, z_top),
            (x_mid * 1.06, z_top + 0.003),
        ]
        pts_3d: list[Vector] = []
        for px, pz in ctrl_pts_2d:
            ro = Vector((px, min_y - 1.5, pz))
            hit_l, loc_l, norm_l, *_ = scene.ray_cast(depsgraph, ro, Vector((0.0, 1.0, 0.0)))
            if hit_l:
                pts_3d.append(loc_l + Vector((side_sign * 0.002, -0.007, 0.0)))
        if len(pts_3d) >= 4:
            # Build sleek OEM optical LED lightpipe along pts_3d
            r_tube = 0.0062
            rings: list[list[bmesh.types.BMVert]] = []
            for idx, pt in enumerate(pts_3d):
                if idx == 0:
                    tangent = (pts_3d[1] - pts_3d[0]).normalized()
                elif idx == len(pts_3d) - 1:
                    tangent = (pts_3d[-1] - pts_3d[-2]).normalized()
                else:
                    tangent = (pts_3d[idx + 1] - pts_3d[idx - 1]).normalized()
                fwd = Vector((0.0, -1.0, 0.0))
                perp = tangent.cross(fwd)
                if perp.length < 1e-4:
                    perp = Vector((1.0, 0.0, 0.0))
                perp.normalize()
                ring = [
                    bm_drl.verts.new(pt + perp * r_tube + fwd * (r_tube * 0.75)),
                    bm_drl.verts.new(pt - perp * r_tube + fwd * (r_tube * 0.75)),
                    bm_drl.verts.new(pt - perp * r_tube - fwd * (r_tube * 0.45)),
                    bm_drl.verts.new(pt + perp * r_tube - fwd * (r_tube * 0.45)),
                ]
                rings.append(ring)
            for r_i in range(len(rings) - 1):
                a, b = rings[r_i], rings[r_i + 1]
                for k in range(4):
                    kn = (k + 1) % 4
                    bm_drl.faces.new((a[k], a[kn], b[kn], b[k]))
            bm_drl.faces.new(tuple(reversed(rings[0])))
            bm_drl.faces.new(tuple(rings[-1]))

    if len(bm_drl.verts) > 0:
        drl_mesh = bpy.data.meshes.new("Lights_DRL_Front")
        bm_drl.to_mesh(drl_mesh)
        for p in drl_mesh.polygons:
            p.use_smooth = True
        drl_mesh.materials.append(drl_mat)
        drl_obj = bpy.data.objects.new("Lights_DRL_Front", drl_mesh)
        scene.collection.objects.link(drl_obj)
        print(f"[PROP] Lights_DRL_Front built ({len(drl_mesh.polygons)} polys)")
    bm_drl.free()


def render_segmentation_overlay(scene: bpy.types.Scene, objs: dict[str, bpy.types.Object], cam: bpy.types.Object, out_path: Path) -> None:
    colors = {
        "Panel_FrontBumper": (0.94, 0.24, 0.24, 1.0),
        "Panel_RH_FrontGuard": (0.96, 0.62, 0.05, 1.0),
        "Sensor_ADAS_Grille": (0.22, 0.74, 0.97, 1.0),
        "Chassis_Sill_RH": (0.06, 0.73, 0.51, 1.0),
        "Chassis_MainBody": (0.18, 0.21, 0.26, 1.0),
    }
    saved_mats: dict[str, list[bpy.types.Material | None]] = {}
    temp_mats: list[bpy.types.Material] = []
    for name, obj in objs.items():
        saved_mats[name] = list(obj.data.materials)
        rgba = colors.get(name, (0.35, 0.35, 0.35, 1.0))
        m = bpy.data.materials.new(f"TmpSeg_{name}")
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Base Color"].default_value = rgba
            bsdf.inputs["Roughness"].default_value = 0.45
            bsdf.inputs["Metallic"].default_value = 0.15
        temp_mats.append(m)
        obj.data.materials.clear()
        obj.data.materials.append(m)

    render_view(scene, cam, out_path, width=960, height=580)

    for name, obj in objs.items():
        obj.data.materials.clear()
        for sm in saved_mats[name]:
            if sm is not None:
                obj.data.materials.append(sm)
    for m in temp_mats:
        bpy.data.materials.remove(m, do_unlink=True)


def main() -> int:
    args = parse_args()
    in_path = Path(args.input)
    out_path = Path(args.output)
    preview_dir = Path(args.preview_dir)
    preview_dir.mkdir(parents=True, exist_ok=True)

    if not in_path.exists():
        print(f"[ERR] Input GLB not found: {in_path}", file=sys.stderr)
        return 2

    clear_scene()
    scene = bpy.context.scene
    set_render_engine(scene, prefer_eevee=True)
    setup_studio_world_and_lights(scene)

    base = import_and_join(in_path)
    normalize_transform(base, yaw_deg=args.yaw, target_length=5.37)

    # Diagnostic print for imported TRELLIS PBR material channels
    for i, mat in enumerate(base.data.materials):
        if mat and mat.use_nodes:
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                print(
                    f"[MAT {i}] {mat.name} | base={tuple(round(v,3) for v in bsdf.inputs['Base Color'].default_value)} "
                    f"linked={bsdf.inputs['Base Color'].is_linked} "
                    f"metal={round(bsdf.inputs['Metallic'].default_value,3)} (linked={bsdf.inputs['Metallic'].is_linked}) "
                    f"rough={round(bsdf.inputs['Roughness'].default_value,3)} (linked={bsdf.inputs['Roughness'].is_linked})"
                )
            # List image texture nodes
            for n in mat.node_tree.nodes:
                if n.type == "TEX_IMAGE" and n.image:
                    print(f"  [TEX] {n.name}: {n.image.name} {tuple(n.image.size)} cs={n.image.colorspace_settings.name}")
            # Ensure car paint doesn't collapse to pitch-black chrome mirror if metallic is stuck at 1.0
            if bsdf and not bsdf.inputs["Metallic"].is_linked and bsdf.inputs["Metallic"].default_value > 0.85:
                bsdf.inputs["Metallic"].default_value = 0.45
                print(f"  [MAT FIX] Clamped uniform Metallic -> 0.45 on {mat.name}")
            if bsdf and not bsdf.inputs["Roughness"].is_linked and bsdf.inputs["Roughness"].default_value > 0.9:
                bsdf.inputs["Roughness"].default_value = 0.36
                print(f"  [MAT FIX] Clamped uniform Roughness -> 0.36 on {mat.name}")

    if args.inspect_only:
        views = [
            ("view_minus_y.png", (0.0, -7.8, 1.9)),   # Looking from -Y toward origin
            ("view_plus_y.png", (0.0, 7.8, 1.9)),     # Looking from +Y toward origin
            ("view_minus_x.png", (-7.8, 0.0, 1.9)),   # Looking from -X toward origin
            ("view_plus_x.png", (7.8, 0.0, 1.9)),     # Looking from +X toward origin
        ]
        for fname, loc in views:
            cam = make_camera(scene, f"Cam_{fname}", loc, target=(0.0, 0.0, 0.9), lens=44.0)
            render_view(scene, cam, preview_dir / fname, width=640, height=400)
        return 0

    ensure_tri_budget(base, max_tris=90000, target_tris=65000)
    panels = split_into_panels(base, args)
    apply_corner_dent(panels, args.dent_depth)
    attach_brand_props(panels)

    # Export clean GLB BEFORE applying temporary preview tints
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print(f"[EXPORT] Saved {out_path} ({out_path.stat().st_size / (1024 * 1024):.2f} MB)")

    # Front-right 3/4 verification camera (viewer at -X, -Y looking at vehicle nose & R/H side)
    cam_hero = make_camera(scene, "CamHero", (-5.2, -5.6, 1.95), target=(0.0, -0.35, 0.85), lens=42.0)
    render_view(scene, cam_hero, preview_dir / "pbr_verify_front_right.png", width=960, height=580)
    render_segmentation_overlay(scene, panels, cam_hero, preview_dir / "seg_verify_front_right.png")
    # Also render direct right-side profile to double check sill and guard cut
    cam_side = make_camera(scene, "CamSideRH", (-7.6, -0.1, 1.35), target=(0.0, 0.0, 0.85), lens=42.0)
    render_segmentation_overlay(scene, panels, cam_side, preview_dir / "seg_verify_side_rh.png")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
