use aes_gcm::{
    aead::{rand_core::RngCore, Aead, AeadCore, KeyInit, OsRng},
    Aes256Gcm, Nonce,
};
use std::{
    io::{Read, Write},
    path::PathBuf,
    sync::Mutex,
    time::{Duration, Instant},
};
use zeroize::Zeroizing;

const HEADER: &[u8] = b"TEMINAL_V1";
const MAX: u64 = 4 * 1024 * 1024;
pub struct Vault {
    pub path: PathBuf,
    pub key: Option<Zeroizing<[u8; 32]>>,
    salt: [u8; 16],
    pub last_activity: Instant,
    pub idle_minutes: u64,
}
pub struct Store(pub Mutex<Vault>);
impl Vault {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            key: None,
            salt: [0; 16],
            last_activity: Instant::now(),
            idle_minutes: 15,
        }
    }
    fn read(&self) -> Result<Vec<u8>, String> {
        let mut bytes = Vec::new();
        std::fs::File::open(&self.path)
            .map_err(|e| e.to_string())?
            .take(MAX + 1)
            .read_to_end(&mut bytes)
            .map_err(|e| e.to_string())?;
        if bytes.len() as u64 > MAX
            || bytes.len() < HEADER.len() + 16 + 12 + 16
            || !bytes.starts_with(HEADER)
        {
            return Err("Định dạng kho không hợp lệ".into());
        }
        Ok(bytes)
    }
    pub fn unlock(&mut self, password: &str) -> Result<(), String> {
        self.unlock_expected(password, None)
    }
    fn exists(&self) -> Result<bool, String> {
        match std::fs::symlink_metadata(&self.path) {
            Ok(metadata) if metadata.is_file() => Ok(true),
            Ok(_) => Err("Đường dẫn kho không phải file thường".into()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
            Err(error) => Err(error.to_string()),
        }
    }
    fn open_existing(&mut self, password: &str) -> Result<(), String> {
        self.unlock_expected(password, Some(true))
    }
    fn create(&mut self, password: &str, confirmation: &str) -> Result<(), String> {
        if password != confirmation {
            return Err("Mật khẩu nhập lại không khớp".into());
        }
        self.unlock_expected(password, Some(false))
    }
    fn unlock_expected(
        &mut self,
        password: &str,
        expected_exists: Option<bool>,
    ) -> Result<(), String> {
        if password.len() < 12 || password.len() > 1024 {
            return Err("Mật khẩu cần 12–1024 byte".into());
        }
        if self.key.is_some() {
            return Err("Kho đã mở".into());
        }
        self.exists()?;
        let existing = match std::fs::metadata(&self.path) {
            Ok(_) => Some(self.read()?),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
            Err(e) => return Err(e.to_string()),
        };
        if expected_exists.is_some_and(|expected| existing.is_some() != expected) {
            return Err("Trạng thái kho đã thay đổi; hãy tải lại màn hình mở kho".into());
        }
        let mut salt = [0; 16];
        if let Some(bytes) = &existing {
            salt.copy_from_slice(&bytes[HEADER.len()..HEADER.len() + 16]);
        } else {
            OsRng.fill_bytes(&mut salt);
        }
        let mut key = Zeroizing::new([0; 32]);
        scrypt::scrypt(
            password.as_bytes(),
            &salt,
            &scrypt::Params::new(15, 8, 1, 32).map_err(|e| e.to_string())?,
            key.as_mut(),
        )
        .map_err(|e| e.to_string())?;
        let idle_minutes = if let Some(bytes) = &existing {
            settings(&Self::decode(&key, bytes)?)["idleMinutes"]
                .as_u64()
                .unwrap_or(15)
        } else {
            15
        };
        self.salt = salt;
        self.key = Some(key);
        self.idle_minutes = idle_minutes;
        self.last_activity = Instant::now();
        if existing.is_none() {
            if let Err(e) = self.save_document_inner(
                &serde_json::json!({"schemaVersion":3,"connections":[],"snippets":[]}),
                false,
            ) {
                self.key = None;
                return Err(e);
            }
        }
        Ok(())
    }
    pub fn expired(&self, now: Instant) -> bool {
        self.key.is_some()
            && now.saturating_duration_since(self.last_activity)
                >= Duration::from_secs(self.idle_minutes * 60)
    }
    pub fn backup(&self, password: &str) -> Result<Vec<u8>, String> {
        let mut data = self.load_document()?;
        for item in data["connections"]
            .as_array_mut()
            .ok_or("Kho không hợp lệ")?
        {
            for field in ["password", "passphrase"] {
                item.as_object_mut()
                    .ok_or("Kết nối không hợp lệ")?
                    .remove(field);
            }
        }
        let temp = tempfile::tempdir().map_err(|e| e.to_string())?;
        let mut backup = Self::new(temp.path().join("backup.enc"));
        backup.unlock(password)?;
        backup.save_document(&data)?;
        backup.read()
    }
    pub fn restore(&self, bytes: &[u8], password: &str) -> Result<usize, String> {
        let mut current = self.load_document()?;
        if bytes.len() as u64 > MAX {
            return Err("Backup quá lớn".into());
        }
        let temp = tempfile::tempdir().map_err(|e| e.to_string())?;
        let path = temp.path().join("backup.enc");
        std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
        let mut backup = Self::new(path);
        backup.unlock(password)?;
        let incoming = backup.load_document()?;
        let list = current["connections"]
            .as_array_mut()
            .ok_or("Kho không hợp lệ")?;
        let before = list.len();
        for item in incoming["connections"]
            .as_array()
            .ok_or("Backup không hợp lệ")?
        {
            if !list.iter().any(|old| {
                same_profile(old, item)
                    || ((old.get("id").is_none() || item.get("id").is_none())
                        && old["host"] == item["host"]
                        && old["user"] == item["user"]
                        && old["port"] == item["port"])
            }) {
                list.push(item.clone());
            }
        }
        let mut added = list.len() - before;
        let snippets = current["snippets"]
            .as_array_mut()
            .ok_or("Kho lệnh nhanh không hợp lệ")?;
        for item in incoming["snippets"]
            .as_array()
            .ok_or("Backup lệnh nhanh không hợp lệ")?
        {
            if !snippets.iter().any(|old| {
                old["id"] == item["id"]
                    || (old["name"] == item["name"] && old["command"] == item["command"])
            }) {
                snippets.push(item.clone());
                added += 1;
            }
        }
        self.save_document(&current)?;
        Ok(added)
    }
    fn decode(key: &[u8; 32], bytes: &[u8]) -> Result<serde_json::Value, String> {
        let offset = HEADER.len() + 16;
        let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| "Khóa không hợp lệ")?;
        let clear = Zeroizing::new(
            cipher
                .decrypt(
                    Nonce::from_slice(&bytes[offset..offset + 12]),
                    &bytes[offset + 12..],
                )
                .map_err(|_| "Sai mật khẩu hoặc kho bị sửa")?,
        );
        let value: serde_json::Value =
            serde_json::from_slice(&clear).map_err(|_| "Dữ liệu kho không hợp lệ")?;
        let mut value = if value.is_array() {
            serde_json::json!({"schemaVersion":3,"connections":value,"snippets":[]})
        } else {
            value
        };
        if value["schemaVersion"] == 2 {
            value["schemaVersion"] = 3.into();
        }
        validate_document(&value)?;
        Ok(value)
    }
    pub fn load(&self) -> Result<serde_json::Value, String> {
        Ok(public_connections(&self.load_document()?["connections"]))
    }
    pub fn credential(
        &self,
        host: &str,
        user: &str,
        port: u16,
        key: &str,
        jump: &str,
        connection_id: Option<&str>,
    ) -> Result<String, String> {
        let document = self.load_document()?;
        if connection_id.is_none() {
            return Ok(String::new());
        }
        let mut items = document["connections"]
            .as_array()
            .ok_or("Kho không hợp lệ")?
            .iter()
            .filter(|item| {
                (connection_id.is_none() || item["id"].as_str() == connection_id)
                    && item["host"] == host
                    && item["user"] == user
                    && item["port"] == port
                    && item["keyPath"].as_str().unwrap_or("") == key
                    && item["jumpHost"].as_str().unwrap_or("") == jump
            });
        let item = items.next();
        if items.next().is_some() {
            return Ok(String::new());
        }
        Ok(item
            .and_then(|item| {
                item[if key.is_empty() {
                    "password"
                } else {
                    "passphrase"
                }]
                .as_str()
            })
            .unwrap_or("")
            .to_owned())
    }
    fn save_credentials(
        &self,
        target: &serde_json::Value,
        password: &str,
        passphrase: &str,
        expected: &serde_json::Value,
    ) -> Result<(), String> {
        if self.load()? != *expected {
            return Err("Danh sách đã được sửa ở tab khác".into());
        }
        for secret in [password, passphrase] {
            if secret.len() > 4096 || secret.contains(['\r', '\n', '\0']) {
                return Err("Credential không hợp lệ".into());
            }
        }
        let mut document = self.load_document()?;
        let item = document["connections"]
            .as_array_mut()
            .ok_or("Kho không hợp lệ")?
            .iter_mut()
            .find(|item| same_profile(item, target))
            .ok_or("Kết nối không còn tồn tại")?;
        item["password"] = password.into();
        item["passphrase"] = passphrase.into();
        if item.get("id").is_none() {
            let mut id = [0u8; 16];
            OsRng.fill_bytes(&mut id);
            item["id"] = id
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect::<String>()
                .into();
        }
        item["credentialVersion"] = (item["credentialVersion"]
            .as_u64()
            .unwrap_or(0)
            .checked_add(1)
            .ok_or("Phiên bản credential không hợp lệ")?)
        .into();
        self.save_document(&document)
    }
    fn duplicate(
        &self,
        target: &serde_json::Value,
        expected: &serde_json::Value,
    ) -> Result<(), String> {
        if self.load()? != *expected {
            return Err("Danh sách đã được sửa ở tab khác".into());
        }
        let mut document = self.load_document()?;
        let list = document["connections"]
            .as_array_mut()
            .ok_or("Kho không hợp lệ")?;
        let mut copy = list
            .iter()
            .find(|item| same_profile(item, target))
            .ok_or("Kết nối không còn tồn tại")?
            .clone();
        let mut id = [0u8; 16];
        OsRng.fill_bytes(&mut id);
        copy["id"] = id
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect::<String>()
            .into();
        copy["name"] = format!("{} (bản sao)", copy["name"].as_str().unwrap_or("Kết nối")).into();
        if let Some(object) = copy.as_object_mut() {
            object.remove("lastUsedAt");
            object.remove("useCount");
        }
        list.push(copy);
        self.save_document(&document)
    }
    /// Records a successful open without CAS: only usage counters change, so a
    /// concurrent edit elsewhere is not overwritten.
    fn mark_used(&self, id: &str, now_ms: u64) -> Result<(), String> {
        crate::validate_id(id)?;
        let mut document = self.load_document()?;
        let item = document["connections"]
            .as_array_mut()
            .ok_or("Kho không hợp lệ")?
            .iter_mut()
            .find(|item| item["id"].as_str() == Some(id))
            .ok_or("Kết nối không còn tồn tại")?;
        let count = item["useCount"].as_u64().unwrap_or(0).saturating_add(1);
        item["useCount"] = count.into();
        item["lastUsedAt"] = now_ms.into();
        self.save_document(&document)
    }
    fn save_settings(
        &mut self,
        value: &serde_json::Value,
        expected: &serde_json::Value,
    ) -> Result<(), String> {
        validate_settings(value)?;
        let mut document = self.load_document()?;
        if settings(&document) != *expected {
            return Err("Cài đặt đã đổi ở tab khác; hãy tải lại".into());
        }
        document["settings"] = value.clone();
        self.save_document(&document)?;
        self.idle_minutes = value["idleMinutes"]
            .as_u64()
            .ok_or("Thời gian không hợp lệ")?;
        Ok(())
    }
    fn load_document(&self) -> Result<serde_json::Value, String> {
        let key = self.key.as_ref().ok_or("Kho đang khóa")?;
        Self::decode(key, &self.read()?)
    }
    pub fn change_password(&mut self, password: &str) -> Result<(), String> {
        if password.len() < 12 || password.len() > 1024 {
            return Err("Mật khẩu cần 12–1024 byte".into());
        }
        let data = self.load_document()?;
        let mut salt = [0; 16];
        OsRng.fill_bytes(&mut salt);
        let mut key = Zeroizing::new([0; 32]);
        scrypt::scrypt(
            password.as_bytes(),
            &salt,
            &scrypt::Params::new(15, 8, 1, 32).map_err(|e| e.to_string())?,
            key.as_mut(),
        )
        .map_err(|e| e.to_string())?;
        let old_key = self.key.replace(key);
        let old_salt = self.salt;
        self.salt = salt;
        if let Err(e) = self.save_document(&data) {
            self.key = old_key;
            self.salt = old_salt;
            return Err(e);
        }
        Ok(())
    }
    pub fn save(&self, value: &serde_json::Value) -> Result<(), String> {
        validate(value)?;
        let mut document = if self.path.exists() {
            self.load_document()?
        } else {
            serde_json::json!({"schemaVersion":3,"connections":[],"snippets":[]})
        };
        document["connections"] = value.clone();
        self.save_document(&document)
    }
    fn save_document(&self, value: &serde_json::Value) -> Result<(), String> {
        self.save_document_inner(value, true)
    }
    fn save_document_inner(
        &self,
        value: &serde_json::Value,
        overwrite: bool,
    ) -> Result<(), String> {
        validate_document(value)?;
        let key = self.key.as_ref().ok_or("Kho đang khóa")?;
        let cipher = Aes256Gcm::new_from_slice(key.as_ref()).map_err(|_| "Khóa không hợp lệ")?;
        let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
        let clear = Zeroizing::new(serde_json::to_vec(value).map_err(|e| e.to_string())?);
        let encrypted = cipher
            .encrypt(&nonce, clear.as_slice())
            .map_err(|_| "Không mã hóa được kho")?;
        let parent = self.path.parent().ok_or("Đường dẫn kho không hợp lệ")?;
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        let mut tmp = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
        for bytes in [HEADER, &self.salt, nonce.as_slice(), &encrypted] {
            tmp.write_all(bytes).map_err(|e| e.to_string())?;
        }
        tmp.as_file().sync_all().map_err(|e| e.to_string())?;
        if overwrite {
            tmp.persist(&self.path).map_err(|e| e.to_string())?;
        } else {
            tmp.persist_noclobber(&self.path)
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }
    pub fn compare_and_save(
        &self,
        value: &serde_json::Value,
        expected: &serde_json::Value,
    ) -> Result<(), String> {
        if &self.load()? != expected {
            return Err(
                "Danh sách đã được sửa ở tab khác. Đã tải lại; hãy kiểm tra trước khi lưu lại."
                    .into(),
            );
        }
        let mut value = value.clone();
        let old = self.load_document()?;
        for item in value
            .as_array_mut()
            .ok_or("Danh sách kết nối không hợp lệ")?
        {
            if item.get("password").is_some() || item.get("passphrase").is_some() {
                return Err("Dùng biểu mẫu credential riêng".into());
            }
            let previous = old["connections"]
                .as_array()
                .ok_or("Kho không hợp lệ")?
                .iter()
                .find(|c| {
                    same_profile(c, item)
                        && ["host", "user", "port"]
                            .iter()
                            .all(|key| c[*key] == item[*key])
                        && ["keyPath", "jumpHost"].iter().all(|key| {
                            c[*key].as_str().unwrap_or("") == item[*key].as_str().unwrap_or("")
                        })
                });
            for field in ["hasPassword", "hasPassphrase", "credentialVersion"] {
                item.as_object_mut()
                    .ok_or("Kết nối không hợp lệ")?
                    .remove(field);
            }
            if let Some(previous) = previous {
                for field in ["password", "passphrase", "credentialVersion"] {
                    if let Some(secret) = previous.get(field) {
                        item[field] = secret.clone();
                    }
                }
            }
        }
        self.save(&value)
    }
    fn save_snippets(
        &self,
        snippets: serde_json::Value,
        expected: serde_json::Value,
    ) -> Result<(), String> {
        validate_snippets(&snippets)?;
        let mut document = self.load_document()?;
        if document["snippets"] != expected {
            return Err("Lệnh nhanh đã đổi ở tab khác; hãy tải lại trước khi lưu".into());
        }
        document["snippets"] = snippets;
        self.save_document(&document)
    }
}
fn same_profile(a: &serde_json::Value, b: &serde_json::Value) -> bool {
    match (a["id"].as_str(), b["id"].as_str()) {
        (Some(a), Some(b)) => a == b,
        (None, None) => a["host"] == b["host"] && a["user"] == b["user"] && a["port"] == b["port"],
        _ => false,
    }
}
fn public_connections(value: &serde_json::Value) -> serde_json::Value {
    let mut value = value.clone();
    if let Some(items) = value.as_array_mut() {
        for item in items {
            for (field, flag) in [("password", "hasPassword"), ("passphrase", "hasPassphrase")] {
                let present = item[field].as_str().is_some_and(|s| !s.is_empty());
                if let Some(object) = item.as_object_mut() {
                    object.remove(field);
                    object.remove(flag);
                    if present {
                        object.insert(flag.into(), true.into());
                    }
                }
            }
        }
    }
    value
}
fn settings(document: &serde_json::Value) -> serde_json::Value {
    document
        .get("settings")
        .cloned()
        .unwrap_or_else(|| serde_json::json!({"idleMinutes":15,"persistentSession":false}))
}
fn validate_settings(value: &serde_json::Value) -> Result<(), String> {
    let object = value.as_object().ok_or("Cài đặt không hợp lệ")?;
    if object.len() != 2
        || !matches!(value["idleMinutes"].as_u64(), Some(1..=240))
        || !value["persistentSession"].is_boolean()
    {
        return Err("Cài đặt không hợp lệ".into());
    }
    Ok(())
}
fn validate_document(value: &serde_json::Value) -> Result<(), String> {
    if value
        .as_object()
        .ok_or("Dữ liệu kho không hợp lệ")?
        .keys()
        .any(|key| {
            !["schemaVersion", "connections", "snippets", "settings"].contains(&key.as_str())
        })
    {
        return Err("Kho có trường dữ liệu chưa được hỗ trợ".into());
    }
    if value["schemaVersion"] != 3 {
        return Err("Phiên bản dữ liệu kho không hỗ trợ".into());
    }
    validate(&value["connections"])?;
    validate_snippets(&value["snippets"])?;
    validate_settings(&settings(value))?;
    if serde_json::to_vec(value).map_err(|e| e.to_string())?.len() > 2 * 1024 * 1024 {
        return Err("Kho quá lớn".into());
    }
    Ok(())
}
fn validate_snippets(value: &serde_json::Value) -> Result<(), String> {
    let items = value
        .as_array()
        .ok_or("Danh sách lệnh nhanh không hợp lệ")?;
    if items.len() > 500 {
        return Err("Tối đa 500 lệnh nhanh".into());
    }
    let mut ids = std::collections::HashSet::new();
    for item in items {
        let id = item["id"].as_str().ok_or("Thiếu ID lệnh nhanh")?;
        crate::validate_id(id)?;
        if !ids.insert(id) {
            return Err("ID lệnh nhanh bị trùng".into());
        }
        for (field, limit) in [("name", 120), ("command", 65536)] {
            let text = item[field]
                .as_str()
                .ok_or("Thiếu tên/nội dung lệnh nhanh")?;
            if text.trim().is_empty()
                || text.len() > limit
                || text.chars().any(|c| {
                    (c.is_control() && (field == "name" || !['\n', '\r', '\t'].contains(&c)))
                        || ('\u{202a}'..='\u{202e}').contains(&c)
                        || ('\u{2066}'..='\u{2069}').contains(&c)
                })
            {
                return Err("Lệnh nhanh rỗng, quá dài hoặc có ký tự điều khiển".into());
            }
        }
        if item
            .as_object()
            .ok_or("Lệnh nhanh không hợp lệ")?
            .keys()
            .any(|key| !["id", "name", "command", "group"].contains(&key.as_str()))
        {
            return Err("Trường lệnh nhanh không hỗ trợ".into());
        }
        if let Some(group) = item.get("group") {
            let group = group.as_str().ok_or("Nhóm lệnh nhanh không hợp lệ")?;
            if group.len() > 120
                || group.chars().any(|c| {
                    c.is_control()
                        || ('\u{202a}'..='\u{202e}').contains(&c)
                        || ('\u{2066}'..='\u{2069}').contains(&c)
                })
            {
                return Err("Nhóm lệnh nhanh quá dài hoặc có ký tự điều khiển".into());
            }
        }
    }
    if serde_json::to_vec(value).map_err(|e| e.to_string())?.len() > 1024 * 1024 {
        return Err("Kho lệnh nhanh quá lớn".into());
    }
    Ok(())
}
/// Optional per-profile metadata shared with the Electron reference app. Every
/// field is a plain string/number so older schema-3 binaries still accept it.
fn validate_profile_metadata(item: &serde_json::Value) -> Result<(), String> {
    let bounded = |field: &str, min: u64, max: u64| {
        item.get(field)
            .is_none_or(|v| v.as_u64().is_some_and(|n| (min..=max).contains(&n)))
    };
    if !bounded("favorite", 0, 1) {
        return Err("Đánh dấu yêu thích không hợp lệ".into());
    }
    if !bounded("connectTimeout", 0, 300) {
        return Err("Timeout kết nối cần 0–300 giây (0 = mặc định)".into());
    }
    if !bounded("keepaliveInterval", 0, 3600) {
        return Err("Keepalive cần 0–3600 giây (0 = tắt)".into());
    }
    if !bounded("lastUsedAt", 0, u64::MAX) || !bounded("useCount", 0, u64::MAX) {
        return Err("Thống kê sử dụng không hợp lệ".into());
    }
    if let Some(color) = item.get("color") {
        let color = color.as_str().ok_or("Màu không hợp lệ")?;
        if !color.is_empty()
            && !(color.len() == 7
                && color.starts_with('#')
                && color[1..].bytes().all(|b| b.is_ascii_hexdigit()))
        {
            return Err("Màu cần dạng #rrggbb".into());
        }
    }
    if let Some(tags) = item.get("tags") {
        let tags = tags.as_str().ok_or("Tags không hợp lệ")?;
        if tags.len() > 512
            || tags.split(',').filter(|t| !t.trim().is_empty()).count() > 20
            || tags.chars().any(|c| {
                c.is_control()
                    || ('\u{202a}'..='\u{202e}').contains(&c)
                    || ('\u{2066}'..='\u{2069}').contains(&c)
            })
        {
            return Err("Tags tối đa 20 mục, 512 byte, không có ký tự điều khiển".into());
        }
    }
    Ok(())
}
fn validate(value: &serde_json::Value) -> Result<(), String> {
    let items = value.as_array().ok_or("Danh sách kết nối không hợp lệ")?;
    if items.len() > 1000 {
        return Err("Tối đa 1000 kết nối".into());
    }
    for item in items {
        crate::command(
            item["host"].as_str().ok_or("Thiếu host")?,
            item["user"].as_str().ok_or("Thiếu user")?,
            item["port"]
                .as_u64()
                .filter(|p| (1..=65535).contains(p))
                .ok_or("Cổng không hợp lệ")? as u16,
        )?;
        if item["host"].as_str().is_none_or(str::is_empty) {
            return Err("Thiếu host".into());
        }
        if item.get("environment").is_some()
            && !matches!(
                item["environment"].as_str(),
                Some("" | "development" | "staging" | "production")
            )
        {
            return Err("Môi trường không hợp lệ".into());
        }
        if item.get("persistentSession").is_some()
            && !matches!(item["persistentSession"].as_str(), Some("" | "on" | "off"))
        {
            return Err("Tùy chọn phiên bền không hợp lệ".into());
        }
        if item.get("tmuxName").is_some_and(|v| {
            v.as_str()
                .is_none_or(|s| !s.is_empty() && crate::validate_id(s).is_err())
        }) {
            return Err("Tên tmux không hợp lệ".into());
        }
        validate_profile_metadata(item)?;
        for field in ["password", "passphrase"] {
            if item[field]
                .as_str()
                .is_some_and(|s| s.contains(['\n', '\r', '\0']))
            {
                return Err("Credential không hợp lệ".into());
            }
        }
        for field in ["host", "user"] {
            if !item[field].is_string() {
                return Err("Thiếu host/user".into());
            }
        }
        if !matches!(item["port"].as_u64(), Some(1..=65535)) {
            return Err("Cổng không hợp lệ".into());
        }
        for (field, v) in item.as_object().ok_or("Kết nối không hợp lệ")? {
            if field == "tunnels" {
                let tunnels: Vec<crate::tunnel::Tunnel> = serde_json::from_value(v.clone())
                    .map_err(|_| "Danh sách tunnel không hợp lệ")?;
                crate::tunnel::validate_all(&tunnels)?;
                continue;
            }
            if let Some(s) = v.as_str() {
                if s.len() > 4096 || s.contains('\0') {
                    return Err("Trường quá dài".into());
                }
            } else if !v.is_number() {
                return Err("Trường không hợp lệ".into());
            }
        }
    }
    let mut endpoints = std::collections::HashSet::new();
    let mut ids = std::collections::HashSet::new();
    for item in items {
        if let Some(id) = item.get("id") {
            let id = id.as_str().ok_or("ID không hợp lệ")?;
            crate::validate_id(id)?;
            if !ids.insert(id) {
                return Err("ID kết nối bị trùng".into());
            }
            continue;
        }
        if !endpoints.insert((
            item["host"].as_str(),
            item["user"].as_str(),
            item["port"].as_u64(),
        )) {
            return Err("Endpoint kết nối bị trùng".into());
        }
    }
    if serde_json::to_vec(value).map_err(|e| e.to_string())?.len() > 1024 * 1024 {
        return Err("Kho quá lớn".into());
    }
    Ok(())
}
#[tauri::command]
pub fn vault_unlock(password: String, store: tauri::State<Store>) -> Result<(), String> {
    let password = Zeroizing::new(password);
    store
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .open_existing(&password)
}
#[tauri::command]
pub fn vault_status(store: tauri::State<Store>) -> Result<serde_json::Value, String> {
    let vault = store.0.lock().map_err(|e| e.to_string())?;
    Ok(serde_json::json!({"exists":vault.exists()?}))
}
#[tauri::command]
pub fn vault_create(
    password: String,
    confirmation: String,
    store: tauri::State<Store>,
) -> Result<(), String> {
    let password = Zeroizing::new(password);
    let confirmation = Zeroizing::new(confirmation);
    store
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .create(&password, &confirmation)
}
#[tauri::command]
pub fn vault_load(store: tauri::State<Store>) -> Result<serde_json::Value, String> {
    store.0.lock().map_err(|e| e.to_string())?.load()
}
#[tauri::command]
pub fn vault_save(
    connections: serde_json::Value,
    expected: serde_json::Value,
    store: tauri::State<Store>,
) -> Result<(), String> {
    store
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .compare_and_save(&connections, &expected)
}
#[tauri::command]
pub fn vault_credentials(
    target: serde_json::Value,
    password: String,
    passphrase: String,
    expected: serde_json::Value,
    store: tauri::State<Store>,
) -> Result<(), String> {
    let password = Zeroizing::new(password);
    let passphrase = Zeroizing::new(passphrase);
    store.0.lock().map_err(|e| e.to_string())?.save_credentials(
        &target,
        &password,
        &passphrase,
        &expected,
    )
}
#[tauri::command]
pub fn vault_duplicate(
    target: serde_json::Value,
    expected: serde_json::Value,
    store: tauri::State<Store>,
) -> Result<(), String> {
    store
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .duplicate(&target, &expected)
}
#[tauri::command]
pub fn vault_mark_used(id: String, store: tauri::State<Store>) -> Result<(), String> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis() as u64;
    store
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .mark_used(&id, now)
}
#[tauri::command]
pub fn settings_load(store: tauri::State<Store>) -> Result<serde_json::Value, String> {
    Ok(settings(
        &store.0.lock().map_err(|e| e.to_string())?.load_document()?,
    ))
}
#[tauri::command]
pub fn settings_save(
    value: serde_json::Value,
    expected: serde_json::Value,
    store: tauri::State<Store>,
) -> Result<(), String> {
    store
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .save_settings(&value, &expected)
}
#[tauri::command]
pub fn snippets_load(store: tauri::State<Store>) -> Result<serde_json::Value, String> {
    Ok(store.0.lock().map_err(|e| e.to_string())?.load_document()?["snippets"].clone())
}
#[tauri::command]
pub fn snippets_save(
    snippets: serde_json::Value,
    expected: serde_json::Value,
    store: tauri::State<Store>,
) -> Result<(), String> {
    store
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .save_snippets(snippets, expected)
}
#[tauri::command]
pub fn vault_change_password(password: String, store: tauri::State<Store>) -> Result<(), String> {
    let password = Zeroizing::new(password);
    store
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .change_password(&password)
}
#[tauri::command]
pub fn vault_backup(password: String, store: tauri::State<Store>) -> Result<Vec<u8>, String> {
    let password = Zeroizing::new(password);
    store.0.lock().map_err(|e| e.to_string())?.backup(&password)
}
pub(super) fn write_export(
    path: &std::path::Path,
    bytes: &[u8],
    vault_path: &std::path::Path,
) -> Result<(), String> {
    if path
        .canonicalize()
        .ok()
        .zip(vault_path.canonicalize().ok())
        .is_some_and(|(a, b)| a == b)
    {
        return Err("Không ghi đè lên kho đang dùng".into());
    }
    if std::fs::symlink_metadata(path).is_ok_and(|m| m.file_type().is_symlink()) {
        return Err("Không ghi file qua symlink".into());
    }
    let mut file = tempfile::NamedTempFile::new_in(path.parent().ok_or("Thiếu thư mục backup")?)
        .map_err(|e| e.to_string())?;
    file.write_all(bytes).map_err(|e| e.to_string())?;
    file.as_file().sync_all().map_err(|e| e.to_string())?;
    file.persist(path).map_err(|e| e.to_string())?;
    Ok(())
}
fn read_backup(path: &std::path::Path) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    std::fs::File::open(path)
        .map_err(|e| e.to_string())?
        .take(MAX + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX {
        return Err("Backup quá 4 MiB".into());
    }
    Ok(bytes)
}
#[tauri::command]
pub async fn vault_backup_file(
    password: String,
    store: tauri::State<'_, Store>,
) -> Result<bool, String> {
    let password = Zeroizing::new(password);
    if store.0.lock().map_err(|e| e.to_string())?.key.is_none() {
        return Err("Kho đang khóa".into());
    }
    let Some(file) = rfd::AsyncFileDialog::new()
        .set_title("Lưu backup mã hóa")
        .add_filter("Teminal backup", &["enc"])
        .set_file_name("Teminal_rust-backup.enc")
        .save_file()
        .await
    else {
        return Ok(false);
    };
    let vault = store.0.lock().map_err(|e| e.to_string())?;
    let bytes = vault.backup(&password)?;
    write_export(file.path(), &bytes, &vault.path)?;
    Ok(true)
}
#[tauri::command]
pub async fn vault_restore_file(
    password: String,
    store: tauri::State<'_, Store>,
) -> Result<Option<usize>, String> {
    let password = Zeroizing::new(password);
    if store.0.lock().map_err(|e| e.to_string())?.key.is_none() {
        return Err("Kho đang khóa".into());
    }
    let Some(file) = rfd::AsyncFileDialog::new()
        .set_title("Mở backup mã hóa")
        .add_filter("Teminal backup", &["enc"])
        .pick_file()
        .await
    else {
        return Ok(None);
    };
    let bytes = read_backup(file.path())?;
    let vault = store.0.lock().map_err(|e| e.to_string())?;
    Ok(Some(vault.restore(&bytes, &password)?))
}
#[tauri::command]
pub fn vault_restore(
    bytes: Vec<u8>,
    password: String,
    store: tauri::State<Store>,
) -> Result<usize, String> {
    let password = Zeroizing::new(password);
    store
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .restore(&bytes, &password)
}
#[tauri::command]
pub fn vault_activity(store: tauri::State<Store>) -> Result<(), String> {
    let mut v = store.0.lock().map_err(|e| e.to_string())?;
    if v.key.is_some() {
        v.last_activity = Instant::now();
    }
    Ok(())
}
#[tauri::command]
pub fn vault_idle(minutes: u64, store: tauri::State<Store>) -> Result<(), String> {
    if !(1..=240).contains(&minutes) {
        return Err("Thời gian tự khóa: 1–240 phút".into());
    }
    let mut vault = store.0.lock().map_err(|e| e.to_string())?;
    let expected = settings(&vault.load_document()?);
    let mut value = expected.clone();
    value["idleMinutes"] = minutes.into();
    vault.save_settings(&value, &expected)
}
#[cfg(test)]
mod tests {
    #[test]
    fn create_and_open_are_distinct_and_never_clobber() -> Result<(), String> {
        let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
        let mut vault = Vault::new(dir.path().join("vault.enc"));
        assert!(!vault.exists()?);
        assert!(vault.open_existing("fixture-password").is_err());
        assert!(vault
            .create("fixture-password", "different-password")
            .is_err());
        assert!(!vault.exists()?);
        vault.create("fixture-password", "fixture-password")?;
        let before = std::fs::read(&vault.path).map_err(|e| e.to_string())?;
        assert!(vault
            .save_document_inner(
                &serde_json::json!({"schemaVersion":3,"connections":[],"snippets":[]}),
                false
            )
            .is_err());
        vault.key = None;
        assert!(vault
            .create("fixture-password", "fixture-password")
            .is_err());
        assert!(vault.open_existing("wrong-password").is_err());
        assert_eq!(
            std::fs::read(&vault.path).map_err(|e| e.to_string())?,
            before
        );
        vault.open_existing("fixture-password")?;
        vault.key = None;
        std::fs::remove_file(&vault.path).map_err(|e| e.to_string())?;
        std::fs::create_dir(&vault.path).map_err(|e| e.to_string())?;
        assert!(vault.exists().is_err());
        Ok(())
    }
    #[test]
    fn credentials_settings_duplicate_and_backup_keep_secrets_in_rust() -> Result<(), String> {
        let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
        let mut vault = Vault::new(dir.path().join("Tiếng Việt.enc"));
        vault.unlock("original-password")?;
        let profile = serde_json::json!({"id":"profile-1","host":"server","user":"alice","port":22,"name":"Máy chủ","group":"Việt Nam","notes":"ghi chú 🚀","environment":"production","onConnect":"printf hello","defaultDirectory":"/srv/test","tmuxName":"work-1","persistentSession":"on","keyPath":"","jumpHost":""});
        vault.compare_and_save(&serde_json::json!([profile]), &serde_json::json!([]))?;
        let before = vault.load()?;
        vault.save_credentials(
            &before[0],
            "PRIVATE_PASSWORD",
            "PRIVATE_PASSPHRASE",
            &before,
        )?;
        let public = vault.load()?;
        assert_eq!(public[0]["hasPassword"], true);
        assert_eq!(public[0]["hasPassphrase"], true);
        assert!(!public.to_string().contains("PRIVATE_"));
        assert!(public[0].get("password").is_none());
        assert_eq!(
            vault.credential("server", "alice", 22, "", "", Some("profile-1"))?,
            "PRIVATE_PASSWORD"
        );
        assert_eq!(
            vault.credential("evil", "alice", 22, "", "", Some("profile-1"))?,
            ""
        );
        assert_eq!(
            vault.credential("server", "alice", 22, "", "other", Some("profile-1"))?,
            ""
        );
        assert!(vault
            .save_credentials(&before[0], "new", "", &before)
            .is_err());
        let mut edit = public.clone();
        edit[0]["notes"] = "ghi chú mới".into();
        vault.compare_and_save(&edit, &public)?;
        assert_eq!(
            vault.credential("server", "alice", 22, "", "", Some("profile-1"))?,
            "PRIVATE_PASSWORD"
        );
        let mut injected = vault.load()?;
        injected[0]["password"] = "injected".into();
        assert!(vault.compare_and_save(&injected, &vault.load()?).is_err());
        vault.duplicate(&profile, &vault.load()?)?;
        let copies = vault.load()?;
        assert_eq!(copies.as_array().unwrap().len(), 2);
        assert_ne!(copies[0]["id"], copies[1]["id"]);
        assert_eq!(copies[1]["hasPassword"], true);
        assert_eq!(vault.credential("server", "alice", 22, "", "", None)?, "");
        let initial = settings(&vault.load_document()?);
        let config = serde_json::json!({"idleMinutes":37,"persistentSession":true});
        vault.save_settings(&config, &initial)?;
        assert!(vault.save_settings(&initial, &initial).is_err());
        let snippets = serde_json::json!([{"id":"s1","name":"Test","command":"echo hello"}]);
        vault.save_snippets(snippets.clone(), serde_json::json!([]))?;
        let backup = vault.backup("backup-password")?;
        let mut exported = Vault::new(dir.path().join("export.enc"));
        std::fs::write(&exported.path, &backup).map_err(|e| e.to_string())?;
        exported.unlock("backup-password")?;
        assert!(exported.load_document()?["connections"][0]
            .get("password")
            .is_none());
        assert!(exported.load_document()?["connections"][0]
            .get("passphrase")
            .is_none());
        assert_eq!(exported.load_document()?["settings"], config);
        assert_eq!(exported.load_document()?["snippets"], snippets);
        vault.change_password("replacement-password")?;
        vault.key = None;
        assert!(vault.unlock("original-password").is_err());
        vault.unlock("replacement-password")?;
        assert_eq!(vault.idle_minutes, 37);
        assert_eq!(vault.load_document()?["settings"], config);
        assert_eq!(
            vault.credential("server", "alice", 22, "", "", Some("profile-1"))?,
            "PRIVATE_PASSWORD"
        );
        assert!(
            !String::from_utf8_lossy(&std::fs::read(&vault.path).map_err(|e| e.to_string())?)
                .contains("PRIVATE_PASSWORD")
        );
        let mut restored = Vault::new(dir.path().join("restore.enc"));
        restored.unlock("restored-password")?;
        assert_eq!(restored.restore(&backup, "backup-password")?, 3);
        assert_eq!(restored.restore(&backup, "backup-password")?, 0);
        assert_eq!(restored.load()?[0]["notes"], "ghi chú mới");
        let expected = vault.load()?;
        vault.save_credentials(&expected[0], "", "", &expected)?;
        assert!(vault.load()?[0].get("hasPassword").is_none());
        let snap = vault.load()?;
        let mut moved = snap.clone();
        moved[1]["host"] = "different".into();
        vault.compare_and_save(&moved, &snap)?;
        assert_eq!(
            vault.credential("different", "alice", 22, "", "", copies[1]["id"].as_str())?,
            ""
        );
        Ok(())
    }
    #[cfg(windows)]
    #[test]
    fn rekey_write_failure_preserves_old_key_and_file() -> Result<(), String> {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
        let mut vault = Vault::new(dir.path().join("vault.enc"));
        vault.unlock("original-password")?;
        let before = std::fs::read(&vault.path).map_err(|e| e.to_string())?;
        let guard = std::fs::OpenOptions::new()
            .read(true)
            .share_mode(1)
            .open(&vault.path)
            .map_err(|e| e.to_string())?;
        assert!(vault.change_password("replacement-password").is_err());
        assert_eq!(vault.load()?, serde_json::json!([]));
        drop(guard);
        assert_eq!(
            std::fs::read(&vault.path).map_err(|e| e.to_string())?,
            before
        );
        vault.key = None;
        vault.unlock("original-password")?;
        Ok(())
    }
    #[test]
    fn backup_files_are_atomic_bounded_and_cannot_replace_live_vault() -> Result<(), String> {
        let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
        let vault = dir.path().join("vault.enc");
        std::fs::write(&vault, b"live vault").map_err(|e| e.to_string())?;
        assert!(super::write_export(&vault, b"backup", &vault).is_err());
        assert_eq!(super::read_backup(&vault)?, b"live vault");
        let backup = dir.path().join("Tiếng Việt.enc");
        super::write_export(&backup, b"first", &vault)?;
        super::write_export(&backup, b"replacement", &vault)?;
        assert_eq!(super::read_backup(&backup)?, b"replacement");
        let huge = std::fs::File::create(&backup).map_err(|e| e.to_string())?;
        huge.set_len(super::MAX + 1).map_err(|e| e.to_string())?;
        assert!(super::read_backup(&backup).is_err());
        Ok(())
    }
    use super::*;
    #[test]
    fn legacy_vault_migration_preserves_sections_and_backup() -> Result<(), String> {
        let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
        let mut vault = Vault::new(dir.path().join("legacy.enc"));
        vault.unlock("original-password")?;
        let connections = serde_json::json!([{"host":"legacy-host", "user":"root", "port":22}]);
        let key = vault.key.as_ref().ok_or("key missing")?;
        let cipher = Aes256Gcm::new_from_slice(key.as_ref()).map_err(|e| e.to_string())?;
        let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
        for payload in [
            connections.clone(),
            serde_json::json!({"schemaVersion":2,"connections":connections,"snippets":[]}),
        ] {
            let ciphertext = cipher
                .encrypt(
                    &nonce,
                    serde_json::to_vec(&payload)
                        .map_err(|e| e.to_string())?
                        .as_slice(),
                )
                .map_err(|e| e.to_string())?;
            let mut legacy = Vec::new();
            for bytes in [HEADER, &vault.salt, nonce.as_slice(), &ciphertext] {
                legacy.extend_from_slice(bytes);
            }
            std::fs::write(&vault.path, legacy).map_err(|e| e.to_string())?;
            vault.key = None;
            vault.unlock("original-password")?;
            assert_eq!(vault.load()?, connections);
            assert_eq!(vault.load_document()?["snippets"], serde_json::json!([]));
            assert_eq!(vault.load_document()?["schemaVersion"], 3);
        }
        let snippets = serde_json::json!([{"id":"snippet-1","name":"Kiểm tra","command":"printf 'PRIVATE_SNIPPET_VALUE'"}]);
        vault.save_snippets(snippets.clone(), serde_json::json!([]))?;
        vault.compare_and_save(&connections, &connections)?;
        assert_eq!(vault.load_document()?["snippets"], snippets);
        let before = std::fs::read(&vault.path).map_err(|e| e.to_string())?;
        assert!(!String::from_utf8_lossy(&before).contains("PRIVATE_SNIPPET_VALUE"));
        assert!(vault
            .save_snippets(serde_json::json!([]), serde_json::json!([]))
            .is_err());
        assert_eq!(
            std::fs::read(&vault.path).map_err(|e| e.to_string())?,
            before
        );
        let backup = vault.backup("backup-password")?;
        vault.change_password("replacement-password")?;
        vault.key = None;
        vault.unlock("replacement-password")?;
        assert_eq!(vault.load_document()?["snippets"], snippets);
        let mut restored = Vault::new(dir.path().join("restored.enc"));
        restored.unlock("restored-password")?;
        assert_eq!(restored.restore(&backup, "backup-password")?, 2);
        assert_eq!(restored.load()?, connections);
        assert_eq!(restored.load_document()?["snippets"], snippets);
        assert_eq!(restored.restore(&backup, "backup-password")?, 0);
        for command in ["\u{1b}[2Jrm -rf /", "echo \u{202e}hidden"] {
            assert!(validate_snippets(
                &serde_json::json!([{"id":"s","name":"bad","command":command}])
            )
            .is_err());
        }
        Ok(())
    }
    #[test]
    fn idle_expiry() {
        let mut v = Vault::new(PathBuf::from("unused"));
        let now = Instant::now();
        v.last_activity = now;
        assert!(!v.expired(now + Duration::from_secs(901)));
        v.key = Some(Zeroizing::new([0; 32]));
        assert!(!v.expired(now + Duration::from_secs(899)));
        assert!(v.expired(now + Duration::from_secs(900)));
    }
    #[test]
    fn profile_metadata_is_validated_and_usage_is_tracked() -> Result<(), String> {
        let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
        let mut vault = Vault::new(dir.path().join("vault"));
        vault.unlock("metadata-password")?;
        let profile = serde_json::json!({"id":"p-1","host":"server","user":"alice","port":22,"name":"Máy chủ","tags":"web, prod, việt","favorite":1,"color":"#e95420","connectTimeout":20,"keepaliveInterval":0});
        vault.save(&serde_json::json!([profile]))?;
        for (field, bad) in [
            ("favorite", serde_json::json!(2)),
            ("favorite", serde_json::json!(true)),
            ("color", serde_json::json!("red")),
            ("color", serde_json::json!("#12345g")),
            ("connectTimeout", serde_json::json!(301)),
            ("keepaliveInterval", serde_json::json!(-1)),
            ("tags", serde_json::json!("a\u{202e}b")),
            ("tags", serde_json::json!("x,".repeat(21))),
            ("useCount", serde_json::json!(1.5)),
        ] {
            let mut item = profile.clone();
            item[field] = bad;
            assert!(vault.save(&serde_json::json!([item])).is_err(), "{field}");
        }
        vault.mark_used("p-1", 1_700_000_000_000)?;
        vault.mark_used("p-1", 1_700_000_000_500)?;
        let loaded = vault.load()?;
        assert_eq!(loaded[0]["useCount"], 2);
        assert_eq!(loaded[0]["lastUsedAt"], 1_700_000_000_500u64);
        assert_eq!(loaded[0]["tags"], "web, prod, việt");
        assert!(vault.mark_used("missing", 1).is_err());
        assert!(vault.mark_used("bad id", 1).is_err());
        vault.duplicate(&loaded[0], &loaded)?;
        let copies = vault.load()?;
        assert_eq!(copies.as_array().map(Vec::len), Some(2));
        assert!(copies[1].get("useCount").is_none() && copies[1].get("lastUsedAt").is_none());
        assert_eq!(copies[1]["favorite"], 1);
        Ok(())
    }
    #[test]
    fn backup_restore_merges_without_overwrite() -> Result<(), String> {
        let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
        let mut source = Vault::new(dir.path().join("source"));
        source.unlock("source-password")?;
        source.save(
            &serde_json::json!([{"host":"server", "user":"root", "port":22, "name":"backup"}]),
        )?;
        let bytes = source.backup("backup-password")?;
        let mut target = Vault::new(dir.path().join("target"));
        target.unlock("target-password")?;
        assert!(target.restore(&bytes, "wrong-password").is_err());
        assert_eq!(target.load()?, serde_json::json!([]));
        assert_eq!(target.restore(&bytes, "backup-password")?, 1);
        let mut current = target.load()?;
        current[0]["name"] = serde_json::json!("local-name");
        target.save(&current)?;
        assert_eq!(target.restore(&bytes, "backup-password")?, 0);
        assert_eq!(target.load()?[0]["name"], "local-name");
        let before = std::fs::read(&target.path).map_err(|e| e.to_string())?;
        assert!(target.restore(b"broken-backup", "backup-password").is_err());
        assert_eq!(
            before,
            std::fs::read(&target.path).map_err(|e| e.to_string())?
        );
        Ok(())
    }
    #[test]
    fn encrypted_roundtrip_and_tamper() -> Result<(), String> {
        let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
        let mut vault = Vault::new(dir.path().join("vault.enc"));
        vault.unlock("correct-password")?;
        let data = serde_json::json!([{"host":"private-host", "user":"root", "port":22}]);
        vault.save(&data)?;
        let before_conflict = std::fs::read(&vault.path).map_err(|e| e.to_string())?;
        assert!(vault
            .compare_and_save(&serde_json::json!([]), &serde_json::json!([]))
            .is_err());
        assert_eq!(
            before_conflict,
            std::fs::read(&vault.path).map_err(|e| e.to_string())?
        );
        let first = std::fs::read(&vault.path).map_err(|e| e.to_string())?;
        assert!(!String::from_utf8_lossy(&first).contains("private-host"));
        vault.save(&data)?;
        assert_ne!(
            first,
            std::fs::read(&vault.path).map_err(|e| e.to_string())?
        );
        vault.key = None;
        assert!(vault.load().is_err());
        assert!(vault.unlock("wrong-password").is_err());
        vault.unlock("correct-password")?;
        assert_eq!(vault.load()?, data);
        vault.change_password("replacement-password")?;
        vault.key = None;
        assert!(vault.unlock("correct-password").is_err());
        vault.unlock("replacement-password")?;
        assert_eq!(vault.load()?, data);
        let mut bytes = vault.read()?;
        let n = bytes.len();
        bytes[n - 1] ^= 1;
        std::fs::write(&vault.path, bytes).map_err(|e| e.to_string())?;
        assert!(vault.load().is_err());
        Ok(())
    }
    #[test]
    fn snippet_groups_survive_rekey_backup_and_reject_invalid_metadata() -> Result<(), String> {
        let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
        let mut vault = Vault::new(dir.path().join("group.enc"));
        vault.unlock("group-test-password")?;
        let snippets = serde_json::json!([{"id":"group-one","name":"Tên Việt","command":"printf '${VALUE}'","group":"Vận hành"}]);
        vault.save_snippets(snippets.clone(), serde_json::json!([]))?;
        vault.change_password("group-new-password")?;
        assert_eq!(vault.load_document()?["snippets"], snippets);
        let backup = vault.backup("group-backup-password")?;
        let mut restored = Vault::new(dir.path().join("restore.enc"));
        restored.unlock("restore-test-password")?;
        restored.restore(&backup, "group-backup-password")?;
        assert_eq!(restored.load_document()?["snippets"], snippets);
        for group in [
            serde_json::json!(42),
            serde_json::json!("line\nbreak"),
            serde_json::json!("\u{202e}hidden"),
            serde_json::json!("a".repeat(121)),
        ] {
            let mut bad = snippets.clone();
            bad[0]["group"] = group;
            assert!(validate_snippets(&bad).is_err());
        }
        Ok(())
    }
    #[test]
    fn tunnel_profiles_survive_rekey_backup_and_reject_invalid_lists() -> Result<(), String> {
        let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
        let mut vault = Vault::new(dir.path().join("tunnels.enc"));
        vault.unlock("tunnel-test-password")?;
        let profiles = serde_json::json!([{"id":"tunnel-profile","host":"example.test","user":"alice","port":22,"tunnels":[{"kind":"local","listenPort":8080,"targetHost":"127.0.0.1","targetPort":80},{"kind":"dynamic","listenPort":1080,"targetHost":"127.0.0.1","targetPort":80}]}]);
        vault.save(&profiles)?;
        vault.change_password("tunnel-new-password")?;
        assert_eq!(vault.load()?, profiles);
        let backup = vault.backup("tunnel-backup-password")?;
        let mut restored = Vault::new(dir.path().join("restored.enc"));
        restored.unlock("tunnel-restore-password")?;
        restored.restore(&backup, "tunnel-backup-password")?;
        assert_eq!(restored.load()?, profiles);
        let before = std::fs::read(&vault.path).unwrap();
        for invalid in [
            serde_json::json!("not-array"),
            serde_json::json!([{"kind":"local","listenPort":0,"targetHost":"127.0.0.1","targetPort":80}]),
            serde_json::json!([{"kind":"dynamic","listenPort":1080,"targetHost":"127.0.0.1","targetPort":80,"password":"forbidden"}]),
        ] {
            let mut bad = profiles.clone();
            bad[0]["tunnels"] = invalid;
            assert!(vault.save(&bad).is_err());
            assert_eq!(std::fs::read(&vault.path).unwrap(), before);
        }
        Ok(())
    }
    #[test]
    #[ignore = "R03 isolated fixture operator, not native picker evidence"]
    fn r03_picker_fixture() -> Result<(), String> {
        let base = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../test-artifacts/r03-picker")
            .canonicalize()
            .map_err(|e| e.to_string())?;
        let run = PathBuf::from(
            std::env::var_os("TEMINAL_R03_FIXTURE_DIR").ok_or("missing fixture dir")?,
        )
        .canonicalize()
        .map_err(|e| e.to_string())?;
        if run.parent() != Some(base.as_path())
            || !run
                .file_name()
                .is_some_and(|name| name.to_string_lossy().starts_with("followup-"))
        {
            return Err("R03 fixture must be a fresh followup directory".into());
        }
        let step = std::env::var("TEMINAL_R03_FIXTURE_STEP").map_err(|e| e.to_string())?;
        let data = run.join("app-data");
        let mut vault = Vault::new(data.join("vault.enc"));
        let password = "r03-isolated-fixture-password";
        if step == "seed" {
            if vault.path.exists() {
                return Err("Refusing to overwrite an existing fixture vault".into());
            }
            vault.unlock(password)?;
            vault.save(&serde_json::json!([{"id":"r03-a","name":"R03 Tiếng Việt 🚀","host":"r03-a.invalid","user":"fixture","port":22,"notes":"bản gốc","password":"R03_FIXTURE_SECRET_NEVER_EXPORT","credentialVersion":1,"tunnels":[]}]))?;
            vault.save_snippets(serde_json::json!([{"id":"r03-snippet","name":"R03 mẫu","command":"echo R03","group":"Kiểm thử"}]),serde_json::json!([]))?;
            let expected = settings(&vault.load_document()?);
            vault.save_settings(
                &serde_json::json!({"idleMinutes":2,"persistentSession":false}),
                &expected,
            )?;
        } else if step == "mutate" {
            vault.unlock(password)?;
            let mut document = vault.load_document()?;
            if document["connections"].as_array().map(Vec::len) != Some(1)
                || document["connections"][0]["notes"] != "bản gốc"
            {
                return Err("Refusing to mutate an already changed fixture".into());
            }
            document["connections"][0]["notes"] = "bản địa phương".into();
            document["connections"].as_array_mut().ok_or("missing list")?.push(serde_json::json!({"id":"r03-b","name":"R03 B","host":"r03-b.invalid","user":"fixture","port":22}));
            document["snippets"] = serde_json::json!([]);
            document["settings"] = serde_json::json!({"idleMinutes":1,"persistentSession":false});
            vault.save_document(&document)?;
        } else if step == "verify-backup" {
            let file = PathBuf::from(
                std::env::var_os("TEMINAL_R03_BACKUP_FILE").ok_or("missing backup path")?,
            )
            .canonicalize()
            .map_err(|e| e.to_string())?;
            if !file.starts_with(&run) || file == data.join("vault.enc") {
                return Err("Backup must be an exported fixture file under the run".into());
            }
            let mut backup = Vault::new(file);
            backup.unlock("r03-backup-fixture-password")?;
            let document = backup.load_document()?;
            assert_eq!(document["connections"].as_array().unwrap().len(), 1);
            assert_eq!(document["connections"][0]["notes"], "bản gốc");
            assert!(document["connections"][0].get("password").is_none());
            assert!(document["connections"][0].get("passphrase").is_none());
            assert_eq!(document["snippets"][0]["id"], "r03-snippet");
            assert_eq!(document["settings"]["idleMinutes"], 2);
        } else if step == "verify-live" {
            vault.unlock(password)?;
            let document = vault.load_document()?;
            assert_eq!(document["connections"].as_array().unwrap().len(), 2);
            assert_eq!(document["connections"][0]["notes"], "bản địa phương");
            assert_eq!(document["connections"][1]["id"], "r03-b");
            assert!(document["connections"][0].get("password").is_some());
            assert_eq!(document["snippets"][0]["id"], "r03-snippet");
            let expected_idle = match std::env::var("TEMINAL_R03_EXPECT_IDLE").as_deref() {
                Ok("10") => 10,
                Ok("1") | Err(_) => 1,
                _ => return Err("Expected fixture idle must be 1 or 10".into()),
            };
            assert_eq!(document["settings"]["idleMinutes"], expected_idle);
        } else {
            return Err("Unknown fixture operation".into());
        }
        std::fs::write(run.join(format!("fixture-{step}.json")),serde_json::to_vec_pretty(&serde_json::json!({"step":step,"fixtureOnly":true,"nativePickerProof":false,"ok":true})).map_err(|e|e.to_string())?).map_err(|e|e.to_string())?;
        Ok(())
    }
}
