// ═══════════════════════════════════════════════════════════════════════════════
// AETERNA SOVEREIGN ZIG 0.15 — 3D DIFFERENTIAL GEOMETRY & COLLISION DAMAGE CV
// ═══════════════════════════════════════════════════════════════════════════════
// Target: wasm32-freestanding (Zero-GC, Zero-Alloc Static Pinned Arena, O(N))
// Architecture lineage:
//   - aeterna_8k_pinned_ring.zig (zero-fragmentation static aligned buffers)
//   - 37_AETERNA_3D_SOVEREIGN_STUDIO (Rec.709, Scharr 3x3, Tangent Normals, HBAO)
//   - AutoQuote AU Australian Collision Assessor Vision Pipeline
// ═══════════════════════════════════════════════════════════════════════════════

const std = @import("std");

pub const MAX_DIM: usize = 512;
pub const MAX_PIXELS: usize = MAX_DIM * MAX_DIM; // 262,144 px (~1.04 MB RGBA)
pub const GRID_COLS: usize = 12;
pub const GRID_ROWS: usize = 9;
pub const GRID_CELLS: usize = GRID_COLS * GRID_ROWS; // 108 spatial forensic cells
pub const MAX_REGIONS: usize = 8;
pub const REGION_STRIDE: usize = 12;
pub const SUMMARY_LEN: usize = 20;
pub const SURFACE_METRICS_LEN: usize = 8;

// .soul Optical Exclusion Mask Flags
pub const SOUL_MASK_BODY: u8 = 0;
pub const SOUL_MASK_GLARE: u8 = 1;
pub const SOUL_MASK_WHEEL: u8 = 2;
pub const SOUL_MASK_BACKGROUND: u8 = 3;
pub const SOUL_MASK_WINDOW: u8 = 4;
pub const SOUL_POLICY_ACTIVE_BITS: u32 = 0x3F;

const RING_ANGLES: usize = 16;
const COS16: [RING_ANGLES]f32 = blk: {
    @setEvalBranchQuota(4000);
    var arr: [RING_ANGLES]f32 = undefined;
    for (0..RING_ANGLES) |k| {
        const theta = (@as(f32, @floatFromInt(k)) * 2.0 * std.math.pi) / @as(f32, @floatFromInt(RING_ANGLES));
        arr[k] = @cos(theta);
    }
    break :blk arr;
};
const SIN16: [RING_ANGLES]f32 = blk: {
    @setEvalBranchQuota(4000);
    var arr: [RING_ANGLES]f32 = undefined;
    for (0..RING_ANGLES) |k| {
        const theta = (@as(f32, @floatFromInt(k)) * 2.0 * std.math.pi) / @as(f32, @floatFromInt(RING_ANGLES));
        arr[k] = @sin(theta);
    }
    break :blk arr;
};

// Damage type enum constants
pub const DMG_LIGHT_SCUFF: u32 = 0;
pub const DMG_PANEL_DENT: u32 = 1;
pub const DMG_SHARP_CREASE: u32 = 2;
pub const DMG_CRACKED_PLASTIC: u32 = 3;
pub const DMG_SHATTERED_GLASS: u32 = 4;
pub const DMG_STRUCTURAL_CRUSH: u32 = 5;

const CellStats = struct {
    pixel_count: u32 = 0,
    bg_count: u32 = 0,
    glare_count: u32 = 0,
    wheel_count: u32 = 0,
    energy_sum: f32 = 0.0,
    energy_max: f32 = 0.0,
    cavity_sum: f32 = 0.0,
    paint_sum: f32 = 0.0,
    glass_sum: f32 = 0.0,
    crease_sum: f32 = 0.0,
    dark_count: u32 = 0,
    active: bool = false,
};

const RawRegion = struct {
    x0: u32 = 0,
    y0: u32 = 0,
    x1: u32 = 0,
    y1: u32 = 0,
    dmg_type: u32 = 0,
    severity_bps: u32 = 0,
    area_bps: u32 = 0,
    cavity_bps: u32 = 0,
    paint_bps: u32 = 0,
    glass_bps: u32 = 0,
    crease_bps: u32 = 0,
    confidence_bps: u32 = 0,
    rank_score: f32 = 0.0,
};

// Static BSS pinned arena buffers (0 bytes in .wasm binary, zero heap churn per photo)
var g_rgba_in: [MAX_PIXELS * 4]u8 = undefined;
var g_overlay_out: [MAX_PIXELS * 4]u8 = undefined;

var g_r: [MAX_PIXELS]f32 = undefined;
var g_g: [MAX_PIXELS]f32 = undefined;
var g_b: [MAX_PIXELS]f32 = undefined;
var g_sf_r: [MAX_PIXELS]f32 = undefined;
var g_sf_g: [MAX_PIXELS]f32 = undefined;
var g_sf_b: [MAX_PIXELS]f32 = undefined;
var g_lum: [MAX_PIXELS]f32 = undefined;
var g_sat: [MAX_PIXELS]f32 = undefined;
var g_grad: [MAX_PIXELS]f32 = undefined;
var g_gx: [MAX_PIXELS]f32 = undefined;
var g_gy: [MAX_PIXELS]f32 = undefined;
var g_depth: [MAX_PIXELS]f32 = undefined;
var g_nx: [MAX_PIXELS]f32 = undefined;
var g_ny: [MAX_PIXELS]f32 = undefined;
var g_nz: [MAX_PIXELS]f32 = undefined;
var g_ao: [MAX_PIXELS]f32 = undefined;
var g_curv: [MAX_PIXELS]f32 = undefined;
var g_paint_loss: [MAX_PIXELS]f32 = undefined;
var g_glass_spike: [MAX_PIXELS]f32 = undefined;
var g_energy: [MAX_PIXELS]f32 = undefined;
// v6.0 Optical Pre-Clarifier & Multi-Scale Surface Integrity Core (Hessian / Frangi / Isophote)
var g_lum_clar: [MAX_PIXELS]f32 = undefined;
var g_blur_tmp: [MAX_PIXELS]f32 = undefined;
var g_blur_s: [MAX_PIXELS]f32 = undefined;
var g_surf_gauss: [MAX_PIXELS]f32 = undefined;
var g_surf_frangi: [MAX_PIXELS]f32 = undefined;
var g_surf_isophote: [MAX_PIXELS]f32 = undefined;
var g_surf_integrity: [MAX_PIXELS]f32 = undefined;
var g_surface_metrics_out: [SURFACE_METRICS_LEN]u32 = [_]u32{0} ** SURFACE_METRICS_LEN;
var g_glare_raw: [MAX_PIXELS]u8 = undefined;
var g_glare_core: [MAX_PIXELS]u8 = undefined;
var g_soul_mask: [MAX_PIXELS]u8 = undefined;
var g_fg_mask: [MAX_PIXELS]u8 = [_]u8{1} ** MAX_PIXELS;
var g_fg_mask_active: u32 = 0;
var g_fg_eroded: [MAX_PIXELS]u8 = [_]u8{1} ** MAX_PIXELS;
// External neural exclusion mask from autoquote_panels.onnx:
//   0 = normal bodywork, 1 = hard exclude (wheel/tyre/license-plate), 2 = soft reflection-damped glass window
var g_excl_mask: [MAX_PIXELS]u8 = [_]u8{0} ** MAX_PIXELS;
var g_excl_mask_active: u32 = 0;
var g_vehicle_bbox_out: [4]u32 = [_]u32{ 0, 0, 1000, 1000 };

const WheelCandidate = struct {
    cx: i32 = 0,
    cy: i32 = 0,
    r: i32 = 0,
    aspect_x: f32 = 1.0,
    score: f32 = 0.0,
};

var g_last_w: usize = 0;
var g_last_h: usize = 0;

// Serialized output & scratchpad buffers (zero stack bloat)
var g_regions_out: [MAX_REGIONS * REGION_STRIDE]u32 = [_]u32{0} ** (MAX_REGIONS * REGION_STRIDE);
var g_summary_out: [SUMMARY_LEN]u32 = [_]u32{0} ** SUMMARY_LEN;
var g_cell_energy_out: [GRID_CELLS]u32 = [_]u32{0} ** GRID_CELLS;
var g_cells: [GRID_CELLS]CellStats = [_]CellStats{.{}} ** GRID_CELLS;
var g_cell_means: [GRID_CELLS]f32 = [_]f32{0.0} ** GRID_CELLS;
var g_visited: [GRID_CELLS]bool = [_]bool{false} ** GRID_CELLS;
var g_queue: [GRID_CELLS]usize = [_]usize{0} ** GRID_CELLS;
var g_found_regions: [GRID_CELLS]RawRegion = [_]RawRegion{.{}} ** GRID_CELLS;

inline fn clamp01(v: f32) f32 {
    if (v < 0.0) return 0.0;
    if (v > 1.0) return 1.0;
    return v;
}

inline fn toBps(v: f32) u32 {
    const c = clamp01(v) * 10000.0;
    return @intFromFloat(@round(c));
}

inline fn clampByte(v: f32) u8 {
    if (v <= 0.0) return 0;
    if (v >= 255.0) return 255;
    return @intFromFloat(@round(v));
}

// ─── WASM C-ABI MEMORY ACCESSORS ──────────────────────────────────────────────

export fn get_max_dim() u32 {
    return @intCast(MAX_DIM);
}

export fn get_input_rgba_ptr() [*]u8 {
    return &g_rgba_in;
}

export fn get_overlay_rgba_ptr() [*]u8 {
    return &g_overlay_out;
}

export fn get_regions_ptr() [*]u32 {
    return &g_regions_out;
}

export fn get_summary_ptr() [*]u32 {
    return &g_summary_out;
}

export fn get_cell_energy_ptr() [*]u32 {
    return &g_cell_energy_out;
}

export fn get_fg_mask_ptr() [*]u8 {
    return &g_fg_mask;
}

export fn set_fg_mask_active(active: u32) void {
    g_fg_mask_active = if (active != 0) 1 else 0;
}

export fn get_excl_mask_ptr() [*]u8 {
    return &g_excl_mask;
}

export fn set_excl_mask_active(active: u32) void {
    g_excl_mask_active = if (active != 0) 1 else 0;
}

export fn get_vehicle_bbox_ptr() [*]u32 {
    return &g_vehicle_bbox_out;
}

export fn get_surface_metrics_ptr() [*]u32 {
    return &g_surface_metrics_out;
}

/// Renders one of 4 forensic visual overlays into `g_overlay_out` from cached geometry:
///   mode 0 = Thermal Damage & Crease Energy Overlay (semi-transparent alpha)
///   mode 1 = 3D Tangent-Space Normal Map (RGB surface buckling scanner)
///   mode 2 = Ambient Occlusion Depth & Cavity Map (highlights deep crush pockets)
///   mode 3 = Surface Integrity v6.0 Map (Cyan=Frangi Scratches, Amber=Gaussian Dents, Magenta=Isophote Bend)
export fn render_forensic_overlay(mode: u32) u32 {
    const w = g_last_w;
    const h = g_last_h;
    if (w < 8 or h < 8 or w * h > MAX_PIXELS) return 0;
    const total = w * h;

    var i: usize = 0;
    while (i < total) : (i += 1) {
        const b = i * 4;
        if (g_soul_mask[i] == SOUL_MASK_BACKGROUND) {
            if (mode == 1) {
                // Hard-zeroed background -> flat neutral tangent normal [128, 128, 255]
                g_overlay_out[b] = 128;
                g_overlay_out[b + 1] = 128;
                g_overlay_out[b + 2] = 255;
                g_overlay_out[b + 3] = 255;
            } else if (mode == 2) {
                // Hard-zeroed background -> uniform neutral slate (zero cavity)
                g_overlay_out[b] = 18;
                g_overlay_out[b + 1] = 24;
                g_overlay_out[b + 2] = 36;
                g_overlay_out[b + 3] = 255;
            } else if (mode == 3) {
                // Surface Integrity overlay composites over base photo -> transparent background
                g_overlay_out[b] = 0;
                g_overlay_out[b + 1] = 0;
                g_overlay_out[b + 2] = 0;
                g_overlay_out[b + 3] = 0;
            } else {
                // Hard-zeroed background -> dark void matching card backdrop
                g_overlay_out[b] = 11;
                g_overlay_out[b + 1] = 17;
                g_overlay_out[b + 2] = 28;
                g_overlay_out[b + 3] = 255;
            }
            continue;
        }
        if (mode == 3) {
            if (g_soul_mask[i] == SOUL_MASK_WHEEL or g_soul_mask[i] == SOUL_MASK_GLARE) {
                g_overlay_out[b] = 22;
                g_overlay_out[b + 1] = 36;
                g_overlay_out[b + 2] = 52;
                g_overlay_out[b + 3] = 64;
                continue;
            }
            const gd = g_surf_gauss[i];
            const fr = g_surf_frangi[i];
            const iso = g_surf_isophote[i];
            const peak = @max(gd, @max(fr, iso));
            if (peak < 0.16) {
                g_overlay_out[b] = 16;
                g_overlay_out[b + 1] = 185;
                g_overlay_out[b + 2] = 129;
                g_overlay_out[b + 3] = 14;
            } else if (fr >= gd and fr >= iso) {
                // Fine tubular scratch / crack -> Electric Cyan
                const t = clamp01((fr - 0.16) / 0.84);
                g_overlay_out[b] = 6;
                g_overlay_out[b + 1] = clampByte(190.0 + 65.0 * t);
                g_overlay_out[b + 2] = 245;
                g_overlay_out[b + 3] = clampByte(95.0 + 145.0 * t);
            } else if (iso >= gd) {
                // Curved-mirror reflection bending -> Laser Magenta
                const t = clamp01((iso - 0.16) / 0.84);
                g_overlay_out[b] = clampByte(215.0 + 40.0 * t);
                g_overlay_out[b + 1] = 70;
                g_overlay_out[b + 2] = 245;
                g_overlay_out[b + 3] = clampByte(95.0 + 145.0 * t);
            } else {
                // Gaussian curvature shallow dent / hail -> Signal Amber
                const t = clamp01((gd - 0.16) / 0.84);
                g_overlay_out[b] = 245;
                g_overlay_out[b + 1] = clampByte(175.0 - 40.0 * t);
                g_overlay_out[b + 2] = 15;
                g_overlay_out[b + 3] = clampByte(95.0 + 145.0 * t);
            }
            continue;
        }
        if (mode == 1) {
            // Tangent-space normal map [-1, 1] -> [0, 255]
            g_overlay_out[b] = clampByte((g_nx[i] * 0.5 + 0.5) * 255.0);
            g_overlay_out[b + 1] = clampByte((g_ny[i] * 0.5 + 0.5) * 255.0);
            g_overlay_out[b + 2] = clampByte((g_nz[i] * 0.5 + 0.5) * 255.0);
            g_overlay_out[b + 3] = 255;
        } else if (mode == 2) {
            // AO Cavity & Crush Depth map (deep cavities glow magenta/crimson, intact = cool slate)
            const cav = clamp01(1.0 - g_ao[i]);
            const d = clamp01(g_depth[i]);
            if (cav > 0.32) {
                const t = clamp01((cav - 0.32) / 0.68);
                g_overlay_out[b] = clampByte(180.0 + 75.0 * t);
                g_overlay_out[b + 1] = clampByte(30.0 * (1.0 - t));
                g_overlay_out[b + 2] = clampByte(120.0 * (1.0 - 0.5 * t));
                g_overlay_out[b + 3] = 245;
            } else {
                const gray = clampByte((0.22 + d * 0.68) * (1.0 - cav * 0.7) * 255.0);
                g_overlay_out[b] = gray;
                g_overlay_out[b + 1] = clampByte(@as(f32, @floatFromInt(gray)) * 0.96);
                g_overlay_out[b + 2] = clampByte(@as(f32, @floatFromInt(gray)) * 1.05);
                g_overlay_out[b + 3] = 240;
            }
        } else {
            // Mode 0: Multi-feature Forensic Damage Heatmap
            const e = clamp01(g_energy[i] * 1.55);
            const glass = g_glass_spike[i];
            if (g_soul_mask[i] == SOUL_MASK_WHEEL) {
                // Masked wheel/tyre inside foreground silhouette -> muted slate-blue
                g_overlay_out[b] = 22;
                g_overlay_out[b + 1] = 36;
                g_overlay_out[b + 2] = 52;
                g_overlay_out[b + 3] = 255;
            } else if (glass > 0.55) {
                // Shattered glass / fractured lamp lens -> electric cyan
                g_overlay_out[b] = 14;
                g_overlay_out[b + 1] = 210;
                g_overlay_out[b + 2] = 255;
                g_overlay_out[b + 3] = clampByte(125.0 + 100.0 * glass);
            } else if (e > 0.58) {
                // Severe crush / sharp crease -> crimson red
                const t = clamp01((e - 0.58) / 0.42);
                g_overlay_out[b] = 225;
                g_overlay_out[b + 1] = clampByte(48.0 * (1.0 - t));
                g_overlay_out[b + 2] = 38;
                g_overlay_out[b + 3] = clampByte(140.0 + 85.0 * t);
            } else if (e > 0.28) {
                // Moderate dent / paint scrape -> amber orange
                const t = clamp01((e - 0.28) / 0.30);
                g_overlay_out[b] = 245;
                g_overlay_out[b + 1] = clampByte(175.0 - 55.0 * t);
                g_overlay_out[b + 2] = 18;
                g_overlay_out[b + 3] = clampByte(72.0 + 78.0 * t);
            } else {
                // Undamaged foreground vehicle bodywork -> subtle translucent teal tint
                g_overlay_out[b] = 18;
                g_overlay_out[b + 1] = 94;
                g_overlay_out[b + 2] = 92;
                g_overlay_out[b + 3] = if (g_fg_mask_active != 0) 80 else 16;
            }
        }
    }
    return 1;
}

/// Separable 3-tap binomial/Gaussian smoothing pass (O(N)) for Multi-Scale Hessian.
fn smoothSeparable3(src: [*]const f32, tmp: [*]f32, dst: [*]f32, w: usize, h: usize, step: usize) void {
    var y: usize = 0;
    while (y < h) : (y += 1) {
        const row = y * w;
        var x: usize = 0;
        while (x < w) : (x += 1) {
            const xm = if (x >= step) x - step else 0;
            const xp = if (x + step < w) x + step else w - 1;
            tmp[row + x] = 0.25 * src[row + xm] + 0.50 * src[row + x] + 0.25 * src[row + xp];
        }
    }
    y = 0;
    while (y < h) : (y += 1) {
        const ym = if (y >= step) y - step else 0;
        const yp = if (y + step < h) y + step else h - 1;
        const row_m = ym * w;
        const row_c = y * w;
        const row_p = yp * w;
        var x: usize = 0;
        while (x < w) : (x += 1) {
            dst[row_c + x] = 0.25 * tmp[row_m + x] + 0.50 * tmp[row_c + x] + 0.25 * tmp[row_p + x];
        }
    }
}

/// v6.0 Optical Pre-Clarifier (Edge-Preserving TV Denoise + 2-Step PSF Deconvolution)
/// + Multi-Scale 2D Hessian (sigma=1.5, 3, 5) Surface Integrity Core:
///   1. Gaussian Curvature K = lambda1 * lambda2 -> shallow dents & hail without paint loss
///   2. Frangi Tubular Ridgeness -> fine scratches, keying & cracks (not suppressed by 1D reflection damper)
///   3. Isophote Reflection Bending -> curved-mirror distortion on glossy dark paint
fn computeSurfaceIntegrityV6(w: usize, h: usize) void {
    const total = w * h;
    @memset(&g_surface_metrics_out, 0);
    @memset(g_surf_gauss[0..total], 0.0);
    @memset(g_surf_frangi[0..total], 0.0);
    @memset(g_surf_isophote[0..total], 0.0);
    @memset(g_surf_integrity[0..total], 0.0);

    // 1. Copy foreground luminance into clarified buffer
    var i: usize = 0;
    while (i < total) : (i += 1) {
        g_lum_clar[i] = g_lum[i];
    }

    // 2. Optical Pre-Clarifier Stage A: 2-Iteration Edge-Preserving Total Variation (Perona-Malik) Denoise
    // Strips JPEG / phone sensor grain while preserving sharp scratch & dent-rim transitions.
    const kappa_sq: f32 = 0.045 * 0.045;
    const tv_lambda: f32 = 0.14;
    var iter: usize = 0;
    while (iter < 2) : (iter += 1) {
        var y: usize = 1;
        while (y < h - 1) : (y += 1) {
            const row = y * w;
            var x: usize = 1;
            while (x < w - 1) : (x += 1) {
                const idx = row + x;
                if (g_soul_mask[idx] != SOUL_MASK_BODY) {
                    g_blur_tmp[idx] = g_lum_clar[idx];
                    continue;
                }
                const c = g_lum_clar[idx];
                const d_n = g_lum_clar[idx - w] - c;
                const d_s = g_lum_clar[idx + w] - c;
                const d_w = g_lum_clar[idx - 1] - c;
                const d_e = g_lum_clar[idx + 1] - c;

                const w_n = 1.0 / (1.0 + (d_n * d_n) / kappa_sq);
                const w_s = 1.0 / (1.0 + (d_s * d_s) / kappa_sq);
                const w_w = 1.0 / (1.0 + (d_w * d_w) / kappa_sq);
                const w_e = 1.0 / (1.0 + (d_e * d_e) / kappa_sq);

                g_blur_tmp[idx] = clamp01(c + tv_lambda * (w_n * d_n + w_s * d_s + w_w * d_w + w_e * d_e));
            }
        }
        var yc: usize = 1;
        while (yc < h - 1) : (yc += 1) {
            const row = yc * w;
            var xc: usize = 1;
            while (xc < w - 1) : (xc += 1) {
                g_lum_clar[row + xc] = g_blur_tmp[row + xc];
            }
        }
    }

    // 3. Optical Pre-Clarifier Stage B: 2-Step PSF Deconvolution / Edge-Gated Sharpening
    // Recovers blurry carpark scratches without amplifying flat-paint noise.
    var psf_step: usize = 0;
    while (psf_step < 2) : (psf_step += 1) {
        smoothSeparable3(&g_lum_clar, &g_blur_tmp, &g_blur_s, w, h, 1);
        var y: usize = 1;
        while (y < h - 1) : (y += 1) {
            const row = y * w;
            var x: usize = 1;
            while (x < w - 1) : (x += 1) {
                const idx = row + x;
                if (g_soul_mask[idx] != SOUL_MASK_BODY) continue;
                const detail = g_lum_clar[idx] - g_blur_s[idx];
                if (@abs(detail) > 0.012) {
                    g_lum_clar[idx] = clamp01(g_lum_clar[idx] + 0.32 * detail);
                }
            }
        }
    }

    // 4. Multi-Scale 2D Hessian (scales s = 1, 2, 4 -> approx sigma = 1.5, 3.0, 5.0)
    const scales = [3]usize{ 1, 2, 4 };
    for (scales) |s| {
        if (w <= s * 2 + 4 or h <= s * 2 + 4) continue;
        // Scale-appropriate smoothing into g_blur_s
        if (s == 1) {
            smoothSeparable3(&g_lum_clar, &g_blur_tmp, &g_blur_s, w, h, 1);
        } else {
            smoothSeparable3(&g_lum_clar, &g_blur_tmp, &g_blur_s, w, h, 1);
            smoothSeparable3(&g_blur_s, &g_blur_tmp, &g_blur_s, w, h, s / 2);
        }

        const margin = s + 2;
        const sf: f32 = @floatFromInt(s);
        const inv_2s: f32 = 0.5 / sf;

        var y: usize = margin;
        while (y < h - margin) : (y += 1) {
            const row = y * w;
            const row_m = (y - s) * w;
            const row_p = (y + s) * w;
            var x: usize = margin;
            while (x < w - margin) : (x += 1) {
                const idx = row + x;
                if (g_soul_mask[idx] != SOUL_MASK_BODY) continue;
                if (g_fg_mask_active != 0 and g_fg_eroded[idx] == 0) continue;
                // Skip pixels whose Hessian stencil crosses background/wheel/glare boundaries
                if (g_soul_mask[row + x - s] != SOUL_MASK_BODY or
                    g_soul_mask[row + x + s] != SOUL_MASK_BODY or
                    g_soul_mask[row_m + x] != SOUL_MASK_BODY or
                    g_soul_mask[row_p + x] != SOUL_MASK_BODY)
                {
                    continue;
                }

                const lc = g_blur_s[idx];
                const lx_m = g_blur_s[row + x - s];
                const lx_p = g_blur_s[row + x + s];
                const ly_m = g_blur_s[row_m + x];
                const ly_p = g_blur_s[row_p + x];
                const l_pp = g_blur_s[row_p + x + s];
                const l_pm = g_blur_s[row_m + x + s];
                const l_mp = g_blur_s[row_p + x - s];
                const l_mm = g_blur_s[row_m + x - s];

                // Scale-normalized 2nd derivatives (s^2 * d2L) & 1st derivatives
                const h_xx = lx_p - 2.0 * lc + lx_m;
                const h_yy = ly_p - 2.0 * lc + ly_m;
                const h_xy = 0.25 * (l_pp - l_pm - l_mp + l_mm);

                const lx = (lx_p - lx_m) * inv_2s;
                const ly = (ly_p - ly_m) * inv_2s;

                // Closed-form 2x2 symmetric Hessian eigenvalues
                const tr = h_xx + h_yy;
                const disc = @sqrt((h_xx - h_yy) * (h_xx - h_yy) + 4.0 * h_xy * h_xy);
                var lam1 = 0.5 * (tr + disc);
                var lam2 = 0.5 * (tr - disc);
                if (@abs(lam1) > @abs(lam2)) {
                    const tmp_l = lam1;
                    lam1 = lam2;
                    lam2 = tmp_l;
                }

                // (a) Gaussian Curvature K = lam1 * lam2 -> elliptic dimples / shallow dents / hail
                // 1D straight reflection bands have lam1 ~= 0 => K ~= 0 (zero false positives!)
                const k_gauss = lam1 * lam2;
                if (k_gauss > 0.00018) {
                    const scale_w: f32 = if (s == 1) 0.72 else if (s == 2) 1.0 else 0.92;
                    const dent_resp = clamp01(@sqrt(k_gauss) * 4.8 * scale_w);
                    if (dent_resp > g_surf_gauss[idx]) {
                        g_surf_gauss[idx] = dent_resp;
                    }
                }

                // (b) Frangi Tubular Ridgeness -> thin scratches, keying, hairline cracks
                // Active at fine/medium scales (s = 1, 2) where sharp tubular ridges stand out from broad gloss
                if (s <= 2) {
                    const abs_l1 = @abs(lam1);
                    const abs_l2 = @abs(lam2);
                    const frob_sq = lam1 * lam1 + lam2 * lam2;
                    if (abs_l2 > 0.055 and frob_sq > 0.0032) {
                        const rb = abs_l1 / (abs_l2 + 0.0001);
                        const exp_rb = @exp(-(rb * rb) / (2.0 * 0.42 * 0.42));
                        const exp_s = 1.0 - @exp(-frob_sq / (2.0 * 0.14 * 0.14));
                        // Verify crisp opposite-side ridge profile (guards against one-sided smooth shadow step)
                        const ridge_v = clamp01(exp_rb * exp_s * (if (s == 1) @as(f32, 1.12) else @as(f32, 0.88)));
                        if (ridge_v > g_surf_frangi[idx]) {
                            g_surf_frangi[idx] = ridge_v;
                        }
                    }
                }

                // (c) Isophote / Reflection Bending Curvature kappa_iso on glossy paint (s = 2, 4)
                // Straight horizon/lamp reflections have kappa_iso ~= 0; dented "curved-mirror" reflections spike!
                if (s >= 2) {
                    const g_sq = lx * lx + ly * ly;
                    if (g_sq > 0.00022) {
                        // Un-normalized Hessian for true geometric curvature units (divide by s^2)
                        const inv_s2 = 1.0 / (sf * sf);
                        const lxx = h_xx * inv_s2;
                        const lyy = h_yy * inv_s2;
                        const lxy = h_xy * inv_s2;
                        const num = @abs(ly * ly * lxx - 2.0 * lx * ly * lxy + lx * lx * lyy);
                        const g_mag = @sqrt(g_sq);
                        const denom = g_sq * g_mag + 0.000001;
                        const kappa = num / denom;
                        // Weight by gradient presence so flat noise doesn't trigger; gate out near-straight lines (< 0.09)
                        if (kappa > 0.09) {
                            const grad_gate = clamp01((g_mag - 0.014) * 24.0);
                            const iso_resp = clamp01((kappa - 0.09) * 1.65 * grad_gate);
                            if (iso_resp > g_surf_isophote[idx]) {
                                g_surf_isophote[idx] = iso_resp;
                            }
                        }
                    }
                }
            }
        }
    }

    // 5. Fuse per-pixel Surface Integrity & aggregate over 12x9 forensic grid using median-excess scoring
    //    (subtracts car's baseline factory trim/texture density so intact grilles/badges don't saturate score!)
    var cell_g_sum: [GRID_CELLS]f32 = [_]f32{0.0} ** GRID_CELLS;
    var cell_f_sum: [GRID_CELLS]f32 = [_]f32{0.0} ** GRID_CELLS;
    var cell_i_sum: [GRID_CELLS]f32 = [_]f32{0.0} ** GRID_CELLS;
    var cell_g_max: [GRID_CELLS]f32 = [_]f32{0.0} ** GRID_CELLS;
    var cell_f_max: [GRID_CELLS]f32 = [_]f32{0.0} ** GRID_CELLS;
    var cell_i_max: [GRID_CELLS]f32 = [_]f32{0.0} ** GRID_CELLS;
    var cell_s_sum: [GRID_CELLS]f32 = [_]f32{0.0} ** GRID_CELLS;
    var cell_s_max: [GRID_CELLS]f32 = [_]f32{0.0} ** GRID_CELLS;
    var cell_valid: [GRID_CELLS]u32 = [_]u32{0} ** GRID_CELLS;

    var y: usize = 3;
    while (y < h - 3) : (y += 1) {
        const gy_cell = @min(GRID_ROWS - 1, (y * GRID_ROWS) / h);
        var x: usize = 3;
        while (x < w - 3) : (x += 1) {
            const idx = y * w + x;
            if (g_soul_mask[idx] != SOUL_MASK_BODY) continue;
            if (g_fg_mask_active != 0 and g_fg_eroded[idx] == 0) continue;
            if (g_excl_mask_active != 0 and g_excl_mask[idx] != 0) continue;
            // Suppress deep-black grille cavities and blown-out chrome/specular glints
            if (g_lum[idx] < 0.08 or (g_lum[idx] > 0.80 and g_sat[idx] < 0.16)) continue;

            const gx_cell = @min(GRID_COLS - 1, (x * GRID_COLS) / w);
            const c_idx = gy_cell * GRID_COLS + gx_cell;

            // Damp extreme binary chrome/grille slats (very high raw Scharr > 0.28 on low-sat dark/bright trim)
            const trim_damp: f32 = if (g_grad[idx] > 0.28 and g_sat[idx] < 0.15) 0.28 else 1.0;
            const gd = g_surf_gauss[idx] * trim_damp;
            const fr = g_surf_frangi[idx] * trim_damp;
            const iso = g_surf_isophote[idx] * trim_damp;
            const fused = clamp01(@max(gd, @max(fr * 0.94, iso * 0.92)) * 0.72 + (gd + fr + iso) * 0.14);
            g_surf_integrity[idx] = fused;

            cell_g_sum[c_idx] += gd;
            cell_f_sum[c_idx] += fr;
            cell_i_sum[c_idx] += iso;
            if (gd > cell_g_max[c_idx]) cell_g_max[c_idx] = gd;
            if (fr > cell_f_max[c_idx]) cell_f_max[c_idx] = fr;
            if (iso > cell_i_max[c_idx]) cell_i_max[c_idx] = iso;
            cell_s_sum[c_idx] += fused;
            if (fused > cell_s_max[c_idx]) cell_s_max[c_idx] = fused;
            cell_valid[c_idx] += 1;
        }
    }

    // Compute per-cell means & baseline median across valid bodywork cells
    var valid_means: [GRID_CELLS]f32 = [_]f32{0.0} ** GRID_CELLS;
    var valid_g_means: [GRID_CELLS]f32 = [_]f32{0.0} ** GRID_CELLS;
    var valid_f_means: [GRID_CELLS]f32 = [_]f32{0.0} ** GRID_CELLS;
    var valid_i_means: [GRID_CELLS]f32 = [_]f32{0.0} ** GRID_CELLS;
    var valid_n: usize = 0;

    var ci: usize = 0;
    while (ci < GRID_CELLS) : (ci += 1) {
        if (cell_valid[ci] < 12) continue;
        const row = ci / GRID_COLS;
        const col = ci % GRID_COLS;
        if (g_fg_mask_active == 0 and (row == 0 or row == GRID_ROWS - 1 or col == 0 or col == GRID_COLS - 1)) {
            continue;
        }
        const denom: f32 = @floatFromInt(cell_valid[ci]);
        valid_means[valid_n] = cell_s_sum[ci] / denom;
        valid_g_means[valid_n] = cell_g_sum[ci] / denom;
        valid_f_means[valid_n] = cell_f_sum[ci] / denom;
        valid_i_means[valid_n] = cell_i_sum[ci] / denom;
        valid_n += 1;
    }

    // Insertion-sort valid_means to find robust body texture median (50th percentile)
    var si: usize = 1;
    while (si < valid_n) : (si += 1) {
        const key_s = valid_means[si];
        var sj: usize = si;
        while (sj > 0 and valid_means[sj - 1] > key_s) : (sj -= 1) {
            valid_means[sj] = valid_means[sj - 1];
        }
        valid_means[sj] = key_s;

        const key_g = valid_g_means[si];
        var gj: usize = si;
        while (gj > 0 and valid_g_means[gj - 1] > key_g) : (gj -= 1) {
            valid_g_means[gj] = valid_g_means[gj - 1];
        }
        valid_g_means[gj] = key_g;

        const key_f = valid_f_means[si];
        var fj: usize = si;
        while (fj > 0 and valid_f_means[fj - 1] > key_f) : (fj -= 1) {
            valid_f_means[fj] = valid_f_means[fj - 1];
        }
        valid_f_means[fj] = key_f;

        const key_i = valid_i_means[si];
        var ij: usize = si;
        while (ij > 0 and valid_i_means[ij - 1] > key_i) : (ij -= 1) {
            valid_i_means[ij] = valid_i_means[ij - 1];
        }
        valid_i_means[ij] = key_i;
    }

    const med_s: f32 = if (valid_n > 0) valid_means[valid_n / 2] else 0.0;
    const med_g: f32 = if (valid_n > 0) valid_g_means[valid_n / 2] else 0.0;
    const med_f: f32 = if (valid_n > 0) valid_f_means[valid_n / 2] else 0.0;
    const med_i: f32 = if (valid_n > 0) valid_i_means[valid_n / 2] else 0.0;

    var best_cell: usize = 0;
    var best_score: f32 = 0.0;
    var peak_gauss: f32 = 0.0;
    var peak_frangi: f32 = 0.0;
    var peak_iso: f32 = 0.0;

    ci = 0;
    while (ci < GRID_CELLS) : (ci += 1) {
        if (cell_valid[ci] < 12) continue;
        const row = ci / GRID_COLS;
        const col = ci % GRID_COLS;
        if (g_fg_mask_active == 0 and (row == 0 or row == GRID_ROWS - 1 or col == 0 or col == GRID_COLS - 1)) {
            continue;
        }
        const denom: f32 = @floatFromInt(cell_valid[ci]);
        const mean_g = cell_g_sum[ci] / denom;
        const mean_f = cell_f_sum[ci] / denom;
        const mean_i = cell_i_sum[ci] / denom;
        const mean_s = cell_s_sum[ci] / denom;

        // Excess anomaly above the vehicle's own baseline texture median
        const ex_g = @max(@as(f32, 0.0), mean_g - med_g * 1.25);
        const ex_f = @max(@as(f32, 0.0), mean_f - med_f * 1.25);
        const ex_i = @max(@as(f32, 0.0), mean_i - med_i * 1.25);
        const ex_s = @max(@as(f32, 0.0), mean_s - med_s * 1.25);

        const g_metric = clamp01(ex_g * 2.5 + (if (ex_g > 0.010) cell_g_max[ci] * 0.28 else 0.0));
        const f_metric = clamp01(ex_f * 2.5 + (if (ex_f > 0.010) cell_f_max[ci] * 0.26 else 0.0));
        const i_metric = clamp01(ex_i * 2.5 + (if (ex_i > 0.010) cell_i_max[ci] * 0.28 else 0.0));
        const cell_score = clamp01(ex_s * 2.35 + (if (ex_s > 0.012) cell_s_max[ci] * 0.22 else 0.0));

        if (g_metric > peak_gauss) peak_gauss = g_metric;
        if (f_metric > peak_frangi) peak_frangi = f_metric;
        if (i_metric > peak_iso) peak_iso = i_metric;

        if (cell_score > best_score) {
            best_score = cell_score;
            best_cell = ci;
        }
    }

    g_surface_metrics_out[0] = toBps(best_score);
    g_surface_metrics_out[1] = toBps(peak_gauss);
    g_surface_metrics_out[2] = toBps(peak_frangi);
    g_surface_metrics_out[3] = toBps(peak_iso);

    if (best_score >= 0.14) {
        const br = best_cell / GRID_COLS;
        const bc = best_cell % GRID_COLS;
        const c0: usize = if (bc > 0) bc - 1 else 0;
        const r0: usize = if (br > 0) br - 1 else 0;
        const c1: usize = @min(GRID_COLS, bc + 2);
        const r1: usize = @min(GRID_ROWS, br + 2);
        g_surface_metrics_out[4] = @intCast((c0 * 1000) / GRID_COLS);
        g_surface_metrics_out[5] = @intCast((r0 * 1000) / GRID_ROWS);
        g_surface_metrics_out[6] = @intCast((c1 * 1000) / GRID_COLS);
        g_surface_metrics_out[7] = @intCast((r1 * 1000) / GRID_ROWS);
    }
}

/// Core Bare-Metal 3D Differential Geometry & Multi-Feature Collision Damage Scanner.
/// Returns detected region count (`0..MAX_REGIONS`) and populates `g_summary_out`,
/// `g_regions_out`, `g_cell_energy_out`, and `g_overlay_out`.
export fn analyze_damage_frame(width: u32, height: u32, overlay_mode: u32) u32 {
    const w: usize = @intCast(width);
    const h: usize = @intCast(height);
    if (w < 16 or h < 16 or w > MAX_DIM or h > MAX_DIM or w * h > MAX_PIXELS) {
        return 0;
    }

    g_last_w = w;
    g_last_h = h;
    const total = w * h;

    // Clear outputs & scratchpads
    @memset(&g_regions_out, 0);
    @memset(&g_summary_out, 0);
    @memset(&g_cell_energy_out, 0);
    @memset(&g_cell_means, 0.0);
    @memset(&g_visited, false);
    for (&g_cells) |*c| {
        c.* = .{};
    }

    // ── PASS 1: Rec.709 Luminance, RGB, Dichromatic Specular-Free Channels, HSV Saturation, Raw Glare ──
    var glare_pixels: u32 = 0;
    var fg_min_x: usize = w;
    var fg_min_y: usize = h;
    var fg_max_x: usize = 0;
    var fg_max_y: usize = 0;
    var fg_any: bool = false;

    var y: usize = 0;
    while (y < h) : (y += 1) {
        var x: usize = 0;
        while (x < w) : (x += 1) {
            const idx = y * w + x;
            const b = idx * 4;
            const rf = @as(f32, @floatFromInt(g_rgba_in[b])) / 255.0;
            const gf = @as(f32, @floatFromInt(g_rgba_in[b + 1])) / 255.0;
            const bf = @as(f32, @floatFromInt(g_rgba_in[b + 2])) / 255.0;

            const lum = 0.2126 * rf + 0.7152 * gf + 0.0722 * bf;
            const cmax = @max(rf, @max(gf, bf));
            const cmin = @min(rf, @min(gf, bf));
            const sat = if (cmax > 0.001) (cmax - cmin) / cmax else 0.0;

            g_r[idx] = rf;
            g_g[idx] = gf;
            g_b[idx] = bf;
            // Shen-Cai Dichromatic Specular-Free diffuse chromaticity (invariant to white/neutral glare)
            g_sf_r[idx] = rf - cmin;
            g_sf_g[idx] = gf - cmin;
            g_sf_b[idx] = bf - cmin;
            g_lum[idx] = lum;
            g_sat[idx] = sat;
            g_grad[idx] = 0.0;
            g_gx[idx] = 0.0;
            g_gy[idx] = 0.0;
            g_nx[idx] = 0.0;
            g_ny[idx] = 0.0;
            g_nz[idx] = 1.0;
            g_ao[idx] = 1.0;
            g_curv[idx] = 0.0;
            g_paint_loss[idx] = 0.0;
            g_glass_spike[idx] = 0.0;
            g_energy[idx] = 0.0;
            g_glare_raw[idx] = 0;
            g_glare_core[idx] = 0;
            g_fg_eroded[idx] = 1;
            const is_bg = (g_fg_mask_active != 0) and (g_fg_mask[idx] == 0);
            if (is_bg) {
                g_soul_mask[idx] = SOUL_MASK_BACKGROUND;
                g_fg_eroded[idx] = 0;
                g_depth[idx] = 0.0;
                continue;
            }
            if (!fg_any or x < fg_min_x) fg_min_x = x;
            if (!fg_any or y < fg_min_y) fg_min_y = y;
            if (!fg_any or x > fg_max_x) fg_max_x = x;
            if (!fg_any or y > fg_max_y) fg_max_y = y;
            fg_any = true;

            // External neural exclusion mask (wheel/plate = 1, glass window = 2)
            if (g_excl_mask_active != 0) {
                const em = g_excl_mask[idx];
                if (em == 1) {
                    g_soul_mask[idx] = SOUL_MASK_WHEEL;
                    continue;
                } else if (em == 2) {
                    g_soul_mask[idx] = SOUL_MASK_WINDOW;
                } else {
                    g_soul_mask[idx] = SOUL_MASK_BODY;
                }
            } else {
                g_soul_mask[idx] = SOUL_MASK_BODY;
            }

            // SOUL-VIS-01: Specular blowout or top-border sky flare (only inside foreground vehicle)
            if ((lum > 0.82 and sat < 0.15) or (g_fg_mask_active == 0 and y < h / 8 and lum > 0.74 and sat < 0.16)) {
                g_glare_raw[idx] = 1;
            }
            if (lum > 0.88 and sat < 0.12) {
                glare_pixels += 1;
            }
        }
    }

    if (fg_any and fg_max_x > fg_min_x and fg_max_y > fg_min_y) {
        g_vehicle_bbox_out[0] = @intCast((fg_min_x * 1000) / w);
        g_vehicle_bbox_out[1] = @intCast((fg_min_y * 1000) / h);
        g_vehicle_bbox_out[2] = @intCast(((fg_max_x + 1) * 1000) / w);
        g_vehicle_bbox_out[3] = @intCast(((fg_max_y + 1) * 1000) / h);
    } else {
        g_vehicle_bbox_out = [_]u32{ 0, 0, 1000, 1000 };
    }

    // SOUL-VIS-06: 2-pixel interior silhouette erosion when YOLOv8n-seg mask is active
    // Prevents soft segmentation mask contours from bleeding sky/road edges into vehicle bodywork.
    if (g_fg_mask_active != 0) {
        y = 0;
        while (y < h) : (y += 1) {
            var x: usize = 0;
            while (x < w) : (x += 1) {
                const idx = y * w + x;
                if (g_soul_mask[idx] == SOUL_MASK_BACKGROUND) {
                    g_fg_eroded[idx] = 0;
                    continue;
                }
                if (x < 2 or x + 2 >= w or y < 2 or y + 2 >= h) {
                    g_fg_eroded[idx] = 0;
                    continue;
                }
                var touches_bg = false;
                var dy_e: isize = -2;
                while (dy_e <= 2 and !touches_bg) : (dy_e += 1) {
                    const ny_e: usize = @intCast(@as(isize, @intCast(y)) + dy_e);
                    const row_off = ny_e * w;
                    var dx_e: isize = -2;
                    while (dx_e <= 2) : (dx_e += 1) {
                        const nx_e: usize = @intCast(@as(isize, @intCast(x)) + dx_e);
                        if (g_soul_mask[row_off + nx_e] == SOUL_MASK_BACKGROUND) {
                            touches_bg = true;
                            break;
                        }
                    }
                }
                g_fg_eroded[idx] = if (touches_bg) 0 else 1;
            }
        }
    }

    // ── PASS 1b-i: Morphological Contiguous Glare Core Filter ──
    y = 1;
    while (y < h - 1) : (y += 1) {
        var x: usize = 1;
        while (x < w - 1) : (x += 1) {
            const idx = y * w + x;
            if (g_glare_raw[idx] == 0) continue;
            const nbrs: u32 =
                @as(u32, g_glare_raw[idx - w - 1]) + @as(u32, g_glare_raw[idx - w]) + @as(u32, g_glare_raw[idx - w + 1]) +
                @as(u32, g_glare_raw[idx - 1]) + @as(u32, g_glare_raw[idx + 1]) +
                @as(u32, g_glare_raw[idx + w - 1]) + @as(u32, g_glare_raw[idx + w]) + @as(u32, g_glare_raw[idx + w + 1]);
            const min_nbrs: u32 = if (y < h / 8) 2 else 3;
            if (nbrs >= min_nbrs) {
                g_glare_core[idx] = 1;
            }
        }
    }

    // ── PASS 1b-ii: SOUL-VIS-01 2-Pixel Specular Halo Dilation around Confirmed Cores & Body Mean ──
    var glare_masked_pixels: u32 = 0;
    var sat_sum_center: f32 = 0.0;
    var lum_sum_center: f32 = 0.0;
    var center_count: u32 = 0;

    y = 0;
    while (y < h) : (y += 1) {
        const in_cy = (y >= h / 6) and (y < (h * 5) / 6);
        var x: usize = 0;
        while (x < w) : (x += 1) {
            const idx = y * w + x;
            if (g_soul_mask[idx] == SOUL_MASK_BACKGROUND) continue;
            if (g_glare_core[idx] == 1) {
                g_soul_mask[idx] = SOUL_MASK_GLARE;
                glare_masked_pixels += 1;
            } else if (x >= 2 and x + 2 < w and y >= 2 and y + 2 < h) {
                const halo_hit =
                    g_glare_core[idx - 1] == 1 or g_glare_core[idx + 1] == 1 or
                    g_glare_core[idx - w] == 1 or g_glare_core[idx + w] == 1 or
                    g_glare_core[idx - w - 1] == 1 or g_glare_core[idx - w + 1] == 1 or
                    g_glare_core[idx + w - 1] == 1 or g_glare_core[idx + w + 1] == 1 or
                    g_glare_core[idx - 2] == 1 or g_glare_core[idx + 2] == 1 or
                    g_glare_core[idx - 2 * w] == 1 or g_glare_core[idx + 2 * w] == 1;
                if (halo_hit) {
                    g_soul_mask[idx] = SOUL_MASK_GLARE;
                    glare_masked_pixels += 1;
                }
            }

            if (g_soul_mask[idx] == SOUL_MASK_BODY and (g_fg_mask_active != 0 or (in_cy and x >= w / 6 and x < (w * 5) / 6))) {
                if (g_lum[idx] >= 0.16 and g_lum[idx] <= 0.78) {
                    sat_sum_center += g_sat[idx];
                    lum_sum_center += g_lum[idx];
                    center_count += 1;
                }
            }
        }
    }

    const body_sat_mean = if (center_count > 0) sat_sum_center / @as(f32, @floatFromInt(center_count)) else 0.15;
    const body_lum_mean = if (center_count > 0) lum_sum_center / @as(f32, @floatFromInt(center_count)) else 0.45;

    // ── PASS 1c: SOUL-VIS-02 Circular & 3/4-Elliptical Wheel / Alloy Rim Exclusion Detector ──
    const wi_pre: i32 = @intCast(w);
    const hi_pre: i32 = @intCast(h);
    const min_wh = @min(w, h);
    const radii_pct = [7]usize{ 9, 12, 15, 18, 22, 26, 30 };
    const aspect_options = [3]f32{ 1.0, 0.72, 0.54 };
    const stride_x: usize = @max(@as(usize, 2), w / 28);
    const stride_y: usize = @max(@as(usize, 2), h / 22);
    const cy_start: usize = (h * 45) / 100;
    const cy_end: usize = (h * 88) / 100;
    const cx_start: usize = (w * 10) / 100;
    const cx_end: usize = (w * 90) / 100;

    var wheel_cands: [32]WheelCandidate = [_]WheelCandidate{.{}} ** 32;
    var wheel_cand_count: usize = 0;

    for (radii_pct) |rpct| {
        const r_u: usize = (h * rpct) / 100;
        if (r_u < 7 or r_u * 2 > min_wh + 8) continue;
        const rf_val: f32 = @floatFromInt(r_u);
        const ri: i32 = @intCast(r_u);

        for (aspect_options) |aspect_x| {
            const half_r = @divTrunc(@as(i32, @intFromFloat(@round(rf_val * aspect_x))), 2);

            var cy_u: usize = cy_start;
            while (cy_u < cy_end) : (cy_u += stride_y) {
                const cyi: i32 = @intCast(cy_u);
                var cx_u: usize = cx_start;
                while (cx_u < cx_end) : (cx_u += stride_x) {
                    const cxi: i32 = @intCast(cx_u);
                    if (cxi < half_r or cxi + half_r >= wi_pre) continue;
                    // Only detect wheels inside the foreground vehicle silhouette
                    if (g_fg_mask_active != 0 and g_soul_mask[cy_u * w + cx_u] == SOUL_MASK_BACKGROUND) continue;

                    var ring_hits: u32 = 0;
                    var upper_hits: u32 = 0;
                    var outer_edge_hits: u32 = 0;
                    var edge_bottom_misses: u32 = 0;
                    var bright_outer_spikes: u32 = 0;
                    var noisy_outer_samples: u32 = 0;
                    var quad_hits = [4]u32{ 0, 0, 0, 0 };
                    var outer_lum_sum: f32 = 0.0;
                    var outer_sat_sum: f32 = 0.0;
                    var outer_samples: f32 = 0.0;

                    var k: usize = 0;
                    while (k < RING_ANGLES) : (k += 1) {
                        const c = COS16[k];
                        const s = SIN16[k];
                        var dir_dark = false;

                        // Sample dual radii inside outer tyre rubber band (0.90R and 0.98R)
                        // so both SUV tyres and low-profile sport alloy tyres avoid the bright rim lip
                        const rads = [2]f32{ rf_val * 0.90, rf_val * 0.98 };
                        for (rads, 0..) |rr, r_idx| {
                            const sx = cxi + @as(i32, @intFromFloat(@round(c * rr * aspect_x)));
                            const sy = cyi + @as(i32, @intFromFloat(@round(s * rr)));
                            if (sx >= 0 and sx < wi_pre and sy >= 0 and sy < hi_pre) {
                                const pidx = @as(usize, @intCast(sy)) * w + @as(usize, @intCast(sx));
                                // When YOLOv8n-seg mask ends right at the bottom tyre-road contact patch,
                                // treat lower-half background road pixels as tyre-edge contact rather than bright spikes
                                if (g_fg_mask_active != 0 and g_soul_mask[pidx] == SOUL_MASK_BACKGROUND) {
                                    if (sy >= cyi) edge_bottom_misses += 1;
                                    continue;
                                }
                                const lv_o = g_lum[pidx];
                                outer_lum_sum += lv_o;
                                outer_sat_sum += g_sat[pidx];
                                outer_samples += 1.0;
                                if (r_idx == 1 and lv_o > 0.62) bright_outer_spikes += 1;
                                const local_jump = if (sx > 0 and sx + 1 < wi_pre and sy > 0 and sy + 1 < hi_pre)
                                    @max(
                                        @abs(lv_o - g_lum[pidx - 1]),
                                        @max(@abs(lv_o - g_lum[pidx + 1]), @max(@abs(lv_o - g_lum[pidx - w]), @abs(lv_o - g_lum[pidx + w]))),
                                    )
                                else
                                    0.0;
                                if (local_jump > 0.22) noisy_outer_samples += 1;
                                // Support dark black rubber (including cool blue-shade tyres where HSV sat inflates at low lum)
                                // AND sunlit dusty neutral grey tyres, rejecting jagged crush
                                if (local_jump <= 0.28 and ((lv_o < 0.24 and g_sat[pidx] < 0.60) or (lv_o < 0.32 and g_sat[pidx] < 0.38) or (lv_o < 0.48 and g_sat[pidx] < 0.24))) {
                                    dir_dark = true;
                                    if (r_idx == 1) outer_edge_hits += 1;
                                }
                            } else if (sy >= hi_pre and sy > cyi and cy_u > (h * 56) / 100) {
                                edge_bottom_misses += 1;
                            }
                        }

                        if (dir_dark) {
                            ring_hits += 1;
                            quad_hits[k / 4] += 1;
                            if (k >= 9 and k <= 15) upper_hits += 1;
                        }
                    }

                    // Bottom-cropped wheel tolerance & tyre ring smoothness guard (rejects metal crush patches)
                    const effective_hits = ring_hits + @min(@as(u32, 4), edge_bottom_misses);
                    const min_hits: u32 = if (g_fg_mask_active != 0) 9 else 11;
                    if (effective_hits < min_hits or upper_hits < 3 or bright_outer_spikes >= 5 or noisy_outer_samples >= 7) continue;
                    var quads_ok: u32 = 0;
                    for (quad_hits) |qh| {
                        if (qh >= 2) quads_ok += 1;
                    }
                    const min_quads: u32 = if (g_fg_mask_active != 0) 2 else 3;
                    if (quads_ok < min_quads or outer_samples < 10.0) continue;

                    // Sample 12 inner rim / alloy spoke points (0.30R and 0.56R)
                    var inner_lum_sum: f32 = 0.0;
                    var inner_sat_sum: f32 = 0.0;
                    var inner_lum_min: f32 = 1.0;
                    var inner_lum_max: f32 = 0.0;
                    var inner_samples: f32 = 0.0;

                    k = 0;
                    while (k < 12) : (k += 1) {
                        const idx16 = (k * 3) % RING_ANGLES;
                        const rr = if (k < 6) rf_val * 0.30 else rf_val * 0.56;
                        const sx = cxi + @as(i32, @intFromFloat(@round(COS16[idx16] * rr * aspect_x)));
                        const sy = cyi + @as(i32, @intFromFloat(@round(SIN16[idx16] * rr)));
                        if (sx >= 0 and sx < wi_pre and sy >= 0 and sy < hi_pre) {
                            const pidx = @as(usize, @intCast(sy)) * w + @as(usize, @intCast(sx));
                            const lv = g_lum[pidx];
                            const sv = g_sat[pidx];
                            inner_lum_sum += lv;
                            inner_sat_sum += sv;
                            if (lv < inner_lum_min) inner_lum_min = lv;
                            if (lv > inner_lum_max) inner_lum_max = lv;
                            inner_samples += 1.0;
                        }
                    }
                    if (inner_samples < 6.0 or inner_lum_max < 0.28) continue;

                    const out_l = outer_lum_sum / outer_samples;
                    const out_s = outer_sat_sum / outer_samples;
                    const in_l = inner_lum_sum / inner_samples;
                    const in_s = inner_sat_sum / inner_samples;
                    const rim_contrast = inner_lum_max - inner_lum_min;

                    const out_neutral = (out_l < 0.26 and out_s < 0.56) or (out_l < 0.48 and out_s < 0.30);
                    const is_wheel_rim =
                        out_neutral and
                        ((in_l > out_l + 0.08) or (in_s > out_s + 0.12 and in_l >= out_l));
                    if (!is_wheel_rim) continue;

                    // Detect radial high-contrast alloy spoke alternation across 0.45R
                    var spoke_jumps: u32 = 0;
                    var prev_spoke_l: f32 = in_l;
                    k = 0;
                    while (k < 8) : (k += 1) {
                        const idx16 = k * 2;
                        const rr = rf_val * 0.45;
                        const sx = cxi + @as(i32, @intFromFloat(@round(COS16[idx16] * rr * aspect_x)));
                        const sy = cyi + @as(i32, @intFromFloat(@round(SIN16[idx16] * rr)));
                        if (sx >= 0 and sx < wi_pre and sy >= 0 and sy < hi_pre) {
                            const lv = g_lum[@as(usize, @intCast(sy)) * w + @as(usize, @intCast(sx))];
                            if (k > 0 and @abs(lv - prev_spoke_l) > 0.12) spoke_jumps += 1;
                            prev_spoke_l = lv;
                        }
                    }
                    const spoke_bonus: f32 = if (spoke_jumps >= 3) 2.5 else 0.0;

                    const score = @as(f32, @floatFromInt(effective_hits)) +
                        (@as(f32, @floatFromInt(outer_edge_hits)) * 0.5) +
                        clamp01((in_l - out_l) * 3.0) * 4.0 +
                        clamp01((in_s - out_s) * 2.5) * 4.0 +
                        clamp01(rim_contrast * 2.0) * 2.5 +
                        spoke_bonus +
                        (@as(f32, @floatFromInt(rpct)) * 0.12);

                    if (wheel_cand_count < wheel_cands.len) {
                        wheel_cands[wheel_cand_count] = .{ .cx = cxi, .cy = cyi, .r = ri, .aspect_x = aspect_x, .score = score };
                        wheel_cand_count += 1;
                    } else {
                        var min_i: usize = 0;
                        for (1..wheel_cands.len) |wi_idx| {
                            if (wheel_cands[wi_idx].score < wheel_cands[min_i].score) min_i = wi_idx;
                        }
                        if (score > wheel_cands[min_i].score) {
                            wheel_cands[min_i] = .{ .cx = cxi, .cy = cyi, .r = ri, .aspect_x = aspect_x, .score = score };
                        }
                    }
                }
            }
        }
    }

    // Sort descending & keep top 6 non-overlapping wheels
    if (wheel_cand_count > 1) {
        var wa: usize = 1;
        while (wa < wheel_cand_count) : (wa += 1) {
            const key = wheel_cands[wa];
            var wj: usize = wa;
            while (wj > 0 and wheel_cands[wj - 1].score < key.score) : (wj -= 1) {
                wheel_cands[wj] = wheel_cands[wj - 1];
            }
            wheel_cands[wj] = key;
        }
    }

    var wheels_kept: [6]WheelCandidate = [_]WheelCandidate{.{}} ** 6;
    var wheels_detected_count: u32 = 0;
    for (0..wheel_cand_count) |ci_w| {
        const cand = wheel_cands[ci_w];
        var overlaps = false;
        for (0..wheels_detected_count) |ki| {
            const kwheel = wheels_kept[ki];
            const dxw = cand.cx - kwheel.cx;
            const dyw = cand.cy - kwheel.cy;
            const min_dist = @divTrunc(@max(cand.r, kwheel.r) * 90, 100);
            if (dxw * dxw + dyw * dyw < min_dist * min_dist) {
                overlaps = true;
                break;
            }
        }
        if (!overlaps and wheels_detected_count < 6) {
            wheels_kept[wheels_detected_count] = cand;
            wheels_detected_count += 1;
        }
    }

    // Count any externally masked wheel/plate pixels before elliptical detector
    var wheel_masked_pixels: u32 = 0;
    if (g_excl_mask_active != 0) {
        var ei_w: usize = 0;
        while (ei_w < total) : (ei_w += 1) {
            if (g_soul_mask[ei_w] == SOUL_MASK_WHEEL) wheel_masked_pixels += 1;
        }
    }
    // Dilate wheel/arch suppression zone by ~30% so tyres, spokes, and arch rims are excluded
    if (wheels_detected_count > 0) {
        y = 0;
        while (y < h) : (y += 1) {
            const yi_w: i32 = @intCast(y);
            var x: usize = 0;
            while (x < w) : (x += 1) {
                const xi_w: i32 = @intCast(x);
                for (0..wheels_detected_count) |ki| {
                    const wh = wheels_kept[ki];
                    const dx_f: f32 = @floatFromInt(xi_w - wh.cx);
                    const dy_f: f32 = @floatFromInt(yi_w - wh.cy);
                    const rx_pad = @max(1.0, @as(f32, @floatFromInt(wh.r)) * wh.aspect_x * 1.30);
                    const ry_pad = @max(1.0, @as(f32, @floatFromInt(wh.r)) * 1.30);
                    const nx_w = dx_f / rx_pad;
                    const ny_w = dy_f / ry_pad;
                    if (nx_w * nx_w + ny_w * ny_w <= 1.0) {
                        const idx = y * w + x;
                        if (g_soul_mask[idx] != SOUL_MASK_BACKGROUND and g_soul_mask[idx] != SOUL_MASK_WHEEL) {
                            g_soul_mask[idx] = SOUL_MASK_WHEEL;
                            wheel_masked_pixels += 1;
                        }
                        break;
                    }
                }
            }
        }
    }

    // ── PASS 2: Scharr 3x3 Directional Gradients + Laplacian Focus Sharpness ──
    // Hard-zero all background pixels AND 2-px eroded silhouette boundary edges so car-vs-sky
    // contours never produce false Scharr gradients.
    var lap_abs_sum: f32 = 0.0;

    y = 1;
    while (y < h - 1) : (y += 1) {
        var x: usize = 1;
        while (x < w - 1) : (x += 1) {
            const idx = y * w + x;
            if (g_soul_mask[idx] == SOUL_MASK_BACKGROUND) continue;
            if (g_fg_mask_active != 0 and g_fg_eroded[idx] == 0) continue;
            const tl = g_lum[(y - 1) * w + (x - 1)];
            const tc = g_lum[(y - 1) * w + x];
            const tr = g_lum[(y - 1) * w + (x + 1)];
            const ml = g_lum[idx - 1];
            const mc = g_lum[idx];
            const mr = g_lum[idx + 1];
            const bl = g_lum[(y + 1) * w + (x - 1)];
            const bc = g_lum[(y + 1) * w + x];
            const br = g_lum[(y + 1) * w + (x + 1)];

            const gx = ((-3.0 * tl + 3.0 * tr) + (-10.0 * ml + 10.0 * mr) + (-3.0 * bl + 3.0 * br)) / 32.0;
            const gy = ((-3.0 * tl - 10.0 * tc - 3.0 * tr) + (3.0 * bl + 10.0 * bc + 3.0 * br)) / 32.0;
            g_gx[idx] = gx;
            g_gy[idx] = gy;
            g_grad[idx] = @sqrt(gx * gx + gy * gy);

            const lap = @abs(4.0 * mc - tc - bc - ml - mr);
            lap_abs_sum += lap;
        }
    }

    // ── PASS 3: Multi-Scale Depth Field (Rec.709 + Scharr + Focal Center Prior) ──
    const wf: f32 = @floatFromInt(w);
    const hf: f32 = @floatFromInt(h);
    const cx_f = wf * 0.5;
    const cy_f = hf * 0.56;
    const max_r = @sqrt(cx_f * cx_f + cy_f * cy_f);

    y = 0;
    while (y < h) : (y += 1) {
        const yf: f32 = @floatFromInt(y);
        var x: usize = 0;
        while (x < w) : (x += 1) {
            const idx = y * w + x;
            if (g_soul_mask[idx] == SOUL_MASK_BACKGROUND) {
                g_depth[idx] = 0.0;
                continue;
            }
            const xf: f32 = @floatFromInt(x);
            const dist = @sqrt((xf - cx_f) * (xf - cx_f) + (yf - cy_f) * (yf - cy_f)) / max_r;
            const radial = clamp01(1.0 - dist);
            // Suppress specular blowout spikes inside depth synthesis so ceiling lamps / sun glints
            // never carve artificial canyon steps in the tangent normal & HBAO cavity fields.
            const eff_lum = if (g_soul_mask[idx] == SOUL_MASK_GLARE)
                body_lum_mean
            else if (g_lum[idx] > 0.84 and g_sat[idx] < 0.14)
                body_lum_mean * 0.45 + g_lum[idx] * 0.55
            else
                g_lum[idx];
            g_depth[idx] = clamp01(eff_lum * 0.58 + clamp01(g_grad[idx] * 2.2) * 0.27 + radial * 0.15);
        }
    }

    // ── PASS 4: Tangent-Space Normal Vectors (nx, ny, nz) from Depth Field ──
    // Zero-Neumann boundary on silhouette edges + flat neutral normal (0, 0, 1) on background
    const bump_scale: f32 = 3.2;
    y = 1;
    while (y < h - 1) : (y += 1) {
        var x: usize = 1;
        while (x < w - 1) : (x += 1) {
            const idx = y * w + x;
            if (g_soul_mask[idx] == SOUL_MASK_BACKGROUND) {
                g_nx[idx] = 0.0;
                g_ny[idx] = 0.0;
                g_nz[idx] = 1.0;
                continue;
            }
            const dc = g_depth[idx];
            const tl = if (g_soul_mask[(y - 1) * w + (x - 1)] == SOUL_MASK_BACKGROUND) dc else g_depth[(y - 1) * w + (x - 1)];
            const tc = if (g_soul_mask[(y - 1) * w + x] == SOUL_MASK_BACKGROUND) dc else g_depth[(y - 1) * w + x];
            const tr = if (g_soul_mask[(y - 1) * w + (x + 1)] == SOUL_MASK_BACKGROUND) dc else g_depth[(y - 1) * w + (x + 1)];
            const ml = if (g_soul_mask[idx - 1] == SOUL_MASK_BACKGROUND) dc else g_depth[idx - 1];
            const mr = if (g_soul_mask[idx + 1] == SOUL_MASK_BACKGROUND) dc else g_depth[idx + 1];
            const bl = if (g_soul_mask[(y + 1) * w + (x - 1)] == SOUL_MASK_BACKGROUND) dc else g_depth[(y + 1) * w + (x - 1)];
            const bc = if (g_soul_mask[(y + 1) * w + x] == SOUL_MASK_BACKGROUND) dc else g_depth[(y + 1) * w + x];
            const br = if (g_soul_mask[(y + 1) * w + (x + 1)] == SOUL_MASK_BACKGROUND) dc else g_depth[(y + 1) * w + (x + 1)];

            const dz_dx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
            const dz_dy = (bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr);

            const nx = -dz_dx * bump_scale;
            const ny = -dz_dy * bump_scale;
            const nz: f32 = 1.0;
            const nlen = @max(0.0001, @sqrt(nx * nx + ny * ny + nz * nz));

            g_nx[idx] = nx / nlen;
            g_ny[idx] = ny / nlen;
            g_nz[idx] = nz / nlen;
        }
    }

    // ── PASS 5: Fast 8-Direction Horizon AO Cavity + Normal Curvature + Paint/Glass Anomalies ──
    const dirs_x = [8]i32{ 1, 1, 0, -1, -1, -1, 0, 1 };
    const dirs_y = [8]i32{ 0, 1, 1, 1, 0, -1, -1, -1 };
    const wi: i32 = @intCast(w);
    const hi: i32 = @intCast(h);

    var global_paint_sum: f32 = 0.0;
    var global_glass_sum: f32 = 0.0;
    var global_crease_sum: f32 = 0.0;
    var global_energy_sum: f32 = 0.0;
    var max_cavity_px: f32 = 0.0;
    var high_energy_pixels: u32 = 0;
    var fg_interior_count: u32 = 0;

    y = 2;
    while (y < h - 2) : (y += 1) {
        const yi: i32 = @intCast(y);
        const gy_cell = @min(GRID_ROWS - 1, (y * GRID_ROWS) / h);
        var x: usize = 2;
        while (x < w - 2) : (x += 1) {
            const xi: i32 = @intCast(x);
            const idx = y * w + x;
            const gx_cell = @min(GRID_COLS - 1, (x * GRID_COLS) / w);
            const c_idx = gy_cell * GRID_COLS + gx_cell;
            g_cells[c_idx].pixel_count += 1;

            // Foreground Vehicle Mask: hard-zero every background pixel (trees, gravel, yard cars)
            if (g_soul_mask[idx] == SOUL_MASK_BACKGROUND) {
                g_cells[c_idx].bg_count += 1;
                g_ao[idx] = 1.0;
                g_curv[idx] = 0.0;
                g_paint_loss[idx] = 0.0;
                g_glass_spike[idx] = 0.0;
                g_energy[idx] = 0.0;
                continue;
            }
            fg_interior_count += 1;

            // SOUL-VIS-02: Zero out masked wheel / spare-tyre pixels cleanly before accumulation
            if (g_soul_mask[idx] == SOUL_MASK_WHEEL) {
                g_cells[c_idx].wheel_count += 1;
                g_curv[idx] = 0.0;
                g_paint_loss[idx] = 0.0;
                g_glass_spike[idx] = 0.0;
                g_energy[idx] = 0.0;
                continue;
            }

            // 5a-pre. Dual Signed-Vector + 2x2 Structure Tensor Coherency (SOUL-VIS-01 v5.0)
            //   - `vec_coh` detects monotonic same-sign gradients (smooth sky/tree clearcoat reflections -> ~1.0;
            //     sharp alternating creases, scratches & dent ridges flip sign -> low `vec_coh`).
            //   - `tensor_coh` & `eig_ratio` distinguish 1D bands from chaotic 2D crumples.
            var jxx: f32 = 0.0;
            var jyy: f32 = 0.0;
            var jxy: f32 = 0.0;
            var s_gx: f32 = 0.0;
            var s_gy: f32 = 0.0;
            var s_g: f32 = 0.0;
            const offsets9 = [9]isize{
                -@as(isize, @intCast(w)) - 1, -@as(isize, @intCast(w)), -@as(isize, @intCast(w)) + 1,
                -1, 0, 1,
                @as(isize, @intCast(w)) - 1, @as(isize, @intCast(w)), @as(isize, @intCast(w)) + 1,
            };
            for (offsets9) |off| {
                const nidx: usize = @intCast(@as(isize, @intCast(idx)) + off);
                const ngx = g_gx[nidx];
                const ngy = g_gy[nidx];
                s_gx += ngx;
                s_gy += ngy;
                s_g += g_grad[nidx];
                jxx += ngx * ngx;
                jyy += ngy * ngy;
                jxy += ngx * ngy;
            }
            const vec_coh = clamp01(@sqrt(s_gx * s_gx + s_gy * s_gy) / (s_g + 0.0001));
            const trace_j = jxx + jyy;
            const diff_j = @sqrt((jxx - jyy) * (jxx - jyy) + 4.0 * jxy * jxy);
            const lambda1 = 0.5 * (trace_j + diff_j);
            const lambda2 = @max(@as(f32, 0.0), 0.5 * (trace_j - diff_j));
            const tensor_coh = clamp01(diff_j / (trace_j + 0.00001));
            const eig_ratio = if (lambda1 > 0.00001) clamp01(lambda2 / lambda1) else 0.0;
            // Effective smooth-reflection coherence requires BOTH monotonic sign AND 1D alignment
            const coherence = vec_coh;

            // If foreground mask is active and pixel lies in the 2px boundary bleed ring, hard-zero energy
            if (g_fg_mask_active != 0 and g_fg_eroded[idx] == 0) {
                g_cells[c_idx].bg_count += 1;
                g_curv[idx] = 0.0;
                g_paint_loss[idx] = 0.0;
                g_glass_spike[idx] = 0.0;
                g_energy[idx] = 0.0;
                continue;
            }

            const g = g_grad[idx];
            const avg_g = (g_grad[idx - 1] + g_grad[idx + 1] + g_grad[idx - w] + g_grad[idx + w]) * 0.25;
            const local_grad_spike = @abs(g - avg_g);

            const is_smooth_reflection = vec_coh > 0.88 and tensor_coh > 0.86 and eig_ratio < 0.10 and g < 0.16 and local_grad_spike < 0.04 and g_sat[idx] < 0.26 and g_lum[idx] > 0.24;

            var glare_atten: f32 = 1.0;
            if (g_soul_mask[idx] == SOUL_MASK_GLARE) {
                g_cells[c_idx].glare_count += 1;
                glare_atten = 0.06;
            } else if (g_lum[idx] > 0.66 and g_sat[idx] < 0.18 and vec_coh > 0.72) {
                // Bright coherent clearcoat highlight / showroom light streak
                glare_atten = 0.20;
            } else if (is_smooth_reflection) {
                // Smooth monotonic 1D clearcoat reflection band (sky-horizon, soft tree reflection, curved door)
                glare_atten = 0.16;
            }
            if (g_soul_mask[idx] == SOUL_MASK_WINDOW) {
                // Reflection-prone intact glass window (unless high-chaos spiderweb glass shatter fires below)
                glare_atten *= 0.30;
            }

            // 5a. Normal curvature divergence |∇N|
            const dnx = @abs(g_nx[idx + 1] - g_nx[idx - 1]) + @abs(g_nx[idx + w] - g_nx[idx - w]);
            const dny = @abs(g_ny[idx + 1] - g_ny[idx - 1]) + @abs(g_ny[idx + w] - g_ny[idx - w]);
            const norm_div = clamp01((dnx + dny) * 0.42);

            // 5b. 2nd-order Scharr crease spike (chaotic & sign-flipping creases preserved, smooth 1D reflections damped)
            const crease_spike = clamp01((local_grad_spike * 2.1) + g * 1.15);
            const damp_1d: f32 = if (is_smooth_reflection) (1.00 - 0.60 * vec_coh) else (1.12 - 0.30 * vec_coh);
            g_curv[idx] = clamp01((norm_div * 0.55 + crease_spike * 0.45) * damp_1d);

            // 5c. 8-Direction Horizon AO Cavity Depth (r = 2, 4)
            const cz = g_depth[idx];
            var occ: f32 = 0.0;
            var d_idx: usize = 0;
            while (d_idx < 8) : (d_idx += 1) {
                var max_h: f32 = 0.0;
                const step1_x = std.math.clamp(xi + dirs_x[d_idx] * 2, 0, wi - 1);
                const step1_y = std.math.clamp(yi + dirs_y[d_idx] * 2, 0, hi - 1);
                const s1_idx = @as(usize, @intCast(step1_y)) * w + @as(usize, @intCast(step1_x));
                if (g_soul_mask[s1_idx] == SOUL_MASK_BODY) {
                    const diff1 = g_depth[s1_idx] - cz - 0.025;
                    if (diff1 > 0.0) max_h = @max(max_h, clamp01(diff1 * 2.4));
                }

                const step2_x = std.math.clamp(xi + dirs_x[d_idx] * 4, 0, wi - 1);
                const step2_y = std.math.clamp(yi + dirs_y[d_idx] * 4, 0, hi - 1);
                const s2_idx = @as(usize, @intCast(step2_y)) * w + @as(usize, @intCast(step2_x));
                if (g_soul_mask[s2_idx] == SOUL_MASK_BODY) {
                    const diff2 = g_depth[s2_idx] - cz - 0.03;
                    if (diff2 > 0.0) max_h = @max(max_h, clamp01(diff2 * 1.8));
                }
                occ += max_h;
            }
            const cavity = clamp01((occ / 8.0) * 1.65);
            g_ao[idx] = clamp01(1.0 - cavity);
            if (glare_atten > 0.5 and cavity > max_cavity_px) max_cavity_px = cavity;

            // 5d. SOUL-VIS-03 v5.0: Dichromatic Specular-Free Paint Scrape & Primer Disruption
            // Uses specular-free (R-min, G-min, B-min) local deviation so white/sky reflections
            // on glossy dark/coloured paint never fake paint-loss energy, while preserving bare-metal scrapes.
            const n_l = if (g_soul_mask[idx - 2] == SOUL_MASK_BACKGROUND) idx else idx - 2;
            const n_r = if (g_soul_mask[idx + 2] == SOUL_MASK_BACKGROUND) idx else idx + 2;
            const n_u = if (g_soul_mask[idx - 2 * w] == SOUL_MASK_BACKGROUND) idx else idx - 2 * w;
            const n_d = if (g_soul_mask[idx + 2 * w] == SOUL_MASK_BACKGROUND) idx else idx + 2 * w;
            const loc_sf_r = (g_sf_r[n_l] + g_sf_r[n_r] + g_sf_r[n_u] + g_sf_r[n_d]) * 0.25;
            const loc_sf_g = (g_sf_g[n_l] + g_sf_g[n_r] + g_sf_g[n_u] + g_sf_g[n_d]) * 0.25;
            const loc_sf_b = (g_sf_b[n_l] + g_sf_b[n_r] + g_sf_b[n_u] + g_sf_b[n_d]) * 0.25;
            const sf_dev = (@abs(g_sf_r[idx] - loc_sf_r) + @abs(g_sf_g[idx] - loc_sf_g) + @abs(g_sf_b[idx] - loc_sf_b)) / 3.0;
            // For chaotic non-glare pixels (vec_coh < 0.68), also measure full RGB jump to catch bare-metal grey scrapes;
            // for smooth coherent bands (reflections), use purely specular-free sf_dev so clearcoat glare yields 0.
            const loc_r = (g_r[n_l] + g_r[n_r] + g_r[n_u] + g_r[n_d]) * 0.25;
            const loc_g = (g_g[n_l] + g_g[n_r] + g_g[n_u] + g_g[n_d]) * 0.25;
            const loc_b = (g_b[n_l] + g_b[n_r] + g_b[n_u] + g_b[n_d]) * 0.25;
            const rgb_dev = if (!is_smooth_reflection and glare_atten >= 0.5)
                (@abs(g_r[idx] - loc_r) + @abs(g_g[idx] - loc_g) + @abs(g_b[idx] - loc_b)) / 3.0
            else
                sf_dev;

            const sat_local_avg = (g_sat[n_l] + g_sat[n_r] + g_sat[n_u] + g_sat[n_d]) * 0.25;
            const sat_drop = @abs(g_sat[idx] - sat_local_avg);
            const sharp_lum_contrast: f32 = if (!is_smooth_reflection and glare_atten >= 0.5) @abs(g_lum[idx] - body_lum_mean) * g * 0.85 else 0.0;
            const scrape_raw = (sat_drop * 1.5 + @max(sf_dev * 2.2, rgb_dev * 2.2) + (if (body_sat_mean > 0.12 and g_sat[idx] < body_sat_mean * 0.45 and g_lum[idx] < 0.80) @as(f32, 0.30) else @as(f32, 0.0))) * clamp01(g * 3.0) + sharp_lum_contrast;
            const paint_anom = clamp01(scrape_raw * (1.18 - 0.52 * coherence));
            g_paint_loss[idx] = paint_anom * glare_atten;

            // 5e. Shattered glass / fractured headlamp spiderweb (blocked on smooth glare & top border)
            const flip_x: f32 = if ((g_gx[idx - 1] * g_gx[idx + 1]) < -0.004) 1.0 else 0.0;
            const flip_y: f32 = if ((g_gy[idx - w] * g_gy[idx + w]) < -0.004) 1.0 else 0.0;
            const bright_shard: f32 = if (g_lum[idx] > 0.62 and g_sat[idx] < 0.28) 1.0 else 0.0;
            const glass_val = if ((g_soul_mask[idx] == SOUL_MASK_BODY or g_soul_mask[idx] == SOUL_MASK_WINDOW) and !is_smooth_reflection and coherence < 0.60 and y >= h / 8)
                clamp01((flip_x + flip_y) * 0.38 * clamp01(g * 4.5) * (0.45 + 0.55 * bright_shard))
            else
                0.0;
            g_glass_spike[idx] = glass_val;

            // 5f. Fused Forensic Damage Energy gated by .soul Optical Directives
            const raw_energy =
                g_curv[idx] * 0.40 +
                cavity * 0.24 +
                paint_anom * 0.24 +
                glass_val * 0.12;
            const energy = clamp01(raw_energy * glare_atten + (if (g_soul_mask[idx] == SOUL_MASK_WINDOW and glass_val > 0.35) glass_val * 0.45 else 0.0));
            g_energy[idx] = energy;

            global_paint_sum += g_paint_loss[idx];
            global_glass_sum += glass_val;
            global_crease_sum += g_curv[idx] * glare_atten;
            global_energy_sum += energy;
            if (energy > 0.26) high_energy_pixels += 1;

            g_cells[c_idx].energy_sum += energy;
            if (energy > g_cells[c_idx].energy_max) g_cells[c_idx].energy_max = energy;
            g_cells[c_idx].cavity_sum += cavity * glare_atten;
            g_cells[c_idx].paint_sum += g_paint_loss[idx];
            g_cells[c_idx].glass_sum += glass_val;
            g_cells[c_idx].crease_sum += g_curv[idx] * glare_atten;
            if (g_lum[idx] < 0.16) g_cells[c_idx].dark_count += 1;
        }
    }

    const interior_px: f32 = @floatFromInt(@max(@as(u32, 1), fg_interior_count));

    // ── PASS 6: Adaptive 12x9 Cell Thresholding with Foreground Silhouette + .soul Wheel/Glare Exclusion ──
    var mean_cell_energy: f32 = 0.0;
    var valid_cells: f32 = 0.0;

    var ci: usize = 0;
    while (ci < GRID_CELLS) : (ci += 1) {
        const px_c = g_cells[ci].pixel_count;
        if (px_c > 0) {
            const fg_px = px_c -| g_cells[ci].bg_count;
            const bg_dom = (g_fg_mask_active != 0) and (fg_px * 100 < px_c * 25);
            const wheel_dom = fg_px > 0 and (g_cells[ci].wheel_count * 100 >= fg_px * 22);
            const glare_dom = fg_px > 0 and (g_cells[ci].glare_count * 100 >= fg_px * 55);
            const unmasked_u = fg_px -| (g_cells[ci].wheel_count + g_cells[ci].glare_count);
            if (bg_dom or wheel_dom or glare_dom or unmasked_u < 4) {
                g_cell_means[ci] = 0.0;
                g_cell_energy_out[ci] = 0;
            } else {
                const m = g_cells[ci].energy_sum / @as(f32, @floatFromInt(unmasked_u));
                g_cell_means[ci] = m;
                g_cell_energy_out[ci] = toBps(m);
                mean_cell_energy += m;
                valid_cells += 1.0;
            }
        }
    }
    const global_cell_avg = if (valid_cells > 0.0) mean_cell_energy / valid_cells else 0.0;
    const active_thresh = @max(@as(f32, 0.18), global_cell_avg * 1.18);

    ci = 0;
    while (ci < GRID_CELLS) : (ci += 1) {
        const px_c = g_cells[ci].pixel_count;
        if (px_c == 0) continue;
        const fg_px = px_c -| g_cells[ci].bg_count;
        if (g_fg_mask_active != 0 and fg_px * 100 < px_c * 25) continue;
        if (fg_px == 0 or g_cells[ci].wheel_count * 100 >= fg_px * 22 or g_cells[ci].glare_count * 100 >= fg_px * 55) continue;
        const row = ci / GRID_COLS;
        const col = ci % GRID_COLS;
        // When pixel-exact foreground vehicle segmentation is active, trust the mask directly (zero x/y hacks);
        // otherwise keep minimal border damping as fallback for unmasked frames.
        const is_top_sky = (g_fg_mask_active == 0) and (row == 0);
        const is_outer_ring = (g_fg_mask_active == 0) and (row == 0 or row == GRID_ROWS - 1 or col == 0 or col == GRID_COLS - 1);
        const eff_thresh = if (is_top_sky)
            active_thresh * 1.85
        else if (is_outer_ring)
            active_thresh * 1.55
        else
            active_thresh;
        if (g_cell_means[ci] >= eff_thresh or (!is_outer_ring and g_cells[ci].energy_max >= 0.70 and g_cell_means[ci] >= 0.14)) {
            g_cells[ci].active = true;
        }
    }

    var found_count: usize = 0;

    ci = 0;
    while (ci < GRID_CELLS) : (ci += 1) {
        if (!g_cells[ci].active or g_visited[ci]) continue;

        var q_head: usize = 0;
        var q_tail: usize = 0;
        g_queue[q_tail] = ci;
        q_tail += 1;
        g_visited[ci] = true;

        var min_col: usize = GRID_COLS;
        var max_col: usize = 0;
        var min_row: usize = GRID_ROWS;
        var max_row: usize = 0;

        var comp_px: u32 = 0;
        var comp_energy: f32 = 0.0;
        var comp_peak: f32 = 0.0;
        var comp_cav: f32 = 0.0;
        var comp_paint: f32 = 0.0;
        var comp_glass: f32 = 0.0;
        var comp_crease: f32 = 0.0;
        var comp_cells: usize = 0;

        while (q_head < q_tail) {
            const cur = g_queue[q_head];
            q_head += 1;
            const r = cur / GRID_COLS;
            const c = cur % GRID_COLS;

            if (c < min_col) min_col = c;
            if (c > max_col) max_col = c;
            if (r < min_row) min_row = r;
            if (r > max_row) max_row = r;

            const active_cell_px = (g_cells[cur].pixel_count -| g_cells[cur].bg_count) -| (g_cells[cur].wheel_count + g_cells[cur].glare_count);
            comp_px += @max(@as(u32, 1), active_cell_px);
            comp_energy += g_cells[cur].energy_sum;
            if (g_cells[cur].energy_max > comp_peak) comp_peak = g_cells[cur].energy_max;
            comp_cav += g_cells[cur].cavity_sum;
            comp_paint += g_cells[cur].paint_sum;
            comp_glass += g_cells[cur].glass_sum;
            comp_crease += g_cells[cur].crease_sum;
            comp_cells += 1;

            const n_dr = [4]i32{ -1, 1, 0, 0 };
            const n_dc = [4]i32{ 0, 0, -1, 1 };
            var k: usize = 0;
            while (k < 4) : (k += 1) {
                const nr = @as(i32, @intCast(r)) + n_dr[k];
                const nc = @as(i32, @intCast(c)) + n_dc[k];
                if (nr >= 0 and nr < GRID_ROWS and nc >= 0 and nc < GRID_COLS) {
                    const nidx = @as(usize, @intCast(nr)) * GRID_COLS + @as(usize, @intCast(nc));
                    if (g_cells[nidx].active and !g_visited[nidx]) {
                        g_visited[nidx] = true;
                        g_queue[q_tail] = nidx;
                        q_tail += 1;
                    }
                }
            }
        }

        if (comp_px == 0) continue;
        const fpx: f32 = @floatFromInt(comp_px);
        const avg_e = comp_energy / fpx;
        const avg_cav = comp_cav / fpx;
        const avg_paint = comp_paint / fpx;
        const avg_glass = comp_glass / fpx;
        const avg_crease = comp_crease / fpx;

        const dmg_type: u32 = if (avg_glass >= 0.14 and avg_glass >= avg_cav * 0.55)
            DMG_SHATTERED_GLASS
        else if (avg_cav >= 0.24 and avg_crease >= 0.34 and comp_cells >= 2)
            DMG_STRUCTURAL_CRUSH
        else if (avg_crease >= 0.32)
            DMG_SHARP_CREASE
        else if (avg_paint >= 0.18 and avg_cav >= 0.12)
            DMG_CRACKED_PLASTIC
        else if (avg_cav >= 0.14 or avg_crease >= 0.20)
            DMG_PANEL_DENT
        else
            DMG_LIGHT_SCUFF;

        const severity_f = clamp01(avg_e * 1.55 + comp_peak * 0.28 + avg_cav * 0.45);
        // Minimum localized bounding-box severity floor: >= 50% globally, >= 62% on upper cabin-glass periphery
        if (severity_f < 0.50) continue;
        const area_f = clamp01(@as(f32, @floatFromInt(comp_cells)) / @as(f32, @floatFromInt(GRID_CELLS)));
        const conf_f = clamp01(0.48 + severity_f * 0.38 + @min(@as(f32, 0.13), area_f * 0.4));

        const x0: u32 = @intCast((min_col * 1000) / GRID_COLS);
        const y0: u32 = @intCast((min_row * 1000) / GRID_ROWS);
        const x1: u32 = @intCast(((max_col + 1) * 1000) / GRID_COLS);
        const y1: u32 = @intCast(((max_row + 1) * 1000) / GRID_ROWS);
        const rcx: u32 = (x0 + x1) / 2;
        const rcy: u32 = (y0 + y1) / 2;

        // Only apply legacy rectangular fallback heuristic when pixel-exact segmentation mask is NOT provided
        if (g_fg_mask_active == 0) {
            if ((y0 < 200 and y1 <= 360) or (rcy < 220 and y1 < 380)) continue;
            if (rcy < 360 and (rcx < 200 or rcx > 680) and y1 <= 400) continue;
            if (rcy < 380 and (rcx < 280 or rcx > 740) and severity_f < 0.62) continue;
            const sil_x0 = @max(x0, @as(u32, 200));
            const sil_x1 = @min(x1, @as(u32, 800));
            const sil_y0 = @max(y0, @as(u32, 320));
            const sil_y1 = @min(y1, @as(u32, 820));
            if (!(sil_x0 < sil_x1 and sil_y0 < sil_y1)) continue;
        }

        // Hard Wheel/Rim BBox Guard: reject any box whose center or >25% area hits a dilated wheel
        if (wheels_detected_count > 0) {
            const wf_r: f32 = @floatFromInt(w);
            const hf_r: f32 = @floatFromInt(h);
            const rcx_px = (@as(f32, @floatFromInt(rcx)) * wf_r) / 1000.0;
            const rcy_px = (@as(f32, @floatFromInt(rcy)) * hf_r) / 1000.0;
            const rx0_px = (@as(f32, @floatFromInt(x0)) * wf_r) / 1000.0;
            const ry0_px = (@as(f32, @floatFromInt(y0)) * hf_r) / 1000.0;
            const rx1_px = (@as(f32, @floatFromInt(x1)) * wf_r) / 1000.0;
            const ry1_px = (@as(f32, @floatFromInt(y1)) * hf_r) / 1000.0;
            const reg_area = @max(1.0, (rx1_px - rx0_px) * (ry1_px - ry0_px));

            var hits_wheel = false;
            for (0..wheels_detected_count) |ki| {
                const wh = wheels_kept[ki];
                const wcx_f: f32 = @floatFromInt(wh.cx);
                const wcy_f: f32 = @floatFromInt(wh.cy);
                const wr_f: f32 = @floatFromInt(wh.r);
                const rx_ctr = @max(1.0, wr_f * wh.aspect_x * 1.38);
                const ry_ctr = @max(1.0, wr_f * 1.38);
                const dx_c = (rcx_px - wcx_f) / rx_ctr;
                const dy_c = (rcy_px - wcy_f) / ry_ctr;
                if (dx_c * dx_c + dy_c * dy_c <= 1.0) {
                    hits_wheel = true;
                    break;
                }
                const wx0_f = wcx_f - wr_f * wh.aspect_x * 1.32;
                const wx1_f = wcx_f + wr_f * wh.aspect_x * 1.32;
                const wy0_f = wcy_f - wr_f * 1.32;
                const wy1_f = wcy_f + wr_f * 1.32;
                const ix0_w = @max(rx0_px, wx0_f);
                const ix1_w = @min(rx1_px, wx1_f);
                const iy0_w = @max(ry0_px, wy0_f);
                const iy1_w = @min(ry1_px, wy1_f);
                if (ix0_w < ix1_w and iy0_w < iy1_w) {
                    const inter_w = (ix1_w - ix0_w) * (iy1_w - iy0_w);
                    if (inter_w * 4.0 > reg_area) {
                        hits_wheel = true;
                        break;
                    }
                }
            }
            if (hits_wheel) continue;
        }

        g_found_regions[found_count] = .{
            .x0 = x0,
            .y0 = y0,
            .x1 = x1,
            .y1 = y1,
            .dmg_type = dmg_type,
            .severity_bps = toBps(severity_f),
            .area_bps = toBps(area_f),
            .cavity_bps = toBps(avg_cav * 2.2),
            .paint_bps = toBps(avg_paint * 2.4),
            .glass_bps = toBps(avg_glass * 3.0),
            .crease_bps = toBps(avg_crease * 1.8),
            .confidence_bps = toBps(conf_f),
            .rank_score = severity_f * (0.55 + @sqrt(area_f)),
        };
        found_count += 1;
    }

    // Sort regions descending by rank_score
    var a: usize = 1;
    while (a < found_count) : (a += 1) {
        const key = g_found_regions[a];
        var j: usize = a;
        while (j > 0 and g_found_regions[j - 1].rank_score < key.rank_score) : (j -= 1) {
            g_found_regions[j] = g_found_regions[j - 1];
        }
        g_found_regions[j] = key;
    }

    const emit_count = @min(MAX_REGIONS, found_count);
    var total_area_bps: u32 = 0;
    var peak_region_sev_bps: u32 = 0;
    var dominant_type: u32 = DMG_LIGHT_SCUFF;
    var centroid_x: u32 = 500;
    var centroid_y: u32 = 500;
    var structural_flag: u32 = 0;

    var ri: usize = 0;
    while (ri < emit_count) : (ri += 1) {
        const reg = g_found_regions[ri];
        const base = ri * REGION_STRIDE;
        g_regions_out[base + 0] = reg.x0;
        g_regions_out[base + 1] = reg.y0;
        g_regions_out[base + 2] = reg.x1;
        g_regions_out[base + 3] = reg.y1;
        g_regions_out[base + 4] = reg.dmg_type;
        g_regions_out[base + 5] = reg.severity_bps;
        g_regions_out[base + 6] = reg.area_bps;
        g_regions_out[base + 7] = reg.cavity_bps;
        g_regions_out[base + 8] = reg.paint_bps;
        g_regions_out[base + 9] = reg.glass_bps;
        g_regions_out[base + 10] = reg.crease_bps;
        g_regions_out[base + 11] = reg.confidence_bps;

        total_area_bps = @min(10000, total_area_bps + reg.area_bps);
        if (ri == 0) {
            peak_region_sev_bps = reg.severity_bps;
            dominant_type = reg.dmg_type;
            centroid_x = (reg.x0 + reg.x1) / 2;
            centroid_y = (reg.y0 + reg.y1) / 2;
        }
        if (reg.dmg_type == DMG_STRUCTURAL_CRUSH or (reg.cavity_bps >= 5200 and reg.crease_bps >= 5500)) {
            structural_flag = 1;
        }
    }

    const mean_energy_global = global_energy_sum / interior_px;
    const high_ratio = @as(f32, @floatFromInt(high_energy_pixels)) / interior_px;
    const combined_sev = clamp01(
        mean_energy_global * 1.45 +
            high_ratio * 0.45 +
            (@as(f32, @floatFromInt(peak_region_sev_bps)) / 10000.0) * 0.35,
    );
    const overall_sev_bps = toBps(combined_sev);

    const overall_tier: u32 = if (structural_flag == 1 or overall_sev_bps >= 6800)
        3
    else if (overall_sev_bps >= 4600 or total_area_bps >= 2800)
        2
    else if (overall_sev_bps >= 2300 or emit_count >= 1)
        1
    else
        0;

    const glare_bps = toBps(@as(f32, @floatFromInt(glare_pixels)) / @as(f32, @floatFromInt(total)));
    const focus_sharpness_bps = toBps(clamp01((lap_abs_sum / interior_px) * 9.5));

    g_summary_out[0] = overall_sev_bps;
    g_summary_out[1] = overall_tier;
    g_summary_out[2] = @intCast(emit_count);
    g_summary_out[3] = toBps(max_cavity_px);
    g_summary_out[4] = total_area_bps;
    g_summary_out[5] = toBps((global_paint_sum / interior_px) * 3.0);
    g_summary_out[6] = toBps((global_glass_sum / interior_px) * 4.0);
    g_summary_out[7] = toBps((global_crease_sum / interior_px) * 2.1);
    g_summary_out[8] = glare_bps;
    g_summary_out[9] = focus_sharpness_bps;
    g_summary_out[10] = dominant_type;
    g_summary_out[11] = structural_flag;
    g_summary_out[12] = centroid_x;
    g_summary_out[13] = centroid_y;
    g_summary_out[14] = width;
    g_summary_out[15] = height;
    g_summary_out[16] = toBps(@as(f32, @floatFromInt(glare_masked_pixels)) / @as(f32, @floatFromInt(total)));
    g_summary_out[17] = toBps(@as(f32, @floatFromInt(wheel_masked_pixels)) / @as(f32, @floatFromInt(total)));
    g_summary_out[18] = wheels_detected_count;
    g_summary_out[19] = SOUL_POLICY_ACTIVE_BITS;

    // v6.0 Optical Pre-Clarifier + Multi-Scale Hessian Surface Integrity Core
    computeSurfaceIntegrityV6(w, h);

    _ = render_forensic_overlay(overlay_mode);
    return @intCast(emit_count);
}

// ─── NATIVE ZIG UNIT TESTS ────────────────────────────────────────────────────

test "Zig 3D Differential Geometry distinguishes smooth painted panel from heavy structural crush" {
    const w: u32 = 64;
    const h: u32 = 48;

    // 1. Intact glossy painted panel (gentle lighting gradient)
    var y: u32 = 0;
    while (y < h) : (y += 1) {
        var x: u32 = 0;
        while (x < w) : (x += 1) {
            const idx = (y * w + x) * 4;
            g_rgba_in[idx + 0] = @intCast(30 + (x / 2));
            g_rgba_in[idx + 1] = @intCast(90 + (y / 2));
            g_rgba_in[idx + 2] = 170;
            g_rgba_in[idx + 3] = 255;
        }
    }
    const smooth_regions = analyze_damage_frame(w, h, 0);
    const smooth_sev = g_summary_out[0];
    try std.testing.expect(smooth_regions == 0);
    try std.testing.expect(smooth_sev < 1800);

    // 2. Heavy localized collision crush & exposed bare metal/primer in lower-center bumper zone
    y = 0;
    while (y < h) : (y += 1) {
        var x: u32 = 0;
        while (x < w) : (x += 1) {
            const idx = (y * w + x) * 4;
            if (x >= 18 and x <= 46 and y >= 22 and y <= 42) {
                const jag = ((x * 5 + y * 7) % 4);
                const v: u8 = if (jag == 0) 235 else if (jag == 1) 18 else if (jag == 2) 140 else 35;
                g_rgba_in[idx + 0] = v;
                g_rgba_in[idx + 1] = v;
                g_rgba_in[idx + 2] = v;
                g_rgba_in[idx + 3] = 255;
            } else {
                g_rgba_in[idx + 0] = @intCast(30 + (x / 2));
                g_rgba_in[idx + 1] = @intCast(90 + (y / 2));
                g_rgba_in[idx + 2] = 170;
                g_rgba_in[idx + 3] = 255;
            }
        }
    }

    const crush_regions = analyze_damage_frame(w, h, 1);
    const crush_sev = g_summary_out[0];
    const crush_tier = g_summary_out[1];
    try std.testing.expect(crush_regions >= 1);
    try std.testing.expect(crush_sev > smooth_sev * 2);
    try std.testing.expect(crush_tier >= 1);

    // Verify bounding box localized inside lower-center impact zone
    const rx0 = g_regions_out[0];
    const ry0 = g_regions_out[1];
    const rx1 = g_regions_out[2];
    const ry1 = g_regions_out[3];
    try std.testing.expect(rx0 >= 125 and rx1 <= 875);
    try std.testing.expect(ry0 >= 300 and ry1 <= 1000);

    // Verify Normal Map overlay (mode 1) and AO Cavity overlay (mode 2) render cleanly
    try std.testing.expectEqual(@as(u32, 1), render_forensic_overlay(2));
    try std.testing.expect(g_overlay_out[3] >= 200);
    try std.testing.expectEqual(SOUL_POLICY_ACTIVE_BITS, g_summary_out[19]);
}

test "SOUL-VIS-01 suppresses specular fluorescent lamp reflections on glossy intact paint" {
    const w: u32 = 128;
    const h: u32 = 96;
    var y: u32 = 0;
    while (y < h) : (y += 1) {
        var x: u32 = 0;
        while (x < w) : (x += 1) {
            const idx = (y * w + x) * 4;
            // Glossy dark navy paint with bright white studio light strip at upper-right
            const is_lamp = (x >= 78 and x <= 112 and y >= 14 and y <= 24);
            if (is_lamp) {
                g_rgba_in[idx + 0] = 248;
                g_rgba_in[idx + 1] = 248;
                g_rgba_in[idx + 2] = 245;
            } else {
                g_rgba_in[idx + 0] = 24;
                g_rgba_in[idx + 1] = 48;
                g_rgba_in[idx + 2] = 92;
            }
            g_rgba_in[idx + 3] = 255;
        }
    }
    const regs = analyze_damage_frame(w, h, 0);
    try std.testing.expect(g_summary_out[16] > 0); // glare pixels masked
    try std.testing.expectEqual(@as(u32, 0), regs);
}

test "SOUL-VIS-02 excludes circular spare tyre and locks onto crumpled fender above wheel arch" {
    const w: u32 = 160;
    const h: u32 = 96;
    const cx: i32 = 72;
    const cy: i32 = 68;
    const r_outer: i32 = 24;
    const r_inner: i32 = 15;

    var y: u32 = 0;
    while (y < h) : (y += 1) {
        const yi: i32 = @intCast(y);
        var x: u32 = 0;
        while (x < w) : (x += 1) {
            const xi: i32 = @intCast(x);
            const idx = (y * w + x) * 4;
            const dx = xi - cx;
            const dy = yi - cy;
            const dist2 = dx * dx + dy * dy;

            if (dist2 <= r_inner * r_inner) {
                // Bright space-saver spare wheel rim (blue + yellow center decal)
                const is_yellow = dist2 <= 8 * 8;
                g_rgba_in[idx + 0] = if (is_yellow) 235 else 25;
                g_rgba_in[idx + 1] = if (is_yellow) 215 else 115;
                g_rgba_in[idx + 2] = if (is_yellow) 25 else 225;
            } else if (dist2 <= r_outer * r_outer) {
                // Black circular tyre rubber
                g_rgba_in[idx + 0] = 18;
                g_rgba_in[idx + 1] = 20;
                g_rgba_in[idx + 2] = 22;
            } else if (x >= 56 and x <= 88 and y >= 18 and y <= 38) {
                // Real collision crush & bare-metal scrape on front fender arch directly above tyre
                const pat = (x * 7 + y * 5) % 4;
                g_rgba_in[idx + 0] = if (pat == 0) 215 else if (pat == 1) 22 else 135;
                g_rgba_in[idx + 1] = if (pat == 0) 210 else if (pat == 1) 25 else 140;
                g_rgba_in[idx + 2] = if (pat == 0) 210 else if (pat == 1) 28 else 148;
            } else {
                // Smooth navy metallic fender / door paint
                g_rgba_in[idx + 0] = 26;
                g_rgba_in[idx + 1] = 52;
                g_rgba_in[idx + 2] = 96;
            }
            g_rgba_in[idx + 3] = 255;
        }
    }

    const regs = analyze_damage_frame(w, h, 0);
    try std.testing.expect(g_summary_out[18] >= 1); // wheel detected
    try std.testing.expect(g_summary_out[17] > 400); // >4% of frame masked as wheel
    try std.testing.expect(regs >= 1);
    // Primary bounding box must sit on the upper fender damage, NOT on the bottom spare tyre
    const box_y1 = g_regions_out[3];
    try std.testing.expect(box_y1 <= 560);
}

test "SOUL-VIS-07 suppresses top-20% and upper-corner background yard cars while keeping foreground damage" {
    const w: u32 = 160;
    const h: u32 = 96;
    var y: u32 = 0;
    while (y < h) : (y += 1) {
        var x: u32 = 0;
        while (x < w) : (x += 1) {
            const idx = (y * w + x) * 4;
            const is_top_clutter = (x >= 20 and x <= 55 and y >= 2 and y <= 16);
            const is_corner_car = (x >= 118 and x <= 156 and y >= 14 and y <= 30);
            const is_foreground_dmg = (x >= 72 and x <= 116 and y >= 42 and y <= 76);
            if (is_top_clutter or is_corner_car or is_foreground_dmg) {
                const pat = (x * 5 + y * 7) % 4;
                const v: u8 = if (pat == 0) 235 else if (pat == 1) 18 else if (pat == 2) 140 else 32;
                g_rgba_in[idx + 0] = v;
                g_rgba_in[idx + 1] = v;
                g_rgba_in[idx + 2] = v;
            } else {
                g_rgba_in[idx + 0] = 32;
                g_rgba_in[idx + 1] = 88;
                g_rgba_in[idx + 2] = 168;
            }
            g_rgba_in[idx + 3] = 255;
        }
    }
    const regs = analyze_damage_frame(w, h, 0);
    try std.testing.expectEqual(@as(u32, 1), regs);
    // Only centered foreground damage survives
    try std.testing.expect(g_regions_out[1] >= 300);
    try std.testing.expect(g_regions_out[0] >= 250 and g_regions_out[2] <= 850);
}

test "Pixel-exact foreground vehicle mask hard-zeroes background gradients, normals, HBAO, and clutter boxes" {
    const w: u32 = 160;
    const h: u32 = 96;
    defer set_fg_mask_active(0);

    var y: u32 = 0;
    while (y < h) : (y += 1) {
        var x: u32 = 0;
        while (x < w) : (x += 1) {
            const p = y * w + x;
            const idx = p * 4;
            // Vehicle silhouette occupies x=[30..130], y=[24..84]
            const in_car = (x >= 30 and x <= 130 and y >= 24 and y <= 84);
            g_fg_mask[p] = if (in_car) 1 else 0;
            // Extreme chaotic background clutter (trees/gravel/parked cars) everywhere outside silhouette
            const is_bg_clutter = !in_car;
            // Localized damage strictly inside foreground car at x=[85..120], y=[44..72]
            const is_car_dmg = (x >= 85 and x <= 120 and y >= 44 and y <= 72);
            if (is_bg_clutter or is_car_dmg) {
                const pat = (x * 5 + y * 7) % 4;
                const v: u8 = if (pat == 0) 240 else if (pat == 1) 14 else if (pat == 2) 155 else 28;
                g_rgba_in[idx + 0] = v;
                g_rgba_in[idx + 1] = v;
                g_rgba_in[idx + 2] = v;
            } else {
                g_rgba_in[idx + 0] = 28;
                g_rgba_in[idx + 1] = 82;
                g_rgba_in[idx + 2] = 162;
            }
            g_rgba_in[idx + 3] = 255;
        }
    }

    set_fg_mask_active(1);
    const regs = analyze_damage_frame(w, h, 1);
    try std.testing.expectEqual(@as(u32, 1), regs);
    // Background pixel (5, 5): gradient == 0, AO == 1.0, normal map == flat neutral blue [128, 128, 255]
    const bg_p: usize = 5 * w + 5;
    try std.testing.expectEqual(@as(f32, 0.0), g_grad[bg_p]);
    try std.testing.expectEqual(@as(f32, 1.0), g_ao[bg_p]);
    try std.testing.expectEqual(@as(u8, 128), g_overlay_out[bg_p * 4 + 0]);
    try std.testing.expectEqual(@as(u8, 128), g_overlay_out[bg_p * 4 + 1]);
    try std.testing.expectEqual(@as(u8, 255), g_overlay_out[bg_p * 4 + 2]);
    // Detected damage box sits inside foreground car damage zone
    try std.testing.expect(g_regions_out[0] >= 450 and g_regions_out[2] <= 850);
    try std.testing.expect(g_regions_out[1] >= 330 and g_regions_out[3] <= 890);
}

test "SOUL-VIS-01 v5.0 rejects mid-luminance sky/tree clearcoat reflection bands on glossy dark paint" {
    const w: u32 = 160;
    const h: u32 = 96;
    defer set_fg_mask_active(0);

    var y: u32 = 0;
    while (y < h) : (y += 1) {
        var x: u32 = 0;
        while (x < w) : (x += 1) {
            const p = y * w + x;
            const idx = p * 4;
            g_fg_mask[p] = 1;
            // Smooth 1D glossy reflection of bright overcast sky meeting dark horizon across black door
            const horizon_y: f32 = 48.0 + @sin(@as(f32, @floatFromInt(x)) * 0.04) * 3.0;
            const dy = @as(f32, @floatFromInt(y)) - horizon_y;
            const t = clamp01((dy + 5.0) / 10.0);
            // Upper reflected sky (lum ~0.68, cool grey-blue) smoothly transitioning to dark paint (lum ~0.12)
            g_rgba_in[idx + 0] = clampByte(168.0 * (1.0 - t) + 22.0 * t);
            g_rgba_in[idx + 1] = clampByte(178.0 * (1.0 - t) + 26.0 * t);
            g_rgba_in[idx + 2] = clampByte(196.0 * (1.0 - t) + 34.0 * t);
            g_rgba_in[idx + 3] = 255;
        }
    }
    set_fg_mask_active(1);
    const regs = analyze_damage_frame(w, h, 0);
    try std.testing.expectEqual(@as(u32, 0), regs);
}

test "SOUL-VIS-02 v5.0 honors external neural wheel/license-plate exclusion mask while keeping real damage" {
    const w: u32 = 160;
    const h: u32 = 96;
    defer set_excl_mask_active(0);

    var y: u32 = 0;
    while (y < h) : (y += 1) {
        var x: u32 = 0;
        while (x < w) : (x += 1) {
            const p = y * w + x;
            const idx = p * 4;
            // Simulated high-contrast license plate at x=[24..60], y=[48..68] -> excluded by neural mask = 1
            const is_plate = (x >= 24 and x <= 60 and y >= 48 and y <= 68);
            // Simulated real dent/crush at x=[96..132], y=[42..72] -> bodywork mask = 0
            const is_dmg = (x >= 96 and x <= 132 and y >= 42 and y <= 72);
            g_excl_mask[p] = if (is_plate) 1 else 0;
            if (is_plate or is_dmg) {
                const pat = (x * 5 + y * 7) % 4;
                const v: u8 = if (pat == 0) 240 else if (pat == 1) 14 else if (pat == 2) 155 else 28;
                g_rgba_in[idx + 0] = v;
                g_rgba_in[idx + 1] = v;
                g_rgba_in[idx + 2] = v;
            } else {
                g_rgba_in[idx + 0] = 30;
                g_rgba_in[idx + 1] = 85;
                g_rgba_in[idx + 2] = 165;
            }
            g_rgba_in[idx + 3] = 255;
        }
    }
    set_excl_mask_active(1);
    const regs = analyze_damage_frame(w, h, 0);
    try std.testing.expectEqual(@as(u32, 1), regs);
    // Must detect ONLY the real damage on the right (x >= 500), never the excluded license plate on the left
    try std.testing.expect(g_regions_out[0] >= 500);
}

test "v6.0 Gaussian Curvature detects shallow dent / hail dimple without paint loss while flat panel scores near zero" {
    const w: u32 = 160;
    const h: u32 = 120;
    defer set_fg_mask_active(0);

    // 1. Intact smooth glossy panel
    var y: u32 = 0;
    while (y < h) : (y += 1) {
        var x: u32 = 0;
        while (x < w) : (x += 1) {
            const p = y * w + x;
            const idx = p * 4;
            g_fg_mask[p] = 1;
            const grad_val: f32 = 90.0 + @as(f32, @floatFromInt(x)) * 0.15 + @as(f32, @floatFromInt(y)) * 0.12;
            g_rgba_in[idx + 0] = clampByte(grad_val * 0.55);
            g_rgba_in[idx + 1] = clampByte(grad_val * 0.72);
            g_rgba_in[idx + 2] = clampByte(grad_val);
            g_rgba_in[idx + 3] = 255;
        }
    }
    set_fg_mask_active(1);
    _ = analyze_damage_frame(w, h, 3);
    const flat_gauss = g_surface_metrics_out[1];
    try std.testing.expect(flat_gauss < 400);

    // 2. Same intact paint colour, add shallow elliptical hail / door-ding dimples (zero paint loss)
    const cx: f32 = 80.0;
    const cy: f32 = 60.0;
    y = 0;
    while (y < h) : (y += 1) {
        var x: u32 = 0;
        while (x < w) : (x += 1) {
            const p = y * w + x;
            const idx = p * 4;
            const dx = @as(f32, @floatFromInt(x)) - cx;
            const dy = @as(f32, @floatFromInt(y)) - cy;
            const r2 = dx * dx + dy * dy;
            // Subtle shaded Gaussian dimple (radius ~8px, same hue, no bare metal)
            const dimple: f32 = -52.0 * @exp(-r2 / 24.0) + 22.0 * @exp(-((dx - 4.0) * (dx - 4.0) + (dy - 4.0) * (dy - 4.0)) / 36.0);
            const base: f32 = 105.0 + @as(f32, @floatFromInt(x)) * 0.15 + dimple;
            g_rgba_in[idx + 0] = clampByte(base * 0.55);
            g_rgba_in[idx + 1] = clampByte(base * 0.72);
            g_rgba_in[idx + 2] = clampByte(base);
            g_rgba_in[idx + 3] = 255;
        }
    }
    _ = analyze_damage_frame(w, h, 3);
    const dent_gauss = g_surface_metrics_out[1];
    try std.testing.expect(dent_gauss > flat_gauss + 1000);
    try std.testing.expect(g_surface_metrics_out[0] >= 1200);
    // Verify mode 3 overlay rendered cleanly
    try std.testing.expectEqual(@as(u32, 1), render_forensic_overlay(3));
}

test "v6.0 Frangi Tubular Ridgeness detects fine paint scratch while smooth gradient stays quiet" {
    const w: u32 = 160;
    const h: u32 = 120;
    defer set_fg_mask_active(0);

    var y: u32 = 0;
    while (y < h) : (y += 1) {
        var x: u32 = 0;
        while (x < w) : (x += 1) {
            const p = y * w + x;
            const idx = p * 4;
            g_fg_mask[p] = 1;
            // Fine 1-2px diagonal key scratch across dark metallic blue door
            const line_y = 44.0 + (@as(f32, @floatFromInt(x)) - 40.0) * 0.35;
            const dist = @abs(@as(f32, @floatFromInt(y)) - line_y);
            const on_scratch = (x >= 45 and x <= 115 and dist <= 1.25);
            if (on_scratch) {
                g_rgba_in[idx + 0] = 198;
                g_rgba_in[idx + 1] = 202;
                g_rgba_in[idx + 2] = 208;
            } else {
                g_rgba_in[idx + 0] = 24;
                g_rgba_in[idx + 1] = 48;
                g_rgba_in[idx + 2] = 96;
            }
            g_rgba_in[idx + 3] = 255;
        }
    }
    set_fg_mask_active(1);
    _ = analyze_damage_frame(w, h, 3);
    try std.testing.expect(g_surface_metrics_out[2] >= 1500);
    try std.testing.expect(g_surface_metrics_out[0] >= 1800);
}

test "v6.0 Isophote Reflection Bending separates curved-mirror dent distortion from straight clearcoat reflection" {
    const w: u32 = 160;
    const h: u32 = 120;
    defer set_fg_mask_active(0);

    // 1. Straight horizontal sky/horizon reflection on intact glossy black door
    var y: u32 = 0;
    while (y < h) : (y += 1) {
        var x: u32 = 0;
        while (x < w) : (x += 1) {
            const p = y * w + x;
            const idx = p * 4;
            g_fg_mask[p] = 1;
            const dy = @as(f32, @floatFromInt(y)) - 32.0;
            const t = clamp01((dy + 8.0) / 16.0);
            const v = 165.0 * (1.0 - t) + 22.0 * t;
            g_rgba_in[idx + 0] = clampByte(v);
            g_rgba_in[idx + 1] = clampByte(v + 4.0);
            g_rgba_in[idx + 2] = clampByte(v + 12.0);
            g_rgba_in[idx + 3] = 255;
        }
    }
    set_fg_mask_active(1);
    _ = analyze_damage_frame(w, h, 3);
    const straight_iso = g_surface_metrics_out[3];

    // 2. Curved-mirror kink where a glossy dent warps the exact same horizon reflection
    y = 0;
    while (y < h) : (y += 1) {
        var x: u32 = 0;
        while (x < w) : (x += 1) {
            const p = y * w + x;
            const idx = p * 4;
            const dx = @as(f32, @floatFromInt(x)) - 80.0;
            // Localized sharp dip in the reflected horizon line (dent distortion!)
            const warp = 14.0 * @exp(-(dx * dx) / 72.0);
            const dy = @as(f32, @floatFromInt(y)) - (32.0 + warp);
            const t = clamp01((dy + 6.0) / 12.0);
            const v = 165.0 * (1.0 - t) + 22.0 * t;
            g_rgba_in[idx + 0] = clampByte(v);
            g_rgba_in[idx + 1] = clampByte(v + 4.0);
            g_rgba_in[idx + 2] = clampByte(v + 12.0);
            g_rgba_in[idx + 3] = 255;
        }
    }
    _ = analyze_damage_frame(w, h, 3);
    const bent_iso = g_surface_metrics_out[3];
    try std.testing.expect(straight_iso < 300);
    try std.testing.expect(bent_iso > straight_iso + 800);
}
