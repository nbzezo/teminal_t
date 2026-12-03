#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#[cfg(all(not(debug_assertions), feature = "native-smoke"))]
compile_error!("native-smoke is test-only and must not be enabled in release builds");
mod askpass;
mod desktop;
mod diagnostics;
mod host_keys;
mod metrics;
mod sftp;
mod sftp_transfer;
mod shared_ssh;
#[cfg(feature = "native-smoke")]
mod smoke;
mod ssh_config;
mod tmux;
mod tunnel;
mod vault;
use portable_pty::{native_pty_system, CommandBuilder, MasterPty, PtySize};
use std::{
    collections::HashMap,
    io::{Read, Write},
    sync::{Arc, Mutex},
};
use tauri::{ipc::Channel, Emitter, Manager, State};

struct Session {
    lifetime: Arc<()>,
    master: Box<dyn MasterPty + Send>,
    writer: Arc<tokio::sync::Mutex<Box<dyn Write + Send>>>,
    child: Box<dyn portable_pty::Child + Send + Sync>,
    _askpass: Option<askpass::Broker>,
    connection: Option<tmux::Connection>,
}
impl Drop for Session {
    fn drop(&mut self) {
        if matches!(self.child.try_wait(), Ok(None)) {
            let _ = self.child.kill();
        }
    }
}
#[derive(Default)]
struct Terminal(Mutex<HashMap<String, Session>>);
impl Drop for Terminal {
    fn drop(&mut self) {
        if let Ok(slot) = self.0.get_mut() {
            for s in slot.values_mut() {
                let _ = s.child.kill();
            }
        }
    }
}
fn find_program(path: Option<&std::ffi::OsStr>, filename: &str) -> Option<std::path::PathBuf> {
    std::env::split_paths(path?)
        .map(|dir| dir.join(filename))
        .find(|file| file.is_absolute() && file.is_file())
}
fn local_shell() -> std::ffi::OsString {
    if cfg!(windows) {
        find_program(std::env::var_os("PATH").as_deref(), "pwsh.exe")
            .map(|path| path.into_os_string())
            .unwrap_or_else(|| "powershell.exe".into())
    } else {
        std::env::var_os("SHELL")
            .filter(|shell| {
                let path = std::path::Path::new(shell);
                path.is_absolute() && path.is_file()
            })
            .unwrap_or_else(|| "/bin/sh".into())
    }
}
fn command(host: &str, user: &str, port: u16) -> Result<CommandBuilder, String> {
    let mut cmd = CommandBuilder::new(if host.is_empty() {
        local_shell()
    } else {
        find_program(
            std::env::var_os("PATH").as_deref(),
            if cfg!(windows) { "ssh.exe" } else { "ssh" },
        )
        .map(|path| path.into_os_string())
        .unwrap_or_else(|| "ssh".into())
    });
    #[cfg(windows)]
    {
        // portable-pty merges registry values; inherit the valid process env instead.
        cmd.env_clear();
        for (key, value) in std::env::vars_os() {
            cmd.env(key, value);
        }
    }
    cmd.env("TERM", "xterm-256color");
    if host.is_empty() {
        if cfg!(windows) {
            cmd.arg("-NoLogo");
        }
        return Ok(cmd);
    }
    if port == 0
        || host.len() > 253
        || user.len() > 128
        || host.starts_with('-')
        || user.starts_with('-')
        || !host
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || ".:-_".contains(c))
        || !user
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
    {
        return Err("Host, tài khoản hoặc cổng không hợp lệ".into());
    }
    cmd.args(["-p", &port.to_string()]);
    cmd.args([
        "-o",
        "ServerAliveInterval=15",
        "-o",
        "ServerAliveCountMax=3",
    ]);
    #[cfg(any(test, feature = "native-smoke"))]
    if let Ok(config) = std::env::var("TEMINAL_TEST_SSH_CONFIG") {
        cmd.args(["-F", &config]);
    }
    if !user.is_empty() {
        cmd.args(["-l", user]);
    }
    #[cfg(feature = "native-smoke")]
    if let Ok(known) = std::env::var("TEMINAL_TEST_KNOWN_HOSTS") {
        cmd.args([
            "-o",
            &format!("UserKnownHostsFile={known}"),
            "-o",
            &format!("GlobalKnownHostsFile={known}"),
        ]);
    }
    cmd.arg(host);
    Ok(cmd)
}
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct OpenRequest {
    id: String,
    host: String,
    user: String,
    port: u16,
    key_path: Option<String>,
    jump_host: Option<String>,
    tunnel: Option<tunnel::Tunnel>,
    #[serde(default)]
    tunnels: Vec<tunnel::Tunnel>,
    tmux_name: Option<String>,
    rows: Option<u16>,
    cols: Option<u16>,
    environment: Option<String>,
    on_connect: Option<String>,
    default_directory: Option<String>,
    approved: Option<bool>,
    connection_id: Option<String>,
    reconnect: Option<bool>,
    tmux_target: Option<tmux::Session>,
}
#[tauri::command]
fn open_terminal(
    request: OpenRequest,
    output: Channel<Vec<u8>>,
    terminal: State<Terminal>,
    store: State<vault::Store>,
    shared: State<shared_ssh::SharedState>,
) -> Result<(), String> {
    let OpenRequest {
        id,
        host,
        user,
        port,
        key_path,
        jump_host,
        tunnel,
        mut tunnels,
        tmux_name,
        rows,
        cols,
        environment,
        on_connect,
        default_directory,
        approved,
        connection_id,
        reconnect,
        tmux_target,
    } = request;
    let vault_guard = store.0.lock().map_err(|e| e.to_string())?;
    if vault_guard.key.is_none() {
        return Err("Kho đang khóa".into());
    }
    validate_id(&id)?;
    let size = terminal_size(rows.unwrap_or(30), cols.unwrap_or(100))?;
    let mut cmd = command(host.trim(), user.trim(), port)?;
    let startup = on_connect.as_deref().unwrap_or("");
    let directory = default_directory.as_deref().unwrap_or("");
    if (environment.as_deref() == Some("production") || !startup.is_empty())
        && approved != Some(true)
    {
        return Err("Cần xác nhận Production/lệnh khởi động".into());
    }
    if let Some(id) = &connection_id {
        let profiles = vault_guard.load()?;
        if profiles
            .as_array()
            .and_then(|items| items.iter().find(|item| item["id"].as_str() == Some(id)))
            .is_some_and(|profile| profile["environment"] == "production")
            && (environment.as_deref() != Some("production") || approved != Some(true))
        {
            return Err("Profile Production cần xác nhận trước khi mở SSH".into());
        }
    }
    let mut broker = None;
    let connection = (!host.trim().is_empty()).then(|| tmux::Connection {
        host: host.trim().into(),
        user: user.trim().into(),
        port,
        key_path: key_path.clone(),
        jump_host: jump_host.clone(),
        connection_id: connection_id.clone(),
    });
    if !host.trim().is_empty() {
        if let Some(id) = &connection_id {
            if let Some(profile) = vault_guard.load()?.as_array().and_then(|items| {
                items
                    .iter()
                    .find(|item| item["id"].as_str() == Some(id.as_str()))
                    .cloned()
            }) {
                profile_timing(&mut cmd, &profile, reconnect == Some(true))?;
            }
        }
        ssh_options(&mut cmd, key_path.as_deref(), jump_host.as_deref())?;
        let secret = zeroize::Zeroizing::new(vault_guard.credential(
            host.trim(),
            user.trim(),
            port,
            key_path.as_deref().unwrap_or(""),
            jump_host.as_deref().unwrap_or(""),
            connection_id.as_deref(),
        )?);
        if !secret.is_empty() {
            broker = Some(askpass::configure_pty(&mut cmd, secret)?);
        }
        if reconnect == Some(true) {
            if !startup.is_empty() {
                return Err("Reconnect không được chạy lại lệnh khởi động".into());
            }
            let host_arg = cmd.get_argv_mut().pop().ok_or("Thiếu host")?;
            cmd.args([
                "-o",
                "StrictHostKeyChecking=yes",
                "-o",
                "ConnectTimeout=5",
                "-o",
                "ConnectionAttempts=1",
            ]);
            if broker.is_none() {
                cmd.args(["-o", "BatchMode=yes"]);
            }
            cmd.arg(host_arg);
        }
    }
    if let Some(tunnel) = tunnel {
        if !tunnels.is_empty() {
            return Err("Chỉ gửi tunnel hoặc tunnels, không đồng thời".into());
        }
        tunnels.push(tunnel);
    }
    if !tunnels.is_empty() {
        if host.trim().is_empty() {
            return Err("Tunnel cần kết nối SSH".into());
        }
        tunnel::apply_all(&tunnels, &mut cmd)?;
    }
    if let Some(name) = tmux_name.as_deref().filter(|name| !name.is_empty()) {
        if host.trim().is_empty() {
            return Err("tmux cần kết nối SSH".into());
        }
        tmux_options(&mut cmd, name)?;
        if reconnect == Some(true) {
            let remote = cmd.get_argv_mut().last_mut().ok_or("Thiếu tmux")?;
            *remote = match &tmux_target {
                Some(target) => tmux::attach_command(target, name)?,
                None => format!("tmux attach-session -t '=Teminal-{name}'"),
            }
            .into();
        }
    }
    if !host.trim().is_empty()
        && !(reconnect == Some(true) && tmux_name.as_ref().is_some_and(|s| !s.is_empty()))
    {
        startup_options(
            &mut cmd,
            startup,
            directory,
            tmux_name.as_deref().is_some_and(|s| !s.is_empty()),
        )?;
    }
    let mut slot = terminal.0.lock().map_err(|e| e.to_string())?;
    if slot.contains_key(&id) || shared.entry(&id)?.is_some() {
        return Err("Session already exists".into());
    }
    if slot.len() + shared.len()? >= 32 {
        return Err("Tối đa 32 phiên đồng thời".into());
    }
    let pair = native_pty_system()
        .openpty(size)
        .map_err(|e| e.to_string())?;
    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    let child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    drop(pair.slave);
    slot.insert(
        id,
        Session {
            lifetime: Arc::new(()),
            master: pair.master,
            writer: Arc::new(tokio::sync::Mutex::new(writer)),
            child,
            _askpass: broker,
            connection,
        },
    );
    std::thread::spawn(move || {
        let mut buffer = [0u8; 8192];
        while let Ok(n) = reader.read(&mut buffer) {
            if n == 0 || output.send(buffer[..n].to_vec()).is_err() {
                break;
            }
        }
    });
    Ok(())
}
fn startup_options(
    cmd: &mut CommandBuilder,
    startup: &str,
    directory: &str,
    tmux: bool,
) -> Result<(), String> {
    for value in [startup, directory] {
        if value.len() > 4096
            || value
                .chars()
                .any(|c| c.is_control() && !['\n', '\t'].contains(&c))
        {
            return Err("Lệnh hoặc thư mục không hợp lệ".into());
        }
    }
    if startup.is_empty() && directory.is_empty() {
        return Ok(());
    }
    let script = format!(
        "{}{}exec \"${{SHELL:-/bin/sh}}\" -l",
        if directory.is_empty() {
            String::new()
        } else {
            format!("cd -- {} || exit; ", shell_quote(directory))
        },
        if startup.is_empty() {
            String::new()
        } else {
            format!("{startup}\n")
        }
    );
    if tmux {
        let arg = cmd.get_argv_mut().last_mut().ok_or("Thiếu tmux")?;
        let mut remote = arg.to_string_lossy().into_owned();
        remote.push(' ');
        remote.push_str(&shell_quote(&script));
        *arg = remote.into();
    } else {
        let host = cmd.get_argv_mut().pop().ok_or("Thiếu host")?;
        cmd.arg("-tt");
        cmd.arg(host);
        cmd.arg(format!("sh -lc {}", shell_quote(&script)));
    }
    Ok(())
}
fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}
#[tauri::command]
async fn write_terminal(
    id: String,
    data: String,
    terminal: State<'_, Terminal>,
    shared: State<'_, shared_ssh::SharedState>,
    sftp: State<'_, sftp::SftpState>,
) -> Result<(), String> {
    validate_id(&id)?;
    if data.len() > 1024 * 1024 {
        return Err("Input vượt quá 1 MiB".into());
    }
    if let Some(entry) = shared.entry(&id)? {
        return entry.write(data).await;
    }
    let (writer, lifetime) = {
        let slot = terminal.0.lock().map_err(|e| e.to_string())?;
        let session = slot.get(&id).ok_or("Chưa mở terminal")?;
        (session.writer.clone(), session.lifetime.clone())
    };
    // A stalled PTY must not hold the global session lock or a Tokio executor thread.
    let write = async {
        let mut writer = writer.lock_owned().await;
        tokio::task::spawn_blocking(move || {
            writer
                .write_all(data.as_bytes())
                .and_then(|_| writer.flush())
                .map_err(|e| e.to_string())
        })
        .await
        .map_err(|e| e.to_string())?
    };
    match tokio::time::timeout(std::time::Duration::from_secs(5), write).await {
        Ok(result) => result,
        Err(_) => {
            let session = {
                let mut slot = terminal.0.lock().map_err(|e| e.to_string())?;
                if slot
                    .get(&id)
                    .is_some_and(|session| Arc::ptr_eq(&session.lifetime, &lifetime))
                {
                    sftp.close(&id);
                    slot.remove(&id)
                } else {
                    None
                }
            };
            drop(session);
            Err("PTY không nhận input trong5 giây; phiên đã dừng".into())
        }
    }
}
#[tauri::command]
async fn resize_terminal(
    id: String,
    rows: u16,
    cols: u16,
    terminal: State<'_, Terminal>,
    shared: State<'_, shared_ssh::SharedState>,
) -> Result<(), String> {
    validate_id(&id)?;
    let size = terminal_size(rows, cols)?;
    if let Some(entry) = shared.entry(&id)? {
        return entry.resize(size).await;
    }
    let slot = terminal.0.lock().map_err(|e| e.to_string())?;
    if let Some(s) = slot.get(&id) {
        let current = s.master.get_size().map_err(|e| e.to_string())?;
        if current.rows == rows && current.cols == cols {
            return Ok(());
        }
        s.master.resize(size).map_err(|e| e.to_string())?;
    }
    Ok(())
}
fn terminal_size(rows: u16, cols: u16) -> Result<PtySize, String> {
    if rows == 0 || cols == 0 || rows > 1000 || cols > 1000 {
        return Err("Kích thước không hợp lệ".into());
    }
    Ok(PtySize {
        rows,
        cols,
        pixel_width: 0,
        pixel_height: 0,
    })
}
#[cfg(feature = "native-smoke")]
#[tauri::command]
fn smoke_pty_size(id: String, terminal: State<Terminal>) -> Result<(u16, u16), String> {
    let slot = terminal.0.lock().map_err(|e| e.to_string())?;
    let size = slot
        .get(&id)
        .ok_or("Pane đã đóng")?
        .master
        .get_size()
        .map_err(|e| e.to_string())?;
    Ok((size.rows, size.cols))
}
#[tauri::command]
fn close_terminal(
    id: String,
    terminal: State<Terminal>,
    sftp: State<sftp::SftpState>,
    shared: State<shared_ssh::SharedState>,
) -> Result<(), String> {
    validate_id(&id)?;
    sftp.close(&id);
    shared.close(&id)?;
    let mut slot = terminal.0.lock().map_err(|e| e.to_string())?;
    if let Some(s) = slot.get_mut(&id) {
        if s.child.try_wait().map_err(|e| e.to_string())?.is_none() {
            s.child.kill().map_err(|e| e.to_string())?;
        }
    }
    slot.remove(&id);
    Ok(())
}
fn validate_id(id: &str) -> Result<(), String> {
    if id.is_empty() || id.len() > 64 || !id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
    {
        return Err("Session ID không hợp lệ".into());
    }
    Ok(())
}
#[tauri::command]
async fn terminal_log_file(
    id: String,
    text: String,
    terminal: State<'_, Terminal>,
    store: State<'_, vault::Store>,
    shared: State<'_, shared_ssh::SharedState>,
) -> Result<bool, String> {
    validate_id(&id)?;
    if text.len() > 4 * 1024 * 1024 {
        return Err("Log quá 4 MiB".into());
    }
    let text = zeroize::Zeroizing::new(text);
    if store.0.lock().map_err(|e| e.to_string())?.key.is_none() {
        return Err("Kho đang khóa".into());
    }
    let owner = terminal_lifetime(&id, &terminal, &shared)?;
    let Some(file) = rfd::AsyncFileDialog::new()
        .set_title("Lưu log terminal không mã hóa")
        .set_file_name("Teminal-session.log")
        .save_file()
        .await
    else {
        return Ok(false);
    };
    save_terminal_log(&id, &owner, &text, file.path(), &terminal, &store, &shared)?;
    Ok(true)
}
fn terminal_lifetime(
    id: &str,
    terminal: &Terminal,
    shared: &shared_ssh::SharedState,
) -> Result<Arc<()>, String> {
    if let Some(session) = terminal.0.lock().map_err(|e| e.to_string())?.get(id) {
        return Ok(session.lifetime.clone());
    }
    shared
        .entry(id)?
        .filter(|entry| entry.running())
        .map(|entry| entry.lifetime())
        .ok_or("Phiên đã đóng".into())
}
fn save_terminal_log(
    id: &str,
    owner: &Arc<()>,
    text: &str,
    path: &std::path::Path,
    terminal: &Terminal,
    store: &vault::Store,
    shared: &shared_ssh::SharedState,
) -> Result<(), String> {
    let vault = store.0.lock().map_err(|e| e.to_string())?;
    if vault.key.is_none() {
        return Err("Kho đang khóa".into());
    }
    if !Arc::ptr_eq(owner, &terminal_lifetime(id, terminal, shared)?) {
        return Err("Phiên đã đổi trong khi chọn file log".into());
    }
    vault::write_export(path, text.as_bytes(), &vault.path)
}
fn tmux_options(cmd: &mut CommandBuilder, name: &str) -> Result<(), String> {
    validate_id(name).map_err(|_| "Tên tmux cần 1–64 ký tự ASCII: chữ, số hoặc dấu -")?;
    #[cfg(windows)]
    if std::env::var_os("SSH_TERM_CONHOST_PARSER").is_none() {
        // Avoid Win32 OpenSSH/ConPTY DA replies leaking into the tmux shell.
        cmd.env("SSH_TERM_CONHOST_PARSER", "0");
    }
    let host = cmd.get_argv_mut().pop().ok_or("Thiếu host SSH")?;
    cmd.arg("-tt");
    cmd.arg(host);
    cmd.arg(format!("tmux new-session -A -s Teminal-{name}"));
    Ok(())
}
fn validate_jump(jump: &str) -> Result<(), String> {
    let hops: Vec<_> = jump.split(',').collect();
    if jump.len() > 512
        || hops.len() > 2
        || hops.iter().any(|hop| {
            hop.is_empty()
                || hop.starts_with('-')
                || !hop
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"._-@:[]".contains(&c))
        })
    {
        return Err("Jump host cần một hoặc hai hop hợp lệ, phân cách bằng dấu phẩy".into());
    }
    Ok(())
}
/// Applies the saved profile's keepalive/connect timeout. OpenSSH keeps the first
/// value it sees, so the default keepalive argument is rewritten in place and the
/// timeout is inserted before the destination. Reconnects keep their own short
/// timeout so the retry budget stays bounded.
fn profile_timing(
    cmd: &mut CommandBuilder,
    profile: &serde_json::Value,
    reconnect: bool,
) -> Result<(), String> {
    if let Some(interval) = profile["keepaliveInterval"].as_u64() {
        if interval > 3600 {
            return Err("Keepalive không hợp lệ".into());
        }
        let argv = cmd.get_argv_mut();
        let slot = argv
            .iter_mut()
            .find(|arg| {
                arg.to_str()
                    .is_some_and(|a| a.starts_with("ServerAliveInterval="))
            })
            .ok_or("Thiếu tùy chọn keepalive")?;
        *slot = format!("ServerAliveInterval={interval}").into();
    }
    if let Some(timeout) = profile["connectTimeout"].as_u64().filter(|t| *t > 0) {
        if timeout > 300 {
            return Err("Timeout kết nối không hợp lệ".into());
        }
        if !reconnect {
            let host = cmd.get_argv_mut().pop().ok_or("Thiếu host")?;
            cmd.args(["-o", &format!("ConnectTimeout={timeout}")]);
            cmd.arg(host);
        }
    }
    Ok(())
}
fn ssh_options(
    cmd: &mut CommandBuilder,
    key: Option<&str>,
    jump: Option<&str>,
) -> Result<(), String> {
    if let Some(key) = key.filter(|s| !s.is_empty()) {
        if key.len() > 4096
            || key.contains(['\0', '\n', '\r'])
            || !std::path::Path::new(key).is_file()
        {
            return Err("Private key không tồn tại hoặc đường dẫn không hợp lệ".into());
        }
        // OpenSSH parses options after the destination too; insert before it explicitly.
        let host = cmd.get_argv().last().ok_or("Thiếu host")?.clone();
        let len = cmd.get_argv().len();
        cmd.get_argv_mut().truncate(len - 1);
        cmd.args(["-i", key]);
        cmd.arg(host);
    }
    if let Some(jump) = jump.filter(|s| !s.is_empty()) {
        validate_jump(jump)?;
        let host = cmd.get_argv().last().ok_or("Thiếu host")?.clone();
        let len = cmd.get_argv().len();
        cmd.get_argv_mut().truncate(len - 1);
        cmd.args(["-J", jump]);
        cmd.arg(host);
    }
    Ok(())
}
#[tauri::command]
fn terminal_running(
    id: String,
    terminal: State<Terminal>,
    sftp: State<sftp::SftpState>,
    shared: State<shared_ssh::SharedState>,
) -> Result<bool, String> {
    validate_id(&id)?;
    if let Some(entry) = shared.entry(&id)? {
        if !entry.running() {
            sftp.close(&id);
        }
        return Ok(entry.running());
    }
    let mut sessions = terminal.0.lock().map_err(|e| e.to_string())?;
    match sessions.get_mut(&id) {
        Some(session) => {
            let running = session
                .child
                .try_wait()
                .map_err(|e| e.to_string())?
                .is_none();
            if !running {
                session._askpass = None;
                sftp.close(&id);
            }
            Ok(running)
        }
        None => Ok(false),
    }
}
#[tauri::command]
fn terminal_retryable(
    id: String,
    terminal: State<Terminal>,
    shared: State<shared_ssh::SharedState>,
) -> Result<bool, String> {
    validate_id(&id)?;
    if let Some(entry) = shared.entry(&id)? {
        return Ok(entry.retryable());
    }
    let mut sessions = terminal.0.lock().map_err(|e| e.to_string())?;
    let Some(session) = sessions.get_mut(&id) else {
        return Ok(false);
    };
    Ok(session
        .child
        .try_wait()
        .map_err(|e| e.to_string())?
        .is_some_and(|exit| exit.exit_code() == 255))
}
fn main() {
    if askpass::run_helper() {
        return;
    }
    let context = tauri::generate_context!();
    let builder = tauri::Builder::default();
    #[cfg(feature = "native-smoke")]
    let (context, smoke_state) = match smoke::prepare(context) {
        Ok(value) => value,
        Err(error) => {
            eprintln!("smoke setup: {error}");
            std::process::exit(1);
        }
    };
    #[cfg(feature = "native-smoke")]
    let builder = builder.manage(smoke_state).on_page_load(smoke::page_load);
    if let Err(e) = builder
        .manage(Terminal::default())
        .manage(sftp::SftpState::default())
        .manage(shared_ssh::SharedState::default())
        .manage(desktop::Clipboard::default())
        .setup(|app| {
            #[cfg(feature = "native-smoke")]
            let vault_path = app.state::<smoke::Smoke>().profile.join("vault.enc");
            #[cfg(not(feature = "native-smoke"))]
            let vault_path = app.path().app_data_dir()?.join("vault.enc");
            app.manage(diagnostics::Diagnostics::new(
                vault_path.with_file_name("diagnostics-rust.jsonl"),
            ));
            app.manage(vault::Store(Mutex::new(vault::Vault::new(vault_path))));
            #[cfg(feature = "native-smoke")]
            smoke::start_watchdog(app);
            let handle = app.handle().clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(std::time::Duration::from_secs(1));
                let store = handle.state::<vault::Store>();
                if let Ok(mut v) = store.0.lock() {
                    if v.expired(std::time::Instant::now()) {
                        v.key = None;
                        handle.state::<sftp::SftpState>().clear();
                        handle.state::<shared_ssh::SharedState>().clear();
                        handle.state::<desktop::Clipboard>().clear_owned();
                        handle.state::<diagnostics::Diagnostics>().disable();
                        if let Ok(mut sessions) = handle.state::<Terminal>().0.lock() {
                            sessions.clear();
                        }
                        let _ = handle.emit("vault-locked", ());
                    }
                };
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            open_terminal,
            shared_ssh::open_shared_terminal,
            desktop::clipboard_read,
            desktop::clipboard_write,
            desktop::open_external,
            #[cfg(feature = "native-smoke")]
            desktop::smoke_clipboard_check,
            #[cfg(feature = "native-smoke")]
            smoke::smoke_ux_report,
            #[cfg(feature = "native-smoke")]
            smoke::smoke_privacy_error,
            #[cfg(feature = "native-smoke")]
            smoke::smoke_elapsed,
            #[cfg(feature = "native-smoke")]
            smoke::smoke_log_export,
            #[cfg(feature = "native-smoke")]
            smoke::smoke_diagnostics_check,
            tmux::tmux_sessions,
            tmux::tmux_terminate,
            write_terminal,
            resize_terminal,
            close_terminal,
            terminal_running,
            terminal_retryable,
            terminal_log_file,
            metrics::server_metrics,
            metrics::metrics_cancel,
            diagnostics::diagnostics_set,
            diagnostics::diagnostics_event,
            diagnostics::diagnostics_read,
            vault::vault_unlock,
            vault::vault_status,
            vault::vault_create,
            vault::vault_load,
            vault::vault_save,
            vault::vault_credentials,
            vault::vault_duplicate,
            vault::vault_mark_used,
            vault::settings_load,
            vault::settings_save,
            ssh_config::ssh_config_preview,
            host_keys::host_keys,
            host_keys::host_key_forget,
            vault::snippets_load,
            vault::snippets_save,
            vault::vault_change_password,
            vault::vault_backup,
            vault::vault_backup_file,
            vault::vault_restore_file,
            vault::vault_restore,
            vault::vault_activity,
            vault::vault_idle,
            sftp::sftp_connect,
            sftp::sftp_list,
            sftp::sftp_change,
            sftp::sftp_disconnect,
            sftp_transfer::sftp_upload,
            sftp_transfer::sftp_download,
            sftp_transfer::sftp_cancel,
            vault_lock,
            #[cfg(feature = "native-smoke")]
            smoke::smoke_result,
            #[cfg(feature = "native-smoke")]
            smoke_pty_size,
            #[cfg(feature = "native-smoke")]
            smoke::smoke_expire,
            #[cfg(feature = "native-smoke")]
            smoke::smoke_ssh_state,
            #[cfg(feature = "native-smoke")]
            smoke::smoke_shared_state,
            #[cfg(feature = "native-smoke")]
            smoke::smoke_workspace_report,
            #[cfg(feature = "native-smoke")]
            smoke::smoke_free_port,
            #[cfg(feature = "native-smoke")]
            smoke::smoke_tcp_echo
        ])
        .run(context)
    {
        eprintln!("{e}");
        std::process::exit(1);
    }
}
#[tauri::command]
fn vault_lock(
    store: State<vault::Store>,
    terminal: State<Terminal>,
    sftp: State<sftp::SftpState>,
    shared: State<shared_ssh::SharedState>,
    clipboard: State<desktop::Clipboard>,
    diagnostics: State<diagnostics::Diagnostics>,
) -> Result<(), String> {
    let mut v = store.0.lock().map_err(|e| e.to_string())?;
    v.key = None;
    sftp.clear();
    shared.clear();
    clipboard.clear_owned();
    diagnostics.disable();
    terminal.0.lock().map_err(|e| e.to_string())?.clear();
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn profile_timing_overrides_defaults_before_destination() -> Result<(), String> {
        let args = |cmd: &CommandBuilder| {
            cmd.get_argv()
                .iter()
                .map(|a| a.to_string_lossy().into_owned())
                .collect::<Vec<_>>()
        };
        let mut cmd = command("example.test", "alice", 22)?;
        profile_timing(
            &mut cmd,
            &serde_json::json!({"connectTimeout":20,"keepaliveInterval":0}),
            false,
        )?;
        let argv = args(&cmd);
        assert!(argv.contains(&"ServerAliveInterval=0".into()));
        assert!(!argv.contains(&"ServerAliveInterval=15".into()));
        assert_eq!(argv[argv.len() - 2], "ConnectTimeout=20");
        assert_eq!(argv.last().map(String::as_str), Some("example.test"));
        let mut retry = command("example.test", "alice", 22)?;
        profile_timing(&mut retry, &serde_json::json!({"connectTimeout":20}), true)?;
        assert!(!args(&retry).iter().any(|a| a.starts_with("ConnectTimeout")));
        assert!(args(&retry).contains(&"ServerAliveInterval=15".into()));
        let mut untouched = command("example.test", "alice", 22)?;
        let before = args(&untouched);
        profile_timing(
            &mut untouched,
            &serde_json::json!({"connectTimeout":0}),
            false,
        )?;
        assert_eq!(before, args(&untouched));
        assert!(profile_timing(
            &mut untouched,
            &serde_json::json!({"keepaliveInterval":9999}),
            false
        )
        .is_err());
        Ok(())
    }
    #[test]
    fn startup_is_remote_after_auth_and_directory_is_literal() -> Result<(), String> {
        let mut cmd = command("example.test", "alice", 22)?;
        startup_options(&mut cmd, "printf 'hello'", "/srv/a'b;touch ignored", false)?;
        let args = cmd.get_argv();
        assert_eq!(args[args.len() - 2], "example.test");
        assert_eq!(args.last().unwrap().to_string_lossy(),format!("sh -lc {}",shell_quote("cd -- '/srv/a'\\''b;touch ignored' || exit; printf 'hello'\nexec \"${SHELL:-/bin/sh}\" -l")));
        let mut tmux = command("example.test", "alice", 22)?;
        tmux_options(&mut tmux, "work-1")?;
        startup_options(&mut tmux, "printf hello", "", true)?;
        assert!(tmux
            .get_argv()
            .last()
            .unwrap()
            .to_string_lossy()
            .starts_with("tmux new-session -A -s Teminal-work-1 'printf hello"));
        for bad in ["echo \0bad", "echo \u{1b}bad"] {
            assert!(
                startup_options(&mut command("example.test", "alice", 22)?, bad, "", false)
                    .is_err()
            );
        }
        Ok(())
    }
    #[test]
    fn terminal_dimensions_are_bounded() {
        assert_eq!(terminal_size(30, 100).unwrap().cols, 100);
        for (rows, cols) in [(0, 80), (24, 0), (1001, 80), (24, 1001)] {
            assert!(terminal_size(rows, cols).is_err());
        }
        assert!(terminal_size(1000, 1000).is_ok());
    }
    #[test]
    fn program_lookup_uses_existing_absolute_paths() -> Result<(), Box<dyn std::error::Error>> {
        let dir = tempfile::tempdir()?;
        let executable = dir.path().join("pwsh.exe");
        std::fs::write(&executable, b"fixture")?;
        let paths = std::env::join_paths([dir.path()])?;
        assert_eq!(find_program(Some(&paths), "pwsh.exe"), Some(executable));
        assert!(find_program(Some(&paths), "absent.exe").is_none());
        assert!(find_program(None, "pwsh.exe").is_none());
        Ok(())
    }
    #[cfg(windows)]
    #[test]
    fn child_environment_matches_process() -> Result<(), String> {
        for host in ["", "localhost"] {
            let cmd = command(host, "", 22)?;
            for (key, value) in std::env::vars_os() {
                if key.eq_ignore_ascii_case(std::ffi::OsStr::new("TERM")) {
                    continue;
                }
                assert!(
                    cmd.get_env(&key) == Some(value.as_os_str()),
                    "child environment must preserve process values"
                );
            }
            assert!(cmd.get_env("TERM") == Some(std::ffi::OsStr::new("xterm-256color")));
        }
        Ok(())
    }
    #[test]
    fn reject_ssh_options() {
        assert!(command("-oProxyCommand=bad", "root", 22).is_err());
        assert!(command("localhost", "-bad", 22).is_err());
        assert!(command("::1", "root", 22).is_ok());
        assert!(command("localhost", "", 0).is_err());
        assert!(command("", "", 22).is_ok());
    }
    #[test]
    fn tmux_arguments_are_literal_and_after_ssh_options() {
        let mut cmd = command("target", "alice", 2222).unwrap();
        ssh_options(&mut cmd, None, Some("jump")).unwrap();
        tmux_options(&mut cmd, "work-123").unwrap();
        #[cfg(windows)]
        assert_eq!(
            cmd.get_env("SSH_TERM_CONHOST_PARSER"),
            Some(
                std::env::var_os("SSH_TERM_CONHOST_PARSER")
                    .unwrap_or_else(|| "0".into())
                    .as_os_str()
            )
        );
        let args = cmd.get_argv();
        assert_eq!(args[args.len() - 3], "-tt");
        assert_eq!(args[args.len() - 2], "target");
        assert_eq!(
            args.last().unwrap(),
            "tmux new-session -A -s Teminal-work-123"
        );
        for invalid in ["", "a;b", "$(id)", "a b", "a.b", "é", &"a".repeat(65)] {
            assert!(tmux_options(&mut command("target", "", 22).unwrap(), invalid).is_err());
        }
    }
    #[test]
    fn validate_session_ids() {
        assert!(validate_id("abc-123").is_ok());
        for id in ["", "../file", "a b", "a\n", &"a".repeat(65)] {
            assert!(validate_id(id).is_err());
        }
    }
    #[test]
    fn ssh_key_and_jump_options() {
        let mut cmd = command("target", "root", 22).unwrap();
        assert!(ssh_options(&mut cmd, None, Some("alice@bastion:2222")).is_ok());
        assert_eq!(cmd.get_argv().last().unwrap(), "target");
        for jump in ["-oProxyCommand=bad", "host;bad", "host\n", "host bad"] {
            assert!(ssh_options(&mut cmd, None, Some(jump)).is_err());
        }
        assert!(ssh_options(&mut cmd, Some("/missing/private/key"), None).is_err());
        assert!(validate_jump("alice@first:2222,bob@second:22").is_ok());
        for jump in ["first,", ",second", "first,,second", "first,-bad", "a,b,c"] {
            assert!(validate_jump(jump).is_err());
        }
    }
    #[test]
    fn local_pty_roundtrip() -> Result<(), Box<dyn std::error::Error>> {
        let pair = native_pty_system().openpty(PtySize {
            rows: 24,
            cols: 80,
            pixel_width: 0,
            pixel_height: 0,
        })?;
        let mut reader = pair.master.try_clone_reader()?;
        let mut writer = pair.master.take_writer()?;
        let mut cmd = command("", "", 22)?;
        if cfg!(windows) {
            cmd.args([
                "-NoProfile",
                "-Command",
                "[Console]::WriteLine('PTY_ROUNDTRIP_OK')",
            ]);
        } else {
            cmd.args(["-c", "printf PTY_ROUNDTRIP_OK"]);
        }
        let mut child = pair.slave.spawn_command(cmd)?;
        drop(pair.slave);
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let mut text = Vec::new();
            let mut bytes = [0; 1024];
            while let Ok(n) = reader.read(&mut bytes) {
                if n == 0 {
                    break;
                }
                text.extend_from_slice(&bytes[..n]);
                if bytes[..n].windows(4).any(|w| w == b"\x1b[6n") {
                    let _ = writer.write_all(b"\x1b[1;1R");
                }
                if String::from_utf8_lossy(&text).contains("PTY_ROUNDTRIP_OK") {
                    break;
                }
            }
            let _ = tx.send(text);
        });
        let result = rx.recv_timeout(std::time::Duration::from_secs(20));
        let _ = child.kill();
        let text = result?;
        assert!(String::from_utf8_lossy(&text).contains("PTY_ROUNDTRIP_OK"));
        Ok(())
    }
}
