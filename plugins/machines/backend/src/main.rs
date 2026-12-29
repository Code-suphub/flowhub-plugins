mod machines;
mod cli;
mod traffic;
mod ssh;
mod monitoring;
mod data;
use std::{path::PathBuf, sync::Arc};
use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt};
#[derive(Clone)]
pub(crate) struct Context { runtime: Arc<machines::Runtime>, gate:Arc<tokio::sync::RwLock<()>>, backup:Arc<crate::data::backup::Manager> }

async fn choose_path(folder: bool) -> Result<Option<PathBuf>, String> {
    let script = if folder { "POSIX path of (choose folder)" } else { "POSIX path of (choose file)" };
    let output = tokio::process::Command::new("/usr/bin/osascript").args(["-e",script]).output().await.map_err(|e| e.to_string())?;
    if !output.status.success() { return Ok(None); }
    Ok(Some(PathBuf::from(String::from_utf8_lossy(&output.stdout).trim())))
}
async fn dispatch(ctx: Context, request: &Value) -> Result<Value, String> {
    if request["method"]=="backup_api" {
        let _guard=ctx.gate.write().await;
        ctx.runtime.backup_ready()?;
        return ctx.backup.api(&request["params"]).await;
    }
    let exclusive=if request["method"]=="machines_api" && ["sharedConfig","networkSave"].contains(&request["params"]["action"].as_str().unwrap_or("")) {
        Some((request["params"]["action"].as_str().unwrap(),request["params"]["payload"].clone()))
    }else if request["method"]=="widget_api" && request["params"]["action"]=="machineSettings" && request["params"]["request"]["action"]=="networkSave" {
        Some(("networkSave",request["params"]["request"]["payload"].clone()))
    }else{None};
    if let Some((action,payload))=exclusive {
        let _guard=ctx.gate.write().await;
        if ctx.backup.pending_restore(){return Err("请先重新加载插件完成恢复".into());}
        return machines::machines_api(ctx.clone(),action.into(),payload).await;
    }
    let _guard=ctx.gate.read().await;
    if ctx.backup.pending_restore(){return Err("恢复已准备好，请在插件市场重新加载机器插件".into());}
    let p = &request["params"];
    let text = |key: &str| p[key].as_str().unwrap_or("").to_owned();
    match request["method"].as_str().unwrap_or("") {
        "widget_api" => match p["action"].as_str() {
            Some("detail") => {
                let row = p["row"].as_str().ok_or("请选择机器")?.to_owned();
                tokio::task::spawn_blocking(move || ctx.runtime.widget_detail(&row)).await.map_err(|error|error.to_string())?
            },
            Some("commandState") => {
                let row = p["row"].as_str().ok_or("请选择机器")?.to_owned();
                tokio::task::spawn_blocking(move || ctx.runtime.widget_command_state(&row)).await.map_err(|error|error.to_string())?
            },
            Some("runCommand") => {
                let host_id = p["hostId"].as_str().filter(|s| !s.is_empty()).ok_or("请选择目标机器")?.to_owned();
                let expected_alias = p["expectedAlias"].as_str().filter(|s| !s.is_empty()).ok_or("缺少目标机器别名")?.to_owned();
                let id = p["id"].as_str().filter(|s| !s.is_empty()).ok_or("缺少任务标识")?.to_owned();
                let command = p["command"].as_str().filter(|s| !s.trim().is_empty()).ok_or("请输入要执行的命令")?.to_owned();
                let expected_revision = p["expectedRevision"].as_str().map(str::to_owned);
                machines::machines_run(ctx.clone(), host_id, expected_alias, id, "command".into(), Some(command), expected_revision).await
            },
            Some("machineSettings") => {
                let action=p["request"]["action"].as_str().unwrap_or("");
                if !["state","hosts","sshRead","sshSave","sshProbe","networkRead","networkSave","chooseIdentity","trafficRead","trafficSave","trafficQuery","openZgoCloudPanel"].contains(&action){Err("此页面只支持机器配置操作".into())}
                else {machines::machines_api(ctx.clone(),action.into(),p["request"]["payload"].clone()).await}
            },
            Some("settings") => machines::widget_settings(ctx.clone(),p.clone(),false),
            Some("saveSettings") => machines::widget_settings(ctx.clone(),p.clone(),true),
            Some("history") => machines::machines_api(ctx.clone(),"metricHistory".into(),serde_json::json!({"hostId":p["row"],"metric":p["metric"],"seconds":p["seconds"]})).await,
            _ => Err("不支持的组件操作".into()),
        },
        "machines_api" => machines::machines_api(ctx.clone(),text("action"),p["payload"].clone()).await,
        "machines_run" => machines::machines_run(ctx.clone(),text("hostId"),text("expectedAlias"),text("id"),text("kind"),p["command"].as_str().map(str::to_owned),p["expectedRevision"].as_str().map(str::to_owned)).await,
        "health" => Ok(json!({"protocol":1,"name":"flowhub-machines","version":env!("CARGO_PKG_VERSION")})),
        "status_snapshot" => Ok(ctx.runtime.status_snapshot()),
        "status_history" => machines::machines_api(ctx.clone(),"metricHistory".into(),serde_json::json!({"hostId":p["row"],"metric":p["metric"],"seconds":p["seconds"]})).await,
        _ => Err("未知插件方法".into())
    }
}
#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    if let Some(result)=crate::ssh::connections::askpass(){return result.map_err(Into::into);}
    if std::env::args().nth(1).as_deref()==Some("--cli") {
        return cli::run(&std::env::args().skip(2).collect::<Vec<_>>()).await.map_err(Into::into);
    }
    if std::env::args().nth(1).as_deref()==Some("--terminal") {
        let args:Vec<String>=std::env::args().collect();
        let root=PathBuf::from(args.get(2).ok_or("缺少数据目录")?);
        let alias=args.get(3).ok_or("缺少机器别名")?;
        let config:Value=serde_json::from_slice(&std::fs::read(root.join("state.json"))?)?;
        if config["hosts"].as_array().is_some_and(|hosts|hosts.iter().any(|host|host["alias"].as_str()==Some(alias) && host["readOnly"].as_bool()==Some(true))) {
            return Err("此机器仅允许查询，不允许系统终端".into());
        }
        if let Some(path)=crate::ssh::shared::path(&root) {
            let status=tokio::process::Command::new(crate::ssh::shared::binary()?).args(["console",alias,"--config"]).arg(path).status().await?;
            std::process::exit(status.code().unwrap_or(1));
        }
        let mut process=tokio::process::Command::new("/usr/bin/ssh");
        if let Some(connection)=crate::ssh::connections::load(&root,alias)? {crate::ssh::connections::configure(&mut process,&connection,&root)?;}
        let status=process.args(&args[4..]).args(["-o","StrictHostKeyChecking=ask","--",alias]).status().await?;
        std::process::exit(status.code().unwrap_or(1));
    }
    let root = std::env::var_os("FLOWHUB_PLUGIN_DATA").map(PathBuf::from).ok_or("缺少 FLOWHUB_PLUGIN_DATA")?;
    crate::data::backup::apply_pending(&root)?;
    // Fresh installs use the bundled shared core without requiring a second CLI.
    // Existing installations retain their explicit legacy/shared mode.
    if !root.join("state.json").exists() {
        let config=dirs::home_dir().ok_or("找不到用户目录")?.join(".ssh/mcp-servers.json");
        crate::ssh::shared::call(&config,json!({"action":"init"}))?;
        crate::data::storage::write_json_atomic(&root.join("state.json"),&json!({"sharedConfigFile":config,"interval":60,"monitoring":false,"hosts":[]}))?;
    }

    let ctx = Context { runtime: Arc::new(machines::Runtime::new(root.clone())?),gate:Arc::new(tokio::sync::RwLock::new(())),backup:Arc::new(crate::data::backup::Manager::new(root)) };
    cli::serve(ctx.clone(), &std::env::var_os("FLOWHUB_PLUGIN_DATA").map(PathBuf::from).unwrap()).await?;
    machines::start_monitor(&ctx);
    machines::start_cloud_traffic(&ctx);
    machines::start_netdata(&ctx);
    let out = Arc::new(tokio::sync::Mutex::new(tokio::io::stdout()));
    let mut lines = tokio::io::BufReader::new(tokio::io::stdin()).lines();
    while let Some(line) = lines.next_line().await? {
        if line.len() > 1024*1024 { return Err("请求过大".into()); }
        let request: Value = serde_json::from_str(&line)?;
        let ctx = ctx.clone(); let out = out.clone();
        tokio::spawn(async move {
            let result = dispatch(ctx,&request).await;
            let response = match result { Ok(value) => json!({"id":request["id"],"result":value}), Err(error) => json!({"id":request["id"],"error":error}) };
            let bytes = format!("{response}\n");
            let mut out = out.lock().await;
            let _ = out.write_all(bytes.as_bytes()).await; let _ = out.flush().await;
        });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn widget_command_endpoints_validate_inputs_and_return_scoped_state() {
        let root = std::env::temp_dir().join(format!("flowhub-widget-cmd-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let ctx = Context {
            runtime: Arc::new(machines::Runtime::new(root.clone()).unwrap()),
            gate: Arc::new(tokio::sync::RwLock::new(())),
            backup: Arc::new(crate::data::backup::Manager::new(root.clone())),
        };
        assert!(dispatch(ctx.clone(), &json!({"method":"widget_api","params":{"action":"commandState"}})).await.is_err());
        assert!(dispatch(ctx.clone(), &json!({"method":"widget_api","params":{"action":"runCommand","hostId":"h1"}})).await.is_err());
        assert!(dispatch(ctx.clone(), &json!({"method":"widget_api","params":{"action":"commandState","row":"missing"}})).await.is_err());
        let _ = std::fs::remove_dir_all(&root);
    }
}
