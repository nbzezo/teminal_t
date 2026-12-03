use portable_pty::CommandBuilder;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Tunnel {
    pub kind: String,
    pub listen_port: u16,
    pub target_host: String,
    pub target_port: u16,
}

pub fn validate_all(tunnels: &[Tunnel]) -> Result<(), String> {
    if tunnels.len() > 16 {
        return Err("Tối đa16 tunnel mỗi profile/phiên".into());
    }
    let mut listeners = std::collections::HashSet::new();
    for tunnel in tunnels {
        let mut command = CommandBuilder::new("ssh");
        command.arg("validation.invalid");
        tunnel.apply(&mut command)?;
        if !listeners.insert((tunnel.kind == "remote", tunnel.listen_port)) {
            return Err("Tunnel trùng cổng nghe trên cùng máy".into());
        }
    }
    Ok(())
}
pub fn apply_all(tunnels: &[Tunnel], command: &mut CommandBuilder) -> Result<(), String> {
    validate_all(tunnels)?;
    for tunnel in tunnels {
        tunnel.apply(command)?;
    }
    Ok(())
}

impl Tunnel {
    pub fn apply(&self, cmd: &mut CommandBuilder) -> Result<(), String> {
        if self.listen_port == 0 {
            return Err("Cổng tunnel phải từ 1 đến 65535".into());
        }
        if self.target_host.len() > 253
            || self.target_host.starts_with('-')
            || !self
                .target_host
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b".-_:".contains(&c))
        {
            return Err("Đích tunnel không hợp lệ".into());
        }
        let (flag, spec) = match self.kind.as_str() {
            "dynamic" => ("-D", format!("127.0.0.1:{}", self.listen_port)),
            "local" | "remote" => {
                if self.target_port == 0 || self.target_host.is_empty() {
                    return Err("Đích tunnel không hợp lệ".into());
                }
                let host = if self.target_host.contains(':') {
                    format!("[{}]", self.target_host)
                } else {
                    self.target_host.clone()
                };
                (
                    if self.kind == "local" { "-L" } else { "-R" },
                    format!(
                        "127.0.0.1:{}:{}:{}",
                        self.listen_port, host, self.target_port
                    ),
                )
            }
            _ => return Err("Loại tunnel không hợp lệ".into()),
        };
        let host = cmd.get_argv_mut().pop().ok_or("Thiếu SSH host")?;
        cmd.args(["-o", "ExitOnForwardFailure=yes", flag, &spec]);
        cmd.arg(host);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn multiple_tunnels_validate_scope_duplicates_and_quota() {
        let make = |kind: &str, port| Tunnel {
            kind: kind.into(),
            listen_port: port,
            target_host: "127.0.0.1".into(),
            target_port: 80,
        };
        let list = vec![
            make("local", 8080),
            make("remote", 8080),
            make("dynamic", 1080),
        ];
        let mut command = CommandBuilder::new("ssh");
        command.arg("host");
        apply_all(&list, &mut command).unwrap();
        let args = command
            .get_argv()
            .iter()
            .map(|arg| arg.to_string_lossy().into_owned())
            .collect::<Vec<_>>();
        assert!(
            args.iter().any(|arg| arg == "-L")
                && args.iter().any(|arg| arg == "-R")
                && args.iter().any(|arg| arg == "-D")
        );
        assert_eq!(args.last().unwrap(), "host");
        assert!(validate_all(&[make("local", 8080), make("dynamic", 8080)]).is_err());
        assert!(validate_all(&[make("remote", 8080), make("remote", 8080)]).is_err());
        assert!(validate_all(&[make("local", 0)]).is_err());
        let mut bad = make("local", 8080);
        bad.target_host = "host; touch bad".into();
        assert!(validate_all(&[bad]).is_err());
        let mut hidden = make("dynamic", 1080);
        hidden.target_host = "ignored\ncontrol".into();
        assert!(validate_all(&[hidden]).is_err());
        assert!(
            validate_all(&(0..17).map(|i| make("local", 8080 + i)).collect::<Vec<_>>()).is_err()
        );
    }
    use std::{
        io::{Read, Write},
        net::{TcpListener, TcpStream},
        process::{Child, Command, Stdio},
        time::{Duration, Instant},
    };
    struct Running(Child);
    impl Drop for Running {
        fn drop(&mut self) {
            let _ = self.0.kill();
            let _ = self.0.wait();
        }
    }
    fn free_port() -> std::io::Result<u16> {
        Ok(TcpListener::bind("127.0.0.1:0")?.local_addr()?.port())
    }
    fn connect(port: u16, child: &mut Child) -> Result<TcpStream, Box<dyn std::error::Error>> {
        let deadline = Instant::now() + Duration::from_secs(10);
        loop {
            if let Some(exit) = child.try_wait()? {
                let mut error = String::new();
                if let Some(mut stderr) = child.stderr.take() {
                    let _ = stderr.read_to_string(&mut error);
                }
                return Err(format!("ssh exited {exit}: {error}").into());
            }
            if let Ok(stream) = TcpStream::connect(("127.0.0.1", port)) {
                stream.set_read_timeout(Some(Duration::from_secs(5)))?;
                stream.set_write_timeout(Some(Duration::from_secs(5)))?;
                return Ok(stream);
            }
            if Instant::now() >= deadline {
                return Err("tunnel did not listen within 10 seconds".into());
            }
            std::thread::sleep(Duration::from_millis(50));
        }
    }
    #[test]
    #[ignore = "requires isolated SSH fixture: node Teminal_rust/test/ssh-fixture.cjs"]
    fn native_forwarding() -> Result<(), Box<dyn std::error::Error>> {
        let port: u16 = std::env::var("TEMINAL_TEST_SSH_PORT")?.parse()?;
        let key = std::env::var("TEMINAL_TEST_SSH_KEY")?;
        let known = std::env::var("TEMINAL_TEST_KNOWN_HOSTS")?;
        let echo = TcpListener::bind("127.0.0.1:0")?;
        let echo_port = echo.local_addr()?.port();
        echo.set_nonblocking(true)?;
        let stop = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let flag = stop.clone();
        let thread = std::thread::spawn(move || {
            while !flag.load(std::sync::atomic::Ordering::Relaxed) {
                if let Ok((mut socket, _)) = echo.accept() {
                    // Windows accepts can inherit the listener's nonblocking mode.
                    if let Err(error) = socket.set_nonblocking(false) {
                        eprintln!("echo socket setup: {error}");
                        continue;
                    }
                    let _ = socket.set_read_timeout(Some(Duration::from_secs(2)));
                    std::thread::spawn(move || {
                        let mut bytes = [0; 4096];
                        while let Ok(n) = socket.read(&mut bytes) {
                            if n == 0 || socket.write_all(&bytes[..n]).is_err() {
                                break;
                            }
                        }
                    });
                }
                std::thread::sleep(Duration::from_millis(10));
            }
        });
        let result = (|| -> Result<(), Box<dyn std::error::Error>> {
            for kind in ["local", "remote", "dynamic"] {
                let listen = free_port()?;
                let mut cmd = crate::command("127.0.0.1", "fixture", port)?;
                crate::ssh_options(&mut cmd, Some(&key), None)?;
                Tunnel {
                    kind: kind.into(),
                    listen_port: listen,
                    target_host: "127.0.0.1".into(),
                    target_port: echo_port,
                }
                .apply(&mut cmd)?;
                let host = cmd.get_argv_mut().pop().ok_or("missing host")?;
                cmd.args([
                    "-N",
                    "-T",
                    "-o",
                    "BatchMode=yes",
                    "-o",
                    "StrictHostKeyChecking=yes",
                    "-o",
                    &format!("UserKnownHostsFile={known}"),
                    "-o",
                    &format!("GlobalKnownHostsFile={known}"),
                    "-o",
                    "LogLevel=ERROR",
                ]);
                cmd.arg(host);
                let mut child = Running(
                    Command::new(&cmd.get_argv()[0])
                        .args(&cmd.get_argv()[1..])
                        .stdin(Stdio::null())
                        .stdout(Stdio::null())
                        .stderr(Stdio::piped())
                        .spawn()?,
                );
                let mut stream = connect(listen, &mut child.0)?;
                if kind == "dynamic" {
                    stream.write_all(&[5, 1, 0])?;
                    let mut hello = [0; 2];
                    stream.read_exact(&mut hello)?;
                    assert_eq!(hello, [5, 0]);
                    let [hi, lo] = echo_port.to_be_bytes();
                    stream.write_all(&[5, 1, 0, 1, 127, 0, 0, 1, hi, lo])?;
                    let mut reply = [0; 10];
                    stream.read_exact(&mut reply)?;
                    assert_eq!(&reply[..4], &[5, 0, 0, 1]);
                }
                let payload = "Tunnel tiếng Việt 🚀".as_bytes();
                stream.write_all(payload)?;
                let mut received = vec![0; payload.len()];
                if let Err(error) = stream.read_exact(&mut received) {
                    let _ = child.0.kill();
                    let _ = child.0.wait();
                    let mut stderr = String::new();
                    if let Some(mut pipe) = child.0.stderr.take() {
                        let _ = pipe.read_to_string(&mut stderr);
                    }
                    return Err(format!("{kind} payload read: {error}; ssh: {stderr}").into());
                }
                assert_eq!(received, payload);
                drop(stream);
                drop(child);
                let deadline = Instant::now() + Duration::from_secs(5);
                loop {
                    if TcpListener::bind(("127.0.0.1", listen)).is_ok() {
                        break;
                    }
                    if Instant::now() >= deadline {
                        return Err(format!("{kind} listener leaked after ssh stopped").into());
                    }
                    std::thread::sleep(Duration::from_millis(50));
                }
                println!("{kind}: Unicode round-trip and listener cleanup passed");
            }
            Ok(())
        })();
        stop.store(true, std::sync::atomic::Ordering::Relaxed);
        let _ = thread.join();
        result
    }
    #[test]
    fn tunnel_arguments_bind_loopback() -> Result<(), String> {
        for (kind, flag, spec) in [
            ("local", "-L", "127.0.0.1:8080:localhost:80"),
            ("remote", "-R", "127.0.0.1:8080:localhost:80"),
            ("dynamic", "-D", "127.0.0.1:8080"),
        ] {
            let mut cmd = crate::command("server", "alice", 22)?;
            Tunnel {
                kind: kind.into(),
                listen_port: 8080,
                target_host: "localhost".into(),
                target_port: 80,
            }
            .apply(&mut cmd)?;
            let args: Vec<_> = cmd
                .get_argv()
                .iter()
                .map(|s| s.to_string_lossy().into_owned())
                .collect();
            assert!(args.windows(2).any(|a| a == [flag, spec]));
            assert_eq!(args.last().map(String::as_str), Some("server"));
            assert!(args.iter().any(|a| a == "ExitOnForwardFailure=yes"));
        }
        Ok(())
    }
    #[test]
    fn reject_invalid_tunnels() {
        for (kind, port, target, target_port) in [
            ("unknown", 80, "host", 22),
            ("dynamic", 0, "", 0),
            ("local", 80, "host:80:evil", 0),
            ("remote", 80, "host;cmd", 22),
            ("local", 80, "-option", 22),
        ] {
            assert!(Tunnel {
                kind: kind.into(),
                listen_port: port,
                target_host: target.into(),
                target_port
            }
            .apply(&mut CommandBuilder::new("ssh"))
            .is_err());
        }
    }
}
