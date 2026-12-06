#![windows_subsystem = "windows"]

mod security;
mod vision;

use serde::Deserialize;
use std::ptr;
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::window::WindowBuilder;
use windows_sys::Win32::UI::Shell::ShellExecuteW;
use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
use wry::{WebContext, WebViewBuilder};

enum UserEvent {
    VisionResult {
        request_id: String,
        json_payload: String,
    },
}

#[derive(Deserialize)]
struct DesktopIpcMessage {
    #[serde(rename = "type")]
    kind: String,
    #[serde(default)]
    key: String,
    #[serde(default, rename = "requestId")]
    request_id: String,
    #[serde(default, rename = "dataUrl")]
    data_url: String,
    #[serde(default)]
    zone: String,
}

fn open_external_url(url: &str) {
    let op: Vec<u16> = "open\0".encode_utf16().collect();
    let target: Vec<u16> = url.encode_utf16().chain(std::iter::once(0)).collect();
    unsafe {
        ShellExecuteW(
            ptr::null_mut(),
            op.as_ptr(),
            target.as_ptr(),
            ptr::null(),
            ptr::null(),
            SW_SHOWNORMAL,
        );
    }
}

fn build_init_script(hwid: &str, device_label: &str, saved_key: &str) -> String {
    let payload = serde_json::json!({
        "hwid": hwid,
        "deviceLabel": device_label,
        "savedKey": saved_key,
        "hasCandleVision": true,
        "version": "2.0.0"
    });
    format!(
        r#"
        (function() {{
          window.__AUTOQUOTE_DESKTOP__ = {payload};
          try {{
            if (window.__AUTOQUOTE_DESKTOP__.savedKey && !window.localStorage.getItem('au_smash_quote_license_key_v1')) {{
              window.localStorage.setItem('au_smash_quote_license_key_v1', window.__AUTOQUOTE_DESKTOP__.savedKey);
            }}
          }} catch (_) {{}}

          // Anti-inspection hardening inside desktop shell
          window.addEventListener('keydown', function(e) {{
            const k = (e.key || '').toUpperCase();
            if (k === 'F12' || (e.ctrlKey && e.shiftKey && (k === 'I' || k === 'J' || k === 'C')) || (e.ctrlKey && k === 'U')) {{
              e.preventDefault();
              e.stopPropagation();
            }}
          }}, true);

          window.addEventListener('contextmenu', function(e) {{
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
            if (tag !== 'INPUT' && tag !== 'TEXTAREA') {{
              e.preventDefault();
            }}
          }}, true);
        }})();
        "#,
        payload = payload
    )
}

fn main() {
    security::enforce_anti_debug();
    security::spawn_anti_debug_watchdog();

    let origin = security::portal_origin();
    let (hwid, device_label) = security::compute_hardware_hwid();
    let saved_key = security::dpapi_load_key();

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    let window = WindowBuilder::new()
        .with_title("AutoQuote AU — Australian Smash Repairs Assessor")
        .with_inner_size(LogicalSize::new(1380.0, 880.0))
        .with_min_inner_size(LogicalSize::new(980.0, 640.0))
        .build(&event_loop)
        .expect("build AutoQuote AU window");

    let web_data_dir = security::app_data_dir().join("WebView2Data");
    let _ = std::fs::create_dir_all(&web_data_dir);
    let mut web_context = WebContext::new(Some(web_data_dir));

    let origin_for_nav = origin.clone();
    let init_script = build_init_script(&hwid, &device_label, &saved_key);

    let webview = WebViewBuilder::with_web_context(&mut web_context)
        .with_url(&origin)
        .with_devtools(false)
        .with_initialization_script(&init_script)
        .with_ipc_handler(move |req| {
            if let Ok(msg) = serde_json::from_str::<DesktopIpcMessage>(req.body()) {
                match msg.kind.as_str() {
                    "SAVE_KEY" => {
                        let _ = security::dpapi_save_key(&msg.key);
                    }
                    "CLEAR_KEY" => {
                        security::dpapi_clear_key();
                    }
                    "ANALYZE_DAMAGE_IMAGE" => {
                        let proxy = proxy.clone();
                        let request_id = msg.request_id;
                        let data_url = msg.data_url;
                        let zone = msg.zone;
                        std::thread::spawn(move || {
                            let res = vision::analyze_damage_data_url(&data_url, &zone);
                            let json_payload = serde_json::to_string(&res).unwrap_or_else(|_| {
                                r#"{"ok":false,"engine":"candle-clip-vit-b32","detectedPanels":[],"error":"serialize failed"}"#.to_string()
                            });
                            let _ = proxy.send_event(UserEvent::VisionResult {
                                request_id,
                                json_payload,
                            });
                        });
                    }
                    _ => {}
                }
            }
        })
        .with_navigation_handler(move |url| {
            if url.starts_with(&origin_for_nav) || url.starts_with("https://checkout.stripe.com/") {
                true
            } else {
                if url.starts_with("https://") || url.starts_with("http://") {
                    open_external_url(&url);
                }
                false
            }
        })
        .with_new_window_req_handler(|url| {
            if url.starts_with("https://") || url.starts_with("http://") {
                open_external_url(&url);
            }
            false
        })
        .build(&window)
        .expect("initialize WebView2");

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            Event::UserEvent(UserEvent::VisionResult {
                request_id,
                json_payload,
            }) => {
                let req_json = serde_json::to_string(&request_id).unwrap_or_else(|_| "\"\"".to_string());
                let script = format!(
                    "window.__onAutoQuoteVisionResult && window.__onAutoQuoteVisionResult({req_json}, {json_payload});"
                );
                let _ = webview.evaluate_script(&script);
            }
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                *control_flow = ControlFlow::Exit;
            }
            _ => {}
        }
    });
}
