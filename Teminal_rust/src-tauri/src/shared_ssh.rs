use crate::{host_keys, vault, OpenRequest, Terminal};
use portable_pty::PtySize;
use russh::{client, keys, ChannelMsg};
use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::Duration,
};
use tauri::{ipc::Channel, State};
use tokio::sync::{mpsc, oneshot, watch};
use zeroize::Zeroizing;

type Reply = oneshot::Sender<Result<(), String>>;
enum Input {
    Write(String, Reply),
    Resize(PtySize, Reply),
}
pub struct Entry {
    lifetime: Arc<()>,
    stop: watch::Sender<bool>,
    input: mpsc::Sender<Input>,
    owner: Mutex<Option<Arc<Owner>>>,
    running: AtomicBool,
    retryable: AtomicBool,
}
impl Entry {
    pub fn lifetime(&self) -> Arc<()> {
        self.lifetime.clone()
    }
    pub fn retryable(&self) -> bool {
        self.retryable.load(Ordering::SeqCst)
    }
    pub fn running(&self) -> bool {
        self.running.load(Ordering::SeqCst)
    }
    async fn send(
        &self,
        input: Input,
        reply: oneshot::Receiver<Result<(), String>>,
    ) -> Result<(), String> {
        if !self.running() {
            return Err("Phiên SSH chia sẻ đã kết thúc".into());
        }
        tokio::time::timeout(Duration::from_secs(5), async {
            self.input
                .send(input)
                .await
                .map_err(|_| "Pane đã đóng".to_string())?;
            reply.await.map_err(|_| "Pane đã đóng".to_string())?
        })
        .await
        .map_err(|_| "SSH không nhận input trong 5 giây".to_string())?
    }
    pub async fn write(&self, value: String) -> Result<(), String> {
        let (tx, rx) = oneshot::channel();
        self.send(Input::Write(value, tx), rx).await
    }
    pub async fn resize(&self, value: PtySize) -> Result<(), String> {
        let (tx, rx) = oneshot::channel();
        self.send(Input::Resize(value, tx), rx).await
    }
    pub fn connection(&self) -> Result<crate::tmux::Connection, String> {
        let owner = self.owner.lock().map_err(|e| e.to_string())?;
        let identity = &owner.as_ref().ok_or("Phiên chưa xác thực")?.identity;
        Ok(crate::tmux::Connection {
            host: identity.host.clone(),
            user: identity.user.clone(),
            port: identity.port,
            key_path: Some(identity.key.clone()),
            jump_host: Some(identity.jump.clone()),
            connection_id: identity.profile.clone(),
        })
    }
    pub async fn exec(&self, command: String) -> Result<String, String> {
        let owner = self
            .owner
            .lock()
            .map_err(|e| e.to_string())?
            .clone()
            .ok_or("Phiên chưa xác thực")?;
        let mut stop = self.stop.subscribe();
        if !self.running() || *stop.borrow() {
            return Err("Phiên đã đóng".into());
        }
        let operation = async {
            let mut pending = owner.channel(&mut stop).await?;
            let channel = pending.channel.as_mut().ok_or("Thiếu channel")?;
            channel
                .exec(true, command)
                .await
                .map_err(|e| e.to_string())?;
            let mut bytes = Vec::new();
            let mut exit = None;
            while let Some(message) = channel.wait().await {
                match message {
                    ChannelMsg::Data { data } => {
                        if bytes.len() + data.len() > 65536 {
                            return Err("Output SSH exec quá 64 KiB".into());
                        }
                        bytes.extend_from_slice(&data);
                    }
                    ChannelMsg::ExitStatus { exit_status } => exit = Some(exit_status),
                    ChannelMsg::Failure => return Err("Server từ chối lệnh SSH exec".into()),
                    _ => {}
                }
            }
            if exit != Some(0) {
                return Err("Không chạy được lệnh SSH exec hoặc định danh phiên đã đổi".into());
            }
            String::from_utf8(bytes).map_err(|e| e.to_string())
        };
        let mut cancelled = self.stop.subscribe();
        tokio::select! { biased; _=cancelled.changed()=>Err("Pane đã đóng hoặc kho đã khóa".into()), result=tokio::time::timeout(Duration::from_secs(15),operation)=>result.map_err(|_|"SSH exec quá thời gian 15 giây".to_string())? }
    }
}
#[derive(Default)]
pub struct SharedState(Mutex<HashMap<String, Arc<Entry>>>);
impl SharedState {
    pub fn entry(&self, id: &str) -> Result<Option<Arc<Entry>>, String> {
        Ok(self.0.lock().map_err(|e| e.to_string())?.get(id).cloned())
    }
    pub fn len(&self) -> Result<usize, String> {
        Ok(self.0.lock().map_err(|e| e.to_string())?.len())
    }
    pub fn close(&self, id: &str) -> Result<(), String> {
        if let Some(entry) = self.0.lock().map_err(|e| e.to_string())?.remove(id) {
            entry.running.store(false, Ordering::SeqCst);
            entry.stop.send_replace(true);
        }
        Ok(())
    }
    pub fn clear(&self) {
        let mut entries = self.0.lock().unwrap_or_else(|poison| poison.into_inner());
        for (_, entry) in entries.drain() {
            entry.running.store(false, Ordering::SeqCst);
            entry.stop.send_replace(true);
        }
    }
}
impl Drop for SharedState {
    fn drop(&mut self) {
        self.clear();
    }
}

#[derive(Clone, PartialEq)]
struct Identity {
    host: String,
    user: String,
    port: u16,
    key: String,
    jump: String,
    profile: Option<String>,
    environment: String,
}
struct Owner {
    identity: Identity,
    session: tokio::sync::Mutex<client::Handle<Trusted>>,
    _parents: Vec<client::Handle<Trusted>>,
    trust: Vec<(PathBuf, String, String, u16)>,
    profiles: Vec<(String, serde_json::Value)>,
    socket: SocketGuard,
}
struct SocketGuard(std::net::TcpStream);
impl Drop for SocketGuard {
    fn drop(&mut self) {
        let _ = self.0.shutdown(std::net::Shutdown::Both);
    }
}
// russh Channel has no close-on-drop; cancellation while waiting for PTY ACK must close it.
struct PendingChannel {
    channel: Option<russh::Channel<client::Msg>>,
    owner: Arc<Owner>,
}
impl Drop for PendingChannel {
    fn drop(&mut self) {
        if let Some(channel) = self.channel.take() {
            let owner = self.owner.clone();
            tauri::async_runtime::spawn(async move {
                if !matches!(
                    tokio::time::timeout(Duration::from_secs(2), channel.close()).await,
                    Ok(Ok(()))
                ) {
                    let _ = owner.socket.0.shutdown(std::net::Shutdown::Both);
                }
            });
        }
    }
}
impl Owner {
    async fn channel(
        self: &Arc<Self>,
        stop: &mut watch::Receiver<bool>,
    ) -> Result<PendingChannel, String> {
        let guard = tokio::select! {biased; _=stop.changed()=>return Err("Pane đã đóng".into()), guard=self.session.lock()=>guard};
        let handle = &*guard;
        if handle.is_closed() {
            return Err("Transport đã đóng".into());
        }
        let opening = handle.channel_open_session();
        tokio::pin!(opening);
        tokio::select! {
            biased;
            _=stop.changed()=>{
                match tokio::time::timeout(Duration::from_secs(2),&mut opening).await {
                    Ok(Ok(channel))=>drop(PendingChannel{channel:Some(channel),owner:self.clone()}),
                    _=>{let _=self.socket.0.shutdown(std::net::Shutdown::Both);}
                }
                Err("Pane đã đóng".into())
            },
            result=tokio::time::timeout(Duration::from_secs(10),&mut opening)=>match result{
                Ok(result)=>result.map(|channel|PendingChannel{channel:Some(channel),owner:self.clone()}).map_err(|e|e.to_string()),
                Err(_)=>{let _=self.socket.0.shutdown(std::net::Shutdown::Both);Err("Server không xác nhận channel trong 10 giây; transport chia sẻ đã ngắt".into())}
            }
        }
    }
}
struct Trusted {
    entries: String,
}
impl client::Handler for Trusted {
    type Error = russh::Error;
    async fn check_server_key(
        &mut self,
        key: &keys::PublicKeyOrCertificate,
    ) -> Result<bool, Self::Error> {
        if key.certificate().is_some() {
            return Ok(false);
        }
        let public = key.public_key();
        let encoded = public.to_openssh().map_err(|_| russh::Error::UnknownKey)?;
        let mut fields = encoded.split_whitespace();
        let algorithm = fields.next();
        let data = fields.next();
        let mut trusted = false;
        for line in self.entries.lines() {
            let parts: Vec<_> = line.split_whitespace().collect();
            if parts.first() == Some(&"@revoked") {
                return Ok(false);
            }
            if parts.first().is_some_and(|part| part.starts_with('@')) {
                continue;
            }
            if parts.len() >= 3 && Some(parts[1]) == algorithm && Some(parts[2]) == data {
                trusted = true;
            }
        }
        Ok(trusted)
    }
}
struct Endpoint {
    identity: Identity,
    secret: Zeroizing<String>,
    entries: String,
    trust: Vec<(PathBuf, String)>,
}
fn identity(request: &OpenRequest) -> Identity {
    Identity {
        host: request.host.trim().into(),
        user: request.user.trim().into(),
        port: request.port,
        key: request.key_path.clone().unwrap_or_default(),
        jump: request.jump_host.clone().unwrap_or_default(),
        profile: request.connection_id.clone(),
        environment: request.environment.clone().unwrap_or_default(),
    }
}
fn endpoint(
    identity: Identity,
    vault: &vault::Vault,
    paths: Vec<PathBuf>,
) -> Result<Endpoint, String> {
    crate::command(&identity.host, &identity.user, identity.port)?;
    if identity.key.len() > 4096 || identity.key.contains(['\0', '\r', '\n']) {
        return Err("Đường dẫn private key không hợp lệ".into());
    }
    if identity.host.is_empty() || identity.user.is_empty() {
        return Err("SSH chia sẻ cần host và user rõ ràng; không đọc SSH config".into());
    }
    let trust = paths
        .into_iter()
        .map(|path| {
            host_keys::trusted_entries(&path, &identity.host, identity.port)
                .map(|entries| (path, entries))
        })
        .collect::<Result<Vec<_>, _>>()?;
    let entries = trust
        .iter()
        .map(|(_, entries)| entries.as_str())
        .collect::<Vec<_>>()
        .join("\n");
    if entries.is_empty() {
        return Err(
            "Host chưa được tin trong known_hosts chuẩn; dùng terminal OpenSSH xác minh trước"
                .into(),
        );
    }
    let secret = Zeroizing::new(vault.credential(
        &identity.host,
        &identity.user,
        identity.port,
        &identity.key,
        &identity.jump,
        identity.profile.as_deref(),
    )?);
    Ok(Endpoint {
        identity,
        secret,
        entries,
        trust,
    })
}
fn jump_identity(hop: &str, profiles: &serde_json::Value) -> Result<Identity, String> {
    let (user, target) = hop
        .split_once('@')
        .ok_or("SSH chia sẻ cần jump dạng user@host:port và profile jump đã lưu")?;
    let (host, port) = if let Some(target) = target.strip_prefix('[') {
        let (host, suffix) = target.split_once(']').ok_or("Jump IPv6 không hợp lệ")?;
        (
            host,
            suffix
                .strip_prefix(':')
                .or_else(|| suffix.is_empty().then_some("22"))
                .ok_or("Jump IPv6 cần [host]:port")?
                .parse::<u16>()
                .map_err(|e| e.to_string())?,
        )
    } else if let Some((host, port)) = target.rsplit_once(':') {
        if host.contains(':') {
            return Err("Jump IPv6 cần dấu ngoặc vuông".into());
        }
        (host, port.parse::<u16>().map_err(|e| e.to_string())?)
    } else {
        (target, 22)
    };
    let items = profiles.as_array().ok_or("Kho không hợp lệ")?;
    let found: Vec<_> = items
        .iter()
        .filter(|item| {
            item["host"] == host
                && item["user"] == user
                && item["port"] == port
                && item["jumpHost"].as_str().unwrap_or("").is_empty()
        })
        .collect();
    if found.len() != 1 {
        return Err(
            "Mỗi jump SSH chia sẻ cần đúng một profile host/user/port đã lưu, không có jump lồng"
                .into(),
        );
    }
    let profile = found[0];
    Ok(Identity {
        host: host.into(),
        user: user.into(),
        port,
        key: profile["keyPath"].as_str().unwrap_or("").into(),
        jump: String::new(),
        profile: profile["id"].as_str().map(String::from),
        environment: profile["environment"].as_str().unwrap_or_default().into(),
    })
}
fn private_key(path: &str, password: Option<&str>) -> Result<keys::PrivateKey, String> {
    use std::io::Read;
    let file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    if !file.metadata().map_err(|e| e.to_string())?.is_file() {
        return Err("Private key phải là file thường".into());
    }
    let mut contents = Zeroizing::new(String::new());
    file.take(1024 * 1024 + 1)
        .read_to_string(&mut contents)
        .map_err(|e| e.to_string())?;
    if contents.len() > 1024 * 1024 {
        return Err("Private key vượt 1 MiB".into());
    }
    keys::decode_secret_key(contents.as_str(), password).map_err(|e| e.to_string())
}
async fn authenticate(
    handle: &mut client::Handle<Trusted>,
    endpoint: &Endpoint,
) -> Result<(), String> {
    let id = &endpoint.identity;
    let success = if !id.key.is_empty() {
        let key = private_key(
            &id.key,
            (!endpoint.secret.is_empty()).then_some(endpoint.secret.as_str()),
        )
        .map_err(|e| e.to_string())?;
        let hash = handle
            .best_supported_rsa_hash()
            .await
            .map_err(|e| e.to_string())?
            .flatten();
        handle
            .authenticate_publickey(
                &id.user,
                keys::PrivateKeyWithHashAlg::new(Arc::new(key), hash),
            )
            .await
            .map_err(|e| e.to_string())?
            .success()
    } else if !endpoint.secret.is_empty() {
        handle
            .authenticate_password(&id.user, endpoint.secret.as_str())
            .await
            .map_err(|e| e.to_string())?
            .success()
    } else {
        #[cfg(windows)]
        let mut agent = keys::agent::client::AgentClient::connect_named_pipe(
            std::env::var_os("SSH_AUTH_SOCK")
                .unwrap_or_else(|| r"\\.\pipe\openssh-ssh-agent".into()),
        )
        .await
        .map_err(|e| e.to_string())?;
        #[cfg(unix)]
        let mut agent = keys::agent::client::AgentClient::connect_env()
            .await
            .map_err(|e| e.to_string())?;
        let mut success = false;
        for identity in agent
            .request_identities()
            .await
            .map_err(|e| e.to_string())?
        {
            let keys::agent::AgentIdentity::PublicKey { key, .. } = identity else {
                continue;
            };
            let hash = handle
                .best_supported_rsa_hash()
                .await
                .map_err(|e| e.to_string())?
                .flatten();
            if handle
                .authenticate_publickey_with(&id.user, key, hash, &mut agent)
                .await
                .map_err(|e| e.to_string())?
                .success()
            {
                success = true;
                break;
            }
        }
        success
    };
    if success {
        Ok(())
    } else {
        Err("Xác thực SSH chia sẻ thất bại; kiểm key/agent hoặc credential đã lưu".into())
    }
}
async fn connect(
    endpoints: Vec<Endpoint>,
    identity: Identity,
    profiles: Vec<(String, serde_json::Value)>,
) -> Result<Arc<Owner>, String> {
    let mut handles: Vec<client::Handle<Trusted>> = Vec::new();
    let mut trust = Vec::new();
    let mut socket = None;
    for endpoint in endpoints {
        let config = Arc::new(client::Config {
            keepalive_interval: Some(Duration::from_secs(15)),
            keepalive_max: 3,
            ..Default::default()
        });
        let handler = Trusted {
            entries: endpoint.entries.clone(),
        };
        let mut handle = if let Some(parent) = handles.last() {
            let channel = parent
                .channel_open_direct_tcpip(
                    &endpoint.identity.host,
                    u32::from(endpoint.identity.port),
                    "127.0.0.1",
                    0,
                )
                .await
                .map_err(|e| e.to_string())?;
            client::connect_stream(config, channel.into_stream(), handler)
                .await
                .map_err(|e| e.to_string())?
        } else {
            let stream = tokio::net::TcpStream::connect((
                endpoint.identity.host.as_str(),
                endpoint.identity.port,
            ))
            .await
            .map_err(|e| e.to_string())?;
            let stream = stream.into_std().map_err(|e| e.to_string())?;
            socket = Some(SocketGuard(stream.try_clone().map_err(|e| e.to_string())?));
            client::connect_stream(
                config,
                tokio::net::TcpStream::from_std(stream).map_err(|e| e.to_string())?,
                handler,
            )
            .await
            .map_err(|e| e.to_string())?
        };
        authenticate(&mut handle, &endpoint).await?;
        for (path, entries) in endpoint.trust {
            trust.push((
                path,
                entries,
                endpoint.identity.host.clone(),
                endpoint.identity.port,
            ));
        }
        handles.push(handle);
    }
    let session = handles.pop().ok_or("Thiếu endpoint SSH")?;
    Ok(Arc::new(Owner {
        identity,
        session: tokio::sync::Mutex::new(session),
        _parents: handles,
        trust,
        profiles,
        socket: socket.ok_or("Thiếu socket SSH")?,
    }))
}
fn remote_command(request: &OpenRequest) -> Result<Option<String>, String> {
    let mut cmd = crate::command(&request.host, &request.user, request.port)?;
    if let Some(name) = request.tmux_name.as_deref().filter(|s| !s.is_empty()) {
        crate::tmux_options(&mut cmd, name)?;
        if request.reconnect == Some(true) {
            let remote = cmd.get_argv_mut().last_mut().ok_or("Thiếu tmux")?;
            *remote = match &request.tmux_target {
                Some(target) => crate::tmux::attach_command(target, name)?,
                None => format!("tmux attach-session -t '=Teminal-{name}'"),
            }
            .into();
        }
    }
    if request.reconnect == Some(true) && request.tmux_name.as_ref().is_some_and(|s| !s.is_empty())
    {
        return Ok(cmd
            .get_argv()
            .last()
            .map(|s| s.to_string_lossy().into_owned()));
    }
    crate::startup_options(
        &mut cmd,
        request.on_connect.as_deref().unwrap_or(""),
        request.default_directory.as_deref().unwrap_or(""),
        request.tmux_name.as_ref().is_some_and(|s| !s.is_empty()),
    )?;
    let last = cmd.get_argv().last().ok_or("Thiếu host")?.to_string_lossy();
    Ok((last != request.host).then(|| last.into_owned()))
}
async fn request_ack(
    channel: &mut russh::Channel<client::Msg>,
    early: &mut Vec<u8>,
) -> Result<(), String> {
    loop {
        match channel.wait().await {
            Some(ChannelMsg::Success) => return Ok(()),
            Some(ChannelMsg::Data { data }) | Some(ChannelMsg::ExtendedData { data, .. }) => {
                if early.len() + data.len() > 65536 {
                    return Err("Output trước shell ACK vượt 64 KiB".into());
                }
                early.extend_from_slice(&data);
            }
            Some(ChannelMsg::Failure) => return Err("Server từ chối PTY/shell/exec".into()),
            Some(ChannelMsg::Close) | None => return Err("Channel đóng trước ACK".into()),
            _ => {}
        }
    }
}

#[tauri::command]
pub async fn open_shared_terminal(
    request: OpenRequest,
    reuse_id: Option<String>,
    output: Channel<Vec<u8>>,
    app: tauri::AppHandle,
    shared: State<'_, SharedState>,
    terminal: State<'_, Terminal>,
    store: State<'_, vault::Store>,
) -> Result<(), String> {
    crate::validate_id(&request.id)?;
    let size = crate::terminal_size(request.rows.unwrap_or(30), request.cols.unwrap_or(100))?;
    if request.tunnel.is_some() || !request.tunnels.is_empty() {
        return Err("Tunnel dùng adapter OpenSSH; bỏ chọn SSH chia sẻ khi cần tunnel".into());
    }
    if (request.environment.as_deref() == Some("production")
        || request.on_connect.as_ref().is_some_and(|s| !s.is_empty()))
        && request.approved != Some(true)
    {
        return Err("Cần xác nhận Production/lệnh khởi động".into());
    }
    if request.reconnect == Some(true) && request.on_connect.as_ref().is_some_and(|s| !s.is_empty())
    {
        return Err("Reconnect không được chạy lại lệnh khởi động".into());
    }
    let command = remote_command(&request)?;
    let identity = identity(&request);
    let (entry, mut stop, mut inputs, endpoints, reused, auth_profiles) = {
        let vault = store.0.lock().map_err(|e| e.to_string())?;
        if vault.key.is_none() {
            return Err("Kho đang khóa".into());
        }
        let regular = terminal.0.lock().map_err(|e| e.to_string())?;
        let mut entries = shared.0.lock().map_err(|e| e.to_string())?;
        if regular.contains_key(&request.id) || entries.contains_key(&request.id) {
            return Err("Session already exists".into());
        }
        if regular.len() + entries.len() >= 32 {
            return Err("Tối đa 32 phiên đồng thời".into());
        }
        let known = host_keys::shared_trust_paths(&app)?;
        let profiles = vault.load()?;
        if profiles
            .as_array()
            .and_then(|items| {
                items.iter().find(|item| {
                    item["id"].as_str() == request.connection_id.as_deref()
                        && request.connection_id.is_some()
                })
            })
            .is_some_and(|profile| profile["environment"] == "production")
            && (request.environment.as_deref() != Some("production")
                || request.approved != Some(true))
        {
            return Err("Profile Production cần xác nhận trước khi mở SSH chia sẻ".into());
        }
        let (endpoints, reused) = if let Some(source) = reuse_id {
            let source = entries
                .get(&source)
                .filter(|e| e.running())
                .ok_or("Pane nguồn không còn chạy")?;
            let owner = source
                .owner
                .lock()
                .map_err(|e| e.to_string())?
                .clone()
                .ok_or("Pane nguồn chưa xác thực")?;
            if owner.identity != identity {
                return Err("Endpoint/profile khác transport nguồn".into());
            }
            for (id, expected) in &owner.profiles {
                if profiles
                    .as_array()
                    .and_then(|items| items.iter().find(|item| item["id"].as_str() == Some(id)))
                    != Some(expected)
                {
                    return Err(
                        "Profile/credential đã đổi; kết nối lại transport trước khi thêm shell"
                            .into(),
                    );
                }
            }
            for (path, expected, host, port) in &owner.trust {
                if &host_keys::trusted_entries(path, host, *port)? != expected {
                    return Err("Trust đã đổi; kết nối lại transport trước khi thêm shell".into());
                }
            }
            (Vec::new(), Some(owner))
        } else {
            let mut endpoints = Vec::new();
            if !identity.jump.is_empty() {
                crate::validate_jump(&identity.jump)?;
                for hop in identity.jump.split(',') {
                    endpoints.push(endpoint(
                        jump_identity(hop, &profiles)?,
                        &vault,
                        known.clone(),
                    )?);
                }
            }
            endpoints.push(endpoint(identity.clone(), &vault, known)?);
            (endpoints, None)
        };
        let auth_profiles = endpoints
            .iter()
            .filter_map(|endpoint| endpoint.identity.profile.as_ref())
            .map(|id| {
                let profile = profiles
                    .as_array()
                    .and_then(|items| items.iter().find(|item| item["id"].as_str() == Some(id)))
                    .ok_or("Profile không còn tồn tại")?;
                Ok((id.clone(), profile.clone()))
            })
            .collect::<Result<Vec<_>, String>>()?;
        let (cancel, stop) = watch::channel(false);
        let (input, inputs) = mpsc::channel(32);
        let entry = Arc::new(Entry {
            lifetime: Arc::new(()),
            stop: cancel,
            input,
            owner: Mutex::new(None),
            running: AtomicBool::new(true),
            retryable: AtomicBool::new(true),
        });
        entries.insert(request.id.clone(), entry.clone());
        (entry, stop, inputs, endpoints, reused, auth_profiles)
    };
    let connecting = async {
        if let Some(owner) = reused {
            Ok(owner)
        } else {
            connect(endpoints, identity, auth_profiles).await
        }
    };
    let connected = tokio::select! { biased; _=stop.changed()=>Err("Pane đã đóng hoặc kho đã khóa".to_string()), value=tokio::time::timeout(Duration::from_secs(30),connecting)=>value.map_err(|_|"SSH chia sẻ quá thời gian 30 giây".to_string()).and_then(|r|r) };
    let owner = match connected {
        Ok(owner) => owner,
        Err(error) => {
            shared.close(&request.id)?;
            return Err(error);
        }
    };
    let mut pending = match owner.channel(&mut stop).await {
        Ok(channel) => channel,
        Err(error) => {
            shared.close(&request.id)?;
            return Err(error);
        }
    };
    let setup = async {
        let channel = pending.channel.as_mut().ok_or("Channel đã đóng")?;
        channel
            .request_pty(
                true,
                "xterm-256color",
                u32::from(size.cols),
                u32::from(size.rows),
                0,
                0,
                &[],
            )
            .await
            .map_err(|e| e.to_string())?;
        let mut early = Vec::new();
        request_ack(channel, &mut early).await?;
        if let Some(command) = command {
            channel
                .exec(true, command)
                .await
                .map_err(|e| e.to_string())?;
        } else {
            channel
                .request_shell(true)
                .await
                .map_err(|e| e.to_string())?;
        }
        request_ack(channel, &mut early).await?;
        Ok::<_, String>(early)
    };
    let result = tokio::select! { biased; _=stop.changed()=>Err("Pane đã đóng hoặc kho đã khóa".to_string()), value=tokio::time::timeout(Duration::from_secs(10),setup)=>value.map_err(|_|"Server không xác nhận PTY/shell trong 10 giây".to_string()).and_then(|r|r) };
    let early = match result {
        Ok(early) => early,
        Err(error) => {
            shared.close(&request.id)?;
            return Err(error);
        }
    };
    if *stop.borrow() {
        shared.close(&request.id)?;
        return Err("Pane đã đóng hoặc kho đã khóa".into());
    }
    let channel = pending.channel.take().ok_or("Channel đã đóng")?;
    let socket_owner = owner.clone();
    *entry.owner.lock().map_err(|e| e.to_string())? = Some(owner);
    tauri::async_runtime::spawn(async move {
        if !early.is_empty() {
            let _ = output.send(early);
        }
        let (mut reader, writer) = channel.split();
        let run = async {
            loop {
                tokio::select! {
                    msg=reader.wait()=>match msg{Some(ChannelMsg::Data{data})|Some(ChannelMsg::ExtendedData{data,..})=>{if output.send(data.to_vec()).is_err(){break;}},Some(ChannelMsg::ExitStatus{exit_status})=>{entry.retryable.store(exit_status == 255,Ordering::SeqCst);},Some(ChannelMsg::Close)|None=>break,_=>{}},
                    input=inputs.recv()=>match input{Some(Input::Write(data,reply))=>{let _=reply.send(writer.data(data.as_bytes()).await.map_err(|e|e.to_string()));},Some(Input::Resize(size,reply))=>{let _=reply.send(writer.window_change(u32::from(size.cols),u32::from(size.rows),0,0).await.map_err(|e|e.to_string()));},None=>break}
                }
            }
        };
        tokio::select! {biased; _=stop.changed()=>{},_=run=>{}}
        entry.running.store(false, Ordering::SeqCst);
        if !matches!(
            tokio::time::timeout(Duration::from_secs(2), writer.close()).await,
            Ok(Ok(()))
        ) {
            let _ = socket_owner.socket.0.shutdown(std::net::Shutdown::Both);
        }
        if let Ok(mut owner) = entry.owner.lock() {
            owner.take();
        }
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use russh::client::Handler;
    #[test]
    fn jump_ipv6_does_not_ignore_a_malformed_suffix() {
        let profiles = serde_json::json!([{"id":"default","host":"::1","user":"alice","port":22},{"id":"custom","host":"::1","user":"alice","port":2222}]);
        assert_eq!(
            jump_identity("alice@[::1]:2222", &profiles).unwrap().port,
            2222
        );
        assert_eq!(jump_identity("alice@[::1]", &profiles).unwrap().port, 22);
        for bad in ["alice@[::1]ignored", "alice@::1", "alice@[::1]:bad"] {
            assert!(jump_identity(bad, &profiles).is_err());
        }
    }
    #[test]
    fn private_key_input_is_bounded_and_must_be_a_file() -> Result<(), Box<dyn std::error::Error>> {
        let dir = tempfile::tempdir()?;
        let key = dir.path().join("oversized");
        std::fs::write(&key, vec![b'x'; 1024 * 1024 + 1])?;
        assert!(private_key(key.to_str().unwrap(), None)
            .unwrap_err()
            .contains("1 MiB"));
        assert!(private_key(dir.path().to_str().unwrap(), None).is_err());
        Ok(())
    }
    #[tokio::test]
    async fn trust_rejects_unknown_changed_revoked_and_ca() -> Result<(), Box<dyn std::error::Error>>
    {
        let dir = tempfile::tempdir()?;
        let key = dir.path().join("key");
        assert!(std::process::Command::new("ssh-keygen")
            .args(["-q", "-t", "ed25519", "-N", ""])
            .arg("-f")
            .arg(&key)
            .status()?
            .success());
        let public = keys::load_public_key(key.with_extension("pub"))?;
        let encoded = public.to_openssh()?;
        let offered = keys::PublicKeyOrCertificate::from(public);
        for (entries, expected) in [
            (format!("server {encoded}"), true),
            (String::new(), false),
            ("server ssh-ed25519 AAAA".into(), false),
            (
                format!("server {encoded}\n@revoked server {encoded}"),
                false,
            ),
            (format!("@cert-authority server {encoded}"), false),
        ] {
            assert_eq!(
                Trusted { entries }.check_server_key(&offered).await?,
                expected
            );
        }
        Ok(())
    }
    #[tokio::test]
    async fn close_cancels_only_its_entry_and_clear_cancels_all() -> Result<(), String> {
        let state = SharedState::default();
        let create = || {
            let (stop, rx) = watch::channel(false);
            let (input, _) = mpsc::channel(1);
            (
                Arc::new(Entry {
                    lifetime: Arc::new(()),
                    stop,
                    input,
                    owner: Mutex::new(None),
                    running: AtomicBool::new(true),
                    retryable: AtomicBool::new(true),
                }),
                rx,
            )
        };
        let (a, mut cancel_a) = create();
        let (b, mut cancel_b) = create();
        let old_lifetime = a.lifetime();
        {
            let mut entries = state.0.lock().map_err(|e| e.to_string())?;
            entries.insert("a".into(), a);
            entries.insert("b".into(), b);
        }
        let terminal = crate::Terminal::default();
        assert!(Arc::ptr_eq(
            &old_lifetime,
            &crate::terminal_lifetime("a", &terminal, &state)?
        ));
        state.close("a")?;
        assert!(crate::terminal_lifetime("a", &terminal, &state).is_err());
        let (replacement, _) = create();
        assert!(!Arc::ptr_eq(&old_lifetime, &replacement.lifetime()));
        cancel_a.changed().await.map_err(|e| e.to_string())?;
        assert!(*cancel_a.borrow());
        assert!(state.entry("b")?.unwrap().running());
        assert!(!*cancel_b.borrow());
        state.clear();
        cancel_b.changed().await.map_err(|e| e.to_string())?;
        assert!(*cancel_b.borrow());
        assert_eq!(state.len()?, 0);
        let (c, mut cancel_c) = create();
        state
            .0
            .lock()
            .map_err(|e| e.to_string())?
            .insert("c".into(), c);
        let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let _guard = state.0.lock().unwrap();
            panic!("fixture: poison shared state");
        }));
        state.clear();
        cancel_c.changed().await.map_err(|e| e.to_string())?;
        assert!(*cancel_c.borrow());
        Ok(())
    }
}
