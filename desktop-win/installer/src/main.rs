#![windows_subsystem = "windows"]

use std::fs;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::ptr;
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegSetValueExW, HKEY_CURRENT_USER, KEY_WRITE, REG_OPTION_NON_VOLATILE,
    REG_SZ,
};
use windows_sys::Win32::UI::Shell::ShellExecuteW;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    MessageBoxW, MB_ICONERROR, MB_ICONINFORMATION, MB_OK, SW_SHOWNORMAL,
};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const PAYLOAD_EXE: &[u8] = include_bytes!("../../target/release/AutoQuoteAU.exe");

fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn msg_box(title: &str, body: &str, flags: u32) {
    let t = to_wide(title);
    let b = to_wide(body);
    unsafe {
        MessageBoxW(ptr::null_mut(), b.as_ptr(), t.as_ptr(), flags);
    }
}

fn reg_set_sz(hkey: windows_sys::Win32::System::Registry::HKEY, name: &str, val: &str) {
    let wname = to_wide(name);
    let wval = to_wide(val);
    unsafe {
        RegSetValueExW(
            hkey,
            wname.as_ptr(),
            0,
            REG_SZ,
            wval.as_ptr() as *const u8,
            (wval.len() * 2) as u32,
        );
    }
}

fn register_uninstall_entry(exe_path: &Path, install_dir: &Path) {
    let subkey = to_wide("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\AutoQuoteAU");
    let mut hkey = ptr::null_mut();
    let status = unsafe {
        RegCreateKeyExW(
            HKEY_CURRENT_USER,
            subkey.as_ptr(),
            0,
            ptr::null(),
            REG_OPTION_NON_VOLATILE,
            KEY_WRITE,
            ptr::null(),
            &mut hkey,
            ptr::null_mut(),
        )
    };
    if status == 0 && !hkey.is_null() {
        let exe_str = exe_path.to_string_lossy();
        let dir_str = install_dir.to_string_lossy();
        let uninstall_cmd = format!(
            "powershell -NoProfile -WindowStyle Hidden -Command \"Stop-Process -Name AutoQuoteAU -Force -EA SilentlyContinue; Start-Sleep -Milliseconds 400; Remove-Item -Recurse -Force '{}' -EA SilentlyContinue; Remove-Item -Force ([Environment]::GetFolderPath('Desktop') + '\\AutoQuote AU.lnk') -EA SilentlyContinue; Remove-Item -Force ($env:APPDATA + '\\Microsoft\\Windows\\Start Menu\\Programs\\AutoQuote AU.lnk') -EA SilentlyContinue; Remove-Item -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\AutoQuoteAU' -Force -EA SilentlyContinue\"",
            dir_str.replace('\'', "''")
        );
        reg_set_sz(hkey, "DisplayName", "AutoQuote AU");
        reg_set_sz(hkey, "DisplayVersion", "2.0.0");
        reg_set_sz(hkey, "Publisher", "DigitalWorld AU (Melbourne VIC)");
        reg_set_sz(hkey, "DisplayIcon", &exe_str);
        reg_set_sz(hkey, "InstallLocation", &dir_str);
        reg_set_sz(hkey, "UninstallString", &uninstall_cmd);
        unsafe { RegCloseKey(hkey); }
    }
}

fn create_windows_shortcuts(exe_path: &Path) {
    let target = exe_path.to_string_lossy().replace('\'', "''");
    let workdir = exe_path
        .parent()
        .map(|p| p.to_string_lossy().replace('\'', "''"))
        .unwrap_or_default();

    let ps = format!(
        "$ws = New-Object -ComObject WScript.Shell; \
         $desk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'AutoQuote AU.lnk'; \
         $s1 = $ws.CreateShortcut($desk); \
         $s1.TargetPath = '{target}'; $s1.WorkingDirectory = '{workdir}'; \
         $s1.IconLocation = '{target},0'; $s1.Description = 'AutoQuote AU — Australian Smash Repairs Assessor'; $s1.Save(); \
         $start = Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs\\AutoQuote AU.lnk'; \
         $s2 = $ws.CreateShortcut($start); \
         $s2.TargetPath = '{target}'; $s2.WorkingDirectory = '{workdir}'; \
         $s2.IconLocation = '{target},0'; $s2.Description = 'AutoQuote AU — Australian Smash Repairs Assessor'; $s2.Save();"
    );

    let _ = Command::new("powershell")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps])
        .creation_flags(CREATE_NO_WINDOW)
        .status();
}

fn launch_exe(exe_path: &Path) {
    let op = to_wide("open");
    let target = to_wide(&exe_path.to_string_lossy());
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

fn main() {
    let local_app_data = match std::env::var("LOCALAPPDATA") {
        Ok(v) if !v.is_empty() => PathBuf::from(v),
        _ => {
            msg_box("AutoQuote AU Setup", "Unable to locate Windows LOCALAPPDATA folder.", MB_OK | MB_ICONERROR);
            return;
        }
    };

    let install_dir = local_app_data.join("AutoQuoteAU");
    if let Err(e) = fs::create_dir_all(&install_dir) {
        msg_box("AutoQuote AU Setup", &format!("Failed to create install folder: {}", e), MB_OK | MB_ICONERROR);
        return;
    }

    // Close any previous running instance cleanly before updating
    let _ = Command::new("taskkill")
        .args(["/F", "/IM", "AutoQuoteAU.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .status();

    let exe_path = install_dir.join("AutoQuoteAU.exe");
    if let Err(e) = fs::write(&exe_path, PAYLOAD_EXE) {
        msg_box(
            "AutoQuote AU Setup",
            &format!("Could not write AutoQuoteAU.exe (close any open AutoQuote AU window and retry): {}", e),
            MB_OK | MB_ICONERROR,
        );
        return;
    }

    create_windows_shortcuts(&exe_path);
    register_uninstall_entry(&exe_path, &install_dir);

    msg_box(
        "AutoQuote AU Installed",
        "AutoQuote AU has been installed and pinned to your Desktop and Start Menu.\n\nEnter your AQAU-... license key once — this computer will be remembered automatically.\n\nClick OK to launch AutoQuote AU now.",
        MB_OK | MB_ICONINFORMATION,
    );

    launch_exe(&exe_path);
}
