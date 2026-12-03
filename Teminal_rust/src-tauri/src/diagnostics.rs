use serde::{Deserialize, Serialize};
use std::{
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};
const MAX: u64 = 1024 * 1024;
#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Scope {
    App,
    Session,
    Vault,
    Sftp,
    Metrics,
    Snippets,
    Desktop,
    Other,
}
#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Outcome {
    Ok,
    Error,
    Cancelled,
    Enabled,
    Disabled,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Record {
    at: u64,
    scope: Scope,
    outcome: Outcome,
}
struct State {
    path: PathBuf,
    enabled: bool,
}
pub struct Diagnostics(Mutex<State>);
impl Diagnostics {
    pub fn new(path: PathBuf) -> Self {
        Self(Mutex::new(State {
            path,
            enabled: false,
        }))
    }
    pub fn disable(&self) {
        if let Ok(mut state) = self.0.lock() {
            state.enabled = false;
        }
    }
}
fn regular(path: &Path) -> Result<bool, String> {
    match std::fs::symlink_metadata(path) {
        Ok(meta) if meta.file_type().is_file() => Ok(true),
        Ok(_) => Err("Nhật ký chẩn đoán không phải file thường".into()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(_) => Err("Không kiểm tra được file chẩn đoán".into()),
    }
}
fn append(path: &Path, scope: Scope, outcome: Outcome, limit: u64) -> Result<(), String> {
    let at = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|_| "Đồng hồ hệ thống không hợp lệ")?
        .as_millis() as u64;
    let mut line = serde_json::to_vec(&Record { at, scope, outcome })
        .map_err(|_| "Không tạo được record chẩn đoán")?;
    line.push(b'\n');
    if line.len() as u64 > limit {
        return Err("Record chẩn đoán quá lớn".into());
    }
    if regular(path)? {
        let length = std::fs::metadata(path)
            .map_err(|_| "Không đọc được metadata chẩn đoán")?
            .len();
        if length > limit {
            return Err("File chẩn đoán ngoài giới hạn; không ghi tiếp".into());
        }
        if length + line.len() as u64 > limit {
            let previous = path.with_extension("jsonl.1");
            if regular(&previous)? {
                std::fs::remove_file(&previous).map_err(|_| "Không xoay được nhật ký chẩn đoán")?;
            }
            std::fs::rename(path, previous).map_err(|_| "Không xoay được nhật ký chẩn đoán")?;
        }
    }
    std::fs::create_dir_all(path.parent().ok_or("Thiếu thư mục chẩn đoán")?)
        .map_err(|_| "Không tạo được thư mục chẩn đoán")?;
    let mut options = std::fs::OpenOptions::new();
    options.create(true).append(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options
        .open(path)
        .and_then(|mut file| file.write_all(&line))
        .map_err(|_| "Không ghi được nhật ký chẩn đoán".to_string())
}
fn records(path: &Path) -> Result<Vec<Record>, String> {
    if !regular(path)? {
        return Ok(Vec::new());
    }
    let mut bytes = Vec::new();
    std::fs::File::open(path)
        .map_err(|_| "Không mở được chẩn đoán")?
        .take(MAX + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "Không đọc được chẩn đoán")?;
    if bytes.len() as u64 > MAX {
        return Err("Nhật ký chẩn đoán quá giới hạn".into());
    }
    let text = std::str::from_utf8(&bytes).map_err(|_| "Định dạng chẩn đoán không hợp lệ")?;
    let mut result = text
        .lines()
        .map(|line| {
            serde_json::from_str::<Record>(line)
                .map_err(|_| "Record chẩn đoán không hợp lệ".to_string())
        })
        .collect::<Result<Vec<_>, _>>()?;
    if result.len() > 200 {
        result.drain(..result.len() - 200);
    }
    Ok(result)
}
fn unlocked(
    store: &crate::vault::Store,
) -> Result<std::sync::MutexGuard<'_, crate::vault::Vault>, String> {
    let vault = store.0.lock().map_err(|_| "Kho không sẵn sàng")?;
    if vault.key.is_none() {
        return Err("Kho đang khóa".into());
    }
    Ok(vault)
}
#[tauri::command]
pub fn diagnostics_set(
    enabled: bool,
    store: tauri::State<crate::vault::Store>,
    diagnostics: tauri::State<Diagnostics>,
) -> Result<bool, String> {
    let _vault = unlocked(&store)?;
    let mut state = diagnostics
        .0
        .lock()
        .map_err(|_| "Chẩn đoán không sẵn sàng")?;
    if enabled {
        append(&state.path, Scope::App, Outcome::Enabled, MAX)?;
        state.enabled = true;
    } else {
        if state.enabled {
            let _ = append(&state.path, Scope::App, Outcome::Disabled, MAX);
        }
        state.enabled = false;
    }
    Ok(state.enabled)
}
#[tauri::command]
pub fn diagnostics_event(
    scope: Scope,
    outcome: Outcome,
    store: tauri::State<crate::vault::Store>,
    diagnostics: tauri::State<Diagnostics>,
) -> Result<bool, String> {
    let _vault = unlocked(&store)?;
    let mut state = diagnostics
        .0
        .lock()
        .map_err(|_| "Chẩn đoán không sẵn sàng")?;
    if !state.enabled {
        return Ok(false);
    }
    if let Err(error) = append(&state.path, scope, outcome, MAX) {
        state.enabled = false;
        return Err(error);
    }
    Ok(true)
}
#[tauri::command]
pub fn diagnostics_read(
    store: tauri::State<crate::vault::Store>,
    diagnostics: tauri::State<Diagnostics>,
) -> Result<Vec<Record>, String> {
    let _vault = unlocked(&store)?;
    let state = diagnostics
        .0
        .lock()
        .map_err(|_| "Chẩn đoán không sẵn sàng")?;
    records(&state.path)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bounded_structural_log_and_untrusted_record_rejection() -> Result<(), String> {
        let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
        let path = dir.path().join("diagnostics.jsonl");
        let state = Diagnostics::new(path.clone());
        assert!(!path.exists());
        state.disable();
        assert!(!path.exists());
        for _ in 0..20 {
            append(&path, Scope::Metrics, Outcome::Error, 256)?;
        }
        assert!(std::fs::metadata(&path).unwrap().len() <= 256);
        assert!(
            std::fs::metadata(path.with_extension("jsonl.1"))
                .unwrap()
                .len()
                <= 256
        );
        assert!(!records(&path)?.is_empty());
        assert!(serde_json::from_str::<Scope>("\"password=fixture-secret\"").is_err());
        std::fs::write(&path,b"{\"at\":1,\"scope\":\"metrics\",\"outcome\":\"error\",\"password\":\"fixture-secret\"}\n").unwrap();
        assert!(records(&path).is_err());
        Ok(())
    }
}
