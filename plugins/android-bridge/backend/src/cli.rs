use super::{dispatch, refresh_adb, State};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    fs::{self, DirBuilder, File, OpenOptions},
    io::{self, BufRead, BufReader, Read, Write},
    os::unix::{
        fs::{DirBuilderExt, FileTypeExt, OpenOptionsExt, PermissionsExt},
        net::{UnixListener, UnixStream},
    },
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    thread,
    time::Duration,
};

const REQUEST_LIMIT: u64 = 64 * 1024;
const REPLY_LIMIT: u64 = 8 * 1024 * 1024;
const MAX_TEXT_CHARS: usize = 1024;
const MAX_FRAME_ID_LEN: usize = 128;

#[derive(Debug, Deserialize)]
#[serde(tag = "command", rename_all = "snake_case", deny_unknown_fields)]
enum StructuredRequest {
    PhoneAction { id: String, action: Value },
}

fn directory(root: &Path) -> PathBuf {
    root.join("cli")
}

fn check_private(path: &Path) -> io::Result<()> {
    let metadata = fs::symlink_metadata(path)?;
    if !metadata.is_dir() || metadata.permissions().mode() & 0o077 != 0 {
        return Err(io::Error::new(
            io::ErrorKind::PermissionDenied,
            "CLI 目录须为私有目录",
        ));
    }
    Ok(())
}

fn bind(root: &Path) -> io::Result<(UnixListener, File)> {
    let directory = directory(root);
    match DirBuilder::new().mode(0o700).create(&directory) {
        Ok(()) => (),
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => (),
        Err(error) => return Err(error),
    }
    check_private(&directory)?;
    let lock = OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(false)
        .mode(0o600)
        .open(directory.join("lock"))?;
    lock.try_lock()?;
    let path = directory.join("control.sock");
    match fs::symlink_metadata(&path) {
        Ok(metadata) if metadata.file_type().is_socket() => fs::remove_file(&path)?,
        Ok(_) => return Err(io::Error::new(io::ErrorKind::AlreadyExists, "CLI 路径已被占用")),
        Err(error) if error.kind() == io::ErrorKind::NotFound => (),
        Err(error) => return Err(error),
    }
    let listener = UnixListener::bind(&path)?;
    fs::set_permissions(&path, fs::Permissions::from_mode(0o600))?;
    Ok((listener, lock))
}

fn performance_args(action: &str) -> Option<(&str, bool)> {
    let fields = action.split_whitespace().collect::<Vec<_>>();
    let (id, refresh) = match fields.as_slice() {
        ["adb", "performance", id] => (*id, false),
        ["adb", "performance", id, "--refresh"] => (*id, true),
        _ => return None,
    };
    (!id.is_empty()
        && id.len() <= 80
        && id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_'))
    .then_some((id, refresh))
}

fn history_id(action: &str) -> Option<&str> {
    let fields = action.split_whitespace().collect::<Vec<_>>();
    match fields.as_slice() {
        ["adb", "history", id] if crate::performance_history::valid_id(id) => Some(id),
        _ => None,
    }
}

fn mirror_args(action: &str) -> Option<(&str, &str)> {
    let fields = action.split_whitespace().collect::<Vec<_>>();
    match fields.as_slice() {
        ["adb", "mirror", method @ ("start" | "status" | "stop"), id]
            if crate::performance_history::valid_id(id) =>
        {
            Some((method, id))
        }
        _ => None,
    }
}

fn unlock_alias(action: &str) -> Option<&str> {
    let mut fields = action.split_whitespace();
    match (fields.next(), fields.next(), fields.next(), fields.next()) {
        (Some("adb"), Some("unlock"), Some(alias), None)
            if alias.len() <= 64
                && alias
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_') =>
        {
            Some(alias)
        }
        _ => None,
    }
}

fn phone_args(action: &str) -> Option<(&str, &str)> {
    let fields = action.split_whitespace().collect::<Vec<_>>();
    match fields.as_slice() {
        ["phone", "list"] => Some(("list", "")),
        [
            "phone",
            method @ ("connect" | "disconnect" | "frame" | "wake" | "recover" | "recovery_status"),
            id,
        ] if (16..=80).contains(&id.len())
            && id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-') =>
        {
            Some((method, id))
        }
        _ => None,
    }
}

fn auto_args(action: &str) -> bool {
    matches!(
        action.split_whitespace().collect::<Vec<_>>().as_slice(),
        ["phone", "auto", "on" | "off", id] if crate::phone_bridge::valid_id(id)
    )
}

fn valid_frame_id(value: &str) -> bool {
    value.len() <= MAX_FRAME_ID_LEN
        && value
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_' | b'.' | b':'))
}

fn validate_action(action: &Value) -> Result<Value, String> {
    let obj = action.as_object().ok_or("控制指令必须为对象")?;
    let kind = obj
        .get("type")
        .and_then(Value::as_str)
        .ok_or("缺少控制类型")?;
    let frame_id = match obj.get("frameId") {
        None => "",
        Some(v) => {
            let s = v.as_str().ok_or("frameId 必须为字符串")?;
            if !valid_frame_id(s) {
                return Err("frameId 无效".into());
            }
            s
        }
    };
    let coord = |key: &str| -> Result<i64, String> {
        let value = obj
            .get(key)
            .and_then(Value::as_i64)
            .ok_or_else(|| format!("缺少或无效的坐标参数：{key}"))?;
        if !(0..=20_000).contains(&value) {
            return Err(format!("坐标超出范围：{key}"));
        }
        Ok(value)
    };
    match kind {
        "tap" => Ok(json!({
            "type": "tap",
            "x": coord("x")?,
            "y": coord("y")?,
            "frameId": frame_id,
        })),
        "swipe" => {
            let duration = obj
                .get("duration")
                .map(|v| v.as_i64().ok_or("滑动时长无效"))
                .transpose()?
                .unwrap_or(400);
            if !(50..=5000).contains(&duration) {
                return Err("滑动时长须在 50 到 5000 毫秒之间".into());
            }
            Ok(json!({
                "type": "swipe",
                "x1": coord("x1")?,
                "y1": coord("y1")?,
                "x2": coord("x2")?,
                "y2": coord("y2")?,
                "duration": duration,
                "frameId": frame_id,
            }))
        }
        "back" | "home" | "recents" => Ok(json!({
            "type": kind,
            "frameId": frame_id,
        })),
        "text" => {
            let text = obj
                .get("text")
                .and_then(Value::as_str)
                .ok_or("缺少输入文字")?;
            if text.is_empty() || text.chars().count() > MAX_TEXT_CHARS {
                return Err(format!("输入文字长度须在 1 到 {MAX_TEXT_CHARS} 字符之间"));
            }
            Ok(json!({
                "type": "text",
                "text": text,
                "frameId": frame_id,
            }))
        }
        _ => Err("不支持的 Phone Bridge 控制类型".into()),
    }
}

fn execute_structured(state: &Arc<Mutex<State>>, raw: &str) -> Result<Value, String> {
    let request: StructuredRequest =
        serde_json::from_str(raw).map_err(|_| "结构化 CLI 请求无效".to_string())?;
    match request {
        StructuredRequest::PhoneAction { id, action } => {
            if !crate::phone_bridge::valid_id(&id) {
                return Err("手机标识无效".into());
            }
            let checked = validate_action(&action)?;
            let data = dispatch(state, "phone_action", &json!({"id": id, "action": checked}))?;
            Ok(json!({"pid": std::process::id(), "version": env!("CARGO_PKG_VERSION"), "data": data}))
        }
    }
}

fn execute(state: &Arc<Mutex<State>>, action: &str) -> Result<Value, String> {
    if action.starts_with('{') {
        return execute_structured(state, action);
    }
    let fields = action.split_whitespace().collect::<Vec<_>>();
    if let ["phone", "auto", mode @ ("on" | "off"), id] = fields.as_slice() {
        if !crate::phone_bridge::valid_id(id) {
            return Err("手机标识无效".into());
        }
        let data = dispatch(
            state,
            "phone_auto_recovery",
            &json!({"id": id, "enabled": *mode == "on"}),
        )?;
        return Ok(json!({"version": env!("CARGO_PKG_VERSION"), "pid": std::process::id(), "data": data}));
    }
    let value = match action {
        "status" => dispatch(state, "status_snapshot", &Value::Null)?,
        "refresh" => {
            refresh_adb(state);
            dispatch(state, "status_snapshot", &Value::Null)?
        }
        _ if unlock_alias(action).is_some() => {
            super::phone_bridge::unlock_by_alias(unlock_alias(action).unwrap())?
        }
        _ if phone_args(action).is_some() => {
            let (method, id) = phone_args(action).expect("validated phone command");
            dispatch(state, &format!("phone_{method}"), &json!({"id": id}))?
        }
        _ if mirror_args(action).is_some() => {
            let (method, id) = mirror_args(action).expect("validated mirror command");
            dispatch(state, &format!("adb_mirror_{method}"), &json!({"id": id}))?
        }
        _ => match performance_args(action) {
            Some((id, refresh)) => {
                dispatch(state, "adb_performance", &json!({"id": id, "refresh": refresh}))?
            }
            None => match history_id(action) {
                Some(id) => dispatch(state, "adb_performance_history", &json!({"id": id}))?,
                None => return Err("未知 CLI 命令".into()),
            },
        },
    };
    Ok(json!({"pid": std::process::id(), "version": env!("CARGO_PKG_VERSION"), "data": value}))
}

pub fn serve(root: &Path, state: Arc<Mutex<State>>) -> io::Result<()> {
    let (listener, lock) = bind(root)?;
    thread::Builder::new()
        .name("android-bridge-cli".into())
        .spawn(move || {
            let _lock = lock;
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { break };
                if stream.set_read_timeout(Some(Duration::from_secs(1))).is_err()
                    || stream.set_write_timeout(Some(Duration::from_secs(2))).is_err()
                {
                    continue;
                }
                let mut line = String::new();
                let result = match BufReader::new((&stream).take(REQUEST_LIMIT)).read_line(&mut line) {
                    Ok(_) if line.ends_with('\n') => execute(&state, line.trim_end_matches('\n')),
                    _ => Err("CLI 请求未结束或超过限制".into()),
                };
                let response = match result {
                    Ok(value) => json!({"result": value}),
                    Err(error) => json!({"error": error}),
                };
                let _ = writeln!(stream, "{response}");
            }
        })?;
    Ok(())
}

fn parse_frame_flag(rest: &[String]) -> Result<(Option<String>, Vec<String>), String> {
    let mut frame = None;
    let mut out = Vec::new();
    let mut i = 0;
    while i < rest.len() {
        if rest[i] == "--frame" {
            let value = rest.get(i + 1).ok_or("--frame 缺少参数值")?;
            if !valid_frame_id(value) {
                return Err("frameId 无效".into());
            }
            frame = Some(value.clone());
            i += 2;
        } else {
            out.push(rest[i].clone());
            i += 1;
        }
    }
    Ok((frame, out))
}

fn parse_coord(raw: &str, name: &str) -> Result<i64, String> {
    let value: i64 = raw.parse().map_err(|_| format!("{name} 须为整数"))?;
    if !(0..=20_000).contains(&value) {
        return Err(format!("{name} 超出范围"));
    }
    Ok(value)
}

fn save_screenshot_jpeg(frame: &Value, output: &Path) -> Result<Value, String> {
    let encoded = frame["image"].as_str().ok_or("抓帧响应缺少图像数据")?;
    let bytes = B64.decode(encoded).map_err(|_| "抓帧图像 Base64 解码失败")?;
    if bytes.len() < 3 || bytes[0] != 0xFF || bytes[1] != 0xD8 || bytes[2] != 0xFF {
        return Err("抓帧返回的内容不是有效 JPEG".into());
    }
    if output.exists() || fs::symlink_metadata(output).is_ok() {
        return Err("输出文件已存在，请选择新路径".into());
    }
    let parent = output.parent().ok_or("输出目录无效")?;
    if !parent.as_os_str().is_empty() && !parent.is_dir() {
        return Err("输出目录不存在".into());
    }
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(output)
        .map_err(|e| format!("无法创建截图文件：{e}"))?;
    let write_result = file
        .write_all(&bytes)
        .and_then(|()| file.flush());
    drop(file);
    if let Err(error) = write_result {
        let _ = fs::remove_file(output);
        return Err(format!("写入截图失败：{error}"));
    }
    Ok(json!({
        "path": output,
        "bytes": bytes.len(),
        "width": frame["width"],
        "height": frame["height"],
        "frameId": frame["id"],
        "route": frame["route"],
    }))
}

fn send_request(line: &str) -> Result<Value, String> {
    let root = std::env::var_os("FLOWHUB_PLUGIN_DATA")
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("HOME")
                .map(PathBuf::from)
                .map(|home| home.join("Library/Application Support/FlowHub/android-bridge"))
        })
        .ok_or("找不到安卓桥接数据目录")?;
    let directory = directory(&root);
    check_private(&directory).map_err(|_| "CLI 目录不可用，请先在 FlowHub 中打开安卓桥接")?;
    let mut stream = UnixStream::connect(directory.join("control.sock"))
        .map_err(|_| "无法连接安卓桥接，请在 FlowHub 中打开或重新加载插件")?;
    stream
        .set_read_timeout(Some(Duration::from_secs(36)))
        .map_err(|e| e.to_string())?;
    stream
        .set_write_timeout(Some(Duration::from_secs(2)))
        .map_err(|e| e.to_string())?;
    writeln!(stream, "{line}").map_err(|e| e.to_string())?;
    let mut reply = String::new();
    BufReader::new(stream.take(REPLY_LIMIT))
        .read_line(&mut reply)
        .map_err(|e| e.to_string())?;
    if !reply.ends_with('\n') {
        return Err("安卓桥接 CLI 响应未结束或超过限制".into());
    }
    serde_json::from_str(&reply).map_err(|_| "安卓桥接 CLI 响应格式无效".into())
}

fn read_stdin_text() -> Result<String, String> {
    let mut buf = Vec::new();
    io::stdin()
        .take((MAX_TEXT_CHARS * 4 + 4) as u64)
        .read_to_end(&mut buf)
        .map_err(|e| format!("读取标准输入失败：{e}"))?;
    let text = String::from_utf8(buf).map_err(|_| "输入内容必须是有效的 UTF-8 文本")?;
    if text.is_empty() || text.chars().count() > MAX_TEXT_CHARS {
        return Err(format!("输入文字长度须在 1 到 {MAX_TEXT_CHARS} 字符之间"));
    }
    Ok(text)
}

pub fn run(args: &[String]) -> Result<Value, String> {
    let joined = args.join(" ");
    let commands = [
        "status",
        "refresh",
        "adb performance <id> [--refresh]",
        "adb history <id>",
        "adb mirror start|status|stop <id>",
        "adb unlock <alias>",
        "phone list",
        "phone connect|disconnect|frame|wake|recover|recovery_status <id>",
        "phone screenshot <id> --output <path>",
        "phone tap <id> <x> <y> [--frame <frameId>]",
        "phone swipe <id> <x1> <y1> <x2> <y2> [--duration <ms>] [--frame <frameId>]",
        "phone key <id> back|home|recents",
        "phone text <id> --stdin [--frame <frameId>]",
        "phone auto on|off <id>",
    ];
    let refs = args.iter().map(String::as_str).collect::<Vec<_>>();
    match refs.as_slice() {
        [] | ["--help"] | ["help"] => return Ok(json!({"result": {"commands": commands}})),
        ["phone", "screenshot", id, "--output", output] => {
            if !crate::phone_bridge::valid_id(id) {
                return Err("手机标识无效".into());
            }
            let reply = send_request(&format!("phone frame {id}"))?;
            if let Some(error) = reply["error"].as_str() {
                return Err(error.to_string());
            }
            let frame = &reply["result"]["data"];
            let saved = save_screenshot_jpeg(frame, Path::new(output))?;
            return Ok(json!({
                "result": {
                    "version": reply["result"]["version"],
                    "pid": reply["result"]["pid"],
                    "data": saved,
                }
            }));
        }
        ["phone", "tap", id, ..] => {
            if !crate::phone_bridge::valid_id(id) {
                return Err("手机标识无效".into());
            }
            let (frame, rest) = parse_frame_flag(&args[3..])?;
            if rest.len() != 2 {
                return Err("用法：phone tap <id> <x> <y> [--frame <frameId>]".into());
            }
            let payload = json!({
                "command": "phone_action",
                "id": id,
                "action": {
                    "type": "tap",
                    "x": parse_coord(&rest[0], "x")?,
                    "y": parse_coord(&rest[1], "y")?,
                    "frameId": frame.unwrap_or_default(),
                }
            });
            return send_request(&payload.to_string());
        }
        ["phone", "swipe", id, ..] => {
            if !crate::phone_bridge::valid_id(id) {
                return Err("手机标识无效".into());
            }
            let mut duration: i64 = 400;
            let (frame, rest_without_frame) = parse_frame_flag(&args[3..])?;
            let mut coords = Vec::new();
            let mut i = 0;
            while i < rest_without_frame.len() {
                if rest_without_frame[i] == "--duration" {
                    let raw = rest_without_frame.get(i + 1).ok_or("--duration 缺少参数值")?;
                    duration = raw.parse().map_err(|_| "滑动时长须为整数")?;
                    if !(50..=5000).contains(&duration) {
                        return Err("滑动时长须在 50 到 5000 毫秒之间".into());
                    }
                    i += 2;
                } else {
                    coords.push(rest_without_frame[i].as_str());
                    i += 1;
                }
            }
            if coords.len() != 4 {
                return Err("用法：phone swipe <id> <x1> <y1> <x2> <y2> [--duration <ms>] [--frame <frameId>]".into());
            }
            let payload = json!({
                "command": "phone_action",
                "id": id,
                "action": {
                    "type": "swipe",
                    "x1": parse_coord(coords[0], "x1")?,
                    "y1": parse_coord(coords[1], "y1")?,
                    "x2": parse_coord(coords[2], "x2")?,
                    "y2": parse_coord(coords[3], "y2")?,
                    "duration": duration,
                    "frameId": frame.unwrap_or_default(),
                }
            });
            return send_request(&payload.to_string());
        }
        ["phone", "key", id, key @ ("back" | "home" | "recents")] => {
            if !crate::phone_bridge::valid_id(id) {
                return Err("手机标识无效".into());
            }
            let payload = json!({
                "command": "phone_action",
                "id": id,
                "action": {
                    "type": key,
                    "frameId": "",
                }
            });
            return send_request(&payload.to_string());
        }
        ["phone", "text", id, ..] => {
            if !crate::phone_bridge::valid_id(id) {
                return Err("手机标识无效".into());
            }
            let (frame, rest) = parse_frame_flag(&args[3..])?;
            if rest.as_slice() != ["--stdin"] {
                return Err("用法：phone text <id> --stdin [--frame <frameId>]".into());
            }
            let text = read_stdin_text()?;
            let payload = json!({
                "command": "phone_action",
                "id": id,
                "action": {
                    "type": "text",
                    "text": text,
                    "frameId": frame.unwrap_or_default(),
                }
            });
            return send_request(&payload.to_string());
        }
        _ => {}
    }
    let action = match args {
        [cmd] if cmd == "status" => "status",
        [cmd] if cmd == "refresh" => "refresh",
        _ if performance_args(&joined).is_some()
            || history_id(&joined).is_some()
            || mirror_args(&joined).is_some()
            || unlock_alias(&joined).is_some()
            || phone_args(&joined).is_some()
            || auto_args(&joined) =>
        {
            &joined
        }
        _ => return Err("未知安卓桥接命令，请用 --cli --help 查看支持的命令".into()),
    };
    send_request(action)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unlock_accepts_only_a_bound_alias_selector() {
        assert_eq!(unlock_alias("adb unlock k80-easytier"), Some("k80-easytier"));
        for command in [
            "adb unlock",
            "adb unlock ../phone",
            "adb unlock 127.0.0.1:5555",
            "adb unlock phone --saved",
        ] {
            assert!(unlock_alias(command).is_none());
        }
    }

    #[test]
    fn automatic_cli_accepts_paired_uuid_but_no_extra_commands() {
        assert!(auto_args("phone auto on 05e9e626-23c0-49d4-8223-b04ccb9fbe66"));
        assert!(auto_args("phone auto off paired-phone-123456"));
        for value in [
            "phone auto enable paired-phone-123456",
            "phone auto on http://example.com",
            "phone auto on ../../private",
            "phone auto on paired-phone-123456 --force",
        ] {
            assert!(!auto_args(value));
        }
    }

    #[test]
    fn phone_cli_does_not_accept_urls_commands_or_unpaired_paths() {
        assert_eq!(phone_args("phone list"), Some(("list", "")));
        assert_eq!(
            phone_args("phone connect paired-phone-123456"),
            Some(("connect", "paired-phone-123456"))
        );
        for s in [
            "phone shell paired-phone-123456",
            "phone connect http://example.com",
            "phone frame ../private",
            "phone connect paired-phone-123456 --force",
        ] {
            assert!(phone_args(s).is_none());
        }
    }

    #[test]
    fn mirror_cli_accepts_only_fixed_actions_and_observed_device_ids() {
        assert_eq!(
            mirror_args("adb mirror start adb-phone"),
            Some(("start", "adb-phone"))
        );
        for text in [
            "adb mirror start 192.0.2.1:5555",
            "adb mirror shell adb-phone",
            "adb mirror start ../phone",
            "adb mirror start adb-phone --record",
        ] {
            assert!(mirror_args(text).is_none());
        }
        let state = Arc::new(Mutex::new(State::new()));
        assert!(execute(&state, "adb mirror start adb-phone")
            .unwrap_err()
            .contains("不在列表"));
        assert_eq!(
            execute(&state, "adb mirror status adb-phone").unwrap()["data"]["status"],
            "idle"
        );
        assert_eq!(
            execute(&state, "adb mirror stop adb-phone").unwrap()["data"]["status"],
            "idle"
        );
    }

    #[test]
    fn performance_cli_limits_input_and_uses_online_device_validation() {
        assert_eq!(
            performance_args("adb performance adb-phone-abc"),
            Some(("adb-phone-abc", false))
        );
        assert_eq!(
            performance_args("adb performance adb-phone-abc --refresh"),
            Some(("adb-phone-abc", true))
        );
        for action in [
            "adb shell id",
            "adb performance ../escape",
            "adb performance phone --force",
            "adb performance phone;id",
        ] {
            assert!(performance_args(action).is_none());
        }
        let state = Arc::new(Mutex::new(State::new()));
        assert!(execute(&state, "adb performance adb-phone-abc")
            .unwrap_err()
            .contains("当前没有可用"));
    }

    #[test]
    fn structured_phone_action_validates_payload_and_rejects_unknown_fields() {
        assert!(validate_action(&json!({"type": "tap", "x": 100, "y": 200, "frameId": "f-1"})).is_ok());
        assert!(validate_action(&json!({"type": "swipe", "x1": 1, "y1": 2, "x2": 3, "y2": 4, "duration": 300})).is_ok());
        assert!(validate_action(&json!({"type": "back"})).is_ok());
        assert!(validate_action(&json!({"type": "text", "text": "你好 FlowHub"})).is_ok());
        assert!(validate_action(&json!({"type": "shell", "cmd": "id"})).is_err());
        assert!(validate_action(&json!({"type": "swipe", "x1": 1, "y1": 2, "x2": 3, "y2": 4, "duration": 10})).is_err());
        assert!(validate_action(&json!({"type": "text", "text": ""})).is_err());
        assert!(validate_action(&json!({"type": "tap", "x": -1, "y": 0})).is_err());
        assert!(validate_action(&json!({"type": "tap", "x": 1, "y": 2, "frameId": "../bad"})).is_err());
        let state = Arc::new(Mutex::new(State::new()));
        assert!(execute(&state, r#"{"command":"phone_action","id":"paired-phone-123456","extra":1,"action":{"type":"back"}}"#).is_err());
        assert!(execute(&state, r#"{"command":"phone_action","id":"bad","action":{"type":"back"}}"#).is_err());
    }

    #[test]
    fn screenshot_saves_valid_jpeg_without_overwriting_existing_or_symlink() {
        let root = PathBuf::from(format!("/tmp/flowhub-android-shot-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        DirBuilder::new().mode(0o700).create(&root).unwrap();
        let target = root.join("shot.jpg");
        let jpeg = [0xFFu8, 0xD8, 0xFF, 0xE0, 0x00, 0x10];
        let frame = json!({
            "id": "frame-1",
            "image": B64.encode(jpeg),
            "width": 1080,
            "height": 2400,
            "route": "EasyTier",
        });
        let saved = save_screenshot_jpeg(&frame, &target).unwrap();
        assert_eq!(saved["bytes"], jpeg.len());
        assert_eq!(saved["frameId"], "frame-1");
        assert_eq!(fs::metadata(&target).unwrap().permissions().mode() & 0o777, 0o600);
        assert!(save_screenshot_jpeg(&frame, &target).is_err());
        let bad_frame = json!({"id": "frame-2", "image": B64.encode(b"not-a-jpeg")});
        assert!(save_screenshot_jpeg(&bad_frame, &root.join("bad.jpg")).is_err());
        assert!(!root.join("bad.jpg").exists());
        let link = root.join("link.jpg");
        std::os::unix::fs::symlink(&target, &link).unwrap();
        assert!(save_screenshot_jpeg(&frame, &link).is_err());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn cli_lease_protects_active_socket_and_recovers_stale_endpoint() {
        let root = PathBuf::from(format!("/tmp/flowhub-android-cli-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        DirBuilder::new().mode(0o700).create(&root).unwrap();
        let (listener, lock) = bind(&root).unwrap();
        let path = directory(&root).join("control.sock");
        assert_eq!(
            fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o600
        );
        assert!(bind(&root).is_err());
        assert!(UnixStream::connect(&path).is_ok());
        drop(listener);
        drop(lock);
        for _ in 0..20 {
            if UnixStream::connect(&path).is_err() {
                break;
            }
            thread::sleep(Duration::from_millis(10));
        }
        assert!(UnixStream::connect(&path).is_err());
        let (listener, lock) = bind(&root).unwrap();
        assert!(UnixStream::connect(&path).is_ok());
        drop(listener);
        drop(lock);
        fs::remove_dir_all(root).unwrap();
    }
}
