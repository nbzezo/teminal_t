use super::sftp::{Entry, SftpState};
use aes_gcm::aead::{rand_core::RngCore, OsRng};
use serde::Serialize;
use std::{
    collections::HashMap,
    path::Path,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
pub(super) type Transfers = Mutex<HashMap<String, (String, Arc<Cancel>)>>;

#[derive(Default)]
pub struct Cancel {
    cancelled: AtomicBool,
    transferring: AtomicBool,
    notify: tokio::sync::Notify,
}
impl Cancel {
    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
        self.notify.notify_one();
    }
    pub(super) fn check(&self) -> Result<(), String> {
        if self.cancelled.load(Ordering::SeqCst) {
            Err("Tác vụ đã hủy".into())
        } else {
            Ok(())
        }
    }
    pub(super) fn is_transferring(&self) -> bool {
        self.transferring.load(Ordering::SeqCst)
    }
    fn start_transfer(&self) -> Result<(), String> {
        self.transferring.store(true, Ordering::SeqCst);
        self.check()
    }
    pub(super) async fn cancelled(&self) {
        let notified = self.notify.notified();
        if self.check().is_ok() {
            notified.await;
        }
    }
}
struct TransferGuard<'a> {
    id: String,
    transfers: &'a Transfers,
    cancel: Arc<Cancel>,
}
impl Drop for TransferGuard<'_> {
    fn drop(&mut self) {
        if let Ok(mut transfers) = self.transfers.lock() {
            transfers.remove(&self.id);
        }
    }
}
impl SftpState {
    fn begin_transfer(&self, owner: &str, id: &str) -> Result<TransferGuard<'_>, String> {
        crate::validate_id(id)?;
        let mut transfers = self.transfers.lock().map_err(|e| e.to_string())?;
        if transfers.contains_key(id) || transfers.len() >= 32 {
            return Err("Transfer ID trùng hoặc quá nhiều tác vụ".into());
        }
        let cancel = Arc::new(Cancel::default());
        transfers.insert(id.into(), (owner.into(), cancel.clone()));
        Ok(TransferGuard {
            id: id.into(),
            transfers: &self.transfers,
            cancel,
        })
    }
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    filename: String,
    transferred: u64,
    total: u64,
}
#[derive(Serialize)]
pub struct Outcome {
    path: String,
    bytes: u64,
    warning: Option<String>,
}
fn upload_error(results: &[Outcome], error: &str) -> String {
    let mut message = format!("Đã upload {} file; {error}", results.len());
    for warning in results
        .iter()
        .filter_map(|result| result.warning.as_deref())
    {
        message.push_str("; ");
        message.push_str(warning);
    }
    message
}
fn random_name(prefix: &str) -> String {
    let mut bytes = [0; 16];
    OsRng.fill_bytes(&mut bytes);
    format!(
        ".teminal-{prefix}-{}",
        bytes.iter().map(|b| format!("{b:02x}")).collect::<String>()
    )
}
async fn copy<R: AsyncRead + Unpin, W: AsyncWrite + Unpin>(
    reader: &mut R,
    writer: &mut W,
    cancel: &Cancel,
    mut progress: impl FnMut(u64) -> Result<(), String>,
) -> Result<u64, String> {
    let mut bytes = vec![0; 64 * 1024];
    let mut total = 0;
    loop {
        cancel.check()?;
        let n = tokio::select! { biased; _ = cancel.notify.notified() => return Err("Tác vụ đã hủy".into()), result = reader.read(&mut bytes) => result.map_err(|e| e.to_string())? };
        if n == 0 {
            break;
        }
        cancel.check()?;
        tokio::select! { biased; _ = cancel.notify.notified() => return Err("Tác vụ đã hủy".into()), result = writer.write_all(&bytes[..n]) => result.map_err(|e| e.to_string())? };
        total += n as u64;
        progress(total)?;
    }
    cancel.check()?;
    Ok(total)
}
impl Entry {
    pub(super) async fn upload_file(
        &self,
        source: &Path,
        directory: &str,
        overwrite: bool,
        cancel: &Cancel,
        mut progress: impl FnMut(Progress) -> Result<(), String>,
    ) -> Result<Outcome, String> {
        cancel.start_transfer()?;
        let filename = source
            .file_name()
            .and_then(|s| s.to_str())
            .ok_or("Tên file không phải UTF-8")?;
        let target = self.destination(directory, filename).await?;
        let metadata = tokio::fs::metadata(source)
            .await
            .map_err(|e| e.to_string())?;
        if !metadata.is_file() {
            return Err("Nguồn upload phải là file".into());
        }
        let existed = self
            .client
            .try_exists(target.clone())
            .await
            .map_err(|e| e.to_string())?;
        let original = if existed {
            if !overwrite {
                return Err("File đích đã tồn tại; bật ghi đè nếu muốn thay thế".into());
            }
            self.scoped(&target).await?;
            let attrs = self
                .client
                .symlink_metadata(target.clone())
                .await
                .map_err(|e| e.to_string())?;
            if attrs.is_dir() || attrs.is_symlink() {
                return Err("Không ghi đè thư mục hoặc symlink".into());
            }
            Some(attrs)
        } else {
            None
        };
        let temporary = self.destination(directory, &random_name("upload")).await?;
        let mut created = false;
        let result = async {
            let mut input = tokio::fs::File::open(source)
                .await
                .map_err(|e| e.to_string())?;
            let mut output = self
                .client
                .open_with_flags_and_attributes(
                    temporary.clone(),
                    russh_sftp::protocol::OpenFlags::CREATE
                        | russh_sftp::protocol::OpenFlags::EXCLUDE
                        | russh_sftp::protocol::OpenFlags::WRITE,
                    russh_sftp::protocol::FileAttributes {
                        permissions: Some(0o600),
                        ..Default::default()
                    },
                )
                .await
                .map_err(|e| e.to_string())?;
            created = true;
            let bytes = copy(&mut input, &mut output, cancel, |transferred| {
                progress(Progress {
                    filename: filename.into(),
                    transferred,
                    total: metadata.len(),
                })
            })
            .await;
            let closed = output.shutdown().await.map_err(|e| e.to_string());
            let bytes = bytes?;
            closed?;
            cancel.check()?;
            let after = tokio::fs::metadata(source)
                .await
                .map_err(|e| e.to_string())?;
            if bytes != metadata.len()
                || after.len() != metadata.len()
                || after.modified().map_err(|e| e.to_string())?
                    != metadata.modified().map_err(|e| e.to_string())?
            {
                return Err("File nguồn đã thay đổi trong lúc upload".into());
            }
            let backup = if let Some(original) = original {
                self.scoped(&target).await?;
                let now = self
                    .client
                    .symlink_metadata(target.clone())
                    .await
                    .map_err(|e| e.to_string())?;
                // shortcut: SFTP metadata cannot detect every concurrent write; require exclusive access for overwrite.
                if now.is_dir()
                    || now.is_symlink()
                    || now.size != original.size
                    || now.mtime != original.mtime
                    || now.permissions != original.permissions
                {
                    return Err("File đích đã thay đổi trong lúc upload; không ghi đè".into());
                }
                let backup = self
                    .destination(directory, &random_name("previous"))
                    .await?;
                self.client
                    .rename(target.clone(), backup.clone())
                    .await
                    .map_err(|e| e.to_string())?;
                Some(backup)
            } else {
                None
            };
            let commit = match cancel.check() {
                Ok(()) => self
                    .client
                    .rename(temporary.clone(), target.clone())
                    .await
                    .map_err(|e| e.to_string()),
                Err(error) => Err(error),
            };
            if let Err(error) = commit {
                if let Some(backup) = &backup {
                    if let Err(restore) = self.client.rename(backup.clone(), target.clone()).await {
                        return Err(format!(
                            "{error}; giữ bản cũ tại {backup}; phục hồi thất bại: {restore}"
                        ));
                    }
                }
                return Err(error);
            }
            let warning = if let Some(backup) = backup {
                self.client
                    .remove_file(backup.clone())
                    .await
                    .err()
                    .map(|e| format!("Đã upload; bản cũ còn tại {backup}: {e}"))
            } else {
                None
            };
            Ok(Outcome {
                path: target,
                bytes,
                warning,
            })
        }
        .await;
        match result {
            Err(error) => {
                if created {
                    if let Err(cleanup) = self.client.remove_file(temporary.clone()).await {
                        return Err(format!(
                            "{error}; có thể còn file tạm {temporary}: {cleanup}"
                        ));
                    }
                }
                Err(error)
            }
            Ok(outcome) => Ok(outcome),
        }
    }
    pub(super) async fn download_file(
        &self,
        remote: &str,
        local: &Path,
        cancel: &Cancel,
        mut progress: impl FnMut(Progress) -> Result<(), String>,
    ) -> Result<Outcome, String> {
        cancel.start_transfer()?;
        let remote = self.scoped(remote).await?;
        let attrs = self
            .client
            .metadata(remote.clone())
            .await
            .map_err(|e| e.to_string())?;
        if !attrs.is_regular() {
            return Err("Chỉ tải file thường".into());
        }
        let parent = local.parent().ok_or("Thiếu thư mục đích")?;
        let original = match std::fs::symlink_metadata(local) {
            Ok(metadata) => {
                if !metadata.is_file() {
                    return Err("Không thay thế thư mục hoặc symlink cục bộ".into());
                }
                Some((
                    metadata.len(),
                    metadata.modified().map_err(|e| e.to_string())?,
                ))
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
            Err(e) => return Err(e.to_string()),
        };
        let temporary = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
        let mut output = tokio::fs::File::from_std(temporary.reopen().map_err(|e| e.to_string())?);
        let mut input = self
            .client
            .open(remote.clone())
            .await
            .map_err(|e| e.to_string())?;
        let filename = remote.rsplit('/').next().unwrap_or("download").to_string();
        let bytes = copy(&mut input, &mut output, cancel, |transferred| {
            progress(Progress {
                filename: filename.clone(),
                transferred,
                total: attrs.size.unwrap_or(0),
            })
        })
        .await?;
        input.shutdown().await.map_err(|e| e.to_string())?;
        output.sync_all().await.map_err(|e| e.to_string())?;
        drop(output);
        cancel.check()?;
        let after = self
            .client
            .metadata(remote)
            .await
            .map_err(|e| e.to_string())?;
        if attrs.size.is_some_and(|size| size != bytes)
            || after.size != attrs.size
            || after.mtime != attrs.mtime
        {
            return Err("File máy chủ đã thay đổi trong lúc tải".into());
        }
        if let Some((len, modified)) = original {
            let now = std::fs::symlink_metadata(local).map_err(|e| e.to_string())?;
            if !now.is_file()
                || now.len() != len
                || now.modified().map_err(|e| e.to_string())? != modified
            {
                return Err("File đích đã thay đổi trong lúc tải; không ghi đè".into());
            }
            temporary.persist(local).map_err(|e| e.to_string())?;
        } else {
            temporary
                .persist_noclobber(local)
                .map_err(|e| e.to_string())?;
        }
        Ok(Outcome {
            path: local.to_string_lossy().into(),
            bytes,
            warning: None,
        })
    }
}
#[tauri::command]
pub async fn sftp_upload(
    id: String,
    transfer_id: String,
    directory: String,
    overwrite: bool,
    progress: tauri::ipc::Channel<Progress>,
    state: tauri::State<'_, SftpState>,
    window: tauri::Window,
) -> Result<Vec<Outcome>, String> {
    let entry = state.get(&id)?;
    let guard = state.begin_transfer(&id, &transfer_id)?;
    let files = rfd::AsyncFileDialog::new()
        .set_parent(&window)
        .set_title("Chọn file upload SFTP")
        .pick_files()
        .await
        .ok_or("Đã hủy chọn file")?;
    let mut results = Vec::new();
    for file in files {
        match entry
            .upload_file(file.path(), &directory, overwrite, &guard.cancel, |event| {
                progress.send(event).map_err(|e| e.to_string())
            })
            .await
        {
            Ok(outcome) => results.push(outcome),
            Err(error) => return Err(upload_error(&results, &error)),
        }
    }
    Ok(results)
}
#[tauri::command]
pub async fn sftp_download(
    id: String,
    transfer_id: String,
    path: String,
    progress: tauri::ipc::Channel<Progress>,
    state: tauri::State<'_, SftpState>,
    window: tauri::Window,
) -> Result<Outcome, String> {
    let entry = state.get(&id)?;
    let guard = state.begin_transfer(&id, &transfer_id)?;
    let remote = entry.scoped(&path).await?;
    let filename = remote
        .rsplit('/')
        .next()
        .filter(|s| !s.is_empty())
        .ok_or("Thiếu tên file")?;
    let file = rfd::AsyncFileDialog::new()
        .set_parent(&window)
        .set_file_name(filename)
        .set_title("Lưu file từ SFTP")
        .save_file()
        .await
        .ok_or("Đã hủy chọn file")?;
    entry
        .download_file(&remote, file.path(), &guard.cancel, |event| {
            progress.send(event).map_err(|e| e.to_string())
        })
        .await
}
#[tauri::command]
pub fn sftp_cancel(
    id: String,
    transfer_id: String,
    state: tauri::State<SftpState>,
) -> Result<(), String> {
    crate::validate_id(&id)?;
    crate::validate_id(&transfer_id)?;
    let transfers = state.transfers.lock().map_err(|e| e.to_string())?;
    let (owner, cancel) = transfers.get(&transfer_id).ok_or("Tác vụ không tồn tại")?;
    if owner != &id {
        return Err("Tác vụ thuộc phiên khác".into());
    }
    cancel.cancel();
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn partial_upload_failure_keeps_previous_cleanup_warnings() {
        let results = [Outcome {
            path: "/file".into(),
            bytes: 1,
            warning: Some("Bản cũ còn tại /backup".into()),
        }];
        let error = upload_error(&results, "mất kết nối");
        assert!(error.contains("Đã upload 1 file"));
        assert!(error.contains("mất kết nối"));
        assert!(error.contains("/backup"));
        assert_eq!(upload_error(&[], "hủy"), "Đã upload 0 file; hủy");
    }
    #[tokio::test]
    async fn streaming_copy_and_cancel() -> Result<(), String> {
        let mut payload = "Tiếng Việt 🚀".as_bytes();
        let mut source = payload;
        let mut output = std::io::Cursor::new(Vec::new());
        let cancel = Cancel::default();
        let mut seen = 0;
        assert_eq!(
            copy(&mut source, &mut output, &cancel, |n| {
                seen = n;
                Ok(())
            })
            .await?,
            payload.len() as u64
        );
        assert_eq!(output.into_inner(), payload);
        assert_eq!(seen, payload.len() as u64);
        cancel.cancel();
        assert!(
            copy(&mut payload, &mut tokio::io::sink(), &cancel, |_| Ok(()))
                .await
                .is_err()
        );
        let cancel = Arc::new(Cancel::default());
        let trigger = cancel.clone();
        let (mut reader, _writer) = tokio::io::duplex(32);
        tokio::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(20)).await;
            trigger.cancel();
        });
        let result = tokio::time::timeout(
            std::time::Duration::from_secs(1),
            copy(&mut reader, &mut tokio::io::sink(), &cancel, |_| Ok(())),
        )
        .await
        .map_err(|e| e.to_string())?;
        assert!(result.is_err());
        Ok(())
    }
    #[test]
    fn transfer_cleanup_and_owner_teardown() -> Result<(), String> {
        let state = SftpState::default();
        let first = state.begin_transfer("a", "transfer-1")?;
        let second = state.begin_transfer("b", "transfer-2")?;
        assert!(state.begin_transfer("a", "transfer-1").is_err());
        state.close("a");
        assert!(first.cancel.check().is_err());
        assert!(second.cancel.check().is_ok());
        state.clear();
        assert!(second.cancel.check().is_err());
        drop(first);
        drop(second);
        assert!(state
            .transfers
            .lock()
            .map_err(|e| e.to_string())?
            .is_empty());
        let guards = (0..32)
            .map(|index| state.begin_transfer("owner", &format!("limit-{index}")))
            .collect::<Result<Vec<_>, _>>()?;
        assert!(state.begin_transfer("owner", "overflow").is_err());
        drop(guards);
        assert!(state.begin_transfer("owner", "after-limit").is_ok());
        Ok(())
    }
}
