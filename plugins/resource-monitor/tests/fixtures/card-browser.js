(async()=>{
  const checks=[],errors=[];
  const assert=(condition,message)=>{if(!condition)throw Error(message);};
  const wait=async(predicate,message,limit=300)=>{for(let i=0;i<limit;i++){if(predicate())return;await new Promise(done=>setTimeout(done,10));}throw Error(message);};
  const frames=[];
  const token='card-test-token';
  const snapshot={at:Date.now(),system:{totalMemory:34359738368,usedMemory:15247133900,cpuUsage:12.8,swapUsed:24105457336,pressure:'normal',startupDisk:{totalBytes:500e9,availableBytes:137.4e9}},rows:Array.from({length:28},(_,index)=>({
    id:`app:${index}`,name:`Application ${index}`,appPath:index===27?'/Applications/Test.app':index===25?'/Applications/Unavailable.app':null,iconKey:index===26?'python':null,
    at:Date.now(),count:index+1,instanceCount:2,incomplete:false,systemAccounting:index===25?{footprint:84*1073741824,coalitionCount:1,shared:false}:null,values:{memory:index*1048576,rss:index*1048576,footprint:index*2097152,cpu:index}
  }))};
  const nativeIcon='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aOWQAAAAASUVORK5CYII=';
  let current=snapshot;
  let includeSystem=false;
  let sorting={key:'cpu',order:'descend'};
  let historyHours=48;
  const systemRow={...snapshot.rows[0],id:'system:window-server',name:'WindowServer'};
  const changeView=params=>{
    if(typeof params.includeSystem==='boolean')includeSystem=params.includeSystem;
    if(params.sorting)sorting=params.sorting;
  };
  const fixtureProcesses=[101,102,103].map((pid,index)=>({pid,started:1700000000000000+pid,uid:index===2?0:501,name:index===2?'root-helper':'worker',executable:'/Applications/Codex.app/Contents/MacOS/worker',ppid:1,parentName:'launchd',cwd:'',role:'fixture',attribution:'fixture',avd:'',groupId:'app:codex',instanceId:`instance-${pid}`,memory:1048576,footprint:2097152,cpu:0,protected:index===2,protection:index===2?'其他用户或系统账户':''}));
  const fixtureGroup={id:'app:codex',name:'Codex',source:'fixture',memory:3145728,footprint:6291456,cpu:0,appPath:'/Applications/Codex.app',processes:fixtureProcesses,instances:fixtureProcesses.map(p=>({id:p.instanceId,root:p,count:1,memory:p.memory,footprint:p.footprint,cpu:0,canTerminate:!p.protected})),system:false,canTerminate:false,incomplete:false};
  const {processes:unusedProcesses,instances:unusedInstances,...fixtureSummary}=fixtureGroup;
  const fixtureService={id:'a'.repeat(64),label:'test.fixture-service',name:'Fixture service',domain:'gui/501',plistPath:'/Users/example/Library/LaunchAgents/test.fixture-service.plist',program:'/Applications/Fixture Sync.app/Contents/Library/LoginItems/Fixture Sync Helper.app/Contents/MacOS/Fixture Sync Helper',appPath:'/Applications/Codex.app',restart:'always',restartHint:'服务会自动重新启动',loaded:true,paused:false,identity:fixtureProcesses[0],canStop:true,canResume:false,blockedReason:''};
  const fixtureBrewServices=[['redis','redis-server','b'],['nginx','nginx','c']].map(([formula,binary,key])=>{
    const label=`homebrew.mxcl.${formula}`,program=`/opt/homebrew/Cellar/${formula}/1.0/bin/${binary}`;
    return {...fixtureService,id:key.repeat(64),name:formula,label,program,appPath:null,userOwned:true,identity:null,
      plistPath:`/Users/example/Library/LaunchAgents/${label}.plist`};
  });
  const fixtureMailService={...fixtureService,id:'d'.repeat(64),label:'com.mailspring.mailspring',name:'Mailspring',
    appPath:'/Applications/Mailspring.app',program:'/Applications/Mailspring.app/Contents/MacOS/Mailspring',
    plistPath:'/Users/example/Library/LaunchAgents/com.mailspring.plist',userOwned:true,identity:null};
  const projectProgram='/opt/homebrew/Cellar/node/26.0.0/bin/node',projectRoot='/Users/example/Projects/sketch-preview';
  const fixtureLocalProcess={...fixtureProcesses[0],pid:204,executable:projectProgram,
    runtimeProject:{name:'sketch-preview',root:projectRoot,entry:`${projectRoot}/server.js`,evidence:'entry and manifest'}};
  const fixtureLocalService={...fixtureService,id:'e'.repeat(64),label:'com.local.sketch-preview',name:'node',
    appPath:null,program:projectProgram,plistPath:'/Users/example/Library/LaunchAgents/com.local.sketch-preview.plist',
    userOwned:true,identity:fixtureLocalProcess};
  const fixtureSecurityService={...fixtureLocalService,id:'f'.repeat(64),label:'com.local.endpoint-protection',
    plistPath:'/Users/example/Library/LaunchAgents/com.local.endpoint-protection.plist',identity:{...fixtureLocalProcess,pid:205}};
  const fixtureOrdinaryServices=[...fixtureBrewServices,fixtureMailService,fixtureLocalService];
  fixtureGroup.instances[0].presentation={name:fixtureService.name,
    sources:[{name:'Fixture Launcher',appPath:'/Applications/Fixture Launcher.app',evidence:'verified launch chain'}],
    services:[{name:fixtureService.name,label:fixtureService.label,evidence:'registered launch agent'}]};
  const projectEntry='/Users/example/Projects/fixture-project/server/start.mjs';
  fixtureProcesses[1].runtimeProject={name:'fixture-project',root:'/Users/example/Projects/fixture-project',entry:projectEntry,evidence:'fixture manifest'};
  const mysqlStartup={id:'homebrew.mxcl.mysql',name:'MySQL',kind:'mysql',state:'enabled',revision:'a'.repeat(64),loaded:true};
  const postgresStartup={id:'homebrew.mxcl.postgresql@14',name:'PostgreSQL 14',kind:'postgresql',state:'enabled',revision:'1'.repeat(64),loaded:true,keepAlive:true,pid:63742};
  const postgresProcess={...fixtureProcesses[0],pid:63742,name:'postgres',executable:'/opt/homebrew/Cellar/postgresql@14/14.19/bin/postgres',groupId:'postgres',instanceId:'instance-63742'};
  const postgresSummary={...fixtureSummary,id:'postgres',name:'PostgreSQL 14',appPath:null,processCount:1,instanceCount:1};
  const postgresGroup={...postgresSummary,processes:[postgresProcess],instances:[{...fixtureGroup.instances[0],id:postgresProcess.instanceId,root:postgresProcess}]};
  const onedriveStartup={id:'com.microsoft.OneDriveLauncher',name:'OneDrive',kind:'onedrive',state:'enabled',revision:null};
  const userAgent={id:'test.fixture.wrapper',name:'Wrapper Agent',kind:'launch-agent',state:'enabled',revision:'7'.repeat(64),loaded:true,keepAlive:true,pid:181};
  const scheduledAgent={id:'test.fixture.scheduled',name:'Scheduled Agent',kind:'launch-agent',state:'enabled',revision:'8'.repeat(64),loaded:false};
  const vivoAgent={id:'com.vivo.pcsuite.SyncService',name:'vivo 同步服务',kind:'vivo',state:'enabled',revision:'c'.repeat(64)};
  const vivoWatch={id:'com.vivo.control.watch',name:'vivo 远控守护服务',kind:'vivo',state:'enabled',revision:'d'.repeat(64),system:true};
  const vivoLogin={id:'com.vivo.control.serviceAgentLogin',name:'vivo 登录窗口远控服务',kind:'vivo',state:'unknown',revision:null,blockedReason:'此服务在 macOS 登录窗口运行，当前用户会话无法配置。'};
  const finderExtension={id:'test.finder',name:'测试访达扩展',appPath:'/Applications/Codex.app',bundlePath:'/Applications/Codex.app/Contents/PlugIns/Finder.appex',state:'enabled',runningCount:1,revision:'finder-enabled'};
  const otherExtension={id:'other.finder',name:'另一应用的扩展',appPath:'/Applications/Other.app',bundlePath:'/Applications/Other.app/Contents/PlugIns/Finder.appex',state:'disabled',runningCount:0,revision:null};
  let servicePlan;
  const hosts=new Map();
  addEventListener('message',event=>{
    const host=hosts.get(event.source);if(!host)return;
    const data=event.data;host.messages.push(data);
    if(data.type==='flowhub:request') {
      if(data.method===host.failMethod){delete host.failMethod;event.source.postMessage({type:'flowhub:response',id:data.id,error:'Error: fixture request failure'},'*');return;}
      if(['resource_history','resource_history_settings'].includes(data.method)){
        if(data.method==='resource_history_settings')historyHours=data.params.hours;
        const at=Date.now(),second=data.params.groupId==='postgres';
        const result={groupId:host.wrongHistory?'wrong-group':data.params.groupId,hours:historyHours,intervalSeconds:60,from:at-historyHours*3600000,to:at,truncated:false,error:null,points:host.emptyHistory?[]:[
          {at:at-180000,cpu:second?75:2,footprint:1073741824,rss:536870912,run:1,segment:1},
          {at:at-120000,cpu:second?80:3,footprint:2147483648,rss:1073741824,run:1,segment:1},
          {at:at-60000,cpu:null,footprint:null,rss:null,run:1,segment:1},
          {at,cpu:second?85:4,footprint:3221225472,rss:1610612736,run:2,segment:1}
        ]};event.source.postMessage({type:'flowhub:response',id:data.id,result},'*');return;
      }
      if(data.method==='finder_extensions_snapshot'||data.method==='finder_extension_set'){
        const update=data.method==='finder_extension_set';
        if(update){
          assert(data.params.id===finderExtension.id&&data.params.confirmed&&data.params.revision===finderExtension.revision,'Finder update lost confirmed registration');
          finderExtension.state=data.params.enabled?'enabled':'disabled';
          finderExtension.revision='finder-'+finderExtension.state;
          finderExtension.runningCount=0;
        }
        const result=update?{enabled:data.params.enabled,runningCount:finderExtension.runningCount}:{rows:[finderExtension,otherExtension]};
        event.source.postMessage({type:'flowhub:response',id:data.id,result},'*');return;
      }
      if(data.method==='privileged_status'){
        const result=host.privilegedFixture??{ok:true,status:'enabled',message:'已授权',checking:true,vivoStartupSupported:true,vivoStartupControl:true};
        event.source.postMessage({type:'flowhub:response',id:data.id,result},'*');return;
      }
      if(['startup_snapshot','startup_set','startup_stop','login_items_settings'].includes(data.method)){
        let result={ok:true};
        if(data.method==='startup_snapshot')result={rows:[mysqlStartup,postgresStartup,onedriveStartup,vivoAgent,vivoWatch,vivoLogin,userAgent,scheduledAgent]};
        if(data.method==='startup_set'){
          const row=[mysqlStartup,postgresStartup,vivoAgent,vivoWatch,userAgent,scheduledAgent].find(row=>row.id===data.params.id);
          assert(data.params.confirmed&&row&&data.params.revision===row.revision,'startup confirmation lost its exact service and revision');
          row.state=data.params.enabled?'enabled':'disabled';
          row.revision=(data.params.enabled?'a':'b').repeat(64);
          if(row===mysqlStartup||row===postgresStartup)row.stopRevision=row.loaded&&!data.params.enabled?(row===mysqlStartup?'e':'f').repeat(64):undefined;
          result={enabled:data.params.enabled,processChanged:false};
        }
        if(data.method==='startup_stop'){
          const row=[mysqlStartup,postgresStartup].find(row=>row.id===data.params.id);
          assert(data.params.confirmed&&row&&data.params.revision===row.stopRevision&&row.loaded&&row.state==='disabled','stop lost the exact disabled, loaded database service');
          row.loaded=false;delete row.stopRevision;delete row.keepAlive;delete row.pid;
        }
        event.source.postMessage({type:'flowhub:response',id:data.id,result},'*');return;
      }
      if(data.method==='group_detail'&&data.params.groupId==='background-service-projects'){
        assert(data.params.includeGroup===false&&data.params.contextPids.join(',')===String(fixtureLocalProcess.pid),'project lookup exceeded ordinary service scope');
        event.source.postMessage({type:'flowhub:response',id:data.id,result:{contextProcesses:[fixtureLocalProcess]}},'*');return;
      }
      if(['services_snapshot','service_preview','service_confirm'].includes(data.method)){
        const services=host.includeOrdinaryServices?[fixtureService,...fixtureOrdinaryServices,fixtureSecurityService]:[fixtureService];
        if(data.method==='services_snapshot'){
          assert(!host.serviceReading,'duplicate background-service reads');host.serviceReading=true;
          setTimeout(()=>{host.serviceReading=false;event.source.postMessage({type:'flowhub:response',id:data.id,result:{at:Date.now(),supported:true,services}},'*');},75);return;
        }
        assert(!host.serviceReading,'service operation raced an unfinished list read');
        let payload;
        if(data.method==='service_preview'){
          const service=services.find(row=>row.id===data.params.id);assert(service,'service scope changed');
          servicePlan={token:`plan-${service.id}`,expiresIn:60,action:data.params.action,service:{...service}};payload=servicePlan;
        }
        if(data.method==='service_confirm'){
          assert(data.params.token===servicePlan?.token&&data.params.confirmed===true,'service confirmation lost exact token');
          const service=services.find(row=>row.id===servicePlan.service.id),paused=servicePlan.action==='stop';
          Object.assign(service,{loaded:!paused,paused,identity:paused?null:fixtureProcesses[0],canStop:!paused,canResume:paused});
          payload={ok:true,message:paused?'后台服务已暂停':'后台服务已恢复'};
        }
        event.source.postMessage({type:'flowhub:response',id:data.id,result:payload},'*');return;
      }
      const at=Date.now(),owner={pid:100,started:(at-100000)*1000,uid:501,name:'FlowHub',executable:'/Applications/FlowHub.app/Contents/MacOS/flowhub-tauri',appPath:'/Applications/FlowHub.app'},script={pid:101,started:(at-50000)*1000,uid:501,name:'osascript',executable:'/usr/bin/osascript',appPath:null};
      const scriptRecords=[{id:'running',process:script,chain:[owner,script],source:{name:'FlowHub',appPath:owner.appPath,evidence:'已核验当前父进程链'},responsible:owner,firstSeen:at-50000,lastSeen:at,running:true,chainNote:''},{id:'recent',process:{...script,pid:99},chain:[{...script,pid:99}],source:null,responsible:null,firstSeen:at-100000,lastSeen:at-50000,running:false,chainNote:''}];
      if(data.method.startsWith('script_observer_')){
        if(data.method==='script_observer_config'){
          if(typeof data.params.enabled==='boolean')host.observerEnabled=data.params.enabled;
          if(typeof data.params.keychainNames==='boolean')host.keychainNames=data.params.keychainNames;
        }
        const requester=host.adminLaunch?script:{name:'sfltool',pid:25277,executable:'/usr/bin/sfltool'};
        const administrator=host.adminResult?{name:requester.name,pid:requester.pid,path:requester.executable,at:host.adminResult,status:'granted'}:null;
        const verifiedLaunch=host.adminLaunch?{recordId:scriptRecords[0].id,launcherName:owner.name,chain:scriptRecords[0].chain}:null;
        const observation={id:'auth-fixture',windowId:42,owner:script,firstSeen:at-3000,lastSeen:at,visible:!administrator,candidateCount:1,requestApp:host.keychainNames?'Arc':null,administratorName:host.adminLabel?requester.name:null,administratorAt:administrator?.at,launcherName:verifiedLaunch?.launcherName};
        const result=data.method==='script_observer_event'?{...observation,administrator,verifiedLaunch,candidates:[scriptRecords[0]],canReplay:true}:data.method==='script_observer_replay'?{shown:true}:{supported:true,enabled:host.observerEnabled!==false,keychainNames:host.keychainNames===true,available:true,revision:at,at,interval:1,records:scriptRecords,observations:[observation]};
        event.source.postMessage({type:'flowhub:response',id:data.id,result},'*');return;
      }
      if(data.method==='set_view_preferences')changeView(data.params);
      if(data.method==='contexts'){
        const {scope='desktop',offset=0,search=''}=data.params;
        const reply=(title='布局测试对话')=>{
          const at=Date.now(),processes=(host.restartedGroup??fixtureGroup).processes;
          const sharedOwner=processes.find(process=>process.pid===42001);
          const singleOwner=processes.find(process=>process.pid===42002);
          const result={at,kind:'codex',hint:'',mapping:'process-linked',unmappedProcesses:0,
            diagnostics:{at,writerServers:1,state:'ready',hint:''},
            codexPage:{scope,offset,search,previousOffset:null,nextOffset:null},
            entries:Array.from({length:scope==='workers'?14:3},(_,index)=>({
              id:`fixture-conversation-${index}`,title:scope==='workers'?`${title} ${String(index).padStart(2,'0')}`:
                [title,'后台持有但未派生工作进程的对话','尚无关联的很长标题'.repeat(12)][index],
              token:`fixture-open-${index}`,detail:index===2?`/fixture/${'nested-project/'.repeat(25)}`:'/fixture',source:'fixture',
              processes:scope==='workers'||index===0?[processes[0]]:[],
              owners:[index<2?sharedOwner:undefined,index===1?singleOwner:undefined].filter(Boolean),
              shared:false,ambiguous:false,
            }))};
          event.source.postMessage({type:'flowhub:response',id:data.id,result},'*');
        };
        if(host.holdContextReply){host.holdContextReply=false;host.contextReply=reply;}
        else reply();
        return;
      }
      if(data.method==='focus_app'){
        assert(data.params.groupId===fixtureGroup.id,'open app lost its selected group');
        host.appExited=false;
        event.source.postMessage({type:'flowhub:response',id:data.id,result:{ok:true,scope:'application'}},'*');return;
      }
      const result=data.method==='script_activity'?{at,records:scriptRecords}:data.method==='application_metadata'?{applications:[]}:{at,groups:[{id:'app:codex',name:'Codex',source:'fixture',memory:1048576,footprint:2097152,cpu:1,processes:[],processCount:0,instanceCount:0,system:false,canTerminate:false,incomplete:false}],query:data.params?.query??'',includeSystem,sorting,hasRestrictedProcesses:!!host.restrictedFixture,matchedGroupIds:[],system:{},interval:5,memoryMetric:'footprint'};
      if(data.method==='terminate_preview'){
        const instances=fixtureGroup.instances.filter(instance=>data.params.instanceIds?.includes(instance.id)||data.params.instanceId===instance.id);
        assert(data.params.groupId===fixtureGroup.id&&instances.length>0&&instances.every(instance=>instance.canTerminate),'termination included an invalid instance');
        const targets=instances.map(instance=>instance.root);
        for(let index=targets.length;index<(host.bulkTargetCount??0);index++){
          targets.push({...instances[index%instances.length].root,pid:200+index,name:'Fixture Helper (Renderer)',
            executable:'/Applications/Codex.app/Contents/Frameworks/Fixture Helper (Renderer).app/Contents/MacOS/Fixture Helper (Renderer)'});
        }
        const scope=data.params.instanceIds?{kind:'instances',name:'Codex',instances}:{kind:'instance',name:'Codex',root:instances[0].root};
        const result={token:'fixture-stop-review',expiresIn:30,targets,scope};
        event.source.postMessage({type:'flowhub:response',id:data.id,result},'*');return;
      }
      if(data.method==='quit_preview'){
        assert(data.params.groupId===fixtureGroup.id&&data.params.instanceId==='instance-102','quit scope must be the explicitly selected instance');
        const root=fixtureProcesses[1];
        const result={token:'fixture-quit-review',expiresIn:30,name:'Codex',appPath:fixtureGroup.appPath,root,targets:[root]};
        event.source.postMessage({type:'flowhub:response',id:data.id,result},'*');return;
      }
      if(data.method==='quit_confirm'){
        assert(data.params.token==='fixture-quit-review'&&data.params.confirmed===true,'quit must use its exact confirmation');
        const payload={requested:true,results:[{pid:102,requested:true}],snapshot:{...result,groups:[fixtureGroup,postgresGroup]}};
        event.source.postMessage({type:'flowhub:response',id:data.id,result:payload},'*');return;
      }
      if(data.method==='restart_preview'){
        assert(data.params.groupId===fixtureGroup.id&&data.params.instanceId==='instance-101','restart scope must be the explicitly selected instance');
        const [root]=fixtureProcesses;
        const result={token:'restart-review',expiresIn:30,name:'Codex',appPath:fixtureGroup.appPath,root,targets:[root]};
        event.source.postMessage({type:'flowhub:response',id:data.id,result},'*');return;
      }
      if(data.method==='restart_confirm'){
        assert(data.params.token==='restart-review'&&data.params.confirmed===true,'restart must use its exact confirmation');
        const root={...fixtureProcesses[0],pid:104,started:fixtureProcesses[0].started+1,instanceId:'instance-104'};
        const codexProcess=(pid,ppid,name,role,mib,executable=`/fixture/${name}`)=>
          ({...root,pid,ppid,name,role,executable,started:root.started+pid,memory:mib*2**20,footprint:mib*2**20});
        const codexProcesses=[
          codexProcess(42001,104,'codex','后台服务',1536),
          codexProcess(42002,104,'codex','后台服务',64,'/fixture/codex-cli/codex'),
          codexProcess(42003,42001,'node_repl','进程',32),
          codexProcess(42004,104,'renderer','渲染进程',256),
          codexProcess(42005,42001,'gpu','GPU',128),
        ];
        host.restartedGroup={...fixtureGroup,processes:[root,...fixtureProcesses.slice(1),...codexProcesses],
          instances:[{...fixtureGroup.instances[0],id:'instance-104',root},...fixtureGroup.instances.slice(1)]};
        host.quitInstances=['instance-104','instance-102'];
        const payload={requested:true,reopened:true,restartTarget:root,results:[{pid:101,requested:true}],snapshot:{...result,groups:[host.restartedGroup,postgresGroup]}};
        event.source.postMessage({type:'flowhub:response',id:data.id,result:payload},'*');return;
      }
      const group=data.params?.groupId==='postgres'?postgresGroup:host.drawerGroup??host.restartedGroup??fixtureGroup;
      const quitInstances=group.id===fixtureGroup.id&&!host.appExited?host.quitInstances??[]:[];
      const rankingGroups=host.appExited?[postgresSummary]:[{...fixtureSummary,processCount:3,instanceCount:3},postgresSummary];
      if(includeSystem)rankingGroups.push({...postgresSummary,id:systemRow.id,name:systemRow.name,system:true});
      const elsewhere=group.id===fixtureGroup.id?(host.drawerElsewhere??[]).filter(process=>data.params.trackedPids?.includes(process.pid))
        .map(({pid,started,uid,executable})=>({pid,started,uid,executable})):[];
      const payload=data.method==='group_detail'?{at,groupId:group.id,group:host.appExited&&group.id===fixtureGroup.id?null:group,elsewhere,contextProcesses:[]}:data.method==='application_state'?{canQuit:quitInstances.length===1,quitInstances,message:'fixture',contextKind:data.params.groupId==='app:codex'&&!host.appExited?'codex':null}:['ranking_snapshot','set_view_preferences'].includes(data.method)?{...result,groups:rankingGroups}:result;
      if(data.method==='terminate_confirm')throw Error('browser fixture must never execute termination');
      event.source.postMessage({type:'flowhub:response',id:data.id,result:payload},'*');return;
    }
    if(data.type!=='flowhub:widget-rpc')return;
    let result;
    if(data.params.action==='snapshot')result={...current,sorting,rows:includeSystem?[...current.rows,systemRow]:current.rows};
    else if(data.params.method==='resource_history'){
      const {groupId,recent}=data.params.params,to=Date.now(),hours=recent?2:historyHours;
      result={groupId,hours,to,from:to-hours*3600000,intervalSeconds:60,truncated:false,error:null,
        points:Array.from({length:120},(_,i)=>({at:to-(119-i)*60000,cpu:12+i%10,memoryUsed:13e9+i*1e6,swapUsed:2e9,diskUsed:300e9,diskAvailable:200e9}))};
    }
    else if(data.params.method==='set_view_preferences'){changeView(data.params.params);result={sorting,includeSystem};}
    else if(data.params.action==='configureCard'){
      if(host.failSave){
        host.failSave=false;
        host.send({type:'flowhub:widget-result',id:data.id,error:'模拟磁盘保存失败'});
        return;
      }
      host.config={...host.config,...data.params.patch};
      host.send({type:'flowhub:widget-init',context:{config:host.config,snapshot:current,canSaveConfig:true}});
      result={saved:true};
    }
    else if(data.params.method==='application_metadata')result={applications:[{path:'/Applications/Test.app',name:'Native Test',bundleId:'fixture.app',iconUrl:nativeIcon}]};
    else if(data.params.method==='diagnostic_event')result={ok:true};
    else {errors.push(`unexpected RPC: ${JSON.stringify(data.params)}`);return;}
    event.source.postMessage({type:'flowhub:widget-result',token,id:data.id,result},'*');
  });
  const frame=async(name,hosted=false)=>{
    const element=document.createElement('iframe');element.style.cssText='width:380px;height:320px;border:0';
    element.src=`/ui/${name}?probe=1${hosted?'':'&preview=1'}${hosted?'#flowhubWidgetToken='+token:''}`;
    document.body.append(element);frames.push(element);
    const host={element,messages:[],send(data){element.contentWindow.postMessage({token,...data},'*');}};
    hosts.set(element.contentWindow,host);
    await wait(()=>element.contentDocument?.querySelector('#root')&&element.contentWindow.__probe,'frame failed to load');
    return host;
  };
  const doc=host=>host.element.contentDocument;
  // Virtual time can leave iframe animations at their initial frame.
  const finishMotion=element=>element.getAnimations().forEach(animation=>animation.finish());
  const modalClosed=modal=>{
    if(modal?.classList.contains('ant-zoom-leave-active')){
      finishMotion(modal);
      // Headless virtual time may finish the CSS animation without delivering its end event.
      modal.dispatchEvent(new modal.ownerDocument.defaultView.Event('animationend',{bubbles:true}));
    }
    return !modal?.getBoundingClientRect().width;
  };
  function assertToolbarRow(container,items,label){
    const bounds=container.getBoundingClientRect();
    const boxes=items.map(item=>item.getBoundingClientRect());
    const centerY=box=>box.top+box.height/2;
    for(const [index,box] of boxes.entries()){
      assert(box.width>0&&box.height>0&&box.left>=bounds.left-1&&box.right<=bounds.right+1
        &&box.top>=bounds.top-1&&box.bottom<=bounds.bottom+1,`${label}: control ${index} is clipped`);
      assert(Math.abs(centerY(box)-centerY(boxes[0]))<1,`${label}: controls are misaligned`);
      assert(index===0||box.left>=boxes[index-1].right-.5,`${label}: controls overlap`);
    }
  }
  async function checkReviewLayout(host,confirm,{scrolls=false}={}){
    const {element}=host;
    const originalWidth=element.style.width,originalHeight=element.style.height;
    const panel=confirm.closest('.ant-modal-container');
    const footer=confirm.closest('.ant-modal-footer,.ant-modal-confirm-btns');
    const label=confirm.textContent;
    try{
      for(const [width,height] of [[845,531],[380,360]]){
        element.style.width=width+'px';
        element.style.height=height+'px';
        await wait(()=>{
          const rect=panel.getBoundingClientRect();
          return element.contentWindow.innerHeight===height&&rect.top>0&&Math.abs(rect.top-(height-rect.bottom))<=2;
        },label+' review is not centered at '+width+'×'+height);
        const checkButtons=()=>assert([...footer.querySelectorAll('button')].every(button=>{
          const bounds=button.getBoundingClientRect();
          return bounds.top>=0&&bounds.bottom<=height&&bounds.left>=0&&bounds.right<=width;
        }),label+' review buttons do not fit in the viewport');
        checkButtons();
        if(scrolls&&height===360){
          const body=panel.querySelector('.ant-modal-body');
          const footerTop=footer.getBoundingClientRect().top;
          body.scrollTop=body.scrollHeight;
          assert(body.scrollTop>0,'long service details did not scroll inside the modal');
          assert(Math.abs(footer.getBoundingClientRect().top-footerTop)<1,'scrolling service details moved the footer');
          checkButtons();
          body.scrollTop=0;
        }
      }
    }finally{
      element.style.width=originalWidth;element.style.height=originalHeight;
    }
  }
  const searchDrawer=(drawer,label,value)=>{
    const input=drawer.querySelector(`input[aria-label="${label}"]`);
    assert(input&&drawer.querySelector('.resource-drawer-toolbar').contains(input),`search missing from fixed toolbar: ${label}`);
    const browser=drawer.ownerDocument.defaultView;
    Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype,'value').set.call(input,value);
    input.dispatchEvent(new browser.Event('input',{bubbles:true}));
  };
  const chooseDrawerStatus=async(drawer,label,option)=>{
    const trigger=drawer.querySelector(`button[aria-label="${label}"]`);
    assert(trigger&&drawer.querySelector('.resource-drawer-toolbar').contains(trigger),`status missing from fixed toolbar: ${label}`);
    trigger.focus();
    trigger.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
    const menu=()=>drawer.querySelector('[role=listbox]');
    await wait(menu,`keyboard did not open ${label}`);
    const options=[...menu().querySelectorAll('[role=option]')];
    const optionIndex=options.findIndex(item=>item.querySelector('.fh-select__option-label')?.textContent===option);
    assert(optionIndex>=0,`missing ${label} option: ${option}`);
    menu().dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}));
    for(let index=0;index<optionIndex;index++)menu().dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
    await wait(()=>menu().getAttribute('aria-activedescendant')===options[optionIndex].id,`keyboard did not reach ${option}`);
    menu().dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    await wait(()=>!menu()&&trigger.textContent.trim()===option,`keyboard did not select ${option}`);
  };
  const drawerLayout=(drawer,requireScroll=false)=>{
    const browser=drawer.ownerDocument.defaultView;
    const body=drawer.querySelector('.resource-drawer-body'),toolbar=body.querySelector('.resource-drawer-toolbar');
    const list=body.querySelector('.resource-drawer-list');
    const bounds=drawer.getBoundingClientRect();
    const close=drawer.querySelector('.resource-panel-close'),title=drawer.querySelector('.ant-drawer-title');
    assert(close&&close.getBoundingClientRect().left>=title.getBoundingClientRect().right-1,'drawer close button must follow the title');
    assert(list.scrollWidth<=list.clientWidth+1,'drawer list exceeds available width');
    assert(Math.abs(bounds.width-Math.min(620,browser.innerWidth))<1,'drawer width differs from viewport contract');
    assert(list&&list.clientHeight>0&&browser.getComputedStyle(list).overflowY==='auto','drawer list is not an independent scroll container');
    assert(!list.contains(toolbar)&&body.scrollTop===0,'drawer toolbar is part of scrolling content');
    if(requireScroll){
      const {top,bottom}=toolbar.getBoundingClientRect();
      list.scrollTop=list.scrollHeight;
      assert(list.scrollTop>0,'fixture did not exercise vertical drawer scrolling');
      assert(toolbar.getBoundingClientRect().top===top&&toolbar.getBoundingClientRect().bottom===bottom,'scrolling moved the fixed drawer toolbar');
      list.scrollTop=0;
    }
    return bounds;
  };
  const rows=host=>[...doc(host).querySelectorAll('.widget-row')];
  try {
    const host=await frame('widget-card.html',true);
    await wait(()=>host.messages.some(message=>message.type==='flowhub:widget-ready'),'widget-ready missing');
    await wait(()=>doc(host).body.textContent.includes('正在连接 FlowHub'),'connection placeholder missing');
    assert(!host.messages.some(message=>message.type==='flowhub:widget-rpc'),'RPC ran before context initialization');
    host.send({type:'flowhub:widget-init',token:'wrong',context:{snapshot}});
    await new Promise(done=>setTimeout(done,20));
    assert(rows(host).length===0,'invalid token initialized card');
    host.config={title:'Configured title',limit:5};
    host.send({type:'flowhub:widget-init',context:{title:'Host title',config:host.config,snapshot,canSaveConfig:true}});
    await wait(()=>rows(host).length===28&&rows(host)[0].textContent.includes('Native Test'),'initial context or metadata missing');
    assert(doc(host).querySelector('.widget-header strong').textContent==='Configured title','configured title lost');
    assert(rows(host).every(row=>!row.disabled),'live card navigation disabled');
    assert(rows(host)[0].querySelector('img')?.src===nativeIcon,'native application icon missing');
    assert(rows(host)[0].querySelectorAll('.numeric').length===1&&rows(host)[0].textContent.includes('27.0%'),'default card must show only CPU');
    assert(!rows(host)[0].textContent.includes('进程'),'default card retained process counts');
    assert(rows(host)[1].querySelector('img')?.src.startsWith('data:image/svg+xml'),'bundled runtime icon missing');
    assert(rows(host).at(-1).querySelector('.app-mark').textContent==='A','initial fallback missing');
    const list=doc(host).querySelector('.widget-list');
    const viewport=doc(host).scrollingElement;
    const header=doc(host).querySelector('.widget-header');
    const footer=doc(host).querySelector('.widget--card > footer');
    const initialHeaderTop=header.getBoundingClientRect().top;
    const initialFooterBottom=footer.getBoundingClientRect().bottom;
    assert(list.scrollHeight>list.clientHeight&&list.clientHeight>0,'full list no longer scrolls');
    list.scrollTop=list.scrollHeight;
    viewport.scrollTop=viewport.scrollHeight;
    assert(list.scrollTop>0&&viewport.scrollTop===0&&viewport.scrollHeight===viewport.clientHeight,'card viewport scrolled with the application list');
    assert(header.getBoundingClientRect().top===initialHeaderTop&&footer.getBoundingClientRect().bottom===initialFooterBottom&&initialFooterBottom<=320,'scroll displaced the card header or footer');
    const fullRanking=doc(host).querySelector('footer .text-link');
    assert(fullRanking?.textContent==='完整排行','card navigation copy changed');
    rows(host)[0].click();fullRanking.click();
    await wait(()=>host.messages.filter(message=>message.type==='flowhub:widget-navigate').length===2,'navigation missing');
    const navigation=host.messages.filter(message=>message.type==='flowhub:widget-navigate');
    assert(navigation[0].selection.groupId==='app:27'&&Object.keys(navigation[1].selection).length===0,'detail selection changed');
    checks.push('handshake/token/context; 28-row scroll; metadata/runtime/fallback icons; detail navigation');

    host.element.scrollIntoView({block:'center'});
    const settingsButton=doc(host).querySelector('.widget-settings-trigger');
    list.focus();
    settingsButton.click();
    const settings=()=>doc(host).querySelector('dialog.widget-settings-dialog[open]');
    await wait(settings,'display settings did not open');
    const settingButton=label=>[...settings().querySelectorAll('button')].find(button=>button.textContent===label);
    const metricCheckbox=label=>[...settings().querySelectorAll('label')].find(field=>field.textContent===label).querySelector('input');
    const sortButton=label=>doc(host).querySelector(`.widget-sort[aria-label="按${label}排序"]`);
    const summary=()=>doc(host).querySelector('[aria-label="整机资源摘要"]');
    const columns=()=>doc(host).querySelector('.widget-summary-columns');
    const compact=()=>doc(host).querySelector('.widget-summary-compact');
    const shown=element=>host.element.contentWindow.getComputedStyle(element).display!=='none';
    assert(summary().dataset.layout==='auto'&&shown(compact())&&!shown(columns()),'default narrow summary must use two lines');
    assert(compact().textContent.includes('12.8%')&&compact().textContent.includes('14.20 GiB')&&compact().textContent.includes('22.45 GiB'),'system summary lost machine CPU, physical used or swap');
    assert(compact().querySelector('.widget-summary-disk').textContent==='磁盘 362.6 / 500.0 GB','compact card did not show disk capacity');
    assert(columns().textContent.includes('启动盘362.6 / 500.0 GB'),'column card did not show disk capacity');
    assert(!summary().textContent.includes('内存压力'),'system summary retained memory pressure');
    for(const theme of ['light','dark'])for(const width of [260,290,315,480,640]){
      host.send({type:'flowhub:theme',theme});
      host.element.style.width=width+'px';
      await wait(()=>doc(host).documentElement.dataset.theme===theme,'summary theme not applied');
      assert(shown(columns())===(width>=424)&&shown(compact())===(width<424),'auto summary layout did not follow content width at '+width);
      const box=summary().getBoundingClientRect();
      assert(box.right<=width+1&&summary().scrollWidth<=summary().clientWidth+1,'system summary overflows at '+width+' '+theme);
      if(shown(compact())){
        const [physical,swap]=[...compact().querySelectorAll('.widget-summary-memory>span')].map(element=>element.getBoundingClientRect());
        assert(Math.abs(physical.right-swap.right)<1&&swap.top>=physical.bottom,'physical memory and swap must be stacked and right aligned at '+width);
        assert([...compact().querySelectorAll('strong,.widget-summary-disk')].every(label=>label.getBoundingClientRect().right<=physical.left),'CPU or disk overlaps the memory column at '+width);
      }
      assert(list.clientHeight>0&&doc(host).querySelector('footer').getBoundingClientRect().bottom<=320,'summary hid scrollable list or footer');
      const ranges=[...settings().querySelectorAll('.widget-setting-range button')];
      assert(ranges.length===5,'display range lost an option');
      assert(settings().scrollWidth<=settings().clientWidth+1,'card settings overflowed at '+width);
      if(width>=290)assert(ranges.every(button=>button.offsetTop===ranges[0].offsetTop),'range buttons wrapped at '+width);
    }
    host.send({type:'flowhub:widget-init',context:{config:{...host.config,display:'top',limit:7},snapshot,canSaveConfig:true}});
    await wait(()=>settingButton('前 7')?.getAttribute('aria-pressed')==='true','custom limit was not selected');
    for(const [width,cols] of [[315,3],[220,2]]){
      host.element.style.width=width+'px';
      const buttons=[...settings().querySelectorAll('.widget-setting-range button')];
      assert(buttons.length===6&&buttons.every((b,i)=>b.offsetTop===buttons[i-i%cols].offsetTop&&b.scrollWidth<=b.clientWidth+1)
        &&buttons[cols].offsetTop>buttons[0].offsetTop,'unbalanced custom range at '+width);
    }
    host.send({type:'flowhub:widget-init',context:{config:host.config,snapshot,canSaveConfig:true}});
    await wait(()=>!settingButton('前 7'),'default ranges did not return');
    host.element.style.width='220px';
    host.element.style.height='200px';
    const settingsBody=()=>settings().querySelector('.widget-settings-content>div');
    settingsBody().scrollTop=settingsBody().scrollHeight;
    assert(settingsBody().scrollTop>0,'short settings need independent scrolling');
    settings().dispatchEvent(new Event('cancel',{cancelable:true}));
    await wait(()=>!settings()&&doc(host).activeElement===settingsButton,'short settings did not return focus');
    settingsButton.click();
    await wait(settings,'short settings did not reopen');
    assert(settingsBody().scrollTop===0,'reopened settings kept stale scroll position');
    host.element.style.height='320px';
    host.element.style.width='480px';
    settingButton('两行').click();
    await wait(()=>host.config.summaryLayout==='compact'&&summary().dataset.layout==='compact','manual two-line choice not saved');
    assert(shown(compact())&&!shown(columns()),'wide component ignored manual two-line choice');
    host.element.style.width='260px';
    settingButton('分栏').click();
    await wait(()=>host.config.summaryLayout==='columns'&&summary().dataset.layout==='columns','manual columns choice not saved');
    assert(shown(columns())&&!shown(compact())&&summary().scrollWidth<=summary().clientWidth+1,'forced narrow columns overflow or ignored preference');
    host.element.style.width='380px';
    checks.push('whole-machine summary values; automatic width selection; both themes; explicit compact and columns overrides');
    assert(!settings().textContent.includes('排序依据'),'sorting still appears in display settings');
    settingButton('前 3').click();
    await wait(()=>rows(host).length===3,'quick range did not select top three');
    const backgroundOf=element=>host.element.contentWindow.getComputedStyle(element).backgroundColor;
    await wait(()=>settingButton('前 3').getAttribute('aria-pressed')==='true'&&backgroundOf(settingButton('前 3'))!==backgroundOf(settingButton('完整列表')),'selected range did not get a visible fill');
    settingButton('完整列表').click();
    await wait(()=>rows(host).length===28,'quick range did not restore complete list');
    metricCheckbox('活跃足迹').click();
    metricCheckbox('RSS').click();
    metricCheckbox('系统归属记账').click();
    settings().dispatchEvent(new Event('cancel',{cancelable:true}));
    await wait(()=>!settings()&&doc(host).activeElement===settingsButton,'settings did not restore the clicked opener');
    sortButton('系统归属记账').click();
    await wait(()=>sortButton('系统归属记账').getAttribute('aria-pressed')==='true'&&rows(host)[0].textContent.includes('84.00 GiB'),'accounting column header did not sort by its metric');
    sortButton('活跃足迹').click();
    await wait(()=>sortButton('活跃足迹').getAttribute('aria-pressed')==='true','footprint column header did not become active');
    assert(sortButton('系统归属记账'),'switching sort unexpectedly hid the accounting column');
    for(const width of [315,260]) {
      host.element.style.width=width+'px';
      const line=rows(host)[0],identity=line.querySelector('.widget-identity').getBoundingClientRect();
      assert([...line.querySelectorAll('.numeric')].every(metric=>{
        const bounds=metric.getBoundingClientRect();
        return Math.abs(bounds.top+bounds.height/2-identity.top-identity.height/2)<1;
      }),'name and metrics must remain on the same row at '+width+'px');
      assert(doc(host).querySelector('.widget-columns .widget-identity').getBoundingClientRect().width>0,'narrow card lost its application header');
    }
    host.element.style.width='380px';
    settingsButton.click();
    await wait(settings,'could not reopen display settings');
    metricCheckbox('活跃足迹').click();
    await wait(()=>!sortButton('活跃足迹')&&doc(host).querySelector('footer').textContent.includes('按活跃足迹 ↓'),'hidden metric changed the shared sort');
    await wait(()=>host.config.showFootprint===false&&host.config.showRss===true,'metrics were not saved');
    host.failSave=true;
    settingButton('前 5').click();
    await wait(()=>doc(host).body.textContent.includes('卡片设置未保存'),'save failure was not visible');
    assert(host.config.display==='all','failed save changed the persisted range');
    settings().dispatchEvent(new Event('cancel',{cancelable:true}));
    await wait(()=>!settings(),'display settings did not dismiss');
    [...doc(host).querySelectorAll('button')].find(button=>button.textContent==='重试').click();
    await wait(()=>host.config.display==='top'&&host.config.limit===5&&!doc(host).body.textContent.includes('卡片设置未保存'),'retry did not persist the range');
    const reopened=await frame('widget-card.html',true);
    await wait(()=>reopened.messages.some(message=>message.type==='flowhub:widget-ready'),'reopened card not ready');
    reopened.send({type:'flowhub:widget-init',context:{config:host.config,snapshot,canSaveConfig:true}});
    await wait(()=>rows(reopened).length===5&&doc(reopened).querySelector('.widget-sort[aria-label="按RSS排序"]'),'reopened card did not read saved range and metrics');
    assert(doc(reopened).querySelector('[aria-label="整机资源摘要"]').dataset.layout==='columns','summary layout did not survive remount');
    await wait(()=>doc(reopened).querySelector('footer')?.textContent.includes('按活跃足迹 ↓'),'reopened card did not read shared sort');
    settingsButton.click();
    await wait(settings,'could not reopen to restore the full range');
    settingButton('自动').click();
    await wait(()=>host.config.summaryLayout==='auto'&&summary().dataset.layout==='auto','automatic layout was not restored');
    const summaryHelp=settings().querySelector('[aria-label="整机摘要布局说明"]');
    assert(summaryHelp&&doc(host).defaultView.getComputedStyle(summaryHelp).borderTopWidth==='0px','card summary help should use borderless icon');
    summaryHelp.click();
    await wait(()=>summaryHelp.getAttribute('aria-expanded')==='true'&&settings().querySelector('[role="region"][aria-label="整机摘要布局说明"]')?.textContent.includes('自适应规则'),'card summary help popover did not open');
    summaryHelp.click();
    await wait(()=>summaryHelp.getAttribute('aria-expanded')==='false','card summary help popover did not close');
    settingButton('完整列表').click();
    await wait(()=>rows(host).length===28&&host.config.display==='all','full range was not restored');
    settings().dispatchEvent(new Event('cancel',{cancelable:true}));
    await wait(()=>!settings(),'display settings did not dismiss');
    checks.push('CPU default; header sorting; range and metrics saved in place; persistence after remount; save failure and retry; narrow layout and opener focus');

    host.send({type:'flowhub:theme',theme:'light'});
    await wait(()=>doc(host).documentElement.dataset.theme==='light','light theme missing');
    const background=host.element.contentWindow.getComputedStyle(doc(host).querySelector('.widget')).backgroundColor;
    assert(background==='rgb(255, 255, 255)','card does not consume shared light palette');
    host.send({type:'flowhub:theme',theme:'dark'});
    await wait(()=>doc(host).documentElement.dataset.theme==='dark','dark theme missing');
    assert(host.element.contentWindow.getComputedStyle(doc(host).querySelector('.widget')).backgroundColor!==background,'dark palette did not update');
    checks.push('host light/dark theme without Ant Design provider');

    current={...snapshot,at:snapshot.at+100,rows:snapshot.rows.map(row=>({...row,name:row.name+' updated'}))};
    host.element.contentWindow.__probe.poll();
    await wait(()=>rows(host).at(-1).textContent.includes('updated'),'status polling update missing');
    host.send({type:'flowhub:widget-init',context:{config:{title:'CPU top',sort:'cpu',display:'top',limit:3},snapshot:{...snapshot,at:snapshot.at-100}}});
    await wait(()=>rows(host).length===3,'top-N configuration missing');
    assert(rows(host)[1].textContent.includes('updated'),'old context replaced newer status');
    host.send({type:'flowhub:widget-init',context:{config:{title:'Focus',groupId:'app:5'},snapshot:current}});
    await wait(()=>rows(host).length===1&&rows(host)[0].textContent.includes('Application 5 updated'),'focus configuration missing');
    host.send({type:'flowhub:widget-init',context:{preview:true,config:{},snapshot:current}});
    await wait(()=>rows(host).length===28&&rows(host).every(row=>row.disabled),'host preview is not read-only');
    const previousNavigation=host.messages.filter(message=>message.type==='flowhub:widget-navigate').length;
    rows(host)[0].click();doc(host).querySelector('footer .text-link').click();
    assert(host.messages.filter(message=>message.type==='flowhub:widget-navigate').length===previousNavigation,'preview posted navigation');
    checks.push('status polling; newer snapshot retained; top-N/focus/title config; hosted read-only preview');

    const probe=host.element.contentWindow.__probe,listeners=probe.listeners.size;
    host.element.contentWindow.dispatchEvent(new Event('pagehide'));
    assert(doc(host).querySelector('#root').childElementCount===0,'root not unmounted');
    assert(probe.listeners.size===listeners-1,'API message listener not removed');
    assert(![...probe.timeouts.values()].some(timer=>[5000,20000].includes(timer.delay)),'poll/RPC timer leaked');
    host.send({type:'flowhub:widget-init',context:{snapshot}});
    await new Promise(done=>setTimeout(done,20));
    assert(doc(host).querySelector('#root').childElementCount===0,'disposed card rendered again');
    checks.push('pagehide root/listener/poll/RPC cleanup');

    const preview=await frame('widget-card.html');
    await wait(()=>rows(preview).length>0,'browser card preview failed');
    assert(rows(preview).every(row=>row.disabled),'browser preview is writable');
    assert(!preview.messages.some(message=>message.type==='flowhub:widget-rpc'),'browser preview posted RPC');
    checks.push('browser card preview');

    const editor=await frame('widget-editor.html',true);
    await wait(()=>editor.messages.some(message=>message.type==='flowhub:widget-ready'),'editor ready missing');
    editor.send({type:'flowhub:widget-save',id:'before-init'});
    await wait(()=>editor.messages.some(message=>message.id==='before-init'),'save callback was not registered before ready');
    assert(!editor.messages.find(message=>message.id==='before-init').error,'early editor save failed');
    editor.send({type:'flowhub:widget-init',context:{preview:true,config:{title:'Saved title',summaryLayout:'compact',sort:'cpu',display:'top',limit:3,showFootprint:true,showRss:true,showAccounting:true,groupId:'app:5'},snapshot}});
    await wait(()=>doc(editor).querySelector('.editor input')?.value==='Saved title','editor context missing');
    const previewTitle=()=>doc(editor).querySelector('.monitor-preview-card[inert] .widget-header strong')?.textContent;
    await wait(()=>previewTitle()==='Saved title','editor preview did not mirror the draft');
    const metricHeader=()=>doc(editor).querySelector('.monitor-preview-card .widget-sort')?.getAttribute('aria-label');
    doc(editor).querySelector('.metric-editor-row [aria-label="上移活跃足迹"]').click();
    await wait(()=>metricHeader()==='按活跃足迹排序','preview failed to reorder the resource columns');
    editor.send({type:'flowhub:widget-save',id:'configured'});
    await wait(()=>editor.messages.some(message=>message.id==='configured'),'configured editor save missing');
    const saved=editor.messages.find(message=>message.id==='configured').config;
    assert(saved.metricOrder.join(',')==='footprint,cpu,memory,accounting','metric order not saved');
    assert(saved.title==='Saved title'&&saved.summaryLayout==='compact'&&saved.sort==='cpu'&&saved.display==='top'&&saved.limit===3&&saved.showFootprint&&saved.showRss&&saved.showAccounting&&saved.groupId==='app:5','saved configuration changed');
    checks.push('editor early save registration and initialized configuration');
    editor.send({type:'flowhub:widget-init',context:{preview:true,config:{title:'Drag',showFootprint:false,showRss:true,showAccounting:true},snapshot}});
    const metricRow=key=>doc(editor).querySelector('.metric-editor-row[data-key="'+key+'"]');
    await wait(()=>previewTitle()==='Drag'&&metricRow('footprint')?.dataset.fixed==='true','hidden metric not ready');
    const view=doc(editor).defaultView;
    const dataTransfer=new view.DataTransfer();
    for(const [key,type] of [['accounting','dragstart'],['cpu','dragover'],['cpu','drop'],['accounting','dragend']]){
      metricRow(key).dispatchEvent(new view.DragEvent(type,{bubbles:true,cancelable:true,dataTransfer}));
    }
    await wait(()=>doc(editor).querySelector('.metric-editor-row')?.dataset.key==='accounting','drag did not move accounting');
    editor.send({type:'flowhub:widget-save',id:'drag-order'});
    await wait(()=>editor.messages.some(message=>message.id==='drag-order'),'dragged order not saved');
    const dragged=editor.messages.find(message=>message.id==='drag-order').config;
    assert(!dragged.showFootprint&&dragged.metricOrder.join(',')==='accounting,footprint,cpu,memory','drag moved a hidden metric');
    checks.push('drag order preserves hidden metric slots');
    editor.send({type:'flowhub:widget-editor-change',change:{title:'New title'}});
    await wait(()=>previewTitle()==='New title','editor preview did not mirror a title change');
    editor.send({type:'flowhub:widget-init',context:{preview:true,overviewVisible:true,config:{title:'Paired',summaryLayout:'auto'},snapshot}});
    await wait(()=>previewTitle()==='Paired'&&!doc(editor).querySelector('.widget-system-summary'),'paired overview should own automatic summary');
    editor.send({type:'flowhub:widget-init',context:{preview:true,overviewVisible:true,config:{title:'Explicit',summaryLayout:'compact'},snapshot}});
    await wait(()=>previewTitle()==='Explicit'&&doc(editor).querySelector('.widget-system-summary'),'explicit summary layout was lost');
    editor.send({type:'flowhub:widget-editor-change',change:{reset:true}});
    await wait(()=>!doc(editor).querySelector('.widget-system-summary'),'reset should restore automatic layout');
    const trends=await frame('widget-detail.html',true);
    await wait(()=>trends.messages.some(message=>message.type==='flowhub:widget-ready'),'history detail ready missing');
    const selectHistory=groupId=>trends.send({type:'flowhub:widget-init',context:{config:{selection:{groupId}}}});
    selectHistory('system:cpu');
    await wait(()=>doc(trends).querySelectorAll('.studio-metrics button>svg path[fill=none]').length===4,'system metric sparklines missing');
    const recent=trends.messages.filter(m=>m.params?.params?.recent===true);
    assert(recent.length===2,'system strip must share two bounded history requests');
    doc(trends).querySelector('[data-metric=disk]').click();
    await wait(()=>trends.messages.some(m=>m.type==='flowhub:widget-navigate'&&m.selection?.groupId==='system:startup-disk'),'disk history navigation missing');
    selectHistory('system:startup-disk');
    await wait(()=>doc(trends).querySelector('[data-metric=disk][aria-pressed=true]')&&doc(trends).querySelector('.system-history-header')?.textContent.includes('启动盘'),'history window did not follow selection');
    checks.push('paired overview, live editor, reset, metric sparklines and in-place history navigation');

    const main=await frame('index.html');
    await wait(()=>doc(main).querySelector('.ant-table-row'),'management preview failed');
    const ranking=doc(main).querySelector('.ranking-table');
    const sortedCell=ranking.querySelector('tr.ant-table-row td.ant-table-column-sort');
    const plainCell=ranking.querySelector('tr.ant-table-row td:not(.ant-table-column-sort):not(.ant-table-cell-fix)');
    const bgOf=element=>doc(main).defaultView.getComputedStyle(element).backgroundColor;
    assert(sortedCell&&plainCell&&bgOf(sortedCell)===bgOf(plainCell),'sorting must not paint a separate column background');
    const searchField=doc(main).querySelector('.monitor .fh-search-input.search-input input');
    const sampleBar=doc(main).querySelector('.monitor-sample');
    const rankingHelp=doc(main).querySelector('[aria-label="统计口径与监控范围"]');
    assert(rankingHelp&&!sampleBar.contains(rankingHelp)&&doc(main).defaultView.getComputedStyle(rankingHelp).borderTopWidth==='0px','ranking help should be a borderless icon outside the sample bar');
    assert(sampleBar.querySelector('.live-dot')&&[...sampleBar.querySelectorAll('button')].some(button=>button.textContent==='刷新'),'ranking refresh is missing from the sample group');
    const managementTrigger=doc(main).querySelector('.monitor-management-menu');
    const managementMenu=()=>doc(main).getElementById(managementTrigger.getAttribute('aria-controls'));
    const managementItems=()=>[...(managementMenu()?.querySelectorAll('[role="menuitem"]')??[])];
    const openManagementMenu=async()=>{
      managementTrigger.scrollIntoView({block:'nearest'});
      managementTrigger.focus({preventScroll:true});
      managementTrigger.click();
      await wait(()=>managementItems().length>=4,'system management menu did not open');
      return managementItems();
    };
    const chooseManagementItem=async label=>{
      const item=(await openManagementMenu()).find(button=>button.textContent===label);
      assert(item,`system management menu is missing ${label}`);
      item.click();
      await wait(()=>!managementMenu(),`system management menu stayed open after ${label}`);
    };
    assert(managementTrigger?.getAttribute('aria-haspopup')==='menu'
      &&doc(main).querySelector('.monitor-actions').querySelectorAll('button').length===2
      &&doc(main).querySelector('.monitor-desktop-action'),'ranking action groups are missing');
    rankingHelp.focus();rankingHelp.click();
    await wait(()=>rankingHelp.getAttribute('aria-expanded')==='true'&&doc(main).getElementById(rankingHelp.getAttribute('aria-controls'))?.textContent.includes('* 表示部分可读'),'ranking sampling help did not open on click');
    rankingHelp.click();
    await wait(()=>rankingHelp.getAttribute('aria-expanded')==='false','ranking sampling help did not close on second click');
    assert(!doc(main).querySelector('.system-strip'),'ranking still contains the moved system summary');
    const localOverview=doc(main).querySelector('.monitor-desktop-action');
    assert(localOverview.textContent==='本机概览','local overview entry missing');
    localOverview.click();
    await wait(()=>main.messages.some(message=>message.method==='flowhub_status'),'local overview request did not reach the host');
    const systemSwitch=doc(main).querySelector('[role=switch]');
    const showsSystem=(surface,selector)=>[...doc(surface).querySelectorAll(selector)].some(row=>row.textContent.includes('WindowServer'));
    reopened.send({type:'flowhub:widget-init',context:{config:{display:'all'},snapshot:current}});
    systemSwitch.click();
    await wait(()=>showsSystem(main,'.ant-table-row'),'ranking did not enable system processes');
    reopened.element.contentWindow.__probe.poll();
    await wait(()=>showsSystem(reopened,'.widget-row'),'card did not enable system processes');
    reopened.send({type:'flowhub:widget-init',context:{config:{display:'all',title:'System card'},snapshot:{...current,at:current.at+1}}});
    await wait(()=>doc(reopened).querySelector('.widget-header strong').textContent==='System card','card did not receive new host context');
    assert(showsSystem(reopened,'.widget-row'),'application-only context replaced shared visibility');
    systemSwitch.click();
    await wait(()=>!showsSystem(main,'.ant-table-row'),'ranking did not hide system processes');
    reopened.element.contentWindow.__probe.poll();
    await wait(()=>!showsSystem(reopened,'.widget-row'),'card did not hide system processes');
    checks.push('ranking toggle synchronizes the card in both directions and survives context refresh');
    const rankingHeader=label=>[...doc(main).querySelectorAll('.ant-table-thead th')].find(th=>th.textContent.trim()===label);
    rankingHeader('进程数').click();
    await wait(()=>rankingHeader('进程数').getAttribute('aria-sort')==='descending','process-count sort did not become active');
    reopened.element.contentWindow.__probe.poll();
    await wait(()=>doc(reopened).querySelector('footer').textContent.includes('按进程数 ↓'),'card did not follow a hidden ranking metric');
    const reopenedCpu=doc(reopened).querySelector('.widget-sort[aria-label="按CPU排序"]');
    reopenedCpu.click();
    await wait(()=>reopenedCpu.textContent.includes('↓'),'card CPU sort did not become active');
    reopenedCpu.click();
    await wait(()=>reopenedCpu.textContent.includes('↑'),'card CPU sort did not switch direction');
    main.element.contentWindow.__probe.poll();
    await wait(()=>rankingHeader('CPU').getAttribute('aria-sort')==='ascending','ranking did not follow card sort and direction');
    reopenedCpu.click();
    await wait(()=>reopenedCpu.textContent.includes('↓'),'card did not restore CPU descending');
    checks.push('shared ranking metric and direction; hidden metrics stay sorted without adding a column');
    // Keep the management iframe in view across resizes so Chromium runs its modal animation frames.
    Object.assign(main.element.style,{position:'fixed',top:'0',left:'0'});
    // The dump-dom virtual clock advances timers independently of iframe repaint frames.
    const mainWindow=main.element.contentWindow;
    mainWindow.requestAnimationFrame=callback=>mainWindow.setTimeout(()=>callback(mainWindow.performance.now()),16);
    mainWindow.cancelAnimationFrame=id=>mainWindow.clearTimeout(id);
    const menuKey=key=>doc(main).activeElement.dispatchEvent(new mainWindow.KeyboardEvent('keydown',{key,bubbles:true}));
    const originalManagementWidth=main.element.style.width;
    const originalManagementTheme=doc(main).documentElement.dataset.theme;
    for(const width of [1400,845,601,600,560,380])for(const theme of ['light','dark']){
      main.element.style.width=width+'px';
      doc(main).documentElement.dataset.theme=theme;
      mainWindow.dispatchEvent(new Event('flowhub-theme-change'));
      await wait(()=>mainWindow.innerWidth===width,'management menu viewport did not resize');
      const fieldWidth=searchField.getBoundingClientRect().width;
      assert(width>520?Math.abs(fieldWidth-330)<=1:Math.abs(fieldWidth-searchField.parentElement.parentElement.clientWidth)<=1,
        `ranking search width ${fieldWidth} does not match the ${width}px layout`);
      const toolbar=managementTrigger.closest('.monitor-toolbar');
      const {left,right}=toolbar.getBoundingClientRect();
      assert(toolbar.scrollWidth<=toolbar.clientWidth+1&&[...toolbar.querySelectorAll('button')].every(button=>{
        const box=button.getBoundingClientRect();
        return box.left>=left-1&&box.right<=right+1;
      }),`ranking toolbar overflow at ${width}px`);
      managementTrigger.focus();menuKey('ArrowDown');
      await wait(()=>managementItems().length>=4&&doc(main).activeElement===managementItems()[0],'system management menu did not focus its first item');
      assert(managementItems().slice(0,4).map(item=>item.textContent).join('|')==='后台服务|自启动|访达扩展|脚本来源','system management menu labels changed');
      const popup=managementMenu().getBoundingClientRect();
      assert(popup.left>=0&&popup.right<=width,`system management menu clipped at ${width}px`);
      menuKey('End');
      assert(doc(main).activeElement===managementItems().filter(item=>!item.disabled).at(-1),'system management End did not reach the last item');
      menuKey('Escape');
      await wait(()=>!managementMenu()&&doc(main).activeElement===managementTrigger,'system management Escape did not restore focus');
    }
    main.element.style.width=originalManagementWidth;
    doc(main).documentElement.dataset.theme=originalManagementTheme;
    mainWindow.dispatchEvent(new Event('flowhub-theme-change'));
    checks.push('system management menu labels, keyboard focus and viewport fit at 1400/845/601/600/560/380px in light/dark');
    await chooseManagementItem('脚本来源');
    await wait(()=>doc(main).querySelectorAll('.script-record').length===2,'script drawer did not load preview activity');
    assert(doc(main).querySelector('.ant-drawer-title').textContent==='脚本来源','script drawer title missing');
    const scriptDrawer=()=>doc(main).querySelector('.script-drawer');
    drawerLayout(scriptDrawer());
    const scriptHelp=scriptDrawer().querySelector('[aria-label="观察范围与隐私说明"]');
    assert(scriptHelp&&scriptDrawer().querySelector('.resource-drawer-toolbar').contains(scriptHelp),'script help icon missing from drawer toolbar');
    assert(!scriptDrawer().textContent.includes('最多 64 条'),'privacy explanation still occupies the drawer body');
    scriptHelp.click();
    await wait(()=>scriptHelp.getAttribute('aria-expanded')==='true'&&doc(main).getElementById(scriptHelp.getAttribute('aria-controls'))?.textContent.includes('不能证明它是弹窗发起方'),'script help omitted source uncertainty');
    assert(doc(main).getElementById(scriptHelp.getAttribute('aria-controls')).textContent.includes('最多 64 条'),'script help omitted retention limit');
    scriptHelp.click();
    await wait(()=>scriptHelp.getAttribute('aria-expanded')==='false','script help did not close on second click');
    const scriptToggle=doc(main).querySelector('.script-record-toggle');
    assert(scriptToggle.textContent.endsWith('详情'),'collapsed script record copy changed');
    scriptToggle.click();
    await wait(()=>doc(main).querySelectorAll('.script-chain li').length===2,'verified script launch chain missing');
    assert(doc(main).querySelector('.script-record-detail').textContent.includes('/usr/bin/osascript'),'script executable missing');
    assert(scriptToggle.textContent.endsWith('收起'),'expanded script record copy changed');
    drawerLayout(scriptDrawer(),true);
    [...doc(main).querySelectorAll('.ant-drawer .ant-tabs-tab')].find(tab=>tab.textContent.includes('本次可见')).click();
    await wait(()=>doc(main).querySelectorAll('.script-record').length===1,'running script filter missing');
    [...doc(main).querySelectorAll('.ant-drawer .ant-tabs-tab')].find(tab=>tab.textContent.includes('认证窗口')).click();
    await wait(()=>doc(main).querySelector('.script-record-toggle')?.textContent.includes('来源待核实'),'authentication observation missing');
    doc(main).querySelector('.script-record-toggle').click();
    await wait(()=>doc(main).body.textContent.includes('不是已确认的发起方'),'candidate ambiguity missing');
    await wait(()=>doc(main).querySelector('.script-record-detail details'),'frozen script evidence missing');
    assert(doc(main).querySelector('.script-record-detail details').open,'the only source clue should open with its chain visible');
    assert(doc(main).querySelector('.script-record-detail').textContent.includes('/usr/bin/osascript'),'observed script chain missing');
    [...doc(main).querySelectorAll('button')].find(button=>button.textContent==='重看右上角提示').click();
    await wait(()=>main.messages.some(message=>message.method==='script_observer_replay'&&message.params.id==='auth-fixture'),'replay did not select the observed window');
    const keychainSwitch=doc(main).querySelector('[aria-label="识别钥匙串请求应用"]');
    assert(keychainSwitch.getAttribute('aria-checked')==='false','keychain source observation should default to off');
    assert(keychainSwitch.closest('.script-settings-bar')&&doc(main).getElementById(keychainSwitch.getAttribute('aria-describedby'))?.textContent.includes('辅助功能权限'),'keychain switch lost the permission description');
    keychainSwitch.click();
    await wait(()=>doc(main).querySelector('.script-record-toggle')?.textContent.includes('钥匙串访问 · Arc'),'keychain requester missing from authorization history');
    assert(doc(main).querySelector('.script-record-detail').textContent.includes('/usr/bin/osascript'),'keychain evidence replaced the independent script chain');
    assert(main.messages.filter(message=>message.method==='script_observer_config'&&message.params.keychainNames===true).length===1,'keychain observation should configure once');
    main.keychainNames=false;
    main.adminLabel=true;
    await wait(()=>doc(main).querySelector('.script-record-detail')?.textContent.includes('系统弹窗显示的请求方为 sfltool'),'administrator name should appear in the open record',600);
    main.adminResult=Date.now();
    await wait(()=>doc(main).querySelector('.script-record-detail')?.textContent.includes('/usr/bin/sfltool'),'authorization result should arrive without reopening the record',600);
    const authDetails=doc(main).querySelector('.script-record-detail').textContent;
    assert(authDetails.includes('25277')&&authDetails.includes('已授权'),'authorization detail omitted PID or result');
    main.adminLaunch=true;
    main.adminResult+=1;
    await wait(()=>doc(main).querySelector('.script-record-detail')?.textContent.includes('已核验启动链'),'verified requester chain should arrive without reopening the record',600);
    assert(doc(main).querySelector('.script-record-toggle').textContent.includes('FlowHub → osascript'),'authorization summary omitted the verified launcher');
    assert(doc(main).querySelectorAll('.script-record-detail .script-chain').length===1&&!doc(main).querySelector('.script-record-detail details'),'verified chain also appeared as a coincident clue');
    const observationSwitch=doc(main).querySelector('[aria-label="自动观察与右上角提示"]');observationSwitch.click();
    await wait(()=>observationSwitch.getAttribute('aria-checked')==='false','observer switch did not pause');
    assert(main.messages.filter(message=>message.method==='script_observer_config'&&message.params.enabled===false).length===1,'observer switch duplicated its write');
    for(const [width,theme] of [[1400,'light'],[600,'dark'],[380,'light']]){
      main.element.style.width=width+'px';
      doc(main).documentElement.dataset.theme=theme;
      doc(main).defaultView.dispatchEvent(new Event('flowhub-theme-change'));
      await wait(()=>Math.abs(scriptDrawer().getBoundingClientRect().width-Math.min(620,doc(main).defaultView.innerWidth))<1,'drawer width differs from viewport contract');
      const {height}=drawerLayout(scriptDrawer());
      for(const label of ['脚本记录','本次可见','认证窗口']){
        const tab=[...scriptDrawer().querySelectorAll('[role=tab]')].find(tab=>tab.textContent.includes(label));
        tab.click();
        await wait(()=>tab.getAttribute('aria-selected')==='true','script tab did not activate');
        assert(Math.abs(drawerLayout(scriptDrawer()).height-height)<1,'script tab changed drawer height');
      }
    }
    doc(main).documentElement.dataset.theme='dark';
    doc(main).defaultView.dispatchEvent(new Event('flowhub-theme-change'));
    doc(main).querySelector('.ant-drawer-close').click();
    await wait(()=>!doc(main).querySelector('.script-drawer'),'script drawer did not close');
    checks.push('script source drawer; source app; launch chain; recent/running records; close cleanup');
    doc(main).querySelector('button[aria-label="查看 Codex 进程"]').click();
    await wait(()=>doc(main).querySelector('input[aria-label="选择实例 PID 103"]'),'instance checkboxes missing');
    await wait(()=>doc(main).querySelector('.instance-list-table button.process-tag')?.title===fixtureService.restartHint,'verified service restart hint missing');
    main.element.style.height='640px';
    const history=()=>doc(main).querySelector('.resource-history');
    await wait(()=>history()?.querySelector('.fh-history-chart svg'),'saved history did not load');
    assert(history().querySelector('[role=tab][aria-selected=true]').textContent==='活跃足迹','default history metric changed');
    const historyTab=label=>[...history().querySelectorAll('[role=tab]')].find(tab=>tab.textContent===label);
    const historySvg=()=>history().querySelector('.fh-history-chart svg');
    historyTab('活跃足迹').focus();
    historyTab('活跃足迹').dispatchEvent(new main.element.contentWindow.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
    await wait(()=>doc(main).activeElement===historyTab('RSS')&&historySvg()?.getAttribute('aria-label')==='RSS历史曲线','segmented metric did not follow keyboard focus');
    const firstHeight=history().offsetHeight;
    for(const [label,value] of [['CPU','4.0%'],['RSS','1.50 GiB'],['活跃足迹','3.00 GiB']]){
      historyTab(label).click();await wait(()=>historySvg()?.getAttribute('aria-label')===label+'历史曲线','history metric did not switch');
      historySvg().dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));
      await wait(()=>history().querySelector('output')?.textContent.includes(value),'keyboard cursor lost selected metric');
      assert(Math.abs(history().offsetHeight-firstHeight)<2,`history metric ${label} changed outer size from ${firstHeight}px to ${history().offsetHeight}px`);
    }
    await wait(()=>doc(main).getElementById('process-detail-tabs-tab-pages'),'Codex context tab missing');
    const managementModal=()=>doc(main).querySelector('.process-detail-modal');
    const closeDetailButton=()=>managementModal().querySelector('.detail-header button[aria-label="关闭详情"]');
    const detailDismissed=()=>!managementModal()?.getBoundingClientRect().width||managementModal().classList.contains('ant-zoom-leave');
    const detailTab=key=>doc(main).getElementById('process-detail-tabs-tab-'+key);
    const trendToggle=()=>managementModal().querySelector('.trend-toggle');
    const trendRegion=()=>doc(main).getElementById('process-detail-trend');
    const trendPreference=()=>main.element.contentWindow.localStorage.getItem('flowhub.resource-monitor.trend-collapsed');
    const selectionTools=()=>managementModal().querySelector('.ant-tabs-extra-content .instance-selection-tools');
    const selectionStop=()=>selectionTools()?.querySelector('.instance-selection-stop');
    const selectionClear=()=>[...selectionTools().querySelectorAll('button')].find(button=>button.textContent==='清除');
    const activeTableBody=()=>managementModal().querySelector('.detail-tab-panel[aria-hidden=false] .detail-list-table .ant-table-body');
    const instanceRow=pid=>activeTableBody()?.querySelector(`input[aria-label="选择实例 PID ${pid}"]`)?.closest('tr');
    const instanceAction=(pid,label)=>[...(instanceRow(pid)?.querySelectorAll('.instance-row-actions button')??[])].find(button=>button.textContent===label);
    const instanceName=pid=>instanceRow(pid)?.querySelector('.name-link');
    const instanceMenu=pid=>doc(main).getElementById(instanceAction(pid,'更多')?.getAttribute('aria-controls'));
    const chooseInstanceAction=async(pid,label)=>{
      const trigger=instanceAction(pid,'更多');
      assert(trigger,`instance ${pid} has no action menu`);
      trigger.scrollIntoView({block:'nearest',inline:'nearest'});
      trigger.click();
      await wait(()=>instanceMenu(pid),'instance action menu did not open');
      const action=[...instanceMenu(pid).querySelectorAll('[role=menuitem]')].find(item=>item.textContent===label);
      assert(action&&!action.disabled,`instance ${pid} action ${label} is unavailable`);
      action.click();
      await wait(()=>!instanceMenu(pid),'instance action menu did not close after selection');
    };
    const rowDrawer=()=>doc(main).querySelector('.ant-drawer-open #resource-row-detail');
    const rowDrawerTitle=()=>rowDrawer()?.querySelector('.ant-drawer-title').textContent;
    const rowDrawerClose=()=>rowDrawer()?.querySelector('button[aria-label="关闭详情"]');
    const rowDrawerAction=label=>[...(rowDrawer()?.querySelectorAll('.ant-drawer-footer button')??[])]
      .find(button=>button.textContent===label);
    const processRow=pid=>activeTableBody()?.querySelector(`button[aria-label="结束 PID ${pid}"]`)?.closest('tr');
    const escape=element=>element.dispatchEvent(new main.element.contentWindow.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    const afterRowDrawerClose=async trigger=>{
      await wait(()=>!rowDrawer()&&doc(main).activeElement===trigger,'closing the row drawer did not restore focus');
      assert(!detailDismissed(),'closing the row drawer also closed the process detail modal');
      assert(!activeTableBody()?.querySelector('.row-detail-selected'),'closed row drawer left a highlighted row');
    };
    const refreshDetail=()=>doc(main).dispatchEvent(new main.element.contentWindow.Event('visibilitychange'));
    async function checkRowDrawerLayout({longBody=false}={}){
      const originalWidth=main.element.style.width,originalHeight=main.element.style.height;
      const originalTheme=doc(main).documentElement.dataset.theme;
      main.element.style.height='360px';
      const hit=element=>{
        const {x,y,width,height}=element.getBoundingClientRect();
        return element.contains(doc(main).elementFromPoint(x+width/2,y+height/2));
      };
      for(const width of [600,380]){
        main.element.style.width=width+'px';
        doc(main).documentElement.dataset.theme=width===600?'light':'dark';
        doc(main).defaultView.dispatchEvent(new Event('flowhub-theme-change'));
        await wait(()=>{
          const drawer=rowDrawer();
          const wrapper=drawer?.closest('.ant-drawer-content-wrapper');
          if(wrapper)finishMotion(wrapper);
          return drawer&&doc(main).defaultView.innerWidth===width&&Math.abs(drawer.getBoundingClientRect().right-width)<1;
        },'row drawer did not settle at '+width);
        const drawer=rowDrawer(),wrapper=drawer.closest('.ant-drawer-content-wrapper');
        const rect=drawer.getBoundingClientRect(),body=drawer.querySelector('.row-detail-scroll');
        const footer=drawer.querySelector('.ant-drawer-footer');
        assert(Math.abs(rect.width-Math.min(460,width))<1&&rect.left>=-1&&rect.bottom<=360,'row drawer exceeded its viewport at '+width);
        assert(wrapper.scrollWidth<=wrapper.clientWidth+1&&body.scrollWidth<=body.clientWidth+1,'row drawer overflowed horizontally at '+width);
        assert(rowDrawerClose()&&hit(rowDrawerClose()),'drawer close button is missing or covered at '+width);
        const footerTop=footer.getBoundingClientRect().top;
        const buttons=[...footer.querySelectorAll('button')];
        if(longBody){
          assert(body.scrollHeight>body.clientHeight&&body.clientHeight>0,'long drawer attributes are not scrollable at '+width);
          body.scrollTop=body.scrollHeight;
          assert(body.scrollTop>0,'drawer attributes could not scroll at '+width);
        }
        assert(footerTop>=body.getBoundingClientRect().bottom&&footerTop===footer.getBoundingClientRect().top
          &&buttons.length>0&&buttons.every(hit),'drawer footer was clipped, covered or moved while scrolling at '+width);
        body.scrollTop=0;
      }
      main.element.style.width=originalWidth;
      main.element.style.height=originalHeight;
      doc(main).documentElement.dataset.theme=originalTheme;
      doc(main).defaultView.dispatchEvent(new Event('flowhub-theme-change'));
    }
    for(const width of [1400,600,380])for(const theme of ['light','dark']){
      main.element.style.width=width+'px';doc(main).documentElement.dataset.theme=theme;
      doc(main).defaultView.dispatchEvent(new Event('flowhub-theme-change'));
      await new Promise(done=>setTimeout(done,20));
      finishMotion(managementModal());
      assert(history().querySelector('.resource-history-plot').scrollHeight<240,'history plot is unbounded');
      await wait(()=>{
        const chartSvg=historySvg(),chartRect=chartSvg.getBoundingClientRect(),vb=chartSvg.viewBox.baseVal;
        return Math.abs(chartRect.width/chartRect.height-vb.width/vb.height)<0.05;
      },`history chart SVG proportions did not settle at ${width}px ${theme}`);
      assert(doc(main).querySelectorAll('.resource-history').length===1,'duplicate history block');
      const viewport=`${width}px ${theme}`;
      const toolbar=history().querySelector('.resource-history-toolbar');
      const summaryTools=managementModal().querySelector('.detail-summary-tools');
      const actions=toolbar.querySelector('.resource-history-retention');
      const segments=toolbar.querySelector('.resource-history-segments');
      const toggle=trendToggle();
      assert(toolbar.contains(toggle)&&!summaryTools.contains(toggle)&&actions.lastElementChild===toggle
        &&toggle.textContent==='收起趋势图'&&toggle.getAttribute('aria-controls')===trendRegion().id,'expanded trend toggle has wrong owner or state');
      const retentionButton=actions.querySelector('.system-history-retention[aria-haspopup=dialog]');
      const range=actions.firstElementChild;
      assertToolbarRow(toolbar,[retentionButton,actions.querySelector('.info-popover-trigger'),toggle],`history actions at ${viewport}`);
      const rangeBox=range.getBoundingClientRect(),retentionBox=retentionButton.getBoundingClientRect();
      assert(rangeBox.width>0&&(rangeBox.right<=retentionBox.left+1||rangeBox.bottom<=retentionBox.top+1),'time range overlaps retention');
      assert(Math.abs(toggle.getBoundingClientRect().right-toolbar.getBoundingClientRect().right)<1,`history toggle is not right-aligned at ${viewport}`);
      const tabItems=[...segments.querySelectorAll('[role=tab]')];
      assertToolbarRow(segments,tabItems,`history segments at ${viewport}`);
      const computed=element=>doc(main).defaultView.getComputedStyle(element);
      const selectedMetric=historyTab('活跃足迹');
      finishMotion(selectedMetric);
      const segmentStyle=computed(segments),selectedStyle=computed(selectedMetric);
      assert(segmentStyle.borderRadius==='7px'&&segmentStyle.borderBottomWidth==='0px'
        &&segmentStyle.backgroundColor!=='rgba(0, 0, 0, 0)'&&selectedStyle.backgroundColor!==segmentStyle.backgroundColor
        &&selectedStyle.backgroundColor!=='rgba(0, 0, 0, 0)'&&selectedStyle.borderBottomWidth===selectedStyle.borderTopWidth
        &&selectedStyle.borderBottomColor===selectedStyle.borderTopColor,`history indicator is not a segmented control at ${viewport}`);
      assert(managementModal().querySelector('.detail-tabs .ant-tabs-ink-bar')?.getBoundingClientRect().height>0,`main tabs lost their underline at ${viewport}`);
      const actionBox=actions.getBoundingClientRect(),segmentsBox=segments.getBoundingClientRect();
      assert(actionBox.left>=segmentsBox.right-.5||actionBox.top>=segmentsBox.bottom-.5,`history action row overlaps segments at ${viewport}`);
      toggle.focus();toggle.click();
      await wait(()=>summaryTools.contains(trendToggle())&&doc(main).activeElement===trendToggle(),'focus did not follow collapsed toggle');
      assert(trendToggle().textContent==='展开趋势图'&&trendToggle().getAttribute('aria-expanded')==='false'
        &&trendToggle().getAttribute('aria-controls')===trendRegion().id&&trendRegion().hidden&&trendPreference()==='true','collapsed trend state was not persisted');
      assertToolbarRow(summaryTools,[summaryTools.querySelector('.info-popover-trigger'),trendToggle()],`summary at ${viewport}`);
      assert(Math.abs(trendToggle().getBoundingClientRect().right-summaryTools.getBoundingClientRect().right)<1,`expand button is not right-aligned at ${viewport}`);
      const historyReads=()=>main.messages.filter(m=>m.method==='resource_history').length;
      const beforeExpand=historyReads();
      trendToggle().click();
      await wait(()=>historyReads()>beforeExpand,'expanded trend did not refresh');
      await wait(()=>toolbar.contains(trendToggle())&&doc(main).activeElement===trendToggle(),'focus did not follow expanded toggle');
      assert(!trendRegion().hidden&&trendToggle().getAttribute('aria-expanded')==='true'&&trendPreference()==='false'
        &&historyTab('活跃足迹').getAttribute('aria-selected')==='true','expanding trend lost its state or metric');
      const body=doc(main).querySelector('.process-detail-modal .ant-modal-body');
      assert(body.clientHeight>0&&body.scrollHeight<=body.clientHeight+1,'modal body should stay fixed');
      assert(body.scrollWidth<=body.clientWidth+1,'detail needs page-level horizontal scrolling');
      const header=body.querySelector('.detail-header'),close=closeDetailButton();
      const closeRect=close.getBoundingClientRect(),iconRect=close.querySelector('svg').getBoundingClientRect();
      const centerY=rect=>rect.top+rect.height/2;
      assert(!managementModal().querySelector('.ant-modal-close'),'native modal close button still renders');
      assert(close.offsetWidth===28&&close.offsetHeight===28&&Math.abs(closeRect.right-header.getBoundingClientRect().right)<1,'close control is not 28×28 at the right edge');
      assert(Math.abs(centerY(closeRect)-centerY(header.querySelector('.detail-title').getBoundingClientRect()))<1,'close control and app identity are misaligned');
      assert(Math.abs(centerY(closeRect)-centerY(iconRect))<1&&Math.abs(closeRect.left+closeRect.width/2-(iconRect.left+iconRect.width/2))<1,'close icon is not centered');
      if(width===1400){
        assert([...header.querySelectorAll('button')].every(button=>Math.abs(centerY(closeRect)-centerY(button.getBoundingClientRect()))<1),'desktop header actions do not share a centerline');
        assert(!header.querySelector('.detail-stop')&&header.querySelector('.detail-more[aria-haspopup=menu]'),'destructive action should be isolated in the application menu');
      }
      const table=activeTableBody();
      assert(body.querySelector('.detail-list-table .ant-table-header thead')&&table?.querySelector('tbody .ant-table-row'),'instance table lost its fixed headers or rows');
      const outerHeight=managementModal().offsetHeight;
      const outerWidth=managementModal().offsetWidth;
      for(const key of ['processes','pages','instances']){
        detailTab(key).click();
        await wait(()=>detailTab(key).getAttribute('aria-selected')==='true','detail tab did not activate');
        assert(managementModal().offsetHeight===outerHeight&&managementModal().offsetWidth===outerWidth,`detail tabs changed modal size at ${viewport}: ${key}`);
      }
      assert(!selectionTools(),'instance toolbar appeared without a selection');
      instanceRow(101).querySelector('input').click();
      await wait(()=>selectionStop()&&!selectionStop().disabled,'selected instance did not expose the nearby stop action');
      const selection=selectionTools();
      assert(selection.firstElementChild.textContent==='已选 1 个','selection count is incorrect');
      const nav=managementModal().querySelector('.detail-tabs > .ant-tabs-nav');
      assertToolbarRow(nav,[selection.firstElementChild,selectionClear(),selectionStop()],`instance selection at ${viewport}`);
      const tabsBox=nav.querySelector('.ant-tabs-nav-wrap').getBoundingClientRect(),selectionBox=selection.getBoundingClientRect();
      assert(selectionBox.left>=tabsBox.right-.5||selectionBox.top>=tabsBox.bottom-.5,`instance selection overlaps main tabs at ${viewport}`);
      selectionClear().click();
      await wait(()=>!selectionTools()&&instanceRow(101)?.querySelector('input').checked===false,'clear did not reset the instance selection');
      if(activeTableBody().clientWidth<560){
        const activeBody=activeTableBody();
        activeBody.scrollLeft=activeBody.scrollWidth;
        assert(activeBody.scrollLeft>0,'narrow table cannot scroll to its operation column');
        activeBody.scrollLeft=0;
      }
    }
    const closeByKeyboard=closeDetailButton();
    closeByKeyboard.focus();
    assert(doc(main).activeElement===closeByKeyboard,'detail close button could not receive focus');
    closeByKeyboard.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    await wait(detailDismissed,'Escape did not dismiss the detail modal');
    doc(main).querySelector('button[aria-label="查看 Codex 进程"]').click();
    await wait(()=>!detailDismissed()&&detailTab('processes'),'detail did not reopen after Escape');
    checks.push('28×28 detail close control; centered icon and header alignment at 1400/600/380; destructive action spacing; keyboard focus and Escape');
    checks.push('segmented CPU/footprint/RSS and keyboard cursor; trend toggle placement, focus and preference; aligned trend and selection controls at 1400/600/380 in light/dark');
    main.element.style.width='380px';
    detailTab('processes').click();
    await wait(()=>activeTableBody()?.querySelector('.name-link'),'process table missing');
    const processTableHeader=managementModal().querySelector('.detail-tab-panel[aria-hidden=false] .ant-table-header');
    const filter=managementModal().querySelector('[aria-label="进程快捷筛选"]');
    const sortHeader=[...processTableHeader.querySelectorAll('th')].find(th=>th.textContent.includes('内存足迹'));
    assert(sortHeader.getAttribute('aria-sort')==='descending','process default footprint sort missing');
    sortHeader.click();
    await wait(()=>sortHeader.getAttribute('aria-sort')==='ascending','process sorter did not respond');
    const lock=()=>managementModal().querySelector('.lock-process-order');
    lock().click();await wait(()=>lock().getAttribute('aria-pressed')==='true','process order lock missing');
    lock().click();
    const processNameButton=processRow(102).querySelector('.name-link');
    assert(processNameButton.title.includes('查看详情')&&processRow(102).lastElementChild.textContent==='结束','process row lost its name hint or has extra actions');
    finishMotion(managementModal());
    processNameButton.focus({preventScroll:true});
    const tableGeometry=()=>[processTableHeader.offsetTop,filter.offsetTop,activeTableBody().querySelector('tbody').offsetHeight];
    const beforeDrawer=tableGeometry();
    processNameButton.click();
    await wait(()=>rowDrawerTitle()?.endsWith('PID 102')&&rowDrawer().textContent.includes('当前父进程'),'process name did not open the drawer');
    assert(processNameButton.getAttribute('aria-haspopup')==='dialog'&&processNameButton.getAttribute('aria-controls')===rowDrawer().id
      &&processRow(102).classList.contains('row-detail-selected')&&!processRow(101).classList.contains('row-detail-selected'),'process drawer selection or dialog semantics missing');
    assert(rowDrawer().getAttribute('role')==='dialog','process drawer is missing its dialog role');
    await wait(()=>rowDrawer().contains(doc(main).activeElement),'process drawer did not take focus');
    const afterDrawer=tableGeometry();
    assert(beforeDrawer.every((value,index)=>Math.abs(value-afterDrawer[index])<1),
      `opening the drawer changed table geometry: ${beforeDrawer} → ${afterDrawer}`);
    const longCwd='/Users/example/projects/'+('unbroken-directory-name'.repeat(18))+'/live-worker';
    const updatedProcess={...fixtureProcesses[1],cwd:longCwd,cpu:17.2};
    main.drawerGroup={...fixtureGroup,processes:[fixtureProcesses[0],updatedProcess,fixtureProcesses[2]]};
    const pollStart=main.messages.length;
    await wait(()=>rowDrawer()?.textContent.includes(longCwd)&&rowDrawer().textContent.includes('17.2%'),'process drawer did not follow the scheduled sample',750);
    assert(main.messages.slice(pollStart).some(message=>message.method==='group_detail')
      &&!main.messages.slice(pollStart).some(message=>message.method==='refresh_summary'),'drawer refresh did not use the normal detail poll');
    await checkRowDrawerLayout({longBody:true});
    main.drawerGroup={...fixtureGroup,processes:[fixtureProcesses[0],fixtureProcesses[2]],instances:[fixtureGroup.instances[0],fixtureGroup.instances[2]]};
    main.drawerElsewhere=[updatedProcess];
    refreshDetail();
    await wait(()=>rowDrawer()?.querySelector('[role=status]').textContent.includes('已移到其他分组'),'process drawer did not show that the selected process moved');
    assert(rowDrawerAction('结束').disabled,'moved process could still be ended');
    delete main.drawerElsewhere;
    refreshDetail();
    await wait(()=>rowDrawer()?.querySelector('[role=status]').textContent.includes('已退出'),'process drawer did not show that the selected process exited');
    const processDrawerClose=rowDrawerClose();
    processDrawerClose.focus();
    escape(processDrawerClose);
    await afterRowDrawerClose(processNameButton);
    delete main.drawerGroup;
    refreshDetail();
    const nextProcessDetails=processRow(101).querySelector('.name-link');
    nextProcessDetails.click();
    await wait(()=>rowDrawerTitle()?.endsWith('PID 101'),'process name did not switch the drawer target');
    rowDrawerClose().click();
    await afterRowDrawerClose(nextProcessDetails);
    checks.push('process drawer opens from row names, tracks scheduled updates and moved/exited identities, keeps table height, wraps paths at 600/380, and restores focus after Escape and close');
    const detailHelp=managementModal().querySelector('[aria-label="口径与归组"]');
    assert(detailHelp&&!managementModal().querySelector('.fh-help__trigger')&&doc(main).defaultView.getComputedStyle(detailHelp).borderTopWidth==='0px','detail accounting help should use borderless InfoPopover');
    detailHelp.click();
    await wait(()=>detailHelp.getAttribute('aria-expanded')==='true'&&doc(main).getElementById(detailHelp.getAttribute('aria-controls'))?.textContent.includes('归组依据'),'detail accounting help did not open');
    detailHelp.click();
    await wait(()=>detailHelp.getAttribute('aria-expanded')==='false','detail accounting help did not close');
    const historyHelp=history().querySelector('[aria-label="资源历史说明"]');
    assert(historyHelp&&history().querySelector('.resource-history-retention').contains(historyHelp),'history help should sit beside retention selector');
    historyHelp.click();
    await wait(()=>historyHelp.getAttribute('aria-expanded')==='true'&&doc(main).getElementById(historyHelp.getAttribute('aria-controls'))?.textContent.includes('采样频率'),'history help did not open');
    historyHelp.click();
    await wait(()=>historyHelp.getAttribute('aria-expanded')==='false','history help did not close');
    detailTab('instances').click();
    await wait(()=>activeTableBody()?.querySelector('input[aria-label="选择实例 PID 103"]'),'return to instance table failed');
    assert(!rowDrawer()&&instanceName(101).getAttribute('aria-expanded')==='false'&&instanceName(101).title.includes('查看详情'),'instance name hint or collapsed drawer state missing');
    assert(!instanceRow(101).textContent.includes('Fixture Launcher')&&!instanceRow(101).textContent.includes('/Applications/'),'instance summary leaked full source or executable path');
    assert(instanceRow(102).querySelector('.process-row-clue').textContent.includes('启动 · start.mjs')&&!instanceRow(102).textContent.includes(projectEntry),'instance summary did not shorten the entry path');
    instanceName(101).focus();
    assert(doc(main).activeElement===instanceName(101),'instance name could not receive focus');
    instanceName(101).click();
    await wait(()=>rowDrawer()?.textContent.includes(fixtureService.label),'instance name did not open its registered service details');
    assert(instanceName(101).getAttribute('aria-expanded')==='true'&&instanceName(101).getAttribute('aria-haspopup')==='dialog'
      &&instanceName(101).getAttribute('aria-controls')===rowDrawer().id&&instanceRow(101).classList.contains('row-detail-selected')
      &&rowDrawer().textContent.includes(fixtureService.restartHint)
      &&rowDrawer().textContent.includes(fixtureProcesses[0].executable)&&rowDrawer().textContent.includes('verified launch chain')
      &&rowDrawer().textContent.includes(new main.element.contentWindow.Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(fixtureProcesses[0].started/1000)),'instance detail fields are incomplete');
    await checkRowDrawerLayout();
    rowDrawerClose().click();
    await afterRowDrawerClose(instanceName(101));

    instanceName(102).click();
    await wait(()=>rowDrawer()?.textContent.includes(projectEntry)&&rowDrawerTitle().endsWith('PID 102'),'instance name did not switch to the selected row');
    assert(instanceName(101).getAttribute('aria-expanded')==='false'&&instanceRow(102).classList.contains('row-detail-selected'),'instance selection did not follow drawer');
    main.drawerGroup={...fixtureGroup,instances:fixtureGroup.instances.map(instance=>instance.root.pid===102?{...instance,cpu:33.3}:instance)};
    await wait(()=>rowDrawer()?.textContent.includes('33.3%'),'instance drawer did not follow the scheduled sample',750);
    delete main.drawerGroup;
    rowDrawerAction('查看进程').click();
    await afterRowDrawerClose(detailTab('processes'));
    await wait(()=>detailTab('processes').getAttribute('aria-selected')==='true'&&activeTableBody()?.textContent.includes('PID 102'),'view processes did not select the target instance');
    assert(activeTableBody().querySelectorAll('.ant-table-row').length===1&&!activeTableBody().textContent.includes('PID 101'),'view processes included another instance');
    [...managementModal().querySelectorAll('.detail-toolbar button')].find(button=>button.textContent==='选择其他实例').click();
    await wait(()=>instanceRow(103),'return from filtered processes failed');
    instanceRow(101).querySelector('button.process-tag').click();
    const instanceServiceDrawer=()=>doc(main).querySelector('.background-service-drawer');
    await wait(()=>instanceServiceDrawer()?.textContent.includes(fixtureService.label),'instance background-service shortcut failed');
    instanceServiceDrawer().querySelector('.ant-drawer-close').click();
    await wait(()=>!instanceServiceDrawer(),'instance background-service drawer did not close');
    checks.push('instance drawer switches rows, updates from scheduled samples, fits 600/380, preserves full source details and navigates to instance-scoped processes');
    checks.push('stable detail tabs; process sorting and lock; fixed table header and filter');
    const retention=()=>history().querySelector('.system-history-retention[aria-haspopup=dialog]');
    const week=()=>doc(main).querySelector('.ant-modal input[type=radio][value="168"]');
    retention().click();await wait(week,'retention options missing');
    const options=week().closest('.fh-segments--radio');
    assert(options?.closest('.resource-panel')&&options.querySelectorAll('input[type=radio]').length===2,'retention choices must share the panel layout');
    const labels=[...options.querySelectorAll('label')];
    assert(labels.length===2 && labels.every(label=>label.control && label.lastElementChild.offsetHeight>=24),
      'retention segments must expose two labelled targets');
    assert(labels[0].offsetHeight===labels[1].offsetHeight,'retention segments should align');
    week().closest('label').click();
    const applyRetention=()=>week().closest('.ant-modal').querySelector('.ant-btn-primary');
    await wait(()=>!applyRetention().disabled,'retention save disabled');
    const cancelRetention=week().closest('.ant-modal').querySelector('.ant-modal-close');
    cancelRetention.click();
    const keepRetention=()=>[...doc(main).querySelectorAll('dialog[open] button')].find(b=>b.textContent==='继续编辑');
    await wait(()=>keepRetention() && doc(main).activeElement===keepRetention(),'retention discard default focus missing');
    keepRetention().click();
    await wait(()=>!keepRetention() && week()?.checked,'retention choice lost after continuing');
    applyRetention().click();
    await wait(()=>retention().textContent.includes('7 天'),'retention save was not reflected');
    assert(main.messages.some(m=>m.method==='resource_history_settings'&&m.params.hours===168),'retention did not use persistent API');
    checks.push('history retention save');
    const rootCheckbox=doc(main).querySelector('input[aria-label="选择实例 PID 103"]');
    const rootReason='root 进程：当前授权仅用于采集，不支持结束。';
    const rootAction=instanceAction(103,'结束');
    assert(rootCheckbox.disabled&&rootAction.disabled&&rootAction.title===rootReason&&instanceRow(103).textContent.includes('受保护'),'root instance must remain protected with an explanation');
    assert(!instanceRow(103).textContent.includes(rootReason),'full protection reason overflowed into the summary');
    instanceName(103).click();
    await wait(()=>rowDrawer()?.textContent.includes(rootReason),'protected instance drawer omitted its protection reason');
    assert(rowDrawerAction('结束实例').disabled&&rowDrawerAction('结束实例').title===rootReason,'protected drawer action lost its disabled reason');
    escape(rowDrawerClose());
    await afterRowDrawerClose(instanceName(103));
    const moreActions=()=>managementModal()?.querySelector('.detail-more');
    const detailAction=label=>[...(doc(main).getElementById(moreActions()?.getAttribute('aria-controls'))?.querySelectorAll('[role=menuitem]')??[])].find(item=>item.textContent===label);
    async function openActions(){
      await wait(()=>!detailDismissed()&&moreActions()&&!moreActions().disabled,'application actions not ready');
      moreActions().click();
      await wait(()=>moreActions()?.getAttribute('aria-expanded')==='true','application menu did not open');
    }
    await openActions();
    assert(detailAction('后台服务 (1)'),'matched application service shortcut missing');
    const allStop=()=>detailAction('终止全部');
    assert(allStop(),'initial bulk label missing');
    const frameWidth=main.element.style.width,frameHeight=main.element.style.height;
    const review=()=>doc(main).querySelector('.terminate-review .ant-modal-container');
    const reviewButtons=()=>[...review().querySelectorAll('.ant-modal-footer button')];
    const cancelReviewButton=()=>reviewButtons().find(button=>button.textContent.replace(/\s/g,'')==='取消');
    const centered=height=>{
      const box=review()?.getBoundingClientRect();
      return box&&box.top>0&&Math.abs(box.top-(height-box.bottom))<=2;
    };
    main.element.style.width='845px';
    main.element.style.height='531px';
    main.bulkTargetCount=12;
    allStop().click();
    await wait(()=>review()?.querySelectorAll('.confirm-target').length===12,'bulk review did not show the 12 targets');
    for(const [width,height] of [[845,531],[380,360]]){
      main.element.style.width=width+'px';
      main.element.style.height=height+'px';
      await wait(()=>doc(main).defaultView.innerHeight===height&&centered(height),'bulk review was not centered at '+width+'×'+height);
      const targets=review().querySelector('.confirm-targets');
      assert(targets.scrollHeight>targets.clientHeight,'long list did not scroll within the modal');
      targets.scrollTop=targets.scrollHeight;
      assert(targets.lastElementChild.getBoundingClientRect().bottom<=targets.getBoundingClientRect().bottom+1,'last target could not be scrolled into view');
      assert(reviewButtons().every(button=>{
        const rect=button.getBoundingClientRect();
        return rect.top>=0&&rect.bottom<height&&rect.left>=0&&rect.right<=width;
      }),'confirmation buttons were clipped at '+width+'×'+height);
    }
    cancelReviewButton().click();
    await openActions();
    await wait(()=>allStop()&&!allStop().disabled,'cancel did not release the bulk action');
    moreActions().click();
    delete main.bulkTargetCount;
    main.element.style.width=frameWidth;
    main.element.style.height=frameHeight;
    checks.push('bulk confirmation centered at 845×531 and 380×360; long list scrolls with both footer actions visible');
    doc(main).querySelector('.ant-modal .ant-table-thead input[type="checkbox"]').click();
    await wait(()=>selectionStop()?.textContent==='结束所选'&&selectionTools().textContent.includes('已选 2 个'),'checkbox selection did not change nearby bulk action');
    assert(!rootCheckbox.checked,'select all included root instance');
    selectionStop().click();
    await wait(()=>review()?.querySelectorAll('.confirm-target').length===2
      &&review().textContent.includes('结束这 2 个运行实例？'),'selected review did not show the two targets');
    const bulkRequest=main.messages.findLast(message=>message.method==='terminate_preview');
    assert(JSON.stringify(bulkRequest.params.instanceIds)===JSON.stringify(['instance-101','instance-102']),'bulk preview scope includes unselected/protected instances');
    assert(selectionStop().disabled,'selected stop was still enabled during review');
    const cancelReview=cancelReviewButton();
    assert(cancelReview,'bulk review cancel button missing');
    await wait(()=>!cancelReview.disabled,'bulk review remained busy');cancelReview.click();
    await wait(()=>selectionStop()&&!selectionStop().disabled,'cancel did not release the selected action');
    assert(!main.messages.some(message=>message.method==='terminate_confirm'),'cancelling the selected preview executed termination');
    main.failMethod='terminate_preview';
    selectionStop().click();
    await wait(()=>doc(main).querySelector('.detail-modal .request-diagnostics'),'failed request details missing');
    const failure=main.messages.findLast(message=>message.method==='terminate_preview');
    const diagnostic=doc(main).querySelector('.detail-modal .request-diagnostics');diagnostic.querySelector('summary').click();
    const report=diagnostic.querySelector('textarea');
    assert(report.value.includes(failure.id)&&report.value.includes('terminate_preview')&&report.value.includes('main'),'copyable request correlation missing');
    assert(!diagnostic.closest('.ant-alert').textContent.includes('Error: fixture'),'raw Error prefix is still shown');
    await wait(()=>main.messages.some(message=>message.method==='diagnostic_event'&&message.params.traceId===failure.id),'UI trace does not match diagnostic event');
    let copied='';Object.defineProperty(main.element.contentWindow.navigator,'clipboard',{configurable:true,value:{writeText:async text=>{copied=text;}}});
    diagnostic.querySelector('button').click();await wait(()=>copied===report.value&&diagnostic.querySelector('button').dataset.copyStatus==='copied','copy action did not finish copying report');
    Object.defineProperty(main.element.contentWindow.navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('clipboard denied');}}});
    diagnostic.querySelector('button').click();await wait(()=>doc(main).activeElement===report,'clipboard fallback did not focus report');
    assert(report.selectionStart===0&&report.selectionEnd===report.value.length,'clipboard fallback did not select report');
    checks.push('request method/elapsed/trace; matched diagnostic event; copy and clipboard-denied fallback');
    closeDetailButton().click();
    await wait(()=>modalClosed(managementModal()),'detail modal still covers the system management trigger');
    checks.push('instance select-all; dynamic bulk label; explicit preview scope; visible root restriction; cancellation');
    await chooseManagementItem('后台服务');
    await wait(()=>doc(main).querySelector('.background-service-record'),'background service drawer missing');
    const serviceDrawer=()=>doc(main).querySelector('.background-service-drawer');
    const serviceAction=label=>[...(serviceDrawer()?.querySelectorAll('button')??[])].find(button=>button.textContent===label);
    drawerLayout(serviceDrawer());
    searchDrawer(serviceDrawer(),'搜索后台服务','not registered');
    await wait(()=>!serviceAction('暂停服务'),'service search kept a mismatched row');
    searchDrawer(serviceDrawer(),'搜索后台服务',' 101 ');
    await wait(()=>serviceAction('暂停服务'),'service PID search did not find its running entry');
    assert(serviceDrawer().querySelector('details').textContent.includes('进程启动时间'),'running service did not disclose its start time');
    await chooseDrawerStatus(serviceDrawer(),'后台服务状态','运行中');
    serviceAction('刷新').click();await wait(()=>main.serviceReading,'background refresh did not start');
    serviceAction('暂停服务').click();await wait(()=>doc(main).body.textContent.includes('停止这个后台服务？'),()=>`service stop review missing: drawer=${serviceDrawer()?.innerHTML.slice(0,400)} modals=${[...doc(main).querySelectorAll('.ant-modal-title')].map(el=>el.textContent).join('|')}`);
    assert(doc(main).body.textContent.includes('暂停仅限当前会话，自启动设置保留。'),'stop review omitted the effect on startup policy');
    assert(!main.messages.some(message=>message.method==='service_confirm'),'opening service review executed an action');
    let serviceConfirm=[...doc(main).querySelectorAll('.ant-modal-footer button')].find(button=>button.textContent.replace(/\s/g,'')==='确认停止服务');
    await wait(()=>serviceConfirm&&!serviceConfirm.disabled,'service confirmation remained disabled');
    await checkReviewLayout(main,serviceConfirm,{scrolls:true});
    serviceConfirm.click();
    await wait(()=>managementTrigger.textContent==='系统管理 (1)','background list did not refresh paused count');
    assert(!serviceAction('恢复')&&!serviceAction('暂停服务'),'running and PID filters kept the paused row');
    searchDrawer(serviceDrawer(),'搜索后台服务','fixture-service');
    await chooseDrawerStatus(serviceDrawer(),'后台服务状态','已暂停');
    await wait(()=>serviceAction('恢复'),'paused service disappeared with its process');
    serviceDrawer().querySelector('.ant-drawer-close').click();await wait(()=>!serviceDrawer(),'service drawer did not close');
    await chooseManagementItem('后台服务 (1 已暂停)');
    await wait(()=>serviceAction('恢复'),'paused service was not recoverable after reopening');
    await chooseDrawerStatus(serviceDrawer(),'后台服务状态','已暂停');
    serviceAction('恢复').click();
    await wait(()=>doc(main).body.textContent.includes('恢复这个后台服务？'),'service resume review missing');
    serviceConfirm=[...doc(main).querySelectorAll('.ant-modal-footer button')].find(button=>button.textContent.replace(/\s/g,'')==='确认恢复启动');
    await wait(()=>serviceConfirm&&!serviceConfirm.disabled,'resume confirmation remained disabled');serviceConfirm.click();
    await wait(()=>serviceAction('刷新')&&!serviceAction('刷新').disabled,'service review is still pending');
    await chooseDrawerStatus(serviceDrawer(),'后台服务状态','运行中');
    await wait(()=>serviceAction('暂停服务'),'restored service did not return to running state');
    assert(main.messages.filter(message=>message.method==='service_confirm').length===2,'service actions were duplicated');
    assert(!main.messages.some(message=>message.method==='terminate_confirm'),'service control used process termination');
    assert(serviceDrawer().textContent.includes('重新登录或重启后'),'pause scope was missing from the service drawer');
    main.includeOrdinaryServices=true;
    await chooseDrawerStatus(serviceDrawer(),'后台服务状态','全部');
    searchDrawer(serviceDrawer(),'搜索后台服务','homebrew.mxcl.');
    serviceAction('刷新').click();
    await wait(()=>serviceAction('一键暂停 (2)'),'Homebrew batch action missing');
    searchDrawer(serviceDrawer(),'搜索后台服务','redis');
    await wait(()=>serviceAction('一键暂停 (1)'),'batch action did not follow the filtered scope');
    searchDrawer(serviceDrawer(),'搜索后台服务','endpoint-protection');
    await wait(()=>serviceDrawer().textContent.includes('当前列表没有可一键暂停的普通后台服务。'),'ineligible service did not explain the missing batch action');
    searchDrawer(serviceDrawer(),'搜索后台服务','');
    await wait(()=>serviceAction('一键暂停 (4)'),'clearing the filter did not restore the eligible scope');
    const batchStart=main.messages.length;
    serviceAction('一键暂停 (4)').focus();
    serviceAction('一键暂停 (4)').click();
    const batchReview=()=>[...doc(main).querySelectorAll('[role="dialog"]')].find(dialog=>dialog.textContent.includes('暂停 4 项后台服务？'));
    await wait(batchReview,'batch review missing');
    assert(fixtureOrdinaryServices.every(service=>batchReview().textContent.includes(service.label))&&!batchReview().textContent.includes(fixtureService.label)&&!batchReview().textContent.includes(fixtureSecurityService.label),'batch review expanded beyond the recognized service scope');
    assert(!main.messages.slice(batchStart).some(message=>message.method.startsWith('service_')),'opening the batch review called a write path');
    const batchConfirm=[...batchReview().querySelectorAll('button')].find(button=>button.textContent.replace(/\s/g,'')==='确认暂停');
    await checkReviewLayout(main,batchConfirm);
    batchConfirm.click();
    await wait(()=>serviceDrawer()?.textContent.includes('已暂停 4 项'),'batch result missing');
    const batchCalls=main.messages.slice(batchStart).filter(message=>message.method==='service_preview');
    assert(batchCalls.map(message=>message.params.id).join(',')===fixtureOrdinaryServices.map(service=>service.id).join(','),'batch paused another service');
    await wait(()=>fixtureOrdinaryServices.every(service=>service.paused)&&fixtureService.loaded&&fixtureSecurityService.loaded&&!serviceAction('一键暂停 (4)')&&serviceDrawer().querySelector('.ant-drawer-close:enabled'),'batch did not refresh the reviewed rows');
    serviceDrawer().querySelector('.ant-drawer-close').click();await wait(()=>!serviceDrawer(),'service drawer did not close after resume');
    checks.push('service restart hints; explicit stop/resume reviews; paused rows survive closing; exact service tokens; reviewed batch of local servers and ordinary app helpers; no PID termination');
    const startupStart=main.messages.length;
    await chooseManagementItem('自启动');
    const startupDrawer=()=>doc(main).querySelector('.startup-drawer');
    const startupAction=label=>[...(startupDrawer()?.querySelectorAll('button')??[])].find(button=>button.textContent===label);
    const startupRow=name=>[...(startupDrawer()?.querySelectorAll('article')??[])].find(row=>row.querySelector('strong')?.textContent===name);
    const startupConfirm=label=>[...doc(main).querySelectorAll('.ant-modal-footer button')].find(button=>button.textContent.replace(/\s/g,'')===label);
    await wait(()=>startupAction('关闭'),'startup state missing');
    assert(startupDrawer().textContent.includes('MySQL已开启')&&startupDrawer().textContent.includes('OneDrive已开启'),'startup statuses missing');
    drawerLayout(startupDrawer(),true);
    const blockedRow=startupRow(vivoLogin.name);
    assert([...blockedRow.querySelectorAll('p')].some(paragraph=>paragraph.textContent===vivoLogin.blockedReason&&!paragraph.closest('.startup-row-actions'))&&!blockedRow.querySelector('button'),'pre-login vivo restriction must be in the read-only card body');
    searchDrawer(startupDrawer(),'搜索自启动项',' MXCL.MYSQL ');
    await chooseDrawerStatus(startupDrawer(),'自启动状态','已关闭');
    await wait(()=>!startupRow('MySQL'),'disabled startup filter retained an enabled row');
    await chooseDrawerStatus(startupDrawer(),'自启动状态','已开启');
    await wait(()=>startupRow('MySQL')&&startupDrawer().querySelectorAll('article').length===1,'startup ID and state search did not isolate MySQL');
    await chooseDrawerStatus(startupDrawer(),'自启动状态','全部');
    startupAction('关闭').click();
    await wait(()=>startupConfirm('确认关闭'),'startup confirmation missing');
    assert(!main.messages.slice(startupStart).some(message=>message.method==='startup_set'),'opening startup confirmation changed policy');
    await checkReviewLayout(main,startupConfirm('确认关闭'));
    startupConfirm('确认关闭').click();
    await wait(()=>startupAction('刷新')&&!startupAction('刷新').disabled,'startup policy readback is still pending');
    await chooseDrawerStatus(startupDrawer(),'自启动状态','已关闭');
    await wait(()=>startupAction('开启')&&!startupAction('开启').disabled,'disabled startup did not expose restore');
    assert(startupRow('MySQL').textContent.includes('可能自动重启')&&!main.messages.slice(startupStart).some(message=>message.method==='startup_stop'),'policy change stopped the running service or omitted the restart warning');
    startupAction('停止服务').click();
    await wait(()=>startupConfirm('确认停止'),'separate MySQL stop confirmation missing');
    assert(!main.messages.slice(startupStart).some(message=>message.method==='startup_stop'),'opening the confirmation stopped the service');
    startupConfirm('确认停止').click();
    await wait(()=>startupRow('MySQL').textContent.includes('已关闭服务未加载')&&!startupAction('停止服务'),'MySQL stop changed startup policy or did not confirm unload');
    startupAction('开启').click();
    await wait(()=>startupConfirm('确认恢复'),'restore startup confirmation missing');
    startupConfirm('确认恢复').click();
    await wait(()=>startupAction('刷新')&&!startupAction('刷新').disabled,'startup restore readback is still pending');
    await chooseDrawerStatus(startupDrawer(),'自启动状态','已开启');
    await wait(()=>startupAction('关闭')&&!startupAction('关闭').disabled,'startup restore did not refresh state');
    searchDrawer(startupDrawer(),'搜索自启动项','');
    await chooseDrawerStatus(startupDrawer(),'自启动状态','全部');
    await wait(()=>startupAction('前往登录项设置'),'resetting startup filters did not restore OneDrive');
    startupAction('前往登录项设置').click();
    await wait(()=>main.messages.some(message=>message.method==='login_items_settings'),'OneDrive settings link missing');
    const rootButton=()=>startupRow('vivo 远控守护服务')?.querySelector('button');
    await wait(()=>rootButton()&&!rootButton().disabled,'authorized vivo root row cannot be configured');
    rootButton().click();
    await wait(()=>startupConfirm('确认关闭'),'vivo root confirmation missing');
    startupConfirm('确认关闭').click();
    await wait(()=>rootButton()?.textContent==='开启','vivo root policy did not update');
    assert(startupRow('vivo 同步服务').textContent.includes('已开启'),'root change affected a different vivo service');
    const userAgentRow=()=>startupRow(userAgent.name);
    assert(userAgentRow().textContent.includes('结束进程后会自动重启')&&startupRow(scheduledAgent.name).textContent.includes('服务未加载'),'generic LaunchAgent states missing');
    userAgentRow().querySelector('button').click();
    await wait(()=>startupConfirm('确认关闭'),'user LaunchAgent confirmation missing');
    startupConfirm('确认关闭').click();
    await wait(()=>userAgentRow().textContent.includes('已关闭服务已加载'),'startup policy interrupted an existing LaunchAgent');
    assert(startupRow(scheduledAgent.name).textContent.includes('已开启'),'user LaunchAgent change affected a different job');
    const startupMessages=main.messages.slice(startupStart);
    assert(startupMessages.filter(message=>message.method==='startup_set').length===4&&startupMessages.filter(message=>message.method==='startup_stop').length===1,'startup or stop changes were duplicated');
    assert(!startupMessages.some(message=>['terminate_confirm','service_preview','service_confirm'].includes(message.method)),'startup settings touched running services');
    startupDrawer().querySelector('.ant-drawer-close').click();await wait(()=>!startupDrawer(),'startup drawer did not close');
    checks.push('MySQL startup status and separate confirmed stop; individual vivo root service; OneDrive settings navigation; verified user LaunchAgent startup and exact policy changes');
    doc(main).querySelector('button[aria-label="查看 PostgreSQL 14 进程"]').click();
    const postgresShortcut=()=>detailAction('自启动 / 后台服务');
    await wait(()=>history()?.dataset.historyGroup==='postgres'&&retention()?.textContent.includes('7 天')&&historyTab('CPU'),'reopened detail lost saved global retention');
    historyTab('CPU').click();await wait(()=>historySvg()?.getAttribute('aria-label')==='CPU历史曲线','second application chart missing');
    historySvg().dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));
    await wait(()=>history().querySelector('output')?.textContent.includes('85.0%'),'application history was reused from the previous selection');
    const pollHistory=()=>{const probe=main.element.contentWindow.__probe,entry=[...probe.timeouts].find(([,timer])=>timer.delay===15000);assert(entry,'history timer missing');main.element.contentWindow.clearTimeout(entry[0]);entry[1].fn();};
    main.emptyHistory=true;pollHistory();await wait(()=>history().textContent.includes('所选范围暂无历史读数')&&!historySvg(),'empty history displayed a fake chart');
    main.emptyHistory=false;main.wrongHistory=true;pollHistory();await wait(()=>history().querySelector('[role=alert]')?.textContent.includes('历史记录与当前选择不匹配'),'mismatched application identity was accepted');
    assert(!historySvg(),'mismatched history retained the previous plot');
    main.wrongHistory=false;pollHistory();await wait(()=>historySvg(),'history did not recover after identity mismatch');
    checks.push('reopen retains global retention; separate application histories; genuine empty state; reject mismatched response; recover');
    await openActions();
    await wait(postgresShortcut,'PostgreSQL service shortcut missing without privileged match');
    postgresShortcut().click();
    await wait(()=>startupRow(postgresStartup.name),'scoped PostgreSQL startup row missing');
    assert(startupDrawer().querySelectorAll('article').length===1,'PostgreSQL shortcut exposed an unrelated service');
    assert(startupDrawer().textContent.includes('PID 63742')&&startupDrawer().textContent.includes('结束进程后会自动重启'),'live PostgreSQL PID or restart warning missing');
    const postgresStart=main.messages.length;
    startupAction('关闭').click();
    await wait(()=>startupConfirm('确认关闭'),'PostgreSQL policy confirmation missing');
    startupConfirm('确认关闭').click();
    await wait(()=>startupAction('停止服务')&&!startupAction('停止服务').disabled,'loaded PostgreSQL service cannot be stopped separately');
    assert(startupDrawer().textContent.includes('PID 63742')&&!main.messages.slice(postgresStart).some(message=>message.method==='startup_stop'),'disabling PostgreSQL startup also stopped the process');
    startupAction('停止服务').click();
    await wait(()=>startupConfirm('确认停止'),'PostgreSQL stop confirmation missing');
    startupConfirm('确认停止').click();
    await wait(()=>startupDrawer().textContent.includes('已关闭服务未加载')&&!startupAction('停止服务'),'PostgreSQL stop did not confirm unload or retain startup policy');
    assert(main.messages.slice(postgresStart).filter(message=>message.method==='startup_stop').length===1,'PostgreSQL stop was repeated');
    startupDrawer().querySelector('.ant-drawer-close').click();await wait(()=>!startupDrawer(),'PostgreSQL startup drawer did not close');
    closeDetailButton().click();
    await wait(detailDismissed,'detail close button did not dismiss the modal');
    checks.push('PostgreSQL detail shortcut without privileged match; KeepAlive hint; policy and stop target the exact service');
    const finderStart=main.messages.length;
    await chooseManagementItem('访达扩展');
    const finderDrawer=()=>doc(main).querySelector('.finder-extensions-drawer');
    const finderAction=label=>[...(finderDrawer()?.querySelectorAll('article button')??[])].find(button=>button.textContent===label&&!button.disabled);
    const finderConfirm=label=>[...doc(main).querySelectorAll('.finder-extension-review .ant-modal-footer button')].find(button=>button.textContent.replace(/\s/g,'')===label);
    await wait(()=>finderAction('停用'),'Finder extension settings did not open');
    const finderHelp=finderDrawer().querySelector('[aria-label="访达扩展运行方式"]');
    assert(finderHelp&&finderDrawer().querySelector('.resource-drawer-toolbar').contains(finderHelp)&&doc(main).defaultView.getComputedStyle(finderHelp).borderTopWidth==='0px','finder help should be borderless icon in toolbar');
    finderHelp.click();
    await wait(()=>finderHelp.getAttribute('aria-expanded')==='true'&&doc(main).getElementById(finderHelp.getAttribute('aria-controls'))?.textContent.includes('访达仍可加载扩展'),'finder help popover did not open');
    finderHelp.click();
    await wait(()=>finderHelp.getAttribute('aria-expanded')==='false','finder help popover did not close');
    drawerLayout(finderDrawer());
    searchDrawer(finderDrawer(),'搜索访达扩展',' /Applications/CODEX.app ');
    await wait(()=>finderDrawer().querySelectorAll('article').length===1&&finderAction('停用'),'Finder application path search did not isolate Codex');
    searchDrawer(finderDrawer(),'搜索访达扩展','other.finder');
    await wait(()=>finderDrawer().querySelectorAll('article').length===1&&finderDrawer().textContent.includes(otherExtension.name),'Finder extension ID search did not isolate the other app');
    searchDrawer(finderDrawer(),'搜索访达扩展','测试访达扩展');
    await wait(()=>finderAction('停用'),'Finder extension name search did not restore Codex');
    assert(finderDrawer().textContent.includes('运行中'),'enabled extension did not show independent process state');
    finderAction('停用').click();
    await wait(()=>finderConfirm('确认关闭'),'Finder extension review did not open');
    assert(!main.messages.slice(finderStart).some(message=>message.method==='finder_extension_set'),'Finder review changed settings before confirmation');
    await checkReviewLayout(main,finderConfirm('确认关闭'));
    finderConfirm('取消').click();
    await wait(()=>finderAction('停用'),'Finder cancel did not restore the original action');
    finderAction('停用').click();
    await wait(()=>finderConfirm('确认关闭'),'Finder review did not reopen');
    finderConfirm('确认关闭').click();
    await wait(()=>finderAction('启用'),'Finder settings did not read back the disabled state');
    assert(finderDrawer().textContent.includes('未运行'),'Finder process exit state was not shown');
    finderAction('启用').click();
    await wait(()=>finderConfirm('确认启用'),'Finder enable review did not open');
    finderConfirm('确认启用').click();
    await wait(()=>finderAction('停用'),'Finder settings did not read back the enabled state');
    const finderWrites=main.messages.slice(finderStart).filter(message=>message.method==='finder_extension_set');
    assert(finderWrites.length===2&&finderWrites[0].params.enabled===false&&finderWrites[1].params.enabled===true,'Finder extension writes were duplicated or reversed');
    finderDrawer().querySelector('.ant-drawer-close').click();
    await wait(()=>!finderDrawer(),'Finder drawer did not close');
    checks.push('Finder extension list and runtime state; cancel, disable and enable exact confirmed registration');
    finderExtension.state='disabled';
    doc(main).querySelector('button[aria-label="查看 Codex 进程"]').click();
    await wait(()=>managementModal()?.querySelector('.detail-title-name')?.textContent==='Codex','Codex detail not ready for Finder actions');
    const finderDetailAction=()=>detailAction('访达扩展');
    await openActions();
    await wait(finderDetailAction,'Finder shortcut missing when the registered extension process is absent');
    finderDetailAction().click();
    await wait(()=>finderAction('启用'),'disabled extension missing in scoped drawer');
    assert(finderDrawer().querySelectorAll('article').length===1&&finderDrawer().textContent.includes('未运行'),'app details did not show only its registered, stopped extension');
    assert(!finderDrawer().querySelector('input[aria-label="搜索访达扩展"]'),'single-app Finder drawer unexpectedly exposes global search');
    assert(!finderAction('结束残留'),'stopped extension presented a residual process action');
    finderExtension.runningCount=1;
    [...finderDrawer().querySelectorAll('.resource-drawer-toolbar button')].find(button=>button.textContent==='刷新').click();
    await wait(()=>finderAction('结束残留'),'running residual extension action did not use the short label');
    finderAction('结束残留').click();
    await wait(()=>finderConfirm('取消'),'residual process did not require confirmation');
    finderConfirm('取消').click();
    await wait(()=>finderAction('结束残留'),'cancelling residual process review did not restore the action');
    assert(main.messages.slice(finderStart).filter(message=>message.method==='finder_extension_set').length===2,'residual process confirmation wrote before approval');
    finderDrawer().querySelector('.ant-drawer-close').click();
    await wait(()=>!finderDrawer(),'scoped Finder drawer did not close');
    const detailCounts=()=>doc(main).querySelector('.detail-title').textContent;
    const openAppButton=()=>[...doc(main).querySelectorAll('.detail-lifecycle button')].find(button=>button.textContent==='打开应用');
    main.appExited=true;
    const exitStart=main.messages.length;
    doc(main).dispatchEvent(new main.element.contentWindow.Event('visibilitychange'));
    await wait(()=>detailCounts().includes('0 实例 · 0 进程'),'detail did not reflect exit on return to the page');
    assert(!main.messages.slice(exitStart).some(message=>message.method==='refresh_summary'),'exit required manual sampling');
    assert(!openAppButton().disabled,'opening a stopped app was disabled');
    openAppButton().click();
    await wait(()=>detailCounts().includes('3 实例 · 3 进程'),'reopened app did not refresh the detail');
    const launchRequests=main.messages.slice(exitStart);
    const focusIndex=launchRequests.findIndex(message=>message.method==='focus_app');
    assert(focusIndex>=0&&launchRequests.slice(focusIndex+1).some(message=>message.method==='group_detail'),'opening the app did not request updated detail');
    checks.push('visible detail tracks app exit; opening the stopped app refreshes its process counts');
    const restartStart=main.messages.length;
    main.quitInstances=['instance-101','instance-102'];
    const chooseQuit=()=>[...doc(main).querySelectorAll('.detail-lifecycle button')].find(button=>button.textContent==='选择退出实例');
    doc(main).dispatchEvent(new main.element.contentWindow.Event('visibilitychange'));
    await wait(chooseQuit,'quit was missing for running GUI instances');
    chooseQuit().click();
    const restartTrigger=()=>instanceAction(101,'更多');
    await wait(restartTrigger,'restart did not take the user to the eligible instances');
    assert(!instanceAction(103,'更多')&&instanceAction(103,'结束')?.disabled,'protected instance exposed an enabled action');
    assert(!main.messages.slice(restartStart).some(message=>message.method==='restart_preview'),'choosing an instance list targeted an app');
    const firstInstance=fixtureGroup.instances[0];
    main.drawerGroup={...fixtureGroup,
      instances:[{...firstInstance,count:2},...fixtureGroup.instances.slice(1)],
      processes:[...fixtureProcesses,{...fixtureProcesses[0],pid:105,ppid:101}],
    };
    refreshDetail();
    await wait(()=>instanceAction(101,'查看进程'),'multi-process instance did not expose its process shortcut');
    const instanceTheme=doc(main).documentElement.dataset.theme;
    for(const width of [1400,845,601,600,560,380])for(const theme of ['light','dark']){
      main.element.style.width=width+'px';
      doc(main).documentElement.dataset.theme=theme;
      mainWindow.dispatchEvent(new Event('flowhub-theme-change'));
      await wait(()=>doc(main).defaultView.innerWidth===width,'instance action viewport did not resize');
      // Complete the modal transition before testing keyboard ownership in the resized table.
      finishMotion(managementModal());
      // Wait for the responsive table to lay out its action column before focusing it.
      await new Promise(resolve=>mainWindow.requestAnimationFrame(()=>mainWindow.requestAnimationFrame(resolve)));
      const table=activeTableBody();
      table.scrollLeft=table.scrollWidth;
      const actions=instanceRow(101).querySelector('.instance-row-actions');
      const {left,right}=actions.getBoundingClientRect();
      const tableRect=table.getBoundingClientRect();
      assert(left>=tableRect.left-1&&right<=tableRect.right+1,'instance action column is clipped at '+width);
      const rowHeights=[101,102,103].map(pid=>instanceRow(pid).getBoundingClientRect().height);
      assert(Math.max(...rowHeights)-Math.min(...rowHeights)<1,`instance row heights diverged at ${width}: ${rowHeights.join(', ')}`);
      for(const pid of [101,102,103]){
        const buttons=[...instanceRow(pid).querySelectorAll('.instance-row-actions button')];
        const expected=pid===101?'查看进程|更多':pid===102?'更多':'结束';
        assert(buttons.map(button=>button.textContent).join('|')===expected,'wrong instance actions at '+width);
        const top=buttons[0].getBoundingClientRect().top;
        for(const button of buttons){
          const box=button.getBoundingClientRect();
          const text=doc(main).createRange();
          text.selectNodeContents(button);
          const lineHeight=Math.max(...[...text.getClientRects()].map(rect=>rect.height));
          assert(Math.abs(box.top-top)<1&&box.right<=right+1&&text.getBoundingClientRect().height<=lineHeight+1,
            `instance action wrapped or overflowed at ${width}: ${button.textContent}`);
        }
      }
      const trigger=restartTrigger();
      trigger.scrollIntoView({block:'nearest',inline:'nearest'});
      trigger.focus({preventScroll:true});
      menuKey('ArrowDown');
      await wait(()=>instanceMenu(101)?.contains(doc(main).activeElement),
        `instance menu did not take keyboard focus at ${width}×${mainWindow.innerHeight} ${theme}, trigger y=${trigger.getBoundingClientRect().top}`);
      const items=[...instanceMenu(101).querySelectorAll('[role=menuitem]')];
      assert(items.map(item=>item.textContent).join('|')==='退出|重启|强制退出|结束实例'&&doc(main).activeElement===items[0],'instance menu labels or first focus changed');
      const popup=instanceMenu(101).getBoundingClientRect();
      assert(popup.left>=0&&popup.right<=width&&popup.top>=0&&popup.bottom<=mainWindow.innerHeight,`instance menu clipped at ${width}px ${theme}`);
      const option=items[0].getBoundingClientRect();
      assert(items[0].contains(doc(main).elementFromPoint(option.x+option.width/2,option.y+option.height/2)),`instance menu is covered at ${width}px ${theme}`);
      menuKey('ArrowDown');
      assert(doc(main).activeElement===items[1],'ArrowDown did not reach restart');
      menuKey('Escape');
      await wait(()=>!instanceMenu(101)&&doc(main).activeElement===trigger,'instance menu Escape did not restore focus');
      assert(!detailDismissed(),'instance menu Escape dismissed the parent modal');
    }
    instanceAction(101,'查看进程').click();
    await wait(()=>detailTab('processes').getAttribute('aria-selected')==='true'&&processRow(105),'inline process shortcut lost the selected instance');
    assert(activeTableBody().querySelectorAll('.ant-table-row').length===2,'inline process shortcut included another instance');
    for(const width of [1400,845,601,600,560,380])for(const theme of ['light','dark']){
      main.element.style.width=width+'px';
      doc(main).documentElement.dataset.theme=theme;
      mainWindow.dispatchEvent(new Event('flowhub-theme-change'));
      await wait(()=>mainWindow.innerWidth===width,'process action viewport did not resize');
      const table=activeTableBody();
      table.scrollLeft=table.scrollWidth;
      const cell=processRow(105).lastElementChild;
      const {left,right,width:cellWidth}=cell.getBoundingClientRect();
      const viewport=table.getBoundingClientRect();
      assert(cellWidth<=65&&left>=viewport.left-1&&right<=viewport.right+1&&cell.textContent==='结束',
        `process action is not compact or is clipped at ${width}px ${theme}`);
    }
    doc(main).documentElement.dataset.theme=instanceTheme;
    mainWindow.dispatchEvent(new Event('flowhub-theme-change'));
    [...managementModal().querySelectorAll('.detail-toolbar button')].find(button=>button.textContent==='选择其他实例').click();
    delete main.drawerGroup;
    refreshDetail();
    await wait(()=>instanceRow(101)&&!instanceAction(101,'查看进程'),'single-process row did not remove its process shortcut');
    checks.push('compact instance and process actions, exact process shortcut, keyboard focus and menu hit-testing at 1400/845/601/600/560/380px in light/dark');
    const confirmationButton=label=>[...doc(main).querySelectorAll('.ant-modal-footer button')]
      .find(button=>!button.disabled&&button.getClientRects().length>0&&button.textContent.replace(/\s/g,'')===label);
    const stopStart=main.messages.length;
    instanceName(102).click();
    await wait(()=>rowDrawerAction('退出')&&rowDrawerAction('重启'),'eligible instance drawer lost quit or restart');
    assert([...rowDrawer().querySelectorAll('.ant-drawer-footer button')].map(button=>button.textContent).join('|')==='打开|查看进程|退出|重启|结束实例',
      'eligible instance drawer did not keep its full actions');
    rowDrawerClose().click();
    await afterRowDrawerClose(instanceName(102));
    await chooseInstanceAction(102,'结束实例');
    await wait(()=>confirmationButton('确认结束'),'single-instance termination confirmation did not open');
    assert(review().textContent.includes('结束此运行实例？')&&review().querySelectorAll('.confirm-target').length===1
      &&review().querySelector('.confirm-target').textContent.includes('PID 102'),'termination review included another instance');
    const stopRequest=main.messages.slice(stopStart).find(message=>message.method==='terminate_preview');
    assert(stopRequest?.params.instanceId==='instance-102'&&!stopRequest.params.instanceIds,'single-instance termination scope is incorrect');
    cancelReviewButton().click();
    const terminationModal=()=>doc(main).querySelector('.terminate-review');
    await wait(()=>modalClosed(terminationModal())&&!detailDismissed(),'cancel dismissed the detail');
    await openActions();
    await wait(()=>allStop()&&!allStop().disabled,'cancel did not release the instance actions');
    moreActions().click();
    assert(!main.messages.slice(stopStart).some(message=>message.method==='terminate_confirm'),'cancelled termination still executed');
    instanceName(102).click();
    await wait(()=>rowDrawerAction('结束实例')&&!rowDrawerAction('结束实例').disabled,'drawer termination action did not recover');
    rowDrawerAction('结束实例').click();
    await wait(()=>confirmationButton('确认结束')&&rowDrawerAction('结束实例').disabled,'drawer termination review did not open');
    const stopConfirmation=confirmationButton('确认结束');
    stopConfirmation.focus();
    escape(stopConfirmation);
    await wait(()=>modalClosed(terminationModal())&&rowDrawerAction('结束实例')&&!rowDrawerAction('结束实例').disabled,'Escape did not cancel the review alone');
    assert(!main.messages.slice(stopStart).some(message=>message.method==='terminate_confirm'),'Escape cancellation executed termination');
    rowDrawerClose().click();
    await afterRowDrawerClose(instanceName(102));

    const quitStart=main.messages.length;
    await chooseInstanceAction(102,'退出');
    await wait(()=>confirmationButton('确认退出此实例'),'quit confirmation did not open');
    assert(confirmationButton('确认退出此实例').closest('.ant-modal').textContent.includes('PID 102')
      &&!main.messages.slice(quitStart).some(message=>message.method==='quit_confirm'),'quit requested the wrong instance or ran before confirmation');
    confirmationButton('确认退出此实例').click();
    await wait(()=>managementModal().textContent.includes('已发送正常退出请求'),'quit request was not reflected in the detail');
    assert(main.messages.slice(quitStart).filter(message=>message.method==='quit_confirm').length===1,'quit was submitted more than once');
    // This fixture leaves the app running, as when a user cancels a save prompt.
    const quitTimeout=[...main.element.contentWindow.__probe.timeouts].find(([,timer])=>timer.delay===90000);
    assert(quitTimeout,'quit must wait for the sampled process to disappear');
    main.element.contentWindow.clearTimeout(quitTimeout[0]);quitTimeout[1].fn();
    await wait(()=>managementModal().textContent.includes('暂未确认退出')&&!restartTrigger()?.disabled,'unconfirmed quit did not release the instance actions');
    checks.push('single-instance termination review and cancellation; selected-instance quit confirmation and timeout');

    await chooseInstanceAction(101,'重启');
    await wait(()=>confirmationButton('确认重启此实例'),'restart confirmation did not open');
    assert(!main.messages.slice(restartStart).some(message=>message.method==='restart_confirm'),'restart ran before confirmation');
    await checkReviewLayout(main,confirmationButton('确认重启此实例'));
    const cancelRestartModal=confirmationButton('确认重启此实例').closest('.ant-modal');
    [...cancelRestartModal.querySelectorAll('.ant-modal-footer button')]
      .find(button=>button.textContent.replace(/\s/g,'')==='取消').click();
    await wait(()=>modalClosed(cancelRestartModal),'restart confirmation did not close after cancel');
    assert(!main.messages.slice(restartStart).some(message=>message.method==='restart_confirm'),'cancelling restart still executed it');
    await chooseInstanceAction(101,'重启');
    await wait(()=>confirmationButton('确认重启此实例'),'restart review did not reopen');
    const confirmRestart=confirmationButton('确认重启此实例');
    const restartModal=confirmRestart.closest('.ant-modal'),restartWrap=confirmRestart.closest('.ant-modal-wrap');
    confirmRestart.click();
    await wait(()=>detailTab('processes')?.getAttribute('aria-selected')==='true'&&managementModal().textContent.includes('已打开新实例详情 · PID 104'),'restart did not follow the new process');
    detailTab('instances').click();
    await wait(()=>instanceRow(104)&&!instanceRow(101),'the new process did not replace the selected running instance in the detail');
    assert(instanceRow(102)&&instanceRow(103),'restart affected other instances');
    assert(main.messages.slice(restartStart).filter(message=>message.method==='restart_confirm').length===1,'restart was submitted more than once');
    await wait(()=>{
      finishMotion(restartModal);
      return !restartWrap.getClientRects().length;
    },'restart review still covered the detail after confirmation');
    checks.push('restart selects one eligible instance, requires confirmation and refreshes the replaced PID');

    main.element.style.width='520px';main.element.style.height='400px';
    await wait(()=>doc(main).defaultView.innerHeight===400,'minimum detail viewport was not resized');
    detailTab('processes').click();
    await wait(()=>detailTab('processes').getAttribute('aria-selected')==='true','process filters did not open in the minimum detail viewport');
    const pagesTab=detailTab('pages');
    await wait(()=>{
      const box=pagesTab.getBoundingClientRect(),nav=pagesTab.closest('.ant-tabs-nav-wrap').getBoundingClientRect();
      return box.width>0&&box.left>=nav.left-1&&box.right<=nav.right+1;
    },'process filters displaced the conversation tab at 520×400');
    pagesTab.click();
    main.element.style.width='845px';main.element.style.height='531px';
    await wait(()=>doc(main).defaultView.innerHeight===531,'short conversation fixture was not resized');
    assert(trendToggle().getAttribute('aria-expanded')==='true','conversation fixture must keep the trend visible');
    const workerButton=()=>doc(main).querySelector('.codex-worker-link');
    await wait(workerButton,'Codex conversations did not load on entering the tab');
    const conversationPane=workerButton().closest('.codex-contexts');
    assert(conversationPane.clientHeight>0&&conversationPane.scrollHeight>conversationPane.clientHeight,'short conversation panel had no usable scroll area');
    let workerHit;
    await wait(()=>{
      finishMotion(managementModal());
      const button=workerButton();
      button.scrollIntoView({block:'nearest'});
      const box=button.getBoundingClientRect();
      const hit=doc(main).elementFromPoint(box.x+box.width/2,box.y+box.height/2);
      workerHit={box,hit:hit?.className,scrolled:conversationPane.scrollTop};
      return button.contains(hit);
    },'scrolling the conversation panel did not expose the related process action').catch(error=>{
      throw Error(`${error.message}: ${JSON.stringify(workerHit)}`);
    });
    workerButton().click();
    await wait(()=>doc(main).querySelector('.context-detail-modal .ant-modal-title')?.textContent==='布局测试对话','related process details did not open');
    const contextModal=()=>doc(main).querySelector('.context-detail-modal');
    const closeContextModal=async()=>{
      contextModal().querySelector('.ant-modal-close').click();
      await wait(()=>modalClosed(contextModal()),'related process modal did not finish closing');
    };
    const relatedName=contextModal().querySelector('.process-row-heading .name-link');
    relatedName.click();
    await wait(()=>rowDrawerTitle()?.endsWith('PID 104'),'related process did not open in the row drawer');
    await wait(()=>rowDrawer().contains(doc(main).activeElement),'related process drawer did not take focus');
    escape(rowDrawerClose());
    await wait(()=>!rowDrawer()&&doc(main).activeElement===relatedName,'related row did not regain focus after Escape');
    assert(contextModal().getBoundingClientRect().width>0&&!detailDismissed(),'Escape closed a modal below the related process drawer');
    await closeContextModal();
    checks.push('Codex conversation tab is reachable at 520×400 and the process action scrolls into view with the trend expanded at 845×531');

    const browser=doc(main).defaultView;
    const toolbar=conversationPane.querySelector('.codex-context-toolbar');
    const scope=()=>toolbar.querySelector('button[aria-label="显示对话范围"]');
    const draft=toolbar.querySelector('input[aria-label="搜索 Codex 对话"]');
    const submit=toolbar.querySelector('button[type=submit]');
    const [refresh,help]=toolbar.querySelectorAll('.codex-context-actions button');
    const table=conversationPane.querySelector('.codex-conversations');
    const shortcuts=[...conversationPane.querySelectorAll('.codex-summary-shortcut')];
    const [owners,workers]=shortcuts;
    const codexSummary=conversationPane.querySelector('.codex-context-summary');
    const shared=conversationPane.querySelector('.codex-shared-summary');
    const sharedMetrics=[...shared.querySelectorAll('.codex-summary-metric')];
    const viewShared=shared.querySelector('.codex-shared-processes');
    assert(sharedMetrics.map(metric=>metric.textContent).join('|')===
      '界面渲染与 GPU384 MiB2 个进程|上下文服务1.59 GiB3 个进程|应用本体及其他4 MiB2 个进程'
      &&viewShared.textContent==='查看进程（7）','shared role counts or footprints differ from the fixture');
    const originalTheme=doc(main).documentElement.dataset.theme;
    for(const width of [1400,845,601,600,560,380])for(const theme of ['light','dark']){
      main.element.style.width=width+'px';
      doc(main).documentElement.dataset.theme=theme;
      browser.dispatchEvent(new browser.Event('flowhub-theme-change'));
      await wait(()=>browser.innerWidth===width,'Codex layout viewport did not resize');
      finishMotion(managementModal());
      const label=`Codex at ${width}px ${theme}`;
      if(width>600){
        assertToolbarRow(toolbar,[scope(),draft,submit,refresh,help],label);
        assert(toolbar.getBoundingClientRect().height<=32,`${label}: single-line toolbar is too tall`);
      }else{
        assertToolbarRow(toolbar,[scope(),draft,submit],label+' search row');
        assertToolbarRow(toolbar,[refresh,help],label+' actions row');
        // Two shared 32px control rows separated by a 4px gap.
        const gap=refresh.getBoundingClientRect().top-scope().getBoundingClientRect().bottom;
        assert(refresh.getBoundingClientRect().top>=draft.getBoundingClientRect().bottom
          &&gap>=3.5&&gap<=4.5&&toolbar.getBoundingClientRect().height<=68,
          `${label}: narrow toolbar did not wrap compactly (gap ${gap})`);
      }
      for(const element of [conversationPane,toolbar,table,codexSummary,shared,...sharedMetrics,...shared.querySelectorAll('.codex-shared-value')]){
        assert(element.scrollWidth<=element.clientWidth+1,`${label}: ${element.className} overflows horizontally`);
      }
      const baseline=shortcuts[0].lastElementChild.getBoundingClientRect().bottom;
      for(const metric of [...shortcuts,...sharedMetrics]){
        const metricLabel=metric.firstElementChild.getBoundingClientRect(),value=metric.lastElementChild.getBoundingClientRect();
        assert(value.top>=metricLabel.bottom&&Math.abs(value.left-metricLabel.left)<.5,`${label}: metric is not stacked`);
        if(shortcuts.includes(metric))assert(Math.abs(value.bottom-baseline)<1,`${label}: shortcut baseline differs`);
      }
      const sharedBounds=shared.getBoundingClientRect();
      const linkBounds=viewShared.getBoundingClientRect();
      assert(linkBounds.left>=sharedBounds.left&&linkBounds.right<=sharedBounds.right
        &&linkBounds.top>=sharedBounds.top&&linkBounds.bottom<=sharedBounds.bottom,`${label}: process shortcut is clipped`);
      for(const button of shortcuts){
        const style=browser.getComputedStyle(button);
        assert(style.borderTopWidth==='1px'&&style.borderTopColor!=='rgba(0, 0, 0, 0)'
          &&style.backgroundColor!=='rgba(0, 0, 0, 0)',`${label}: summary shortcut lacks a visible button style`);
      }
      const rows=[...table.tBodies[0].rows];
      assert(rows.length===3&&rows[1].cells[1].textContent.includes('后台持有 PID')
        &&rows[1].querySelector('.codex-worker-memory').textContent==='—',`${label}: missing mixed conversation states`);
      assert(rows[1].querySelector('button.name-link.context-title')&&rows[2].querySelector('span.context-title'),
        `${label}: conversation title interactivity does not match its associations`);
      for(const row of rows){
        const directory=row.querySelector('.codex-conversation-directory');
        const path=directory.querySelector('.codex-conversation-path');
        const copy=directory.querySelector('.copy-button');
        const cell=row.cells[0].getBoundingClientRect(),button=copy.getBoundingClientRect();
        assert(directory.scrollWidth<=directory.clientWidth+1&&button.left>=path.getBoundingClientRect().right
          &&button.right<=cell.right&&button.width>=copy.scrollWidth-1,`${label}: directory copy button is clipped`);
      }
      const longPath=rows[2].querySelector('.codex-conversation-path');
      assert(longPath.scrollWidth>longPath.clientWidth&&browser.getComputedStyle(longPath).textOverflow==='ellipsis',
        `${label}: long directory is not ellipsized`);
      if(width===380&&theme==='dark'){
        copied='';
        Object.defineProperty(browser.navigator,'clipboard',{configurable:true,value:{writeText:async text=>{copied=text;}}});
        const copy=rows[2].querySelector('.copy-button');
        copy.click();
        await wait(()=>copy.dataset.copyStatus==='copied'&&copied===longPath.title,'directory copy lost the full path');
        assert(copy.getBoundingClientRect().right<=rows[2].cells[0].getBoundingClientRect().right,'directory copy feedback is clipped');
      }
      const ownerDetails=[...rows[1].querySelectorAll('.codex-owner-service')];
      assert(ownerDetails.length===2&&ownerDetails[0].textContent.includes('共享 2 条 · 1.50 GiB')
        &&ownerDetails[0].title.includes('共享该进程内存，无法按条平分')
        &&ownerDetails[1].textContent.includes('1 条 · 64 MiB'),`${label}: owner footprints are missing or incorrectly attributed`);
      for(const detail of ownerDetails){
        const rect=detail.getBoundingClientRect(),state=rows[1].cells[1].getBoundingClientRect();
        assert(detail.scrollWidth<=detail.clientWidth+1&&rect.left>=state.left&&rect.right<=state.right,
          `${label}: owner footprint overflows the state cell`);
      }
      if(width===380)assert(ownerDetails[1].getBoundingClientRect().top>ownerDetails[0].getBoundingClientRect().top,
        `${label}: multiple owner footprints did not wrap`);
      const headers=[...table.tHead.rows[0].cells].map(cell=>cell.getBoundingClientRect());
      assert(headers.length===4&&headers.every(header=>header.height>1),`${label}: table headers missing`);
      for(const row of rows)for(const [index,cell] of [...row.cells].entries()){
        const box=cell.getBoundingClientRect(),header=headers[index];
        assert(Math.abs(box.left-header.left)<.5&&Math.abs(box.right-header.right)<.5,`${label}: column ${index+1} edges differ`);
      }
      if(width<=560){
        const frame=table.closest('.fh-table-wrap');
        assert(frame.scrollWidth>frame.clientWidth,`${label}: expected a locally scrollable table`);
        frame.scrollLeft=frame.scrollWidth;
        assert(frame.scrollLeft>0&&table.getBoundingClientRect().right<=frame.getBoundingClientRect().right+1,
          `${label}: action column unreachable`);
        frame.scrollLeft=0;
      }
      const dot=workerButton().querySelector('.live-dot').getBoundingClientRect();
      const state=rows[0].cells[1].getBoundingClientRect();
      assert(dot.width>0&&dot.left>=state.left&&dot.right<=state.right,`${label}: status dot escaped the second column`);
    }
    main.element.style.width='845px';
    doc(main).documentElement.dataset.theme=originalTheme;
    browser.dispatchEvent(new browser.Event('flowhub-theme-change'));
    table.tBodies[0].rows[1].querySelector('button.context-title').click();
    await wait(()=>contextModal()?.querySelector('section[aria-label="后台持有服务进程"]'),'owner-only conversation did not open service details');
    const serviceSection=contextModal().querySelector('section[aria-label="后台持有服务进程"]');
    assert(serviceSection.textContent.includes('PID 42001 · 共享 2 条 · 1.50 GiB')
      &&serviceSection.textContent.includes('PID 42002 · 1 条 · 64 MiB'),'related dialog omitted owner sharing or service footprint');
    const ownerHelp=serviceSection.querySelector('[aria-label="后台持有服务进程统计口径"]');
    ownerHelp.click();
    await wait(()=>doc(main).getElementById(ownerHelp.getAttribute('aria-controls'))?.textContent.includes('无法按条平分'),
      'owner process help did not explain shared memory attribution');
    ownerHelp.click();
    const dialogDirectory=contextModal().querySelector('.context-detail-directory');
    dialogDirectory.querySelector('.copy-button').click();
    await wait(()=>copied==='/fixture','related dialog did not copy the conversation directory');
    const ownerDetailsAction=serviceSection.querySelector('[aria-label="结束 PID 42002"]').closest('tr').querySelector('.name-link');
    ownerDetailsAction.click();
    await wait(()=>rowDrawerTitle()?.endsWith('PID 42002'),'owner details did not open the side drawer');
    const ownerPath=[...rowDrawer().querySelectorAll('.copyable-path')].find(path=>path.querySelector('.path').textContent==='/fixture/codex-cli/codex');
    assert(ownerPath,'owner drawer omitted the executable path');
    ownerPath.querySelector('.copy-button').click();
    await wait(()=>copied==='/fixture/codex-cli/codex','owner drawer did not copy the executable path');
    escape(rowDrawerClose());
    await wait(()=>!rowDrawer()&&doc(main).activeElement===ownerDetailsAction,'owner details did not regain focus after Escape');
    await closeContextModal();
    checks.push('Codex owner-only title, shared owner footprints, service drawer, and full directory and executable clipboard payloads');
    const inactiveBackground=browser.getComputedStyle(owners).backgroundColor;
    owners.click();
    await wait(()=>owners.getAttribute('aria-pressed')==='true'&&table.tBodies[0].rows.length===2,'owner shortcut did not filter conversations');
    finishMotion(owners);
    assert(browser.getComputedStyle(owners).backgroundColor!==inactiveBackground,'selected owner shortcut has no background highlight');
    checks.push('Codex column boundaries, role totals, shared and single-owner footprints, wrapping and toolbar in both themes at 1400/845/601/600/560/380px');

    workers.click();
    const pageOutput=()=>conversationPane.querySelector('nav[aria-label="对话分页"] output');
    await wait(()=>pageOutput()?.textContent.trim()==='1 / 2','worker scope did not load two pages');
    // Scope changes reset pagination in a passive effect after the first render.
    await new Promise(done=>browser.requestAnimationFrame(()=>browser.requestAnimationFrame(done)));
    pageOutput().parentElement.querySelector('button[aria-label="下一页"]').click();
    await wait(()=>pageOutput()?.textContent.trim()==='2 / 2','worker pagination did not advance');
    draft.focus();
    Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype,'value').set.call(draft,'未提交的搜索');
    draft.dispatchEvent(new browser.Event('input',{bubbles:true}));
    main.holdContextReply=true;
    await wait(()=>main.contextReply,'visible Codex tab did not poll',750);
    const poll=main.messages.findLast(message=>message.method==='contexts');
    assert(poll.params.scope==='workers'&&poll.params.offset===0&&poll.params.search==='','poll changed the committed query');
    assert(doc(main).activeElement===draft&&draft.value==='未提交的搜索'&&!draft.disabled
      &&!scope().disabled&&!conversationPane.querySelector('.codex-open-dialog').disabled
      &&!pageOutput().parentElement.querySelector('button[aria-label="上一页"]').disabled
      &&conversationPane.getAttribute('aria-busy')==='false','silent poll blocked an active conversation control');
    workerButton().click();
    const previousTitle=()=>contextModal()?.querySelector('.ant-modal-title')?.textContent;
    await wait(()=>previousTitle()==='布局测试对话 12','page two opened the wrong conversation');
    main.contextReply('实时更新对话');
    await wait(()=>previousTitle()==='实时更新对话 12','related process details did not follow the refreshed conversation by ID');
    assert(draft.value==='未提交的搜索'&&scope().textContent.includes('有工作进程')&&pageOutput()?.textContent.trim()==='2 / 2',
      'refresh replaced the draft, scope or current result page');
    await closeContextModal();
    checks.push('Codex first read and silent poll preserve draft, scope, pagination and the open related process modal');
    Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype,'value').set.call(draft,'布局测试对话');
    draft.dispatchEvent(new browser.Event('input',{bubbles:true}));
    submit.click();
    await wait(()=>!draft.disabled&&pageOutput()?.textContent.trim()==='1 / 2','Codex search did not filter or reset the result page');
    pageOutput().parentElement.querySelector('button[aria-label="下一页"]').click();
    await wait(()=>pageOutput()?.textContent.trim()==='2 / 2','filtered Codex search did not reach page two');
    const clearSearch=toolbar.querySelector('button[aria-label="清除搜索"]');
    const beforeClear=main.messages.length;
    clearSearch.click();
    await wait(()=>main.messages.slice(beforeClear).some(message=>message.method==='contexts'&&message.params.scope==='workers'
      &&message.params.offset===0&&message.params.search===''),'clearing Codex search did not send the reset query');
    await wait(()=>draft.value===''&&pageOutput()?.textContent.trim()==='1 / 2','clearing Codex search did not reset the input and result page');
    checks.push('Codex search clear immediately sends the empty query and resets worker pagination');
    viewShared.click();
    await wait(()=>detailTab('processes').getAttribute('aria-selected')==='true'&&processRow(42003),'shared process shortcut did not open the process list');
    assert(activeTableBody().querySelectorAll('.ant-table-row').length===7&&!processRow(104),
      'shared process shortcut did not show exactly the unassigned processes');
    closeDetailButton().click();

    main.restrictedFixture=true;
    main.privilegedFixture={ok:true,status:'needsUpdate',message:'fixture service needs an update'};
    refreshDetail();
    await wait(()=>managementTrigger.classList.contains('monitor-management-attention'),'system monitoring update hint was missing');
    const inlinePrivilegeNotice=()=>doc(main).querySelector('.privileged-notice')||doc(main).querySelector('main').textContent.includes(main.privilegedFixture?.message??'已授权');
    assert(!inlinePrivilegeNotice(),'routine update status appeared in an inline notice');
    const systemReview=label=>[...doc(main).querySelectorAll('.privileged-confirmation .ant-modal-footer button')]
      .find(button=>button.textContent.replace(/\s/g,'')===label);
    await chooseManagementItem('系统监控服务（待更新） · 授权更新');
    await wait(()=>systemReview('继续授权'),'system monitoring update review was missing');
    const updateReview=systemReview('继续授权').closest('.ant-modal');
    systemReview('取消').click();
    await wait(()=>modalClosed(updateReview),'system monitoring update review did not close');
    delete main.privilegedFixture;
    refreshDetail();
    await wait(()=>!managementTrigger.classList.contains('monitor-management-attention'),'enabled service kept its update hint');
    assert(!inlinePrivilegeNotice(),'enabled service appeared in an inline notice');
    await chooseManagementItem('系统监控服务（已启用） · 停用并卸载');
    await wait(()=>systemReview('卸载'),'system monitoring review was missing');
    await checkReviewLayout(main,systemReview('卸载'));
    systemReview('取消').click();
    assert(!main.messages.some(message=>['privileged_enable','privileged_disable'].includes(message.method)),'checking layout executed a privileged operation');
    checks.push('system monitoring update and uninstall confirmations open from System Management without routine status banners');
    checks.push('restart, startup, Finder and system monitoring reviews center and keep footer actions visible; long service details scroll');
    checks.push('application detail links to registered Finder extensions even when stopped, scoped to its app');
    const detail=await frame('widget-detail.html',true);
    await wait(()=>detail.messages.some(message=>message.type==='flowhub:widget-ready'),'detail ready missing');
    detail.send({type:'flowhub:widget-init',context:{preview:true,config:{selection:{groupId:'app:codex'}}}});
    await wait(()=>doc(detail).querySelector('.ant-modal-title')?.textContent.includes('Codex'),'selected detail failed to open');
    assert(doc(detail).querySelector('.monitor-toolbar h1')?.textContent==='资源监控','widget detail title missing');
    assert(!doc(main).querySelector('.monitor-heading'),'management page must not repeat the widget title');
    doc(detail).getElementById('process-detail-tabs-tab-processes').click();
    const previewName=()=>doc(detail).querySelector('.process-detail-modal .detail-tab-panel[aria-hidden=false] .process-row-heading .name-link');
    await wait(previewName,'read-only preview did not load process rows');
    previewName().click();
    const previewDrawer=()=>doc(detail).querySelector('.ant-drawer-open #resource-row-detail');
    await wait(previewDrawer,'read-only preview could not inspect a process');
    const previewEnd=[...previewDrawer().querySelectorAll('.ant-drawer-footer button')].find(button=>button.textContent==='结束');
    assert(previewEnd?.disabled,'read-only preview enabled process termination');
    previewEnd.click();
    assert(!detail.messages.some(message=>message.type==='flowhub:widget-rpc'),'read-only process inspection posted RPC');
    checks.push('management table and process drawer in read-only detail preview');
    previewDrawer().querySelector('button[aria-label="关闭详情"]').click();
    await wait(()=>!previewDrawer(),'read-only process drawer did not close');
    doc(detail).getElementById('process-detail-tabs-tab-pages').click();
    const previewConversation=()=>doc(detail).querySelector('.codex-open-dialog');
    await wait(previewConversation,'read-only preview did not automatically load Codex conversations');
    assert(previewConversation().disabled,'read-only preview enabled a Codex jump');
    assert(!detail.messages.some(message=>message.type==='flowhub:widget-rpc'),'read-only Codex tab posted RPC');
    checks.push('read-only Codex first read and disabled jumps');
    for(const element of frames)assert(element.contentWindow.__probe.errors.length===0,element.contentWindow.__probe.errors.join('; '));
    assert(errors.length===0,errors.join('; '));
    document.querySelector('#result').textContent=JSON.stringify({ok:true,checks});
  } catch(error) {document.querySelector('#result').textContent=JSON.stringify({ok:false,error:String(error),stack:error.stack,checks,frames:frames.map(element=>({url:element.src,body:element.contentDocument?.body.innerHTML.slice(0,1500),errors:element.contentWindow.__probe?.errors,messages:hosts.get(element.contentWindow)?.messages.slice(-5)}))});}
  finally {for(const element of frames)element.remove();}
})();
