//! Application context metadata; PID links require native evidence, never a title guess.
use crate::{
    accessibility::{self, TaskSnapshot},
    attribution,
    model::{Group, Identity},
    native,
};
use rusqlite::{Connection, OpenFlags, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::{BTreeSet, HashMap},
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    time::{Duration, Instant},
};

const ARC_LIST: &str = include_str!("arc-list.applescript");
const ARC_FOCUS: &str = include_str!("arc-focus.applescript");
const LINK_TTL: Duration = Duration::from_secs(300);
const MAX_LINK_TARGETS: usize = 8192;

fn command_error(program: &str, stderr: &[u8]) -> String {
    if program != "/usr/bin/osascript" {
        return "无法切换应用，请确认应用包仍然可用".into();
    }
    let message = String::from_utf8_lossy(stderr);
    let code = message
        .trim()
        .rsplit_once('(')
        .and_then(|(_, tail)| tail.strip_suffix(')'))
        .and_then(|text| text.parse::<i32>().ok());
    // Never echo source lines or titles from Apple Events stderr.
    match code {
        Some(-1743) => "请在系统设置的自动化权限中允许 FlowHub 控制 Arc（-1743）".into(),
        Some(-1712) => "Arc 接口响应超时，请稍后重试（-1712）".into(),
        Some(-1700) => "Arc 脚本接口类型转换失败，请更新插件（-1700）".into(),
        Some(-1728 | 6001 | 6002) => "Arc 窗口或标签已变化，请重新读取列表".into(),
        Some(number) => format!("Arc 接口调用失败（{number}），请重新读取列表"),
        None => "Arc 脚本执行失败，请确认应用仍在运行".into(),
    }
}

fn run(program: &str, args: &[&str]) -> Result<Vec<u8>, String> {
    let mut child = Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|_| "无法启动本机应用接口")?;
    let stdout = child.stdout.take().unwrap();
    let stderr = child.stderr.take().unwrap();
    let out = std::thread::spawn(move || {
        let mut bytes = vec![];
        stdout.take(262145).read_to_end(&mut bytes).map(|_| bytes)
    });
    let err = std::thread::spawn(move || {
        let mut bytes = vec![];
        stderr.take(4097).read_to_end(&mut bytes).map(|_| bytes)
    });
    let started = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Ok(status),
            Ok(None) if started.elapsed() < Duration::from_secs(15) => {
                std::thread::sleep(Duration::from_millis(25))
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                break Err("应用接口未响应；如系统正在请求自动化授权，请授权后重试".to_string());
            }
        }
    };
    let bytes = out
        .join()
        .map_err(|_| "读取应用结果失败")?
        .map_err(|_| "读取应用结果失败")?;
    let errors = err
        .join()
        .map_err(|_| "读取应用结果失败")?
        .map_err(|_| "读取应用结果失败")?;
    if !status?.success() {
        return Err(command_error(program, &errors));
    }
    if bytes.len() > 262144 {
        return Err("应用列表过大，请减少打开的页面后重试".into());
    }
    Ok(bytes)
}

fn app_path(group: &Group) -> Result<&str, String> {
    let path = group.app_path.as_deref().ok_or("没有可跳转的所属应用")?;
    if !Path::new(path).is_dir() || !path.ends_with(".app") {
        return Err("应用包已移动，请刷新进程列表".into());
    }
    Ok(path)
}

pub fn application_path(group: &Group) -> Option<&str> {
    group.app_path.as_deref().filter(|_| group.origin.is_none())
}

/// Capability discovery only: never reads titles, databases or Apple Events.
pub fn context_kind(group: &Group) -> Option<&'static str> {
    if group.origin.is_some() { return None; }
    let path = group.app_path.as_deref()?;
    if path.ends_with("/Arc.app") { Some("arc") }
    else if path.ends_with("/Codex.app") || (path.ends_with("/ChatGPT.app")
        && group.processes.iter().any(|p| p.identity.executable.to_lowercase().contains("codex"))) { Some("codex") }
    else { None }
}

pub fn focus_app(path: &str) -> Result<Value, String> {
    open_application(path, false)?;
    Ok(json!({"ok":true,"scope":"application"}))
}

pub fn open_application(path: &str, new_instance: bool) -> Result<(), String> {
    let bundle = Path::new(path);
    if !bundle.is_absolute() || !path.ends_with(".app") || !bundle.is_dir() {
        return Err("应用包已移动或已移除，请从启动器打开".into());
    }
    let args: &[&str] = if new_instance { &["-n", "-a", path] } else { &["-a", path] };
    run("/usr/bin/open", args)?;
    Ok(())
}

#[derive(Clone, Deserialize)]
struct ArcTab {
    window: String,
    tab: String,
    title: String,
}
enum Destination {
    Arc { window: String, tab: String },
    Codex { id: String },
}
struct Link {
    group: String,
    created: Instant,
    destination: Destination,
}
#[derive(Default)]
pub struct Links {
    targets: HashMap<String, Link>,
    arc_tasks: HashMap<String, TaskSnapshot>,
}

pub fn accessibility_settings() -> Result<Value, String> {
    run(
        "/usr/bin/open",
        &["x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"],
    )?;
    Ok(json!({"ok":true}))
}

fn context_entry(
    id: &str,
    title: &str,
    detail: &str,
    token: Option<&str>,
    processes: &[Identity],
    source: &str,
) -> Value {
    json!({"id":id,"title":title,"detail":detail,"token":token,"processes":processes,"source":source,"shared":false,"ambiguous":false})
}

fn attach_arc_tasks(
    entries: &mut Vec<Value>,
    tabs: &[ArcTab],
    snapshot: &TaskSnapshot,
    group: &Group,
    verify: impl Fn(&Identity) -> bool,
) -> usize {
    let mut unmatched = 0;
    let task_counts = snapshot
        .tasks
        .iter()
        .filter_map(|task| attribution::arc_title(&task.title))
        .fold(HashMap::<String, usize>::new(), |mut counts, title| {
            *counts.entry(title).or_default() += 1;
            counts
        });
    for (index, task) in snapshot.tasks.iter().enumerate() {
        let Some(title) = attribution::arc_title(&task.title) else {
            unmatched += 1;
            continue;
        };
        let candidates: Vec<_> = tabs
            .iter()
            .enumerate()
            .filter(|(_, tab)| tab.title.trim() == title)
            .collect();
        // Never expose titles absent from the ordinary-window list (private or unrelated tasks).
        if candidates.is_empty() {
            unmatched += 1;
            continue;
        }
        let Some(process) = group.processes.iter().find(|p| p.identity.pid == task.pid) else {
            unmatched += 1;
            continue;
        };
        if task.identity.as_ref() != Some(&process.identity) || !verify(&process.identity) {
            unmatched += 1;
            continue;
        }
        if candidates.len() == 1 && task_counts.get(&title) == Some(&1) {
            let entry = &mut entries[candidates[0].0];
            entry["processes"] = json!([process.identity]);
            entry["source"] = json!("Arc 任务管理器");
        } else {
            let mut entry = context_entry(
                &format!("arc-task:{}:{}:{index}", task.pid, process.identity.started),
                &title,
                "同名标签：已识别任务 PID，无法确定唯一原标签",
                None,
                &[process.identity.clone()],
                "Arc 任务管理器",
            );
            entry["ambiguous"] = json!(true);
            entries.push(entry);
        }
    }
    let mut owners = HashMap::<i32, usize>::new();
    for entry in entries.iter() {
        if let Some(processes) = entry["processes"].as_array() {
            for process in processes {
                if let Some(pid) = process["pid"].as_i64() {
                    *owners.entry(pid as i32).or_default() += 1;
                }
            }
        }
    }
    for entry in entries {
        entry["shared"] = json!(entry["processes"]
            .as_array()
            .is_some_and(|ids| ids.iter().any(|id| owners
                .get(&(id["pid"].as_i64().unwrap_or(0) as i32))
                .copied()
                .unwrap_or(0)
                > 1)));
    }
    unmatched
}

fn codex_database() -> Option<PathBuf> {
    let root = std::env::var_os("CODEX_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|p| PathBuf::from(p).join(".codex")))?;
    let mut candidates: Vec<_> = std::fs::read_dir(root)
        .ok()?
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            let version = name
                .strip_prefix("state_")?
                .strip_suffix(".sqlite")?
                .parse::<u32>()
                .ok()?;
            entry.path().is_file().then_some((version, entry.path()))
        })
        .collect();
    candidates.sort_by_key(|(version, _)| *version);
    candidates.pop().map(|(_, path)| path)
}

const CODEX_PAGE_SIZE: usize = 12;

#[derive(Default)]
struct CodexQuery {
    scope: CodexScope,
    offset: i64,
    search: String,
}

#[derive(Default, PartialEq, serde::Serialize)]
#[serde(rename_all = "lowercase")]
enum CodexScope {
    #[default]
    Desktop,
    Local,
    Archived,
    Workers,
    Owners,
}

impl CodexQuery {
    fn from_params(params: &Value) -> Self {
        Self {
            scope: match params["scope"].as_str() {
                Some("local") => CodexScope::Local,
                Some("archived") => CodexScope::Archived,
                Some("workers") => CodexScope::Workers,
                Some("owners") => CodexScope::Owners,
                _ => CodexScope::Desktop,
            },
            offset: params["offset"].as_i64().unwrap_or_default().max(0),
            search: params["search"].as_str().unwrap_or_default().trim().chars().take(200).collect(),
        }
    }
}

struct CodexIndex {
    connection: Connection,
    title_column: &'static str,
    desktop_filter: &'static str,
    conversation_filter: &'static str,
    independent_filter: &'static str,
    sort_column: &'static str,
}

impl CodexIndex {
    fn open(path: &Path) -> Result<Self, String> {
    let connection = Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|_| "无法只读打开 Codex 对话索引")?;
    connection
        .busy_timeout(Duration::from_millis(500))
        .map_err(|_| "索引忙，请稍后重试")?;
        let columns: std::collections::HashSet<String> = connection
            .prepare("SELECT name FROM pragma_table_info('threads')")
            .and_then(|mut stmt| stmt.query_map([], |row| row.get(0))?.collect())
            .map_err(|_| "无法读取 Codex 索引结构")?;
        let has_source = columns.contains("source");
        let title_column = if columns.contains("name") {
            "coalesce(nullif(trim(name), ''), title, '')"
        } else {
            "coalesce(title, '')"
        };
        let desktop_filter = if has_source { "source = 'vscode'" } else { "1" };
        let conversation_filter = if has_source && columns.contains("thread_source") {
            "(thread_source = 'user' OR (thread_source = 'agent_created_thread' AND has_user_event = 1) OR (thread_source IS NULL AND (source = 'vscode' OR has_user_event = 1)))"
        } else if has_source {
            "(source = 'vscode' OR has_user_event = 1)"
        } else {
            "has_user_event = 1"
        };
        let independent_filter = if columns.contains("attached_thread_parent_id") {
            "attached_thread_parent_id IS NULL"
        } else {
            "1"
        };
        let sort_column = if columns.contains("recency_at_ms") && columns.contains("updated_at_ms") {
            "coalesce(recency_at_ms, updated_at_ms, updated_at * 1000)"
        } else {
            "updated_at"
        };
        Ok(Self { connection, title_column, desktop_filter, conversation_filter, independent_filter, sort_column })
    }

    fn page(&self, query: &CodexQuery) -> Result<Vec<CodexThread>, String> {
        if matches!(query.scope, CodexScope::Workers | CodexScope::Owners) {
            return Ok(vec![]);
        }
        let desktop = if query.scope == CodexScope::Local { "1" } else { self.desktop_filter };
        let title = self.title_column;
        let sql = format!(
            "SELECT id, substr({title},1,200), substr(cwd,1,512), archived FROM threads
             WHERE archived=?1 AND {desktop} AND {} AND {}
             AND (?2='' OR instr(lower({title}),lower(?2))>0 OR instr(lower(cwd),lower(?2))>0)
             ORDER BY {} DESC, id DESC LIMIT ?3 OFFSET ?4",
            self.conversation_filter, self.independent_filter, self.sort_column,
        );
        let mut statement = self.connection.prepare(&sql)
            .map_err(|_| "当前 Codex 索引版本不支持对话列表")?;
        let rows = statement.query_map(
            rusqlite::params![query.scope == CodexScope::Archived, query.search, CODEX_PAGE_SIZE as i64 + 1, query.offset],
            CodexThread::read,
        ).map_err(|_| "读取 Codex 对话列表失败")?;
        rows.collect::<Result<_, _>>().map_err(|_| "读取 Codex 对话列表失败".into())
    }

    fn thread(&self, id: &str) -> Result<Option<CodexThread>, String> {
        let sql = format!("SELECT id, substr({},1,200), substr(cwd,1,512), archived FROM threads WHERE id=?1", self.title_column);
        self.connection.query_row(&sql, [id], CodexThread::read)
            .optional().map_err(|_| "读取工作进程的对话名称失败".into())
    }
}

struct CodexThread {
    id: String,
    title: String,
    cwd: String,
    archived: bool,
}

impl CodexThread {
    fn read(row: &rusqlite::Row) -> rusqlite::Result<Self> {
        let title: String = row.get(1)?;
        Ok(Self {
            id: row.get(0)?,
            title: if title.trim().is_empty() || title.starts_with("## Referenced chats with Codex:") {
                "未命名对话".into()
            } else { title },
            cwd: row.get(2)?,
            archived: row.get(3)?,
        })
    }
}

impl Links {
    fn store_targets(&mut self, batch: HashMap<String, Link>) {
        self.targets.retain(|_, link| link.created.elapsed() < LINK_TTL);
        let excess = (self.targets.len() + batch.len()).saturating_sub(MAX_LINK_TARGETS);
        if excess > 0 {
            let mut oldest: Vec<_> = self.targets.iter()
                .map(|(token, link)| (token.clone(), link.created))
                .collect();
            oldest.sort_unstable_by_key(|(_, created)| *created);
            for (token, _) in oldest.into_iter().take(excess) {
                self.targets.remove(&token);
            }
        }
        self.targets.extend(batch);
    }

    fn target(&self, group_id: &str, token: &str) -> Result<&Destination, String> {
        let link = self.targets.get(token).ok_or("跳转列表已失效，请重新读取")?;
        if link.group != group_id || link.created.elapsed() >= LINK_TTL {
            return Err("跳转列表已过期，请重新读取".into());
        }
        Ok(&link.destination)
    }

    pub fn read_arc_tasks(
        &mut self,
        group: &Group,
        groups: &[Group],
        open: bool,
    ) -> Result<Value, String> {
        if !app_path(group)?.ends_with("/Arc.app") {
            return Err("此操作仅支持 Arc".into());
        }
        let snapshot = accessibility::read(group, open);
        self.arc_tasks.insert(group.id.clone(), snapshot);
        self.list(group, groups, &Value::Null)
    }

    pub fn list(&mut self, group: &Group, groups: &[Group], params: &Value) -> Result<Value, String> {
        let path = app_path(group)?;
        let context = context_kind(group);
        self.arc_tasks
            .retain(|_, snapshot| crate::now().saturating_sub(snapshot.at) < 300_000);
        let mut entries = vec![];
        let mut targets = HashMap::new();
        let mut diagnostics = Value::Null;
        let mut codex_page = Value::Null;
        let (kind, hint) = if context == Some("arc") {
            // Arc targets identify windows and tabs from the last manual read.
            self.targets.retain(|_, link| link.group != group.id);
            let tabs: Vec<ArcTab> = serde_json::from_slice(&run(
                "/usr/bin/osascript",
                &["-l", "AppleScript", "-e", ARC_LIST, path],
            )?)
            .map_err(|_| "Arc 返回的标签列表无效")?;
            for tab in &tabs {
                let token = uuid::Uuid::new_v4().to_string();
                entries.push(context_entry(
                    &format!("arc:{}:{}", tab.window, tab.tab),
                    &tab.title,
                    &format!("窗口 {}", tab.window),
                    Some(&token),
                    &[],
                    "Arc 标签接口",
                ));
                targets.insert(
                    token,
                    Link {
                        group: group.id.clone(),
                        created: Instant::now(),
                        destination: Destination::Arc {
                            window: tab.window.clone(),
                            tab: tab.tab.clone(),
                        },
                    },
                );
            }
            if let Some(snapshot) = self.arc_tasks.get(&group.id) {
                let unmatched = if snapshot.state == "ready" {
                    attach_arc_tasks(&mut entries, &tabs, snapshot, group, |id| {
                        native::identity(id.pid).as_ref() == Some(id)
                    })
                } else {
                    0
                };
                diagnostics = json!({"state":snapshot.state,"hint":snapshot.hint,"at":snapshot.at,"unmatchedTasks":unmatched,"readTasks":snapshot.tasks.len(),"partial":true});
            }
            ("arc","普通窗口标签最多 500 项。读取任务管理器可关联当前标签进程；同一 PID 可能承载多个标签，不能重复相加。未关联不代表零占用。映射五分钟失效，导航或新开标签后请重新读取。")
        } else if context == Some("codex") {
            let database = codex_database().ok_or("没有找到本机 Codex 对话索引")?;
            let index = CodexIndex::open(&database)?;
            let query = CodexQuery::from_params(params);
            let mut page = index.page(&query)?;
            codex_page = json!({
                "scope":query.scope,"offset":query.offset,"search":query.search,
                "previousOffset":(query.offset > 0).then(|| (query.offset - CODEX_PAGE_SIZE as i64).max(0)),
                "nextOffset":(page.len() > CODEX_PAGE_SIZE).then(|| query.offset.saturating_add(CODEX_PAGE_SIZE as i64)),
            });
            page.truncate(CODEX_PAGE_SIZE);
            let mut linked = attribution::codex_processes(group, groups, native::codex_thread);
            let mut writers: HashMap<String, Vec<Identity>> = HashMap::new();
            let mut writer_servers = 0;
            if let Some(directory) = database.parent()
                .and_then(|home| home.join("thread-writer-locks").canonicalize().ok())
            {
                for process in group.processes.iter()
                    .filter(|process| native::is_codex_app_server(&process.identity))
                    .take(16)
                {
                    if let Ok(ids) = native::codex_writer_threads(&process.identity, &directory) {
                        writer_servers += 1;
                        for id in ids {
                            writers.entry(id).or_default().push(process.identity.clone());
                        }
                    }
                }
            }
            let mut selected = Vec::new();
            for mut thread in page {
                let Ok(id) = uuid::Uuid::parse_str(&thread.id).map(|id| id.to_string()) else {
                    continue;
                };
                let processes = linked.threads.remove(&id).unwrap_or_default();
                let owners = writers.remove(&id).unwrap_or_default();
                thread.id = id;
                selected.push((thread, processes, owners, false));
            }
            let remaining: BTreeSet<_> = linked.threads.keys().chain(writers.keys()).cloned().collect();
            for id in remaining {
                let processes = linked.threads.remove(&id).unwrap_or_default();
                let owners = writers.remove(&id).unwrap_or_default();
                let thread = index.thread(&id)?.unwrap_or(CodexThread {
                    id,
                    title: "未在索引中的对话".into(),
                    cwd: String::new(),
                    archived: false,
                });
                selected.push((thread, processes, owners, !matches!(query.scope, CodexScope::Workers | CodexScope::Owners)));
            }
            for (thread, processes, owners, outside_page) in selected {
                // Leave room for a previous batch even when many threads are active.
                let token = (targets.len() < MAX_LINK_TARGETS / 2)
                    .then(|| uuid::Uuid::new_v4().to_string());
                let mut entry = context_entry(
                    &thread.id,
                    &thread.title,
                    &thread.cwd,
                    token.as_deref(),
                    &processes,
                    if processes.is_empty() { "本机 Codex 索引" } else { "CODEX_THREAD_ID" },
                );
                entry["outsidePage"] = json!(outside_page);
                entry["archived"] = json!(thread.archived);
                entry["owners"] = json!(owners);
                entries.push(entry);
                if let Some(token) = token {
                    targets.insert(
                        token,
                        Link {
                            group: group.id.clone(),
                            created: Instant::now(),
                            destination: Destination::Codex { id: thread.id },
                        },
                    );
                }
            }
            diagnostics = json!({"state":"ready","at":crate::now(),"unreadable":linked.unreadable,"writerServers":writer_servers,"hint":"工作进程按对话 ID 关联，后台持有由本机 Codex 的开放写入描述符确认。"});
            ("codex","工作进程状态来自本机采样。没有识别到子进程的对话仍可能已加载或在运行。")
        } else {
            (
                "unsupported",
                "此应用尚无页面适配，可使用“打开应用”。系统进程名不能证明具体页面身份。",
            )
        };
        entries.sort_by_key(|entry| {
            entry["processes"]
                .as_array()
                .is_none_or(|ids| ids.is_empty())
        });
        let linked = entries.iter().any(|entry| {
            entry["processes"]
                .as_array()
                .is_some_and(|ids| !ids.is_empty())
        });
        let associated: std::collections::HashSet<_> = entries
            .iter()
            .filter_map(|entry| entry["processes"].as_array())
            .flatten()
            .filter_map(|id| id["pid"].as_i64())
            .collect();
        self.store_targets(targets);
        Ok(
            json!({"kind":kind,"hint":hint,"entries":entries,"codexPage":codex_page,"mapping":if linked{"process-linked"}else{"application-only"},"at":crate::now(),"diagnostics":diagnostics,"unmappedProcesses":group.processes.iter().filter(|p|!associated.contains(&(p.identity.pid as i64))).count()}),
        )
    }

    pub fn open(&mut self, group: &Group, token: &str) -> Result<Value, String> {
        let path = app_path(group)?;
        match self.target(&group.id, token)? {
            Destination::Arc { window, tab } => {
                run(
                    "/usr/bin/osascript",
                    &["-l", "AppleScript", "-e", ARC_FOCUS, path, window, tab],
                )?;
            }
            Destination::Codex { id } => {
                run(
                    "/usr/bin/open",
                    &["-a", path, &format!("codex://threads/{id}")],
                )?;
            }
        }
        Ok(json!({"ok":true,"scope":"page"}))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn codex_link(created: Instant, id: &str) -> Link {
        Link {
            group: "codex".into(),
            created,
            destination: Destination::Codex { id: id.into() },
        }
    }

    #[test]
    fn codex_refresh_preserves_previous_tokens_until_their_original_expiry() {
        let mut links = Links::default();
        let now = Instant::now();
        let first = now - Duration::from_secs(5);
        links.store_targets(HashMap::from([("previous".into(), codex_link(first, "thread-a"))]));
        links.store_targets(HashMap::from([("new".into(), codex_link(now, "thread-b"))]));

        assert!(matches!(links.target("codex", "previous"), Ok(Destination::Codex { id }) if id == "thread-a"));
        assert!(matches!(links.target("codex", "new"), Ok(Destination::Codex { id }) if id == "thread-b"));
        assert_eq!(links.targets["previous"].created, first);
        assert!(links.target("other", "previous").is_err());

        links.targets.get_mut("previous").unwrap().created = now - LINK_TTL;
        assert!(links.target("codex", "previous").is_err());
        links.store_targets(HashMap::new());
        assert!(!links.targets.contains_key("previous"));
        assert!(links.target("codex", "new").is_ok());
    }

    #[test]
    fn link_capacity_evicts_oldest_tokens_and_keeps_the_latest_batches() {
        let mut links = Links::default();
        let now = Instant::now();
        let half = MAX_LINK_TARGETS / 2;
        links.store_targets(HashMap::from([("old".into(), codex_link(now - Duration::from_secs(10), "old"))]));
        for batch in 0..2 {
            links.store_targets((0..half).map(|index| {
                let id = format!("{batch}-{index}");
                let link = codex_link(now - Duration::from_secs(5 - batch), &id);
                (id, link)
            }).collect());
        }

        assert_eq!(links.targets.len(), MAX_LINK_TARGETS);
        assert!(links.target("codex", "old").is_err());
        assert!(links.target("codex", "0-0").is_ok());
        assert!(links.target("codex", "1-0").is_ok());
    }

    #[test]
    fn context_capability_is_limited_to_supported_applications_not_source_associations() {
        use crate::model::{group_processes, tests::process, SourceOrigin};
        let group_for = |path| group_processes(vec![process(10, 1, path)], 501).remove(0);
        assert_eq!(context_kind(&group_for("/Applications/Arc.app/Contents/MacOS/Arc")), Some("arc"));
        assert_eq!(context_kind(&group_for("/Applications/Codex.app/Contents/MacOS/Codex")), Some("codex"));
        let mut chatgpt = group_for("/Applications/ChatGPT.app/Contents/MacOS/ChatGPT");
        assert_eq!(context_kind(&chatgpt), None);
        chatgpt.processes.push(process(11, 10, "/Applications/ChatGPT.app/Contents/Resources/codex"));
        assert_eq!(context_kind(&chatgpt), Some("codex"));
        for path in ["/Applications/QQ.app/Contents/MacOS/QQ", "/opt/homebrew/bin/redis-server", "/Users/demo/Android/sdk/emulator/qemu/qemu-system-aarch64"] {
            assert_eq!(context_kind(&group_for(path)), None);
        }
        let mut independent = group_for("/usr/bin/ssh");
        independent.origin = Some(SourceOrigin {name: "Codex".into(), app_path: Some("/Applications/Codex.app".into()), evidence: "parent".into()});
        assert_eq!(context_kind(&independent), None);
        independent.app_path = Some("/Applications/Codex.app".into());
        assert_eq!(context_kind(&independent), None);
    }

    #[test]
    fn arc_shares_one_pid_without_duplicating_identity_and_rejects_private_ambiguous_and_recycled_links(
    ) {
        use crate::{
            accessibility::Task,
            model::{group_processes, tests::process},
        };
        let group = group_processes(
            vec![
                process(10, 1, "/Applications/Arc.app/Contents/MacOS/Arc"),
                process(11, 10, "/Applications/Arc.app/Contents/Frameworks/Renderer"),
                process(12, 10, "/Applications/Arc.app/Contents/Frameworks/Other"),
            ],
            501,
        )
        .remove(0);
        let tabs = vec![
            ArcTab {
                window: "w".into(),
                tab: "1".into(),
                title: "A".into(),
            },
            ArcTab {
                window: "w".into(),
                tab: "2".into(),
                title: "B".into(),
            },
            ArcTab {
                window: "w".into(),
                tab: "3".into(),
                title: "Same".into(),
            },
            ArcTab {
                window: "w".into(),
                tab: "4".into(),
                title: "Same".into(),
            },
            ArcTab {
                window: "w".into(),
                tab: "5".into(),
                title: "Recycled".into(),
            },
        ];
        let mut entries: Vec<_> = tabs
            .iter()
            .map(|tab| context_entry(&tab.tab, &tab.title, "", Some("token"), &[], "tabs"))
            .collect();
        let identity = Some(
            group
                .processes
                .iter()
                .find(|p| p.identity.pid == 11)
                .unwrap()
                .identity
                .clone(),
        );
        let mut recycled = group
            .processes
            .iter()
            .find(|p| p.identity.pid == 12)
            .unwrap()
            .identity
            .clone();
        recycled.started += 1;
        let snapshot = TaskSnapshot {
            state: "ready".into(),
            hint: String::new(),
            at: crate::now(),
            tasks: vec![
                Task {
                    title: "Tab: A".into(),
                    pid: 11,
                    identity: identity.clone(),
                },
                Task {
                    title: "Tab: B".into(),
                    pid: 11,
                    identity: identity.clone(),
                },
                Task {
                    title: "Tab: Same".into(),
                    pid: 11,
                    identity: identity.clone(),
                },
                Task {
                    title: "Tab: Private".into(),
                    pid: 11,
                    identity: identity.clone(),
                },
                Task {
                    title: "Subframe: secret".into(),
                    pid: 11,
                    identity: identity.clone(),
                },
                Task {
                    title: "Tab: Recycled".into(),
                    pid: 12,
                    identity: Some(recycled),
                },
            ],
        };
        assert_eq!(
            attach_arc_tasks(&mut entries, &tabs, &snapshot, &group, |_| true),
            3
        );
        assert_eq!(entries[0]["shared"], true);
        assert_eq!(entries[1]["shared"], true);
        assert_eq!(entries[0]["processes"].as_array().unwrap().len(), 1);
        assert!(entries[2]["processes"].as_array().unwrap().is_empty());
        assert_eq!(entries.last().unwrap()["ambiguous"], true);
        assert!(entries.last().unwrap()["token"].is_null());
        assert!(!serde_json::to_string(&entries).unwrap().contains("Private"));
        assert!(entries[4]["processes"].as_array().unwrap().is_empty());
    }
    #[test]
    fn apple_event_errors_preserve_codes_without_exposing_titles_or_script_source() {
        let failure = command_error(
            "/usr/bin/osascript",
            b"private title and script source: execution error (-1700)\n",
        );
        assert!(failure.contains("-1700"));
        assert!(failure.contains("类型转换"));
        assert!(!failure.contains("private title"));
        assert!(
            command_error("/usr/bin/osascript", b"execution error (-1743)").contains("自动化权限")
        );
        assert!(command_error("/usr/bin/osascript", b"execution error (-1712)").contains("超时"));
    }
    #[test]
    fn legacy_codex_index_can_list_and_resolve_linked_conversations() {
        let path =
            std::env::temp_dir().join(format!("flowhub-contexts-{}.sqlite", uuid::Uuid::new_v4()));
        let connection = Connection::open(&path).unwrap();
        connection.execute_batch("CREATE TABLE threads(id TEXT,title TEXT,cwd TEXT,archived INTEGER,has_user_event INTEGER,updated_at INTEGER); INSERT INTO threads VALUES('a','Visible','/project',0,1,2),('b','Archived','/secret',1,1,3),('c','Agent','/agent',0,0,4);").unwrap();
        let index = CodexIndex::open(&path).unwrap();
        let rows = index.page(&CodexQuery::default()).unwrap();
        assert_eq!(rows.iter().map(|row| row.id.as_str()).collect::<Vec<_>>(), ["a"]);
        let archived = index.thread("b").unwrap().unwrap();
        assert_eq!(archived.title, "Archived");
        assert!(archived.archived);
        assert!(index.thread("missing").unwrap().is_none());
        assert!(index.connection.is_readonly("main").unwrap());
        drop(index);
        drop(connection);
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn codex_desktop_index_includes_named_empty_chats_and_excludes_internal_threads() {
        let path = std::env::temp_dir().join(format!("flowhub-contexts-{}.sqlite", uuid::Uuid::new_v4()));
        let connection = Connection::open(&path).unwrap();
        connection.execute_batch(
            "CREATE TABLE threads(id TEXT PRIMARY KEY,title TEXT,name TEXT,cwd TEXT,archived INTEGER,
             has_user_event INTEGER,updated_at INTEGER,source TEXT,thread_source TEXT,attached_thread_parent_id TEXT);
             INSERT INTO threads VALUES
                 ('a','raw payload','Native title','/project',0,0,8,'vscode','user',NULL),
                 ('b','Attachment',NULL,'/project',0,1,7,'vscode','user','a'),
                 ('c','Terminal',NULL,'/local',0,1,6,'cli','user',NULL),
                 ('d','Guardian',NULL,'/project',0,1,5,'vscode','guardian_review',NULL),
                 ('e','Archive',NULL,'/archive',1,1,4,'vscode','user',NULL);"
        ).unwrap();
        for n in 0..CODEX_PAGE_SIZE {
            connection.execute(
                "INSERT INTO threads VALUES (?1,'Older',NULL,'/older',0,0,0,'vscode','user',NULL)",
                [format!("older-{n}")],
            ).unwrap();
        }
        let index = CodexIndex::open(&path).unwrap();
        let first_page = index.page(&CodexQuery::default()).unwrap();
        assert_eq!(first_page.len(), CODEX_PAGE_SIZE + 1);
        assert_eq!((&*first_page[0].id, &*first_page[0].title), ("a", "Native title"));
        let next = index.page(&CodexQuery { offset:CODEX_PAGE_SIZE as i64, ..Default::default() }).unwrap();
        assert_eq!(next.len(), 1);
        assert_ne!(next[0].id, first_page[CODEX_PAGE_SIZE - 1].id);
        let search = |scope, search: &str| index.page(&CodexQuery { scope, search:search.into(), ..Default::default() }).unwrap();
        assert_eq!(search(CodexScope::Desktop, "native").len(), 1);
        assert!(search(CodexScope::Desktop, "Terminal").is_empty());
        assert_eq!(search(CodexScope::Local, "Terminal")[0].id, "c");
        assert_eq!(search(CodexScope::Archived, "")[0].id, "e");
        drop(index);
        drop(connection);
        std::fs::remove_file(path).unwrap();
    }
}
