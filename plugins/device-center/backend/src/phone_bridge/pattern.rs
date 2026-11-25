use super::{recovery, Phone};
use serde::Deserialize;
use serde_json::Value;
use std::{
    io::{BufRead, BufReader, Read, Write},
    process::{Child, ChildStdin, ChildStdout, Command, Stdio},
    sync::{Arc, Mutex},
    thread::{self, JoinHandle},
    time::Duration,
};
use zeroize::Zeroizing;
mod vault;

const K80: &str = "24117RK2CC";

pub(super) fn should_offer(model: &Value, display: &Value, opted_in: bool) -> bool {
    opted_in && model == K80 && display["secure"] == true && display["locked"] == true
}

type Pipe = Arc<Mutex<Option<ChildStdin>>>;

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
enum Request {
    State,
    Load,
    Save { pattern: Vec<u8> },
    Forget,
}

fn communicate(vault: vault::Vault, output: ChildStdout, input: Pipe) -> bool {
    let mut output = BufReader::new(output);
    loop {
        let mut line = Zeroizing::new(Vec::new());
        if !matches!((&mut output).take(8193).read_until(b'\n', &mut line), Ok(1..=8192))
            || line.last() != Some(&b'\n')
        {
            return false;
        }
        if line.as_slice() == b"unlocked\n" {
            return true;
        }
        let Ok(request) = serde_json::from_slice(&line) else {
            return false;
        };
        let result = match request {
            Request::State => Ok(None),
            Request::Load => vault.load().map(Some),
            Request::Save { pattern } => {
                let pattern = Zeroizing::new(pattern);
                vault.save(&pattern).map(|()| None)
            }
            Request::Forget => vault.forget().map(|()| None),
        };
        #[derive(serde::Serialize)]
        struct Response<'a> {
            state: &'static str,
            pattern: Option<&'a [u8]>,
            error: Option<&'static str>,
        }
        let response = Response {
            state: vault.state(),
            pattern: result.as_ref().ok().and_then(|value| value.as_ref()).map(|value| value.as_slice()),
            error: result.as_ref().err().copied(),
        };
        let Ok(mut writer) = input.lock() else { return false };
        let Some(writer) = writer.as_mut() else { return false };
        if serde_json::to_writer(&mut *writer, &response).is_err() || writer.write_all(b"\n").is_err() {
            return false;
        }
    }
}

pub(super) fn forget(phone: &Phone) -> Result<(), String> {
    vault::forget(phone).map_err(str::to_owned)
}

pub(super) struct Window {
    child: Child,
    input: Pipe,
    reply: Option<JoinHandle<bool>>,
}

impl Window {
    pub(super) fn open(phone: &Phone) -> Result<Option<Self>, String> {
        let binding = phone.adb_recovery.as_ref().ok_or("手机尚未绑定 ADB")?;
        let endpoint = recovery::binding_check(phone)?;
        let (python, _) = recovery::helper(phone)?;
        let adb = crate::adb::find().ok_or("本机未找到 ADB")?;
        let executable = std::env::current_exe().map_err(|_| "找不到外设中心安装目录")?;
        let bin = executable.parent().ok_or("找不到外设中心安装目录")?;
        let window = bin.join("flowhub-pattern-unlock");
        let driver = bin.join("pattern-gesture.py");
        if !window.is_file() || !driver.is_file() || !bin.join("pattern-gesture.jar").is_file() {
            return Err("外设中心缺少 K80 图案解锁组件".into());
        }
        let args = [
            driver.to_str().ok_or("图案组件路径无效")?,
            adb.to_str().ok_or("ADB 路径无效")?,
            endpoint.as_str(),
            binding.identity.as_str(),
        ];
        let status = crate::read_system_query(
            &python, &[args[0], args[1], args[2], args[3], "--lock-status"],
            Duration::from_secs(12), 32,
        ).map_err(|_| "无法确认 K80 的 ADB 身份和锁屏状态，请先检查 ADB 连接")?;
        match status.as_slice() {
            b"unlocked\n" => return Ok(None),
            b"locked\n" => {},
            _ => return Err("无法确认 K80 的锁屏状态".into()),
        }
        let vault = vault::Vault::new(phone).ok_or("无法访问图案存储")?;
        let mut child = Command::new(window)
            .arg(python)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|_| "无法打开图案解锁窗口")?;
        let output = child.stdout.take().ok_or("无法连接图案解锁窗口")?;
        let input = Arc::new(Mutex::new(child.stdin.take()));
        let pipe = input.clone();
        let reply = thread::spawn(move || communicate(vault, output, pipe));
        Ok(Some(Self { child, input, reply: Some(reply) }))
    }

    pub(super) fn active(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(None))
    }

    pub(super) fn unlock_confirmed(&mut self) -> bool {
        let Some(status) = self.child.try_wait().ok().flatten() else {
            return false;
        };
        if !status.success() {
            return false;
        }
        self.reply.take().is_some_and(|reply| reply.join().unwrap_or(false))
    }
}

impl Drop for Window {
    fn drop(&mut self) {
        // Closing stdin revokes the window lease, including when the backend exits.
        if let Ok(mut input) = self.input.lock() {
            drop(input.take());
        }
        let deadline = std::time::Instant::now() + Duration::from_millis(300);
        while self.active() && std::time::Instant::now() < deadline {
            thread::sleep(Duration::from_millis(20));
        }
        if self.active() {
            let _ = self.child.kill();
        }
        let _ = self.child.wait();
        if let Some(reply) = self.reply.take() {
            let _ = reply.join();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn prompts_only_for_locked_k80_after_explicit_connection() {
        let locked = json!({"secure": true, "locked": true, "screenOn": false});
        assert!(should_offer(&json!(K80), &locked, true));
        assert!(!should_offer(&json!(K80), &locked, false));
        assert!(!should_offer(&json!("other-phone"), &locked, true));
        assert!(!should_offer(&json!(K80), &json!({"secure": true, "locked": false}), true));
        assert!(!should_offer(&json!(K80), &json!({"secure": false, "locked": true}), true));
    }

    #[test]
    fn only_a_successful_native_receipt_renews_the_viewer() {
        for (script, expected) in [
            ("printf 'unlocked\\n'", true),
            ("exit 0", false),
            ("printf 'unlocked\\n'; exit 1", false),
        ] {
            let mut child = Command::new("/bin/sh")
                .args(["-c", script])
                .stdout(Stdio::piped())
                .spawn()
                .unwrap();
            let output = child.stdout.take().unwrap();
            let reply = thread::spawn(move || {
                let mut receipt = Vec::new();
                output.take(32).read_to_end(&mut receipt).is_ok() && receipt == b"unlocked\n"
            });
            let mut prompt = Window { child, input: Default::default(), reply: Some(reply) };
            prompt.child.wait().unwrap();
            assert_eq!(prompt.unlock_confirmed(), expected);
            assert!(!prompt.unlock_confirmed());
        }
    }
}
