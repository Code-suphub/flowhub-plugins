import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const result=await build({entryPoints:[new URL('../src/service-model.ts',import.meta.url).pathname],bundle:true,write:false,platform:'node',format:'esm'});
const {sameServiceProcess,restartLabel,serviceInScope,filterServices,serviceStatus,canBatchPause,pauseReviewedServices,readLocalServiceProjects}=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
const identity={pid:10,uid:501,started:100,executable:'/Applications/Fixture.app/helper'};
const service={id:'registered',loaded:true,identity,appPath:'/Applications/Fixture.app',restart:'always'};
test('restart evidence requires the exact live PID generation, uid and executable',()=>{
 assert.equal(sameServiceProcess(service,identity),true);
 for(const changed of [{pid:11},{uid:0},{started:101},{executable:'/Applications/Other.app/helper'}])assert.equal(sameServiceProcess(service,{...identity,...changed}),false);
 assert.equal(sameServiceProcess({...service,loaded:false},identity),false);
 assert.equal(sameServiceProcess({...service,identity:null},identity),false);
 assert.equal(restartLabel(service),'会自动重启');assert.equal(restartLabel({...service,restart:'login'}),'登录或开机启动');
});
test('service presentation never expands a selected scope by process name or source application',()=>{
 assert.equal(serviceInScope(service,{ids:['registered']}),true);
 assert.equal(serviceInScope({...service,id:'another',appPath:'/Applications/Other.app'},{ids:['registered'],appPath:service.appPath}),false);
 assert.equal(serviceInScope({...service,loaded:false,identity:null},{appPath:service.appPath}),true,'paused entries remain discoverable without a process');
 assert.equal(serviceInScope(service,{ids:[]}),false);assert.equal(serviceInScope(service),true);
});

test('background service filters combine registration search and current status without widening scope',()=>{
 const running={...service,name:'Fixture Worker',label:'org.example.worker',program:'/opt/Worker',domain:'gui/501'};
 const paused={...running,id:'paused',paused:true};
 const idle={...running,id:'idle',name:'Scheduled Job',identity:null,loaded:false};
 const scoped=[running,paused,idle];
 assert.equal(serviceStatus(paused),'paused','paused state wins even if its PID is still visible');
 assert.deepEqual(filterServices(scoped,'','all'),scoped);
 assert.deepEqual(filterServices(scoped,' WORKER ','running'),[running]);
 assert.deepEqual(filterServices(scoped,'10','paused'),[paused]);
 assert.deepEqual(filterServices(scoped,'scheduled','idle'),[idle]);
 assert.deepEqual(filterServices(scoped,'/OPT/worker','all'),scoped);
 assert.deepEqual(filterServices(scoped,'gui/501','idle'),[idle]);
 assert.deepEqual(filterServices(scoped,'scheduled','paused'),[]);
 assert.deepEqual(filterServices(scoped.filter(row=>serviceInScope(row,{ids:['idle']})),'','running'),[]);
});

function homebrew(formula,executable,pid){
 const program=`/opt/homebrew/Cellar/${formula}/1.0/${executable}`;
 return {id:formula,label:`homebrew.mxcl.${formula}`,name:formula,domain:'gui/501',appPath:null,userOwned:true,loaded:true,paused:false,canStop:true,
   plistPath:`/Users/example/Library/LaunchAgents/homebrew.mxcl.${formula}.plist`,program,identity:{pid,uid:501,started:10,executable:program}};
}

test('batch pause recognizes known Homebrew services in the current user domain',()=>{
 const mysql=homebrew('mysql','bin/mysqld_safe',10),postgres=homebrew('postgresql@14','bin/postgres',11),redis=homebrew('redis','bin/redis-server',12);
 const nginx=homebrew('nginx','bin/nginx',13),rabbitmq=homebrew('rabbitmq','sbin/rabbitmq-server',14),ollama=homebrew('ollama','libexec/ollama',15);
 for(const service of [mysql,postgres,redis,nginx,rabbitmq,ollama,{...nginx,identity:null}])assert.equal(canBatchPause(service),true);
 for(const changes of [{userOwned:false},{domain:'system'},{appPath:'/Applications/Example.app'},{loaded:false},{paused:true},{canStop:false},
   {label:'com.example.security'},{program:'/Applications/Example.app/Contents/MacOS/helper'},{program:mysql.program.replace('/1.0/','/../')},
   {program:redis.program}])assert.equal(canBatchPause({...mysql,...changes}),false);
 assert.equal(canBatchPause(homebrew('cloudflared','bin/cloudflared',16)),false);
});

test('batch pause requires exact ordinary application service identities',()=>{
 const base={domain:'gui/501',userOwned:true,loaded:true,paused:false,canStop:true,identity:null};
 const mail={...base,label:'com.mailspring.mailspring',appPath:'/Applications/Mailspring.app',program:'/Applications/Mailspring.app/Contents/MacOS/Mailspring'};
 const drive={...base,label:'netdisk_service',appPath:'/Applications/BaiduNetdisk_mac.app',program:'/Applications/BaiduNetdisk_mac.app/Contents/Frameworks/netdisk_service'};
 const steam={...base,label:'com.valvesoftware.steamclean',appPath:null,program:'/Users/example/Library/Application Support/Steam/SteamApps/steamclean',
   plistPath:'/Users/example/Library/LaunchAgents/com.valvesoftware.steamclean.plist'};
 for(const service of [mail,drive,steam])assert.equal(canBatchPause(service),true);
 for(const changed of [
   {...mail,userOwned:false},
   {...mail,label:'com.example.endpoint-security'},
   {...mail,appPath:'/Applications/An Endpoint Security Tool.app'},
   {...mail,identity:{uid:501,executable:'/Applications/An Endpoint Security Tool.app/Contents/MacOS/helper'}},
   {...steam,program:steam.program.replace('/example/','/another-user/')},
 ])assert.equal(canBatchPause(changed),false);
});

function localProject(label='com.local.sketch-preview'){
 const node='/opt/homebrew/Cellar/node/26.0.0/bin/node',root='/Users/example/Projects/sketch-preview';
 const process={pid:28,uid:501,started:120,executable:node,protected:false,
   runtimeProject:{name:'sketch-preview',root,entry:`${root}/server.js`}};
 const service={id:label,label,name:'node',domain:'gui/501',appPath:null,userOwned:true,loaded:true,paused:false,canStop:true,
   plistPath:`/Users/example/Library/LaunchAgents/${label}.plist`,program:node,identity:process};
 return {service,process};
}

test('local project eligibility follows verified source evidence and exact runtime identity',()=>{
 const {service,process}=localProject();
 assert.equal(canBatchPause(service,process),true);
 assert.equal(canBatchPause(service),false);
 assert.equal(canBatchPause(localProject('com.local.endpoint-protection').service,process),false);
 assert.equal(canBatchPause(localProject('com.company.sketch-preview').service,process),false);
 assert.equal(canBatchPause({...service,appPath:'/Applications/Managed.app'},process),false);
 assert.equal(canBatchPause({...service,identity:null},process),false);
 assert.equal(canBatchPause(service,{...process,started:121}),false);
 assert.equal(canBatchPause(service,{...process,protected:true}),false);
 for(const projectChanges of [{entry:null},{name:'security-monitor'},{entry:'/Users/other/Projects/preview.js'}]){
   assert.equal(canBatchPause(service,{...process,runtimeProject:{...process.runtimeProject,...projectChanges}}),false);
 }
});

test('batch looks up only local project candidates and does not confirm stale project evidence',async()=>{
 const {service,process}=localProject();
 const security=localProject('com.local.network-security').service;
 const calls=[];
 const api={async invoke(method,params){
   calls.push([method,params]);
   return {contextProcesses:[{...process,started:121}]};
 }};
 const result=await pauseReviewedServices(api,[service,security]);
 assert.deepEqual(calls,[['group_detail',{groupId:'background-service-projects',includeGroup:false,contextPids:[process.pid]}]]);
 assert.equal(result.paused,0);
 assert.equal(result.failures.length,2);
 const empty=await readLocalServiceProjects(api,[security]);
 assert.equal(empty.size,0);
 assert.equal(calls.length,1);
});

test('batch pause skips changed targets, consumes exact tokens and stops after an unconfirmed result',async()=>{
 const mysql=homebrew('mysql','bin/mysqld_safe',10),postgres=homebrew('postgresql@14','bin/postgres',11),redis=homebrew('redis','bin/redis-server',12);
 const later=homebrew('nginx','bin/nginx',13);
 const calls=[];
 const api={async invoke(method,params){
   calls.push([method,params]);
   if(method==='service_confirm'){
     if(params.token===redis.id)throw new Error('结果尚未确认，请刷新核实。');
     return {ok:true};
   }
   const service=[mysql,postgres,redis,later].find(item=>item.id===params.id);
   return {action:'stop',token:service.id,service:service===mysql?{...service,identity:{...service.identity,started:20}}:service};
 }};
 assert.deepEqual(await pauseReviewedServices(api,[mysql,postgres,redis,later]),{paused:1,unchecked:1,failures:[
   'mysql · 登记或运行实例已变化，请刷新后重新确认。','redis · 结果尚未确认，请刷新核实。',
 ]});
 assert.deepEqual(calls,[
   ['service_preview',{id:mysql.id,action:'stop'}],
   ['service_preview',{id:postgres.id,action:'stop'}],['service_confirm',{token:postgres.id,confirmed:true}],
   ['service_preview',{id:redis.id,action:'stop'}],['service_confirm',{token:redis.id,confirmed:true}],
 ]);
});
