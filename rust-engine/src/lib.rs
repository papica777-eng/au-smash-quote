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

    // 1. Rec. 709 Linear Luminance
    let mut lum = vec![0.0f32; total_px];
    for i in 0..total_px {
        let base = i * 4;
        let r = rgba[base] as f32 / 255.0;
        let g = rgba[base + 1] as f32 / 255.0;
        let b = rgba[base + 2] as f32 / 255.0;
        lum[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    // 2. Scharr 3x3 gradient magnitude + local curvature spike detection
    let mut grad = vec![0.0f32; total_px];
    for y in 1..(h - 1) {
        for x in 1..(w - 1) {
            let tl = lum[(y - 1) * w + (x - 1)];
            let tc = lum[(y - 1) * w + x];
            let tr = lum[(y - 1) * w + (x + 1)];
            let ml = lum[y * w + (x - 1)];
            let mr = lum[y * w + (x + 1)];
            let bl = lum[(y + 1) * w + (x - 1)];
            let bc = lum[(y + 1) * w + x];
            let br = lum[(y + 1) * w + (x + 1)];

            let gx = ((-3.0 * tl + 3.0 * tr) + (-10.0 * ml + 10.0 * mr) + (-3.0 * bl + 3.0 * br)) / 32.0;
            let gy = ((-3.0 * tl - 10.0 * tc - 3.0 * tr) + (3.0 * bl + 10.0 * bc + 3.0 * br)) / 32.0;
            grad[y * w + x] = (gx * gx + gy * gy).sqrt();
        }
    }

    // 3. Aggregate crease anomalies (high local gradient variance + shadow crumple)
    let mut high_crease_count: u64 = 0;
    let mut energy_sum: f64 = 0.0;
    let interior_count = ((w - 2) * (h - 2)).max(1) as f64;

    let heatmap = if heatmap_ptr.is_null() {
        None
    } else {
        Some(slice::from_raw_parts_mut(heatmap_ptr, total_px * 4))
    };

    // Pass 2: compute local gradient jump (2nd-order dent crease) and paint heatmap
    for y in 1..(h - 1) {
        for x in 1..(w - 1) {
            let idx = y * w + x;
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
            let g = grad[i];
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
                // Smooth undamaged bodywork -> transparent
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
}
