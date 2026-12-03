use serde::{Deserialize, Serialize};
use tokio::io::AsyncReadExt;

const PROBE: &str = include_str!("metrics-probe.sh");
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
}
impl Connection {
    fn matches(&self, actual: &crate::tmux::Connection) -> bool {
        self.host == actual.host
            && self.user == actual.user
            && self.port == actual.port
            && self.key_path.as_deref().unwrap_or("") == actual.key_path.as_deref().unwrap_or("")
            && self.jump_host.as_deref().unwrap_or("") == actual.jump_host.as_deref().unwrap_or("")
            && self.connection_id == actual.connection_id
    }
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Metrics {
    cpu_percent: f64,
    memory_used: u64,
    memory_total: u64,
    disk_used: u64,
    disk_total: u64,
    uptime_seconds: u64,
    load_average: [f64; 3],
}
fn parse(text: &str) -> Result<Metrics, String> {
    fn invalid() -> String {
        "Máy chủ không cung cấp đủ dữ liệu Linux /proc và df".into()
    }
    fn after<'a>(text: &'a str, marker: &str) -> Option<&'a str> {
        let mut lines = text.lines();
        lines.find(|line| *line == marker)?;
        lines.next()
    }
    fn cpu(line: &str) -> Option<(u64, u64)> {
        let mut fields = line.split_whitespace();
        if fields.next()? != "cpu" {
            return None;
        }
        let values: Vec<u64> = fields
            .take(8)
            .map(str::parse)
            .collect::<Result<_, _>>()
            .ok()?;
        if values.len() != 8 {
            return None;
        }
        Some((
            values.iter().try_fold(0u64, |a, b| a.checked_add(*b))?,
            values[3].checked_add(values[4])?,
        ))
    }
    fn kb(value: &str) -> Option<u64> {
        value.parse::<u64>().ok()?.checked_mul(1024)
    }
    fn mem(text: &str, key: &str) -> Option<u64> {
        let mut fields = text
            .lines()
            .find(|line| line.starts_with(key))?
            .split_whitespace();
        fields.next()?;
        let result = kb(fields.next()?)?;
        (fields.next()? == "kB").then_some(result)
    }
    let text = text.trim_start_matches('\u{feff}').replace("\r\n", "\n");
    let first = cpu(after(&text, "__CPU1__").ok_or_else(invalid)?).ok_or_else(invalid)?;
    let second = cpu(after(&text, "__CPU2__").ok_or_else(invalid)?).ok_or_else(invalid)?;
    let total = second.0.checked_sub(first.0).ok_or_else(invalid)?;
    let idle = second
        .1
        .checked_sub(first.1)
        .filter(|idle| *idle <= total)
        .ok_or_else(invalid)?;
    let memory_total = mem(&text, "MemTotal:")
        .filter(|v| *v > 0)
        .ok_or_else(invalid)?;
    let memory_available = mem(&text, "MemAvailable:")
        .filter(|v| *v <= memory_total)
        .ok_or_else(invalid)?;
    let disk: Vec<_> = text
        .split("__DISK__\n")
        .nth(1)
        .and_then(|s| s.lines().nth(1))
        .ok_or_else(invalid)?
        .split_whitespace()
        .collect();
    if disk.len() < 6 {
        return Err(invalid());
    }
    let disk_total = kb(disk[1]).filter(|v| *v > 0).ok_or_else(invalid)?;
    let disk_used = kb(disk[2])
        .filter(|v| *v <= disk_total)
        .ok_or_else(invalid)?;
    let uptime = after(&text, "__UPTIME__")
        .and_then(|s| s.split_whitespace().next())
        .and_then(|s| s.parse::<f64>().ok())
        .filter(|v| v.is_finite() && *v >= 0.0 && *v < 1e15)
        .ok_or_else(invalid)?;
    let load: Vec<f64> = after(&text, "__LOAD__")
        .ok_or_else(invalid)?
        .split_whitespace()
        .take(3)
        .map(str::parse)
        .collect::<Result<_, _>>()
        .map_err(|_| invalid())?;
    if load.len() != 3 || load.iter().any(|v| !v.is_finite() || *v < 0.0) {
        return Err(invalid());
    }
    Ok(Metrics {
        cpu_percent: if total == 0 {
            0.0
        } else {
            100.0 * (total - idle) as f64 / total as f64
        },
        memory_used: memory_total - memory_available,
        memory_total,
        disk_used,
        disk_total,
        uptime_seconds: uptime.floor() as u64,
        load_average: [load[0], load[1], load[2]],
    })
}
async fn collect(connection: Connection) -> Result<Metrics, String> {
    if connection.host.is_empty() {
        return Err("Metrics cần máy chủ SSH Linux".into());
    }
    let mut cmd = crate::command(&connection.host, &connection.user, connection.port)?;
    crate::ssh_options(
        &mut cmd,
        connection.key_path.as_deref(),
        connection.jump_host.as_deref(),
    )?;
    let host = cmd.get_argv_mut().pop().ok_or("Thiếu host")?;
    cmd.args([
        "-T",
        "-o",
        "StrictHostKeyChecking=yes",
        "-o",
        "NumberOfPasswordPrompts=1",
        "-o",
        "ConnectTimeout=5",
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
    cmd.arg(PROBE);
    let (mut process, _broker) = crate::askpass::ssh_process(&cmd, connection.password)?;
    let mut child = process.spawn().map_err(|e| e.to_string())?;
    drop(child.stdin.take());
    let stdout = child.stdout.take().ok_or("Thiếu stdout SSH")?;
    let mut stderr = child.stderr.take().ok_or("Thiếu stderr SSH")?;
    let read = async {
        let mut bytes = Vec::new();
        stdout.take(65537).read_to_end(&mut bytes).await?;
        if bytes.len() > 65536 {
            return Err(std::io::Error::other("Dữ liệu metrics quá 64 KiB"));
        }
        Ok(bytes)
    };
    let mut sink = tokio::io::sink();
    let result = tokio::time::timeout(std::time::Duration::from_secs(15), async {
        tokio::try_join!(read, tokio::io::copy(&mut stderr, &mut sink), child.wait())
    })
    .await
    .map_err(|_| "Metrics hết thời gian chờ".to_string())?
    .map_err(|e| e.to_string())?;
    if !result.2.success() {
        return Err(
            "Không chạy được metrics. Kiểm tra xác thực, host key đã tin và máy chủ Linux".into(),
        );
    }
    parse(std::str::from_utf8(&result.0).map_err(|e| e.to_string())?)
}
#[tauri::command]
pub async fn server_metrics(
    id: String,
    mut connection: Connection,
    store: tauri::State<'_, crate::vault::Store>,
    terminal: tauri::State<'_, crate::Terminal>,
    state: tauri::State<'_, crate::sftp::SftpState>,
    shared: tauri::State<'_, crate::shared_ssh::SharedState>,
) -> Result<Metrics, String> {
    crate::validate_id(&id)?;
    let (cancel, entry) = {
        let vault = store.0.lock().map_err(|e| e.to_string())?;
        if vault.key.is_none() {
            return Err("Kho đang khóa".into());
        }
        let entry = shared.entry(&id)?.filter(|entry| entry.running());
        let actual = if let Some(entry) = &entry {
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
        if !connection.matches(&actual) {
            return Err("Endpoint/profile của metrics khác pane hiện tại".into());
        }
        if entry.is_some() && !connection.password.is_empty() {
            return Err("Metrics shared dùng owner đã xác thực, không nhận credential mới".into());
        }
        if entry.is_none() && connection.password.is_empty() {
            connection.password = vault.credential(
                &connection.host,
                &connection.user,
                connection.port,
                connection.key_path.as_deref().unwrap_or(""),
                connection.jump_host.as_deref().unwrap_or(""),
                connection.connection_id.as_deref(),
            )?;
        }
        (state.begin_operation(&id, "metrics")?, entry)
    };
    let collect = async {
        if let Some(entry) = entry {
            parse(&entry.exec(PROBE.into()).await?)
        } else {
            collect(connection).await
        }
    };
    let result = tokio::select! { biased; _ = cancel.cancelled() => return Err("Metrics đã hủy".into()), result = collect => result? };
    if store.0.lock().map_err(|e| e.to_string())?.key.is_none() || cancel.check().is_err() {
        return Err("Phiên đã đóng hoặc kho đã khóa".into());
    }
    Ok(result)
}
#[tauri::command]
pub fn metrics_cancel(
    id: String,
    state: tauri::State<crate::sftp::SftpState>,
) -> Result<(), String> {
    crate::validate_id(&id)?;
    state.cancel_operation(&id, "metrics")
}
#[cfg(test)]
mod tests {
    use super::*;
    const SAMPLE: &str = "__CPU1__\ncpu 10 0 10 80 0 0 0 0 0 0\n__CPU2__\ncpu 20 0 20 160 0 0 0 0 0 0\n__UPTIME__\n123.8 2.0\n__LOAD__\n0.1 0.2 0.3 1/10 2\n__MEM__\nMemTotal: 1000 kB\nMemAvailable: 400 kB\n__DISK__\nFilesystem 1024-blocks Used Available Capacity Mounted on\n/dev/root 2000 500 1500 25% /\n";
    #[test]
    fn metrics_identity_must_match_the_owner() {
        let actual = crate::tmux::Connection {
            host: "host".into(),
            user: "user".into(),
            port: 22,
            key_path: Some("key".into()),
            jump_host: Some("jump".into()),
            connection_id: Some("profile".into()),
        };
        let mut request = Connection {
            host: actual.host.clone(),
            user: actual.user.clone(),
            port: actual.port,
            key_path: actual.key_path.clone(),
            jump_host: actual.jump_host.clone(),
            connection_id: actual.connection_id.clone(),
            password: "temporary".into(),
        };
        assert!(request.matches(&actual));
        request.host = "other".into();
        assert!(!request.matches(&actual));
        request.host = actual.host.clone();
        request.connection_id = None;
        assert!(!request.matches(&actual));
    }
    #[test]
    fn linux_metrics_validate_counters_and_units() {
        let value = parse(SAMPLE).unwrap();
        assert_eq!(value.cpu_percent, 20.0);
        assert_eq!(value.memory_used, 600 * 1024);
        assert_eq!(value.disk_total, 2000 * 1024);
        assert_eq!(value.uptime_seconds, 123);
        assert!(parse(&SAMPLE.replace('\n', "\r\n")).is_ok());
        for invalid in [
            SAMPLE.replace("400 kB", "1001 kB"),
            SAMPLE.replace("0.1 0.2 0.3", "NaN 0.2 0.3"),
            SAMPLE.replace("123.8", "-1"),
            SAMPLE.replace("cpu 20 0 20 160", "cpu 1 0 1 1"),
            SAMPLE.replace("2000 500", "2000 2001"),
            "unsupported".into(),
        ] {
            assert!(parse(&invalid).is_err());
        }
    }
    #[tokio::test]
    #[ignore = "requires isolated SSH fixture"]
    async fn native_metrics() -> Result<(), String> {
        let value = collect(Connection {
            host: "127.0.0.1".into(),
            user: "password-fixture".into(),
            port: std::env::var("TEMINAL_TEST_SSH_PORT")
                .unwrap()
                .parse()
                .unwrap(),
            key_path: None,
            jump_host: None,
            connection_id: None,
            password: "fixture-password".into(),
        })
        .await?;
        if std::env::var("TEMINAL_REAL_LINUX").as_deref() == Ok("1") {
            assert!((0.0..=100.0).contains(&value.cpu_percent));
            assert!(value.memory_total > 0 && value.disk_total > 0);
            println!(
                "Actual Linux metrics over SSH: {}",
                serde_json::to_string(&value).map_err(|e| e.to_string())?
            );
        } else {
            assert_eq!(value.cpu_percent, 20.0);
            assert_eq!(value.memory_used, 600 * 1024);
        }
        Ok(())
    }
    #[test]
    #[ignore = "requires actual Linux probe output in TEMINAL_METRICS_SAMPLE_PATH"]
    fn linux_probe_from_file() -> Result<(), String> {
        let output = std::fs::read_to_string(
            std::env::var("TEMINAL_METRICS_SAMPLE_PATH").map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())?;
        let value = parse(&output)?;
        assert!((0.0..=100.0).contains(&value.cpu_percent));
        assert!(value.memory_total > 0 && value.disk_total > 0);
        println!(
            "{}",
            serde_json::to_string(&value).map_err(|e| e.to_string())?
        );
        Ok(())
    }
}
