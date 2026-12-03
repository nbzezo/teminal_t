use std::sync::{Arc, Mutex};
use zeroize::Zeroizing;

#[derive(Default)]
pub struct Clipboard(Arc<Mutex<Option<ClipboardLease>>>);
struct ClipboardLease {
    text: Zeroizing<String>,
    sequence: u32,
}
impl Clipboard {
    pub fn clear_owned(&self) {
        if let Ok(mut lease) = self.0.lock() {
            if let Some(current) = lease.as_ref() {
                if platform::clear_if_matches(&current.text, current.sequence).is_ok() {
                    lease.take();
                }
            }
        }
    }
}
impl Drop for Clipboard {
    fn drop(&mut self) {
        self.clear_owned();
    }
}
fn unlocked(
    store: &crate::vault::Store,
) -> Result<std::sync::MutexGuard<'_, crate::vault::Vault>, String> {
    let vault = store.0.lock().map_err(|e| e.to_string())?;
    if vault.key.is_none() {
        return Err("Kho đang khóa".into());
    }
    Ok(vault)
}
#[tauri::command]
pub fn clipboard_read(store: tauri::State<crate::vault::Store>) -> Result<String, String> {
    let _vault = unlocked(&store)?;
    platform::read()
}
#[tauri::command]
pub fn clipboard_write(
    text: String,
    clear_after: u16,
    window: tauri::WebviewWindow,
    store: tauri::State<crate::vault::Store>,
    clipboard: tauri::State<Clipboard>,
) -> Result<(), String> {
    let _vault = unlocked(&store)?;
    if text.len() > 1024 * 1024 || text.contains('\0') || clear_after > 300 {
        return Err("Clipboard cần tối đa1 MiB, không NUL; tự xóa0–300 giây".into());
    }
    #[cfg(windows)]
    let owner = window.hwnd().map_err(|e| e.to_string())?.0 as usize;
    #[cfg(not(windows))]
    let owner = {
        let _ = window;
        0
    };
    let mut lease = clipboard.0.lock().map_err(|e| e.to_string())?;
    let sequence = platform::write(&text, owner)?;
    *lease = (clear_after > 0).then(|| ClipboardLease {
        text: Zeroizing::new(text),
        sequence,
    });
    if clear_after > 0 {
        let state = clipboard.0.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_secs(u64::from(clear_after))).await;
            for _ in 0..10 {
                {
                    let mut lease = match state.lock() {
                        Ok(lease) => lease,
                        Err(_) => return,
                    };
                    let Some(current) = lease
                        .as_ref()
                        .filter(|current| current.sequence == sequence)
                    else {
                        return;
                    };
                    if platform::clear_if_matches(&current.text, current.sequence).is_ok() {
                        lease.take();
                        return;
                    }
                }
                tokio::time::sleep(std::time::Duration::from_millis(100)).await;
            }
        });
    }
    Ok(())
}
fn external_url(value: &str) -> Result<String, String> {
    if value.len() > 4096 || value.chars().any(char::is_control) {
        return Err("URL không hợp lệ".into());
    }
    let url = tauri::Url::parse(value).map_err(|_| "URL không hợp lệ")?;
    if !["https", "http"].contains(&url.scheme())
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Chỉ mở URL http/https không chứa credential".into());
    }
    Ok(url.to_string())
}
#[tauri::command]
pub fn open_external(url: String, store: tauri::State<crate::vault::Store>) -> Result<(), String> {
    let _vault = unlocked(&store)?;
    let url = external_url(&url)?;
    #[cfg(windows)]
    let mut command = {
        use std::os::windows::process::CommandExt;
        let mut c = std::process::Command::new(
            std::path::PathBuf::from(std::env::var_os("WINDIR").ok_or("Thiếu Windows directory")?)
                .join("System32/rundll32.exe"),
        );
        c.arg("url.dll,FileProtocolHandler")
            .creation_flags(0x08000000);
        c
    };
    #[cfg(target_os = "linux")]
    let mut command = std::process::Command::new("xdg-open");
    #[cfg(target_os = "macos")]
    let mut command = {
        let mut c = std::process::Command::new("open");
        c.arg("--");
        c
    };
    let mut child = command
        .arg(url)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

#[cfg(windows)]
mod platform {
    use windows_sys::Win32::Foundation::GlobalFree;
    use windows_sys::Win32::System::{DataExchange::*, Memory::*};
    const UNICODE: u32 = 13;
    struct Guard;
    impl Drop for Guard {
        fn drop(&mut self) {
            unsafe {
                CloseClipboard();
            }
        }
    }
    fn open(owner: usize) -> Result<Guard, String> {
        if unsafe { OpenClipboard(owner as *mut _) } == 0 {
            return Err("Clipboard đang bận; thử lại".into());
        }
        Ok(Guard)
    }
    fn read_locked() -> Result<String, String> {
        unsafe {
            if IsClipboardFormatAvailable(UNICODE) == 0 {
                return Ok(String::new());
            }
            let handle = GetClipboardData(UNICODE);
            if handle.is_null() {
                return Err("Không đọc được clipboard".into());
            }
            let size = GlobalSize(handle);
            if size == 0 || size > 2 * 1024 * 1024 + 2 {
                return Err("Clipboard quá1 MiB ký tự UTF-16".into());
            }
            let data = GlobalLock(handle) as *const u16;
            if data.is_null() {
                return Err("Không khóa được clipboard data".into());
            }
            let units = std::slice::from_raw_parts(data, size / 2);
            let result = units
                .iter()
                .position(|u| *u == 0)
                .ok_or("Clipboard thiếu terminator")
                .and_then(|end| {
                    String::from_utf16(&units[..end]).map_err(|_| "Clipboard UTF-16 không hợp lệ")
                });
            GlobalUnlock(handle);
            result.map_err(str::to_string)
        }
    }
    fn write_locked(text: &str) -> Result<u32, String> {
        unsafe {
            let units: Vec<u16> = text.encode_utf16().chain(Some(0)).collect();
            let handle = GlobalAlloc(GMEM_MOVEABLE, units.len() * 2);
            if handle.is_null() {
                return Err("Không cấp được clipboard memory".into());
            }
            let data = GlobalLock(handle) as *mut u16;
            if data.is_null() {
                GlobalFree(handle);
                return Err("Không khóa được clipboard memory".into());
            }
            std::ptr::copy_nonoverlapping(units.as_ptr(), data, units.len());
            GlobalUnlock(handle);
            if EmptyClipboard() == 0 || SetClipboardData(UNICODE, handle).is_null() {
                GlobalFree(handle);
                return Err("Không ghi được clipboard".into());
            }
            Ok(GetClipboardSequenceNumber())
        }
    }
    pub fn read() -> Result<String, String> {
        let _guard = open(0)?;
        read_locked()
    }
    pub fn write(text: &str, owner: usize) -> Result<u32, String> {
        let _guard = open(owner)?;
        write_locked(text)
    }
    fn clear_locked(text: &str, sequence: u32) -> Result<bool, String> {
        if unsafe { GetClipboardSequenceNumber() } != sequence || read_locked()? != text {
            return Ok(false);
        }
        if unsafe { EmptyClipboard() } == 0 {
            return Err("Không xóa được clipboard".into());
        }
        Ok(true)
    }
    pub fn clear_if_matches(text: &str, sequence: u32) -> Result<bool, String> {
        let _guard = open(0)?;
        clear_locked(text, sequence)
    }
    #[cfg(feature = "native-smoke")]
    pub fn check(owner: usize) -> Result<serde_json::Value, String> {
        let _guard = open(owner)?;
        let mut format = unsafe { EnumClipboardFormats(0) };
        let initially_empty = format == 0;
        while format != 0 {
            if ![1, 7, 13, 16].contains(&format) {
                return Ok(
                    serde_json::json!({"status":"skipped","reason":"Clipboard contains non-text formats; preserved untouched"}),
                );
            }
            format = unsafe { EnumClipboardFormats(format) };
        }
        let original = zeroize::Zeroizing::new(read_locked()?);
        let result = (|| {
            let first = write_locked("R08 Tiếng Việt 🚀\nline2")?;
            if read_locked()? != "R08 Tiếng Việt 🚀\nline2" {
                return Err("Clipboard Unicode roundtrip sai".into());
            }
            let second = write_locked("R08 newer clipboard")?;
            if first == second
                || clear_locked("R08 Tiếng Việt 🚀\nline2", first)?
                || read_locked()? != "R08 newer clipboard"
            {
                return Err("Clipboard sequence guard sai".into());
            }
            if !clear_locked("R08 newer clipboard", second)? || !read_locked()?.is_empty() {
                return Err("Clipboard clear guard sai".into());
            }
            Ok(
                serde_json::json!({"status":"passed","unicode":true,"sequenceChanged":true,"guardedClear":true,"restoredOriginal":true}),
            )
        })();
        if initially_empty {
            unsafe {
                EmptyClipboard();
            }
        } else {
            write_locked(&original)?;
        }
        result
    }
}
#[cfg(not(windows))]
mod platform {
    pub fn read() -> Result<String, String> {
        Err("Dùng clipboard WebView trên nền tảng này".into())
    }
    pub fn write(_: &str, _: usize) -> Result<u32, String> {
        Err("Dùng clipboard WebView trên nền tảng này".into())
    }
    pub fn clear_if_matches(_: &str, _: u32) -> Result<bool, String> {
        Ok(false)
    }
}
#[cfg(feature = "native-smoke")]
#[tauri::command]
pub fn smoke_clipboard_check(window: tauri::WebviewWindow) -> Result<serde_json::Value, String> {
    #[cfg(windows)]
    {
        platform::check(window.hwnd().map_err(|e| e.to_string())?.0 as usize)
    }
    #[cfg(not(windows))]
    {
        let _ = window;
        Ok(serde_json::json!({"status":"skipped","reason":"Windows native test"}))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn external_urls_are_literal_http_only() {
        assert_eq!(
            external_url("https://example.com/a?q=Tiếng").unwrap(),
            "https://example.com/a?q=Ti%E1%BA%BFng"
        );
        for bad in [
            "javascript:alert(1)",
            "file:///C:/secret",
            "https://user:pass@example.com",
            "https://example.com\n",
            "https://",
        ] {
            assert!(external_url(bad).is_err(), "{bad}");
        }
    }
}
