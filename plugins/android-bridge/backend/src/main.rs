use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    io::{BufRead, Read, Write},
    process::{Command, Stdio},
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

mod adb;
mod adb_mirror;
mod adb_performance;
mod adb_preferences;
mod battery_history;
mod cli;
mod event_history;
mod local_preferences;
mod performance_history;
mod phone_bridge;
mod toolkit_adb;
mod widget_order;

const MAX_BYTES: u64 = 2 * 1024 * 1024;
const ADB_INTERVAL: Duration = Duration::from_secs(10);

/// Android 设备条目：兼容既有外设中心快照协议，便于前端与组件无痛迁移。
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Device {
    id: String,
    name: String,
    category: String,
    kind: String,
    detail: String,
    status: String,
    battery: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    battery_source: Option<battery_history::Source>,
    vendor: Option<String>,
    product_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    adb: Option<adb::Info>,
}

/// 连接状态变化事件。
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Event {
    at: u64,
    device_id: String,
    name: String,
    category: String,
    action: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    route: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    state: Option<String>,
}

impl Event {
    fn adb(
        at: u64,
        device: &Device,
        info: &adb::Info,
        route: &adb::Connection,
        state: &str,
        action: &str,
    ) -> Self {
        let name = info
            .shared_alias
            .as_ref()
            .or(info.model.as_ref())
            .cloned()
            .unwrap_or_else(|| "Android 设备".into());
        Self {
            at,
            device_id: device.id.clone(),
            name,
            category: "adb".into(),
            action: action.into(),
            route: Some(route.source.as_ref().unwrap_or(&route.transport).clone()),
            state: Some(
                match state {
                    "device" | "offline" | "unauthorized" | "no permissions" | "recovery"
                    | "sideload" | "bootloader" | "connecting" | "authorizing" => state,
                    _ => "unknown",
                }
                .into(),
            ),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LinkedDevice<'a> {
    #[serde(flatten)]
    device: &'a Device,
    #[serde(skip_serializing_if = "Option::is_none")]
    paired_phone_id: Option<&'a str>,
}

fn adb_routes(devices: &[Device]) -> BTreeMap<&str, (&Device, &adb::Info, &adb::Connection)> {
    devices
        .iter()
        .filter_map(|d| d.adb.as_ref().map(|info| (d, info)))
        .flat_map(|(d, info)| {
            info.connections
                .iter()
                .map(move |route| (route.serial.as_str(), (d, info, route)))
        })
        .collect()
}

pub(crate) fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

pub(crate) fn short(s: &str, max: usize) -> String {
    s.trim().chars().filter(|ch| !ch.is_control()).take(max).collect()
}

pub(crate) fn stable_id(category: &str, name: &str, discriminant: &str) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for part in [category, name, discriminant] {
        for byte in part.as_bytes() {
            hash ^= u64::from(*byte);
            hash = hash.wrapping_mul(0x100_0000_01b3);
        }
        hash ^= 0xff;
        hash = hash.wrapping_mul(0x100_0000_01b3);
    }
    format!("{category}-{hash:016x}")
}

pub(crate) fn device(
    category: &str,
    name: String,
    detail: String,
    discriminant: String,
    battery: Option<String>,
    vendor: Option<String>,
    product_id: Option<String>,
) -> Device {
    let id = stable_id(category, &name, &discriminant);
    Device {
        id,
        name: short(&name, 100),
        category: category.into(),
        kind: "phone".into(),
        detail: short(&detail, 240),
        status: "connected".into(),
        battery,
        battery_source: None,
        vendor: vendor.map(|v| short(&v, 80)),
        product_id: product_id.map(|v| short(&v, 80)),
        adb: None,
    }
}

/// 受超时与输出上限保护的只读系统命令执行器。
pub(crate) fn read_system_query(
    program: &str,
    args: &[&str],
    timeout: Duration,
    max_bytes: u64,
) -> Result<Vec<u8>, String> {
    let mut child = Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stderr(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .map_err(|_| "无法运行系统命令".to_string())?;
    let stdout = child.stdout.take().ok_or("无法读取命令输出")?;
    let stderr = child.stderr.take().ok_or("无法读取命令错误")?;
    let out_reader = thread::spawn(move || {
        let mut bytes = Vec::new();
        let limit = max_bytes.saturating_add(1).min(MAX_BYTES + 1);
        stdout.take(limit).read_to_end(&mut bytes).ok()?;
        (bytes.len() as u64 <= max_bytes).then_some(bytes)
    });
    let err_reader = thread::spawn(move || {
        let mut bytes = Vec::new();
        let _ = stderr.take(4096).read_to_end(&mut bytes);
        String::from_utf8_lossy(&bytes).trim().to_string()
    });
    let start = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Ok(status),
            Ok(None) if start.elapsed() < timeout => thread::sleep(Duration::from_millis(20)),
            Ok(None) => {
                let _ = child.kill();
                let _ = child.wait();
                break Err("系统命令执行超时".to_string());
            }
            Err(_) => {
                let _ = child.kill();
                let _ = child.wait();
                break Err("无法等待系统命令".to_string());
            }
        }
    };
    let output = out_reader.join().map_err(|_| "读取命令输出失败")?;
    let err_text = err_reader.join().unwrap_or_default();
    let status = status?;
    if !status.success() {
        return Err(if err_text.is_empty() {
            "系统命令返回失败".into()
        } else {
            short(&err_text, 240)
        });
    }
    output.ok_or_else(|| "命令输出超出上限".into())
}

/// 插件运行时共享状态。
struct State {
    adb: adb::Report,
    adb_query: Arc<Mutex<()>>,
    adb_preferences: adb_preferences::Store,
    battery_history: battery_history::Store,
    performance_history: performance_history::Store,
    events: event_history::Store,
    widget_order: widget_order::Store,
}

impl State {
    fn new() -> Self {
        Self {
            adb: adb::Report::default(),
            adb_query: Arc::new(Mutex::new(())),
            adb_preferences: adb_preferences::Store::default(),
            battery_history: battery_history::Store::default(),
            performance_history: performance_history::Store::default(),
            events: event_history::Store::default(),
            widget_order: widget_order::Store::default(),
        }
    }

    fn apply_adb(&mut self, result: Result<Vec<Device>, adb::Error>) {
        // 仅基于成功观测记录电量与线路变化，分组/别名变更不伪造连接事件。
        if let Ok(next) = &result {
            let time = now();
            self.battery_history.observe(next, time);
            if self.adb.at != 0 {
                let before = adb_routes(&self.adb.devices);
                let after = adb_routes(next);
                for (&serial, &(device, info, route)) in &after {
                    let previous = before.get(serial).map(|(_, _, route)| route.state.as_str());
                    let state = route.state.as_str();
                    if previous == Some(state) {
                        continue;
                    }
                    let action = match (previous, state) {
                        (_, "device") => "connected",
                        (Some("device"), "offline") => "disconnected",
                        _ => "state",
                    };
                    self.events
                        .record(Event::adb(time, device, info, route, state, action));
                }
                for (serial, (device, info, route)) in before {
                    if route.state == "device" && !after.contains_key(serial) {
                        self.events
                            .record(Event::adb(time, device, info, route, "offline", "disconnected"));
                    }
                }
            }
        }
        self.adb.apply(result);
        self.events.sync();
    }

    fn full(&self) -> Value {
        let phone_links = phone_bridge::adb_links(&self.adb.devices);
        let devices: Vec<_> = self
            .adb
            .devices
            .iter()
            .map(|device| LinkedDevice {
                device,
                paired_phone_id: phone_links.get(&device.id).map(String::as_str),
            })
            .collect();
        json!({
            "at": self.adb.at,
            "stale": self.adb.stale(),
            "devices": devices,
            "adb": self.adb.value(),
            "adbPreferences": self.adb_preferences.value(),
            "widgetOrder": self.widget_order.value(),
            "events": self.events.entries(),
            "eventHistoryError": self.events.error,
            "error": self.adb.error,
            "intervalSeconds": ADB_INTERVAL.as_secs(),
        })
    }

    fn status(&self) -> Value {
        let stale = self.adb.stale();
        let rows: Vec<_> = self
            .adb
            .devices
            .iter()
            .take(40)
            .map(|d| {
                json!({
                    "id": d.id,
                    "name": d.name,
                    "category": "adb",
                    "kind": d.kind,
                    "battery": d.battery,
                    "status": if stale { "stale" } else if d.status == "connected" { "healthy" } else { "error" },
                    "summary": format!("ADB · {}", if d.detail.is_empty() { "已发现" } else { &d.detail }),
                })
            })
            .collect();
        json!({
            "title": "安卓桥接",
            "monitoring": true,
            "at": self.adb.at,
            "rows": rows,
            "counts": {"adb": self.adb.devices.len()},
            "error": self.adb.error,
            "stale": stale,
            "count": self.adb.devices.len(),
        })
    }
}

fn refresh_adb(state: &Arc<Mutex<State>>) {
    let Ok((query, checked)) = state.lock().map(|s| (s.adb_query.clone(), s.adb.checked_at)) else {
        return;
    };
    let Ok(_guard) = query.lock() else {
        return;
    };
    if state.lock().is_ok_and(|s| s.adb.checked_at > checked) {
        return;
    }
    let result = adb::read();
    if let Ok(mut s) = state.lock() {
        s.apply_adb(result);
    }
}

fn dispatch(state: &Arc<Mutex<State>>, method: &str, params: &Value) -> Result<Value, String> {
    match method {
        "health" => Ok(json!({
            "protocol": 2,
            "name": "android-bridge",
            "version": env!("CARGO_PKG_VERSION"),
        })),
        "phone_list"
        | "phone_pair"
        | "phone_remove"
        | "phone_connect"
        | "phone_disconnect"
        | "phone_frame"
        | "phone_action"
        | "phone_wake"
        | "phone_recover"
        | "phone_recovery_status"
        | "phone_auto_recovery" => phone_bridge::dispatch(method, params),
        "battery_history" | "battery_history_set_retention" => {
            let id = params["id"]
                .as_str()
                .filter(|s| s.len() <= 64)
                .ok_or("设备标识无效")?;
            let mut s = state.lock().map_err(|_| "状态缓存不可用")?;
            let at = now();
            if method == "battery_history_set_retention" {
                let hours = params["hours"].as_u64().ok_or("日志保留时间无效")?;
                s.battery_history.set_hours(hours, at)?;
            }
            Ok(s.battery_history.value(id, at))
        }
        "adb_performance_history" | "adb_performance_history_settings" => {
            let id = params["id"]
                .as_str()
                .filter(|id| performance_history::valid_id(id))
                .ok_or("设备标识无效")?;
            let mut s = state.lock().map_err(|_| "状态缓存不可用")?;
            let at = now();
            if method == "adb_performance_history_settings" {
                let hours = params["hours"].as_u64().ok_or("性能记录保留时间无效")?;
                let enabled = params["enabled"].as_bool().ok_or("性能记录状态无效")?;
                s.performance_history.settings(hours, enabled, at)?;
            }
            Ok(s.performance_history.value(id, at))
        }
        "widget_order_set" => state
            .lock()
            .map_err(|_| "状态缓存不可用")?
            .widget_order
            .update(params),
        "adb_set_alias" => {
            let id = params["id"].as_str().ok_or("缺少设备标识")?;
            let alias = params["alias"].as_str().ok_or("别名格式无效")?;
            let mut state = state.lock().map_err(|_| "状态缓存不可用")?;
            let info = state
                .adb
                .devices
                .iter()
                .find(|device| device.id == id)
                .and_then(|device| device.adb.as_ref())
                .ok_or("该 ADB 连接已不在列表中，请刷新后重试")?;
            let previous_ids = info.legacy_ids.clone();
            state.adb_preferences.set_alias(id, alias, &previous_ids)
        }
        "adb_set_low_battery_threshold" => {
            let threshold = params["threshold"]
                .as_u64()
                .ok_or("低电量阈值须为 0 到 100 的整数")?;
            state
                .lock()
                .map_err(|_| "状态缓存不可用")?
                .adb_preferences
                .set_threshold(threshold)
        }
        "adb_performance" => {
            let id = params["id"].as_str().ok_or("缺少设备标识")?;
            let mut state = state.lock().map_err(|_| "状态缓存不可用")?;
            let info = state
                .adb
                .devices
                .iter()
                .find(|device| device.id == id)
                .and_then(|device| device.adb.as_ref())
                .filter(|info| info.state == "device" && !state.adb.stale())
                .ok_or("该设备当前没有可用的 ADB 连接")?;
            let sample = adb_performance::request(info, params["refresh"].as_bool() == Some(true))?;
            state.performance_history.observe(id, &sample, now());
            Ok(sample)
        }
        "adb_mirror_start" => {
            let id = params["id"].as_str().ok_or("缺少设备标识")?;
            let selected = state
                .lock()
                .map_err(|_| "状态缓存不可用")?
                .adb
                .devices
                .iter()
                .find(|device| device.id == id)
                .cloned()
                .ok_or("该设备已不在列表中，请刷新后重试")?;
            serde_json::to_value(adb_mirror::request(&selected, "start")?)
                .map_err(|_| "无法读取投屏状态".into())
        }
        "adb_mirror_status" | "adb_mirror_stop" => {
            let id = params["id"]
                .as_str()
                .filter(|id| performance_history::valid_id(id))
                .ok_or("设备标识无效")?;
            serde_json::to_value(adb_mirror::control(id, method == "adb_mirror_stop")?)
                .map_err(|_| "无法读取投屏状态".into())
        }
        "status_snapshot" => state
            .lock()
            .map_err(|_| "状态缓存不可用".to_string())
            .map(|s| s.status()),
        "snapshot" => state
            .lock()
            .map_err(|_| "状态缓存不可用".to_string())
            .map(|s| s.full()),
        "refresh" | "adb_refresh" => {
            refresh_adb(state);
            state
                .lock()
                .map_err(|_| "状态缓存不可用".to_string())
                .map(|s| s.full())
        }
        "widget_api" => match params["action"].as_str() {
            Some("snapshot") => state
                .lock()
                .map_err(|_| "状态缓存不可用".to_string())
                .map(|s| s.status()),
            Some("management") => match params["method"].as_str() {
                Some(
                    method @ ("snapshot"
                    | "refresh"
                    | "adb_refresh"
                    | "adb_performance"
                    | "adb_mirror_start"
                    | "adb_mirror_status"
                    | "adb_mirror_stop"
                    | "adb_performance_history"
                    | "adb_performance_history_settings"
                    | "adb_set_alias"
                    | "adb_set_low_battery_threshold"
                    | "battery_history"
                    | "battery_history_set_retention"
                    | "phone_list"
                    | "phone_pair"
                    | "phone_remove"
                    | "phone_connect"
                    | "phone_disconnect"
                    | "phone_frame"
                    | "phone_action"
                    | "phone_wake"
                    | "phone_recover"
                    | "phone_recovery_status"
                    | "phone_auto_recovery"
                    | "widget_order_set"),
                ) => dispatch(state, method, &params["params"]),
                _ => Err("不支持的组件操作".into()),
            },
            _ => Err("不支持的组件操作".into()),
        },
        _ => Err("未知插件方法".into()),
    }
}

fn persist_histories(state: &Mutex<State>, writer: &Mutex<()>) {
    let Ok(_writer) = writer.lock() else {
        return;
    };
    let pending = state.lock().ok().and_then(|mut s| s.battery_history.pending(now()));
    if let Some(write) = pending {
        let success = write.save();
        if let Ok(mut s) = state.lock() {
            s.battery_history.finish(write.revision, success);
        }
    }
    let pending = state
        .lock()
        .ok()
        .and_then(|mut s| s.performance_history.pending(now()));
    if let Some(write) = pending {
        let success = write.save();
        if let Ok(mut s) = state.lock() {
            s.performance_history.finish(write.revision, success);
        }
    }
}

fn sample_performance_history(state: &Mutex<State>) {
    let devices = {
        let Ok(mut s) = state.lock() else {
            return;
        };
        if !s.performance_history.enabled() {
            return;
        }
        let devices = if s.adb.stale() {
            vec![]
        } else {
            s.adb
                .devices
                .iter()
                .filter_map(|device| {
                    device
                        .adb
                        .as_ref()
                        .filter(|info| info.state == "device")
                        .map(|info| (device.id.clone(), info.clone()))
                })
                .take(performance_history::MAX_DEVICES)
                .collect::<Vec<_>>()
        };
        s.performance_history
            .offline(&devices.iter().map(|(id, _)| id.clone()).collect(), now());
        devices
    };
    for (id, info) in devices {
        if !state.lock().is_ok_and(|s| s.performance_history.enabled()) {
            break;
        }
        let deadline = Instant::now() + Duration::from_secs(4);
        let sample = loop {
            if !state.lock().is_ok_and(|s| s.performance_history.enabled()) {
                return;
            }
            let sample = adb_performance::request(&info, false);
            if sample.as_ref().is_ok_and(|value| value["status"] == "pending")
                && Instant::now() < deadline
            {
                thread::sleep(Duration::from_millis(100));
                continue;
            }
            break sample;
        };
        if let Ok(mut s) = state.lock() {
            let current = !s.adb.stale()
                && s.adb.devices.iter().any(|device| {
                    device.id == id
                        && device.adb.as_ref().is_some_and(|current| {
                            current.state == "device"
                                && current.serial == info.serial
                                && current.transport_id == info.transport_id
                        })
                });
            match sample {
                Ok(sample) if current && sample["status"] == "read" => {
                    s.performance_history.observe(&id, &sample, now())
                }
                _ => s.performance_history.gap(&id, now()),
            }
        }
    }
}

fn main() {
    let mut args = std::env::args().skip(1);
    if args.next().as_deref() == Some("--cli") {
        let response =
            cli::run(&args.collect::<Vec<_>>()).unwrap_or_else(|error| json!({"error": error}));
        println!("{response}");
        if response.get("error").is_some() {
            std::process::exit(1);
        }
        return;
    }
    let mut initial = State::new();
    let root = std::env::var_os("FLOWHUB_PLUGIN_DATA").map(std::path::PathBuf::from);
    initial.widget_order = widget_order::Store::open(root.clone());
    initial.adb_preferences = adb_preferences::Store::open(root.clone());
    initial.battery_history = battery_history::Store::open(root.clone(), now());
    initial.events = event_history::Store::open(root.clone());
    initial.performance_history = performance_history::Store::open(root.clone(), now());
    let state = Arc::new(Mutex::new(initial));
    phone_bridge::automatic::spawn(Arc::clone(&state));
    if let Some(root) = root.as_deref() {
        if let Err(error) = cli::serve(root, Arc::clone(&state)) {
            eprintln!("安卓桥接 CLI 未启动: {error}");
        }
    }
    let writer = Arc::new(Mutex::new(()));
    let history_worker = Arc::clone(&state);
    let history_writer = Arc::clone(&writer);
    thread::spawn(move || loop {
        thread::sleep(Duration::from_secs(10));
        persist_histories(&history_worker, &history_writer);
    });
    let adb_worker = Arc::clone(&state);
    thread::spawn(move || loop {
        refresh_adb(&adb_worker);
        thread::sleep(ADB_INTERVAL);
    });
    let performance_worker = Arc::clone(&state);
    thread::spawn(move || loop {
        let start = Instant::now();
        sample_performance_history(&performance_worker);
        thread::sleep(
            Duration::from_millis(performance_history::INTERVAL).saturating_sub(start.elapsed()),
        );
    });
    let input = std::io::stdin();
    let mut lines = input.lock();
    let output = Arc::new(Mutex::new(std::io::stdout()));
    let phone_workers = Arc::new(std::sync::atomic::AtomicUsize::new(0));
    loop {
        let mut line = String::new();
        match (&mut lines).take(65_537).read_line(&mut line) {
            Ok(0) | Err(_) => break,
            _ => {}
        }
        if line.len() > 65_536 {
            break;
        }
        let Ok(req) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        let requested = req["method"].as_str().unwrap_or("");
        let phone_request = requested.starts_with("phone_")
            || requested == "widget_api"
                && req["params"]["method"]
                    .as_str()
                    .is_some_and(|m| m.starts_with("phone_"));
        if phone_request {
            if phone_workers.fetch_add(1, std::sync::atomic::Ordering::SeqCst) >= 4 {
                phone_workers.fetch_sub(1, std::sync::atomic::Ordering::SeqCst);
                if let Ok(mut out) = output.lock() {
                    let message = json!({"id": req["id"], "error": "手机请求较多，请稍后再试"});
                    let _ = writeln!(out, "{message}").and_then(|_| out.flush());
                }
                continue;
            }
            let state = Arc::clone(&state);
            let output = Arc::clone(&output);
            let workers = Arc::clone(&phone_workers);
            thread::spawn(move || {
                let result = dispatch(&state, req["method"].as_str().unwrap_or(""), &req["params"]);
                let message = match result {
                    Ok(v) => json!({"id": req["id"], "result": v}),
                    Err(e) => json!({"id": req["id"], "error": e}),
                };
                if let Ok(mut out) = output.lock() {
                    let _ = writeln!(out, "{message}").and_then(|_| out.flush());
                }
                workers.fetch_sub(1, std::sync::atomic::Ordering::SeqCst);
            });
            continue;
        }
        let result = dispatch(&state, req["method"].as_str().unwrap_or(""), &req["params"]);
        let message = match result {
            Ok(v) => json!({"id": req["id"], "result": v}),
            Err(e) => json!({"id": req["id"], "error": e}),
        };
        if output
            .lock()
            .map_or(true, |mut out| writeln!(out, "{message}").and_then(|_| out.flush()).is_err())
        {
            break;
        }
    }
    phone_bridge::automatic::shutdown();
    adb_mirror::shutdown();
    persist_histories(&state, &writer);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn adb_events_follow_route_changes_after_a_successful_baseline() {
        let scan = |rows: &str| {
            toolkit_adb::group(
                adb::parse(&format!("List of devices attached\n{rows}")).unwrap(),
                &toolkit_adb::Catalog::default(),
                &toolkit_adb::NetworkSources::default(),
            )
        };
        let mut state = State::new();
        let baseline = scan("PUBLIC-USB device usb:1-1");
        state.apply_adb(Ok(baseline.clone()));
        assert!(state.events.entries().is_empty());

        let mut renamed = baseline.clone();
        renamed[0].id = "adb-group".into();
        renamed[0].adb.as_mut().unwrap().shared_alias = Some("Test Phone".into());
        state.apply_adb(Ok(renamed.clone()));
        assert!(state.events.entries().is_empty());

        state.apply_adb(Err(adb::Error::Query("ADB timeout".into())));
        assert!(state.events.entries().is_empty());

        renamed[0].adb.as_mut().unwrap().connections[0].state = "offline".into();
        state.apply_adb(Ok(renamed.clone()));
        assert_eq!(state.events.entries().len(), 1);
        assert_eq!(state.events.entries()[0].device_id, "adb-group");
        assert_eq!(state.events.entries()[0].action, "disconnected");

        state.apply_adb(Ok(scan("")));
        assert_eq!(state.events.entries().len(), 1);

        state.apply_adb(Ok(scan("PUBLIC-USB device usb:1-1")));
        assert_eq!(state.events.entries().len(), 2);
        assert_eq!(state.events.entries()[0].action, "connected");
    }

    #[test]
    fn health_identifies_android_bridge() {
        let state = Arc::new(Mutex::new(State::new()));
        let health = dispatch(&state, "health", &Value::Null).unwrap();
        assert_eq!(health["name"], "android-bridge");
        assert_eq!(health["protocol"], 2);
    }
}
