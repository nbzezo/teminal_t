use crate::sftp_transfer::{Cancel, Transfers};
use russh_sftp::client::SftpSession;
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    sync::{Arc, Mutex, Weak},
};
use tokio::process::Child;

pub struct Entry {
    pub client: Arc<SftpSession>,
    pub root: String,
    child: Mutex<Child>,
}
impl Entry {
    fn stop(&self) {
        // Closing the protocol also wakes pending requests if pipe EOF is delayed.
        let client = self.client.clone();
        tauri::async_runtime::spawn(async move {
            let _ = client.close().await;
        });
        if let Ok(mut child) = self.child.lock() {
            let _ = child.start_kill();
        }
    }
    fn stop_after_cleanup(self: &Arc<Self>) {
        let entry = Arc::downgrade(self);
        // Let cancelled transfers remove remote temp, then force shutdown if the server stalls.
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_secs(5)).await;
            if let Some(entry) = entry.upgrade() {
                entry.stop();
            }
        });
    }
}
impl Drop for Entry {
    fn drop(&mut self) {
        self.stop();
    }
}
#[derive(Default)]
pub struct SftpState {
    entries: Mutex<HashMap<String, Arc<Entry>>>,
    connecting: Mutex<HashMap<(String, &'static str), Weak<Cancel>>>,
    pub(super) transfers: Transfers,
}
impl SftpState {
    fn begin_connect(&self, id: &str) -> Result<Arc<Cancel>, String> {
        self.begin_operation(id, "sftp")
    }
    pub(super) fn begin_operation(
        &self,
        id: &str,
        kind: &'static str,
    ) -> Result<Arc<Cancel>, String> {
        let key = (id.to_owned(), kind);
        let mut pending = self.connecting.lock().map_err(|e| e.to_string())?;
        pending.retain(|_, token| token.strong_count() > 0);
        if pending.len() >= 32 && !pending.contains_key(&key) {
            return Err("Tối đa 32 tác vụ SSH đang mở".into());
        }
        let cancel = Arc::new(Cancel::default());
        if let Some(old) = pending
            .insert(key, Arc::downgrade(&cancel))
            .and_then(|old| old.upgrade())
        {
            old.cancel();
        }
        Ok(cancel)
    }
    pub(super) fn cancel_operation(&self, id: &str, kind: &'static str) -> Result<(), String> {
        if let Some(cancel) = self
            .connecting
            .lock()
            .map_err(|e| e.to_string())?
            .remove(&(id.to_owned(), kind))
            .and_then(|cancel| cancel.upgrade())
        {
            cancel.cancel();
        }
        Ok(())
    }
    pub fn close(&self, id: &str) {
        let mut draining = false;
        if let Ok(transfers) = self.transfers.lock() {
            for (owner, cancel) in transfers.values() {
                if owner == id {
                    cancel.cancel();
                    draining |= cancel.is_transferring();
                }
            }
        }
        if let Ok(mut pending) = self.connecting.lock() {
            pending.retain(|(owner, _), token| {
                if owner == id {
                    if let Some(cancel) = token.upgrade() {
                        cancel.cancel();
                    }
                    false
                } else {
                    true
                }
            });
        }
        if let Ok(mut entries) = self.entries.lock() {
            if let Some(entry) = entries.remove(id) {
                if draining {
                    entry.stop_after_cleanup();
                } else {
                    entry.stop();
                }
            }
        }
    }
    pub fn clear(&self) {
        let mut draining = HashSet::new();
        if let Ok(transfers) = self.transfers.lock() {
            for (owner, cancel) in transfers.values() {
                cancel.cancel();
                if cancel.is_transferring() {
                    draining.insert(owner.clone());
                }
            }
        }
        if let Ok(mut pending) = self.connecting.lock() {
            for cancel in pending.values().filter_map(Weak::upgrade) {
                cancel.cancel();
            }
            pending.clear();
        }
        if let Ok(mut entries) = self.entries.lock() {
            for (owner, entry) in entries.iter() {
                if draining.contains(owner) {
                    entry.stop_after_cleanup();
                } else {
                    entry.stop();
                }
            }
            entries.clear();
        }
    }
    pub(super) fn get(&self, id: &str) -> Result<Arc<Entry>, String> {
        crate::validate_id(id)?;
        self.entries
            .lock()
            .map_err(|e| e.to_string())?
            .get(id)
            .cloned()
            .ok_or("SFTP chưa kết nối".into())
    }
}
pub fn normalize(path: &str) -> Result<String, String> {
    if !path.starts_with('/') || path.len() > 4096 || path.contains(['\0', '\\']) {
        return Err("Đường dẫn SFTP không hợp lệ".into());
    }
    let mut parts = Vec::new();
    for part in path.split('/') {
        match part {
            "" | "." => (),
            ".." => {
                if parts.pop().is_none() {
                    return Err("Đường dẫn vượt root".into());
                }
            }
            _ => parts.push(part),
        }
    }
    Ok(format!("/{}", parts.join("/")))
}
fn inside(root: &str, path: &str) -> bool {
    root == "/"
        || path == root
        || path
            .strip_prefix(root)
            .is_some_and(|tail| tail.starts_with('/'))
}
fn name(value: &str) -> Result<(), String> {
    if value.is_empty()
        || value == "."
        || value == ".."
        || value.len() > 255
        || value.contains(['/', '\\', '\0'])
    {
        return Err("Tên file không hợp lệ".into());
    }
    Ok(())
}
impl Entry {
    pub(super) async fn scoped(&self, path: &str) -> Result<String, String> {
        let path = normalize(path)?;
        if !inside(&self.root, &path) {
            return Err("Đường dẫn nằm ngoài SFTP root".into());
        }
        let real = normalize(
            &self
                .client
                .canonicalize(path)
                .await
                .map_err(|e| e.to_string())?,
        )?;
        if !inside(&self.root, &real) {
            return Err("Symlink nằm ngoài SFTP root".into());
        }
        Ok(real)
    }
    pub(super) async fn destination(&self, parent: &str, filename: &str) -> Result<String, String> {
        name(filename)?;
        Ok(format!(
            "{}/{}",
            self.scoped(parent).await?.trim_end_matches('/'),
            filename
        ))
    }
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Connection {
    host: String,
    user: String,
    port: u16,
    key_path: Option<String>,
    jump_host: Option<String>,
    connection_id: Option<String>,
    password: String,
    root: String,
}
async fn transport(connection: Connection) -> Result<Entry, String> {
    if connection.host.is_empty() {
        return Err("SFTP cần máy chủ SSH".into());
    }
    let mut cmd = crate::command(&connection.host, &connection.user, connection.port)?;
    crate::ssh_options(
        &mut cmd,
        connection.key_path.as_deref(),
        connection.jump_host.as_deref(),
    )?;
    let host = cmd.get_argv_mut().pop().ok_or("Thiếu host")?;
    cmd.args([
        "-s",
        "-T",
        "-o",
        "StrictHostKeyChecking=yes",
        "-o",
        "NumberOfPasswordPrompts=1",
        "-o",
        "ConnectTimeout=15",
    ]);
    #[cfg(test)]
    if let Ok(known) = std::env::var("TEMINAL_TEST_KNOWN_HOSTS") {
        cmd.args([
            "-o",
            &format!("UserKnownHostsFile={known}"),
            "-o",
            &format!("GlobalKnownHostsFile={known}"),
        ]);
    }
    cmd.arg(host);
    cmd.arg("sftp");
    let (mut process, _broker) = crate::askpass::ssh_process(&cmd, connection.password)?;
    let mut child = process.spawn().map_err(|e| e.to_string())?;
    let reader = child.stdout.take().ok_or("Không mở được SSH stdout")?;
    let writer = child.stdin.take().ok_or("Không mở được SSH stdin")?;
    let stderr = child.stderr.take();
    let result = tokio::time::timeout(
        std::time::Duration::from_secs(30),
        SftpSession::new(tokio::io::join(reader, writer)),
    )
    .await;
    let client = match result {
        Ok(Ok(client)) => client,
        _ => {
            let _ = child.start_kill();
            let mut error = String::new();
            if let Some(stderr) = stderr {
                use tokio::io::AsyncReadExt;
                let _ = tokio::time::timeout(
                    std::time::Duration::from_secs(2),
                    stderr.take(2048).read_to_string(&mut error),
                )
                .await;
            }
            return Err(
                "Không mở được SFTP. Kiểm tra xác thực và xác nhận host key trong terminal trước."
                    .into(),
            );
        }
    };
    // Drain stderr so SSH warnings cannot fill the pipe during long transfers.
    if let Some(stderr) = stderr {
        tokio::spawn(async move {
            let _ = tokio::io::copy(&mut { stderr }, &mut tokio::io::sink()).await;
        });
    }
    client.set_timeout(15);
    let root = normalize(
        &client
            .canonicalize(normalize(&connection.root)?)
            .await
            .map_err(|e| e.to_string())?,
    )?;
    Ok(Entry {
        client: Arc::new(client),
        root,
        child: Mutex::new(child),
    })
}
#[tauri::command]
pub async fn sftp_connect(
    id: String,
    mut connection: Connection,
    state: tauri::State<'_, SftpState>,
    store: tauri::State<'_, crate::vault::Store>,
    terminal: tauri::State<'_, crate::Terminal>,
    shared: tauri::State<'_, crate::shared_ssh::SharedState>,
) -> Result<String, String> {
    crate::validate_id(&id)?;
    let (cancel, owner) = {
        let vault = store.0.lock().map_err(|e| e.to_string())?;
        if vault.key.is_none() {
            return Err("Kho đang khóa".into());
        }
        let owner = crate::terminal_lifetime(&id, &terminal, &shared)?;
        let actual = if let Some(entry) = shared.entry(&id)?.filter(|entry| entry.running()) {
            entry.connection()?
        } else {
            terminal
                .0
                .lock()
                .map_err(|e| e.to_string())?
                .get(&id)
                .and_then(|session| session.connection.clone())
                .ok_or("Phiên SSH đã đóng")?
        };
        if connection.host != actual.host
            || connection.user != actual.user
            || connection.port != actual.port
            || connection.key_path.as_deref().unwrap_or("")
                != actual.key_path.as_deref().unwrap_or("")
            || connection.jump_host.as_deref().unwrap_or("")
                != actual.jump_host.as_deref().unwrap_or("")
            || connection.connection_id != actual.connection_id
        {
            return Err("Endpoint/profile của SFTP khác pane hiện tại".into());
        }
        if connection.password.is_empty() {
            connection.password = vault.credential(
                &connection.host,
                &connection.user,
                connection.port,
                connection.key_path.as_deref().unwrap_or(""),
                connection.jump_host.as_deref().unwrap_or(""),
                connection.connection_id.as_deref(),
            )?;
        }
        (state.begin_connect(&id)?, owner)
    };
    let entry = Arc::new(tokio::select! {
        biased;
        _ = cancel.cancelled() => return Err("Kết nối SFTP đã hủy".into()),
        result = transport(connection) => result?,
    });
    let vault = store.0.lock().map_err(|e| e.to_string())?;
    let terminals = terminal.0.lock().map_err(|e| e.to_string())?;
    let _pending = state.connecting.lock().map_err(|e| e.to_string())?;
    let current = terminals
        .get(&id)
        .map(|session| session.lifetime.clone())
        .or(shared
            .entry(&id)?
            .filter(|entry| entry.running())
            .map(|entry| entry.lifetime()));
    if vault.key.is_none()
        || cancel.check().is_err()
        || !current.is_some_and(|current| Arc::ptr_eq(&owner, &current))
    {
        return Err("Phiên đã đóng hoặc kho đã khóa".into());
    }
    let root = entry.root.clone();
    let transfers = state.transfers.lock().map_err(|e| e.to_string())?;
    if transfers.values().any(|(owner, _)| owner == &id) {
        return Err("Hãy hoàn tất hoặc hủy transfer trước khi kết nối lại SFTP".into());
    }
    let mut entries = state.entries.lock().map_err(|e| e.to_string())?;
    if let Some(old) = entries.insert(id, entry) {
        old.stop();
    }
    Ok(root)
}
#[derive(Serialize)]
pub struct Item {
    name: String,
    size: u64,
    directory: bool,
    symlink: bool,
    modified: u32,
    mode: u32,
}
#[derive(Serialize)]
pub struct Listing {
    path: String,
    root: String,
    items: Vec<Item>,
}
#[tauri::command]
pub async fn sftp_list(
    id: String,
    path: String,
    state: tauri::State<'_, SftpState>,
) -> Result<Listing, String> {
    let entry = state.get(&id)?;
    let path = entry.scoped(&path).await?;
    let mut items = Vec::new();
    for item in entry
        .client
        .read_dir(path.clone())
        .await
        .map_err(|e| e.to_string())?
    {
        let name = item.file_name();
        if name == "." || name == ".." {
            continue;
        }
        let metadata = item.metadata();
        items.push(Item {
            name,
            size: metadata.size.unwrap_or(0),
            directory: metadata.is_dir(),
            symlink: metadata.is_symlink(),
            modified: metadata.mtime.unwrap_or(0),
            mode: metadata.permissions.unwrap_or(0),
        });
        if items.len() > 10000 {
            return Err("Thư mục có hơn 10000 mục".into());
        }
    }
    Ok(Listing {
        path,
        root: entry.root.clone(),
        items,
    })
}
#[tauri::command]
pub async fn sftp_change(
    id: String,
    operation: String,
    path: String,
    filename: Option<String>,
    mode: Option<u32>,
    state: tauri::State<'_, SftpState>,
) -> Result<(), String> {
    let entry = state.get(&id)?;
    if operation == "mkdir" {
        return entry
            .client
            .create_dir(
                entry
                    .destination(&path, filename.as_deref().ok_or("Thiếu tên")?)
                    .await?,
            )
            .await
            .map_err(|e| e.to_string());
    }
    let path = normalize(&path)?;
    let real = entry.scoped(&path).await?;
    if path == entry.root || real == entry.root {
        return Err("Không được sửa hoặc xóa SFTP root".into());
    }
    let source = if operation == "chmod" {
        real
    } else {
        let (parent, filename) = path.rsplit_once('/').ok_or("Đường dẫn không hợp lệ")?;
        entry
            .destination(if parent.is_empty() { "/" } else { parent }, filename)
            .await?
    };
    match operation.as_str() {
        "rename" => {
            let parent = source
                .rsplit_once('/')
                .map(|(p, _)| if p.is_empty() { "/" } else { p })
                .ok_or("Đường dẫn không hợp lệ")?;
            let destination = entry
                .destination(parent, filename.as_deref().ok_or("Thiếu tên")?)
                .await?;
            if entry
                .client
                .try_exists(destination.clone())
                .await
                .map_err(|e| e.to_string())?
            {
                return Err("Tên đích đã tồn tại".into());
            }
            entry.client.rename(source, destination).await
        }
        "remove" => {
            if entry
                .client
                .symlink_metadata(source.clone())
                .await
                .map_err(|e| e.to_string())?
                .is_dir()
            {
                entry.client.remove_dir(source).await
            } else {
                entry.client.remove_file(source).await
            }
        }
        "chmod" => {
            let permissions = mode
                .filter(|m| *m <= 0o7777)
                .ok_or("Permission không hợp lệ")?;
            entry
                .client
                .set_metadata(
                    source,
                    russh_sftp::protocol::FileAttributes {
                        permissions: Some(permissions),
                        ..Default::default()
                    },
                )
                .await
        }
        _ => return Err("Thao tác SFTP không hợp lệ".into()),
    }
    .map_err(|e| e.to_string())
}
#[tauri::command]
pub fn sftp_disconnect(id: String, state: tauri::State<SftpState>) -> Result<(), String> {
    crate::validate_id(&id)?;
    state.close(&id);
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn connecting_cancellation_is_scoped_and_wakes_waiters() {
        let state = SftpState::default();
        let first = state.begin_connect("first").unwrap();
        let probe = state.begin_operation("first", "metrics").unwrap();
        state.cancel_operation("first", "metrics").unwrap();
        assert!(probe.check().is_err());
        assert!(first.check().is_ok());
        let probe = state.begin_operation("first", "metrics").unwrap();
        assert!(first.check().is_ok());
        let second = state.begin_connect("second").unwrap();
        state.close("first");
        assert!(first.check().is_err());
        assert!(probe.check().is_err());
        assert!(second.check().is_ok());
        tokio::time::timeout(std::time::Duration::from_secs(1), first.cancelled())
            .await
            .unwrap();
        let replacement = state.begin_connect("second").unwrap();
        assert!(second.check().is_err());
        assert!(replacement.check().is_ok());
        tokio::time::timeout(std::time::Duration::from_secs(1), async {
            tokio::join!(replacement.cancelled(), async {
                state.clear();
            });
        })
        .await
        .unwrap();
        assert!(replacement.check().is_err());
        assert!(state.connecting.lock().unwrap().is_empty());
        for _ in 0..100 {
            drop(state.begin_connect("temporary").unwrap());
        }
        assert!(state.connecting.lock().unwrap().len() <= 1);
        let pending: Vec<_> = (0..32)
            .map(|n| state.begin_connect(&format!("id-{n}")).unwrap())
            .collect();
        assert!(state.begin_connect("overflow").is_err());
        drop(pending);
        assert!(state.begin_connect("after-drop").is_ok());
    }
    #[tokio::test]
    #[ignore = "requires isolated SSH fixture: node Teminal_rust/test/ssh-fixture.cjs"]
    async fn native_sftp_owner_close_cleans_upload() -> Result<(), Box<dyn std::error::Error>> {
        let connection = || Connection {
            host: "127.0.0.1".into(),
            user: "fixture".into(),
            port: std::env::var("TEMINAL_TEST_SSH_PORT")
                .unwrap()
                .parse()
                .unwrap(),
            key_path: Some(std::env::var("TEMINAL_TEST_SSH_KEY").unwrap()),
            jump_host: None,
            connection_id: None,
            password: String::new(),
            root: "/scope".into(),
        };
        let observer = transport(connection()).await?;
        let local = tempfile::tempdir()?;
        let source = local.path().join("owner-close.bin");
        std::fs::write(&source, vec![42; 1024 * 1024])?;
        for lock_all in [false, true] {
            let state = SftpState::default();
            let entry = Arc::new(transport(connection()).await?);
            state
                .entries
                .lock()
                .unwrap()
                .insert("owner".into(), entry.clone());
            let cancel = Arc::new(Cancel::default());
            state
                .transfers
                .lock()
                .unwrap()
                .insert("transfer".into(), ("owner".into(), cancel.clone()));
            let mut progress_seen = false;
            let result = tokio::time::timeout(
                std::time::Duration::from_secs(15),
                entry.upload_file(&source, "/scope", false, &cancel, |_| {
                    progress_seen = true;
                    if lock_all {
                        state.clear();
                    } else {
                        state.close("owner");
                    }
                    Ok(())
                }),
            )
            .await?;
            assert!(progress_seen && result.is_err());
            assert!(state.get("owner").is_err());
            assert!(!observer.client.try_exists("/scope/owner-close.bin").await?);
            let temporary: Vec<_> = observer
                .client
                .read_dir("/scope")
                .await?
                .map(|file| file.file_name())
                .filter(|name| name.starts_with(".teminal-"))
                .collect();
            assert!(
                temporary.is_empty(),
                "close/lock left remote upload temp: {temporary:?}"
            );
        }
        let pending = Arc::new(transport(connection()).await?);
        let state = SftpState::default();
        state
            .entries
            .lock()
            .unwrap()
            .insert("picker".into(), pending.clone());
        state.transfers.lock().unwrap().insert(
            "picker-transfer".into(),
            ("picker".into(), Arc::new(Cancel::default())),
        );
        state.close("picker");
        tokio::time::timeout(std::time::Duration::from_secs(2), async {
            while pending.child.lock().unwrap().try_wait().unwrap().is_none() {
                tokio::time::sleep(std::time::Duration::from_millis(10)).await;
            }
        })
        .await?;
        let stalled = Arc::new(transport(connection()).await?);
        stalled.stop_after_cleanup();
        tokio::time::timeout(std::time::Duration::from_secs(7), async {
            while stalled.child.lock().unwrap().try_wait().unwrap().is_none() {
                tokio::time::sleep(std::time::Duration::from_millis(10)).await;
            }
        })
        .await?;
        println!("Owner close/vault clear clean upload temp; pending picker stops immediately; stalled cleanup transport stops within deadline");
        Ok(())
    }
    #[tokio::test]
    #[ignore = "requires isolated SSH fixture: node Teminal_rust/test/ssh-fixture.cjs"]
    async fn native_sftp_disconnect_cleanup() -> Result<(), Box<dyn std::error::Error>> {
        use tokio::io::AsyncWriteExt;
        let connection = || Connection {
            host: "127.0.0.1".into(),
            user: "fixture".into(),
            port: std::env::var("TEMINAL_TEST_SSH_PORT")
                .unwrap()
                .parse()
                .unwrap(),
            key_path: Some(std::env::var("TEMINAL_TEST_SSH_KEY").unwrap()),
            jump_host: None,
            connection_id: None,
            password: String::new(),
            root: "/scope".into(),
        };
        let observer = transport(connection()).await?;
        let remote = "/scope/disconnect.bin";
        let mut original = observer.client.create(remote).await?;
        original.write_all(b"keep remote destination").await?;
        original.shutdown().await?;
        let local = tempfile::tempdir()?;
        let source = local.path().join("disconnect.bin");
        std::fs::write(&source, vec![42; 1024 * 1024])?;
        let interrupted = transport(connection()).await?;
        let cancel = Cancel::default();
        let result = tokio::time::timeout(
            std::time::Duration::from_secs(15),
            interrupted.upload_file(&source, "/scope", true, &cancel, |_| {
                interrupted.stop();
                Ok(())
            }),
        )
        .await?;
        let error = result
            .err()
            .ok_or("upload survived disconnected transport")?;
        assert_eq!(
            observer.client.read(remote).await?,
            b"keep remote destination"
        );
        for file in observer.client.read_dir("/scope").await? {
            let name = file.file_name();
            if name.starts_with(".teminal-") {
                assert!(
                    error.contains(&name),
                    "unreported remote residue {name}: {error}"
                );
                observer
                    .client
                    .remove_file(format!("/scope/{name}"))
                    .await?;
            }
        }
        let mut large = observer.client.create(remote).await?;
        large.write_all(&vec![42; 1024 * 1024]).await?;
        large.shutdown().await?;
        let interrupted = transport(connection()).await?;
        let destination = local.path().join("download.bin");
        std::fs::write(&destination, b"keep local destination")?;
        let result = tokio::time::timeout(
            std::time::Duration::from_secs(15),
            interrupted.download_file(remote, &destination, &cancel, |_| {
                interrupted.stop();
                Ok(())
            }),
        )
        .await?;
        assert!(result.is_err(), "download survived disconnected transport");
        assert_eq!(std::fs::read(&destination)?, b"keep local destination");
        assert_eq!(
            std::fs::read_dir(local.path())?.count(),
            2,
            "local temp leaked"
        );
        observer.client.remove_file(remote).await?;
        println!("Disconnected upload preserves destination and reports residues; disconnected download preserves destination and removes local temp");
        Ok(())
    }
    #[tokio::test]
    #[ignore = "requires isolated SSH fixture: node Teminal_rust/test/ssh-fixture.cjs"]
    async fn native_sftp() -> Result<(), Box<dyn std::error::Error>> {
        let port = std::env::var("TEMINAL_TEST_SSH_PORT")?.parse()?;
        let connection = || Connection {
            host: "127.0.0.1".into(),
            user: "fixture".into(),
            port,
            key_path: Some(std::env::var("TEMINAL_TEST_SSH_KEY").unwrap()),
            jump_host: None,
            connection_id: None,
            password: String::new(),
            root: "/scope".into(),
        };
        let entry = transport(connection()).await?;
        assert_eq!(entry.root, "/scope");
        assert!(entry.scoped("/outside").await.is_err());
        assert!(entry.scoped("/scope/escape").await.is_err());
        assert!(entry.scoped("/scope-evil").await.is_err());
        assert!(entry.destination("/scope", "../outside").await.is_err());
        let unicode = entry.destination("/scope", "Tiếng Việt.txt").await?;
        assert_eq!(
            entry.client.read(unicode).await?,
            "SFTP tiếng Việt 🚀".as_bytes()
        );
        let folder = entry.destination("/scope", "folder").await?;
        entry.client.create_dir(folder.clone()).await?;
        let file = entry.destination(&folder, "upload.txt").await?;
        {
            use tokio::io::AsyncWriteExt;
            let mut output = entry.client.create(file.clone()).await?;
            output.write_all(b"file roundtrip").await?;
            output.shutdown().await?;
        }
        assert_eq!(entry.client.read(file.clone()).await?, b"file roundtrip");
        let listing: Vec<_> = entry
            .client
            .read_dir(folder.clone())
            .await?
            .map(|item| item.file_name())
            .collect();
        assert!(listing.contains(&"upload.txt".to_string()));
        let renamed = entry.destination(&folder, "renamed.txt").await?;
        entry.client.rename(file, renamed.clone()).await?;
        entry
            .client
            .set_metadata(
                renamed.clone(),
                russh_sftp::protocol::FileAttributes {
                    permissions: Some(0o600),
                    ..Default::default()
                },
            )
            .await?;
        entry.client.remove_file(renamed).await?;
        entry.client.remove_dir(folder).await?;
        let local = tempfile::tempdir()?;
        let source = local.path().join("Upload tiếng Việt.bin");
        let mut payload = "Truyền file tiếng Việt 🚀\n".as_bytes().to_vec();
        payload.extend(vec![42; 256 * 1024]);
        std::fs::write(&source, &payload)?;
        let cancel = crate::sftp_transfer::Cancel::default();
        let uploaded = entry
            .upload_file(&source, "/scope", false, &cancel, |_| Ok(()))
            .await?;
        let remote = entry.destination("/scope", "Upload tiếng Việt.bin").await?;
        assert_eq!(serde_json::to_value(uploaded)?["bytes"], payload.len());
        assert_eq!(entry.client.read(remote.clone()).await?, payload);
        assert!(entry
            .upload_file(&source, "/scope", false, &cancel, |_| Ok(()))
            .await
            .is_err());
        let downloaded = local.path().join("download.bin");
        std::fs::write(&downloaded, b"previous local file")?;
        entry
            .download_file(&remote, &downloaded, &cancel, |_| Ok(()))
            .await?;
        assert_eq!(std::fs::read(&downloaded)?, payload);
        let cancelled = crate::sftp_transfer::Cancel::default();
        std::fs::write(&downloaded, b"keep old download")?;
        assert!(entry
            .download_file(&remote, &downloaded, &cancelled, |_| {
                cancelled.cancel();
                Ok(())
            })
            .await
            .is_err());
        assert_eq!(std::fs::read(&downloaded)?, b"keep old download");
        let cancelled = crate::sftp_transfer::Cancel::default();
        assert!(entry
            .upload_file(&source, "/scope", true, &cancelled, |_| {
                cancelled.cancel();
                Ok(())
            })
            .await
            .is_err());
        assert_eq!(entry.client.read(remote.clone()).await?, payload);
        assert!(entry
            .download_file(&remote, &downloaded, &cancel, |_| {
                std::fs::write(&downloaded, b"changed by another app").map_err(|e| e.to_string())
            })
            .await
            .is_err());
        assert_eq!(std::fs::read(&downloaded)?, b"changed by another app");
        let fixture_root = std::path::PathBuf::from(std::env::var("TEMINAL_TEST_SFTP_ROOT")?);
        let remote_local = fixture_root.join("scope").join("Upload tiếng Việt.bin");
        let error = entry
            .upload_file(&source, "/scope", true, &cancel, |_| {
                std::fs::write(&remote_local, b"changed remote destination")
                    .map_err(|e| e.to_string())
            })
            .await
            .err()
            .ok_or("changed remote destination was overwritten")?;
        assert!(error.contains("File đích đã thay đổi"), "{error}");
        assert_eq!(
            entry.client.read(remote.clone()).await?,
            b"changed remote destination"
        );
        let empty = local.path().join("Rỗng 🚀.txt");
        std::fs::write(&empty, [])?;
        entry
            .upload_file(&empty, "/scope", false, &cancel, |_| Ok(()))
            .await?;
        let empty_download = local.path().join("Tải rỗng 🚀.txt");
        entry
            .download_file("/scope/Rỗng 🚀.txt", &empty_download, &cancel, |_| {
                Ok(())
            })
            .await?;
        assert_eq!(std::fs::metadata(empty_download)?.len(), 0);
        std::fs::write(&source, b"replacement payload")?;
        entry
            .upload_file(&source, "/scope", true, &cancel, |_| Ok(()))
            .await?;
        assert_eq!(entry.client.read(remote).await?, b"replacement payload");
        let fail_source = local.path().join("fail-promote.bin");
        std::fs::write(&fail_source, b"replacement must fail")?;
        let fail_target = entry.destination("/scope", "fail-promote.bin").await?;
        {
            use tokio::io::AsyncWriteExt;
            let mut file = entry.client.create(fail_target.clone()).await?;
            file.write_all(b"original remote file").await?;
            file.shutdown().await?;
        }
        assert!(entry
            .upload_file(&fail_source, "/scope", true, &cancel, |_| Ok(()))
            .await
            .is_err());
        assert_eq!(
            entry.client.read(fail_target).await?,
            b"original remote file"
        );
        let names: Vec<_> = entry
            .client
            .read_dir("/scope")
            .await?
            .map(|item| item.file_name())
            .collect();
        assert!(
            !names.iter().any(|name| name.starts_with(".teminal-")),
            "temporary/backup leaked: {names:?}"
        );
        println!("SFTP streaming upload/download, progress cancellation, overwrite, conflict and rollback passed");
        entry.client.close().await?;
        drop(entry);
        if std::env::var_os("TEMINAL_TEST_HELPER").is_some() {
            let password_connection = |password: &str| Connection {
                host: "127.0.0.1".into(),
                user: "password-fixture".into(),
                port,
                key_path: None,
                jump_host: None,
                connection_id: None,
                password: password.into(),
                root: "/scope".into(),
            };
            let password_entry = transport(password_connection("fixture-password")).await?;
            assert_eq!(
                password_entry.client.read("/scope/Tiếng Việt.txt").await?,
                "SFTP tiếng Việt 🚀".as_bytes()
            );
            password_entry.client.close().await?;
            drop(password_entry);
            assert!(transport(password_connection("incorrect-password"))
                .await
                .is_err());
            println!(
                "SFTP actual askpass executable: password accepted, incorrect password rejected"
            );
        }
        let known = std::env::var("TEMINAL_TEST_KNOWN_HOSTS")?;
        let original = std::fs::read(&known)?;
        std::fs::write(&known, b"invalid-known-hosts\n")?;
        let rejected = transport(connection()).await.is_err();
        std::fs::write(&known, original)?;
        assert!(rejected, "unknown host must fail closed");
        println!("SFTP key authentication, CRUD, Unicode, root/symlink guard and unknown host rejection passed");
        Ok(())
    }
    #[tokio::test]
    #[ignore = "requires isolated SSH fixture: node Teminal_rust/test/ssh-fixture.cjs"]
    async fn native_sftp_concurrent_load() -> Result<(), Box<dyn std::error::Error>> {
        let port = std::env::var("TEMINAL_TEST_SSH_PORT")?.parse()?;
        let key = std::env::var("TEMINAL_TEST_SSH_KEY")?;
        let connection = || Connection {
            host: "127.0.0.1".into(),
            user: "fixture".into(),
            port,
            key_path: Some(key.clone()),
            jump_host: None,
            connection_id: None,
            password: String::new(),
            root: "/scope".into(),
        };
        let (first, second) = tokio::try_join!(transport(connection()), transport(connection()))?;
        let local = tempfile::tempdir()?;
        let paths = [
            local.path().join("R10 first Tiếng Việt.bin"),
            local.path().join("R10 second 🚀.bin"),
        ];
        let payloads = [vec![37; 16 * 1024 * 1024], vec![83; 16 * 1024 * 1024]];
        for index in 0..2 {
            std::fs::write(&paths[index], &payloads[index])?;
        }
        let cancels = [Cancel::default(), Cancel::default()];
        let start = std::time::Instant::now();
        tokio::try_join!(
            first.upload_file(&paths[0], "/scope", false, &cancels[0], |_| Ok(())),
            second.upload_file(&paths[1], "/scope", false, &cancels[1], |_| Ok(()))
        )?;
        let upload_seconds = start.elapsed().as_secs_f64();
        let downloads = [
            local.path().join("first-down.bin"),
            local.path().join("second-down.bin"),
        ];
        let start = std::time::Instant::now();
        tokio::try_join!(
            first.download_file(
                "/scope/R10 first Tiếng Việt.bin",
                &downloads[0],
                &cancels[0],
                |_| Ok(())
            ),
            second.download_file(
                "/scope/R10 second 🚀.bin",
                &downloads[1],
                &cancels[1],
                |_| Ok(())
            )
        )?;
        let download_seconds = start.elapsed().as_secs_f64();
        for index in 0..2 {
            assert_eq!(std::fs::read(&downloads[index])?, payloads[index]);
        }
        for entry in [&first, &second] {
            let names = entry
                .client
                .read_dir("/scope")
                .await?
                .map(|item| item.file_name())
                .collect::<Vec<_>>();
            assert!(!names.iter().any(|name| name.starts_with(".teminal-")));
        }
        let report = serde_json::json!({"nonce":std::env::var("TEMINAL_TEST_RUN_NONCE")?,"transport":"two independent OpenSSH SFTP sessions, loopback fixture on Windows filesystem","files":2,"bytesPerDirection":32*1024*1024,"uploadSeconds":upload_seconds,"downloadSeconds":download_seconds,"uploadMiBPerSecond":32.0/upload_seconds,"downloadMiBPerSecond":32.0/download_seconds,"exactBytes":true,"noRemoteTemps":true});
        std::fs::write(
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../test-artifacts/r10-transfer.json"),
            serde_json::to_vec_pretty(&report)?,
        )?;
        println!("R10 concurrent SFTP load: {report}");
        first.client.close().await?;
        second.client.close().await?;
        Ok(())
    }
    #[test]
    fn path_scope() {
        assert_eq!(normalize("/srv/a/../b").unwrap(), "/srv/b");
        assert!(normalize("/../../escape").is_err());
        assert!(normalize("relative").is_err());
        assert!(inside("/srv", "/srv/a"));
        assert!(!inside("/srv", "/srv-evil"));
        assert!(name("../x").is_err());
        assert!(name("Tiếng Việt.txt").is_ok());
    }
}
