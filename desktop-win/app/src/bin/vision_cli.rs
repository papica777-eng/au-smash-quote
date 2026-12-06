#[path = "../security.rs"]
#[allow(dead_code)]
mod security;

#[path = "../vision.rs"]
mod vision;

use serde::Deserialize;
use std::io::{self, BufRead, Write};
use std::path::Path;

#[derive(Deserialize)]
struct BatchRequest {
    #[serde(default)]
    id: String,
    #[serde(default)]
    file: String,
    #[serde(default, rename = "dataUrl")]
    data_url: String,
    #[serde(default)]
    zone: String,
}

fn main() {
    let args: Vec<String> = std::env::args().collect();

    if args.iter().any(|a| a == "--batch") {
        let stdin = io::stdin();
        let mut stdout = io::stdout().lock();
        for line in stdin.lock().lines().map_while(Result::ok) {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            if let Ok(req) = serde_json::from_str::<BatchRequest>(trimmed) {
                let res = if !req.file.is_empty() {
                    vision::analyze_damage_file(Path::new(&req.file), &req.zone)
                } else {
                    vision::analyze_damage_data_url(&req.data_url, &req.zone)
                };
                let wrapped = serde_json::json!({
                    "id": req.id,
                    "result": res,
                });
                let _ = writeln!(stdout, "{wrapped}");
                let _ = stdout.flush();
            }
        }
        return;
    }

    let mut file_path = String::new();
    let mut zone = String::new();
    let mut read_stdin_data_url = false;
    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--file" if i + 1 < args.len() => {
                file_path = args[i + 1].clone();
                i += 2;
            }
            "--zone" if i + 1 < args.len() => {
                zone = args[i + 1].clone();
                i += 2;
            }
            "--data-url-stdin" => {
                read_stdin_data_url = true;
                i += 1;
            }
            _ => i += 1,
        }
    }

    let res = if read_stdin_data_url {
        let mut buf = String::new();
        let _ = io::Read::read_to_string(&mut io::stdin(), &mut buf);
        vision::analyze_damage_data_url(buf.trim(), &zone)
    } else if !file_path.is_empty() {
        vision::analyze_damage_file(Path::new(&file_path), &zone)
    } else {
        eprintln!("Usage: AutoQuoteVision --file <img.jpg> [--zone Front] | --batch | --data-url-stdin");
        std::process::exit(2);
    };

    match serde_json::to_string(&res) {
        Ok(json) => println!("{json}"),
        Err(e) => {
            eprintln!("serialize error: {e}");
            std::process::exit(1);
        }
    }
}
