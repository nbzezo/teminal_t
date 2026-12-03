use serde::{Deserialize, Serialize};
use tauri::State;
use tokio::io::AsyncReadExt;

#[derive(Clone)]
pub struct Connection {
    pub host: String,
    pub user: String,
    pub port: u16,
    pub key_path: Option<String>,
    pub jump_host: Option<String>,
    pub connection_id: Option<String>,
}
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Session {
    name: String,
    session_id: String,
    created: String,
    server_pid: String,
}
const FORMAT: &str = "#{session_name}\t#{session_id}\t#{session_created}\t#{pid}";
fn valid(session: &Session) -> bool {
    session
        .name
        .strip_prefix("Teminal-")
        .is_some_and(|name| crate::validate_id(name).is_ok())
        && session.session_id.strip_prefix('$').is_some_and(digits)
        && digits(&session.created)
        && digits(&session.server_pid)
}
fn digits(value: &str) -> bool {
    !value.is_empty() && value.len() <= 20 && value.bytes().all(|b| b.is_ascii_digit())
}
fn parse(text: &str) -> Result<Vec<Session>, String> {
    if text.len() > 65536 {
        return Err("Danh sách tmux quá 64 KiB".into());
    }
    let mut sessions = Vec::new();
    for line in text.lines() {
        let parts: Vec<_> = line.split('\t').collect();
        if parts.len() != 4 {
            return Err("Định dạng tmux không hợp lệ".into());
        }
        let session = Session {
            name: parts[0].into(),
            session_id: parts[1].into(),
            created: parts[2].into(),
            server_pid: parts[3].into(),
        };
        if valid(&session) {
            sessions.push(session);
        }
        if sessions.len() > 256 {
            return Err("Tối đa 256 phiên tmux".into());
        }
    }
    Ok(sessions)
}
fn list_command() -> String {
    format!("tmux list-sessions -F {}", crate::shell_quote(FORMAT))
}
pub fn attach_command(session: &Session, name: &str) -> Result<String, String> {
    if !valid(session) || session.name != format!("Teminal-{name}") {
        return Err("Định danh tmux không hợp lệ".into());
    }
    session_command(session, "attach-session")
}
fn terminate_command(session: &Session) -> Result<String, String> {
    session_command(session, "kill-session")
}
fn session_command(session: &Session, action: &str) -> Result<String, String> {
    if !valid(session) {
        return Err("Định danh tmux không hợp lệ".into());
    }
    let target = crate::shell_quote(&session.session_id);
    // Compare and act within tmux's command queue, including the server identity after a restart.
    let condition = format!(
        "#{{==:#{{session_name}}:#{{session_id}}:#{{session_created}}:#{{pid}},{}:{}:{}:{}}}",
        session.name, session.session_id, session.created, session.server_pid
    );
    Ok(format!(
        "tmux if-shell -F -t {target} {} {} {}",
        crate::shell_quote(&condition),
        crate::shell_quote(&format!("{action} -t {target}")),
        crate::shell_quote("display-message -p TEMINAL_STALE")
    ))
}
async fn execute(
    id: &str,
    command: String,
    store: &crate::vault::Store,
    terminal: &crate::Terminal,
    shared: &crate::shared_ssh::SharedState,
    state: &crate::sftp::SftpState,
) -> Result<String, String> {
    crate::validate_id(id)?;
    let (connection, secret, cancel, entry) = {
        let vault = store.0.lock().map_err(|e| e.to_string())?;
        if vault.key.is_none() {
            return Err("Kho đang khóa".into());
        }
        let entry = shared.entry(id)?.filter(|e| e.running());
        let regular = terminal.0.lock().map_err(|e| e.to_string())?;
        let connection = regular.get(id).and_then(|s| s.connection.clone());
        if entry.is_none() && connection.is_none() {
            return Err("Mở phiên SSH trước khi quản lý tmux".into());
        }
        let secret = if let Some(c) = &connection {
            vault.credential(
                &c.host,
                &c.user,
                c.port,
                c.key_path.as_deref().unwrap_or(""),
                c.jump_host.as_deref().unwrap_or(""),
                c.connection_id.as_deref(),
            )?
        } else {
            String::new()
        };
        (
            connection,
            secret,
            state.begin_operation(id, "tmux")?,
            entry,
        )
    };
    let operation = async {
        if let Some(entry) = entry {
            return entry.exec(command).await;
        }
        let c = connection.ok_or("Phiên đã đóng")?;
        let mut cmd = crate::command(&c.host, &c.user, c.port)?;
        crate::ssh_options(&mut cmd, c.key_path.as_deref(), c.jump_host.as_deref())?;
        let host = cmd.get_argv_mut().pop().ok_or("Thiếu host")?;
        cmd.args([
            "-T",
            "-o",
            "StrictHostKeyChecking=yes",
            "-o",
            "ConnectTimeout=5",
            "-o",
            "NumberOfPasswordPrompts=1",
        ]);
        cmd.arg(host);
        cmd.arg(command);
        let (mut process, _broker) = crate::askpass::ssh_process(&cmd, secret)?;
        let mut child = process.spawn().map_err(|e| e.to_string())?;
        drop(child.stdin.take());
        let stdout = child.stdout.take().ok_or("Thiếu stdout")?;
        let mut stderr = child.stderr.take().ok_or("Thiếu stderr")?;
        let read = async {
            let mut bytes = Vec::new();
            stdout.take(65537).read_to_end(&mut bytes).await?;
            Ok::<_, std::io::Error>(bytes)
        };
        let mut sink = tokio::io::sink();
        let (bytes, _, status) =
            tokio::try_join!(read, tokio::io::copy(&mut stderr, &mut sink), child.wait())
                .map_err(|e| e.to_string())?;
        if !status.success() {
            return Err("Không chạy được tmux: kiểm tra tmux đã cài, phiên còn tồn tại, xác thực và host key".into());
        }
        if bytes.len() > 65536 {
            return Err("Danh sách tmux quá 64 KiB".into());
        }
        String::from_utf8(bytes).map_err(|e| e.to_string())
    };
    let result = tokio::select! { biased; _=cancel.cancelled()=>return Err("Quản lý tmux đã hủy".into()), result=tokio::time::timeout(std::time::Duration::from_secs(15),operation)=>result.map_err(|_|"tmux quá thời gian 15 giây".to_string())?? };
    cancel.check()?;
    if store.0.lock().map_err(|e| e.to_string())?.key.is_none() {
        return Err("Kho đang khóa".into());
    }
    Ok(result)
}
#[tauri::command]
pub async fn tmux_sessions(
    id: String,
    store: State<'_, crate::vault::Store>,
    terminal: State<'_, crate::Terminal>,
    shared: State<'_, crate::shared_ssh::SharedState>,
    state: State<'_, crate::sftp::SftpState>,
) -> Result<Vec<Session>, String> {
    parse(&execute(&id, list_command(), &store, &terminal, &shared, &state).await?)
}
#[tauri::command]
pub async fn tmux_terminate(
    id: String,
    session: Session,
    confirmed: bool,
    store: State<'_, crate::vault::Store>,
    terminal: State<'_, crate::Terminal>,
    shared: State<'_, crate::shared_ssh::SharedState>,
    state: State<'_, crate::sftp::SftpState>,
) -> Result<(), String> {
    if !confirmed {
        return Err("Cần xác nhận kết thúc tmux".into());
    }
    let output = execute(
        &id,
        terminate_command(&session)?,
        &store,
        &terminal,
        &shared,
        &state,
    )
    .await?;
    if output.contains("TEMINAL_STALE") {
        return Err("Phiên tmux đã đổi; tải lại danh sách".into());
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn list_filters_unowned_and_rejects_injection() {
        let sessions =
            parse("Teminal-work-1\t$1\t123\t42\nother\t$2\t124\t42\nTeminal-bad;id\t$3\t1\t42\n")
                .unwrap();
        assert_eq!(sessions.len(), 1);
        assert!(terminate_command(&sessions[0])
            .unwrap()
            .contains("kill-session -t"));
        let mut bad = sessions[0].clone();
        assert!(attach_command(&bad, "different").is_err());
        assert!(attach_command(&bad, "work-1").is_ok());
        bad.session_id = "$1;kill-server".into();
        assert!(terminate_command(&bad).is_err());
        assert!(parse("missing fields").is_err());
        assert!(parse(&"x".repeat(65537)).is_err());
    }
}
