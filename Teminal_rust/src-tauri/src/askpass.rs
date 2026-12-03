use aes_gcm::aead::{rand_core::RngCore, OsRng};
use std::{
    io::{BufRead, BufReader, Read, Write},
    net::{SocketAddr, TcpListener, TcpStream},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::Duration,
};
use zeroize::Zeroizing;

pub struct Broker {
    pub address: SocketAddr,
    pub token: String,
    stop: Arc<AtomicBool>,
}
pub fn configure_pty(
    cmd: &mut portable_pty::CommandBuilder,
    secret: Zeroizing<String>,
) -> Result<Broker, String> {
    let broker = Broker::start(secret)?;
    let helper = std::env::current_exe().map_err(|e| e.to_string())?;
    let host = cmd.get_argv_mut().pop().ok_or("Thiếu host SSH")?;
    cmd.args([
        "-o",
        "StrictHostKeyChecking=yes",
        "-o",
        "NumberOfPasswordPrompts=1",
    ]);
    cmd.arg(host);
    cmd.env("SSH_ASKPASS", helper);
    cmd.env("SSH_ASKPASS_REQUIRE", "force");
    cmd.env("DISPLAY", "teminal:0");
    cmd.env("TEMINAL_ASKPASS", "1");
    cmd.env("TEMINAL_ASKPASS_KIND", secret_kind(cmd));
    cmd.env("TEMINAL_ASKPASS_ADDRESS", broker.address.to_string());
    cmd.env("TEMINAL_ASKPASS_TOKEN", &broker.token);
    Ok(broker)
}
pub fn ssh_process(
    cmd: &portable_pty::CommandBuilder,
    password: String,
) -> Result<(tokio::process::Command, Broker), String> {
    let broker = Broker::start(Zeroizing::new(password))?;
    let helper = std::env::current_exe().map_err(|e| e.to_string())?;
    #[cfg(test)]
    let helper = std::env::var_os("TEMINAL_TEST_HELPER")
        .map(std::path::PathBuf::from)
        .unwrap_or(helper);
    let mut process = tokio::process::Command::new(&cmd.get_argv()[0]);
    process.args(&cmd.get_argv()[1..]);
    process
        .env("SSH_ASKPASS", helper)
        .env("SSH_ASKPASS_REQUIRE", "force")
        .env("DISPLAY", "teminal:0")
        .env("TEMINAL_ASKPASS", "1")
        .env("TEMINAL_ASKPASS_KIND", secret_kind(cmd))
        .env("TEMINAL_ASKPASS_ADDRESS", broker.address.to_string())
        .env("TEMINAL_ASKPASS_TOKEN", &broker.token);
    process
        .kill_on_drop(true)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());
    Ok((process, broker))
}
fn secret_kind(cmd: &portable_pty::CommandBuilder) -> &'static str {
    if cmd.get_argv().iter().any(|arg| arg == "-i") {
        "passphrase"
    } else {
        "password"
    }
}
fn authentication_prompt(prompt: &str, kind: &str) -> bool {
    let prompt = prompt.trim().to_ascii_lowercase();
    match kind {
        "passphrase" => {
            prompt.starts_with("enter passphrase for key ")
                && prompt.ends_with(':')
                && !prompt.contains(['\n', '\r'])
        }
        "password" => prompt.ends_with("password:") && !prompt.contains(['\n', '\r']),
        _ => false,
    }
}
impl Drop for Broker {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}
impl Broker {
    pub fn start(secret: Zeroizing<String>) -> Result<Self, String> {
        if secret.len() > 4096 || secret.contains(['\n', '\r', '\0']) {
            return Err("Mật khẩu/passphrase không hợp lệ".into());
        }
        let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
        let address = listener.local_addr().map_err(|e| e.to_string())?;
        listener.set_nonblocking(true).map_err(|e| e.to_string())?;
        let mut random = [0; 32];
        OsRng.fill_bytes(&mut random);
        let token: String = random.iter().map(|b| format!("{b:02x}")).collect();
        let expected = token.clone();
        let stop = Arc::new(AtomicBool::new(false));
        let flag = stop.clone();
        std::thread::spawn(move || {
            let mut attempts = 0;
            while !flag.load(Ordering::Relaxed) && attempts < 3 {
                match listener.accept() {
                    Ok((mut stream, _)) => {
                        let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
                        let _ = stream.set_write_timeout(Some(Duration::from_secs(2)));
                        let mut request = String::new();
                        if BufReader::new((&mut stream).take(256))
                            .read_line(&mut request)
                            .is_ok()
                            && request.trim_end() == expected
                        {
                            attempts += 1;
                            let _ = stream.write_all(secret.as_bytes());
                            let _ = stream.write_all(b"\n");
                        }
                    }
                    Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                        std::thread::sleep(Duration::from_millis(20))
                    }
                    Err(_) => break,
                }
            }
        });
        Ok(Self {
            address,
            token,
            stop,
        })
    }
}

// OpenSSH starts this same executable as an askpass helper, before any Tauri UI.
pub fn run_helper() -> bool {
    if std::env::var("TEMINAL_ASKPASS").as_deref() != Ok("1") {
        return false;
    }
    let result = (|| -> Result<(), Box<dyn std::error::Error>> {
        let prompt = std::env::args()
            .nth(1)
            .unwrap_or_default()
            .to_ascii_lowercase();
        if !authentication_prompt(&prompt, &std::env::var("TEMINAL_ASKPASS_KIND")?) {
            return Err("askpass only answers authentication prompts".into());
        }
        let address: SocketAddr = std::env::var("TEMINAL_ASKPASS_ADDRESS")?.parse()?;
        if !address.ip().is_loopback() {
            return Err("askpass address must be loopback".into());
        }
        let token = std::env::var("TEMINAL_ASKPASS_TOKEN")?;
        if token.len() != 64 || !token.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err("invalid askpass token".into());
        }
        let mut stream = TcpStream::connect_timeout(&address, Duration::from_secs(3))?;
        stream.set_read_timeout(Some(Duration::from_secs(3)))?;
        writeln!(stream, "{token}")?;
        let mut secret = Zeroizing::new(String::new());
        BufReader::new(stream.take(4097)).read_line(&mut secret)?;
        if !secret.ends_with('\n') {
            return Err("askpass refused".into());
        }
        std::io::stdout().write_all(secret.as_bytes())?;
        Ok(())
    })();
    if result.is_err() {
        std::process::exit(1);
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn askpass_does_not_send_passphrase_as_password_or_answer_trust() {
        assert!(authentication_prompt(
            "Enter passphrase for key '/tmp/key': ",
            "passphrase"
        ));
        assert!(authentication_prompt("alice@host's password: ", "password"));
        assert!(!authentication_prompt(
            "alice@host's password: ",
            "passphrase"
        ));
        assert!(!authentication_prompt(
            "Enter passphrase for key '/tmp/key': ",
            "password"
        ));
        for prompt in [
            "Are you sure you want to continue connecting (yes/no)?",
            "password-host authenticity cannot be established\nContinue?",
            "password:\npassword:",
        ] {
            assert!(!authentication_prompt(prompt, "password"));
            assert!(!authentication_prompt(prompt, "passphrase"));
        }
    }
    #[test]
    fn askpass_token_required() -> Result<(), Box<dyn std::error::Error>> {
        let broker = Broker::start(Zeroizing::new("private-secret".into()))?;
        let mut wrong = TcpStream::connect(broker.address)?;
        wrong.write_all(b"wrong\n")?;
        let mut response = String::new();
        wrong.read_to_string(&mut response)?;
        assert!(response.is_empty());
        let mut right = TcpStream::connect(broker.address)?;
        writeln!(right, "{}", broker.token)?;
        response.clear();
        right.read_to_string(&mut response)?;
        assert_eq!(response, "private-secret\n");
        Ok(())
    }
    #[test]
    fn askpass_drop_closes_listener() -> Result<(), Box<dyn std::error::Error>> {
        let broker = Broker::start(Zeroizing::new("private-secret".into()))?;
        let address = broker.address;
        drop(broker);
        let deadline = std::time::Instant::now() + Duration::from_secs(3);
        loop {
            if TcpStream::connect_timeout(&address, Duration::from_millis(50)).is_err() {
                return Ok(());
            }
            assert!(
                std::time::Instant::now() < deadline,
                "askpass listener survived drop"
            );
            std::thread::sleep(Duration::from_millis(20));
        }
    }
}
