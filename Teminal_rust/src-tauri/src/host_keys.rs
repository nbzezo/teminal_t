use std::{
    collections::BTreeSet,
    io::{Read, Write},
    path::{Path, PathBuf},
    process::Command,
};
use tauri::Manager;

const MAX: u64 = 1024 * 1024;

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listing {
    file: String,
    entries: String,
    fingerprints: String,
    snapshot: String,
}

pub(crate) fn known_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    #[cfg(feature = "native-smoke")]
    if let Some(path) = std::env::var_os("TEMINAL_TEST_KNOWN_HOSTS") {
        return Ok(path.into());
    }
    Ok(app
        .path()
        .home_dir()
        .map_err(|e| e.to_string())?
        .join(".ssh/known_hosts"))
}
pub(crate) fn trusted_entries(path: &Path, host: &str, port: u16) -> Result<String, String> {
    lookup(&read(path)?, &endpoint(host, port)?).map(|value| value.0)
}
pub(crate) fn shared_trust_paths(app: &tauri::AppHandle) -> Result<Vec<PathBuf>, String> {
    let known = known_path(app)?;
    #[cfg(feature = "native-smoke")]
    if std::env::var_os("TEMINAL_TEST_KNOWN_HOSTS").is_some() {
        return Ok(vec![known]);
    }
    let mut paths = vec![known.clone(), known.with_file_name("known_hosts2")];
    #[cfg(windows)]
    let system = PathBuf::from(
        std::env::var_os("ProgramData").ok_or("Thiếu ProgramData để kiểm trust hệ thống")?,
    )
    .join("ssh/ssh_known_hosts");
    #[cfg(not(windows))]
    let system = PathBuf::from("/etc/ssh/ssh_known_hosts");
    paths.push(system.with_file_name("ssh_known_hosts2"));
    paths.push(system);
    Ok(paths)
}

fn read(path: &Path) -> Result<String, String> {
    let metadata = match std::fs::symlink_metadata(path) {
        Ok(metadata) => metadata,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(String::new()),
        Err(e) => return Err(e.to_string()),
    };
    if !metadata.is_file() || metadata.file_type().is_symlink() || metadata.len() > MAX {
        return Err("known_hosts phải là file thường, tối đa 1 MiB; không dùng symlink".into());
    }
    let mut bytes = Vec::new();
    std::fs::File::open(path)
        .map_err(|e| e.to_string())?
        .take(MAX + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX {
        return Err("known_hosts quá 1 MiB".into());
    }
    String::from_utf8(bytes).map_err(|_| "known_hosts không phải UTF-8".into())
}

fn endpoint(host: &str, port: u16) -> Result<String, String> {
    if host.is_empty() {
        return Err("Nhập host cần tra cứu".into());
    }
    crate::command(host, "", port)?;
    Ok(if port == 22 {
        host.into()
    } else {
        format!("[{host}]:{port}")
    })
}

fn keygen() -> Command {
    let program = crate::find_program(
        std::env::var_os("PATH").as_deref(),
        if cfg!(windows) {
            "ssh-keygen.exe"
        } else {
            "ssh-keygen"
        },
    );
    let mut cmd = Command::new(program.unwrap_or_else(|| "ssh-keygen".into()));
    cmd.env("LC_ALL", "C");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd
}

fn lookup(snapshot: &str, target: &str) -> Result<(String, String), String> {
    let mut file = tempfile::NamedTempFile::new().map_err(|e| e.to_string())?;
    file.write_all(snapshot.as_bytes())
        .map_err(|e| e.to_string())?;
    let file = file.into_temp_path();
    let output = keygen()
        .args(["-F", target, "-f"])
        .arg(&file)
        .output()
        .map_err(|e| e.to_string())?;
    if !output.status.success() && output.status.code() != Some(1) {
        return Err("Không tra cứu được known_hosts bằng ssh-keygen".into());
    }
    let entries = String::from_utf8(output.stdout)
        .map_err(|e| e.to_string())?
        .lines()
        .filter(|line| !line.starts_with('#') && !line.trim().is_empty())
        .collect::<Vec<_>>()
        .join("\n");
    if entries.is_empty() {
        return Ok((entries, String::new()));
    }
    let mut matched = tempfile::NamedTempFile::new().map_err(|e| e.to_string())?;
    writeln!(matched, "{entries}").map_err(|e| e.to_string())?;
    let matched = matched.into_temp_path();
    let output = keygen()
        .args(["-l", "-E", "sha256", "-f"])
        .arg(&matched)
        .output()
        .map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err("Entry host key không hợp lệ".into());
    }
    Ok((
        entries,
        String::from_utf8(output.stdout).map_err(|e| e.to_string())?,
    ))
}

fn remove_entries(snapshot: &str, entries: &str, target: &str) -> Result<String, String> {
    let matched: BTreeSet<_> = entries.lines().collect();
    if matched.is_empty() {
        return Err("Không có host key để quên".into());
    }
    let mut result = String::new();
    for line in snapshot.split_inclusive('\n') {
        let entry = line.trim_end_matches(['\r', '\n']);
        if !matched.contains(entry) {
            result.push_str(line);
            continue;
        }
        let hosts = entry
            .split_whitespace()
            .next()
            .ok_or("Entry không hợp lệ")?;
        if hosts.starts_with('@') || hosts.contains(['*', '?', '!']) {
            return Err(
                "Không tự quên entry marker/wildcard; hãy quản lý entry này bằng OpenSSH".into(),
            );
        }
        if hosts.starts_with("|1|") {
            continue;
        }
        let remaining: Vec<_> = hosts
            .split(',')
            .filter(|host| !host.eq_ignore_ascii_case(target))
            .collect();
        if remaining.len() == hosts.split(',').count() {
            return Err("Host key không khớp endpoint".into());
        }
        if !remaining.is_empty() {
            result.push_str(&line.replacen(hosts, &remaining.join(","), 1));
        }
    }
    Ok(result)
}

fn forget(path: &Path, target: &str, expected: &str) -> Result<String, String> {
    if expected.len() as u64 > MAX || read(path)? != expected {
        return Err("known_hosts đã thay đổi; tra cứu lại trước khi quên".into());
    }
    let (entries, _) = lookup(expected, target)?;
    let updated = remove_entries(expected, &entries, target)?;
    let parent = path.parent().ok_or("Thiếu thư mục known_hosts")?;
    let permissions = std::fs::metadata(path)
        .map_err(|e| e.to_string())?
        .permissions();
    let mut replacement = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
    replacement
        .write_all(updated.as_bytes())
        .map_err(|e| e.to_string())?;
    replacement
        .as_file()
        .set_permissions(permissions)
        .map_err(|e| e.to_string())?;
    replacement
        .as_file()
        .sync_all()
        .map_err(|e| e.to_string())?;
    let mut backup = tempfile::Builder::new()
        .prefix("known_hosts.teminal-")
        .suffix(".bak")
        .tempfile_in(parent)
        .map_err(|e| e.to_string())?;
    backup
        .write_all(expected.as_bytes())
        .map_err(|e| e.to_string())?;
    backup.as_file().sync_all().map_err(|e| e.to_string())?;
    if read(path)? != expected {
        return Err("known_hosts đã thay đổi; tra cứu lại".into());
    }
    // shortcut: external OpenSSH writers do not share this CAS; close other SSH clients before forgetting.
    let (_, backup_path) = backup.keep().map_err(|e| e.to_string())?;
    replacement.persist(path).map_err(|e| e.to_string())?;
    Ok(backup_path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn host_keys(
    host: String,
    port: u16,
    app: tauri::AppHandle,
    store: tauri::State<crate::vault::Store>,
) -> Result<Listing, String> {
    let vault = store.0.lock().map_err(|e| e.to_string())?;
    if vault.key.is_none() {
        return Err("Kho đang khóa".into());
    }
    let target = endpoint(&host, port)?;
    let path = known_path(&app)?;
    let snapshot = read(&path)?;
    let (entries, fingerprints) = lookup(&snapshot, &target)?;
    Ok(Listing {
        file: path.to_string_lossy().into_owned(),
        entries,
        fingerprints,
        snapshot,
    })
}

#[tauri::command]
pub fn host_key_forget(
    host: String,
    port: u16,
    expected: String,
    confirmed: bool,
    app: tauri::AppHandle,
    store: tauri::State<crate::vault::Store>,
) -> Result<String, String> {
    let vault = store.0.lock().map_err(|e| e.to_string())?;
    if vault.key.is_none() {
        return Err("Kho đang khóa".into());
    }
    if !confirmed {
        return Err("Cần xác nhận quên host key".into());
    }
    forget(&known_path(&app)?, &endpoint(&host, port)?, &expected)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn removal_preserves_other_aliases_comments_and_rejects_special_entries() {
        let entry = "server,other ssh-ed25519 AAAA comment";
        assert_eq!(
            remove_entries(
                &format!("# comment\r\n{entry}\r\nuntouched\n"),
                entry,
                "server"
            )
            .unwrap(),
            "# comment\r\nother ssh-ed25519 AAAA comment\r\nuntouched\n"
        );
        assert_eq!(
            remove_entries(
                "|1|salt|hash key value\n",
                "|1|salt|hash key value",
                "server"
            )
            .unwrap(),
            ""
        );
        for entry in ["@revoked server key value", "*.example key value"] {
            assert!(remove_entries(entry, entry, "server").is_err());
        }
        assert!(endpoint("-oProxyCommand=bad", 22).is_err());
        assert!(endpoint("", 22).is_err());
        assert!(endpoint("host", 0).is_err());
    }
    #[test]
    fn hashed_lookup_forget_backup_and_stale_snapshot() -> Result<(), Box<dyn std::error::Error>> {
        let dir = tempfile::tempdir()?;
        let key = dir.path().join("key");
        assert!(keygen()
            .args(["-q", "-t", "ed25519", "-N", "", "-f"])
            .arg(&key)
            .status()?
            .success());
        let public = std::fs::read_to_string(key.with_extension("pub"))?;
        let path = dir.path().join("known_hosts");
        std::fs::write(
            &path,
            format!("# keep\n[server]:2222 {public}other {public}"),
        )?;
        assert!(keygen()
            .args(["-H", "-f"])
            .arg(&path)
            .output()?
            .status
            .success());
        let snapshot = read(&path)?;
        let (entries, fingerprints) = lookup(&snapshot, "[server]:2222")?;
        assert!(entries.starts_with("|1|"));
        assert!(fingerprints.contains("SHA256:"));
        std::fs::write(&path, format!("{snapshot}# external change\n"))?;
        assert!(forget(&path, "[server]:2222", &snapshot).is_err());
        let current = read(&path)?;
        let backup = forget(&path, "[server]:2222", &current)?;
        assert_eq!(std::fs::read_to_string(backup)?, current);
        assert!(lookup(&read(&path)?, "[server]:2222")?.0.is_empty());
        assert!(!lookup(&read(&path)?, "other")?.0.is_empty());
        assert!(read(&path)?.contains("# external change"));
        Ok(())
    }
}
