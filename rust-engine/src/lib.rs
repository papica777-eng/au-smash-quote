//! Deterministic AUD integer-cent accounting, Australian 10% GST, labour/markup math,
//! ISO-3779 VIN validator, and FNV-1a 64-bit quote integrity fingerprint Wasm kernel.
//!
//! Zero floating-point operations in financial paths. All monetary inputs/outputs are
//! signed 64-bit integer cents (`i64`, where `100` = `A$1.00`).

use core::slice;

/// Allocate `len` bytes in Wasm linear memory for UTF-8 string transfer from JS.
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    if len == 0 {
        return core::ptr::null_mut();
    }
    let mut buf = Vec::<u8>::with_capacity(len);
    let ptr = buf.as_mut_ptr();
    core::mem::forget(buf);
    ptr
}

/// Free memory previously allocated by `alloc`.
///
/// # Safety
/// `ptr` must have been returned by `alloc(len)` and not yet freed.
#[no_mangle]
pub unsafe extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    if ptr.is_null() || len == 0 {
        return;
    }
    let _ = Vec::from_raw_parts(ptr, 0, len);
}

/// Part line subtotal in integer cents: `unit_cents * qty`.
#[no_mangle]
pub extern "C" fn calc_part_line_cents(unit_cents: i64, qty: u32) -> i64 {
    if unit_cents <= 0 || qty == 0 {
        return 0;
    }
    unit_cents.saturating_mul(qty as i64)
}

/// Markup amount in integer cents from basis points (`1500` = `15.00%`), half-up rounded.
#[no_mangle]
pub extern "C" fn calc_markup_cents(base_cents: i64, markup_bps: u32) -> i64 {
    if base_cents <= 0 || markup_bps == 0 {
        return 0;
    }
    let prod = (base_cents as i128).saturating_mul(markup_bps as i128);
    let rounded = (prod + 5_000) / 10_000;
    rounded.clamp(0, i64::MAX as i128) as i64
}

/// Labour line amount in integer cents from hours in hundredths (`250` = `2.50 hrs`)
/// multiplied by hourly rate in cents (`11000` = `A$110.00/hr`), half-up rounded.
#[no_mangle]
pub extern "C" fn calc_labour_line_cents(hours_hundredths: u32, rate_cents: i64) -> i64 {
    if hours_hundredths == 0 || rate_cents <= 0 {
        return 0;
    }
    let prod = (hours_hundredths as i128).saturating_mul(rate_cents as i128);
    let rounded = (prod + 50) / 100;
    rounded.clamp(0, i64::MAX as i128) as i64
}

/// Australian 10% GST added on top of an ex-GST subtotal (half-up rounded to nearest cent).
/// Example: `$16,898.84` (`1689884`) -> `$1,689.88` (`168988`).
#[no_mangle]
pub extern "C" fn calc_au_gst_ex_cents(ex_gst_cents: i64) -> i64 {
    if ex_gst_cents <= 0 {
        return 0;
    }
    ((ex_gst_cents as i128 + 5) / 10).clamp(0, i64::MAX as i128) as i64
}

/// Australian 10% GST component extracted from a GST-inclusive price (`1/11th`, half-up rounded).
#[no_mangle]
pub extern "C" fn calc_au_gst_inc_cents(inc_gst_cents: i64) -> i64 {
    if inc_gst_cents <= 0 {
        return 0;
    }
    ((inc_gst_cents as i128 + 5) / 11).clamp(0, i64::MAX as i128) as i64
}

/// Ex-GST subtotal across all 5 Australian smash repair quote categories.
#[no_mangle]
pub extern "C" fn calc_quote_ex_gst_cents(
    rr_cents: i64,
    repair_cents: i64,
    paint_cents: i64,
    parts_cents: i64,
    parts_markup_cents: i64,
    other_cents: i64,
) -> i64 {
    rr_cents
        .max(0)
        .saturating_add(repair_cents.max(0))
        .saturating_add(paint_cents.max(0))
        .saturating_add(parts_cents.max(0))
        .saturating_add(parts_markup_cents.max(0))
        .saturating_add(other_cents.max(0))
}

/// Grand Total (Inc-GST) = Ex-GST + 10% AU GST.
#[no_mangle]
pub extern "C" fn calc_quote_grand_total_cents(
    rr_cents: i64,
    repair_cents: i64,
    paint_cents: i64,
    parts_cents: i64,
    parts_markup_cents: i64,
    other_cents: i64,
) -> i64 {
    let ex_gst = calc_quote_ex_gst_cents(
        rr_cents,
        repair_cents,
        paint_cents,
        parts_cents,
        parts_markup_cents,
        other_cents,
    );
    let gst = calc_au_gst_ex_cents(ex_gst);
    ex_gst.saturating_add(gst)
}

/// Net insurer payable after subtracting policy excess (clamped to `>= 0`).
#[no_mangle]
pub extern "C" fn calc_net_insurer_cents(grand_total_cents: i64, excess_cents: i64) -> i64 {
    let gt = grand_total_cents.max(0);
    let ex = excess_cents.max(0);
    gt.saturating_sub(ex).max(0)
}

/// Repair-to-Pre-Accident-Value ratio in basis points (`6500` = `65.00%`).
/// Returns `0` when `pabv_cents <= 0`.
#[no_mangle]
pub extern "C" fn eval_writeoff_ratio_bps(grand_total_cents: i64, pabv_cents: i64) -> i32 {
    if grand_total_cents <= 0 || pabv_cents <= 0 {
        return 0;
    }
    let num = (grand_total_cents as i128).saturating_mul(10_000);
    let den = pabv_cents as i128;
    let bps = (num + den / 2) / den;
    bps.clamp(0, i32::MAX as i128) as i32
}

/// Evaluates Australian insurer Total Loss / Statutory Write-Off compliance (from `.soul` policy):
/// - `0` = Repairable OK (safely below threshold)
/// - `1` = Borderline Warning (within 10.00% / 1000 bps of write-off threshold)
/// - `2` = Total Loss / Write-Off Threshold Reached or Exceeded
#[no_mangle]
pub extern "C" fn eval_insurer_writeoff_status(
    grand_total_cents: i64,
    pabv_cents: i64,
    threshold_bps: u32,
) -> i32 {
    if pabv_cents <= 0 || threshold_bps == 0 {
        return 0;
    }
    let ratio = eval_writeoff_ratio_bps(grand_total_cents, pabv_cents);
    let thresh = threshold_bps as i32;
    if ratio >= thresh {
        2
    } else if ratio >= (thresh - 1_000).max(0) {
        1
    } else {
        0
    }
}

/// Signed price variance in basis points between a shop's quoted price and an AU market benchmark:
/// `+2500` = quoted +25.00% ABOVE market; `-1000` = quoted 10.00% BELOW market.
#[no_mangle]
pub extern "C" fn eval_price_variance_bps(quoted_cents: i64, benchmark_cents: i64) -> i32 {
    if quoted_cents <= 0 || benchmark_cents <= 0 {
        return 0;
    }
    let diff = (quoted_cents as i128) - (benchmark_cents as i128);
    let num = diff.saturating_mul(10_000);
    let den = benchmark_cents as i128;
    let bps = if num >= 0 {
        (num + den / 2) / den
    } else {
        (num - den / 2) / den
    };
    bps.clamp(i32::MIN as i128, i32::MAX as i128) as i32
}

fn vin_char_value(b: u8) -> Option<u32> {
    match b {
        b'0'..=b'9' => Some((b - b'0') as u32),
        b'A' | b'J' => Some(1),
        b'B' | b'K' | b'S' => Some(2),
        b'C' | b'L' | b'T' => Some(3),
        b'D' | b'M' | b'U' => Some(4),
        b'E' | b'N' | b'V' => Some(5),
        b'F' | b'W' => Some(6),
        b'G' | b'P' | b'X' => Some(7),
        b'H' | b'Y' => Some(8),
        b'R' | b'Z' => Some(9),
        _ => None, // Rejects I, O, Q and non-alphanumeric
    }
}

/// Validates a 17-character VIN under ISO 3779:
/// - Returns `0` if invalid (wrong length, contains forbidden `I`/`O`/`Q`, or invalid characters)
/// - Returns `1` if valid 17-char ISO-3779 format (standard for AU/JP/EU vehicles such as Mitsubishi `JMF...`)
/// - Returns `2` if valid 17-char ISO-3779 AND North American Mod-11 check digit at position 9 matches
///
/// # Safety
/// `ptr` must be valid for `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn validate_vin_iso3779(ptr: *const u8, len: usize) -> i32 {
    if ptr.is_null() || len != 17 {
        return 0;
    }
    let bytes = slice::from_raw_parts(ptr, len);
    const WEIGHTS: [u32; 17] = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

    let mut sum: u32 = 0;
    for (i, &raw) in bytes.iter().enumerate() {
        let up = raw.to_ascii_uppercase();
        let val = match vin_char_value(up) {
            Some(v) => v,
            None => return 0,
        };
        sum += val * WEIGHTS[i];
    }

    let check_byte = bytes[8].to_ascii_uppercase();
    let expected = match sum % 11 {
        10 => b'X',
        rem => b'0' + (rem as u8),
    };

    if check_byte == expected {
        2
    } else {
        1
    }
}

/// Deterministic 64-bit FNV-1a integrity fingerprint over canonical quote UTF-8 payload.
///
/// # Safety
/// `ptr` must be valid for `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn fnv1a_quote_hash(ptr: *const u8, len: usize) -> u64 {
    const FNV_OFFSET: u64 = 0xcbf2_9ce4_8422_2325;
    const FNV_PRIME: u64 = 0x0000_0100_0000_01b3;

    if ptr.is_null() || len == 0 {
        return FNV_OFFSET;
    }
    let bytes = slice::from_raw_parts(ptr, len);
    let mut hash = FNV_OFFSET;
    for &b in bytes {
        hash ^= b as u64;
        hash = hash.wrapping_mul(FNV_PRIME);
    }
    hash
}

/// Validates an 11-digit Australian Business Number (ABN) using the official ATO Modulus-89 rule:
/// strips spaces/hyphens, subtracts 1 from digit 0, multiplies by ATO weights, and checks `sum % 89 == 0`.
/// Returns `1` if valid ATO ABN, `0` otherwise.
///
/// # Safety
/// `ptr` must be valid for `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn validate_abn_ato_mod89(ptr: *const u8, len: usize) -> i32 {
    if ptr.is_null() || len == 0 {
        return 0;
    }
    const WEIGHTS: [u32; 11] = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
    let bytes = slice::from_raw_parts(ptr, len);
    let mut digits = [0u32; 11];
    let mut count = 0usize;

    for &b in bytes {
        if b == b' ' || b == b'-' {
            continue;
        }
        if !b.is_ascii_digit() || count >= 11 {
            return 0;
        }
        digits[count] = (b - b'0') as u32;
        count += 1;
    }

    if count != 11 || digits[0] == 0 {
        return 0;
    }

    digits[0] -= 1;
    let mut sum: u32 = 0;
    for i in 0..11 {
        sum += digits[i] * WEIGHTS[i];
    }

    if sum % 89 == 0 { 1 } else { 0 }
}

/// Bare-metal Scharr 3x3 Gradient + Normal-Curvature Damage Pixel Analyzer
/// (ported from `37_AETERNA_3D_SOVEREIGN_STUDIO` Rec.709 + Scharr kernels).
///
/// - Reads `width * height * 4` RGBA bytes from `rgba_ptr`.
/// - Writes `width * height * 4` RGBA forensic dent/crumple heatmap bytes to `heatmap_ptr` (if non-null).
/// - Returns packed `u64`:
///   - bits  0..16: `severity_score` (0..10000)
///   - bits 16..32: `crease_density_bps` (0..10000)
///   - bits 32..40: `severity_tier` (`0` = Light, `1` = Medium, `2` = Heavy Crush)
///
/// # Safety
/// `rgba_ptr` must be valid for `width * height * 4` bytes; `heatmap_ptr` if non-null must also be `width * height * 4` bytes.
#[no_mangle]
pub unsafe extern "C" fn analyze_damage_pixels_scharr(
    rgba_ptr: *const u8,
    width: u32,
    height: u32,
    heatmap_ptr: *mut u8,
) -> u64 {
    if rgba_ptr.is_null() || width < 4 || height < 4 {
        return 0;
    }
    let w = width as usize;
    let h = height as usize;
    let total_px = w.saturating_mul(h);
    let rgba = slice::from_raw_parts(rgba_ptr, total_px * 4);

    // 1. Rec. 709 Linear Luminance + Alpha-Aware Foreground Mask + Specular Glare Flag
    // Pixels with alpha == 0 are masked background (strictly excluded with zero artificial border edges).
    let mut lum = vec![0.0f32; total_px];
    let mut fg = vec![false; total_px];
    let mut is_glare = vec![false; total_px];
    for i in 0..total_px {
        let base = i * 4;
        if rgba[base + 3] == 0 {
            continue;
        }
        fg[i] = true;
        let r = rgba[base] as f32 / 255.0;
        let g = rgba[base + 1] as f32 / 255.0;
        let b = rgba[base + 2] as f32 / 255.0;
        let l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        let cmax = r.max(g).max(b);
        let cmin = r.min(g).min(b);
        let sat = if cmax > 0.001 { (cmax - cmin) / cmax } else { 0.0 };
        lum[i] = l;
        if l > 0.82 && sat < 0.16 {
            is_glare[i] = true;
        }
    }

    // 2. Scharr 3x3 gradient magnitude (strictly inside foreground interior; skips silhouette contour!)
    let mut grad = vec![0.0f32; total_px];
    let mut fg_interior = vec![false; total_px];
    let mut fg_interior_count: u64 = 0;
    for y in 1..(h - 1) {
        for x in 1..(w - 1) {
            let idx = y * w + x;
            if !fg[idx] {
                continue;
            }
            if !fg[(y - 1) * w + (x - 1)]
                || !fg[(y - 1) * w + x]
                || !fg[(y - 1) * w + (x + 1)]
                || !fg[idx - 1]
                || !fg[idx + 1]
                || !fg[(y + 1) * w + (x - 1)]
                || !fg[(y + 1) * w + x]
                || !fg[(y + 1) * w + (x + 1)]
            {
                continue;
            }
            fg_interior[idx] = true;
            fg_interior_count += 1;

            let tl = lum[(y - 1) * w + (x - 1)];
            let tc = lum[(y - 1) * w + x];
            let tr = lum[(y - 1) * w + (x + 1)];
            let ml = lum[idx - 1];
            let mr = lum[idx + 1];
            let bl = lum[(y + 1) * w + (x - 1)];
            let bc = lum[(y + 1) * w + x];
            let br = lum[(y + 1) * w + (x + 1)];

            let gx = ((-3.0 * tl + 3.0 * tr) + (-10.0 * ml + 10.0 * mr) + (-3.0 * bl + 3.0 * br)) / 32.0;
            let gy = ((-3.0 * tl - 10.0 * tc - 3.0 * tr) + (3.0 * bl + 10.0 * bc + 3.0 * br)) / 32.0;
            grad[idx] = (gx * gx + gy * gy).sqrt();
        }
    }

    // 3. Aggregate crease anomalies strictly over non-glare foreground car pixels
    let mut high_crease_count: u64 = 0;
    let mut energy_sum: f64 = 0.0;
    let interior_count = fg_interior_count.max(1) as f64;

    let heatmap = if heatmap_ptr.is_null() {
        None
    } else {
        Some(slice::from_raw_parts_mut(heatmap_ptr, total_px * 4))
    };

    // Pass 2: compute local gradient jump (2nd-order dent crease) and paint heatmap
    for y in 1..(h - 1) {
        for x in 1..(w - 1) {
            let idx = y * w + x;
            if !fg_interior[idx] || is_glare[idx] {
                continue;
            }
            let g = grad[idx];
            let avg_n = (grad[idx - 1] + grad[idx + 1] + grad[idx - w] + grad[idx + w]) * 0.25;
            let curvature_spike = (g - avg_n).abs() + g * 0.65;
            energy_sum += (curvature_spike as f64).min(1.0);

            if curvature_spike > 0.145 {
                high_crease_count += 1;
            }
        }
    }

    if let Some(hm) = heatmap {
        for i in 0..total_px {
            let base = i * 4;
            if !fg[i] {
                hm[base] = 0;
                hm[base + 1] = 0;
                hm[base + 2] = 0;
                hm[base + 3] = 0;
                continue;
            }
            let g = if is_glare[i] { 0.0 } else { grad[i] };
            let intensity = (g * 3.8).clamp(0.0, 1.0);
            if intensity > 0.48 {
                // Severe crease/crumple -> Crimson hot zone
                hm[base] = 220;
                hm[base + 1] = (60.0 * (1.0 - intensity)) as u8;
                hm[base + 2] = 38;
                hm[base + 3] = (185.0 * intensity) as u8;
            } else if intensity > 0.22 {
                // Moderate deformation -> Amber warning zone
                hm[base] = 245;
                hm[base + 1] = 158;
                hm[base + 2] = 11;
                hm[base + 3] = (120.0 * intensity) as u8;
            } else {
                // Smooth undamaged bodywork -> transparent teal
                hm[base] = 15;
                hm[base + 1] = 118;
                hm[base + 2] = 110;
                hm[base + 3] = 24;
            }
        }
    }

    let crease_bps = ((high_crease_count as f64 / interior_count) * 10_000.0).clamp(0.0, 10_000.0) as u64;
    let mean_energy = (energy_sum / interior_count) * 10_000.0;
    let severity_score = (mean_energy * 2.4 + (crease_bps as f64) * 0.65).clamp(0.0, 10_000.0) as u64;

    let severity_tier: u64 = if severity_score >= 3400 || crease_bps >= 2200 {
        2 // Heavy Crush / Structural
    } else if severity_score >= 1650 || crease_bps >= 900 {
        1 // Medium Panel Dent
    } else {
        0 // Light / Scuff
    };

    (severity_score & 0xFFFF) | ((crease_bps & 0xFFFF) << 16) | ((severity_tier & 0xFF) << 32)
}

#[inline]
fn clamp01_f64(v: f64) -> f64 {
    if v < 0.0 {
        0.0
    } else if v > 1.0 {
        1.0
    } else {
        v
    }
}

#[inline]
fn spatial_overlap_f64(cx: f64, cy: f64, tx: f64, ty: f64, rx: f64, ry: f64) -> f64 {
    let dx = (cx - tx) / rx;
    let dy = (cy - ty) / ry;
    let d2 = dx * dx + dy * dy;
    if d2 >= 2.25 {
        return 0.0;
    }
    clamp01_f64(1.0 - (d2 / 2.25))
}

/// Bit-exact Rust/Wasm execution kernel mirrored from `vision-mojo/damage_bayesian_tensor.mojo`.
/// Maps Zig 3D Geometry localized regions (`region_count * 12` `u32` words) + impact `zone_id`
/// into Bayesian posterior probabilities across 15 AU collision panels, causal hidden-damage
/// risk propagation, ADAS/structural flags, and Shannon entropy.
///
/// `out_panels_ptr` must have capacity for `15 * 4 = 60` `u32` entries:
///   `[panel_idx, prob_bps (0..10000), hidden_risk_bps (0..10000), action_code (0..4)]`
///
/// # Safety
/// `regions_ptr` must be valid for `region_count * 12` `u32` words (if `region_count > 0`);
/// `out_panels_ptr` must be valid for `60` `u32` words.
#[no_mangle]
pub unsafe extern "C" fn eval_bayesian_panel_tensor(
    regions_ptr: *const u32,
    region_count: u32,
    zone_id: u32,
    out_panels_ptr: *mut u32,
) -> u64 {
    eval_bayesian_panel_tensor_in_vehicle_box(
        regions_ptr,
        region_count,
        zone_id,
        0,
        0,
        1000,
        1000,
        out_panels_ptr,
    )
}

/// Vehicle-box-normalized Mojo Bayesian Panel Tensor kernel.
/// Remaps damage region centroids `(x0..x1, y0..y1)` relative to the segmented primary vehicle
/// bounding box `[vx0, vy0, vx1, vy1]` (0..1000) before spatial panel inference so off-center
/// or wide outdoor photos map accurately onto the car's actual panels.
///
/// # Safety
/// Same invariants as `eval_bayesian_panel_tensor`.
#[no_mangle]
pub unsafe extern "C" fn eval_bayesian_panel_tensor_in_vehicle_box(
    regions_ptr: *const u32,
    region_count: u32,
    zone_id: u32,
    vx0: u32,
    vy0: u32,
    vx1: u32,
    vy1: u32,
    out_panels_ptr: *mut u32,
) -> u64 {
    if out_panels_ptr.is_null() {
        return 0;
    }
    let out = slice::from_raw_parts_mut(out_panels_ptr, 15 * 4);
    for slot in out.iter_mut() {
        *slot = 0;
    }

    let (bx0, by0, bx1, by1) = if vx1 > vx0 + 50 && vy1 > vy0 + 50 {
        (
            vx0 as f64 / 1000.0,
            vy0 as f64 / 1000.0,
            (vx1.min(1000)) as f64 / 1000.0,
            (vy1.min(1000)) as f64 / 1000.0,
        )
    } else {
        (0.0, 0.0, 1.0, 1.0)
    };
    let bw = (bx1 - bx0).max(0.05);
    let bh = (by1 - by0).max(0.05);

    let mut probs = [0.0f64; 15];
    let mut hidden = [0.0f64; 15];
    let mut max_cavity_for_panel = [0.0f64; 15];
    let mut max_glass_for_panel = [0.0f64; 15];
    let mut max_region_cavity = 0.0f64;
    let mut has_structural_region = false;

    let count = (region_count as usize).min(8);
    if !regions_ptr.is_null() && count > 0 {
        let regs = slice::from_raw_parts(regions_ptr, count * 12);
        for i in 0..count {
            let b = i * 12;
            let x0 = regs[b] as f64 / 1000.0;
            let y0 = regs[b + 1] as f64 / 1000.0;
            let x1 = regs[b + 2] as f64 / 1000.0;
            let y1 = regs[b + 3] as f64 / 1000.0;
            let dmg_type = regs[b + 4];
            let severity = regs[b + 5] as f64 / 10000.0;
            let cavity = regs[b + 7] as f64 / 10000.0;
            let paint_loss = regs[b + 8] as f64 / 10000.0;
            let glass_shatter = regs[b + 9] as f64 / 10000.0;
            let crease = regs[b + 10] as f64 / 10000.0;

            if cavity > max_region_cavity {
                max_region_cavity = cavity;
            }
            if dmg_type == 5 || (cavity >= 0.52 && crease >= 0.55) {
                has_structural_region = true;
            }

            let raw_cx = (x0 + x1) * 0.5;
            let raw_cy = (y0 + y1) * 0.5;
            let cx = clamp01_f64((raw_cx - bx0) / bw);
            let cy = clamp01_f64((raw_cy - by0) / bh);
            let base_energy = clamp01_f64(severity * 0.65 + crease * 0.20 + cavity * 0.15);
            if base_energy < 0.18 {
                continue;
            }

            let mut add_p = |idx: usize, delta: f64| {
                if delta > 0.01 {
                    probs[idx] = clamp01_f64(probs[idx] + delta);
                    if cavity > max_cavity_for_panel[idx] {
                        max_cavity_for_panel[idx] = cavity;
                    }
                    if glass_shatter > max_glass_for_panel[idx] {
                        max_glass_for_panel[idx] = glass_shatter;
                    }
                }
            };

            match zone_id {
                0 => {
                    // Front
                    let w_bump = spatial_overlap_f64(cx, cy, 0.50, 0.72, 0.44, 0.26);
                    let w_bonnet = spatial_overlap_f64(cx, cy, 0.50, 0.34, 0.36, 0.22);
                    let w_grille = spatial_overlap_f64(cx, cy, 0.50, 0.56, 0.24, 0.18);
                    let w_headl = spatial_overlap_f64(cx, cy, 0.22, 0.50, 0.19, 0.18)
                        .max(spatial_overlap_f64(cx, cy, 0.78, 0.50, 0.19, 0.18));
                    let w_guard = spatial_overlap_f64(cx, cy, 0.14, 0.48, 0.18, 0.28)
                        .max(spatial_overlap_f64(cx, cy, 0.86, 0.48, 0.18, 0.28));
                    let w_wind = spatial_overlap_f64(cx, cy, 0.50, 0.14, 0.40, 0.18);

                    add_p(0, base_energy * w_bump * (0.85 + 0.30 * paint_loss));
                    add_p(1, base_energy * w_bonnet * (0.82 + 0.35 * crease));
                    add_p(2, base_energy * w_guard * (0.80 + 0.30 * crease));
                    add_p(3, base_energy * w_headl * (0.65 + 0.70 * glass_shatter));
                    add_p(4, base_energy * w_grille * (0.75 + 0.40 * cavity));
                    add_p(14, base_energy * w_wind * (0.45 + 0.85 * glass_shatter));
                    if cavity > 0.38 && w_bump.max(w_grille) > 0.35 {
                        add_p(5, base_energy * cavity * 0.92);
                    }
                }
                1 => {
                    // Rear
                    let w_rbump = spatial_overlap_f64(cx, cy, 0.50, 0.74, 0.44, 0.25);
                    let w_tgate = spatial_overlap_f64(cx, cy, 0.50, 0.44, 0.34, 0.24);
                    let w_tlamp = spatial_overlap_f64(cx, cy, 0.22, 0.48, 0.18, 0.18)
                        .max(spatial_overlap_f64(cx, cy, 0.78, 0.48, 0.18, 0.18));
                    let w_qtr = spatial_overlap_f64(cx, cy, 0.13, 0.52, 0.18, 0.32)
                        .max(spatial_overlap_f64(cx, cy, 0.87, 0.52, 0.18, 0.32));

                    add_p(6, base_energy * w_rbump * (0.88 + 0.25 * paint_loss));
                    add_p(7, base_energy * w_tgate * (0.84 + 0.32 * cavity));
                    add_p(8, base_energy * w_qtr * (0.82 + 0.30 * crease));
                    add_p(9, base_energy * w_tlamp * (0.65 + 0.72 * glass_shatter));
                }
                2 => {
                    // LH Side (front on left)
                    let w_fguard = spatial_overlap_f64(cx, cy, 0.16, 0.56, 0.20, 0.28);
                    let w_fdoor = spatial_overlap_f64(cx, cy, 0.40, 0.55, 0.22, 0.28);
                    let w_rdoor = spatial_overlap_f64(cx, cy, 0.62, 0.55, 0.22, 0.28);
                    let w_rqtr = spatial_overlap_f64(cx, cy, 0.85, 0.54, 0.20, 0.30);
                    let w_mirror = spatial_overlap_f64(cx, cy, 0.33, 0.34, 0.16, 0.16);
                    let w_sill = spatial_overlap_f64(cx, cy, 0.50, 0.82, 0.46, 0.16);

                    add_p(2, base_energy * w_fguard * 0.85);
                    add_p(10, base_energy * w_fdoor * (0.88 + 0.25 * crease));
                    add_p(11, base_energy * w_rdoor * (0.88 + 0.25 * crease));
                    add_p(8, base_energy * w_rqtr * (0.86 + 0.28 * crease));
                    add_p(12, base_energy * w_mirror * (0.72 + 0.50 * glass_shatter));
                    add_p(13, base_energy * w_sill * (0.85 + 0.30 * cavity));
                }
                3 => {
                    // RH Side (front on right)
                    let w_fguard = spatial_overlap_f64(cx, cy, 0.84, 0.56, 0.20, 0.28);
                    let w_fdoor = spatial_overlap_f64(cx, cy, 0.60, 0.55, 0.22, 0.28);
                    let w_rdoor = spatial_overlap_f64(cx, cy, 0.38, 0.55, 0.22, 0.28);
                    let w_rqtr = spatial_overlap_f64(cx, cy, 0.15, 0.54, 0.20, 0.30);
                    let w_mirror = spatial_overlap_f64(cx, cy, 0.67, 0.34, 0.16, 0.16);
                    let w_sill = spatial_overlap_f64(cx, cy, 0.50, 0.82, 0.46, 0.16);

                    add_p(2, base_energy * w_fguard * 0.85);
                    add_p(10, base_energy * w_fdoor * (0.88 + 0.25 * crease));
                    add_p(11, base_energy * w_rdoor * (0.88 + 0.25 * crease));
                    add_p(8, base_energy * w_rqtr * (0.86 + 0.28 * crease));
                    add_p(12, base_energy * w_mirror * (0.72 + 0.50 * glass_shatter));
                    add_p(13, base_energy * w_sill * (0.85 + 0.30 * cavity));
                }
                4 => {
                    // Roof / Glass
                    add_p(14, base_energy * (0.72 + 0.65 * glass_shatter));
                    add_p(1, base_energy * spatial_overlap_f64(cx, cy, 0.50, 0.78, 0.40, 0.25) * 0.55);
                }
                _ => {
                    // Underbody / Mechanical
                    add_p(5, base_energy * 0.78);
                    add_p(13, base_energy * 0.68);
                }
            }
        }
    }

    // Causal DAG hidden structural damage propagation (matches Mojo tensor)
    if probs[0] > 0.52 {
        hidden[4] = clamp01_f64(hidden[4] + probs[0] * 0.48);
        hidden[5] = clamp01_f64(hidden[5] + probs[0] * 0.62);
        hidden[3] = clamp01_f64(hidden[3] + probs[0] * 0.34);
    }
    if probs[1] > 0.50 {
        hidden[2] = clamp01_f64(hidden[2] + probs[1] * 0.38);
        hidden[5] = clamp01_f64(hidden[5] + probs[1] * 0.54);
    }
    let rear_peak = probs[6].max(probs[7]);
    if rear_peak > 0.52 {
        hidden[7] = clamp01_f64(hidden[7] + rear_peak * 0.56);
        hidden[8] = clamp01_f64(hidden[8] + rear_peak * 0.42);
        hidden[9] = clamp01_f64(hidden[9] + rear_peak * 0.36);
    }
    let side_peak = probs[10].max(probs[11]);
    if side_peak > 0.50 {
        hidden[13] = clamp01_f64(hidden[13] + side_peak * 0.44);
        hidden[8] = clamp01_f64(hidden[8] + side_peak * 0.36);
    }

    // Shannon entropy & action codes
    let mut prob_sum = 0.0f64;
    for &p in &probs {
        prob_sum += p;
    }
    let mut entropy = 0.0f64;
    if prob_sum > 1e-6 {
        for &p in &probs {
            if p > 1e-6 {
                let norm = p / prob_sum;
                entropy -= norm * norm.log2();
            }
        }
    }

    let mut active_count: u64 = 0;
    let mut max_hidden_bps: u64 = 0;
    for idx in 0..15 {
        let prob_bps = (clamp01_f64(probs[idx]) * 10_000.0).round() as u32;
        let hid_bps = (clamp01_f64(hidden[idx]) * 10_000.0).round() as u32;
        if (hid_bps as u64) > max_hidden_bps {
            max_hidden_bps = hid_bps as u64;
        }
        let is_glass_or_lamp = idx == 3 || idx == 9 || idx == 12 || idx == 14;
        let action_code: u32 = if prob_bps < 2800 {
            if hid_bps >= 4200 { 1 } else { 0 }
        } else {
            active_count += 1;
            if is_glass_or_lamp && (prob_bps >= 5200 || max_glass_for_panel[idx] >= 0.45) {
                3 // Replace lamp/mirror/glass
            } else if idx == 5 && prob_bps >= 5000 {
                4 // Structural radiator support / jig
            } else if prob_bps >= 7600 || max_cavity_for_panel[idx] >= 0.62 {
                if idx == 8 && max_cavity_for_panel[idx] >= 0.68 {
                    4 // Cut & weld quarter panel
                } else {
                    3 // Replace + Paint
                }
            } else if prob_bps >= 4600 {
                2 // Repair + Paint
            } else {
                1 // Inspect / Blend
            }
        };

        let base = idx * 4;
        out[base] = idx as u32;
        out[base + 1] = prob_bps;
        out[base + 2] = hid_bps;
        out[base + 3] = action_code;
    }

    let adas_required: u64 = if probs[0] >= 0.45
        || probs[4] >= 0.45
        || probs[6] >= 0.45
        || probs[12] >= 0.45
        || probs[14] >= 0.50
    {
        1
    } else {
        0
    };
    let jig_required: u64 = if has_structural_region
        || probs[5] >= 0.50
        || max_region_cavity >= 0.62
        || (probs[6] >= 0.78 && probs[7] >= 0.65)
    {
        1
    } else {
        0
    };

    let entropy_milli = (entropy * 1000.0).clamp(0.0, 65535.0).round() as u64;
    (entropy_milli & 0xFFFF)
        | ((active_count & 0xFF) << 16)
        | ((max_hidden_bps & 0xFFFF) << 24)
        | ((adas_required & 0xFF) << 40)
        | ((jig_required & 0xFF) << 48)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn estimate_107_exact_cent_accounting() {
        // Real Pakenham Mechanical Smash Repairs Estimate No. 107 (Mitsubishi Outlander ZL MY19)
        let rr = 392_500_i64; // $3,925.00
        let repair = 125_000_i64; // $1,250.00
        let paint = 332_500_i64; // $3,325.00
        let parts = 768_884_i64; // $7,688.84
        let markup = calc_markup_cents(parts, 0); // $0.00
        let other = 71_000_i64; // $710.00

        let labour = rr + repair + paint;
        assert_eq!(labour, 850_000); // $8,500.00

        let ex_gst = calc_quote_ex_gst_cents(rr, repair, paint, parts, markup, other);
        assert_eq!(ex_gst, 1_689_884); // $16,898.84

        let gst = calc_au_gst_ex_cents(ex_gst);
        assert_eq!(gst, 168_988); // $1,689.88

        let grand = calc_quote_grand_total_cents(rr, repair, paint, parts, markup, other);
        assert_eq!(grand, 1_858_872); // $18,588.72

        // Insurer excess check ($750.00 excess -> $17,838.72 insurer net)
        assert_eq!(calc_net_insurer_cents(grand, 75_000), 1_783_872);
    }

    #[test]
    fn part_line_markup_and_labour_math() {
        // 2x MI-8651A253WB @ $499.92 = $999.84
        assert_eq!(calc_part_line_cents(49_992, 2), 99_984);
        // 15.00% markup on $7,688.84 = $1,153.326 -> $1,153.33
        assert_eq!(calc_markup_cents(768_884, 1500), 115_333);
        // 2.75 hrs @ $115.00/hr = $316.25
        assert_eq!(calc_labour_line_cents(275, 11_500), 31_625);
        // GST extraction from GST-inclusive $110.00 -> $10.00
        assert_eq!(calc_au_gst_inc_cents(11_000), 1_000);
    }

    #[test]
    fn vin_iso3779_validation_au_and_na() {
        // Real Mitsubishi Outlander AU/JP VIN from Estimate 107
        let au_vin = b"JMFXTGF8WKZ010280";
        assert_eq!(unsafe { validate_vin_iso3779(au_vin.as_ptr(), au_vin.len()) }, 1);

        // Standard North American Mod-11 VIN (1HGCM82633A004352)
        let na_vin = b"1HGCM82633A004352";
        assert_eq!(unsafe { validate_vin_iso3779(na_vin.as_ptr(), na_vin.len()) }, 2);

        // Forbidden character 'O' or wrong length -> 0
        let bad_vin = b"JMFXTGF8OKZ010280";
        assert_eq!(unsafe { validate_vin_iso3779(bad_vin.as_ptr(), bad_vin.len()) }, 0);
        let short_vin = b"JMFXTGF8";
        assert_eq!(unsafe { validate_vin_iso3779(short_vin.as_ptr(), short_vin.len()) }, 0);
    }

    #[test]
    fn fnv1a_hash_is_deterministic() {
        let payload = b"EST107|JMFXTGF8WKZ010280|1858872";
        let h1 = unsafe { fnv1a_quote_hash(payload.as_ptr(), payload.len()) };
        let h2 = unsafe { fnv1a_quote_hash(payload.as_ptr(), payload.len()) };
        assert_eq!(h1, h2);
        assert_ne!(h1, 0);
    }

    #[test]
    fn insurer_writeoff_and_variance_kernel() {
        // $18,588.72 quote on $25,000.00 PABV = 74.35% -> Write-Off under IAG 65% rule
        assert_eq!(eval_writeoff_ratio_bps(1_858_872, 2_500_000), 7435);
        assert_eq!(eval_insurer_writeoff_status(1_858_872, 2_500_000, 6500), 2);
        // Same quote on $31,000.00 PABV = 59.96% -> Borderline Warning under 65%
        assert_eq!(eval_insurer_writeoff_status(1_858_872, 3_100_000, 6500), 1);
        // Same quote on $40,000.00 PABV = 46.47% -> Repairable OK
        assert_eq!(eval_insurer_writeoff_status(1_858_872, 4_000_000, 6500), 0);

        // Quoted $1,250 vs Market $1,000 = +2500 bps (+25%)
        assert_eq!(eval_price_variance_bps(125_000, 100_000), 2500);
        // Quoted $880 vs Market $1,000 = -1200 bps (-12%)
        assert_eq!(eval_price_variance_bps(88_000, 100_000), -1200);
    }

    #[test]
    fn abn_ato_modulus_89_validation() {
        // Real ABN from Estimate #107 (GT Comm Solutions Pty Ltd): 45 652 310 793 -> sum 445 = 5 * 89
        let valid_abn = b"45 652 310 793";
        assert_eq!(unsafe { validate_abn_ato_mod89(valid_abn.as_ptr(), valid_abn.len()) }, 1);
        // ATO example ABN: 51 824 753 556
        let ato_sample = b"51824753556";
        assert_eq!(unsafe { validate_abn_ato_mod89(ato_sample.as_ptr(), ato_sample.len()) }, 1);
        // Invalid checksum
        let bad_abn = b"45 652 310 794";
        assert_eq!(unsafe { validate_abn_ato_mod89(bad_abn.as_ptr(), bad_abn.len()) }, 0);
        // Wrong length
        let short_abn = b"123456789";
        assert_eq!(unsafe { validate_abn_ato_mod89(short_abn.as_ptr(), short_abn.len()) }, 0);
    }

    #[test]
    fn scharr_pixel_damage_analyzer_detects_crumple_vs_smooth() {
        let w = 32u32;
        let h = 32u32;
        let px_count = (w * h) as usize;

        // 1. Smooth painted bodywork gradient -> Low severity_tier (0)
        let mut smooth = vec![0u8; px_count * 4];
        for y in 0..h {
            for x in 0..w {
                let i = ((y * w + x) as usize) * 4;
                let v = ((x + y) * 2).min(255) as u8;
                smooth[i] = v;
                smooth[i + 1] = v;
                smooth[i + 2] = v;
                smooth[i + 3] = 255;
            }
        }
        let mut hm_smooth = vec![0u8; px_count * 4];
        let res_smooth = unsafe {
            analyze_damage_pixels_scharr(smooth.as_ptr(), w, h, hm_smooth.as_mut_ptr())
        };
        let score_smooth = res_smooth & 0xFFFF;
        let tier_smooth = (res_smooth >> 32) & 0xFF;
        assert_eq!(tier_smooth, 0, "Smooth bodywork must be Light/Undamaged");

        // 2. Jagged crumpled smash pattern -> High severity score & tier >= 1
        let mut crumpled = vec![0u8; px_count * 4];
        for y in 0..h {
            for x in 0..w {
                let i = ((y * w + x) as usize) * 4;
                let v = if ((x * 3 + y * 5) % 4) < 2 { 240u8 } else { 20u8 };
                crumpled[i] = v;
                crumpled[i + 1] = v;
                crumpled[i + 2] = v;
                crumpled[i + 3] = 255;
            }
        }
        let mut hm_crush = vec![0u8; px_count * 4];
        let res_crush = unsafe {
            analyze_damage_pixels_scharr(crumpled.as_ptr(), w, h, hm_crush.as_mut_ptr())
        };
        let score_crush = res_crush & 0xFFFF;
        let tier_crush = (res_crush >> 32) & 0xFF;
        assert!(score_crush > score_smooth * 3);
        assert!(tier_crush >= 1, "Crumpled pixels must trigger Medium/Heavy damage tier");
    }

    #[test]
    fn bayesian_panel_tensor_matches_mojo_and_propagates_hidden_risk() {
        // 3 regions matching vision-mojo/damage_bayesian_tensor.mojo Rear-End verification test:
        // Region 0: Lower-center rear bumper structural crush (cx=0.50, cy=0.72)
        // Region 1: Mid-center tailgate sharp crease (cx=0.50, cy=0.45)
        // Region 2: Left tail lamp shattered lens (cx=0.22, cy=0.48)
        let regions: [u32; 36] = [
            300, 600, 700, 840, 5, 8800, 2800, 7600, 6200, 1200, 8100, 9100,
            320, 330, 680, 570, 2, 7400, 2200, 5500, 4400, 800, 7200, 8500,
            140, 400, 300, 560, 4, 6800, 800, 2500, 3000, 8600, 5000, 8200,
        ];
        let mut out_panels = [0u32; 60];
        let packed = unsafe {
            eval_bayesian_panel_tensor(regions.as_ptr(), 3, 1, out_panels.as_mut_ptr())
        };

        let entropy_milli = packed & 0xFFFF;
        let active_count = (packed >> 16) & 0xFF;
        let max_hidden_bps = (packed >> 24) & 0xFFFF;
        let adas_req = (packed >> 40) & 0xFF;
        let jig_req = (packed >> 48) & 0xFF;

        assert!(active_count >= 3, "Must detect bumper, tailgate, and tail lamp");
        assert_eq!(out_panels[6 * 4 + 1], 10000, "RR-BUMP posterior must match Mojo 1.00");
        assert_eq!(out_panels[7 * 4 + 1], 10000, "RR-TAILGATE posterior must match Mojo 1.00");
        assert_eq!(out_panels[7 * 4 + 2], 5600, "RR-TAILGATE causal hidden risk must match Mojo 0.56");
        assert!(out_panels[9 * 4 + 1] >= 7000, "RR-TAILLAMP posterior must be >= 70%");
        assert!(entropy_milli > 1500 && entropy_milli < 2500);
        assert!(max_hidden_bps >= 5600);
        assert_eq!(adas_req, 1, "Rear bumper crush must flag rear sensor/BSM calibration");
        assert_eq!(jig_req, 1, "Heavy rear structural crush must flag chassis jig setup");
    }

    #[test]
    fn scharr_ignores_alpha_zero_background_and_silhouette_contour() {
        let w = 32u32;
        let h = 32u32;
        let mut img = vec![0u8; (w * h * 4) as usize];
        for y in 0..h {
            for x in 0..w {
                let i = ((y * w + x) as usize) * 4;
                let in_car = x >= 8 && x <= 24 && y >= 8 && y <= 24;
                if in_car {
                    // Smooth bright silver intact car body (lum ~0.78)
                    img[i] = 200;
                    img[i + 1] = 200;
                    img[i + 2] = 200;
                    img[i + 3] = 255;
                } else {
                    // Chaotic high-contrast background with alpha == 0 (masked out)
                    let bg = if (x + y) % 2 == 0 { 255 } else { 0 };
                    img[i] = bg;
                    img[i + 1] = bg;
                    img[i + 2] = bg;
                    img[i + 3] = 0;
                }
            }
        }
        let mut hm = vec![0u8; (w * h * 4) as usize];
        let packed = unsafe { analyze_damage_pixels_scharr(img.as_ptr(), w, h, hm.as_mut_ptr()) };
        let score = packed & 0xFFFF;
        let tier = (packed >> 32) & 0xFF;
        assert_eq!(score, 0, "Smooth masked car must produce zero contour false energy");
        assert_eq!(tier, 0);
        // Background pixel (0,0) must have alpha == 0 in heatmap
        assert_eq!(hm[3], 0);
    }

    #[test]
    fn bayesian_vehicle_box_normalizes_offcenter_outdoor_vehicle() {
        // Car sits in lower-right [400..900, 400..900]; damage is at car's front bumper center (650, 760)
        // which maps to vehicle-relative (0.50, 0.72) -> FR-BUMP!
        let regions: [u32; 12] = [560, 700, 740, 820, 2, 8500, 1200, 5000, 6000, 500, 7500, 8800];
        let mut out_panels = [0u32; 60];
        unsafe {
            eval_bayesian_panel_tensor_in_vehicle_box(
                regions.as_ptr(),
                1,
                0,
                400,
                400,
                900,
                900,
                out_panels.as_mut_ptr(),
            );
        }
        assert!(
            out_panels[0 * 4 + 1] >= 7000,
            "Vehicle-box normalized front bumper impact must hit FR-BUMP >= 70%, got {}",
            out_panels[0 * 4 + 1]
        );
    }
}
