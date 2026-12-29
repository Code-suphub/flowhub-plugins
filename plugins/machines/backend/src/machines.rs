//! Declarative plugin host. Downloaded packages never execute local code.
#[path = "machine_history.rs"]
mod machine_history;
use crate::data::storage::write_json_atomic;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::Duration,
};
use crate::Context;

use tokio::{
    io::{AsyncRead, AsyncReadExt},
    process::Command,
    sync::Semaphore,
};

const BUILTIN: &str = include_str!("builtin-package.json");
const OUTPUT_LIMIT: usize = 32768;
const COLLECT: &str = r#"set -eu
export LC_ALL=C
os=$(uname -s)
if [ "$os" = Darwin ]; then
  cpu_pct=$(top -l 2 -n 0 -s 1 | awk '/^CPU usage:/ {gsub("%",""); user=$3; sys=$5} END {if (user+sys >= 0) printf "%.1f", user+sys; else print 0}')
  cpu_pct=${cpu_pct:-0}
  page_size=$(sysctl -n vm.pagesize)
  mem_total=$(sysctl -n hw.memsize)
  mem_used=$(vm_stat | awk -v p="$page_size" -v total="$mem_total" '/Pages free/ {free=$3} /Pages inactive/ {inactive=$3} /Pages speculative/ {spec=$3} /Pages purgeable/ {purge=$3} END {gsub(/\./,"",free); gsub(/\./,"",inactive); gsub(/\./,"",spec); gsub(/\./,"",purge); print total-(free+inactive+spec+purge)*p}')
  mem=$(awk -v total="$mem_total" -v used="$mem_used" 'BEGIN {if(total>0) printf "%.1f",100*used/total; else print 0}')
  disk=$(df -P /System/Volumes/Data 2>/dev/null | awk 'NR==2 {gsub(/%/,"",$5); print $5}')
  disk=${disk:-$(df -P / | awk 'NR==2 {gsub(/%/,"",$5); print $5}')}
  load=$(sysctl -n vm.loadavg | awk '{gsub(/[{},]/,""); print $1}')
  load=${load:-0}
  boot=$(sysctl -n kern.boottime | awk '{for (i=1; i<=NF; i++) if ($i=="=" && $(i-1)=="sec") {value=$(i+1); gsub(/[^0-9]/,"",value); print value; exit}}')
  up=$(date +%s | awk -v boot="$boot" '{if (boot ~ /^[0-9]+$/) print $1-boot; else print 0}')
  net() { netstat -ib | awk 'NR>1 && $1!="Name" && $1!~/^(lo|utun|awdl)/ {r+=$7; t+=$10} END {printf "%.0f %.0f\n",r,t}'; }
  set -- $(net); r1=${1:-0}; s1=${2:-0}; n1=$(date +%s)
  sleep 1
  set -- $(net); r2=${1:-0}; s2=${2:-0}; n2=$(date +%s)
  rates=$(awk -v r1="$r1" -v r2="$r2" -v s1="$s1" -v s2="$s2" -v n1="$n1" -v n2="$n2" 'BEGIN {dt=n2-n1;if(dt>0 && r2>=r1 && s2>=s1) printf "%.2f,\"tx\":%.2f",(r2-r1)/dt/1000,(s2-s1)/dt/1000;else printf "null,\"tx\":null"}')
  printf '{"cpu":%s,"memory":%s,"disk":%s,"load":%s,"uptime":%s,"rx":%s,"netRxBytes":%s,"netTxBytes":%s}\n' "$cpu_pct" "$mem" "$disk" "$load" "$up" "$rates" "$r2" "$s2"
  exit 0
fi
test "$os" = Linux || { echo '基础指标采集支持 Linux 和 macOS；其他系统请配置 Node Exporter' >&2; exit 2; }
cpu() { awk '/^cpu / {idle=$5+$6; total=0; for(i=2;i<=9;i++) total+=$i; printf "%.0f %.0f\n", total, idle; exit}' /proc/stat; }
set -- $(cpu); t1=$1; i1=$2; sleep 1; set -- $(cpu)
cpu_pct=$(awk -v t1="$t1" -v t2="$1" -v i1="$i1" -v i2="$2" 'BEGIN {t=t2-t1; i=i2-i1; if(t>0 && i>=0 && i<=t) printf "%.1f",100*(t-i)/t; else print 0}')
mem=$(awk '/MemTotal:/ {t=$2} /MemAvailable:/ {a=$2} END {if(t>0) printf "%.1f",100*(t-a)/t; else print 0}' /proc/meminfo)
disk=$(df -P / | awk 'NR==2 {gsub(/%/,"",$5); print $5}')
load=$(awk '{print $1}' /proc/loadavg)
up=$(awk '{printf "%.0f",$1}' /proc/uptime)
net() { awk 'NR>2 {gsub(/:/," "); if($1!="lo" && $1!~/^(veth|docker|br-)/){r+=$2;t+=$10}} END {printf "%.0f %.0f\n",r,t}' /proc/net/dev; }
set -- $(net); r1=$1; s1=$2; n1=$(awk '{print $1}' /proc/uptime)
sleep 1
set -- $(net); n2=$(awk '{print $1}' /proc/uptime)
rates=$(awk -v r1="$r1" -v r2="$1" -v s1="$s1" -v s2="$2" -v n1="$n1" -v n2="$n2" 'BEGIN {dt=n2-n1;if(dt>0 && r2>=r1 && s2>=s1) printf "%.2f,\"tx\":%.2f",(r2-r1)/dt/1000,(s2-s1)/dt/1000;else printf "null,\"tx\":null"}')
printf '{"cpu":%s,"memory":%s,"disk":%s,"load":%s,"uptime":%s,"rx":%s,"netRxBytes":%s,"netTxBytes":%s}\n' "$cpu_pct" "$mem" "$disk" "$load" "$up" "$rates" "$1" "$2"
"#;

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Template {
    name: String,
    command: String,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Package {
    schema: u32,
    id: String,
    name: String,
    version: String,
    host_version: String,
    capabilities: Vec<String>,
    templates: Vec<Template>,
}
impl Package {
    fn validate(&self) -> Result<(), String> {
        if self.schema != 1 || self.id != "machines" || self.name.len() > 80 {
            return Err("不支持的插件协议或 ID".into());
        }
        semver::Version::parse(&self.version).map_err(|e| e.to_string())?;
        let requirement =
            semver::VersionReq::parse(&self.host_version).map_err(|e| e.to_string())?;
        if !requirement.matches(&semver::Version::parse("0.1.9").unwrap()) {
            return Err("插件与当前 FlowHub 版本不兼容".into());
        }
        let allowed = [
            "ssh:collect",
            "ssh:execute",
            "ssh:terminal",
            "ssh:configure",
        ];
        if self
            .capabilities
            .iter()
            .any(|c| !allowed.contains(&c.as_str()))
            || self.capabilities.len() > 4
        {
            return Err("插件请求了不支持的权限".into());
        }
        if self.templates.len() > 50
            || self.templates.iter().any(|t| {
                t.name.is_empty() || t.name.len() > 100 || validate_command(&t.command).is_err()
            })
        {
            return Err("命令模板无效".into());
        }
        Ok(())
    }
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Host {
    id: String,
    alias: String,
    name: String,
    group: String,
    #[serde(default, rename = "countryCode")]
    country_code: String,
    #[serde(default, rename = "expiresAt")]
    expires_at: Option<i64>,
    #[serde(default, rename = "readOnly")]
    read_only: bool,
    #[serde(default)]
    bastion: Option<crate::ssh::bastion::Profile>,
}
pub(crate) fn query_allowed(command: &str) -> bool {
    matches!(command.trim(), "uptime" | "hostname" | "uname -a" | "df -h /" | "free -m")
}
fn check_operation(host: &Host, kind: &str, command: &str) -> Result<(), String> {
    if host.read_only && kind != "collect" && !(kind == "command" && query_allowed(command)) {
        return Err("此机器仅允许查询：uptime、hostname、uname -a、df -h /、free -m，以及指标采集；不允许自由命令或系统终端".into());
    }
    Ok(())
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Source {
    url: String,
    key: String,
}
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Config {
    installed: Option<Package>,
    previous: Option<Package>,
    origin: Option<Origin>,
    previous_origin: Option<Origin>,
    enabled: bool,
    source: Option<Source>,
    sources: Vec<Source>,
    folders: Vec<String>,
    hosts: Vec<Host>,
    templates: Option<Vec<Template>>,
    monitoring: bool,
    interval: u64,
    reuse_connections: bool,
    connection_idle_seconds: u64,
    netdata: Vec<crate::monitoring::netdata::Instance>,
    exporters: HashMap<String,crate::monitoring::exporter::Endpoint>,
    retention_days:u64,
    shared_config_file:Option<String>,
}
const DEFAULT_CONNECTION_IDLE: u64 = 8 * 3600;
const MAX_CONNECTION_IDLE: u64 = 7 * 24 * 3600;
fn connection_idle(seconds: u64) -> u64 {
    if seconds < 3600 { DEFAULT_CONNECTION_IDLE } else { seconds.min(MAX_CONNECTION_IDLE) }
}
impl Config {
    fn save_templates(&mut self, templates: Vec<Template>) -> Result<(), String> {
        authorize(self, "ssh:execute")?;
        if templates.len() > 50 || templates.iter().any(|t| t.name.trim().is_empty() || t.name.len() > 100 || t.command.trim().is_empty() || t.command.len() > 8192) {
            return Err("最多 50 个模板，名称为 1–100 字节，命令为 1–8192 字节".into());
        }
        self.templates = Some(templates);
        Ok(())
    }
    fn sources(&self) -> Vec<Source> {
        let mut sources = self.sources.clone();
        if let Some(old) = &self.source {
            if !sources.iter().any(|s| s.url == old.url) {
                sources.push(old.clone());
            }
        }
        sources
    }
    fn save_source(&mut self, source: Source, old_url: Option<&str>) -> Result<(), String> {
        let mut sources = self.sources();
        if let Some(old) = old_url {
            let index = sources
                .iter()
                .position(|s| s.url == old)
                .ok_or("仓库已移除，请刷新")?;
            if sources
                .iter()
                .enumerate()
                .any(|(i, s)| i != index && s.url == source.url)
            {
                return Err("该仓库地址已存在".into());
            }
            sources[index] = source;
        } else {
            if sources.iter().any(|s| s.url == source.url) {
                return Err("该仓库已存在，请使用编辑".into());
            }
            if sources.len() >= 16 {
                return Err("最多添加 16 个线上仓库".into());
            }
            sources.push(source);
        }
        self.sources = sources;
        self.source = None;
        Ok(())
    }
}
#[derive(Clone, Serialize, Deserialize)]
struct Origin {
    kind: String,
    path: Option<String>,
    digest: String,
}
#[derive(Clone, Serialize)]
struct Pending {
    #[serde(flatten)]
    package: Package,
    origin: Origin,
}
fn install_package(config: &mut Config, pending: &Pending) -> Result<(), String> {
    pending.package.validate()?;
    config.previous = config.installed.replace(pending.package.clone());
    config.previous_origin = config.origin.replace(pending.origin.clone());
    config.enabled = true;
    if pending.origin.kind == "local" {
        config.monitoring = false;
    }
    Ok(())
}
fn read_local_package(path: PathBuf) -> Result<Pending, String> {
    use std::io::Read;
    let path = path.canonicalize().map_err(|e| e.to_string())?;
    let metadata = std::fs::metadata(&path).map_err(|e| e.to_string())?;
    if !metadata.is_file() || metadata.len() > 262144 {
        return Err("请选择不超过 256 KiB 的插件 JSON 文件".into());
    }
    let mut bytes = Vec::new();
    std::fs::File::open(&path)
        .map_err(|e| e.to_string())?
        .take(262145)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() > 262144 {
        return Err("插件包超过 256 KiB".into());
    }
    let package: Package =
        serde_json::from_slice(&bytes).map_err(|e| format!("插件 JSON 无效：{e}"))?;
    package.validate()?;
    Ok(Pending {
        package,
        origin: Origin {
            kind: "local".into(),
            path: Some(path.to_string_lossy().into_owned()),
            digest: format!("{:x}", Sha256::digest(&bytes)),
        },
    })
}

// Bounded discovery: root JSON files and two levels of child folders, never symlinks.
fn scan_folders(folders: &[String]) -> Value {
    let mut packages = Vec::new();
    let mut errors = Vec::new();
    let mut visited = 0usize;
    let mut queue: Vec<_> = folders.iter().map(|p| (PathBuf::from(p), 0)).collect();
    while let Some((dir, depth)) = queue.pop() {
        let entries = match std::fs::read_dir(&dir) {
            Ok(entries) => entries,
            Err(e) => {
                errors.push(format!("{}: {e}", dir.display()));
                continue;
            }
        };
        for entry in entries {
            visited += 1;
            if visited > 2000 {
                errors.push("达到 2000 个目录项扫描上限，请选择更具体的文件夹".into());
                return json!({"packages": packages, "errors": errors});
            }
            let Ok(entry) = entry else {
                continue;
            };
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            let path = entry.path();
            if kind.is_symlink() {
                continue;
            }
            if kind.is_dir()
                && depth < 2
                && !entry.file_name().to_string_lossy().starts_with('.')
                && entry.file_name() != "node_modules"
                && entry.file_name() != "target"
            {
                queue.push((path, depth + 1));
            } else if kind.is_file() && path.extension().is_some_and(|e| e == "json") {
                match read_local_package(path.clone()) {
                    Ok(package) => packages.push(package),
                    Err(e) => errors.push(format!("{}: {e}", path.display())),
                }
            }
        }
    }
    packages.sort_by(|a, b| a.origin.path.cmp(&b.origin.path));
    packages.dedup_by(|a, b| a.origin.path == b.origin.path);
    json!({"packages": packages, "errors": errors})
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Job {
    id: String,
    host_id: String,
    alias: String,
    kind: String,
    command: Option<String>,
    started_at: i64,
    finished_at: Option<i64>,
    status: String,
    exit_code: Option<i32>,
    stdout: String,
    stderr: String,
    truncated: bool,
}
struct Active {
    cancel: Arc<AtomicBool>,
    job: Job,
}
impl Job {
    fn summary(&self) -> Value {
        let command_preview = self.command.as_deref().filter(|_| self.kind == "command")
            .map(machine_history::redact).map(|text| text.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(160).collect::<String>());
        json!({"id": self.id, "hostId": self.host_id, "alias": self.alias, "kind": self.kind,
            "startedAt": self.started_at, "finishedAt": self.finished_at, "status": self.status,
            "exitCode": self.exit_code, "truncated": self.truncated, "commandPreview": command_preview})
    }
}
pub(crate) struct Runtime {
    path: PathBuf,
    config: Mutex<Config>,
    pending: Mutex<Option<Pending>>,
    active: Mutex<HashMap<String, Active>>,
    history: Mutex<Vec<Job>>,
    history_store: machine_history::Store,
    metrics: Mutex<HashMap<String, Value>>,
    netdata_cache: Mutex<HashMap<String,Value>>,
    traffic_cache: Mutex<HashMap<String,Value>>,
    slots: Semaphore,
}
impl Runtime {
    pub(crate) fn backup_ready(&self)->Result<(),String>{
        if self.config.lock().unwrap().monitoring{return Err("请先关闭后台监控，再进行备份或恢复".into());}
        if !self.active.lock().unwrap().is_empty(){return Err("请等待当前任务结束，再进行备份或恢复".into());} Ok(())
    }
    pub(crate) fn new(root: PathBuf) -> Result<Self, String> {
        std::fs::create_dir_all(&root).map_err(|e| e.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&root, std::fs::Permissions::from_mode(0o700))
                .map_err(|e| e.to_string())?;
        }
        let path = root.join("state.json");
        let mut config: Config = match std::fs::read(&path) {
            Ok(bytes) => {
                serde_json::from_slice(&bytes).map_err(|e| format!("机器配置损坏：{e}"))?
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Config::default(),
            Err(e) => return Err(e.to_string()),
        };
        config.connection_idle_seconds = connection_idle(config.connection_idle_seconds);
        if config.retention_days==0{config.retention_days=30;}if config.retention_days>365{return Err("历史保留天数不能超过 365 天".into());}for e in config.exporters.values(){e.validate()?;}
        if config.netdata.len()>64{return Err("Netdata 节点数量超出限制".into());}
        for instance in &config.netdata {instance.validate()?;}
        validate_hosts(&config.hosts)?;
        // Copy only legacy FlowHub-owned profiles; never rewrite user SSH files.
        if let Some(home)=dirs::home_dir() {
            for host in &config.hosts {
                if host.bastion.is_none() && crate::ssh::connections::load(&root,&host.alias)?.is_none() {
                    if let Ok(Some(profile))=crate::ssh::ssh_profiles::managed(&home.join(".ssh"),&host.alias) {
                        let revision=crate::ssh::connections::revision(&root,&host.alias)?;
                        crate::ssh::connections::save(&root,&crate::ssh::connections::Connection{profile,password_auth:false},&revision,None)?;
                    }
                }
            }
        }
        config.installed = Some(serde_json::from_str(BUILTIN).map_err(|e| format!("{e}"))?);
        config.enabled = true;
        // A host upgrade must not prevent FlowHub itself from starting.
        if config
            .installed
            .as_ref()
            .is_some_and(|p| p.validate().is_err())
        {
            config.enabled = false;
            config.monitoring = false;
        }
        let history_store = machine_history::Store::open(&root.join("commands.sqlite3"))?;
        let mut metrics = HashMap::new();
        for host in &config.hosts {
            if let Some(latest) = history_store.collection_samples(&host.id, 1)?.pop() {
                metrics.insert(host.id.clone(), latest);
            }
        }
        Ok(Self {
            history_store,
            path,
            config: Mutex::new(config),
            pending: Mutex::new(None),
            active: Mutex::new(HashMap::new()),
            history: Mutex::new(Vec::new()),
            metrics: Mutex::new(metrics),
            netdata_cache: Mutex::new(HashMap::new()),
            traffic_cache: Mutex::new(HashMap::new()),
            slots: Semaphore::new(4),
        })
    }
    fn save(
        &self,
        update: impl FnOnce(&mut Config) -> Result<(), String>,
    ) -> Result<Value, String> {
        let mut config = self.config.lock().unwrap();
        let mut next = config.clone();
        update(&mut next)?;
        write_json_atomic(&self.path, &serde_json::to_value(&next).unwrap())?;
        *config = next;
        drop(config);
        Ok(self.snapshot())
    }
    pub(crate) fn status_snapshot(&self) -> Value {
        let snapshot=json!({"config":self.config.lock().unwrap().clone(),"metrics":self.metrics.lock().unwrap().clone()});
        let mut status=status_summary(&snapshot, chrono::Utc::now().timestamp_millis());
        let instances=self.config.lock().unwrap().netdata.clone();let cache=self.netdata_cache.lock().unwrap();
        for instance in instances { if let Some(data)=cache.get(&instance.id){if let Some(rows)=data["rows"].as_array(){
            for row in rows{let mut row=row.clone();row["name"]=json!(instance.name);row["kind"]=json!("netdata");row["source"]=json!("Netdata");if let Some(error)=data["error"].as_str(){row["error"]=json!(error);}status["rows"].as_array_mut().unwrap().push(row);}
        }} }
        let traffic=self.traffic_cache.lock().unwrap();
        for row in status["rows"].as_array_mut().unwrap() {
            if let Some(value)=row["id"].as_str().and_then(|id|traffic.get(id)){row["traffic"]=value.clone();}
            let summary=if row["status"]=="healthy" {let v=&row["values"];let value=|key:&str|v[key].as_f64().map(|n|format!("{n:.0}%")).unwrap_or("—".into());format!("CPU {} / 内存 {} / 磁盘 {}",value("cpu"),value("memory"),value("disk"))}else {row["statusLabel"].as_str().unwrap_or_else(||match row["status"].as_str(){Some("error")=>"异常",Some("stale")=>"已过期",_=>"未采集"}).into()};
            row["summary"]=json!(summary);
        }
        status
    }
    pub(crate) fn widget_detail(&self, id: &str) -> Result<Value, String> {
        let (host, agent) = {
            let config = self.config.lock().unwrap();
            let agent = config.netdata.iter().find(|item| format!("netdata-{}", item.id) == id).cloned();
            let machine_id = agent.as_ref().and_then(|item| item.host_id.as_deref()).unwrap_or(id);
            (config.hosts.iter().find(|host| host.id == machine_id).cloned(), agent)
        };
        if host.is_none() && agent.is_none() { return Err("目标已移除，请重新选择机器".into()); }
        let snapshot = self.status_snapshot();
        let mut row = snapshot["rows"].as_array().and_then(|rows| rows.iter().find(|row| row["id"] == id)).cloned()
            .unwrap_or_else(|| json!({"id":id,"name":agent.as_ref().map(|item|item.name.as_str()),"source":"Netdata","status":"unknown"}));
        if agent.is_none() {
            if let Some(metric) = self.metrics.lock().unwrap().get(id).filter(|metric| metric["status"] != "success" && metric["at"] == row["at"]) {
                row["error"] = json!(machine_history::redact(metric["error"].as_str().unwrap_or("")).chars().filter(|c| !c.is_control() || *c == '\n').take(1000).collect::<String>());
            }
        }
        let mut detail = json!({"row":row,"machineId":host.as_ref().map(|item|&item.id),"alias":host.as_ref().map(|item|&item.alias),"address":null,"port":null});
        if agent.is_none() { detail["collection"] = self.history_store.collection_summary(id)?; }
        if let Some(host) = host {
            // Return only display fields, never the profile, script, key path or credentials.
            if let Some(relay) = host.bastion {
                detail["address"] = json!(relay.target);
            } else {
                match crate::ssh::connections::load(self.path.parent().unwrap(), &host.alias) {
                    Ok(Some(connection)) => {
                        detail["address"] = json!(connection.profile.hostname);
                        detail["port"] = json!(connection.profile.port);
                    },
                    Ok(None) => {},
                    Err(_) => detail["connectionError"] = json!("无法读取连接地址，请到编辑机器检查配置。"),
                }
            }
        } else if let Some(agent) = agent {
            if let Ok(url) = url::Url::parse(&agent.url) {
                detail["address"] = json!(url.host_str());
                detail["port"] = json!(url.port_or_known_default());
            }
        }
        Ok(detail)
    }

    /// 返回单台机器详情弹窗执行命令所需的精简状态与模板，不泄露其他机器或密钥信息。
    pub(crate) fn widget_command_state(&self, id: &str) -> Result<Value, String> {
        let (host, enabled, can_execute, templates, shared_config) = {
            let config = self.config.lock().unwrap();
            let agent = config
                .netdata
                .iter()
                .find(|item| format!("netdata-{}", item.id) == id);
            let machine_id = agent
                .and_then(|item| item.host_id.as_deref())
                .unwrap_or(id);
            let host = config
                .hosts
                .iter()
                .find(|item| item.id == machine_id)
                .cloned();
            let can_execute = authorize(&config, "ssh:execute").is_ok();
            let templates = config
                .templates
                .as_ref()
                .or_else(|| config.installed.as_ref().map(|item| &item.templates))
                .cloned()
                .unwrap_or_default();
            (
                host,
                config.enabled,
                can_execute,
                templates,
                config.shared_config_file.is_some(),
            )
        };
        let host = host.ok_or("目标机器已移除或未绑定 SSH 连接")?;
        let revision = crate::ssh::connections::load(self.path.parent().unwrap(), &host.alias)
            .ok()
            .map(|connection| target_revision(&host, &connection))
            .unwrap_or_default();
        Ok(json!({
            "enabled": enabled,
            "canExecute": can_execute,
            "sharedConfig": shared_config,
            "targetRevision": revision,
            "host": {
                "id": host.id,
                "name": host.name,
                "alias": host.alias,
                "readOnly": host.read_only,
                "isBastion": host.bastion.is_some(),
            },
            "templates": templates,
        }))
    }
    fn snapshot(&self) -> Value {
        let config = self.config.lock().unwrap();
        let revisions: serde_json::Map<String,Value> = config.hosts.iter().map(|host| {
            let revision = crate::ssh::connections::load(self.path.parent().unwrap(), &host.alias)
                .map(|connection| target_revision(host, &connection)).unwrap_or_default();
            (host.id.clone(), json!(revision))
        }).collect();
        json!({"config":*config,"targetRevisions":revisions,"pending":self.pending.lock().unwrap().clone(),"metrics":self.metrics.lock().unwrap().clone(),"active":self.active.lock().unwrap().values().map(|a|a.job.summary()).collect::<Vec<_>>(),"history":self.history.lock().unwrap().iter().map(Job::summary).collect::<Vec<_>>(),"readonly":false})
    }
    fn cancel_all(&self) {
        for active in self.active.lock().unwrap().values() {
            active.cancel.store(true, Ordering::Release);
        }
    }
}

fn collection_failure_label(status: &str, error: &str, bastion: bool) -> &'static str {
    let error = error.to_ascii_lowercase();
    if error.contains("host key verification failed") || error.contains("remote host identification has changed") {
        "需核对 SSH 指纹"
    } else if (bastion && error.contains("请使用 console 完成认证")) || error.contains("permission denied (") || error.contains("authentication failed") {
        "需重新认证"
    } else if error.contains("已退出") || error.contains("connection reset") || error.contains("connection closed") || error.contains("broken pipe") {
        "SSH 已断开"
    } else if status == "timeout" || error.contains("超时") || error.contains("timed out") {
        "采集超时"
    } else if status == "cancelled" {
        "采集已取消"
    } else {
        "采集失败"
    }
}

fn status_summary(snapshot: &Value, now: i64) -> Value {
    let config = &snapshot["config"];
    let stale_ms = config["interval"].as_i64().unwrap_or(60).max(30) * 3000;
    let rows: Vec<Value> = config["hosts"].as_array().into_iter().flatten().map(|h| {
        let id = h["id"].as_str().unwrap_or("");
        let m = &snapshot["metrics"][id];
        let at = m["at"].as_i64();
        let status = if at.is_none() { "unknown" } else if now - at.unwrap() > stale_ms { "stale" }
            else if m["status"] == "success" { "healthy" } else { "error" };
        let status_label = m["status"].as_str().filter(|s| *s != "success" && at.is_some())
            .map(|s| collection_failure_label(s, m["error"].as_str().unwrap_or(""), h["bastion"].is_object()));
        json!({"id":id,"name":h["name"],"kind":"machine","source":if config["exporters"].get(id).is_some(){"Node Exporter"}else{"SSH"},"status":status,"at":at,"countryCode":h["countryCode"],"expiresAt":h["expiresAt"],
            "statusLabel":status_label,
            "values": if status == "healthy" {m["values"].clone()} else {Value::Null}})
    }).collect();
    json!({"title":"机器状态","monitoring":config["monitoring"],"rows":rows,"updatedAt":now})
}

#[cfg(test)]
mod status_tests {
    use super::*;
    #[test]
    fn widget_detail_exposes_only_display_fields_and_maps_agents_to_their_machine() {
        let root=std::env::temp_dir().join(format!("fh-widget-detail-{}",chrono::Utc::now().timestamp_nanos_opt().unwrap()));
        let runtime=Runtime::new(root.clone()).unwrap();
        let profiles=root.join("profiles.json");
        write_json_atomic(&profiles,&json!([{"name":"sample","host":"203.0.113.10","username":"tester","port":2222,"password":"fixture-credential","privateKey":"/fixture/private-key"}])).unwrap();
        runtime.save(|config| {
            config.shared_config_file=Some(profiles.to_string_lossy().into());
            config.hosts.push(Host{id:"machine".into(),alias:"sample".into(),name:"Sample".into(),group:String::new(),country_code:String::new(),expires_at:None,read_only:false,bastion:None});
            config.netdata.push(crate::monitoring::netdata::Instance{id:"agent".into(),name:"Sample".into(),url:"http://127.0.0.1:19999".into(),network_chart:String::new(),host_id:Some("machine".into())});
            config.netdata.push(crate::monitoring::netdata::Instance{id:"orphan".into(),name:"Other".into(),url:"http://secret-user:secret-pass@203.0.113.20:19999".into(),network_chart:String::new(),host_id:None});
            Ok(())
        }).unwrap();
        runtime.metrics.lock().unwrap().insert("machine".into(),json!({"at":chrono::Utc::now().timestamp_millis(),"status":"failed","error":"Connection closed by 203.0.113.10 port 2222","values":null}));
        let detail=runtime.widget_detail("machine").unwrap();
        assert_eq!(detail["address"],"203.0.113.10");assert_eq!(detail["port"],2222);
        assert_eq!(detail["machineId"],"machine");assert_eq!(detail["row"]["statusLabel"],"SSH 已断开");
        assert!(detail["row"]["error"].as_str().unwrap().contains("Connection closed"));
        let encoded=detail.to_string();
        for private in ["fixture-credential","/fixture/private-key","tester","password","privateKey"] {assert!(!encoded.contains(private));}
        let linked=runtime.widget_detail("netdata-agent").unwrap();
        assert_eq!(linked["machineId"],"machine");assert_eq!(linked["address"],"203.0.113.10");
        let orphan=runtime.widget_detail("netdata-orphan").unwrap();
        assert!(orphan["machineId"].is_null());assert_eq!(orphan["address"],"203.0.113.20");
        assert!(!orphan.to_string().contains("secret-"));
        assert!(runtime.widget_detail("missing").is_err());
        write_json_atomic(&profiles,&json!({"invalid":"fixture-credential"})).unwrap();
        let broken=runtime.widget_detail("machine").unwrap();
        assert!(broken["address"].is_null());assert!(broken["connectionError"].is_string());
        assert_eq!(broken["row"]["statusLabel"],"SSH 已断开");
        drop(runtime);std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn widget_sources_keep_same_named_machine_and_agent_distinct(){
        let root=std::env::temp_dir().join(format!("fh-widget-sources-{}",chrono::Utc::now().timestamp_nanos_opt().unwrap()));
        let runtime=Runtime::new(root.clone()).unwrap();
        {
            let mut config=runtime.config.lock().unwrap();
            config.hosts.push(Host{id:"host".into(),alias:"host".into(),name:"tencent-sg".into(),group:String::new(),country_code:String::new(),expires_at:None,read_only:false,bastion:None});
            config.netdata.push(crate::monitoring::netdata::Instance{id:"agent".into(),name:"tencent-sg".into(),url:"http://127.0.0.1:19999".into(),network_chart:String::new(),host_id:Some("host".into())});
        }
        runtime.metrics.lock().unwrap().insert("host".into(),json!({"at":chrono::Utc::now().timestamp_millis(),"status":"success","values":{"cpu":2.}}));
        runtime.netdata_cache.lock().unwrap().insert("agent".into(),json!({"rows":[{"id":"netdata-agent","name":"tencent-sg · 无法连接","status":"error","values":{}}]}));
        let status=runtime.status_snapshot();let rows=status["rows"].as_array().unwrap();
        assert_eq!(rows.len(),2);assert_eq!(rows[0]["name"],rows[1]["name"]);
        assert_eq!(rows[0]["source"],"SSH");assert_eq!(rows[0]["status"],"healthy");
        assert_eq!(rows[1]["source"],"Netdata");assert_eq!(rows[1]["kind"],"netdata");assert_eq!(rows[1]["status"],"error");
        assert_eq!(rows[0]["id"],"host");assert_eq!(rows[1]["id"],"netdata-agent");
        drop(runtime);std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn one_netdata_agent_per_machine_preserves_existing_duplicates(){
        let mut config=Config::default();
        config.hosts.push(Host{id:"machine-1".into(),alias:"machine-1".into(),name:"Machine".into(),group:String::new(),country_code:String::new(),expires_at:None,read_only:false,bastion:None});
        let first=crate::monitoring::netdata::Instance{id:"first".into(),name:"First".into(),url:"http://127.0.0.1:19999".into(),network_chart:"system.net".into(),host_id:Some("machine-1".into())};
        upsert_netdata(&mut config,first.clone()).unwrap();
        upsert_netdata(&mut config,crate::monitoring::netdata::Instance{name:"Updated".into(),..first.clone()}).unwrap();
        assert_eq!(config.netdata[0].name,"Updated");
        let second=crate::monitoring::netdata::Instance{id:"second".into(),..first.clone()};
        assert!(upsert_netdata(&mut config,second.clone()).is_err());
        config.netdata.push(second.clone()); // 旧版已经存在的重复配置仍可编辑，不自动删除。
        upsert_netdata(&mut config,crate::monitoring::netdata::Instance{name:"Legacy".into(),..second}).unwrap();
        assert_eq!(config.netdata.len(),2);
        assert_eq!(config.netdata[1].name,"Legacy");
    }
    #[test]
    fn exporter_source_changes_only_the_selected_machine(){
        let mut config=Config::default();
        for id in ["one","two"]{config.hosts.push(Host{id:id.into(),alias:id.into(),name:id.into(),group:String::new(),country_code:String::new(),expires_at:None,read_only:false,bastion:None});}
        let first=crate::monitoring::exporter::Endpoint{url:"http://127.0.0.1:9100/metrics".into(),device:String::new()};
        let second=crate::monitoring::exporter::Endpoint{url:"http://127.0.0.2:9100/metrics".into(),device:"eth0".into()};
        set_exporter(&mut config,"one",Some(first)).unwrap();
        set_exporter(&mut config,"two",Some(second.clone())).unwrap();
        set_exporter(&mut config,"one",None).unwrap();
        assert!(!config.exporters.contains_key("one"));
        assert_eq!(config.exporters.get("two").unwrap().url,second.url);
        assert!(set_exporter(&mut config,"missing",Some(second)).is_err());
    }
    #[test]
    fn netdata_configuration_survives_restart(){
        let root=std::env::temp_dir().join(format!("fh-netdata-{}",chrono::Utc::now().timestamp_nanos_opt().unwrap()));let runtime=Runtime::new(root.clone()).unwrap();
        runtime.save(|c|{c.netdata.push(crate::monitoring::netdata::Instance{id:"node".into(),name:"Node".into(),url:"http://127.0.0.1:19999".into(),network_chart:"net.eth0".into(),host_id:None});Ok(())}).unwrap();
        let restored=Runtime::new(root.clone()).unwrap();assert_eq!(restored.config.lock().unwrap().netdata[0].network_chart,"net.eth0");drop(restored);drop(runtime);std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn running_job_is_queryable_before_it_finishes() {
        // 运行中的任务只在 active 里，历史要等结束才写入。job 查询必须能返回它，
        // 否则前端在任务正常执行期间就会看到「记录已过期或任务未结束」并判定失败。
        let root=std::env::temp_dir().join(format!("fh-running-{}",chrono::Utc::now().timestamp_nanos_opt().unwrap()));
        let runtime=Runtime::new(root.clone()).unwrap();
        let job=Job{id:"install-1".into(),host_id:"h1".into(),alias:"demo".into(),kind:"command".into(),
            command:Some("install".into()),started_at:1,finished_at:None,status:"running".into(),
            exit_code:None,stdout:String::new(),stderr:String::new(),truncated:false};
        runtime.active.lock().unwrap().insert("install-1".into(),Active{cancel:Arc::new(AtomicBool::new(false)),job});
        // 历史里没有，但 active 里有 → 应返回 running 而不是报错。
        let found=runtime.active.lock().unwrap().get("install-1").map(|a|a.job.summary()).unwrap();
        assert_eq!(found["status"],"running");
        assert_eq!(found["id"],"install-1");
        assert!(found["finishedAt"].is_null());
        // 完全未知的 id 仍然报错。
        assert!(runtime.active.lock().unwrap().get("nope").is_none());
        drop(runtime);std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn summary_distinguishes_missing_stale_and_failed_without_exposing_connections() {
        let snapshot=json!({"config":{"interval":60,"monitoring":true,"hosts":[
            {"id":"a","name":"A","alias":"private-host","password":"secret"},
            {"id":"b","name":"B"},{"id":"c","name":"C"},{"id":"d","name":"D"}]},
            "metrics":{"a":{"at":999000,"status":"success","values":{"cpu":12.}},
            "b":{"at":1000,"status":"success","values":{"cpu":99.}},
            "c":{"at":999000,"status":"failed","error":"private SSH details"}}});
        let out=status_summary(&snapshot,1000000);
        assert_eq!(out["rows"][0]["status"],"healthy");
        assert_eq!(out["rows"][1]["status"],"stale");
        assert!(out["rows"][1]["values"].is_null());
        assert_eq!(out["rows"][2]["status"],"error");
        assert_eq!(out["rows"][3]["status"],"unknown");
        assert!(!out.to_string().contains("private"));assert!(!out.to_string().contains("secret"));
    }
    #[test]
    fn stale_bastion_failure_keeps_the_authentication_label() {
        let snapshot = json!({"config":{"interval":60,"hosts":[{"id":"b","name":"B","bastion":{}}]},
            "metrics":{"b":{"at":1000,"status":"failed","error":"连接尚未就绪；请使用 console 完成认证"}}});
        let status = status_summary(&snapshot, 1_000_000);
        assert_eq!(status["rows"][0]["status"], "stale");
        assert_eq!(status["rows"][0]["statusLabel"], "需重新认证");
        assert!(status["rows"][0].get("error").is_none());
    }
}
fn valid_alias(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 128
        && !s.starts_with('-')
        && s.bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._:-".contains(&c))
}
fn validate_command_with_limit(s: &str, limit: usize) -> Result<(), String> {
    if s.trim().is_empty() || s.len() > limit || s.contains('\0') {
        Err(format!("命令不能为空、包含 NUL 或超过 {limit} 字节"))
    } else {
        Ok(())
    }
}
fn validate_command(s: &str) -> Result<(), String> { validate_command_with_limit(s, 8192) }
fn validate_hosts(hosts: &[Host]) -> Result<(), String> {
    let mut ids = HashSet::new();
    if hosts.len() > 500 {
        return Err("最多管理 500 台机器".into());
    }
    for h in hosts {
        if !h.country_code.is_empty() && (h.country_code.len()!=2 || !h.country_code.bytes().all(|b|b.is_ascii_uppercase())) {return Err("地区代码必须为两位大写字母".into());}
        if h.expires_at.is_some_and(|v| !(0..=253402300799000).contains(&v)) {return Err("到期时间无效".into());}
        if let Some(profile) = &h.bastion { profile.validate()?; }
        if !valid_alias(&h.alias)
            || !valid_alias(&h.id)
            || h.name.is_empty()
            || h.name.len() > 100
            || h.group.len() > 80
            || !ids.insert(&h.id)
        {
            return Err("机器名称、SSH 别名或 ID 无效/重复".into());
        }
    }
    Ok(())
}
fn authorize(config: &Config, capability: &str) -> Result<(), String> {
    if !config.enabled
        || !config
            .installed
            .as_ref()
            .is_some_and(|p| p.capabilities.iter().any(|c| c == capability))
    {
        Err("插件未启用或未授予所需权限".into())
    } else {
        Ok(())
    }
}
fn secure_url(s: &str) -> Result<url::Url, String> {
    let u = url::Url::parse(s).map_err(|e| e.to_string())?;
    if u.scheme() != "https"
        || u.host_str().is_none()
        || !u.username().is_empty()
        || u.password().is_some()
        || u.fragment().is_some()
    {
        return Err("仓库源和下载地址必须为无凭据的 HTTPS URL".into());
    }
    Ok(u)
}
async fn download(url: &str) -> Result<Vec<u8>, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= 5 || secure_url(attempt.url().as_str()).is_err() {
                attempt.error("插件下载仅允许最多 5 次 HTTPS 重定向")
            } else {
                attempt.follow()
            }
        }))
        .build()
        .map_err(|e| e.to_string())?;
    let mut response = client
        .get(secure_url(url)?)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err("下载源未返回成功响应".into());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        if bytes.len() + chunk.len() > 262144 {
            return Err("插件/目录超过 256 KiB".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}
fn verify_package(bytes: &[u8], entry: &Value, key: &str) -> Result<Package, String> {
    if entry["id"] != "machines"
        || format!("{:x}", Sha256::digest(bytes)) != entry["sha256"].as_str().unwrap_or("")
    {
        return Err("插件 ID 或摘要不匹配".into());
    }
    crate::data::update_cache::verify(bytes, entry["signature"].as_str().ok_or("缺少签名")?, key)?;
    let package: Package = serde_json::from_slice(bytes).map_err(|e| e.to_string())?;
    package.validate()?;
    Ok(package)
}
fn widget_host_fields(h:&Host)->Value{json!({"name":h.name,"group":h.group,"countryCode":h.country_code,"expiresAt":h.expires_at})}
pub(crate) fn widget_settings(app:Context,p:Value,save:bool)->Result<Value,String>{
    let id=p["row"].as_str().ok_or("缺少机器")?;
    if save {
        #[derive(Deserialize)] #[serde(deny_unknown_fields,rename_all="camelCase")]
        struct Fields{name:String,group:String,country_code:String,expires_at:Option<i64>}
        let fields:Fields=serde_json::from_value(p["settings"].clone()).map_err(|e|e.to_string())?;
        app.runtime.save(|c|{
            let h=c.hosts.iter_mut().find(|h|h.id==id).ok_or("机器已移除")?;
            if p["expected"]!=widget_host_fields(h){return Err("机器信息已在其他页面更新，请重新打开设置后再修改".into());}
            let mut next=h.clone();next.name=fields.name.trim().into();next.group=fields.group.trim().into();next.country_code=fields.country_code;next.expires_at=fields.expires_at;
            validate_hosts(&[next.clone()])?;*h=next;Ok(())
        })?;
    }
    let config=app.runtime.config.lock().unwrap();let h=config.hosts.iter().find(|h|h.id==id).ok_or("此监控目标不支持机器设置")?;
    Ok(widget_host_fields(h))
}
fn upsert_netdata(c:&mut Config,instance:crate::monitoring::netdata::Instance)->Result<(),String>{
    let host_id=instance.host_id.as_deref().ok_or("请选择 Netdata 所属机器")?;
    if !c.hosts.iter().any(|h|h.id==host_id){return Err("目标机器不存在".into());}
    let old_index=c.netdata.iter().position(|i|i.id==instance.id);
    if let Some(index)=old_index{
        if c.netdata[index].host_id.as_deref().is_some_and(|id|id!=host_id && c.hosts.iter().any(|h|h.id==id)){return Err("不能从其他机器修改此节点".into());}
    }
    if old_index.is_none_or(|index|c.netdata[index].host_id.as_deref()!=Some(host_id))
        && c.netdata.iter().any(|i|i.host_id.as_deref()==Some(host_id)){
        return Err("当前机器已有 Netdata Agent，请编辑或先移除现有配置".into());
    }
    if let Some(index)=old_index{c.netdata[index]=instance;}else{
        if c.netdata.len()>=64{return Err("最多接入 64 个 Netdata 实例".into());}
        c.netdata.push(instance);
    }
    Ok(())
}
fn set_exporter(c:&mut Config,host_id:&str,endpoint:Option<crate::monitoring::exporter::Endpoint>)->Result<(),String>{
    if !c.hosts.iter().any(|h|h.id==host_id){return Err("机器不存在".into());}
    if let Some(value)=endpoint{c.exporters.insert(host_id.to_string(),value);}else{c.exporters.remove(host_id);}
    Ok(())
}

pub(crate) async fn machines_api(
    app: Context,
    action: String,
    payload: Value,
) -> Result<Value, String> {
    let rt = app.runtime.clone();
    match action.as_str() {
        "sharedConfig" => {
            let root=rt.path.parent().unwrap().to_path_buf();
            let file=payload["path"].as_str().map(PathBuf::from).or_else(||dirs::home_dir().map(|h|h.join(".ssh/mcp-servers.json"))).ok_or("找不到配置文件")?;
            if !file.is_absolute(){return Err("请选择配置文件的绝对路径".into());}
            {let c=rt.config.lock().unwrap();authorize(&c,"ssh:configure")?;if c.monitoring || !rt.active.lock().unwrap().is_empty(){return Err("请先暂停监控并等待执行任务结束，再切换配置文件".into());}}
            let mut old=rt.config.lock().unwrap().hosts.clone();
            let mut listed=crate::ssh::shared::request(file.clone(),json!({"action":"init"})).await?;
            // Same endpoint under a different shared alias keeps the original machine ID/history.
            for host in &mut old {
                if host.bastion.is_none() && !listed["hosts"].as_array().unwrap().iter().any(|r|r["name"]==host.alias) {
                    if let Some(c)=crate::ssh::connections::load(&root,&host.alias)? {
                        let matches:Vec<_>=listed["hosts"].as_array().unwrap().iter().filter(|r|r["host"]==c.profile.hostname && r["username"]==c.profile.user && r["port"].as_u64().unwrap_or(22)==u64::from(c.profile.port)).collect();
                        if matches.len()==1{host.alias=matches[0]["name"].as_str().ok_or("共享别名无效")?.into();}
                    }
                }
            }
            // Add legacy connections absent from the chosen file. Existing shared entries win.
            for host in &old {
                if !listed["hosts"].as_array().unwrap().iter().any(|h|h["name"]==host.alias){
                    let mut record=if let Some(profile)=&host.bastion {json!({"name":host.alias,"type":"relay","relay":profile})}
                        else if let Some(c)=crate::ssh::connections::load(&root,&host.alias)? {
                            crate::ssh::connections::export_shared(&root,&c)?
                        } else {continue};
                    record["readOnly"]=json!(host.read_only);
                    record["queryHashes"]=json!([format!("{:x}",Sha256::digest(COLLECT.as_bytes()))]);
                    crate::ssh::shared::request(file.clone(),json!({"action":"save","profile":record,"revision":listed["revision"]})).await?;
                    listed=crate::ssh::shared::request(file.clone(),json!({"action":"profiles"})).await?;
                }
            }
            for host in &old {
                if listed["hosts"].as_array().unwrap().iter().any(|row|row["name"]==host.alias) {
                    let row=listed["hosts"].as_array().unwrap().iter().find(|row|row["name"]==host.alias).unwrap();
                    let restricted=host.read_only||row["readOnly"].as_bool().unwrap_or(false);
                    let record=if row["type"]=="relay"{json!({"name":host.alias,"type":"relay","relay":row["relay"],"readOnly":restricted,"queryHashes":[format!("{:x}",Sha256::digest(COLLECT.as_bytes()))]})}
                    else{let mut record=crate::ssh::shared::rows(&file)?.into_iter().find(|row|row["name"]==host.alias).unwrap();record["readOnly"]=json!(restricted);record["queryHashes"]=json!([format!("{:x}",Sha256::digest(COLLECT.as_bytes()))]);record};
                    crate::ssh::shared::request(file.clone(),json!({"action":"save","profile":record,"revision":listed["revision"]})).await?;
                    listed=crate::ssh::shared::request(file.clone(),json!({"action":"profiles"})).await?;
                }
            }
            let mut hosts=Vec::new();
            for row in listed["hosts"].as_array().ok_or("共享配置缺少连接列表")? {
                let alias=row["name"].as_str().ok_or("缺少别名")?.to_string();
                let mut host=old.iter().find(|h|h.alias==alias).cloned().unwrap_or(Host{id:format!("shared-{:x}",Sha256::digest(alias.as_bytes()))[..31].into(),alias:alias.clone(),name:alias.clone(),group:String::new(),country_code:String::new(),expires_at:None,read_only:false,bastion:None});
                host.read_only=host.read_only||row["readOnly"].as_bool().unwrap_or(false);
                host.bastion=if row["type"]=="relay"{Some(serde_json::from_value(row["relay"].clone()).map_err(|_|"relay 配置无效")?)}else{None};
                hosts.push(host);
            }
            validate_hosts(&hosts)?;
            rt.save(|c|{c.shared_config_file=Some(file.to_string_lossy().into());c.hosts=hosts;Ok(())})
        }
        "sharedSessions" => {
            let path=crate::ssh::shared::path(rt.path.parent().unwrap()).ok_or("请先选择共享 SSH 配置文件")?;
            crate::ssh::shared::request(path,json!({"action":"list"})).await
        }
        "openZgoCloudPanel" => crate::traffic::zgocloud::open_panel().await,
        "trafficRead" | "trafficSave" | "trafficQuery" | "trafficRestoreCloud" | "tencentRead" | "tencentSave" | "tencentQuery" => {
            let provider=payload["provider"].as_str().unwrap_or("tencent");
            let key={
                let c=rt.config.lock().unwrap();
                authorize(&c,"ssh:configure")?;
                if provider=="localNet" && matches!(action.as_str(),"trafficSave"|"tencentSave"){let id=payload["netdataId"].as_str().ok_or("请先选择 Netdata 节点")?;let host=payload["hostId"].as_str().ok_or("请选择机器")?;if !c.netdata.iter().any(|i|i.id==id && i.host_id.as_deref()==Some(host)){return Err("请先将 Netdata 节点关联到当前机器".into());}}
                let host=payload["hostId"].as_str().ok_or("请选择机器")?;if !c.hosts.iter().any(|h|h.id==host){return Err("机器不存在".into());}host.to_string()
            };
            let root=rt.path.parent().ok_or("数据目录不存在")?;
            match action.as_str(){"trafficRestoreCloud"=>{
                let restored=crate::traffic::cloud_traffic::restore_cloud(root,&key)?;
                rt.traffic_cache.lock().unwrap().remove(&key);
                Ok(restored)
            },"trafficRead"|"tencentRead"=>{
                let saved=crate::traffic::cloud_traffic::read(root,&key);
                if saved["configured"]==true||action!="trafficRead"{Ok(saved)}else{
                    // 兼容早期版本按 Netdata ID 保存的 localNet 配置，并迁移到机器 ID。
                    let legacy=rt.config.lock().unwrap().netdata.iter().find_map(|instance|{let value=crate::traffic::cloud_traffic::read(root,&format!("localnet:{}",instance.id));(value["configured"]==true).then_some(value)});
                    if let Some(value)=legacy{let migrated=crate::traffic::cloud_traffic::save(root,&key,&json!({"provider":"localNet","netdataId":value["netdataId"],"limitGB":value["limitGB"],"clearToken":false}))?;Ok(migrated)}else{Ok(saved)}
                }
            },"trafficSave"|"tencentSave"=>{let result=crate::traffic::cloud_traffic::save(root,&key,&payload)?;rt.traffic_cache.lock().unwrap().remove(&key);
                // 本地 Netdata 不依赖云厂商接口，保存后立即查询一次，避免桌面卡片要等 5 分钟轮询。
                if payload["provider"]=="localNet"||payload["provider"]=="localSsh"{let interval=rt.config.lock().unwrap().interval;let queried=crate::traffic::cloud_traffic::query(root,&key,interval).await;let value=match queried{Ok(data)=>crate::traffic::cloud_traffic::summary(&data),Err(e)=>json!({"error":e,"at":chrono::Utc::now().to_rfc3339()})};rt.traffic_cache.lock().unwrap().insert(key.clone(),value);}
                Ok(result)},_=>{
                let before=crate::traffic::cloud_traffic::read(root,&key);let interval=rt.config.lock().unwrap().interval;let result=crate::traffic::cloud_traffic::query(root,&key,interval).await;
                if before==crate::traffic::cloud_traffic::read(root,&key){let value=match &result{Ok(data)=>crate::traffic::cloud_traffic::summary(data),Err(e)=>json!({"error":e})};rt.traffic_cache.lock().unwrap().insert(key.clone(),value);}
                result
            }}
        },
        "monitorSettings" => {
            let days=payload["days"].as_u64().filter(|v|(1..=365).contains(v)).ok_or("历史保留时长应为 1–365 天")?;
            let interval=payload["interval"].as_u64().filter(|v|(30..=3600).contains(v)).ok_or("采集间隔应为 30–3600 秒")?;
            let enabled=payload["enabled"].as_bool().ok_or("缺少后台监控开关")?;
            rt.save(|c|{authorize(c,"ssh:configure")?;if enabled{authorize(c,"ssh:collect")?;}c.retention_days=days;c.interval=interval;c.monitoring=enabled;Ok(())})?;
            rt.history_store.prune_metrics(days)?;Ok(rt.snapshot())
        },
        "exporterConfigSave" => {
            let host_id=payload["hostId"].as_str().ok_or("缺少机器 ID")?;
            let url=payload["url"].as_str().unwrap_or("").trim().to_string();
            let device=payload["device"].as_str().unwrap_or("").trim().to_string();
            let endpoint=if url.is_empty(){None}else{let value=crate::monitoring::exporter::Endpoint{url,device};value.validate()?;Some(value)};
            rt.save(|c|{authorize(c,"ssh:configure")?;set_exporter(c,host_id,endpoint)})
        },
        "metricHistory" => {let interval=rt.config.lock().unwrap().interval.max(30);rt.history_store.metric_page(payload["hostId"].as_str().unwrap_or(""),payload["metric"].as_str().unwrap_or("cpu"),payload["seconds"].as_u64().unwrap_or(86400),interval)},
        "collectionHistory" => Ok(json!(rt.history_store.collection_samples(payload["hostId"].as_str().ok_or("缺少机器 ID")?, 10)?)),
        "exporterTest" => {let e:crate::monitoring::exporter::Endpoint=serde_json::from_value(payload).map_err(|e|e.to_string())?;crate::monitoring::exporter::collect(&e).await},
        "netdataTest" => {let instance:crate::monitoring::netdata::Instance=serde_json::from_value(payload).map_err(|e|e.to_string())?;crate::monitoring::netdata::fetch(&instance).await},
        "netdataHistory" => {let instance={let c=rt.config.lock().unwrap();c.netdata.iter().find(|i|Some(i.id.as_str())==payload["id"].as_str()).cloned().ok_or("Netdata 节点不存在")?};crate::monitoring::netdata::history(&instance,payload["chart"].as_str().unwrap_or("system.cpu"),payload["seconds"].as_u64().unwrap_or(86400)).await},
        "netdataSave" => {
            let instance:crate::monitoring::netdata::Instance=serde_json::from_value(payload).map_err(|e|e.to_string())?;instance.validate()?;
            rt.save(|c|{authorize(c,"ssh:configure")?;upsert_netdata(c,instance)})
        },
        "netdataRemove" => rt.save(|c|{authorize(c,"ssh:configure")?;let host_id=payload["hostId"].as_str().ok_or("请选择机器")?;let id=payload["id"].as_str().ok_or("请选择 Netdata 节点")?;let item=c.netdata.iter().find(|i|i.id==id).ok_or("Netdata 节点不存在")?;if item.host_id.as_deref()!=Some(host_id){return Err("不能移除其他机器的节点".into());}c.netdata.retain(|i|i.id!=id);Ok(())}),
        "netdataInstallPlan" | "netdataInstall" => {
            // 默认与界面推荐项一致（所有网卡 · IP 直连）：127.0.0.1 只有本机可达，FlowHub 连不上。
            let script=crate::monitoring::netdata::install_script(payload["port"].as_u64().unwrap_or(19999),payload["bind"].as_str().unwrap_or("0.0.0.0"),payload["days"].as_u64().unwrap_or(7),payload["disk"].as_u64().unwrap_or(1024))?;
            // 这是插件生成的受限安装脚本，不是用户自由命令；保留 NUL 校验，但允许
            // 脚本携带必要的超时、回滚和诊断逻辑，避免在真正入队时被普通命令上限拒绝。
            validate_command_with_limit(&script, 16384)?;
            let host={let c=rt.config.lock().unwrap();authorize(&c,"ssh:execute")?;let h=c.hosts.iter().find(|h|Some(h.id.as_str())==payload["hostId"].as_str()).ok_or("请选择目标机器")?;check_operation(h,"command",&script)?;if h.bastion.is_some(){return Err("一键安装使用普通 SSH；堡垒机请在已登录的系统终端执行安装命令".into());}h.clone()};
            let revision = target_revision(&host, &crate::ssh::connections::load(rt.path.parent().unwrap(), &host.alias)?);
            if action=="netdataInstallPlan"{return Ok(json!({"command":script,"hostId":host.id,"alias":host.alias,"name":host.name,"targetRevision":revision}));}
            if payload["expectedAlias"]!=host.alias || payload["command"]!=script || payload["targetRevision"]!=revision{return Err("安装配置发生变化，请重新预览".into());}
            let id=format!("netdata-{}",chrono::Utc::now().timestamp_nanos_opt().unwrap());let task_id=id.clone();
            let task_app=app.clone();
            let task_error=Arc::new(Mutex::new(None::<String>));
            let task_error_writer=task_error.clone();
            // machines_api 由 dispatch/CLI 调用时已经持有 gate 的读锁；这里不能再次
            // 等待同一把锁，否则在有写锁排队时任务永远不会进入 execute 的 queued 阶段。
            tokio::spawn(async move{
                if task_app.backup.pending_restore(){*task_error_writer.lock().unwrap()=Some("插件正在等待恢复，请先重新加载机器插件".into());return;}
                if let Err(error)=machines_run(task_app.clone(),host.id,host.alias,task_id,"command".into(),Some(script),Some(revision)).await{
                    *task_error_writer.lock().unwrap()=Some(error);
                }
            });
            // machines_run 在后台任务里才会写入 queued 记录。提交接口不能在这一步
            // 还没入队时就返回 ID，否则前端只能盲等一个永远查不到的任务。
            for _ in 0..100 {
                if let Some(error)=task_error.lock().unwrap().clone(){return Err(format!("安装任务启动失败：{error}"));}
                if rt.active.lock().unwrap().contains_key(&id) || rt.history_store.job(&id)?.is_some() {
                    return Ok(json!({"id":id}));
                }
                tokio::time::sleep(Duration::from_millis(50)).await;
            }
            Err("安装任务未能进入执行队列，请重新加载机器插件后重试".into())
        },
        "bastionStart" | "bastionReconnect" | "bastionState" | "bastionSend" | "bastionStop" | "bastionTerminal" => {
            let host = {
                let config = rt.config.lock().unwrap();
                authorize(&config, "ssh:terminal")?;
                config.hosts.iter().find(|h| Some(h.id.as_str()) == payload["hostId"].as_str()).cloned().ok_or("机器不存在")?
            };
            if let Some(path)=crate::ssh::shared::path(rt.path.parent().unwrap()) {
                if matches!(action.as_str(),"bastionSend"|"bastionTerminal"){check_operation(&host,"terminal","")?;}
                if action=="bastionTerminal"{crate::ssh::shared::terminal(path.clone(),&host.alias).await?;return crate::ssh::shared::request(path,json!({"action":"state","alias":host.alias})).await;}
                let method=match action.as_str(){"bastionStart"=>"start","bastionReconnect"=>"recover","bastionStop"=>"stop","bastionSend"=>"send",_=>"state"};
                return crate::ssh::shared::request(path,json!({"action":method,"alias":host.alias,"text":payload["text"],"key":payload["key"]})).await;
            }
            let profile = host.bastion.as_ref().ok_or("不是堡垒机连接")?;
            if matches!(action.as_str(), "bastionSend" | "bastionTerminal") { check_operation(&host, "terminal", "")?; }
            if action == "bastionStop" {
                for task in rt.active.lock().unwrap().values().filter(|a| a.job.host_id == host.id && a.job.kind == "collect") { task.cancel.store(true, Ordering::Release); }
            }
            crate::ssh::bastion::handle(&rt.path, &host.id, profile, &action, &payload).await
        }
        "state" => Ok(rt.snapshot()),
        "history" => rt.history_store.page(&payload),
        "discoverSsh" => {
            authorize(&rt.config.lock().unwrap(), "ssh:configure")?;
            let root = dirs::home_dir().ok_or("找不到用户目录")?.join(".ssh");
            tokio::task::spawn_blocking(move || crate::ssh::ssh_profiles::discover(&root))
                .await
                .map_err(|e| e.to_string())
        }
        "catalog" => {
            let mut folders = rt.config.lock().unwrap().folders.clone();
            if let Some(path) = payload["path"].as_str() {
                if !folders.iter().any(|p| p == path) {
                    return Err("目录未配置或已移除".into());
                }
                folders.retain(|p| p == path);
            }
            let mut result = tokio::task::spawn_blocking(move || scan_folders(&folders))
                .await
                .map_err(|e| e.to_string())?;
            result["builtin"] = serde_json::from_str(BUILTIN).map_err(|e| e.to_string())?;
            Ok(result)
        }
        "addFolder" => {
            let Some(path) = crate::choose_path(true).await? else { return Ok(json!({"canceled":true})); };
            if !path.is_dir() {
                return Err("请选择文件夹".into());
            }
            let path = path.to_string_lossy().into_owned();
            rt.save(|c| {
                if let Some(old) = payload["oldPath"].as_str() {
                    let index = c
                        .folders
                        .iter()
                        .position(|p| p == old)
                        .ok_or("目录已移除，请刷新")?;
                    if c.folders
                        .iter()
                        .enumerate()
                        .any(|(i, p)| i != index && p == &path)
                    {
                        return Err("该目录已存在".into());
                    }
                    c.folders[index] = path;
                    return Ok(());
                }
                if !c.folders.contains(&path) {
                    if c.folders.len() >= 16 {
                        return Err("最多添加 16 个插件文件夹".into());
                    }
                    c.folders.push(path);
                }
                Ok(())
            })
        }
        "removeFolder" => rt.save(|c| {
            c.folders
                .retain(|p| Some(p.as_str()) != payload["path"].as_str());
            Ok(())
        }),
        "removeSource" => {
            let url = payload["url"].as_str().ok_or("请选择要移除的仓库")?;
            let result = rt.save(|c| {
                c.sources = c.sources().into_iter().filter(|s| s.url != url).collect();
                c.source = None;
                Ok(())
            })?;
            *rt.pending.lock().unwrap() = None;
            Ok(result)
        }
        "prepareLocal" => {
            let folders = rt.config.lock().unwrap().folders.clone();
            let path = payload["path"].as_str().ok_or("缺少插件路径")?.to_owned();
            let digest = payload["digest"].as_str().ok_or("缺少扫描摘要")?.to_owned();
            let pending = tokio::task::spawn_blocking(move || {
                let catalog = scan_folders(&folders);
                if !catalog["packages"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|p| p["origin"]["path"] == path && p["origin"]["digest"] == digest)
                {
                    return Err("插件文件已变更或已移除，请重新扫描".to_string());
                }
                let pending = read_local_package(PathBuf::from(path))?;
                if pending.origin.digest != digest {
                    return Err("插件已变更，请重新扫描".into());
                }
                Ok(pending)
            })
            .await
            .map_err(|e| e.to_string())??;
            *rt.pending.lock().unwrap() = Some(pending);
            Ok(rt.snapshot())
        }
        "status" => {
            let c = rt.config.lock().unwrap();
            Ok(json!({"installed": c.installed.is_some(), "enabled": c.enabled}))
        }
        "networkRead" | "networkSave" => {
            let (path,request)={
                let config=rt.config.lock().unwrap();
                authorize(&config,"ssh:configure")?;
                let path=crate::ssh::shared::path(rt.path.parent().unwrap()).ok_or("请先在连接与会话中启用共享配置")?;
                let alias=payload["alias"].as_str().filter(|s|valid_alias(s)).ok_or("SSH 别名无效")?;
                if !config.hosts.iter().any(|h|h.alias==alias){return Err("请先保存机器，再配置网络策略".into());}
                if action=="networkSave" && (config.monitoring || !rt.active.lock().unwrap().is_empty()){return Err("请先暂停监控并等待任务结束，再修改网络策略".into());}
                let request=if action=="networkRead"{json!({"action":"network-read","alias":alias})}else{json!({"action":"network-save","alias":alias,"policy":payload["policy"],"revision":payload["revision"]})};
                (path,request)
            };
            crate::ssh::shared::request(path,request).await
        }
        "sshRead" | "sshSave" | "sshProbe" | "chooseIdentity" => {
            {
                let config = rt.config.lock().unwrap();
                authorize(&config, "ssh:configure")?;
            }
            let root = dirs::home_dir().ok_or("找不到用户目录")?.join(".ssh");
            if action == "chooseIdentity" {
                let Some(path) = crate::choose_path(false).await? else { return Ok(json!({"canceled":true})); };
                return Ok(json!({"path":path}));
            }
            if action == "sshSave" {
                let profile: crate::ssh::ssh_profiles::Profile =
                    serde_json::from_value(payload["profile"].clone())
                        .map_err(|e| e.to_string())?;
                let connection=crate::ssh::connections::Connection {profile,password_auth:payload["passwordAuth"].as_bool().unwrap_or(false)};
                // Keep registration and profile writes under the same config lock.
                let config = rt.config.lock().unwrap();
                authorize(&config, "ssh:configure")?;
                if rt.active.lock().unwrap().values().any(|a| a.job.alias == connection.profile.alias) {
                    return Err("此连接仍有排队或运行任务，请等待结束后再修改".into());
                }
                let revision=crate::ssh::connections::save(rt.path.parent().unwrap(),&connection,payload["revision"].as_str().ok_or("请先读取连接配置")?,payload["password"].as_str())?;
                return Ok(json!({"revision": revision}));
            }
            let alias = payload["alias"].as_str().unwrap_or("").to_owned();
            if !valid_alias(&alias) {
                return Err("SSH 别名无效".into());
            }
            let _permit = rt
                .slots
                .try_acquire()
                .map_err(|_| "SSH 任务忙，请稍后重试")?;
            let mut process = Command::new("/usr/bin/ssh");
            process.env("LC_ALL", "C");
            let mut job = Job {
                id: "profile".into(),
                host_id: String::new(),
                alias: alias.clone(),
                kind: "probe".into(),
                command: None,
                started_at: chrono::Utc::now().timestamp_millis(),
                finished_at: None,
                status: "running".into(),
                exit_code: None,
                stdout: String::new(),
                stderr: String::new(),
                truncated: false,
            };
            if action == "sshRead" {
                let revision = crate::ssh::connections::revision(rt.path.parent().unwrap(), &alias)?;
                if let Some(connection)=crate::ssh::connections::load(rt.path.parent().unwrap(),&alias)? {
                    return Ok(json!({"profile":connection.profile,"revision":revision,"passwordAuth":connection.password_auth}));
                }
                let managed = crate::ssh::ssh_profiles::managed(&root, &alias)?;
                process.args(["-G", "--", &alias]);
                run_process(
                    process,
                    Arc::new(AtomicBool::new(false)),
                    Duration::from_secs(10),
                    &mut job,
                )
                .await;
                if job.status != "success" || job.truncated {
                    return Err(format!(
                        "无法解析本机 SSH 配置：{} {}",
                        job.status, job.stderr
                    ));
                }
                let field = |name: &str| {
                    job.stdout
                        .lines()
                        .find_map(|l| l.strip_prefix(&format!("{name} ")))
                        .unwrap_or("")
                        .to_owned()
                };
                let inherited_keys: Vec<String> = job
                    .stdout
                    .lines()
                    .filter_map(|l| l.strip_prefix("identityfile ").map(str::to_owned))
                    .collect();
                let profile = managed.unwrap_or(crate::ssh::ssh_profiles::Profile {
                    alias: alias.clone(),
                    hostname: field("hostname"),
                    user: field("user"),
                    port: field("port").parse().unwrap_or(22),
                    identity_file: String::new(),
                    proxy_jump: if field("proxyjump") == "none" {
                        String::new()
                    } else {
                        field("proxyjump")
                    },
                });
                return Ok(
                    json!({"profile": profile, "revision": revision, "inheritedKeys": inherited_keys, "effective": {"hostname": field("hostname"), "user": field("user"), "port": field("port"), "proxyJump": field("proxyjump")}}),
                );
            }
            if let Some(path)=crate::ssh::shared::path(rt.path.parent().unwrap()) {
                let response=crate::ssh::shared::request(path,json!({"action":"exec","alias":alias,"command":"hostname","isolated":true,"timeout":20})).await?;
                let success=response["exit_code"]==0;
                return Ok(json!({"success":success,"reason":if success{"共享会话 hostname 查询完成"}else{"共享会话 hostname 查询失败"},"output":response["output"],"durationMs":chrono::Utc::now().timestamp_millis()-job.started_at}));
            }
            if !payload["profile"].is_null() {
                let profile: crate::ssh::ssh_profiles::Profile =
                    serde_json::from_value(payload["profile"].clone())
                        .map_err(|e| e.to_string())?;
                if profile.alias != alias {
                    return Err("SSH 别名与测试目标不一致".into());
                }
                if let Some(saved)=crate::ssh::connections::load(rt.path.parent().unwrap(),&alias)? {
                    if saved.password_auth && serde_json::to_value(&saved.profile).unwrap()!=serde_json::to_value(&profile).unwrap() {
                        return Err("密码模式下请先保存连接配置，再测试连接".into());
                    }
                }
                process.args(profile.options()?);
            }
            if let Some(connection)=crate::ssh::connections::load(rt.path.parent().unwrap(),&alias)? {
                crate::ssh::connections::configure(&mut process,&connection,rt.path.parent().unwrap())?;
            }
            // Force a fresh authentication rather than borrowing a multiplexed session.
            process.args(["-o", "ControlMaster=no", "-o", "ControlPath=none"]);
            process.args(ssh_args(&alias, "printf 'FLOWHUB_SSH_OK\\n'"));
            run_process(
                process,
                Arc::new(AtomicBool::new(false)),
                Duration::from_secs(20),
                &mut job,
            )
            .await;
            let success =
                job.status == "success" && job.stdout.lines().any(|line| line == "FLOWHUB_SSH_OK");
            let reason = if success {
                "SSH 连接、认证与命令执行成功"
            } else if job.status == "timeout" {
                "连接或认证超时"
            } else if job.stderr.contains("Host key verification failed")
                || job
                    .stderr
                    .contains("REMOTE HOST IDENTIFICATION HAS CHANGED")
            {
                "主机指纹未信任或已改变，请在终端核验"
            } else if job.stderr.contains("Permission denied") {
                "认证失败：检查用户名、密钥与 ssh-agent 解锁状态"
            } else if job.stderr.contains("Connection refused") {
                "目标拒绝连接：检查 SSH 服务和端口"
            } else if job.stderr.contains("Could not resolve hostname") {
                "主机或跳板机名称无法解析"
            } else {
                "SSH 探测失败，查看错误详情"
            };
            Ok(
                json!({"success": success, "reason": reason, "stderr": job.stderr, "durationMs": chrono::Utc::now().timestamp_millis() - job.started_at}),
            )
        }
        "job" => {
            let id = payload["id"].as_str().unwrap_or("");
            if let Some(job) = rt.history_store.job(id)? { return Ok(job); }
            if let Some(job) = rt.history.lock().unwrap().iter().find(|j| j.id == id) {
                return Ok(serde_json::to_value(job).unwrap());
            }
            // 运行中的任务只存在于 active，历史里要等结束才写入。之前这里直接报
            // 「记录已过期或任务未结束」，导致前端在任务正常执行期间就判定失败
            // （连续 6 次查不到即放弃）。改为返回 active 里的实时状态，status 为 running。
            if let Some(active) = rt.active.lock().unwrap().get(id) {
                let mut value = serde_json::to_value(active.job.summary()).unwrap();
                // 运行中还没有输出，给出空串以便前端统一处理。
                if let Some(object) = value.as_object_mut() {
                    object.insert("stdout".into(), json!(""));
                    object.insert("stderr".into(), json!(""));
                    object.insert("status".into(), json!("running"));
                    object.insert("finishedAt".into(), Value::Null);
                }
                return Ok(value);
            }
            Err("记录已过期或任务未结束".into())
        }
        "installBuiltin" => {
            let package: Package = serde_json::from_str(BUILTIN).map_err(|e| e.to_string())?;
            rt.save(|c| {
                install_package(
                    c,
                    &Pending {
                        package,
                        origin: Origin {
                            kind: "builtin".into(),
                            path: None,
                            digest: format!("{:x}", Sha256::digest(BUILTIN.as_bytes())),
                        },
                    },
                )
            })
        }
        "chooseLocal" | "reloadLocal" => {
            let path = if action == "chooseLocal" {
                let Some(path) = crate::choose_path(false).await? else { return Ok(json!({"canceled":true})); };
                path
            } else {
                let config = rt.config.lock().unwrap();
                let origin = config
                    .origin
                    .as_ref()
                    .filter(|o| o.kind == "local")
                    .ok_or("当前安装版本不是本地开发包")?;
                PathBuf::from(
                    origin
                        .path
                        .as_ref()
                        .ok_or("本地路径已丢失，请重新选择文件")?,
                )
            };
            let pending = tokio::task::spawn_blocking(move || read_local_package(path))
                .await
                .map_err(|e| e.to_string())??;
            *rt.pending.lock().unwrap() = Some(pending);
            Ok(rt.snapshot())
        }
        "enable" => {
            let enabled = payload["enabled"].as_bool().ok_or("缺少 enabled")?;
            let result = rt.save(|c| {
                if enabled {
                    c.installed.as_ref().ok_or("请先安装插件")?.validate()?;
                }
                c.enabled = enabled;
                if !enabled {
                    c.monitoring = false;
                }
                Ok(())
            })?;
            if !enabled {
                rt.cancel_all();
            }
            Ok(result)
        }
        "uninstall" => {
            let result = rt.save(|c| {
                c.installed = None;
                c.previous = None;
                c.origin = None;
                c.previous_origin = None;
                c.enabled = false;
                c.monitoring = false;
                Ok(())
            })?;
            rt.cancel_all();
            *rt.pending.lock().unwrap() = None;
            Ok(result)
        }
        "rollback" => {
            let result = rt.save(|c| {
                let p = c.previous.take().ok_or("没有可回退版本")?;
                p.validate()?;
                c.previous = c.installed.replace(p);
                std::mem::swap(&mut c.origin, &mut c.previous_origin);
                Ok(())
            })?;
            rt.cancel_all();
            Ok(result)
        }
        "source" => {
            let source: Source =
                serde_json::from_value(json!({"url": payload["url"], "key": payload["key"]}))
                    .map_err(|e| e.to_string())?;
            secure_url(&source.url)?;
            if source.key.len() > 1024 {
                return Err("公钥过长".into());
            }
            use base64::Engine;
            let key = base64::engine::general_purpose::STANDARD
                .decode(source.key.trim())
                .map_err(|e| e.to_string())?;
            minisign_verify::PublicKey::decode(
                std::str::from_utf8(&key).map_err(|e| e.to_string())?,
            )
            .map_err(|e| e.to_string())?;
            let result = rt.save(|c| c.save_source(source, payload["oldUrl"].as_str()))?;
            *rt.pending.lock().unwrap() = None;
            Ok(result)
        }
        "check" => {
            let url = payload["url"].as_str().ok_or("请选择要检查的仓库")?;
            let source = rt
                .config
                .lock()
                .unwrap()
                .sources()
                .into_iter()
                .find(|s| s.url == url)
                .ok_or("仓库未配置或已移除")?;
            let registry: Value =
                serde_json::from_slice(&download(&source.url).await?).map_err(|e| e.to_string())?;
            if registry["schema"] != 1 {
                return Err("仓库目录协议不兼容".into());
            }
            let entry = registry["packages"]
                .as_array()
                .and_then(|a| a.iter().find(|p| p["id"] == "machines"))
                .ok_or("仓库中没有 machines 插件")?;
            let bytes = download(entry["url"].as_str().ok_or("缺少下载地址")?).await?;
            let package = verify_package(&bytes, entry, &source.key)?;
            // Do not accept an in-flight response from a replaced source.
            let config = rt.config.lock().unwrap();
            if !config
                .sources()
                .iter()
                .any(|s| s.url == source.url && s.key == source.key)
            {
                return Err("仓库源已变更，请重新检查".into());
            }
            *rt.pending.lock().unwrap() = Some(Pending {
                package,
                origin: Origin {
                    kind: "remote".into(),
                    path: Some(source.url.clone()),
                    digest: format!("{:x}", Sha256::digest(&bytes)),
                },
            });
            drop(config);
            Ok(rt.snapshot())
        }
        "installPending" => {
            rt.save(|c| {
                let p = rt
                    .pending
                    .lock()
                    .unwrap()
                    .clone()
                    .ok_or("请先检查并审阅插件")?;
                if payload["digest"].as_str() != Some(p.origin.digest.as_str()) {
                    return Err("待安装包已变化，请重新审阅后安装".into());
                }
                install_package(c, &p)
            })?;
            *rt.pending.lock().unwrap() = None;
            rt.cancel_all();
            Ok(rt.snapshot())
        }
        "templates" => {
            let templates: Vec<Template> = serde_json::from_value(payload["templates"].clone()).map_err(|e| e.to_string())?;
            rt.save(|c| c.save_templates(templates))?;
            Ok(rt.snapshot())
        }
        "hosts" => {
            let hosts: Vec<Host> =
                serde_json::from_value(payload["hosts"].clone()).map_err(|e| e.to_string())?;
            validate_hosts(&hosts)?;
            let old = rt.config.lock().unwrap().hosts.clone();
            for previous in &old {
                if previous.bastion.is_some() && !hosts.iter().any(|h| h.id == previous.id && h.bastion == previous.bastion)
                    && crate::ssh::bastion::active(&rt.path, &previous.id).await {
                    return Err("请先在工作台断开堡垒机会话，再修改连接配置或删除机器".into());
                }
            }
            for previous in &old {
                if hosts.iter().any(|h| h.id == previous.id && h.read_only != previous.read_only)
                    && (rt.active.lock().unwrap().values().any(|a| a.job.host_id == previous.id)
                        || (previous.bastion.is_some() && crate::ssh::bastion::active(&rt.path, &previous.id).await)) {
                    return Err("请先结束运行任务并断开堡垒机会话，再修改操作权限".into());
                }
            }
            if let Some(path)=crate::ssh::shared::path(rt.path.parent().unwrap()) {
                let sessions=crate::ssh::shared::request(path.clone(),json!({"action":"list"})).await?;
                for h in &hosts {
                    if old.iter().any(|previous|previous.id==h.id && previous.read_only!=h.read_only) && sessions["sessions"].as_array().unwrap().iter().any(|session|session["alias"]==h.alias && session["config_file"]==path.to_string_lossy().as_ref()) {return Err("请先断开共享会话，再修改操作权限".into());}
                    let listed=crate::ssh::shared::request(path.clone(),json!({"action":"profiles"})).await?;
                    if let Some(mut row)=crate::ssh::shared::rows(&path)?.into_iter().find(|row|row["name"]==h.alias) {
                        row["readOnly"]=json!(h.read_only);row["queryHashes"]=json!([format!("{:x}",Sha256::digest(COLLECT.as_bytes()))]);
                        crate::ssh::shared::request(path.clone(),json!({"action":"save","profile":row,"revision":listed["revision"]})).await?;
                    }
                }
            }
            let keep: HashSet<String> = hosts
                .iter()
                .filter(|h| old.iter().any(|o| o.id == h.id && o.alias == h.alias))
                .map(|h| h.id.clone())
                .collect();
            rt.save(|c| {
                c.hosts = hosts;
                c.exporters.retain(|id,_|keep.contains(id));
                Ok(())
            })?;
            rt.metrics.lock().unwrap().retain(|id, _| keep.contains(id));
            for a in rt.active.lock().unwrap().values() {
                if !keep.contains(&a.job.host_id) {
                    a.cancel.store(true, Ordering::Release);
                }
            }
            Ok(rt.snapshot())
        }
        "import" => {
            if let Some(path)=crate::ssh::shared::path(rt.path.parent().unwrap()) {
                let result=crate::ssh::shared::request(path,json!({"action":"profiles"})).await?;
                return Ok(json!({"aliases":result["hosts"].as_array().unwrap().iter().map(|h|h["name"].clone()).collect::<Vec<_>>(),"note":"来自共享 SSH 配置文件"}));
            }
            let path = dirs::home_dir()
                .ok_or("找不到用户目录")?
                .join(".ssh/config");
            let text = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
            Ok(
                json!({"aliases": parse_aliases(&text), "note": "导入 ~/.ssh/config 中明确的 Host 别名；Include 文件中的别名可手动添加。连接时由系统 SSH 解析完整配置。"}),
            )
        }
        "monitor" => {
            let enabled = payload["enabled"].as_bool().ok_or("缺少 enabled")?;
            let interval = payload["interval"].as_u64().unwrap_or(60);
            if !(30..=3600).contains(&interval) {
                return Err("采集间隔应为 30–3600 秒".into());
            }
            rt.save(|c| {
                if enabled {
                    authorize(c, "ssh:collect")?;
                }
                c.monitoring = enabled;
                c.interval = interval;
                Ok(())
            })
        }
        "cancel" => {
            let active = rt.active.lock().unwrap();
            let a = active
                .get(payload["id"].as_str().unwrap_or(""))
                .ok_or("任务已结束")?;
            a.cancel.store(true, Ordering::Release);
            Ok(json!({"ok": true}))
        }
        "connectionSettings" => {
            let reuse = payload["reuse"].as_bool().ok_or("缺少连接模式")?;
            let idle = payload["idleSeconds"].as_u64().unwrap_or(DEFAULT_CONNECTION_IDLE);
            if !(3600..=MAX_CONNECTION_IDLE).contains(&idle) { return Err("连接空闲保留时间应为 1 小时至 7 天".into()); }
            rt.save(|c| { authorize(c, "ssh:execute")?; c.reuse_connections = reuse; c.connection_idle_seconds = idle; Ok(()) })?;
            Ok(rt.snapshot())
        }
        "terminal" => {
            let alias = {
                let c = rt.config.lock().unwrap();
                authorize(&c, "ssh:terminal")?;
                let host = c.hosts
                    .iter()
                    .find(|h| h.id == payload["hostId"].as_str().unwrap_or(""))
                    .ok_or("机器不存在")?;
                check_operation(host, "terminal", "")?;
                host.alias.clone()
            };
            if let Some(path)=crate::ssh::shared::path(rt.path.parent().unwrap()) {crate::ssh::shared::terminal(path,&alias).await?;return Ok(json!({"ok":true}));}
            let options = connection_args(&rt.config.lock().unwrap())?;
            let mut args = vec![std::env::current_exe().map_err(|e|e.to_string())?.to_string_lossy().into_owned(),"--terminal".into(),rt.path.parent().unwrap().to_string_lossy().into_owned(),alias]; args.extend(options);
            let command = format!("exec {}", args.iter().map(|s| format!("'{}'", s.replace('\'', "'\\''"))).collect::<Vec<_>>().join(" "));
            let script = format!("tell application \"Terminal\"\nactivate\ndo script {}\nend tell", serde_json::to_string(&command).unwrap());
            let status = Command::new("/usr/bin/osascript")
                .arg("-e")
                .arg(script)
                .status()
                .await
                .map_err(|e| e.to_string())?;
            if !status.success() {
                return Err("无法打开终端，请检查 macOS 自动化授权".into());
            }
            Ok(json!({"ok": true}))
        }
        _ => Err("未知机器管理操作".into()),
    }
}
fn parse_aliases(text: &str) -> Vec<String> {
    let mut aliases = Vec::new();
    for line in text.lines() {
        let line = line.split('#').next().unwrap_or("").replace('=', " ");
        let mut words = line.split_whitespace();
        if words.next().is_some_and(|w| w.eq_ignore_ascii_case("host")) {
            for word in words {
                let word = word.trim_matches('"');
                if valid_alias(word) && !aliases.iter().any(|a| a == word) {
                    aliases.push(word.to_owned());
                }
            }
        }
    }
    aliases.truncate(500);
    aliases
}
async fn bounded_read(mut reader: impl AsyncRead + Unpin) -> (String, bool) {
    let mut output = Vec::new();
    let mut truncated = false;
    let mut chunk = [0u8; 4096];
    while let Ok(n) = reader.read(&mut chunk).await {
        if n == 0 {
            break;
        }
        let keep = n.min(OUTPUT_LIMIT - output.len());
        output.extend_from_slice(&chunk[..keep]);
        truncated |= keep < n;
    }
    (String::from_utf8_lossy(&output).into_owned(), truncated)
}
fn connection_args(config: &Config) -> Result<Vec<String>, String> {
    connection_args_at(config, &dirs::home_dir().ok_or("找不到用户目录")?)
}
fn connection_args_at(config: &Config, home: &std::path::Path) -> Result<Vec<String>, String> {
    if !config.reuse_connections {
        return Ok(["-o", "ControlMaster=no", "-o", "ControlPath=none", "-o", "ControlPersist=no"].iter().map(|s| s.to_string()).collect());
    }
    use std::os::unix::fs::{DirBuilderExt, MetadataExt, PermissionsExt};
    let directory = home.join(".ssh/flowhub-connections");
    // Create the socket directory privately from the outset, and reject redirects.
    std::fs::create_dir_all(home.join(".ssh")).map_err(|e| e.to_string())?;
    match std::fs::DirBuilder::new().mode(0o700).create(&directory) {
        Ok(()) => {},
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {},
        Err(e) => return Err(e.to_string()),
    }
    let metadata = std::fs::symlink_metadata(&directory).map_err(|e| e.to_string())?;
    if !metadata.is_dir() || metadata.uid() != std::fs::metadata(&home).map_err(|e| e.to_string())?.uid() || metadata.permissions().mode() & 0o077 != 0 {
        return Err("SSH 连接目录必须属于当前用户且权限为 700".into());
    }
    let socket = directory.join("%C").to_string_lossy().into_owned();
    if socket.len() + 38 >= 104 { return Err("SSH 连接目录路径过长，无法创建复用套接字".into()); }
    Ok(vec!["-o".into(), "ControlMaster=auto".into(), "-o".into(), format!("ControlPath={socket}"), "-o".into(), format!("ControlPersist={}", connection_idle(config.connection_idle_seconds))])
}
fn ssh_args(alias: &str, command: &str) -> Vec<String> {
    [
        "-T",
        "-o",
        "BatchMode=yes",
        "-o",
        "StrictHostKeyChecking=yes",
        "-o",
        "ConnectTimeout=8",
        "-o",
        "ServerAliveInterval=5",
        "-o",
        "ServerAliveCountMax=2",
        "-o",
        "PermitLocalCommand=no",
        "-o",
        "ClearAllForwardings=yes",
        "-o",
        "ForwardAgent=no",
        "--",
        alias,
        command,
    ]
    .iter()
    .map(|s| s.to_string())
    .collect()
}
fn execution_target(host: &Host, connection: &Option<crate::ssh::connections::Connection>, exporter: &Option<crate::monitoring::exporter::Endpoint>) -> Value {
    json!({"alias":host.alias,"readOnly":host.read_only,"bastion":host.bastion,"connection":connection,"exporter":exporter})
}
fn target_revision(host: &Host, connection: &Option<crate::ssh::connections::Connection>) -> String {
    format!("{:x}", Sha256::digest(execution_target(host, connection, &None).to_string().as_bytes()))
}
async fn execute(
    app: Context,
    host_id: String,
    expected_alias: String,
    id: String,
    kind: String,
    command: String,
    expected_revision: Option<String>,
) -> Result<Job, String> {
    if !valid_alias(&id) {
        return Err("任务 ID 无效".into());
    }
    if kind != "collect" && kind != "command" {
        return Err("未知任务类型".into());
    }
    if crate::monitoring::netdata::is_install(&command) {
        validate_command_with_limit(&command, 16384)?;
    } else {
        validate_command(&command)?;
    }
    let rt = app.runtime.clone();
    let cancel = Arc::new(AtomicBool::new(false));
    let (mut job, target, connection, bastion, exporter) = {
        let config = rt.config.lock().unwrap();
        authorize(
            &config,
            if kind == "collect" {
                "ssh:collect"
            } else {
                "ssh:execute"
            },
        )?;
        let host = config
            .hosts
            .iter()
            .find(|h| h.id == host_id)
            .ok_or("机器不存在")?;
        if host.alias != expected_alias {
            return Err("机器地址在审阅后发生变化，请重新选择目标".into());
        }
        check_operation(host, &kind, &command)?;
        let connection = crate::ssh::connections::load(rt.path.parent().unwrap(), &host.alias)?;
        if expected_revision.as_ref().is_some_and(|revision| revision != &target_revision(host, &connection)) {
            return Err("机器连接配置在审阅后发生变化，请刷新并重新选择目标".into());
        }
        let bastion = host.bastion.clone();
        let exporter = if kind == "collect" { config.exporters.get(&host.id).cloned() } else { None };
        let target = execution_target(host, &connection, &exporter);
        let job = Job {
            id: id.clone(),
            host_id,
            alias: host.alias.clone(),
            command: if kind == "command" {
                Some(command.clone())
            } else {
                None
            },
            kind,
            started_at: chrono::Utc::now().timestamp_millis(),
            finished_at: None,
            status: "queued".into(),
            exit_code: None,
            stdout: String::new(),
            stderr: String::new(),
            truncated: false,
        };
        let mut active = rt.active.lock().unwrap();
        if active.len() >= 16 || active.contains_key(&id) {
            return Err("队列已满（最多 16 个任务）或任务 ID 重复".into());
        }
        if job.kind == "collect"
            && active
                .values()
                .any(|a| a.job.kind == "collect" && a.job.host_id == job.host_id)
        {
            return Err("该机器正在采集".into());
        }
        rt.history_store.save(&job)?;
        active.insert(
            id.clone(),
            Active {
                cancel: cancel.clone(),
                job: job.clone(),
            },
        );
        (job, target, connection, bastion, exporter)
    };
    let acquire = rt.slots.acquire();
    tokio::pin!(acquire);
    let permit = loop {
        tokio::select! {
            permit = &mut acquire => break Some(permit.map_err(|e| e.to_string())?),
            _ = tokio::time::sleep(Duration::from_millis(100)) => {
                if cancel.load(Ordering::Acquire) { break None; }
            }
        }
    };
    let allowed = {
        let config = rt.config.lock().unwrap();
        authorize(
            &config,
            if job.kind == "collect" {
                "ssh:collect"
            } else {
                "ssh:execute"
            },
        )
        .is_ok()
            && config
                .hosts
                .iter()
                .find(|h| h.id == job.host_id).is_some_and(|h| {
                    let current = crate::ssh::connections::load(rt.path.parent().unwrap(), &h.alias);
                    let endpoint = if job.kind == "collect" { config.exporters.get(&h.id).cloned() } else { None };
                    check_operation(h, &job.kind, &command).is_ok()
                        && current.is_ok_and(|c| execution_target(h, &c, &endpoint) == target)
                })
    };
    if cancel.load(Ordering::Acquire) || !allowed {
        job.status = "cancelled".into();
        if !allowed { job.stderr = "目标连接配置在排队期间发生变化，请重新审阅并提交".into(); }
    } else {
        job.status = "running".into();
        if let Some(a) = rt.active.lock().unwrap().get_mut(&id) {
            a.job.status = job.status.clone();
        }
        if let Some(endpoint)=&exporter {
            match crate::monitoring::exporter::collect(endpoint).await {Ok(values)=>{job.stdout=values.to_string();job.status="success".into();job.exit_code=Some(0);},Err(e)=>{job.status="failed".into();job.stderr=e;}}
            if cancel.load(Ordering::Acquire){job.status="cancelled".into();}
        } else if let Some(path)=crate::ssh::shared::path(rt.path.parent().unwrap()) {
            let collect = job.kind == "collect";
            let request=crate::ssh::shared::request(path,json!({"action":if collect {"collect"} else {"exec"},"alias":job.alias,"command":command,"isolated":collect,"timeout":if collect {20}else{60}}));
            tokio::pin!(request);
            let response=loop {tokio::select!{result=&mut request=>break Some(result),_=tokio::time::sleep(Duration::from_millis(100))=>{if cancel.load(Ordering::Acquire){break None;}}}};
            match response {
                Some(Ok(data))=>{job.stdout=data["output"].as_str().unwrap_or("").into();job.exit_code=data["exit_code"].as_i64().map(|n|n as i32);job.status=if job.exit_code==Some(0){"success"}else{"failed"}.into();
                    if collect && job.status=="failed" {job.stderr=data["error_detail"].as_str().unwrap_or("").into();}},
                Some(Err(error))=>{job.status="failed".into();job.stderr=error;},
                None=>{job.status="cancelled".into();job.stderr="已停止等待；共享会话中的远端命令可能仍在执行".into();}
            }
        } else if let Some(profile) = bastion {
            let duration = Duration::from_secs(if job.kind == "collect" { 20 } else { 60 });
            match crate::ssh::bastion::run_command(&rt.path, &job.host_id, &profile, &command, &cancel, duration).await {
                Ok(output) => { job.stdout = output; job.status = "success".into(); job.exit_code = Some(0); }
                Err(error) => { job.status = if cancel.load(Ordering::Acquire) { "cancelled" } else { "failed" }.into(); job.stderr = error; }
            }
        } else {
        let mut child = Command::new("/usr/bin/ssh");
        let options = connection_args(&rt.config.lock().unwrap()).and_then(|options| {
            if let Some(connection)=&connection {crate::ssh::connections::configure(&mut child,connection,rt.path.parent().unwrap())?;}
            rt.history_store.save(&job)?; Ok(options)
        });
        if let Ok(options) = &options { child.args(options); }
        child.args(ssh_args(&job.alias, &command));
        let duration = Duration::from_secs(if job.kind == "collect" { 20 } else if crate::monitoring::netdata::is_install(&command) { 600 } else { 60 });
        match options {
            Ok(_) => run_process(child, cancel, duration, &mut job).await,
            Err(error) => { job.status = "failed".into(); job.stderr = error; }
        }
        }
    }
    drop(permit);
    job.finished_at = Some(chrono::Utc::now().timestamp_millis());
    if job.kind == "collect" {
        let parsed = if job.status == "success" {
            serde_json::from_str::<Value>(job.stdout.trim())
                .ok()
                .filter(|v|if exporter.is_some(){v.is_object()}else{valid_metrics(v)})
        } else {
            None
        };
        if job.status == "success" && parsed.is_none() {
            job.status = "failed".into();
            job.stderr.push_str("采集结果不是有效的机器指标");
        }
        let config = rt.config.lock().unwrap();
        if config
            .hosts
            .iter()
            .find(|h| h.id == job.host_id).is_some_and(|h| {
                let endpoint = config.exporters.get(&h.id).cloned();
                crate::ssh::connections::load(rt.path.parent().unwrap(), &h.alias)
                    .is_ok_and(|connection| execution_target(h, &connection, &endpoint) == target)
            })
        {
            if job.status != "success" && job.stderr.trim().is_empty() {
                job.stderr = match job.exit_code {
                    Some(code) => format!("采集命令退出码 {code}，远端未提供错误信息"),
                    None => "采集未完成，未返回错误信息".into(),
                };
            }
            let error = machine_history::redact(&job.stderr).chars().filter(|c| !c.is_control() || *c == '\n').take(1000).collect::<String>();
            let sample = parsed.clone().unwrap_or_else(|| json!({"error":error}));
            if let Err(e)=rt.history_store.sample(&job.id,&job.host_id,job.finished_at.unwrap(),&job.status,if exporter.is_some(){"node_exporter"}else{"ssh"},&sample){job.status="failed".into();job.stderr.push_str(&format!("历史保存失败：{e}"));}
            rt.metrics.lock().unwrap().insert(job.host_id.clone(), json!({"at": job.finished_at, "status": job.status, "values": parsed, "error": error}));
        }
    }
    let persisted = rt.history_store.save(&job);
    rt.active.lock().unwrap().remove(&id);
    let mut history = rt.history.lock().unwrap();
    history.insert(0, job.clone());
    let (mut commands, mut collections) = (0, 0);
    history.retain(|j| {
        let count = if j.kind == "collect" { &mut collections } else { &mut commands };
        *count += 1;
        *count <= 100
    });
    persisted?;
    Ok(job)
}
async fn run_process(
    mut command: Command,
    cancel: Arc<AtomicBool>,
    duration: Duration,
    job: &mut Job,
) {
    command
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .kill_on_drop(true);
    match command.spawn() {
        Err(e) => {
            job.status = "failed".into();
            job.stderr = e.to_string();
        }
        Ok(mut child) => {
            let out = tokio::spawn(bounded_read(child.stdout.take().unwrap()));
            let err = tokio::spawn(bounded_read(child.stderr.take().unwrap()));
            let deadline = tokio::time::Instant::now() + duration;
            loop {
                if cancel.load(Ordering::Acquire) || tokio::time::Instant::now() >= deadline {
                    job.status = if cancel.load(Ordering::Acquire) {
                        "cancelled"
                    } else {
                        "timeout"
                    }
                    .into();
                    let _ = child.kill().await;
                    let _ = child.wait().await;
                    break;
                }
                match child.try_wait() {
                    Ok(Some(status)) => {
                        job.exit_code = status.code();
                        job.status = if status.success() {
                            "success"
                        } else {
                            "failed"
                        }
                        .into();
                        break;
                    }
                    Err(e) => {
                        job.status = "failed".into();
                        job.stderr = e.to_string();
                        let _ = child.kill().await;
                        let _ = child.wait().await;
                        break;
                    }
                    Ok(None) => tokio::time::sleep(Duration::from_millis(100)).await,
                }
            }
            // A user's ProxyCommand can inherit pipes. Never wait indefinitely for EOF.
            for (mut task, stdout) in [(out, true), (err, false)] {
                match tokio::time::timeout(Duration::from_secs(1), &mut task).await {
                    Ok(Ok((text, clipped))) => {
                        if stdout {
                            job.stdout = text;
                        } else {
                            job.stderr.push_str(&text);
                        }
                        job.truncated |= clipped;
                    }
                    _ => {
                        task.abort();
                        job.truncated = true;
                    }
                }
            }
        }
    }
}
fn valid_metrics(v: &Value) -> bool {
    ["cpu", "memory", "disk"].iter().all(|k| {
        v[k].as_f64()
            .is_some_and(|n| n.is_finite() && (0.0..=100.0).contains(&n))
    }) && ["load", "uptime"]
        .iter()
        .all(|k| v[k].as_f64().is_some_and(|n| n.is_finite() && n >= 0.0))
}
pub(crate) async fn machines_run(
    app: Context,
    host_id: String,
    expected_alias: String,
    id: String,
    kind: String,
    command: Option<String>,
    expected_revision: Option<String>,
) -> Result<Value, String> {
    let script = if kind == "collect" {
        COLLECT.to_string()
    } else {
        command.ok_or("缺少命令")?
    };
    Ok(
        serde_json::to_value(execute(app, host_id, expected_alias, id, kind, script, expected_revision).await?)
            .unwrap(),
    )
}
pub(crate) fn start_netdata(app:&Context){
    let app=app.clone();tokio::spawn(async move{loop{
        {let _guard=app.gate.read().await;
        if !app.backup.pending_restore(){
            let instances=app.runtime.config.lock().unwrap().netdata.clone();
            let permits=Arc::new(Semaphore::new(4));let mut jobs=tokio::task::JoinSet::new();
            for instance in instances {let permits=permits.clone();jobs.spawn(async move {let _permit=permits.acquire().await.unwrap();let result=crate::monitoring::netdata::fetch(&instance).await.unwrap_or_else(|e|json!({"rows":[{"id":format!("netdata-{}",instance.id),"name":instance.name,"kind":"netdata","status":"error","values":{},"at":chrono::Utc::now().timestamp_millis()}],"error":e}));(instance.id,result)});}
            while let Some(Ok((id,result)))=jobs.join_next().await {app.runtime.netdata_cache.lock().unwrap().insert(id,result);}
        }}
        tokio::time::sleep(Duration::from_secs(30)).await;
    }});
}
pub(crate) fn validate_backup_state(value:&Value,root:&std::path::Path)->Result<(),String>{
    let config:Config=serde_json::from_value(value.clone()).map_err(|_|"备份中的机器配置无效")?;validate_hosts(&config.hosts)?;
    if config.retention_days>365{return Err("历史保留天数无效".into());}for e in config.exporters.values(){e.validate()?;}
    if config.netdata.len()>64{return Err("Netdata 节点数量超出限制".into());}for instance in &config.netdata{instance.validate()?;}
    if root.join("commands.sqlite3").exists(){machine_history::Store::open(&root.join("commands.sqlite3"))?;}
    Ok(())
}
pub(crate) fn start_monitor(app: &Context) {
    let app = app.clone();
    tokio::spawn(async move {
        let mut due: HashMap<String, (tokio::time::Instant, u32)> = HashMap::new();
        let mut last_cleanup=None;
        loop {
            tokio::time::sleep(Duration::from_secs(3)).await;
            let _guard=app.gate.read().await;
            if app.backup.pending_restore(){continue;}
            let config = app.runtime.clone().config.lock().unwrap().clone();
            if last_cleanup.is_none_or(|t:tokio::time::Instant|t.elapsed()>Duration::from_secs(60)){if app.runtime.history_store.prune_metrics(config.retention_days.max(1)).is_ok(){last_cleanup=Some(tokio::time::Instant::now());}}
            if !config.monitoring || authorize(&config, "ssh:collect").is_err() {
                due.clear();
                continue;
            }
            due.retain(|id, _| config.hosts.iter().any(|h| &h.id == id));
            let mut batch = Vec::new();
            // Unvisited hosts first, then oldest due time; early entries must not starve a large fleet.
            let mut hosts = config.hosts.clone();
            hosts.sort_by_key(|host| due.get(&host.id).map(|(time, _)| *time));
            for host in &hosts {
                if due
                    .get(&host.id)
                    .is_some_and(|(time, _)| *time > tokio::time::Instant::now())
                {
                    continue;
                }
                let rt = app.runtime.clone();
                if rt
                    .active
                    .lock()
                    .unwrap()
                    .values()
                    .any(|a| a.job.host_id == host.id && a.job.kind == "collect")
                {
                    continue;
                }
                let id = format!(
                    "monitor-{:x}-{}",
                    Sha256::digest(host.id.as_bytes()),
                    chrono::Utc::now().timestamp_millis()
                );
                batch.push((
                    host.id.clone(),
                    tokio::spawn(execute(
                        app.clone(),
                        host.id.clone(),
                        host.alias.clone(),
                        id,
                        "collect".into(),
                        COLLECT.into(),
                        None,
                    )),
                ));
                if batch.len() == 4 {
                    break;
                }
            }
            for (host_id, task) in batch {
                let result = task.await;
                let failures = if result.is_ok_and(|r| r.is_ok_and(|j| j.status == "success")) {
                    0
                } else {
                    due.get(&host_id).map(|(_, n)| n + 1).unwrap_or(1).min(4)
                };
                due.insert(
                    host_id,
                    (
                        tokio::time::Instant::now()
                            + Duration::from_secs(
                                config.interval.clamp(30, 3600) * 2u64.pow(failures),
                            ),
                        failures,
                    ),
                );
            }
        }
    });
}

#[cfg(test)]
mod tests {
    #[tokio::test]
    async fn traffic_cli_restores_only_saved_provider_and_enforces_permissions() {
        let root=std::env::temp_dir().join(format!("fh-traffic-cli-{}",chrono::Utc::now().timestamp_nanos_opt().unwrap()));
        let rt=Arc::new(Runtime::new(root.clone()).unwrap());
        rt.config.lock().unwrap().hosts.push(Host {id:"zgo".into(),alias:"zgo-alias".into(),name:"Zgo".into(),group:String::new(),country_code:String::new(),expires_at:None,read_only:false,bastion:None});
        let app=Context {runtime:rt.clone(),gate:Arc::new(tokio::sync::RwLock::new(())),backup:Arc::new(crate::data::backup::Manager::new(root.clone()))};
        crate::traffic::cloud_traffic::save(&root,"zgo",&json!({"provider":"zgocloudCookie","cookie":"private-cookie","xsrfToken":"private-xsrf","serverId":"19383","limitGB":"500"})).unwrap();
        crate::traffic::cloud_traffic::save(&root,"zgo",&json!({"provider":"localSsh","limitGB":"500"})).unwrap();
        rt.traffic_cache.lock().unwrap().insert("zgo".into(),json!({"used":540123828605u64}));
        let active=crate::cli::request(app.clone(),json!({"action":"traffic-read","target":"zgo-alias"})).await.unwrap();
        assert_eq!(active["provider"],"localSsh");
        assert!(crate::cli::request(app.clone(),json!({"action":"traffic-source-cloud","target":"missing"})).await.is_err());
        let restored=crate::cli::request(app.clone(),json!({"action":"traffic-source-cloud","target":"zgo"})).await.unwrap();
        assert_eq!(restored["provider"],"zgocloudCookie");
        assert!(!restored.to_string().contains("private-"));
        assert!(!rt.traffic_cache.lock().unwrap().contains_key("zgo"));
        rt.config.lock().unwrap().enabled=false;
        for action in ["traffic-read","traffic-query","traffic-source-cloud"] {
            assert!(crate::cli::request(app.clone(),json!({"action":action,"target":"zgo"})).await.unwrap_err().contains("权限"));
        }
        drop(app);drop(rt);std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn history_summary_masks_and_bounds_command_previews() {
        let mut job = super::Job { id: "preview".into(), host_id: "host".into(), alias: "demo".into(), kind: "command".into(), command: Some("curl --password 'fixture secret' --token=fixture-token".into()), started_at: 1, finished_at: Some(2), status: "success".into(), exit_code: Some(0), stdout: "private output".into(), stderr: String::new(), truncated: false };
        let summary = job.summary();
        let preview = summary["commandPreview"].as_str().unwrap();
        assert!(!preview.contains("fixture secret") && !preview.contains("fixture-token"));
        assert!(preview.contains("[已隐藏]"));
        assert!(summary.get("stdout").is_none() && summary.get("command").is_none());
        job.command = Some("测".repeat(400));
        assert_eq!(job.summary()["commandPreview"].as_str().unwrap().chars().count(), 160);
        job.kind = "collect".into();
        assert!(job.summary()["commandPreview"].is_null());
    }

    #[tokio::test]
    async fn writable_bastion_templates_record_results_and_read_only_rejects_custom_commands() {
        use std::os::unix::fs::PermissionsExt;
        if !std::path::Path::new("/opt/homebrew/bin/tmux").exists() && !std::path::Path::new("/usr/local/bin/tmux").exists() { return; }
        let root=std::env::temp_dir().join(format!("fh-bastion-template-{}",chrono::Utc::now().timestamp_nanos_opt().unwrap()));
        let rt=Arc::new(Runtime::new(root.clone()).unwrap());
        let target=String::from_utf8(Command::new("hostname").output().await.unwrap().stdout).unwrap().trim().to_string();
        let relay=root.join("relay");std::fs::write(&relay,format!("#!/bin/sh\nexport PS1='test@{target}:~$ '\nexec /bin/sh -i\n")).unwrap();std::fs::set_permissions(&relay,std::fs::Permissions::from_mode(0o700)).unwrap();
        let profile=crate::ssh::bastion::Profile {script:relay.to_string_lossy().into(),target,command:"n".into()};
        rt.config.lock().unwrap().hosts.push(Host {id:"test".into(),alias:"test-target".into(),name:"Test".into(),group:String::new(),country_code:String::new(),expires_at:None,read_only:false,bastion:Some(profile.clone())});
        let app=Context {runtime:rt.clone(),gate:Arc::new(tokio::sync::RwLock::new(())),backup:Arc::new(crate::data::backup::Manager::new(root.clone()))};
        crate::ssh::bastion::handle(&rt.path,"test",&profile,"bastionStart",&json!({})).await.unwrap();tokio::time::sleep(Duration::from_millis(200)).await;
        let command=format!("printf 'TEMPLATE_FIXTURE\\n'\ncd '{}'\nls",root.display());
        let result=execute(app.clone(),"test".into(),"test-target".into(),"template-test".into(),"command".into(),command.clone(),None).await;
        rt.config.lock().unwrap().hosts[0].read_only=true;
        let denied=execute(app,"test".into(),"test-target".into(),"readonly-test".into(),"command".into(),"ls".into(),None).await;
        crate::ssh::bastion::handle(&rt.path,"test",&profile,"bastionStop",&json!({})).await.unwrap();
        let job=result.unwrap();assert_eq!(job.status,"success");assert!(job.stdout.contains("TEMPLATE_FIXTURE"));assert!(job.stdout.contains("relay"));
        let saved=rt.history_store.job("template-test").unwrap().unwrap();assert_eq!(saved["command"],command);assert_eq!(saved["status"],"success");
        assert!(denied.err().unwrap().contains("仅允许查询"));drop(rt);std::fs::remove_dir_all(root).unwrap();
    }
    #[tokio::test]
    async fn queued_command_cancels_when_endpoint_changes_without_alias_change() {
        let root = std::env::temp_dir().join(format!("fh-target-race-{}", chrono::Utc::now().timestamp_nanos_opt().unwrap()));
        let rt = Arc::new(Runtime::new(root.clone()).unwrap());
        rt.config.lock().unwrap().hosts.push(Host { id:"test".into(), alias:"same-alias".into(), name:"Test".into(), group:String::new(), country_code:String::new(), expires_at:None, read_only:false, bastion:None });
        let app = Context { runtime:rt.clone(), gate:Arc::new(tokio::sync::RwLock::new(())), backup:Arc::new(crate::data::backup::Manager::new(root.clone())) };
        let permits = rt.slots.acquire_many(4).await.unwrap();
        let task = tokio::spawn(execute(app.clone(), "test".into(), "same-alias".into(), "queued-test".into(), "command".into(), "echo must-not-run".into(), None));
        tokio::time::timeout(Duration::from_secs(2), async { while rt.active.lock().unwrap().is_empty() { tokio::task::yield_now().await; } }).await.unwrap();
        let profile = crate::ssh::ssh_profiles::Profile { alias:"same-alias".into(),hostname:"never-connect.invalid".into(),user:"tester".into(),port:22,identity_file:String::new(),proxy_jump:String::new() };
        let revision = crate::ssh::connections::revision(&root, "same-alias").unwrap();
        let denied = machines_api(app, "sshSave".into(), json!({"profile":profile,"revision":revision})).await;
        assert!(denied.unwrap_err().contains("排队或运行"));
        // Simulate an external profile writer that bypasses the UI guard.
        crate::ssh::connections::save(&root, &crate::ssh::connections::Connection {profile,password_auth:false}, &revision, None).unwrap();
        drop(permits);
        let result = task.await.unwrap().unwrap();
        assert_eq!(result.status, "cancelled");
        assert!(result.stdout.is_empty());
        assert!(result.stderr.contains("连接配置"));
        let app = Context { runtime:rt.clone(), gate:Arc::new(tokio::sync::RwLock::new(())), backup:Arc::new(crate::data::backup::Manager::new(root.clone())) };
        let stale = execute(app, "test".into(), "same-alias".into(), "stale-review".into(), "command".into(), "echo must-not-run".into(), Some("stale-review-revision".into())).await.err().unwrap();
        assert!(stale.contains("审阅后"));
        drop(rt); std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn query_policy_rejects_shell_composition_and_terminal_access() {
        use super::*;
        let host: Host = serde_json::from_value(json!({"id":"prod","alias":"prod","name":"Prod","group":"","readOnly":true})).unwrap();
        assert!(check_operation(&host,"collect",COLLECT).is_ok());
        for command in ["uptime","hostname","uname -a","df -h /","free -m"] { assert!(check_operation(&host,"command",command).is_ok()); }
        for command in ["ls","uptime; touch /tmp/x","uptime\nrm -rf /","echo $(id)","sudo uptime","df -h / > /tmp/x", "sh", "env"] { assert!(check_operation(&host,"command",command).is_err()); }
        assert!(check_operation(&host,"terminal","").is_err());
    }
    #[tokio::test]
    async fn cpu_collection_preserves_large_counter_deltas() {
        use super::*;
        let root = std::env::temp_dir().join(format!("fh-cpu-counters-{}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        let stat = root.join("stat");
        // Execute the production sampling code with synthetic /proc/stat snapshots.
        let start = COLLECT.find("cpu() {").unwrap();
        let end = COLLECT[start..].find("\nmem=").unwrap() + start;
        let sampling = COLLECT[start..end].replace("/proc/stat", &stat.to_string_lossy());
        for base in [100u64, 3_292_880_000, 6_292_880_000_000] {
            std::fs::write(&stat, format!("cpu 2000000000 0 1000000000 {base} 0 0 0 0 0 0\n")).unwrap();
            let script = format!("set -eu\nexport LC_ALL=C\nsleep() {{ printf 'cpu 2000000100 0 1000000000 {} 0 0 0 0 0 0\\n' > {}; }}\n{sampling}\nprintf '%s' \"$cpu_pct\"", base + 300, stat.display());
            let output = Command::new("/bin/sh").arg("-c").arg(script).output().await.unwrap();
            assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
            assert_eq!(String::from_utf8_lossy(&output.stdout), "25.0");
        }
        std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn collector_contains_native_macos_commands_and_shared_output_shape() {
        use super::*;
        assert!(COLLECT.contains("[ \"$os\" = Darwin ]") && COLLECT.contains("top -l 2"));
        assert!(COLLECT.contains("vm_stat") && COLLECT.contains("sysctl -n hw.memsize"));
        assert!(COLLECT.contains("netstat -ib"));
        assert!(COLLECT.contains("/System/Volumes/Data"));
        assert!(COLLECT.contains("基础指标采集支持 Linux 和 macOS"));
        for key in ["cpu", "memory", "disk", "load", "uptime", "rx", "netRxBytes", "netTxBytes"] {
            assert!(COLLECT.contains(&format!("\"{}\":%s", key)));
        }
        let syntax = std::process::Command::new("/bin/sh").arg("-n").arg("-c").arg(COLLECT).output().unwrap();
        assert!(syntax.status.success(), "{}", String::from_utf8_lossy(&syntax.stderr));
    }
    #[test]
    fn connection_idle_migrates_short_values_and_preserves_long_retention() {
        use super::*;
        for seconds in [0, 60, 300, 900, 1800] {
            assert_eq!(connection_idle(seconds), 28800);
        }
        for seconds in [3600, 28800, 86400, 604800] {
            assert_eq!(connection_idle(seconds), seconds);
        }
        assert_eq!(connection_idle(u64::MAX), 604800);
    }
    #[test]
    fn managed_connection_modes_use_private_sockets_and_independent_disables_reuse() {
        use super::*;
        let home = PathBuf::from(format!("/tmp/fhcm-{}", std::process::id()));
        let mut config = Config::default();
        let independent = connection_args_at(&config, &home).unwrap();
        assert!(independent.contains(&"ControlPath=none".into()));
        assert!(!home.exists());
        config.reuse_connections = true; config.connection_idle_seconds = 900;
        let args = connection_args_at(&config, &home).unwrap();
        assert!(args.contains(&"ControlMaster=auto".into()));
        assert!(args.contains(&"ControlPersist=28800".into()));
        assert!(args.iter().any(|s| s.ends_with("/%C")));
        let saved = serde_json::to_vec(&config).unwrap();
        let restored: Config = serde_json::from_slice(&saved).unwrap();
        assert_eq!(args, connection_args_at(&restored, &home).unwrap());
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(home.join(".ssh/flowhub-connections"), std::fs::Permissions::from_mode(0o755)).unwrap();
        assert!(connection_args_at(&config, &home).is_err());
        std::fs::remove_dir_all(home).unwrap();
    }
    #[test]
    fn local_templates_persist_without_modifying_plugin_and_validate_before_write() {
        use super::*;
        let root = std::env::temp_dir().join(format!("flowhub-templates-{}", std::process::id()));
        let rt = Runtime::new(root.clone()).unwrap();
        rt.save(|c| { c.installed = Some(serde_json::from_str(BUILTIN).unwrap()); c.enabled = true; Ok(()) }).unwrap();
        rt.save(|c| c.save_templates(vec![Template { name: "目录".into(), command: "ls".into() }])).unwrap();
        let reopened = Runtime::new(root.clone()).unwrap();
        assert_eq!(reopened.config.lock().unwrap().templates.as_ref().unwrap()[0].command, "ls");
        assert_eq!(serde_json::to_value(&reopened.config.lock().unwrap().installed).unwrap(), serde_json::from_str::<Value>(BUILTIN).unwrap());
        assert!(rt.save(|c| c.save_templates(vec![Template { name: "bad".into(), command: "中".repeat(3000) }])).is_err());
        rt.save(|c| c.save_templates(vec![])).unwrap();
        assert!(Runtime::new(root.clone()).unwrap().config.lock().unwrap().templates.as_ref().unwrap().is_empty());
        std::fs::remove_dir_all(root).unwrap();
    }
    use super::*;
    #[test]
    fn multiple_sources_preserve_legacy_and_reject_duplicate_edits() {
        let source = |url: &str| Source {
            url: url.into(),
            key: "test-key".into(),
        };
        let mut c = Config::default();
        c.source = Some(source("https://a.example/registry.json"));
        c.save_source(source("https://b.example/registry.json"), None)
            .unwrap();
        assert!(c.source.is_none());
        assert_eq!(c.sources().len(), 2);
        assert!(c
            .save_source(source("https://b.example/registry.json"), None)
            .is_err());
        assert!(c
            .save_source(
                source("https://b.example/registry.json"),
                Some("https://a.example/registry.json")
            )
            .is_err());
        c.save_source(
            source("https://c.example/registry.json"),
            Some("https://a.example/registry.json"),
        )
        .unwrap();
        assert_eq!(c.sources()[0].url, "https://c.example/registry.json");
        assert_eq!(c.sources()[1].url, "https://b.example/registry.json");
        let saved = serde_json::to_vec(&c).unwrap();
        assert_eq!(
            serde_json::from_slice::<Config>(&saved)
                .unwrap()
                .sources()
                .len(),
            2
        );
    }

    #[test]
    fn folder_discovery_is_bounded_and_does_not_follow_symlinks() {
        let root = std::env::temp_dir().join(format!("flowhub-scan-{}", std::process::id()));
        let child = root.join("development/machines");
        std::fs::create_dir_all(&child).unwrap();
        std::fs::write(child.join("package.json"), BUILTIN).unwrap();
        std::fs::write(root.join("bad.json"), "{}").unwrap();
        std::os::unix::fs::symlink(&child, root.join("linked")).unwrap();
        let folders = vec![root.to_string_lossy().into_owned()];
        let first = scan_folders(&folders);
        assert_eq!(first["packages"].as_array().unwrap().len(), 1);
        assert_eq!(first["errors"].as_array().unwrap().len(), 1);
        let mut changed: Value = serde_json::from_str(BUILTIN).unwrap();
        changed["version"] = json!("0.2.0");
        std::fs::write(child.join("package.json"), changed.to_string()).unwrap();
        let second = scan_folders(&folders);
        assert_ne!(
            first["packages"][0]["origin"]["digest"],
            second["packages"][0]["origin"]["digest"]
        );
        std::fs::remove_file(child.join("package.json")).unwrap();
        assert!(scan_folders(&folders)["packages"]
            .as_array()
            .unwrap()
            .is_empty());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn local_reload_installs_reviewed_snapshot_and_preserves_hosts() {
        let root = std::env::temp_dir().join(format!(
            "flowhub-local-package-{}-{}",
            std::process::id(),
            chrono::Utc::now().timestamp_nanos_opt().unwrap()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let path = root.join("package.json");
        std::fs::write(&path, BUILTIN).unwrap();
        let reviewed = read_local_package(path.clone()).unwrap();
        let mut updated: Value = serde_json::from_str(BUILTIN).unwrap();
        updated["templates"][0]["command"] = json!("echo changed");
        std::fs::write(&path, serde_json::to_vec(&updated).unwrap()).unwrap();
        let mut config = Config::default();
        config.hosts.push(Host {
            country_code: String::new(),
            expires_at: None,
            read_only: false,
            bastion: None,
            id: "dev".into(),
            alias: "dev".into(),
            name: "Dev".into(),
            group: "test".into(),
        });
        config.monitoring = true;
        install_package(&mut config, &reviewed).unwrap();
        assert_ne!(
            config.installed.as_ref().unwrap().templates[0].command,
            "echo changed"
        );
        assert!(!config.monitoring);
        let reloaded = read_local_package(path).unwrap();
        assert_ne!(reviewed.origin.digest, reloaded.origin.digest);
        assert_eq!(reviewed.package.version, reloaded.package.version);
        install_package(&mut config, &reloaded).unwrap();
        assert_eq!(
            config.installed.as_ref().unwrap().templates[0].command,
            "echo changed"
        );
        assert_eq!(
            config.previous.as_ref().unwrap().templates[0].command,
            reviewed.package.templates[0].command
        );
        assert_eq!(config.hosts.len(), 1);
        assert_eq!(config.previous_origin.as_ref().unwrap().kind, "local");
        let restored: Config =
            serde_json::from_value(serde_json::to_value(config).unwrap()).unwrap();
        assert_eq!(restored.origin.unwrap().path, reloaded.origin.path);
        std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn local_packages_reject_oversize_invalid_json_and_extra_permissions() {
        let root = std::env::temp_dir().join(format!(
            "flowhub-invalid-package-{}-{}",
            std::process::id(),
            chrono::Utc::now().timestamp_nanos_opt().unwrap()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let path = root.join("package.json");
        for bytes in [b"invalid".to_vec(), vec![b' '; 262145]] {
            std::fs::write(&path, bytes).unwrap();
            assert!(read_local_package(path.clone()).is_err());
        }
        let mut value: Value = serde_json::from_str(BUILTIN).unwrap();
        value["capabilities"] = json!(["shell:local"]);
        std::fs::write(&path, serde_json::to_vec(&value).unwrap()).unwrap();
        assert!(read_local_package(path.clone()).is_err());
        assert!(read_local_package(root.clone()).is_err());
        std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn signed_package_accepts_pinned_key_and_rejects_tampering() {
        // Public fixture, independently generated with Node's Ed25519/Blake2b primitives.
        // No private test or production key is stored in the repository.
        let fixture: Value =
            serde_json::from_str(include_str!("machines-signed-test.json")).unwrap();
        let data = fixture["package"].as_str().unwrap().as_bytes();
        let key = fixture["key"].as_str().unwrap();
        assert!(verify_package(data, &fixture["entry"], key).is_ok());
        let mut tampered = data.to_vec();
        tampered.push(b' ');
        assert!(verify_package(&tampered, &fixture["entry"], key).is_err());
        let mut entry = fixture["entry"].clone();
        entry["sha256"] = json!(format!("{:x}", Sha256::digest(&tampered)));
        assert!(verify_package(&tampered, &entry, key).is_err());
        entry["signature"] = json!("invalid");
        assert!(verify_package(data, &entry, key).is_err());
        assert!(verify_package(data, &fixture["entry"], "invalid-key").is_err());
    }
    #[test]
    fn package_rejects_privilege_and_version_changes() {
        let mut p: Package = serde_json::from_str(BUILTIN).unwrap();
        assert!(p.validate().is_ok());
        p.capabilities.push("shell:local".into());
        assert!(p.validate().is_err());
        p.capabilities.pop();
        p.host_version = ">=99.0.0".into();
        assert!(p.validate().is_err());
    }
    #[test]
    fn aliases_and_arguments_do_not_inject_local_commands() {
        for bad in [
            "-oProxyCommand=evil",
            "a;touch /tmp/x",
            "$(id)",
            "a\nb",
            "a@b",
            "a b",
        ] {
            assert!(!valid_alias(bad));
        }
        assert_eq!(
            parse_aliases("Host prod dev * !bad\nHost=\"jump\"\nHost prod\nInclude hosts/*"),
            vec!["prod", "dev", "jump"]
        );
        let args = ssh_args("prod", "printf '%s' '$HOME'; uname");
        assert_eq!(
            &args[args.len() - 3..],
            &["--", "prod", "printf '%s' '$HOME'; uname"]
        );
    }
    #[test]
    fn metrics_and_urls_are_validated() {
        assert!(valid_metrics(
            &json!({"cpu": 1, "memory": 2, "disk": 3, "load": 0.1, "uptime": 50})
        ));
        assert!(!valid_metrics(&json!({"cpu": "bad"})));
        assert!(!valid_metrics(
            &json!({"cpu": 101, "memory": 2, "disk": 3, "load": 1, "uptime": 0})
        ));
        assert!(secure_url("https://raw.githubusercontent.com/a/b/main/registry.json").is_ok());
        for bad in [
            "http://example.com",
            "file:///etc/passwd",
            "https://user:pass@example.com",
        ] {
            assert!(secure_url(bad).is_err());
        }
    }
    #[tokio::test]
    async fn output_is_bounded_and_drained() {
        let data = vec![b'x'; OUTPUT_LIMIT * 3];
        let (text, clipped) = bounded_read(&data[..]).await;
        assert_eq!(text.len(), OUTPUT_LIMIT);
        assert!(clipped);
    }
    #[test]
    fn disabled_plugin_blocks_execution() {
        let mut c = Config::default();
        assert!(authorize(&c, "ssh:execute").is_err());
        c.installed = Some(serde_json::from_str(BUILTIN).unwrap());
        c.enabled = true;
        assert!(authorize(&c, "ssh:execute").is_ok());
        c.enabled = false;
        assert!(authorize(&c, "ssh:collect").is_err());
    }
    fn test_job() -> Job {
        Job {
            id: "test".into(),
            host_id: "test".into(),
            alias: "test".into(),
            kind: "command".into(),
            command: None,
            started_at: 0,
            finished_at: None,
            status: "running".into(),
            exit_code: None,
            stdout: String::new(),
            stderr: String::new(),
            truncated: false,
        }
    }
    #[tokio::test]
    async fn process_preserves_exit_and_both_streams() {
        let mut command = Command::new("/bin/sh");
        command.args(["-c", "printf 'output'; printf 'problem' >&2; exit 7"]);
        let mut job = test_job();
        run_process(
            command,
            Arc::new(AtomicBool::new(false)),
            Duration::from_secs(2),
            &mut job,
        )
        .await;
        assert_eq!(job.exit_code, Some(7));
        assert_eq!(job.stdout, "output");
        assert_eq!(job.stderr, "problem");
        assert_eq!(job.status, "failed");
    }
    #[tokio::test]
    async fn timeout_and_cancel_reap_process() {
        for cancelled in [false, true] {
            let mut command = Command::new("/bin/sleep");
            command.arg("10");
            let mut job = test_job();
            tokio::time::timeout(
                Duration::from_secs(2),
                run_process(
                    command,
                    Arc::new(AtomicBool::new(cancelled)),
                    Duration::from_millis(80),
                    &mut job,
                ),
            )
            .await
            .unwrap();
            assert_eq!(job.status, if cancelled { "cancelled" } else { "timeout" });
        }
    }
    #[test]
    fn failed_config_write_does_not_change_live_state() {
        let root = std::env::temp_dir().join(format!(
            "flowhub-machines-{}-{}",
            std::process::id(),
            chrono::Utc::now().timestamp_nanos_opt().unwrap()
        ));
        let rt = Runtime::new(root.clone()).unwrap();
        std::fs::create_dir(rt.path.clone()).unwrap();
        assert!(rt
            .save(|c| {
                c.enabled = false;
                Ok(())
            })
            .is_err());
        assert!(rt.config.lock().unwrap().enabled);
        std::fs::remove_dir_all(root).unwrap();
    }
}

/// Cloud package usage is independent of SSH health and sampled at low frequency.
pub(crate) fn start_cloud_traffic(app:&Context){
 let app=app.clone();tokio::spawn(async move{loop{
  {let _guard=app.gate.read().await;
   if !app.backup.pending_restore(){
    let hosts={let c=app.runtime.config.lock().unwrap();if authorize(&c,"ssh:configure").is_ok(){c.hosts.iter().map(|h|h.id.clone()).collect::<Vec<_>>()}else{vec![]}};
    for host in hosts {let root=app.runtime.path.parent().unwrap();let saved=crate::traffic::cloud_traffic::read(root,&host);if saved["configured"]==true{
      // localNet has no cloud package API. Query it directly here so the background
      // sampler cannot fall through to the default Tencent provider while warming
      // the cache before the cloud-traffic dialog has been opened.
      if saved["provider"]=="localNet"||saved["provider"]=="localSsh" {
        let interval=app.runtime.config.lock().unwrap().interval;
        let value=match crate::traffic::cloud_traffic::query(root,&host,interval).await{Ok(data)=>crate::traffic::cloud_traffic::summary(&data),Err(e)=>json!({"error":e})};
        app.runtime.traffic_cache.lock().unwrap().insert(host,value);
      } else {let _=machines_api(app.clone(),"trafficQuery".into(),json!({"hostId":host})).await;}
    }}
   }
  }
  tokio::time::sleep(Duration::from_secs(300)).await;
 }});
}
