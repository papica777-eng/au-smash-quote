use sha2::{Digest, Sha256};
use std::fs;
use std::path::PathBuf;
use std::ptr;
use windows_sys::Win32::Foundation::{BOOL, LocalFree};
use windows_sys::Win32::Security::Cryptography::{
    CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
};
use windows_sys::Win32::Storage::FileSystem::GetVolumeInformationW;
use windows_sys::Win32::System::Diagnostics::Debug::{
    CheckRemoteDebuggerPresent, IsDebuggerPresent,
};
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_64KEY,
};
use windows_sys::Win32::System::Threading::GetCurrentProcess;

const XOR_MASK: u8 = 0x5A;

// Compile-time XOR-obfuscated production origin: "https://autoquote.digitalworldau.com"
const OBF_ORIGIN: &[u8] = &[
    b'h' ^ XOR_MASK, b't' ^ XOR_MASK, b't' ^ XOR_MASK, b'p' ^ XOR_MASK, b's' ^ XOR_MASK,
    b':' ^ XOR_MASK, b'/' ^ XOR_MASK, b'/' ^ XOR_MASK, b'a' ^ XOR_MASK, b'u' ^ XOR_MASK,
    b't' ^ XOR_MASK, b'o' ^ XOR_MASK, b'q' ^ XOR_MASK, b'u' ^ XOR_MASK, b'o' ^ XOR_MASK,
    b't' ^ XOR_MASK, b'e' ^ XOR_MASK, b'.' ^ XOR_MASK, b'd' ^ XOR_MASK, b'i' ^ XOR_MASK,
    b'g' ^ XOR_MASK, b'i' ^ XOR_MASK, b't' ^ XOR_MASK, b'a' ^ XOR_MASK, b'l' ^ XOR_MASK,
    b'w' ^ XOR_MASK, b'o' ^ XOR_MASK, b'r' ^ XOR_MASK, b'l' ^ XOR_MASK, b'd' ^ XOR_MASK,
    b'a' ^ XOR_MASK, b'u' ^ XOR_MASK, b'.' ^ XOR_MASK, b'c' ^ XOR_MASK, b'o' ^ XOR_MASK,
    b'm' ^ XOR_MASK,
];

const DPAPI_ENTROPY: &[u8] = b"AQAU-DPAPI-SOVEREIGN-SALT-V2-MELB";

pub fn portal_origin() -> String {
    let bytes: Vec<u8> = OBF_ORIGIN.iter().map(|b| b ^ XOR_MASK).collect();
    String::from_utf8(bytes).unwrap_or_default()
}

/// Active Win32 anti-debugging check: terminates cleanly if a debugger is attached.
pub fn enforce_anti_debug() {
    unsafe {
        if IsDebuggerPresent() != 0 {
            std::process::exit(0x5E);
        }
        let mut remote: BOOL = 0;
        if CheckRemoteDebuggerPresent(GetCurrentProcess(), &mut remote) != 0 && remote != 0 {
            std::process::exit(0x5E);
        }
    }
}

pub fn spawn_anti_debug_watchdog() {
    std::thread::spawn(|| loop {
        enforce_anti_debug();
        std::thread::sleep(std::time::Duration::from_secs(4));
    });
}

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn read_windows_machine_guid() -> String {
    unsafe {
        let subkey = to_wide_null("SOFTWARE\\Microsoft\\Cryptography");
        let val_name = to_wide_null("MachineGuid");
        let mut hkey = ptr::null_mut();
        let status = RegOpenKeyExW(
            HKEY_LOCAL_MACHINE,
            subkey.as_ptr(),
            0,
            KEY_READ | KEY_WOW64_64KEY,
            &mut hkey,
        );
        if status != 0 || hkey.is_null() {
            return String::new();
        }
        let mut buf = [0u16; 128];
        let mut buf_bytes = (buf.len() * 2) as u32;
        let q = RegQueryValueExW(
            hkey,
            val_name.as_ptr(),
            ptr::null(),
            ptr::null_mut(),
            buf.as_mut_ptr() as *mut u8,
            &mut buf_bytes,
        );
        RegCloseKey(hkey);
        if q != 0 {
            return String::new();
        }
        let len = (buf_bytes as usize / 2).saturating_sub(1);
        String::from_utf16_lossy(&buf[..len.min(buf.len())])
    }
}

fn read_system_volume_serial() -> u32 {
    unsafe {
        let root = to_wide_null("C:\\");
        let mut serial: u32 = 0;
        let ok = GetVolumeInformationW(
            root.as_ptr(),
            ptr::null_mut(),
            0,
            &mut serial,
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null_mut(),
            0,
        );
        if ok != 0 { serial } else { 0 }
    }
}

/// Deterministic hardware-bound machine fingerprint (`WIN-...`) for seat locking.
pub fn compute_hardware_hwid() -> (String, String) {
    let guid = read_windows_machine_guid();
    let serial = read_system_volume_serial();
    let pc_name = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "WINDOWS-PC".into());
    let mut hasher = Sha256::new();
    hasher.update(b"AQAU-HWID-V2|");
    hasher.update(guid.as_bytes());
    hasher.update(b"|");
    hasher.update(serial.to_le_bytes());
    hasher.update(b"|");
    hasher.update(pc_name.as_bytes());
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(28);
    hex.push_str("WIN-");
    for b in &digest[..12] {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{:02X}", b);
    }
    let label = format!("WinDesktop ({})", pc_name);
    (hex, label)
}

pub fn app_data_dir() -> PathBuf {
    let base = std::env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    let dir = base.join("AutoQuoteAU");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn vault_file_path() -> PathBuf {
    app_data_dir().join("license.dpapi")
}

/// Encrypts the AQAU license key using Windows DPAPI (bound to this Windows user/machine).
pub fn dpapi_save_key(key: &str) -> bool {
    let trimmed = key.trim();
    if !trimmed.starts_with("AQAU-") {
        return false;
    }
    unsafe {
        let mut data_in = CRYPT_INTEGER_BLOB {
            cbData: trimmed.len() as u32,
            pbData: trimmed.as_ptr() as *mut u8,
        };
        let mut entropy = CRYPT_INTEGER_BLOB {
            cbData: DPAPI_ENTROPY.len() as u32,
            pbData: DPAPI_ENTROPY.as_ptr() as *mut u8,
        };
        let mut data_out = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: ptr::null_mut(),
        };
        let ok = CryptProtectData(
            &mut data_in,
            ptr::null(),
            &mut entropy,
            ptr::null_mut(),
            ptr::null_mut(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut data_out,
        );
        if ok == 0 || data_out.pbData.is_null() {
            return false;
        }
        let slice = std::slice::from_raw_parts(data_out.pbData, data_out.cbData as usize);
        let write_ok = fs::write(vault_file_path(), slice).is_ok();
        LocalFree(data_out.pbData as _);
        write_ok
    }
}

/// Decrypts the remembered AQAU license key from Windows DPAPI vault on startup.
pub fn dpapi_load_key() -> String {
    let Ok(mut raw) = fs::read(vault_file_path()) else {
        return String::new();
    };
    if raw.is_empty() {
        return String::new();
    }
    unsafe {
        let mut data_in = CRYPT_INTEGER_BLOB {
            cbData: raw.len() as u32,
            pbData: raw.as_mut_ptr(),
        };
        let mut entropy = CRYPT_INTEGER_BLOB {
            cbData: DPAPI_ENTROPY.len() as u32,
            pbData: DPAPI_ENTROPY.as_ptr() as *mut u8,
        };
        let mut data_out = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: ptr::null_mut(),
        };
        let ok = CryptUnprotectData(
            &mut data_in,
            ptr::null_mut(),
            &mut entropy,
            ptr::null_mut(),
            ptr::null_mut(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut data_out,
        );
        if ok == 0 || data_out.pbData.is_null() {
            return String::new();
        }
        let slice = std::slice::from_raw_parts(data_out.pbData, data_out.cbData as usize);
        let text = String::from_utf8_lossy(slice).trim().to_string();
        LocalFree(data_out.pbData as _);
        if text.starts_with("AQAU-") { text } else { String::new() }
    }
}

pub fn dpapi_clear_key() {
    let _ = fs::remove_file(vault_file_path());
}
