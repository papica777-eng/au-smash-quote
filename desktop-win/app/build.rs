use std::fs;
use std::path::PathBuf;

/// Generates a crisp 64x64 32-bit BGRA Windows `.ico` with a crimson rounded badge and white "AQ" monogram.
fn generate_brand_ico(path: &PathBuf) {
    const W: usize = 64;
    const H: usize = 64;
    let mut pixels = vec![[0u8; 4]; W * H]; // BGRA

    // Paint crimson gradient rounded square
    for y in 0..H {
        for x in 0..W {
            let fx = x as f32 + 0.5;
            let fy = y as f32 + 0.5;
            let r = 12.0_f32;
            let cx = fx.clamp(r, W as f32 - r);
            let cy = fy.clamp(r, H as f32 - r);
            let dist = ((fx - cx).powi(2) + (fy - cy).powi(2)).sqrt();
            if dist <= r {
                let t = (x + y) as f32 / ((W + H) as f32);
                let red = (185.0 + 48.0 * t).min(239.0) as u8;
                let green = (28.0 + 30.0 * t).min(68.0) as u8;
                let blue = (28.0 + 30.0 * t).min(68.0) as u8;
                // Subtle dark border on outer 1.5px
                if dist >= r - 1.4 {
                    pixels[y * W + x] = [32, 20, 120, 255];
                } else {
                    pixels[y * W + x] = [blue, green, red, 255];
                }
            }
        }
    }

    // Helper to stamp a 5x7 crisp bitmap glyph scaled by 4x
    let mut draw_glyph = |ox: usize, oy: usize, scale: usize, rows: &[&str]| {
        for (ry, row) in rows.iter().enumerate() {
            for (rx, ch) in row.chars().enumerate() {
                if ch == '#' {
                    for sy in 0..scale {
                        for sx in 0..scale {
                            let px = ox + rx * scale + sx;
                            let py = oy + ry * scale + sy;
                            if px < W && py < H {
                                pixels[py * W + px] = [255, 255, 255, 255];
                            }
                        }
                    }
                }
            }
        }
    };

    let glyph_a = [
        ".###.",
        "#...#",
        "#...#",
        "#####",
        "#...#",
        "#...#",
        "#...#",
    ];
    let glyph_q = [
        ".###.",
        "#...#",
        "#...#",
        "#...#",
        "#.#.#",
        "#..#.",
        ".##.#",
    ];

    draw_glyph(9, 18, 4, &glyph_a);
    draw_glyph(35, 18, 4, &glyph_q);

    // Build ICO binary (1 image entry, BMP DIB with XOR + AND mask)
    let xor_size = W * H * 4;
    let and_row_bytes = ((W + 31) / 32) * 4;
    let and_size = and_row_bytes * H;
    let dib_header_size = 40usize;
    let image_size = dib_header_size + xor_size + and_size;

    let mut ico = Vec::with_capacity(6 + 16 + image_size);
    // ICONDIR
    ico.extend_from_slice(&0u16.to_le_bytes()); // reserved
    ico.extend_from_slice(&1u16.to_le_bytes()); // type = ICO
    ico.extend_from_slice(&1u16.to_le_bytes()); // count = 1
    // ICONDIRENTRY
    ico.push(W as u8);
    ico.push(H as u8);
    ico.push(0); // colors
    ico.push(0); // reserved
    ico.extend_from_slice(&1u16.to_le_bytes()); // planes
    ico.extend_from_slice(&32u16.to_le_bytes()); // bpp
    ico.extend_from_slice(&(image_size as u32).to_le_bytes());
    ico.extend_from_slice(&22u32.to_le_bytes()); // offset = 6 + 16
    // BITMAPINFOHEADER
    ico.extend_from_slice(&(dib_header_size as u32).to_le_bytes());
    ico.extend_from_slice(&(W as i32).to_le_bytes());
    ico.extend_from_slice(&((H * 2) as i32).to_le_bytes()); // height * 2 for XOR+AND
    ico.extend_from_slice(&1u16.to_le_bytes());
    ico.extend_from_slice(&32u16.to_le_bytes());
    ico.extend_from_slice(&0u32.to_le_bytes()); // BI_RGB
    ico.extend_from_slice(&(xor_size as u32).to_le_bytes());
    ico.extend_from_slice(&0i32.to_le_bytes());
    ico.extend_from_slice(&0i32.to_le_bytes());
    ico.extend_from_slice(&0u32.to_le_bytes());
    ico.extend_from_slice(&0u32.to_le_bytes());

    // Bottom-up BGRA pixel rows
    for y in (0..H).rev() {
        for x in 0..W {
            ico.extend_from_slice(&pixels[y * W + x]);
        }
    }
    // AND mask (all 0 since alpha channel carries transparency)
    ico.resize(ico.len() + and_size, 0u8);

    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    fs::write(path, ico).expect("write autoquote.ico");
}

fn main() {
    let ico_path = PathBuf::from("../assets/autoquote.ico");
    generate_brand_ico(&ico_path);

    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let mut res = winresource::WindowsResource::new();
        res.set_icon(ico_path.to_str().unwrap());
        res.set("ProductName", "AutoQuote AU");
        res.set("FileDescription", "AutoQuote AU — Australian Smash Repairs Assessor Platform");
        res.set("CompanyName", "DigitalWorld AU");
        res.set("LegalCopyright", "Copyright (c) 2026 DigitalWorld AU (Melbourne VIC)");
        res.compile().expect("embed Windows icon & version resources");
    }
}
