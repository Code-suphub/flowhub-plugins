//! Explicit recovery and opt-in monitored recovery share the same identity checks.
use super::*;
use std::{thread, time::Instant};

static JOBS: OnceLock<Mutex<HashMap<String,Value>>> = OnceLock::new();
fn jobs()->&'static Mutex<HashMap<String,Value>> {JOBS.get_or_init(Default::default)}
pub(super) fn status(id:&str)->Result<Value,String> {
    Ok(jobs().lock().map_err(|_|"恢复状态不可用")?.get(id).cloned().unwrap_or(json!({"status":"idle"})))
}
fn update(id:&str,patch:Value) {
    if let Ok(mut jobs)=jobs().lock(){if let Some(job)=jobs.get_mut(id){
        if patch["stage"].is_string()&&patch["stage"]!=job["stage"] {
            if let Some(history)=job["history"].as_array_mut(){history.push(json!({"stage":patch["stage"],"time":crate::now()}));}
        }
        if let Some(patch)=patch.as_object(){for(k,v)in patch{job[k]=v.clone();}}
        job["updatedAt"]=json!(crate::now());
    }}
}
fn binding(p:&Phone)->Result<&RecoveryBinding,String> {
    let b=p.adb_recovery.as_ref().ok_or("该手机尚未绑定已配对的 ADB 设备")?;
    let path=std::env::var_os("FLOWHUB_TOOLKIT_ADB_CONFIG").map(PathBuf::from)
        .or_else(||std::env::var_os("HOME").map(PathBuf::from).map(|h|h.join(".config/toolkit/adb-devices.json"))).ok_or("找不到 ADB 设备配置")?;
    let data:Value=crate::local_preferences::read(path.parent().ok_or("ADB 配置路径无效")?,path.file_name().and_then(|s|s.to_str()).ok_or("ADB 配置路径无效")?,256*1024)
        .map_err(|_|"ADB 设备配置无法读取")?.ok_or("ADB 设备配置不存在")?;
    validated_endpoint(&data,b)?;
    Ok(b)
}
fn validated_endpoint<'a>(data:&'a Value,b:&RecoveryBinding)->Result<&'a str,String>{
    let device=&data["devices"][&b.alias];
    if data["version"]!=1 || device["identity"]!=b.identity || !device["host"].is_null() {
        return Err("ADB 绑定身份或执行位置已变化，未进行恢复".into());
    }
    let endpoint=device["serial"].as_str().ok_or("ADB 设备入口无效")?;
    if !endpoint.starts_with("127.0.0.1:")||endpoint.parse::<std::net::SocketAddr>().is_err(){return Err("一键恢复仅接受已登记的本机稳定转发入口".into());}
    Ok(endpoint)
}
pub(super) fn start(p:Phone)->Result<Value,String> {start_inner(p,false)}
pub(super) fn start_automatic(p:Phone)->Result<Value,String> {
    let enabled={let _guard=CONFIG.lock().map_err(|_|"配对配置忙")?;read()?.phones.iter().any(|v|v.id==p.id&&v.auto_recovery)};
    if !enabled{return Err("自动恢复已关闭".into());}
    start_inner(p,true)
}
enum Outcome {Complete,Deferred(String)}

enum AdbAttempt {
    Verified,
    Unavailable(String),
}

fn start_inner(p:Phone,automatic:bool)->Result<Value,String> {
    binding(&p)?;
    let initial=json!({"status":"running","trigger":if automatic{"automatic"}else{"manual"},"stage":"connecting-phone","startedAt":crate::now(),"updatedAt":crate::now(),"history":[]});
    {let mut jobs=jobs().lock().map_err(|_|"恢复状态不可用")?;
        if let Some(old)=jobs.get(&p.id).filter(|v|v["status"]=="running"){return Ok(old.clone());}
        if jobs.len()>=32 {jobs.retain(|_,v|v["status"]=="running");}
        jobs.insert(p.id.clone(),initial.clone());
    }
    thread::spawn(move||{
        let result=run(&p,automatic);
        match result {
            Ok(Outcome::Complete)=>update(&p.id,json!({"status":"success","stage":"ready","identityVerified":true,"finishedAt":crate::now()})),
            Ok(Outcome::Deferred(reason))=>update(&p.id,json!({"status":"deferred","reason":reason,"finishedAt":crate::now()})),
            Err(error)=>update(&p.id,json!({"status":"failed","error":error,"finishedAt":crate::now()})),
        }
    });
    Ok(initial)
}
fn select_recovery_route(p:&Phone,s:&mut Live)->Result<usize,String> {
    let relay=p.routes.len();
    if p.relay.is_some(){match rpc(p,relay,"health",json!({})){
        Ok(health) if health["deviceId"]==p.id=>{s.route=Some(relay);s.health=health;},
        _=>choose(p,s)?,
    }}else{choose(p,s)?;}
    s.route.ok_or("Phone Bridge 线路不可用".into())
}

fn fresh_guardian_port(health: &Value, now: u64) -> Option<u64> {
    let guardian = &health["localGuardian"];
    if guardian["enabled"] != true
        || guardian["wifiAvailable"] != true
        || guardian["wirelessEnabled"] != true
        || guardian["wirelessReason"] != "ready"
    {
        return None;
    }
    let checked = guardian["checkedAt"].as_u64()?;
    let observed = guardian["portObservedAt"].as_u64()?;
    let port_age = checked.checked_sub(observed)?.saturating_add(now.saturating_sub(checked));
    if checked.abs_diff(now) > 30_000 || port_age >= 60_000 {
        return None;
    }
    guardian["connectPort"].as_u64().filter(|port| (32768..=65535).contains(port))
}

pub(super) fn automatic_eligibility(p:&Phone)->Result<Value,String> {
    binding(p)?;let shared=live(&p.id)?;let mut s=shared.try_lock().map_err(|_|"手机会话忙")?;
    if s.session.is_some(){return Ok(json!({"allowed":false,"reason":"viewing"}));}
    let route=select_recovery_route(p,&mut s)?;
    if s.health["automaticRecoverySupported"]!=true{return Ok(json!({"allowed":false,"reason":"upgrade-required"}));}
    if fresh_guardian_port(&s.health, crate::now()).is_some() {
        return Ok(json!({"allowed":true}));
    }
    rpc(p,route,"recovery.eligibility",json!({}))
}
// A direct route cannot deliver the recovery receipt if its own tunnel is restarted.
fn should_restart_easy_tier(
    via_relay: bool,
    health: &Value,
    endpoint: &str,
    identity: &str,
    probe: impl FnOnce() -> Option<Value>,
) -> bool {
    via_relay && health["easyTierRestartSupported"] == true && probe().is_some_and(|receipt| {
        receipt["routeMissing"] == true && receipt["endpoint"] == endpoint && receipt["identity"] == identity
    })
}

fn run(p:&Phone,automatic:bool)->Result<Outcome,String> {
    let binding=binding(p)?;
    let endpoint=binding_check(p)?;
    let shared=live(&p.id)?;let mut s=shared.lock().map_err(|_|"手机会话不可用")?;
    // Prefer outbound relay so a failed private network does not prevent its own repair.
    if automatic && s.session.is_some(){return Ok(Outcome::Deferred("viewing".into()));}
    let route=select_recovery_route(p,&mut s)?;
    if s.health["adbRecoverySupported"]!=true{return Err("请先在手机升级支持 ADB 恢复的 Phone Bridge".into());}
    update(&p.id,json!({"phoneRoute":if route<p.routes.len(){p.routes[route].label.as_str()}else{"腾讯上海中转"}}));
    if let Some(port) = fresh_guardian_port(&s.health, crate::now()) {
        update(&p.id, json!({"wirelessPort":port,"portSource":"local-guardian"}));
        match connect_adb(p, &endpoint, &binding.identity, port)? {
            AdbAttempt::Verified => {
                update(&p.id, json!({"wirelessChanged":false,"easyTierRestartRequested":false}));
                return Ok(Outcome::Complete);
            }
            AdbAttempt::Unavailable(error) => {
                update(&p.id, json!({"stage":"connecting-phone","backgroundReconnectError":error}));
            }
        }
    }
    ensure_endpoint(p, &endpoint)?;
    let (python, helper) = helper(p)?;
    let restart_easy_tier = should_restart_easy_tier(
        p.relay.is_some() && route == p.routes.len(), &s.health, &endpoint, &binding.identity,
        || {
            let raw = run_helper(&python, &[&helper, "--phonebridge-route", "--expected-identity", &binding.identity]).ok()?;
            serde_json::from_slice(&raw).ok()
        },
    );
    ensure_endpoint(p, &endpoint)?;
    update(&p.id, json!({"easyTierRestartRequested":restart_easy_tier}));
    if let Some(session)=s.session.take(){let _=rpc(p,route,"viewer.stop",json!({"session":session}));}
    // Phone Bridge rechecks automatic eligibility before interacting with the phone UI.
    let started=rpc(p,route,"recovery.start",json!({"expectedIdentity":binding.identity,"automatic":automatic,"restartEasyTier":restart_easy_tier}))?;
    if started["status"]=="deferred" {return Ok(Outcome::Deferred(started["reason"].as_str().unwrap_or("phone-busy").into()));}
    let job_id=started["jobId"].as_str().ok_or("手机未返回恢复任务标识")?.to_string();
    let deadline=Instant::now()+Duration::from_secs(70);
    let port=loop {
        if Instant::now()>deadline{return Err("手机端恢复超时，请查看当前投屏页面".into());}
        thread::sleep(Duration::from_millis(600));
        let result=match rpc(p,route,"recovery.status",json!({})) {
            Ok(result)=>result,
            Err(error)=>{
                // Status is read-only. Never replay recovery.start after a lost receipt.
                update(&p.id,json!({"statusReadError":error}));
                continue;
            }
        };
        if result["jobId"]!=job_id{return Err("手机恢复任务已变化，未继续连接".into());}
        update(&p.id,json!({"stage":result["stage"],"phoneHistory":result["history"],"easyTierStarted":result["easyTierStarted"],"wirelessWasEnabled":result["wirelessWasEnabled"],"wirelessChanged":result["wirelessChanged"],"portSource":result["portSource"],"recognition":result["recognition"]}));
        if result["easyTierRestarted"] == true {
            update(&p.id, json!({"easyTierRestarted":true}));
        }
        if result["status"]=="failed"{return Err(result["error"].as_str().unwrap_or("手机恢复失败").chars().take(160).collect());}
        if result["status"]=="ready" {
            if result["wirelessEnabled"]!=true||!result["connectPort"].as_u64().is_some_and(|p|(1024..=65535).contains(&p)){return Err("手机没有返回有效连接端口".into());}
            update(&p.id,json!({"wirelessPort":result["connectPort"]}));break result["connectPort"].as_u64().ok_or("连接端口缺失")?;
        }
    };
    match connect_adb(p, &endpoint, &binding.identity, port)? {
        AdbAttempt::Verified => Ok(Outcome::Complete),
        AdbAttempt::Unavailable(error) => Err(error),
    }
}

fn ensure_endpoint(p: &Phone, endpoint: &str) -> Result<(), String> {
    if binding_check(p)? != endpoint {
        return Err("ADB 绑定入口已变化，已停止恢复".into());
    }
    Ok(())
}

fn connect_adb(p: &Phone, endpoint: &str, identity: &str, port: u64) -> Result<AdbAttempt, String> {
    let (python, helper) = helper(p)?;
    ensure_endpoint(p, endpoint)?;
    update(&p.id, json!({"stage":"connecting-adb"}));
    let raw = run_helper(&python, &[&helper, "--phonebridge-port", &port.to_string(), "--expected-identity", identity])?;
    ensure_endpoint(p, endpoint)?;
    if let Some(error) = helper_unavailability(&raw, endpoint, port)? {
        return Ok(AdbAttempt::Unavailable(error));
    }

    update(&p.id, json!({"stage":"verifying-adb"}));
    let adb = crate::adb::find().ok_or("本机未找到 ADB")?;
    let observed = crate::read_system_query(
        adb.to_str().ok_or("ADB 路径无效")?,
        &["-s", endpoint, "shell", "getprop", "ro.serialno"],
        Duration::from_secs(5),
        256,
    ).map_err(|_| "ADB 尚未返回手机身份，未报告恢复成功".to_string())?;
    if String::from_utf8_lossy(&observed).trim() != identity {
        return Err("ADB 返回的手机身份不符，已停止".into());
    }
    ensure_endpoint(p, endpoint)?;
    Ok(AdbAttempt::Verified)
}

fn helper_unavailability(raw: &[u8], endpoint: &str, port: u64) -> Result<Option<String>, String> {
    let receipt: Value = serde_json::from_slice(raw).map_err(|_| "电脑恢复助手回执无效")?;
    if receipt["ready"] == true && receipt["identityVerified"] == true {
        return if receipt["tlsPort"] == port && receipt["endpoint"] == endpoint {
            Ok(None)
        } else {
            Err("恢复助手回执与当前连接不匹配".into())
        };
    }

    let error = receipt["error"].as_str().unwrap_or("恢复助手尚未确认已配对手机身份");
    // Existing K80 helpers report transport failure and identity failure as separate
    // messages. Only these two explicit transport failures permit UI recovery.
    if receipt["ready"] == false
        && receipt["identityVerified"].is_null()
        && receipt["endpoint"].is_null()
        && receipt["tlsPort"].is_null()
    {
        match error {
            "K80 ADB connection timed out after target-only reconnect" => return Ok(Some("ADB 后台重连超时".into())),
            "K80 TLS ADB connection is unavailable" => return Ok(Some("ADB 后台连接不可用".into())),
            _ => {}
        }
    }
    Err(error.chars().filter(|character| !character.is_control()).take(180).collect())
}
fn run_helper(program:&str,args:&[&str])->Result<Vec<u8>,String>{
    use std::process::{Command,Stdio};
    let mut child=Command::new(program).args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(|_|"电脑端恢复助手未能启动")?;
    let out=child.stdout.take().ok_or("无法读取恢复助手回执")?;
    let reader=thread::spawn(move||{let mut bytes=Vec::new();let _=out.take(16385).read_to_end(&mut bytes);bytes});
    let started=Instant::now();
    let timed_out=loop{match child.try_wait(){Ok(Some(_))=>break false,Ok(None) if started.elapsed()<Duration::from_secs(40)=>thread::sleep(Duration::from_millis(60)),_=>{let _=child.kill();let _=child.wait();break true;}}};
    let bytes=reader.join().map_err(|_|"恢复助手回执读取失败")?;
    if timed_out{return Err("电脑端恢复助手超时；未报告连接成功".into());}
    if bytes.len()>16384{return Err("恢复助手回执超过限制".into());}
    Ok(bytes)
}
pub(super) fn helper(p:&Phone)->Result<(String,String),String>{
    use std::os::unix::fs::{MetadataExt,PermissionsExt};
    let b=binding(p)?;
    let path=std::env::var_os("FLOWHUB_TOOLKIT_ADB_CONFIG").map(PathBuf::from).or_else(||std::env::var_os("HOME").map(PathBuf::from).map(|h|h.join(".config/toolkit/adb-devices.json"))).ok_or("ADB 配置不可用")?;
    let data:Value=crate::local_preferences::read(path.parent().ok_or("ADB 配置路径无效")?,path.file_name().and_then(|s|s.to_str()).ok_or("ADB 配置路径无效")?,256*1024).map_err(|_|"ADB 配置无法读取")?.ok_or("ADB 配置缺失")?;
    let recovery=&data["devices"][&b.alias]["recovery"];
    if recovery["type"]!="local-helper-v1"{return Err("尚未登记支持 Phone Bridge 的恢复助手".into());}
    let python=recovery["python"].as_str().ok_or("恢复助手 Python 缺失")?;
    let helper=recovery["helper"].as_str().ok_or("恢复助手缺失")?;
    for file in [python,helper]{let path=std::path::Path::new(file);let info=path.metadata().map_err(|_|"恢复助手文件不可用")?;
        if !path.is_absolute()||!info.is_file()||info.permissions().mode()&0o022!=0||!(info.uid()==0||info.uid()==unsafe{libc::geteuid()}){return Err("恢复助手文件权限不安全".into());}}
    Ok((python.into(),helper.into()))
}
pub(super) fn binding_check(p:&Phone)->Result<String,String>{
    let b=binding(p)?;
    let path=std::env::var_os("FLOWHUB_TOOLKIT_ADB_CONFIG").map(PathBuf::from).or_else(||std::env::var_os("HOME").map(PathBuf::from).map(|h|h.join(".config/toolkit/adb-devices.json"))).ok_or("找不到 ADB 配置")?;
    let data:Value=crate::local_preferences::read(path.parent().ok_or("ADB 配置路径无效")?,path.file_name().and_then(|v|v.to_str()).ok_or("ADB 配置路径无效")?,256*1024).map_err(|_|"ADB 配置无法读取")?.ok_or("ADB 配置不存在")?;
    Ok(validated_endpoint(&data,b)?.into())
}

#[cfg(test)] mod tests {
    use super::*;
    #[test]
    fn tunnel_restart_requires_supported_relay_and_bound_missing_route() {
        let health = json!({"easyTierRestartSupported":true});
        let endpoint = "127.0.0.1:17354";
        let identity = "paired-device";
        let missing = json!({"routeMissing":true,"endpoint":endpoint,"identity":identity});
        let check = |probe| should_restart_easy_tier(true, &health, endpoint, identity, || probe);
        assert!(check(Some(missing.clone())));
        assert!(!check(None));
        for (field, value) in [
            ("routeMissing", json!(false)), ("routeMissing", Value::Null),
            ("identity", json!("another-device")), ("endpoint", json!("127.0.0.1:17355")),
        ] {
            let mut reply = missing.clone();
            reply[field] = value;
            assert!(!check(Some(reply)), "{field}");
        }
        assert!(!should_restart_easy_tier(false, &health, endpoint, identity, || panic!("direct route")));
        assert!(!should_restart_easy_tier(true, &Value::Null, endpoint, identity, || panic!("unsupported phone")));
    }

    #[test]
    fn guardian_port_requires_a_fresh_listening_report() {
        let now = 100_000;
        let health = json!({"localGuardian":{
            "enabled":true,"wifiAvailable":true,"wirelessEnabled":true,"wirelessReason":"ready",
            "connectPort":34239,"checkedAt":now-5_000,"portObservedAt":now-15_000
        }});
        assert_eq!(fresh_guardian_port(&health, now), Some(34239));
        for (field, value) in [
            ("enabled", json!(false)),
            ("wifiAvailable", json!(false)),
            ("wirelessEnabled", json!(false)),
            ("wirelessReason", json!("waiting-adb-port")),
            ("connectPort", json!(5555)),
            ("checkedAt", json!(now-31_000)),
            ("checkedAt", json!(now+31_000)),
            ("portObservedAt", json!(now-60_000)),
            ("portObservedAt", json!(now+1)),
        ] {
            let mut rejected = health.clone();
            rejected["localGuardian"][field] = value;
            assert_eq!(fresh_guardian_port(&rejected, now), None, "{field}");
        }
        assert_eq!(fresh_guardian_port(&Value::Null, now), None);
    }

    #[test]
    fn only_explicit_transport_failures_allow_fallback() {
        let receipt = |value: Value| helper_unavailability(value.to_string().as_bytes(), "127.0.0.1:17354", 34239);
        let timeout = "K80 ADB connection timed out after target-only reconnect";
        assert_eq!(receipt(json!({"ready":false,"error":timeout})), Ok(Some("ADB 后台重连超时".into())));
        assert_eq!(
            receipt(json!({"ready":false,"error":"K80 TLS ADB connection is unavailable"})),
            Ok(Some("ADB 后台连接不可用".into()))
        );
        assert!(receipt(json!({"ready":false,"error":"K80 TLS ADB needs authorization"})).is_err());
        assert!(receipt(json!({"ready":false,"error":"Phone Bridge recovery profile identity mismatch"})).is_err());
        assert!(receipt(json!({"ready":false,"identityVerified":false,"error":timeout})).is_err());
        assert!(receipt(json!({"ready":false,"endpoint":"127.0.0.1:17355","error":timeout})).is_err());
        assert!(helper_unavailability(b"invalid", "127.0.0.1:17354", 34239).is_err());
    }

    #[test]
    fn ready_receipt_must_match_the_requested_port_and_endpoint() {
        let endpoint = "127.0.0.1:17354";
        let port = 34239;
        let receipt = json!({"ready":true,"identityVerified":true,"tlsPort":port,"endpoint":endpoint}).to_string();
        assert_eq!(helper_unavailability(receipt.as_bytes(), endpoint, port), Ok(None));
        assert!(helper_unavailability(receipt.as_bytes(), endpoint, port + 1).is_err());
        assert!(helper_unavailability(receipt.as_bytes(), "127.0.0.1:17355", port).is_err());
    }

    #[test] fn recovery_refuses_other_identity_remote_host_and_changed_endpoint(){
        let b=RecoveryBinding{alias:"phone".into(),identity:"serial-one".into()};
        let mut d=json!({"version":1,"devices":{"phone":{"identity":"serial-one","serial":"127.0.0.1:17354"}}});
        assert_eq!(validated_endpoint(&d,&b).unwrap(),"127.0.0.1:17354");
        d["devices"]["phone"]["identity"]=json!("serial-two");assert!(validated_endpoint(&d,&b).is_err());
        d["devices"]["phone"]["identity"]=json!("serial-one");d["devices"]["phone"]["host"]=json!("another-mac");assert!(validated_endpoint(&d,&b).is_err());
        d["devices"]["phone"]["host"]=Value::Null;d["devices"]["phone"]["serial"]=json!("100.64.0.1:5555");assert!(validated_endpoint(&d,&b).is_err());
    }
}
