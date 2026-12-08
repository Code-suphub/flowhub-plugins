//! Local CLI talks to the running plugin; it never opens a second data writer.
use crate::Context;
use serde_json::{json, Value};
use std::path::Path;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt};

pub async fn request(ctx: Context, value: Value) -> Result<Value, String> {
    let state = crate::machines::machines_api(ctx.clone(), "state".into(), json!({})).await?;
    let hosts = state["config"]["hosts"].as_array().ok_or("机器清单不可用")?;
    let action = value["action"].as_str().unwrap_or("");
    if action == "list" {
        return Ok(Value::Array(hosts.iter().map(|h| json!({"id":h["id"],"alias":h["alias"],"name":h["name"],"group":h["group"],"readOnly":h["readOnly"],"connectionType":if h["bastion"].is_object(){"bastion"}else{"ssh"}})).collect()));
    }
    if action == "status" { return Ok(ctx.runtime.status_snapshot()); }
    if action=="monitor" {return crate::machines::machines_api(ctx,"monitor".into(),json!({"enabled":value["target"]=="on","interval":state["config"]["interval"].as_u64().filter(|v|*v>=30).unwrap_or(60)})).await;}
    if action=="sessions" {return crate::machines::machines_api(ctx,"sharedSessions".into(),json!({})).await;}
    if action=="shared-config" {return crate::machines::machines_api(ctx,"sharedConfig".into(),json!({"path":value["target"]})).await;}

    if !["detail", "collect", "query", "exec", "traffic-read", "traffic-query", "traffic-refresh-session", "traffic-source-cloud", "traffic-source-ssh", "traffic-cycle-start"].contains(&action) { return Err("支持 list、status、detail、collect、query、exec、traffic-read、traffic-query、traffic-refresh-session、traffic-source-cloud、traffic-source-ssh、traffic-cycle-start".into()); }
    let target = value["target"].as_str().ok_or("缺少机器 ID 或别名")?;
    let matched: Vec<_> = hosts.iter().filter(|h| h["id"].as_str()==Some(target) || h["alias"].as_str()==Some(target)).collect();
    if matched.len()!=1 { return Err("机器不存在或别名不唯一，请使用机器 ID".into()); }
    let host = matched[0];
    if action == "detail" { return ctx.runtime.widget_detail(host["id"].as_str().ok_or("机器 ID 无效")?); }
    if action == "traffic-read" || action == "traffic-query" {
        return crate::machines::machines_api(ctx,if action=="traffic-read"{"trafficRead"}else{"trafficQuery"}.into(),json!({"hostId":host["id"]})).await;
    }
    if action == "traffic-source-cloud" {
        return crate::machines::machines_api(ctx,"trafficRestoreCloud".into(),json!({"hostId":host["id"]})).await;
    }
    if action == "traffic-refresh-session" {
        let current=crate::machines::machines_api(ctx.clone(),"trafficRead".into(),json!({"hostId":host["id"]})).await?;
        if current["provider"]!="zgocloudCookie" {return Err("仅支持刷新已配置的 ZgoCloud Session Cookie 来源".into());}
        let credentials=value["credentials"].as_object().ok_or("请通过 stdin 提供 Cookie 和 XSRF Token")?;
        if credentials.len()!=2 || ["cookie","xsrfToken"].iter().any(|key|!credentials.get(*key).and_then(Value::as_str).is_some_and(|s|!s.trim().is_empty())) {
            return Err("认证 JSON 只接受非空 cookie 和 xsrfToken".into());
        }
        return crate::machines::machines_api(ctx,"trafficSave".into(),json!({
            "hostId":host["id"],"provider":current["provider"],"serverId":current["serverId"],"limitGB":current["limitGB"],
            "cookie":credentials["cookie"],"xsrfToken":credentials["xsrfToken"]
        })).await;
    }
    if action == "traffic-source-ssh" {
        let host_id=host["id"].as_str().ok_or("机器 ID 无效")?;
        let current=crate::machines::machines_api(ctx.clone(),"trafficRead".into(),json!({"hostId":host_id})).await?;
        return crate::machines::machines_api(ctx,"trafficSave".into(),json!({
            "hostId":host_id,"provider":"localSsh",
            "limitGB":current["limitGB"].as_str().unwrap_or(""),
            "cycleStart":current["cycleStart"].as_str().unwrap_or("")
        })).await;
    }
    if action == "traffic-cycle-start" {
        let host_id=host["id"].as_str().ok_or("机器 ID 无效")?;
        let current=crate::machines::machines_api(ctx.clone(),"trafficRead".into(),json!({"hostId":host_id})).await?;
        if current["provider"]!="localSsh" { return Err("仅支持修改已启用 SSH 网卡计数器的机器".into()); }
        let cycle=value["command"].as_str().ok_or("缺少北京时间月周期起点")?;
        crate::traffic::local_traffic::validate_cycle_start(cycle)?;
        return crate::machines::machines_api(ctx,"trafficSave".into(),json!({
            "hostId":host_id,"provider":"localSsh",
            "limitGB":current["limitGB"].as_str().unwrap_or(""),"cycleStart":cycle
        })).await;
    }
    let command = value["command"].as_str().unwrap_or("");
    if action == "query" && !crate::machines::query_allowed(command) { return Err("查询仅支持 uptime、hostname、uname -a、df -h /、free -m".into()); }
    let mut bytes=[0u8;16];
    ring::rand::SecureRandom::fill(&ring::rand::SystemRandom::new(),&mut bytes).map_err(|_|"无法生成任务 ID")?;
    let id=bytes.iter().map(|b|format!("{b:02x}")).collect();
    crate::machines::machines_run(ctx,host["id"].as_str().unwrap().into(),host["alias"].as_str().unwrap().into(),id,
        if action=="collect"{"collect"}else{"command"}.into(),Some(command.into()), state["targetRevisions"][host["id"].as_str().unwrap()].as_str().map(str::to_owned)).await
}

pub async fn serve(ctx: Context, root: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    let path=root.join("cli.sock");
    if path.exists() {
        if tokio::net::UnixStream::connect(&path).await.is_ok(){return Err("机器插件 CLI 已由另一个进程提供".into());}
        std::fs::remove_file(&path).map_err(|e|e.to_string())?;
    }
    let listener=tokio::net::UnixListener::bind(&path).map_err(|e|e.to_string())?;
    std::fs::set_permissions(&path,std::fs::Permissions::from_mode(0o600)).map_err(|e|e.to_string())?;
    tokio::spawn(async move {
        let slots=std::sync::Arc::new(tokio::sync::Semaphore::new(8));
        while let Ok((stream,_))=listener.accept().await {
            let Ok(permit)=slots.clone().try_acquire_owned() else {continue;};
            let ctx=ctx.clone();
            tokio::spawn(async move {
                let _permit=permit;
                let mut reader=tokio::io::BufReader::new(stream);
                let mut line=String::new();
                let read=tokio::time::timeout(std::time::Duration::from_secs(5), (&mut reader).take(16385).read_line(&mut line)).await;
                let result=match read {
                    Ok(Ok(_)) if line.len()<=16384 => match serde_json::from_str::<Value>(&line) {
                        Ok(value)=>{
                            if value["action"]=="shared-config" {
                                let _guard=ctx.gate.write().await;
                                if ctx.backup.pending_restore(){Err("请先重新加载插件完成恢复".into())}else{request(ctx.clone(),value).await}
                            }else{let _guard=ctx.gate.read().await; if ctx.backup.pending_restore(){Err("请先重新加载插件完成恢复".into())}else{request(ctx.clone(),value).await}}
                        },
                        Err(_)=>Err("无效 JSON 请求".into())
                    },
                    _=>Err("请求超时或超过 16 KiB".into())
                };
                let response=match result {Ok(v)=>json!({"result":v}),Err(e)=>json!({"error":e})};
                let _=reader.get_mut().write_all(format!("{response}\n").as_bytes()).await;
            });
        }
    });
    Ok(())
}

pub async fn run(args: &[String]) -> Result<(), String> {
    if args.is_empty() || args[0]=="--help" {
        println!("flowhub-machines --cli detail <机器ID或别名>\n只读返回连接地址、端口、最近采集状态和错误，不返回凭证。");
        println!("flowhub-machines --cli traffic-refresh-session <机器ID或别名> --stdin\n仅刷新已配置的 ZgoCloud 会话；stdin JSON 只接受 cookie、xsrfToken，不修改实例或额度，不输出凭证。");
        println!("flowhub-machines --cli monitor on|off\nflowhub-machines --cli sessions\nflowhub-machines --cli shared-config [绝对路径]\nflowhub-machines --cli list|status\nflowhub-machines --cli collect <机器ID或别名>\nflowhub-machines --cli query <机器> 'uptime'\nflowhub-machines --cli exec <机器> '命令'\nflowhub-machines --cli traffic-read <机器ID或别名>\nflowhub-machines --cli traffic-query <机器ID或别名>\nflowhub-machines --cli traffic-source-cloud <机器ID或别名>\nflowhub-machines --cli traffic-source-ssh <机器ID或别名>\nflowhub-machines --cli traffic-cycle-start <机器ID或别名> <YYYY-MM-DDTHH:mm:ss>\n连接正在运行的 FlowHub 机器插件，返回 JSON；FLOWHUB_PLUGIN_DATA 可指定数据目录。traffic-read 隐去凭证；traffic-query 查询并刷新缓存；traffic-source-cloud 恢复已保存的服务商配置。周期起点按北京时间解释。");
        return Ok(());
    }
    let root=std::env::var_os("FLOWHUB_PLUGIN_DATA").map(std::path::PathBuf::from).or_else(||dirs::home_dir().map(|h|h.join("Library/Application Support/FlowHub/machines"))).ok_or("找不到插件目录")?;
    let mut value=json!({"action":args[0],"target":args.get(1),"command":args.get(2)});
    if args[0]=="traffic-refresh-session" {
        use std::io::IsTerminal;
        if args.len()!=3 || args[2]!="--stdin" || std::io::stdin().is_terminal(){return Err("用法：traffic-refresh-session <机器> --stdin；认证 JSON 通过管道输入".into());}
        let mut bytes=Vec::new();
        tokio::io::stdin().take(8193).read_to_end(&mut bytes).await.map_err(|_|"无法读取认证输入")?;
        if bytes.len()>8192{return Err("认证输入超过 8 KiB".into());}
        value["credentials"]=serde_json::from_slice(&bytes).map_err(|_|"认证输入不是有效 JSON")?;
    }
    let mut stream=tokio::net::UnixStream::connect(root.join("cli.sock")).await.map_err(|_|"无法连接机器插件，请在 FlowHub 中启用或重新加载插件")?;
    stream.write_all(format!("{value}\n").as_bytes()).await.map_err(|e|e.to_string())?;
    let mut output=String::new();
    tokio::io::BufReader::new(stream).read_line(&mut output).await.map_err(|e|e.to_string())?;
    let response:Value=serde_json::from_str(&output).map_err(|_|"插件返回无效响应")?;
    println!("{response}");
    if response.get("error").is_some() || response["result"]["status"].as_str().is_some_and(|s|s!="success") {return Err("CLI 请求失败，详情见 JSON 输出".into());}
    Ok(())
}
