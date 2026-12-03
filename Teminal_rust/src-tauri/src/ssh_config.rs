use serde_json::{json, Value};

// Parse data only: never invoke ssh, ProxyCommand, Include or a shell from imported text.
fn words(line: &str) -> Result<Vec<String>, String> {
    let mut result = Vec::new();
    let mut word = String::new();
    let mut quote = None;
    let mut escaped = false;
    for ch in line.chars() {
        if escaped {
            word.push(ch);
            escaped = false;
            continue;
        }
        if ch == '\\' && quote != Some('\'') {
            escaped = true;
            continue;
        }
        if Some(ch) == quote {
            quote = None;
            continue;
        }
        if quote.is_none() {
            if ch == '#' {
                break;
            }
            if ch == '\'' || ch == '"' {
                quote = Some(ch);
                continue;
            }
            if ch.is_whitespace()
                || (ch == '=' && (result.is_empty() || (result.len() == 1 && word.is_empty())))
            {
                if !word.is_empty() {
                    result.push(std::mem::take(&mut word));
                }
                continue;
            }
        }
        word.push(ch);
    }
    if quote.is_some() || escaped {
        return Err("SSH config có chuỗi trích dẫn chưa đóng".into());
    }
    if !word.is_empty() {
        result.push(word);
    }
    Ok(result)
}
fn parse(text: &str, home: &str) -> Result<Value, String> {
    if text.len() > 1024 * 1024 || text.contains('\0') {
        return Err("SSH config không hợp lệ hoặc quá 1 MiB".into());
    }
    let mut connections: Vec<Value> = Vec::new();
    let mut current = Vec::new();
    let mut warnings = Vec::new();
    for (index, line) in text.trim_start_matches('\u{feff}').lines().enumerate() {
        let fields = words(line)?;
        if fields.is_empty() {
            continue;
        }
        let key = fields[0].to_ascii_lowercase();
        let args = &fields[1..];
        if key == "host" {
            current.clear();
            for alias in args {
                if alias.contains(['*', '?', '!', '[', ']']) {
                    warnings.push(format!("Dòng {}: bỏ mẫu Host wildcard/negation", index + 1));
                    continue;
                }
                crate::command(alias, "", 22)?;
                if let Some(i) = connections.iter().position(|c| c["name"] == *alias) {
                    current.push(i);
                } else {
                    current.push(connections.len());
                    connections.push(
                        json!({"name":alias,"host":alias,"user":"","port":22,"group":"SSH config"}),
                    );
                }
            }
            continue;
        }
        if key == "match" {
            current.clear();
            warnings.push(format!("Dòng {}: không nhập khối Match", index + 1));
            continue;
        }
        if !matches!(
            key.as_str(),
            "hostname" | "user" | "port" | "identityfile" | "proxyjump"
        ) {
            warnings.push(format!(
                "Dòng {}: bỏ directive {} (không thực thi)",
                index + 1,
                fields[0]
            ));
            continue;
        }
        if current.is_empty() {
            warnings.push(format!("Dòng {}: bỏ giá trị ngoài khối Host tường minh; hãy kiểm tra user/key/jump trước khi nhập", index+1));
            continue;
        }
        if args.len() != 1 {
            return Err(format!("Dòng {}: directive cần một giá trị", index + 1));
        }
        for &i in &current {
            let field = match key.as_str() {
                "hostname" => "host",
                "user" => "user",
                "port" => "port",
                "identityfile" => "keyPath",
                _ => "jumpHost",
            };
            // First value wins inside repeated Host blocks, matching OpenSSH precedence.
            let marker = format!("_{field}");
            if connections[i].get(&marker).is_some() {
                continue;
            }
            let value = if field == "port" {
                json!(args[0]
                    .parse::<u16>()
                    .ok()
                    .filter(|p| *p > 0)
                    .ok_or("Port SSH config không hợp lệ")?)
            } else if field == "keyPath" && args[0].starts_with("~/") {
                json!(std::path::Path::new(home)
                    .join(&args[0][2..])
                    .to_string_lossy())
            } else {
                json!(args[0])
            };
            connections[i][field] = value;
            connections[i][&marker] = true.into();
        }
    }
    let aliases = connections.clone();
    for item in &mut connections {
        if let Some(jump) = item["jumpHost"].as_str() {
            crate::validate_jump(jump)?;
            let resolved: Vec<_> = jump
                .split(',')
                .map(|hop| {
                    if let Some(alias) = aliases.iter().find(|c| c["name"] == hop) {
                        format!(
                            "{}{}:{}",
                            alias["user"]
                                .as_str()
                                .filter(|s| !s.is_empty())
                                .map(|s| format!("{s}@"))
                                .unwrap_or_default(),
                            alias["host"].as_str().unwrap_or_default(),
                            alias["port"]
                        )
                    } else {
                        hop.to_owned()
                    }
                })
                .collect();
            item["jumpHost"] = resolved.join(",").into();
        }
        item.as_object_mut()
            .ok_or("Config không hợp lệ")?
            .retain(|key, _| !key.starts_with('_'));
        crate::command(
            item["host"].as_str().unwrap_or_default(),
            item["user"].as_str().unwrap_or_default(),
            item["port"].as_u64().unwrap_or(22) as u16,
        )?;
        if let Some(jump) = item["jumpHost"].as_str() {
            crate::validate_jump(jump)?;
        }
        if item["keyPath"]
            .as_str()
            .is_some_and(|s| s.len() > 4096 || s.contains(['%', '\n', '\r']))
        {
            return Err("IdentityFile chứa token chưa hỗ trợ hoặc quá dài".into());
        }
    }
    if connections.len() > 1000 {
        return Err("Tối đa 1000 kết nối".into());
    }
    Ok(json!({"connections":connections,"warnings":warnings}))
}
#[tauri::command]
pub fn ssh_config_preview(
    text: Option<String>,
    store: tauri::State<crate::vault::Store>,
) -> Result<Value, String> {
    use std::io::Read;
    if store.0.lock().map_err(|e| e.to_string())?.key.is_none() {
        return Err("Kho đang khóa".into());
    }
    let home = std::env::var(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
        .map_err(|_| "Không tìm thấy thư mục home")?;
    let text = match text {
        Some(text) => text,
        None => {
            let mut bytes = Vec::new();
            std::fs::File::open(std::path::Path::new(&home).join(".ssh/config"))
                .map_err(|_| "Không đọc được ~/.ssh/config")?
                .take(1024 * 1024 + 1)
                .read_to_end(&mut bytes)
                .map_err(|_| "Không đọc được SSH config")?;
            String::from_utf8(bytes).map_err(|_| "SSH config phải là UTF-8")?
        }
    };
    parse(&text, &home)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preview_quotes_aliases_and_unsafe_directives() {
        let parsed=parse("Host bastion\n HostName gate.test\n User hop\nHost app\n HostName app.test\n Port=2222\n IdentityFile '~/Tiếng Việt/key'\n ProxyJump bastion\n ProxyCommand touch bad\nHost *\n User wildcard\nMatch all\n HostName ignored", "/home/test").unwrap();
        assert_eq!(parsed["connections"][1]["jumpHost"], "hop@gate.test:22");
        assert_eq!(
            parsed["connections"][1]["keyPath"],
            std::path::Path::new("/home/test")
                .join("Tiếng Việt/key")
                .to_string_lossy()
                .as_ref()
        );
        assert_eq!(parsed["connections"].as_array().unwrap().len(), 2);
        for warning in ["ProxyCommand", "wildcard", "Match", "ngoài khối Host"] {
            assert!(parsed["warnings"]
                .as_array()
                .unwrap()
                .iter()
                .any(|s| s.as_str().unwrap().contains(warning)));
        }
        for bad in [
            "Host x\nPort 0",
            "Host x\nUser -bad",
            "Host x\nProxyJump a,b,c",
            "Host x\nIdentityFile %x",
            "Host x\nUser 'unclosed",
        ] {
            assert!(parse(bad, "/tmp").is_err());
        }
        let parsed = parse("Host one\n HostName first\n User alice\nHost two\n HostName second\n Port 2222\nHost target\n ProxyJump one,two", "/tmp").unwrap();
        assert_eq!(
            parsed["connections"][2]["jumpHost"],
            "alice@first:22,second:2222"
        );
    }
}
