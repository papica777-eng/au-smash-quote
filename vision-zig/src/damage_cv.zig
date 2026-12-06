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

pub const MAX_DIM: usize = 320;
pub const MAX_PIXELS: usize = MAX_DIM * MAX_DIM; // 102,400 px (~409 KB RGBA)
pub const GRID_COLS: usize = 8;
pub const GRID_ROWS: usize = 6;
pub const GRID_CELLS: usize = GRID_COLS * GRID_ROWS; // 48 spatial forensic cells
pub const MAX_REGIONS: usize = 8;
pub const REGION_STRIDE: usize = 12;
pub const SUMMARY_LEN: usize = 16;

// Damage type enum constants
pub const DMG_LIGHT_SCUFF: u32 = 0;
pub const DMG_PANEL_DENT: u32 = 1;
pub const DMG_SHARP_CREASE: u32 = 2;
pub const DMG_CRACKED_PLASTIC: u32 = 3;
pub const DMG_SHATTERED_GLASS: u32 = 4;
pub const DMG_STRUCTURAL_CRUSH: u32 = 5;

const CellStats = struct {
    pixel_count: u32 = 0,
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

/// Renders one of 3 forensic visual overlays into `g_overlay_out` from cached geometry:
///   mode 0 = Thermal Damage & Crease Energy Overlay (semi-transparent alpha)
///   mode 1 = 3D Tangent-Space Normal Map (RGB surface buckling scanner)
///   mode 2 = Ambient Occlusion Depth & Cavity Map (highlights deep crush pockets)
export fn render_forensic_overlay(mode: u32) u32 {
    const w = g_last_w;
    const h = g_last_h;
    if (w < 8 or h < 8 or w * h > MAX_PIXELS) return 0;
    const total = w * h;

    var i: usize = 0;
    while (i < total) : (i += 1) {
        const b = i * 4;
        if (mode == 1) {
            // Tangent-space normal map [-1, 1] -> [0, 255]
            g_overlay_out[b] = clampByte((g_nx[i] * 0.5 + 0.5) * 255.0);
            g_overlay_out[b + 1] = clampByte((g_ny[i] * 0.5 + 0.5) * 255.0);
            g_overlay_out[b + 2] = clampByte((g_nz[i] * 0.5 + 0.5) * 255.0);
            g_overlay_out[b + 3] = 235;
        } else if (mode == 2) {
            // AO Cavity & Crush Depth map (deep cavities glow magenta/crimson, intact = cool slate)
            const cav = clamp01(1.0 - g_ao[i]);
            const d = clamp01(g_depth[i]);
            if (cav > 0.32) {
                const t = clamp01((cav - 0.32) / 0.68);
                g_overlay_out[b] = clampByte(180.0 + 75.0 * t);
                g_overlay_out[b + 1] = clampByte(30.0 * (1.0 - t));
                g_overlay_out[b + 2] = clampByte(120.0 * (1.0 - 0.5 * t));
                g_overlay_out[b + 3] = 240;
            } else {
                const gray = clampByte((0.22 + d * 0.68) * (1.0 - cav * 0.7) * 255.0);
                g_overlay_out[b] = gray;
                g_overlay_out[b + 1] = clampByte(@as(f32, @floatFromInt(gray)) * 0.96);
                g_overlay_out[b + 2] = clampByte(@as(f32, @floatFromInt(gray)) * 1.05);
                g_overlay_out[b + 3] = 235;
            }
        } else {
            // Mode 0: Multi-feature Forensic Damage Heatmap
            const e = clamp01(g_energy[i] * 1.55);
            const glass = g_glass_spike[i];
            if (glass > 0.55) {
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
                // Undamaged bodywork -> subtle translucent teal tint
                g_overlay_out[b] = 15;
                g_overlay_out[b + 1] = 118;
                g_overlay_out[b + 2] = 110;
                g_overlay_out[b + 3] = 16;
            }
        }
    }
    return 1;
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

    // ── PASS 1: Rec.709 Luminance, HSV Saturation, Specular Glare & Safe Init ──
    var glare_pixels: u32 = 0;
    var sat_sum_center: f32 = 0.0;
    var lum_sum_center: f32 = 0.0;
    var center_count: u32 = 0;

    var y: usize = 0;
    while (y < h) : (y += 1) {
        const in_cy = (y >= h / 6) and (y < (h * 5) / 6);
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

            if (lum > 0.94 and sat < 0.08) {
                glare_pixels += 1;
            }
            if (in_cy and x >= w / 6 and x < (w * 5) / 6) {
                sat_sum_center += sat;
                lum_sum_center += lum;
                center_count += 1;
            }
        }
    }

    const body_sat_mean = if (center_count > 0) sat_sum_center / @as(f32, @floatFromInt(center_count)) else 0.15;
    const body_lum_mean = if (center_count > 0) lum_sum_center / @as(f32, @floatFromInt(center_count)) else 0.45;

    // ── PASS 2: Scharr 3x3 Directional Gradients + Laplacian Focus Sharpness ──
    var lap_abs_sum: f32 = 0.0;

    y = 1;
    while (y < h - 1) : (y += 1) {
        var x: usize = 1;
        while (x < w - 1) : (x += 1) {
            const idx = y * w + x;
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
            const xf: f32 = @floatFromInt(x);
            const dist = @sqrt((xf - cx_f) * (xf - cx_f) + (yf - cy_f) * (yf - cy_f)) / max_r;
            const radial = clamp01(1.0 - dist);
            g_depth[idx] = clamp01(g_lum[idx] * 0.58 + clamp01(g_grad[idx] * 2.2) * 0.27 + radial * 0.15);
        }
    }

    // ── PASS 4: Tangent-Space Normal Vectors (nx, ny, nz) from Depth Field ──
    const bump_scale: f32 = 3.2;
    y = 1;
    while (y < h - 1) : (y += 1) {
        var x: usize = 1;
        while (x < w - 1) : (x += 1) {
            const idx = y * w + x;
            const tl = g_depth[(y - 1) * w + (x - 1)];
            const tc = g_depth[(y - 1) * w + x];
            const tr = g_depth[(y - 1) * w + (x + 1)];
            const ml = g_depth[idx - 1];
            const mr = g_depth[idx + 1];
            const bl = g_depth[(y + 1) * w + (x - 1)];
            const bc = g_depth[(y + 1) * w + x];
            const br = g_depth[(y + 1) * w + (x + 1)];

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

    y = 2;
    while (y < h - 2) : (y += 1) {
        const yi: i32 = @intCast(y);
        const gy_cell = @min(GRID_ROWS - 1, (y * GRID_ROWS) / h);
        var x: usize = 2;
        while (x < w - 2) : (x += 1) {
            const xi: i32 = @intCast(x);
            const idx = y * w + x;
            const gx_cell = @min(GRID_COLS - 1, (x * GRID_COLS) / w);

            // 5a. Normal curvature divergence |∇N|
            const dnx = @abs(g_nx[idx + 1] - g_nx[idx - 1]) + @abs(g_nx[idx + w] - g_nx[idx - w]);
            const dny = @abs(g_ny[idx + 1] - g_ny[idx - 1]) + @abs(g_ny[idx + w] - g_ny[idx - w]);
            const norm_div = clamp01((dnx + dny) * 0.42);

            // 5b. 2nd-order Scharr crease spike
            const g = g_grad[idx];
            const avg_g = (g_grad[idx - 1] + g_grad[idx + 1] + g_grad[idx - w] + g_grad[idx + w]) * 0.25;
            const crease_spike = clamp01((@abs(g - avg_g) * 2.1) + g * 1.15);
            g_curv[idx] = clamp01(norm_div * 0.55 + crease_spike * 0.45);

            // 5c. 8-Direction Horizon AO Cavity Depth (r = 2, 4)
            const cz = g_depth[idx];
            var occ: f32 = 0.0;
            var d_idx: usize = 0;
            while (d_idx < 8) : (d_idx += 1) {
                var max_h: f32 = 0.0;
                const step1_x = std.math.clamp(xi + dirs_x[d_idx] * 2, 0, wi - 1);
                const step1_y = std.math.clamp(yi + dirs_y[d_idx] * 2, 0, hi - 1);
                const diff1 = g_depth[@as(usize, @intCast(step1_y)) * w + @as(usize, @intCast(step1_x))] - cz - 0.025;
                if (diff1 > 0.0) max_h = @max(max_h, clamp01(diff1 * 2.4));

                const step2_x = std.math.clamp(xi + dirs_x[d_idx] * 4, 0, wi - 1);
                const step2_y = std.math.clamp(yi + dirs_y[d_idx] * 4, 0, hi - 1);
                const diff2 = g_depth[@as(usize, @intCast(step2_y)) * w + @as(usize, @intCast(step2_x))] - cz - 0.03;
                if (diff2 > 0.0) max_h = @max(max_h, clamp01(diff2 * 1.8));
                occ += max_h;
            }
            const cavity = clamp01((occ / 8.0) * 1.65);
            g_ao[idx] = clamp01(1.0 - cavity);
            if (cavity > max_cavity_px) max_cavity_px = cavity;

            // 5d. Paint scrape / exposed primer / bare metal / transfer discontinuity
            const sat_local_avg = (g_sat[idx - 2] + g_sat[idx + 2] + g_sat[idx - 2 * w] + g_sat[idx + 2 * w]) * 0.25;
            const sat_drop = @abs(g_sat[idx] - sat_local_avg);
            const lum_contrast = @abs(g_lum[idx] - body_lum_mean);
            const paint_anom = clamp01((sat_drop * 1.8 + (if (body_sat_mean > 0.12 and g_sat[idx] < body_sat_mean * 0.45) @as(f32, 0.35) else @as(f32, 0.0))) * clamp01(g * 3.2) + lum_contrast * g * 0.9);
            g_paint_loss[idx] = paint_anom;

            // 5e. Shattered glass / fractured headlamp spiderweb detector
            const flip_x: f32 = if ((g_gx[idx - 1] * g_gx[idx + 1]) < -0.004) 1.0 else 0.0;
            const flip_y: f32 = if ((g_gy[idx - w] * g_gy[idx + w]) < -0.004) 1.0 else 0.0;
            const bright_shard: f32 = if (g_lum[idx] > 0.62 and g_sat[idx] < 0.28) 1.0 else 0.0;
            const glass_val = clamp01((flip_x + flip_y) * 0.38 * clamp01(g * 4.5) * (0.45 + 0.55 * bright_shard));
            g_glass_spike[idx] = glass_val;

            // 5f. Fused Forensic Damage Energy
            const energy = clamp01(
                g_curv[idx] * 0.44 +
                    cavity * 0.26 +
                    paint_anom * 0.16 +
                    glass_val * 0.14,
            );
            g_energy[idx] = energy;

            global_paint_sum += paint_anom;
            global_glass_sum += glass_val;
            global_crease_sum += g_curv[idx];
            global_energy_sum += energy;
            if (energy > 0.26) high_energy_pixels += 1;

            const c_idx = gy_cell * GRID_COLS + gx_cell;
            g_cells[c_idx].pixel_count += 1;
            g_cells[c_idx].energy_sum += energy;
            if (energy > g_cells[c_idx].energy_max) g_cells[c_idx].energy_max = energy;
            g_cells[c_idx].cavity_sum += cavity;
            g_cells[c_idx].paint_sum += paint_anom;
            g_cells[c_idx].glass_sum += glass_val;
            g_cells[c_idx].crease_sum += g_curv[idx];
            if (g_lum[idx] < 0.16) g_cells[c_idx].dark_count += 1;
        }
    }

    const interior_px: f32 = @floatFromInt(@max(@as(usize, 1), (w - 4) * (h - 4)));

    // ── PASS 6: Adaptive Cell Thresholding & Connected-Component Bounding Boxes ──
    var mean_cell_energy: f32 = 0.0;
    var valid_cells: f32 = 0.0;

    var ci: usize = 0;
    while (ci < GRID_CELLS) : (ci += 1) {
        if (g_cells[ci].pixel_count > 0) {
            const m = g_cells[ci].energy_sum / @as(f32, @floatFromInt(g_cells[ci].pixel_count));
            g_cell_means[ci] = m;
            g_cell_energy_out[ci] = toBps(m);
            mean_cell_energy += m;
            valid_cells += 1.0;
        }
    }
    const global_cell_avg = if (valid_cells > 0.0) mean_cell_energy / valid_cells else 0.0;
    const active_thresh = @max(@as(f32, 0.19), global_cell_avg * 1.18);

    ci = 0;
    while (ci < GRID_CELLS) : (ci += 1) {
        const row = ci / GRID_COLS;
        const col = ci % GRID_COLS;
        const is_corner = (row == 0 or row == GRID_ROWS - 1) and (col == 0 or col == GRID_COLS - 1);
        const eff_thresh = if (is_corner) active_thresh * 1.28 else active_thresh;
        if (g_cell_means[ci] >= eff_thresh or (g_cells[ci].energy_max >= 0.72 and g_cell_means[ci] >= 0.15)) {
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

            comp_px += g_cells[cur].pixel_count;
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
        const area_f = clamp01(@as(f32, @floatFromInt(comp_cells)) / @as(f32, @floatFromInt(GRID_CELLS)));
        const conf_f = clamp01(0.48 + severity_f * 0.38 + @min(@as(f32, 0.13), area_f * 0.4));

        const x0: u32 = @intCast((min_col * 1000) / GRID_COLS);
        const y0: u32 = @intCast((min_row * 1000) / GRID_ROWS);
        const x1: u32 = @intCast(((max_col + 1) * 1000) / GRID_COLS);
        const y1: u32 = @intCast(((max_row + 1) * 1000) / GRID_ROWS);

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
}
