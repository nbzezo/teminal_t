// Compiled only for the isolated native integration test, never normal builds.
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::Manager;

fn manual_sftp() -> bool {
    std::env::var("TEMINAL_MANUAL_SFTP").as_deref() == Ok("1")
}
fn manual_workspace() -> bool {
    std::env::var("TEMINAL_MANUAL_WORKSPACE").as_deref() == Ok("1")
}
fn manual_ux() -> bool {
    std::env::var("TEMINAL_MANUAL_R08").as_deref() == Ok("1")
}

pub struct Smoke {
    prepared_at: std::time::Instant,
    _data: Option<tempfile::TempDir>,
    pub profile: std::path::PathBuf,
    automatic_profile: bool,
    report: std::path::PathBuf,
    nonce: String,
    started: AtomicBool,
    finished: AtomicBool,
}
pub fn prepare(
    mut context: tauri::Context<tauri::Wry>,
) -> Result<(tauri::Context<tauri::Wry>, Smoke), Box<dyn std::error::Error>> {
    let automatic_profile = !manual_sftp() && !manual_workspace() && !manual_ux();
    let data = if automatic_profile || manual_workspace() {
        None
    } else {
        Some(tempfile::tempdir()?)
    };
    if std::env::var("TEMINAL_TEST_R08_ONLY").as_deref() == Ok("1") {
        context.config_mut().identifier = "com.local.teminal-rust.r08-ux".into();
    }
    let artifacts = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .ok_or("missing project directory")?
        .join("test-artifacts");
    std::fs::create_dir_all(&artifacts)?;
    let profile = if manual_workspace() {
        context.config_mut().identifier = "com.local.teminal-rust.r06-workspace".into();
        let profile = std::path::PathBuf::from(
            std::env::var_os("TEMINAL_WORKSPACE_PROFILE").ok_or("missing workspace profile")?,
        )
        .canonicalize()?;
        if !profile.starts_with(artifacts.canonicalize()?) {
            return Err("workspace profile must be inside test-artifacts".into());
        }
        profile
    } else if automatic_profile {
        let profile = std::path::PathBuf::from(
            std::env::var_os("TEMINAL_SMOKE_PROFILE").ok_or("missing automatic profile")?,
        );
        if std::fs::symlink_metadata(&profile)?
            .file_type()
            .is_symlink()
        {
            return Err("automatic profile cannot be a symlink".into());
        }
        let profile = profile.canonicalize()?;
        if profile.parent() != Some(std::env::temp_dir().canonicalize()?.as_path())
            || !profile
                .file_name()
                .is_some_and(|name| name.to_string_lossy().starts_with(".tmpTeminal"))
        {
            return Err("automatic profile outside temporary root".into());
        }
        profile
    } else {
        data.as_ref()
            .ok_or("missing manual profile")?
            .path()
            .to_path_buf()
    };
    context.config_mut().app.app_directories_override = Some(
        tauri::utils::config::AppDirectoriesOverride::Root(profile.clone()),
    );
    let report = artifacts.join(if manual_ux() {
        "r08-manual-app.json"
    } else if manual_workspace() {
        "r06-workspace-app.json"
    } else if manual_sftp() {
        "r05-manual-app.json"
    } else {
        "tauri-smoke.json"
    });
    let nonce = std::env::var("TEMINAL_SMOKE_NONCE")?;
    if nonce.is_empty()
        || nonce.len() > 64
        || !nonce
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-')
    {
        return Err("invalid smoke nonce".into());
    }
    if automatic_profile
        && std::fs::read_to_string(profile.join(".teminal-native-smoke-profile"))? != nonce
    {
        return Err("automatic profile nonce mismatch".into());
    }
    std::fs::write(
        &report,
        serde_json::to_vec_pretty(
            &serde_json::json!({"status":"starting", "nonce":nonce, "runtime":"tauri", "manualSftp":manual_sftp(), "manualWorkspace":manual_workspace(), "data":profile,"profile":profile,"automaticProfile":automatic_profile}),
        )?,
    )?;
    for window in &mut context.config_mut().app.windows {
        window.visible = manual_sftp()
            || manual_workspace()
            || manual_ux()
            || std::env::var("TEMINAL_TEST_R10_ONLY").as_deref() == Ok("1")
            || std::env::var("TEMINAL_TEST_R09_ONLY").as_deref() == Ok("1");
        if manual_ux() {
            window.title = "R08 - isolated Telex test".into();
        }
        if manual_workspace() {
            window.title = "R06 - isolated workspace test".into();
        }
        if manual_sftp() {
            window.title = "R05 - isolated SFTP picker test".into();
        }
        window.data_directory = Some(profile.join("webview"));
    }
    Ok((
        context,
        Smoke {
            prepared_at: std::time::Instant::now(),
            _data: data,
            profile,
            automatic_profile,
            report,
            nonce,
            started: AtomicBool::new(false),
            finished: AtomicBool::new(false),
        },
    ))
}
impl Smoke {
    fn finish(&self, report: serde_json::Value) -> Result<bool, String> {
        if self.finished.swap(true, Ordering::SeqCst) {
            return Ok(false);
        }
        let passed = report["ok"].as_bool() == Some(true);
        let value = serde_json::json!({"status":if passed {"passed"} else {"failed"}, "nonce":self.nonce, "runtime":"tauri", "details":report,"profile":self.profile,"automaticProfile":self.automatic_profile});
        std::fs::write(
            &self.report,
            serde_json::to_vec_pretty(&value).map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())?;
        Ok(passed)
    }
}
pub fn start_watchdog(app: &tauri::App) {
    let handle = app.handle().clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(
            if manual_sftp() || manual_workspace() || manual_ux() {
                1800
            } else {
                120
            },
        ));
        let smoke = handle.state::<Smoke>();
        if !smoke.finished.load(Ordering::SeqCst) {
            let _ = smoke.finish(serde_json::json!({"ok":false,"error":"native smoke timed out"}));
            handle.exit(1);
        }
    });
}
pub fn page_load(webview: &tauri::Webview, payload: &tauri::webview::PageLoadPayload<'_>) {
    if manual_sftp() {
        return;
    }
    if !matches!(payload.event(), tauri::webview::PageLoadEvent::Finished)
        || !(payload.url().path() == "/" || payload.url().path().ends_with("index.html"))
    {
        return;
    }
    let smoke = webview.state::<Smoke>();
    if smoke.started.swap(true, Ordering::SeqCst) {
        return;
    }
    if manual_workspace() {
        let script = format!(
            "window.__R06_STAGE = {};\n{}\n{}",
            serde_json::json!(
                std::env::var("TEMINAL_WORKSPACE_STAGE").unwrap_or_else(|_| "initial".into())
            ),
            include_str!("../../test/ui-dom.js"),
            include_str!("../../test/r06-workspace.js")
        );
        if let Err(error) = webview.eval(&script) {
            let _ = smoke.finish(serde_json::json!({"ok":false,"error":error.to_string()}));
            webview.app_handle().exit(1);
        }
        return;
    }
    let fixture = match (
        std::env::var("TEMINAL_TEST_SSH_PORT"),
        std::env::var("TEMINAL_TEST_SSH_KEY"),
    ) {
        (Ok(port), Ok(key)) => {
            serde_json::json!({"port":port, "key":key, "jumpPort":std::env::var("TEMINAL_TEST_JUMP_PORT").ok(), "jumpPort2":std::env::var("TEMINAL_TEST_JUMP_PORT2").ok(), "jumpKey":std::env::var("TEMINAL_TEST_JUMP_KEY").ok(), "jumpKey2":std::env::var("TEMINAL_TEST_JUMP_KEY2").ok(), "fingerprint":std::env::var("TEMINAL_TEST_HOST_FINGERPRINT").ok(), "encryptedKey":std::env::var("TEMINAL_TEST_ENCRYPTED_KEY").ok(), "echoPort":std::env::var("TEMINAL_TEST_ECHO_PORT").ok(), "tmux":std::env::var("TEMINAL_TEST_TMUX").as_deref() == Ok("1")})
        }
        _ => serde_json::Value::Null,
    };
    let script = format!(
        "window.__TEMINAL_TEST_SSH = {}; window.__R08_MANUAL = {};\n{}\n{}",
        fixture,
        manual_ux(),
        include_str!("../../test/ui-dom.js"),
        if std::env::var("TEMINAL_TEST_F30_ONLY").as_deref() == Ok("1") {
            include_str!("../../test/f30-tunnels.js")
        } else if std::env::var("TEMINAL_TEST_R10_ONLY").as_deref() == Ok("1") {
            include_str!("../../test/r10-validation.js")
        } else if std::env::var("TEMINAL_TEST_R09_ONLY").as_deref() == Ok("1") {
            include_str!("../../test/r09-session-tools.js")
        } else if std::env::var("TEMINAL_TEST_R08_ONLY").as_deref() == Ok("1") {
            include_str!("../../test/r08-ux.js")
        } else if std::env::var("TEMINAL_TEST_R07_OPENSSH_ONLY").as_deref() == Ok("1") {
            include_str!("../../test/r07-openssh.js")
        } else if std::env::var("TEMINAL_TEST_R07_ONLY").as_deref() == Ok("1") {
            include_str!("../../test/r07-tmux.js")
        } else {
            include_str!("../../test/tauri-smoke.js")
        }
    );
    if let Err(error) = webview.eval(&script) {
        let _ = smoke.finish(serde_json::json!({"ok":false,"error":error.to_string()}));
        webview.app_handle().exit(1);
    }
}
#[tauri::command]
pub fn smoke_elapsed(app: tauri::AppHandle) -> u64 {
    app.state::<Smoke>().prepared_at.elapsed().as_millis() as u64
}
#[tauri::command]
pub async fn smoke_log_export(
    id: String,
    text: String,
    captured: tauri::ipc::Channel<bool>,
    terminal: tauri::State<'_, crate::Terminal>,
    store: tauri::State<'_, crate::vault::Store>,
    shared: tauri::State<'_, crate::shared_ssh::SharedState>,
    app: tauri::AppHandle,
) -> Result<String, String> {
    crate::validate_id(&id)?;
    let text = zeroize::Zeroizing::new(text);
    let owner = crate::terminal_lifetime(&id, &terminal, &shared)?;
    captured.send(true).map_err(|e| e.to_string())?;
    tokio::time::sleep(std::time::Duration::from_millis(500)).await;
    let path = app.state::<Smoke>().profile.join("r10-session.log");
    crate::save_terminal_log(&id, &owner, &text, &path, &terminal, &store, &shared)?;
    std::fs::read_to_string(path).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn smoke_privacy_error(password: String) -> Result<(), String> {
    Err(format!(
        "password={password}; token=R09-native-token; C:\\Users\\fixture-private\\.ssh\\id_private"
    ))
}
#[tauri::command]
pub fn smoke_diagnostics_check(
    secrets: Vec<String>,
    app: tauri::AppHandle,
) -> Result<serde_json::Value, String> {
    use std::io::Read;
    if secrets.len() > 16 || secrets.iter().any(|value| value.len() > 4096) {
        return Err("Test secret list quá lớn".into());
    }
    let smoke = app.state::<Smoke>();
    let mut files = Vec::new();
    let mut records = 0;
    for name in ["diagnostics-rust.jsonl", "diagnostics-rust.jsonl.1"] {
        let path = smoke.profile.join(name);
        if !path.exists() {
            continue;
        }
        let mut bytes = Vec::new();
        std::fs::File::open(&path)
            .map_err(|e| e.to_string())?
            .take(1024 * 1024 + 1)
            .read_to_end(&mut bytes)
            .map_err(|e| e.to_string())?;
        if bytes.len() > 1024 * 1024 {
            return Err("Diagnostic file vượt1 MiB".into());
        }
        let text = std::str::from_utf8(&bytes).map_err(|e| e.to_string())?;
        for line in text.lines() {
            let _: crate::diagnostics::Record =
                serde_json::from_str(line).map_err(|_| "Diagnostic contains non-schema data")?;
            records += 1;
        }
        if secrets
            .iter()
            .filter(|secret| !secret.is_empty())
            .any(|secret| text.contains(secret))
        {
            return Err("Secret found in diagnostic file".into());
        }
        files.push(serde_json::json!({"name":name,"bytes":bytes.len()}));
    }
    Ok(serde_json::json!({"files":files,"records":records,"secretsAbsent":true,"schemaOnly":true}))
}
#[tauri::command]
pub fn smoke_ux_report(report: serde_json::Value, app: tauri::AppHandle) -> Result<(), String> {
    if !manual_ux() {
        return Err("Manual R08 only".into());
    }
    if serde_json::to_vec(&report)
        .map_err(|e| e.to_string())?
        .len()
        > 65536
    {
        return Err("R08 report quá lớn".into());
    }
    let smoke = app.state::<Smoke>();
    std::fs::write(
        smoke
            .report
            .parent()
            .ok_or("Thiếu report path")?
            .join("r08-manual-observer.json"),
        serde_json::to_vec_pretty(
            &serde_json::json!({"nonce":smoke.nonce,"data":smoke.profile,"report":report}),
        )
        .map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())
}
#[tauri::command]
pub fn smoke_result(mut report: serde_json::Value, app: tauri::AppHandle) -> Result<(), String> {
    if serde_json::to_vec(&report)
        .map_err(|e| e.to_string())?
        .len()
        > 65536
    {
        return Err("smoke report too large".into());
    }
    report["localShell"] = serde_json::json!(std::path::Path::new(&crate::local_shell())
        .file_name()
        .map(|name| name.to_string_lossy().into_owned()));
    let passed = app.state::<Smoke>().finish(report)?;
    app.exit(if passed { 0 } else { 1 });
    Ok(())
}
#[tauri::command]
pub fn smoke_expire(store: tauri::State<crate::vault::Store>) -> Result<(), String> {
    let mut vault = store.0.lock().map_err(|e| e.to_string())?;
    vault.last_activity = std::time::Instant::now()
        .checked_sub(std::time::Duration::from_secs(vault.idle_minutes * 60 + 1))
        .ok_or("monotonic clock too new")?;
    Ok(())
}
#[tauri::command]
pub fn smoke_ssh_state() -> Result<serde_json::Value, String> {
    use std::io::Read;
    let path = std::env::var_os("TEMINAL_TEST_SSH_STATE").ok_or("missing SSH fixture state")?;
    let mut bytes = Vec::new();
    std::fs::File::open(path)
        .map_err(|e| e.to_string())?
        .take(65537)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() > 65536 {
        return Err("SSH fixture state too large".into());
    }
    let text = std::str::from_utf8(&bytes).map_err(|e| e.to_string())?;
    let complete = text
        .rsplit_once('\n')
        .map(|(lines, _)| lines)
        .ok_or("incomplete SSH state")?;
    serde_json::from_str(complete.lines().last().ok_or("empty SSH state")?)
        .map_err(|e| e.to_string())
}
#[tauri::command]
pub fn smoke_workspace_report(
    report: serde_json::Value,
    app: tauri::AppHandle,
) -> Result<(), String> {
    if !manual_workspace() {
        return Err("not a manual workspace run".into());
    }
    let bytes = serde_json::to_vec_pretty(&report).map_err(|e| e.to_string())?;
    if bytes.len() > 65536 {
        return Err("workspace report too large".into());
    }
    let path = app
        .state::<Smoke>()
        .profile
        .parent()
        .ok_or("missing profile parent")?
        .join("observer.json");
    let temporary = path.with_extension("tmp");
    std::fs::write(&temporary, bytes).map_err(|e| e.to_string())?;
    std::fs::rename(temporary, path).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn smoke_shared_state() -> Result<serde_json::Value, String> {
    use std::io::{Read, Seek, SeekFrom};
    let path =
        std::env::var_os("TEMINAL_TEST_SHARED_STATE").ok_or("missing shared SSH fixture state")?;
    let mut file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let length = file.metadata().map_err(|e| e.to_string())?.len().min(65536);
    file.seek(SeekFrom::End(-(length as i64)))
        .map_err(|e| e.to_string())?;
    let mut bytes = Vec::new();
    file.take(65536)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    let text = std::str::from_utf8(&bytes).map_err(|e| e.to_string())?;
    let complete = text
        .rsplit_once('\n')
        .map(|(lines, _)| lines)
        .ok_or("incomplete shared SSH state")?;
    serde_json::from_str(complete.lines().last().ok_or("empty shared SSH state")?)
        .map_err(|e| e.to_string())
}
#[tauri::command]
pub fn smoke_free_port() -> Result<u16, String> {
    std::net::TcpListener::bind(("127.0.0.1", 0))
        .and_then(|listener| listener.local_addr())
        .map(|address| address.port())
        .map_err(|e| e.to_string())
}
#[tauri::command]
pub fn smoke_tcp_echo(port: u16, socks_target: Option<u16>) -> Result<String, String> {
    use std::io::{Read, Write};
    let run = || -> std::io::Result<String> {
        let address = std::net::SocketAddr::from(([127, 0, 0, 1], port));
        let mut socket =
            std::net::TcpStream::connect_timeout(&address, std::time::Duration::from_secs(1))?;
        socket.set_read_timeout(Some(std::time::Duration::from_secs(2)))?;
        socket.set_write_timeout(Some(std::time::Duration::from_secs(2)))?;
        if let Some(target) = socks_target {
            socket.write_all(&[5, 1, 0])?;
            let mut greeting = [0; 2];
            socket.read_exact(&mut greeting)?;
            if greeting != [5, 0] {
                return Err(std::io::Error::other("SOCKS auth failed"));
            }
            let [hi, lo] = target.to_be_bytes();
            socket.write_all(&[5, 1, 0, 1, 127, 0, 0, 1, hi, lo])?;
            let mut reply = [0; 10];
            socket.read_exact(&mut reply)?;
            if reply[..2] != [5, 0] {
                return Err(std::io::Error::other("SOCKS connect failed"));
            }
        }
        let message = "NATIVE_TUNNEL_Tiếng Việt 🚀";
        socket.write_all(message.as_bytes())?;
        let mut response = vec![0; message.len()];
        socket.read_exact(&mut response)?;
        String::from_utf8(response).map_err(std::io::Error::other)
    };
    run().map_err(|e| e.to_string())
}
