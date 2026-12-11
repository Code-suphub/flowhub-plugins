// The only app quit by this test is its own disposable AppKit fixture.
import {spawn,execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,copyFileSync,renameSync,realpathSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import assert from 'node:assert/strict';
const root=realpathSync(mkdtempSync('/tmp/flowhub-quit-')),appPath=root+'/FlowHubQuitSmoke.app';
const independent=root+'/independent-sleep',externalPids=new Set(),stoppedJobs=new Set();
const contents=appPath+'/Contents',executable=contents+'/MacOS/Fixture';
let backend,helper,sequence=0;const pending=new Map(),apps=[],fixturePids=new Set();
const bundleId=`local.flowhub.quit-smoke.${process.pid}`;
function rpc(method,params={}){return new Promise((resolve,reject)=>{
  const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('RPC timeout'));},20000);
  pending.set(id,{resolve,reject,timer});backend.stdin.write(JSON.stringify({id,method,params})+'\n');
});}
try{
  mkdirSync(contents+'/MacOS',{recursive:true});mkdirSync(contents+'/Resources');
  writeFileSync(contents+'/Info.plist',`<?xml version="1.0"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${bundleId}</string><key>CFBundleExecutable</key><string>Fixture</string><key>CFBundleName</key><string>FlowHubQuitSmoke</string><key>CFBundlePackageType</key><string>APPL</string></dict></plist>`);
  copyFileSync('/bin/sleep',independent);
  writeFileSync(root+'/main.swift',`import AppKit
let app = NSApplication.shared
app.setActivationPolicy(CommandLine.arguments.contains("--background") ? .prohibited : .regular)
class Delegate: NSObject, NSApplicationDelegate {
  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    if FileManager.default.fileExists(atPath: "${root}/cancel-quit") { return .terminateCancel }
    try? "normal quit".write(toFile: "${root}/quit-received-\\(ProcessInfo.processInfo.processIdentifier)", atomically: true, encoding: .utf8)
    return .terminateNow
  }
}
let external = Process()
external.executableURL = URL(fileURLWithPath: "${independent}")
external.arguments = ["180"]
external.currentDirectoryURL = URL(fileURLWithPath: "${root}")
external.standardOutput = FileHandle.nullDevice
external.standardError = FileHandle.nullDevice
try external.run()
try String(external.processIdentifier).write(toFile: "${root}/job-\\(ProcessInfo.processInfo.processIdentifier)", atomically: true, encoding: .utf8)
let secondJob = Process()
secondJob.executableURL = URL(fileURLWithPath: "${independent}")
secondJob.arguments = ["180"]
secondJob.currentDirectoryURL = URL(fileURLWithPath: "${root}")
secondJob.standardOutput = FileHandle.nullDevice
secondJob.standardError = FileHandle.nullDevice
try secondJob.run()
try String(secondJob.processIdentifier).write(toFile: "${root}/job-second-\\(ProcessInfo.processInfo.processIdentifier)", atomically: true, encoding: .utf8)
let delegate = Delegate()
app.delegate = delegate
app.run()
`);
  execFileSync('/usr/bin/xcrun',['swiftc','-framework','AppKit',root+'/main.swift','-o',executable],{stdio:'pipe'});
  copyFileSync('/bin/sleep',contents+'/Resources/background-helper');
  helper=spawn(contents+'/Resources/background-helper',['180'],{stdio:'ignore'});
  const launch=(background=false)=>{const child=spawn('/usr/bin/open',['-n','-g','-W',appPath,...(background?['--args','--background']:[])],{stdio:'ignore'});apps.push(child);return child;};
  launch();
  backend=spawn(new URL('../bin/flowhub-resource-monitor',import.meta.url).pathname,[],{stdio:['pipe','pipe','inherit']});
  createInterface({input:backend.stdout}).on('line',line=>{
    const result=JSON.parse(line),item=pending.get(result.id);if(!item)return;
    pending.delete(result.id);clearTimeout(item.timer);result.error?item.reject(Error(result.error)):item.resolve(result.result);
  });
  let group,state,snapshot;
  async function read(){
    snapshot=await rpc('refresh');group=snapshot.groups.find(group=>group.appPath===appPath);
    for(const g of snapshot.groups)for(const p of g.processes)if(p.executable.startsWith(root)&&p.executable.endsWith('/Fixture'))fixturePids.add(p.pid);
    for(const g of snapshot.groups)for(const p of g.processes)if(p.executable===independent)externalPids.add(p.pid);
    if(group)state=await rpc('application_state',{groupId:group.id});
  }
  for(let attempt=0;attempt<30;attempt++){
    await read();if(state?.canQuit)break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.ok(state?.canQuit,'disposable GUI app must be recognized: '+JSON.stringify(state));
  const stale=await rpc('quit_preview',{groupId:group.id});
  assert.equal(stale.targets.length,1);
  const originalPid=stale.targets[0].pid;
  const externalPid=Number(readFileSync(root+'/job-'+originalPid,'utf8'));externalPids.add(externalPid);
  // Launch Services can register the GUI before its fixture children appear in
  // the first process enumeration. Wait for a post-startup sample rather than
  // asserting child attribution against that earlier cached snapshot.
  for(let attempt=0;attempt<30;attempt++){
    await read();
    if(snapshot.groups.some(g=>g.processes.some(p=>p.pid===externalPid)))break;
    await new Promise(resolve=>setTimeout(resolve,60));
  }
  assert.ok(!group.processes.some(p=>p.pid===externalPid),'external jobs must not enter application totals or action scopes');
  const independentGroup=snapshot.groups.find(g=>g.processes.some(p=>p.pid===externalPid));
  assert.ok(independentGroup,'fixture child must appear in a post-startup sample');
  assert.equal(independentGroup.appPath,null);assert.equal(independentGroup.origin.appPath,appPath);
  assert.ok(independentGroup.presentation.sources.some(source=>source.appPath===appPath));
  const secondJobPid=Number(readFileSync(root+'/job-second-'+originalPid,'utf8'));externalPids.add(secondJobPid);
  const secondJobInstance=independentGroup.instances.find(instance=>instance.root.pid===secondJobPid);
  assert.ok(secondJobInstance,'same-source jobs must retain separate instances');
  const jobPlan=await rpc('terminate_preview',{groupId:independentGroup.id,instanceId:secondJobInstance.id,force:false});
  assert.deepEqual(jobPlan.targets.map(p=>p.pid),[secondJobPid]);
  const jobResult=await rpc('terminate_confirm',{token:jobPlan.token,confirmed:true});
  assert.equal(jobResult.results[0].sent,true);
  stoppedJobs.add(secondJobPid);
  process.kill(externalPid,0);process.kill(originalPid,0);
  await assert.rejects(rpc('quit_preview',{groupId:independentGroup.id}),/独立任务|应用|界面/);
  const named=group.processes.find(p=>p.pid===originalPid);
  assert.equal(named.name,'Fixture','keep executable basename for search and diagnostics');
  assert.equal(named.displayName,'FlowHubQuitSmoke','read the OS registered name of this exact running PID');
  // Reproduce Chrome: the running vnode moves to a signing clone, while
  // Launch Services still registers the original app/executable URL.
  const cloneRoot=`${root}/X/${bundleId}.code_sign_clone/code_sign_clone.Abc123/FlowHubQuitSmoke.app.bundle`;
  const cloneExe=cloneRoot+'/Contents/MacOS/Fixture';
  mkdirSync(cloneRoot+'/Contents/MacOS',{recursive:true});
  renameSync(executable,cloneExe);copyFileSync(cloneExe,executable);
  launch();launch(true);
  let plan,secondPlan;
  for(let attempt=0;attempt<30;attempt++){
    await read();
    if(state?.instances===2&&group.processes.filter(p=>p.executable.endsWith('/Fixture')).length===3){
      assert.equal(state.canQuit,false,'multiple GUI instances require explicit selection');
      await assert.rejects(rpc('quit_preview',{groupId:group.id}),/多个.*实例/);
      const first=group.instances.find(instance=>instance.root.pid===originalPid);
      const second=group.instances.find(instance=>state.quitInstances.includes(instance.id)&&instance.id!==first.id);
      plan=await rpc('quit_preview',{groupId:group.id,instanceId:first.id});
      secondPlan=await rpc('quit_preview',{groupId:group.id,instanceId:second.id});break;
    }
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.equal(plan?.targets.length,1,'quit preview must contain only the selected GUI instance');
  const ownInstance=group.instances.find(i=>i.root.pid===originalPid);
  const stopPlan=await rpc('terminate_preview',{groupId:group.id,instanceId:ownInstance.id,force:false});
  assert.ok(stopPlan.targets.every(p=>!externalPids.has(p.pid)),'application stop preview must exclude source-only jobs');
  assert.equal(secondPlan.targets.length,1);
  assert.ok(group.processes.some(p=>p.pid===originalPid&&p.executable===cloneExe),'keep real executable while attributing clone');
  assert.equal(plan.appPath,appPath);
  assert.ok(plan.targets.some(p=>p.pid===originalPid));
  const backgroundPid=group.processes.find(p=>p.executable.endsWith('/Fixture')&&![...plan.targets,...secondPlan.targets].some(target=>target.pid===p.pid)).pid;
  await assert.rejects(rpc('quit_confirm',{token:stale.token,confirmed:true}),/实例|身份/);
  for(const target of plan.targets)process.kill(target.pid,0);
  await assert.rejects(rpc('quit_confirm',{token:plan.token}),/确认/);
  await assert.rejects(rpc('quit_confirm',{token:'forged',confirmed:true}),/失效/);
  const result=await rpc('quit_confirm',{token:plan.token,confirmed:true});
  assert.equal(result.requested,true);assert.equal(result.results.length,1);
  process.kill(secondPlan.targets[0].pid,0); // The other GUI instance must remain alive.
  const secondResult=await rpc('quit_confirm',{token:secondPlan.token,confirmed:true});
  assert.equal(secondResult.requested,true);assert.equal(secondResult.results.length,1);
  await Promise.race([Promise.all(apps.slice(0,2).map(child=>child.exitCode===null?once(child,'exit'):Promise.resolve())),new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('fixture did not quit')),5000);timer.unref();})]);
  for(const child of apps.slice(0,2)){assert.equal(child.exitCode,0);assert.equal(child.signalCode,null);}
  for(const target of [...plan.targets,...secondPlan.targets])assert.equal((await import('node:fs')).readFileSync(`${root}/quit-received-${target.pid}`,'utf8'),'normal quit');
  assert.equal(helper.exitCode,null);assert.equal(helper.signalCode,null,'background service must remain running');
  for(const pid of externalPids)if(!stoppedJobs.has(pid))process.kill(pid,0);
  process.kill(backgroundPid,0);
  await assert.rejects(rpc('quit_confirm',{token:plan.token,confirmed:true}),/失效/);
  await read();assert.equal(state.canQuit,false);assert.match(state.message,/无界面|后台模式/);
  process.kill(backgroundPid,'SIGTERM');
  for(let attempt=0;attempt<30;attempt++){await read();if(!group.processes.some(p=>p.pid===backgroundPid))break;await new Promise(resolve=>setTimeout(resolve,100));}
  assert.ok(group.processes.some(p=>p.pid===helper.pid));
  assert.equal(state.canQuit,false);assert.match(state.message,/只剩后台或辅助/);
  const groupId=group.id;
  const helperExited=once(helper,'exit');
  helper.kill('SIGTERM');
  await helperExited;
  await read();
  assert.equal(group,undefined,'fixture group must be absent from the latest sample');
  await assert.rejects(rpc('focus_app',{groupId:'unknown',appPath}),/未找到/);
  assert.equal((await rpc('focus_app',{groupId})).ok,true,'a stopped app can be opened by its observed group ID');
  for(let attempt=0;attempt<30;attempt++){
    await read();
    if(state?.canQuit&&group?.processes.some(p=>p.executable===executable))break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.equal(group?.id,groupId,'the reopened app must reappear in the original group');
  assert.ok(state?.canQuit,'the reopened app must finish launching before preparing a restart');
  const running=group.processes.find(p=>p.executable===executable);
  assert.ok(running);
  const singleRestart=await rpc('restart_preview',{groupId});
  await assert.rejects(rpc('quit_confirm',{token:singleRestart.token,confirmed:true}),/失效/);
  writeFileSync(root+'/cancel-quit','1');
  const cancelled=await rpc('restart_confirm',{token:singleRestart.token,confirmed:true});
  assert.equal(cancelled.reopened,false);
  assert.match(cancelled.restartError,/原实例仍在运行/);
  assert.deepEqual(cancelled.snapshot.groups.find(g=>g.id===groupId).processes.map(p=>p.pid),[running.pid]);
  rmSync(root+'/cancel-quit');

  launch();
  for(let attempt=0;attempt<30;attempt++){
    await read();if(state?.quitInstances.length===2)break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.equal(state.quitInstances.length,2);
  const otherPid=group.processes.find(p=>p.executable===executable&&p.pid!==running.pid).pid;
  const restartTarget=group.instances.find(instance=>instance.root.pid===running.pid);
  await assert.rejects(rpc('restart_preview',{groupId}),/多个.*实例/);
  const restart=await rpc('restart_preview',{groupId,instanceId:restartTarget.id});
  assert.deepEqual(restart.targets.map(target=>target.pid),[running.pid]);
  await assert.rejects(rpc('restart_confirm',{token:restart.token}),/确认/);
  const restarted=await rpc('restart_confirm',{token:restart.token,confirmed:true});
  assert.equal(restarted.reopened,true,JSON.stringify(restarted.restartError));
  assert.ok(restarted.restartTarget?.pid>0&&restarted.restartTarget.pid!==running.pid&&restarted.restartTarget.pid!==otherPid);
  await assert.rejects(rpc('restart_confirm',{token:restart.token,confirmed:true}),/失效/);
  let guiPids;
  for(let attempt=0;attempt<30;attempt++){
    await read();
    guiPids=group.processes.filter(p=>p.executable===executable).map(p=>p.pid);
    if(guiPids.length===2&&!guiPids.includes(running.pid))break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.equal(guiPids.length,2);
  assert.ok(guiPids.includes(otherPid),'the other instance must remain running');
  assert.ok(!guiPids.includes(running.pid),'the original instance must be replaced by a new PID');
  const observed=group.instances.find(instance=>instance.root.pid===restarted.restartTarget.pid);
  assert.equal(observed?.root.started,restarted.restartTarget.started);
  console.log('PASS: guarded normal quit, background and source-only processes preserved, reopening a stopped app, cancelled quit never reopens, and selected-instance restart preserves the other instance');
}finally{
  backend?.stdin.end();for(const item of pending.values())clearTimeout(item.timer);
  for(const child of [...apps,helper])if(child&&child.exitCode===null&&child.signalCode===null)child.kill('SIGTERM');
  for(const entry of readdirSync(root)){
    const job=/^job-(?:second-)?(\d+)$/.exec(entry);
    if(!job)continue;
    fixturePids.add(Number(job[1]));
    externalPids.add(Number(readFileSync(root+'/'+entry,'utf8')));
  }
  for(const pid of fixturePids){try{const path=execFileSync('/bin/ps',['-p',String(pid),'-o','comm='],{encoding:'utf8'}).trim();if(path.startsWith(root)&&path.endsWith('/Fixture'))process.kill(pid,'SIGTERM');}catch{}}
  for(const pid of externalPids){try{if(execFileSync('/bin/ps',['-p',String(pid),'-o','comm='],{encoding:'utf8'}).trim()===independent)process.kill(pid,'SIGTERM');}catch{}}
  rmSync(root,{recursive:true,force:true});
}
