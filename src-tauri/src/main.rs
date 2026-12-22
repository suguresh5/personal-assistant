#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::mem::size_of;
use std::path::Path;
use serde::Serialize;
use windows_sys::Win32::Foundation::{CloseHandle, FALSE, HANDLE};
use windows_sys::Win32::System::SystemInformation::GetTickCount64;
use windows_sys::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, GetWindowThreadProcessId,
};

#[derive(Serialize)]
struct DesktopSnapshot {
    app_name: String,
    idle_seconds: u64,
    active_seconds: u64,
    sampled_at: String,
}

#[tauri::command]
fn sample_desktop_activity() -> Result<DesktopSnapshot, String> {
    let app_name = foreground_app_name().unwrap_or_else(|| "Unknown".to_string());
    let idle_seconds = idle_seconds();
    let idle_sample_seconds = idle_seconds.min(30);
    let active_sample_seconds = 30_u64.saturating_sub(idle_sample_seconds);

    Ok(DesktopSnapshot {
        app_name,
        idle_seconds: idle_sample_seconds,
        active_seconds: active_sample_seconds,
        sampled_at: unix_timestamp(),
    })
}

fn foreground_app_name() -> Option<String> {
    unsafe {
        let window = GetForegroundWindow();
        if window.is_null() {
            return None;
        }

        let mut process_id: u32 = 0;
        GetWindowThreadProcessId(window, &mut process_id);
        if process_id == 0 {
            return None;
        }

        let process: HANDLE = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, process_id);
        if process.is_null() {
            return None;
        }

        let mut buffer = vec![0u16; 32768];
        let mut length = buffer.len() as u32;
        let result = QueryFullProcessImageNameW(process, 0, buffer.as_mut_ptr(), &mut length);
        CloseHandle(process);
        if result == 0 {
            return None;
        }

        let path = String::from_utf16_lossy(&buffer[..length as usize]);
        Path::new(&path)
            .file_name()
            .and_then(|name| name.to_str())
            .map(|name| name.to_string())
    }
}

fn idle_seconds() -> u64 {
    let mut input = LASTINPUTINFO {
        cbSize: size_of::<LASTINPUTINFO>() as u32,
        dwTime: 0,
    };
    let ok = unsafe { GetLastInputInfo(&mut input) };
    if ok == 0 {
        return 0;
    }

    let now = unsafe { GetTickCount64() };
    let idle_ms = (now as u32).wrapping_sub(input.dwTime) as u64;
    idle_ms / 1000
}

fn unix_timestamp() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let _ = app.handle();
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![sample_desktop_activity])
        .run(tauri::generate_context!())
        .expect("error while running RESTART AI desktop companion");
}
