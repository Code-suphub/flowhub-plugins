(async()=>{
  const checks=[],errors=[];
  const assert=(condition,message)=>{if(!condition)throw Error(message);};
  const wait=async(predicate,message,limit=300)=>{for(let i=0;i<limit;i++){if(predicate())return;await new Promise(done=>setTimeout(done,10));}throw Error(message);};
  const frames=[];
  const token='card-test-token';
  const snapshot={at:Date.now(),system:{totalMemory:34359738368,usedMemory:15247133900,cpuUsage:12.8,swapUsed:24105457336,pressure:'normal'},rows:Array.from({length:28},(_,index)=>({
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
        event.source.postMessage({type:'flowhub:response',id:data.id,result:{ok:true,status:'enabled',message:'已授权',checking:true,vivoStartupSupported:true,vivoStartupControl:true}},'*');return;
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
      if(['services_snapshot','service_preview','service_confirm'].includes(data.method)){
        if(data.method==='services_snapshot'){
          assert(!host.serviceReading,'duplicate background-service reads');host.serviceReading=true;
          setTimeout(()=>{host.serviceReading=false;event.source.postMessage({type:'flowhub:response',id:data.id,result:{at:Date.now(),supported:true,services:[fixtureService]}},'*');},75);return;
        }
        assert(!host.serviceReading,'service operation raced an unfinished list read');
        let payload;
        if(data.method==='services_snapshot')payload={at:Date.now(),supported:true,services:[fixtureService]};
        if(data.method==='service_preview'){assert(data.params.id===fixtureService.id,'service scope changed');servicePlan={token:'12345678-1234-4234-8234-123456789abc',expiresIn:60,action:data.params.action,service:{...fixtureService}};payload=servicePlan;}
        if(data.method==='service_confirm'){assert(data.params.token===servicePlan?.token&&data.params.confirmed===true,'service confirmation lost exact token');const paused=servicePlan.action==='stop';Object.assign(fixtureService,{loaded:!paused,paused,identity:paused?null:fixtureProcesses[0],canStop:!paused,canResume:paused});payload={ok:true,message:paused?'后台服务已暂停':'后台服务已恢复'};}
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
        const result={at:Date.now(),kind:'codex',hint:'',mapping:'process-linked',unmappedProcesses:0,
          entries:[{id:'fixture-conversation',title:'布局测试对话',detail:'/fixture',source:'fixture',
            processes:[(host.restartedGroup??fixtureGroup).processes[0]],shared:false,ambiguous:false}]};
        event.source.postMessage({type:'flowhub:response',id:data.id,result},'*');return;
      }
      if(data.method==='focus_app'){
        assert(data.params.groupId===fixtureGroup.id,'open app lost its selected group');
        host.appExited=false;
        event.source.postMessage({type:'flowhub:response',id:data.id,result:{ok:true,scope:'application'}},'*');return;
      }
      const result=data.method==='script_activity'?{at,records:scriptRecords}:data.method==='application_metadata'?{applications:[]}:{at,groups:[{id:'app:codex',name:'Codex',source:'fixture',memory:1048576,footprint:2097152,cpu:1,processes:[],processCount:0,instanceCount:0,system:false,canTerminate:false,incomplete:false}],query:data.params?.query??'',includeSystem,sorting,hasRestrictedProcesses:!!host.restrictedFixture,matchedGroupIds:[],system:{},interval:5,memoryMetric:'footprint'};
      if(data.method==='terminate_preview'){
        const instances=fixtureGroup.instances.filter(instance=>data.params.instanceIds.includes(instance.id));
        const targets=instances.map(instance=>instance.root);
        for(let index=targets.length;index<(host.bulkTargetCount??0);index++){
          targets.push({...instances[index%instances.length].root,pid:200+index,name:'Fixture Helper (Renderer)',
            executable:'/Applications/Codex.app/Contents/Frameworks/Fixture Helper (Renderer).app/Contents/MacOS/Fixture Helper (Renderer)'});
        }
        const result={token:'fixture-review-only',expiresIn:30,targets,scope:{kind:'instances',name:'Codex',instances}};
        event.source.postMessage({type:'flowhub:response',id:data.id,result},'*');return;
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
        host.restartedGroup={...fixtureGroup,processes:[root,...fixtureProcesses.slice(1)],
          instances:[{...fixtureGroup.instances[0],id:'instance-104',root},...fixtureGroup.instances.slice(1)]};
        host.quitInstances=['instance-104','instance-102'];
        const payload={requested:true,reopened:true,results:[{pid:101,requested:true}],snapshot:{...result,groups:[host.restartedGroup,postgresGroup]}};
        event.source.postMessage({type:'flowhub:response',id:data.id,result:payload},'*');return;
      }
      const group=data.params?.groupId==='postgres'?postgresGroup:host.restartedGroup??fixtureGroup;
      const quitInstances=group.id===fixtureGroup.id&&!host.appExited?host.quitInstances??[]:[];
      const rankingGroups=host.appExited?[postgresSummary]:[{...fixtureSummary,processCount:3,instanceCount:3},postgresSummary];
      if(includeSystem)rankingGroups.push({...postgresSummary,id:systemRow.id,name:systemRow.name,system:true});
      const payload=data.method==='group_detail'?{at,groupId:group.id,group:host.appExited&&group.id===fixtureGroup.id?null:group,elsewhere:[],contextProcesses:[]}:data.method==='application_state'?{canQuit:quitInstances.length===1,quitInstances,message:'fixture',contextKind:data.params.groupId==='app:codex'&&!host.appExited?'codex':null}:['ranking_snapshot','set_view_preferences'].includes(data.method)?{...result,groups:rankingGroups}:result;
      if(data.method==='terminate_confirm')throw Error('browser fixture must never execute termination');
      event.source.postMessage({type:'flowhub:response',id:data.id,result:payload},'*');return;
    }
    if(data.type!=='flowhub:widget-rpc')return;
    let result;
    if(data.params.action==='snapshot')result={...current,sorting,rows:includeSystem?[...current.rows,systemRow]:current.rows};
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
    assert(list.scrollHeight>list.clientHeight&&list.clientHeight>0,'full list no longer scrolls');
    list.scrollTop=list.scrollHeight;
    assert(list.scrollTop>0&&doc(host).querySelector('footer').getBoundingClientRect().bottom<=320,'scroll pushed footer outside card');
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
    assert(!summary().textContent.includes('内存压力'),'system summary retained memory pressure');
    for(const theme of ['light','dark'])for(const width of [260,315,480,640]){
      host.send({type:'flowhub:theme',theme});
      host.element.style.width=width+'px';
      await wait(()=>doc(host).documentElement.dataset.theme===theme,'summary theme not applied');
      assert(shown(columns())===(width>=424)&&shown(compact())===(width<424),'auto summary layout did not follow content width at '+width);
      const box=summary().getBoundingClientRect();
      assert(box.right<=width+1&&summary().scrollWidth<=summary().clientWidth+1,'system summary overflows at '+width+' '+theme);
      if(shown(compact())){
        const [physical,swap]=[...compact().querySelectorAll('.widget-summary-memory>span')].map(element=>element.getBoundingClientRect());
        assert(Math.abs(physical.right-swap.right)<1&&swap.top>=physical.bottom,'physical memory and swap must be stacked and right aligned at '+width);
        assert(compact().querySelector('strong').getBoundingClientRect().right<=physical.left,'CPU overlaps the memory column at '+width);
      }
      assert(list.clientHeight>0&&doc(host).querySelector('footer').getBoundingClientRect().bottom<=320,'summary hid scrollable list or footer');
    }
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
    assert(doc(reopened).querySelector('footer').textContent.includes('按活跃足迹 ↓'),'reopened card did not read shared sort');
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
    await wait(()=>doc(editor).querySelector('input')?.value==='Saved title','editor context missing');
    editor.send({type:'flowhub:widget-save',id:'configured'});
    await wait(()=>editor.messages.some(message=>message.id==='configured'),'configured editor save missing');
    const saved=editor.messages.find(message=>message.id==='configured').config;
    assert(saved.title==='Saved title'&&saved.summaryLayout==='compact'&&saved.sort==='cpu'&&saved.display==='top'&&saved.limit===3&&saved.showFootprint&&saved.showRss&&saved.showAccounting&&saved.groupId==='app:5','saved configuration changed');
    checks.push('editor early save registration and initialized configuration');

    const main=await frame('index.html');
    await wait(()=>doc(main).querySelector('.ant-table-row'),'management preview failed');
    const sampleBar=doc(main).querySelector('.monitor-sample');
    const rankingHelp=doc(main).querySelector('[aria-label="统计口径与监控范围"]');
    assert(rankingHelp&&!sampleBar.contains(rankingHelp)&&doc(main).defaultView.getComputedStyle(rankingHelp).borderTopWidth==='0px','ranking help should be a borderless icon outside the sample bar');
    assert(sampleBar.querySelector('.live-dot')&&[...sampleBar.querySelectorAll('button')].some(button=>button.textContent==='刷新'),'ranking refresh is missing from the sample group');
    assert(doc(main).querySelector('.monitor-drawer-actions').querySelectorAll('button').length===4&&doc(main).querySelector('.monitor-desktop-action'),'ranking action groups are missing');
    rankingHelp.focus();rankingHelp.click();
    await wait(()=>rankingHelp.getAttribute('aria-expanded')==='true'&&doc(main).getElementById(rankingHelp.getAttribute('aria-controls'))?.textContent.includes('* 表示部分可读'),'ranking sampling help did not open on click');
    rankingHelp.click();
    await wait(()=>rankingHelp.getAttribute('aria-expanded')==='false','ranking sampling help did not close on second click');
    const hostMetrics=[...doc(main).querySelectorAll('.system-strip strong')].map(metric=>metric.textContent);
    assert(hostMetrics.join('|')==='—|— / —|—|—','ranking metrics must remain safe with missing host data');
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
    // Modal leave motion needs animation frames; Chrome throttles an offscreen iframe.
    main.element.scrollIntoView({block:'center'});
    const scriptEntry=[...doc(main).querySelectorAll('button')].find(button=>button.textContent==='脚本来源');
    assert(scriptEntry,'script source entry missing');scriptEntry.click();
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
    await wait(()=>doc(main).querySelector('.detail-modal').textContent.includes('会自动重启'),'verified service restart hint missing');
    main.element.style.height='640px';
    const history=()=>doc(main).querySelector('.resource-history');
    await wait(()=>history()?.querySelector('.fh-history-chart svg'),'saved history did not load');
    assert(history().querySelector('[role=tab][aria-selected=true]').textContent==='活跃足迹','default history metric changed');
    const historyTab=label=>[...history().querySelectorAll('[role=tab]')].find(tab=>tab.textContent===label);
    const historySvg=()=>history().querySelector('.fh-history-chart svg');
    const firstHeight=history().offsetHeight;
    for(const [label,value] of [['CPU','4.0%'],['RSS','1.50 GiB'],['活跃足迹','3.00 GiB']]){
      historyTab(label).click();await wait(()=>historySvg()?.getAttribute('aria-label')===label+'历史曲线','history metric did not switch');
      historySvg().dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));
      await wait(()=>history().querySelector('output')?.textContent.includes(value),'keyboard cursor lost selected metric');
      assert(Math.abs(history().offsetHeight-firstHeight)<2,'history metric changed outer size');
    }
    await wait(()=>doc(main).getElementById('process-detail-tabs-tab-pages'),'Codex context tab missing');
    const managementModal=()=>doc(main).querySelector('.process-detail-modal');
    const detailTab=key=>doc(main).getElementById('process-detail-tabs-tab-'+key);
    const activeTableBody=()=>managementModal().querySelector('.detail-tab-panel[aria-hidden=false] .detail-list-table .ant-table-body');
    for(const width of [1400,600,380])for(const theme of ['light','dark']){
      main.element.style.width=width+'px';doc(main).documentElement.dataset.theme=theme;
      doc(main).defaultView.dispatchEvent(new Event('flowhub-theme-change'));
      await new Promise(done=>setTimeout(done,20));
      assert(history().querySelector('.resource-history-plot').scrollHeight<240,'history plot is unbounded');
      const chartSvg=historySvg(),chartRect=chartSvg.getBoundingClientRect(),vb=chartSvg.viewBox.baseVal;
      assert(Math.abs(chartRect.width/chartRect.height-vb.width/vb.height)<0.05,'history chart SVG text is stretched');
      assert(doc(main).querySelectorAll('.resource-history').length===1,'duplicate history block');
      const body=doc(main).querySelector('.process-detail-modal .ant-modal-body');
      assert(body.clientHeight>0&&body.scrollHeight<=body.clientHeight+1,'modal body should stay fixed');
      assert(body.scrollWidth<=body.clientWidth+1,'detail needs page-level horizontal scrolling');
      const table=activeTableBody();
      assert(body.querySelector('.detail-list-table .ant-table-header thead')&&table?.querySelector('tbody .ant-table-row'),'instance table lost its fixed headers or rows');
      const outerHeight=managementModal().offsetHeight;
      for(const key of ['processes','pages','instances']){
        detailTab(key).click();
        await wait(()=>detailTab(key).getAttribute('aria-selected')==='true','detail tab did not activate');
        assert(Math.abs(managementModal().offsetHeight-outerHeight)<1,`detail tabs changed the modal height: w=${width} theme=${theme} key=${key} outer=${outerHeight} now=${managementModal().offsetHeight} bh=${body.offsetHeight}`);
      }
      if(width<800){
        const activeBody=activeTableBody();
        activeBody.scrollLeft=activeBody.scrollWidth;
        assert(activeBody.scrollLeft>0,'narrow table cannot scroll to its operation column');
        activeBody.scrollLeft=0;
      }
    }
    main.element.style.width='380px';
    detailTab('processes').click();
    await wait(()=>activeTableBody()?.querySelector('.name-link'),'process table missing');
    const header=managementModal().querySelector('.detail-tab-panel[aria-hidden=false] .ant-table-header');
    const filter=managementModal().querySelector('[aria-label="进程快捷筛选"]');
    const sortHeader=[...header.querySelectorAll('th')].find(th=>th.textContent.includes('内存足迹'));
    assert(sortHeader.getAttribute('aria-sort')==='descending','process default footprint sort missing');
    sortHeader.click();
    await wait(()=>sortHeader.getAttribute('aria-sort')==='ascending','process sorter did not respond');
    const lock=()=>managementModal().querySelector('.lock-process-order');
    lock().click();await wait(()=>lock().getAttribute('aria-pressed')==='true','process order lock missing');
    lock().click();
    const processNameButton=activeTableBody().querySelector('.name-link');
    processNameButton.focus();
    processNameButton.click();
    await wait(()=>activeTableBody()?.querySelector('.process-inline-detail')?.textContent.includes('当前父进程'),'process sources did not expand in the row');
    assert(processNameButton.getAttribute('aria-expanded')==='true','process name is missing expansion state');
    const top=header.getBoundingClientRect().top;
    const filterTop=filter.getBoundingClientRect().top;
    activeTableBody().scrollTop=activeTableBody().scrollHeight;
    assert(activeTableBody().scrollTop>0,'expanded process table did not scroll');
    assert(header.getBoundingClientRect().top===top&&filter.getBoundingClientRect().top===filterTop,'table headers or filter moved with process rows');
    processNameButton.click();
    await wait(()=>processNameButton.getAttribute('aria-expanded')==='false','process row did not close');
    const trendToggle=()=>managementModal().querySelector('.trend-toggle');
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
    trendToggle().click();
    await wait(()=>trendToggle().getAttribute('aria-expanded')==='false','trend region did not collapse');
    assert(doc(main).getElementById('process-detail-trend').hidden,'collapsed plot still occupies space');
    trendToggle().click();
    await wait(()=>trendToggle().getAttribute('aria-expanded')==='true','trend region did not reopen');
    detailTab('instances').click();
    await wait(()=>activeTableBody()?.querySelector('input[aria-label="选择实例 PID 103"]'),'return to instance table failed');
    checks.push('stable detail tabs; process sorting and lock; inline process details; fixed table header and filter; trend collapse');
    const retention=()=>history().querySelector('[aria-label="资源历史保留时间"]');
    retention().click();await wait(()=>history().querySelector('[role=option]'),'retention options missing');
    [...history().querySelectorAll('[role=option]')].find(option=>option.textContent==='7 天').click();
    await wait(()=>retention().textContent.includes('7 天'),'retention save was not reflected');
    assert(main.messages.some(m=>m.method==='resource_history_settings'&&m.params.hours===168),'retention did not use persistent API');
    checks.push('persisted CPU/footprint/RSS; chart keyboard cursor; fixed plot; light/dark 1400/600/380; retention save');
    const rootCheckbox=doc(main).querySelector('input[aria-label="选择实例 PID 103"]');
    assert(rootCheckbox.disabled,'root instance must remain protected');
    assert(doc(main).body.textContent.includes('root 进程：当前授权仅用于采集，不支持结束。'),'root protection reason missing');
    assert([...doc(main).querySelectorAll('.detail-modal button')].some(button=>button.textContent==='后台服务 (1)'),'matched application service shortcut missing');
    const allStop=()=>[...doc(main).querySelectorAll('.detail-lifecycle button')].find(button=>button.textContent==='全部结束');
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
    await wait(()=>allStop()&&!allStop().disabled,'cancel did not release the bulk action');
    delete main.bulkTargetCount;
    main.element.style.width=frameWidth;
    main.element.style.height=frameHeight;
    checks.push('bulk confirmation centered at 845×531 and 380×360; long list scrolls with both footer actions visible');
    doc(main).querySelector('.ant-modal .ant-table-thead input[type="checkbox"]').click();
    await wait(()=>[...doc(main).querySelectorAll('button')].some(button=>button.textContent==='结束所选'),'checkbox selection did not change bulk action');
    assert(!rootCheckbox.checked,'select all included root instance');
    [...doc(main).querySelectorAll('button')].find(button=>button.textContent==='结束所选').click();
    await wait(()=>review()?.querySelectorAll('.confirm-target').length===2
      &&review().textContent.includes('结束这 2 个运行实例？'),'selected review did not show the two targets');
    const bulkRequest=main.messages.findLast(message=>message.method==='terminate_preview');
    assert(JSON.stringify(bulkRequest.params.instanceIds)===JSON.stringify(['instance-101','instance-102']),'bulk preview scope includes unselected/protected instances');
    const cancelReview=cancelReviewButton();
    assert(cancelReview,'bulk review cancel button missing');
    await wait(()=>!cancelReview.disabled,'bulk review remained busy');cancelReview.click();
    await wait(()=>{const action=[...doc(main).querySelectorAll('button')].find(button=>button.textContent==='结束所选');return action&&!action.disabled;},'cancel did not release the selected action');
    main.failMethod='terminate_preview';
    [...doc(main).querySelectorAll('button')].find(button=>button.textContent==='结束所选').click();
    await wait(()=>doc(main).querySelector('.detail-modal .request-diagnostics'),'failed request details missing');
    const failure=main.messages.findLast(message=>message.method==='terminate_preview');
    const diagnostic=doc(main).querySelector('.detail-modal .request-diagnostics');diagnostic.querySelector('summary').click();
    const report=diagnostic.querySelector('textarea');
    assert(report.value.includes(failure.id)&&report.value.includes('terminate_preview')&&report.value.includes('main'),'copyable request correlation missing');
    assert(!diagnostic.closest('.ant-alert').textContent.includes('Error: fixture'),'raw Error prefix is still shown');
    await wait(()=>main.messages.some(message=>message.method==='diagnostic_event'&&message.params.traceId===failure.id),'UI trace does not match diagnostic event');
    let copied='';Object.defineProperty(main.element.contentWindow.navigator,'clipboard',{configurable:true,value:{writeText:async text=>{copied=text;}}});
    diagnostic.querySelector('button').click();await wait(()=>copied===report.value,'copy action did not include report');
    Object.defineProperty(main.element.contentWindow.navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('clipboard denied');}}});
    diagnostic.querySelector('button').click();await wait(()=>doc(main).activeElement===report,'clipboard fallback did not focus report');
    assert(report.selectionStart===0&&report.selectionEnd===report.value.length,'clipboard fallback did not select report');
    checks.push('request method/elapsed/trace; matched diagnostic event; copy and clipboard-denied fallback');
    doc(main).querySelector('.detail-modal .ant-modal-close').click();
    checks.push('instance select-all; dynamic bulk label; explicit preview scope; visible root restriction; cancellation');
    [...doc(main).querySelectorAll('button')].find(button=>button.textContent==='后台服务').click();
    await wait(()=>doc(main).querySelector('.background-service-record'),'background service drawer missing');
    const serviceDrawer=()=>doc(main).querySelector('.background-service-drawer');
    const serviceAction=label=>[...(serviceDrawer()?.querySelectorAll('button')??[])].find(button=>button.textContent===label);
    drawerLayout(serviceDrawer());
    searchDrawer(serviceDrawer(),'搜索后台服务','not registered');
    await wait(()=>!serviceAction('暂停服务'),'service search kept a mismatched row');
    searchDrawer(serviceDrawer(),'搜索后台服务',' 101 ');
    await wait(()=>serviceAction('暂停服务'),'service PID search did not find its running entry');
    await chooseDrawerStatus(serviceDrawer(),'后台服务状态','运行中');
    serviceAction('刷新').click();await wait(()=>main.serviceReading,'background refresh did not start');
    serviceAction('暂停服务').click();await wait(()=>doc(main).body.textContent.includes('停止这个后台服务？'),()=>`service stop review missing: drawer=${serviceDrawer()?.innerHTML.slice(0,400)} modals=${[...doc(main).querySelectorAll('.ant-modal-title')].map(el=>el.textContent).join('|')}`);
    assert(doc(main).body.textContent.includes('暂停仅限当前会话，自启动设置保留。'),'stop review omitted the effect on startup policy');
    assert(!main.messages.some(message=>message.method==='service_confirm'),'opening service review executed an action');
    let serviceConfirm=[...doc(main).querySelectorAll('.ant-modal-footer button')].find(button=>button.textContent.replace(/\s/g,'')==='确认停止服务');
    await wait(()=>serviceConfirm&&!serviceConfirm.disabled,'service confirmation remained disabled');
    await checkReviewLayout(main,serviceConfirm,{scrolls:true});
    serviceConfirm.click();
    await wait(()=>doc(main).querySelector('.monitor-drawer-actions').textContent.includes('1 已暂停'),'background list did not refresh paused state');
    assert(!serviceAction('恢复')&&!serviceAction('暂停服务'),'running and PID filters kept the paused row');
    searchDrawer(serviceDrawer(),'搜索后台服务','fixture-service');
    await chooseDrawerStatus(serviceDrawer(),'后台服务状态','已暂停');
    await wait(()=>serviceAction('恢复'),'paused service disappeared with its process');
    serviceDrawer().querySelector('.ant-drawer-close').click();await wait(()=>!serviceDrawer(),'service drawer did not close');
    [...doc(main).querySelectorAll('button')].find(button=>button.textContent.startsWith('后台服务')).click();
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
    serviceDrawer().querySelector('.ant-drawer-close').click();await wait(()=>!serviceDrawer(),'service drawer did not close after resume');
    checks.push('service restart hints; explicit stop/resume reviews; paused rows survive closing; exact service tokens; no PID termination');
    const startupStart=main.messages.length;
    [...doc(main).querySelectorAll('button')].find(button=>button.textContent==='自启动').click();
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
    const postgresShortcut=()=>[...doc(main).querySelectorAll('.detail-modal button')].find(button=>button.textContent==='自启动 / 后台服务');
    await wait(postgresShortcut,'PostgreSQL service shortcut missing without privileged match');
    await wait(()=>history()?.dataset.historyGroup==='postgres'&&retention()?.textContent.includes('7 天'),'reopened detail lost saved global retention');
    historyTab('CPU').click();await wait(()=>historySvg()?.getAttribute('aria-label')==='CPU历史曲线','second application chart missing');
    historySvg().dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));
    await wait(()=>history().querySelector('output')?.textContent.includes('85.0%'),'application history was reused from the previous selection');
    const pollHistory=()=>{const probe=main.element.contentWindow.__probe,entry=[...probe.timeouts].find(([,timer])=>timer.delay===15000);assert(entry,'history timer missing');main.element.contentWindow.clearTimeout(entry[0]);entry[1].fn();};
    main.emptyHistory=true;pollHistory();await wait(()=>history().textContent.includes('暂无此应用的历史记录'),'empty history displayed a fake chart');
    main.emptyHistory=false;main.wrongHistory=true;pollHistory();await wait(()=>history().textContent.includes('历史记录与当前应用不匹配'),'mismatched application identity was accepted');
    assert(!historySvg(),'mismatched history retained the previous plot');
    main.wrongHistory=false;pollHistory();await wait(()=>historySvg(),'history did not recover after identity mismatch');
    checks.push('reopen retains global retention; separate application histories; genuine empty state; reject mismatched response; recover');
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
    doc(main).querySelector('.detail-modal .ant-modal-close').click();
    checks.push('PostgreSQL detail shortcut without privileged match; KeepAlive hint; policy and stop target the exact service');
    const finderStart=main.messages.length;
    [...doc(main).querySelectorAll('button')].find(button=>button.textContent==='访达扩展').click();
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
    const finderDetailAction=()=>[...doc(main).querySelectorAll('.detail-modal button')].find(button=>button.textContent==='访达扩展');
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
    const chooseRestart=()=>[...doc(main).querySelectorAll('.detail-lifecycle button')].find(button=>button.textContent==='选择重启');
    doc(main).dispatchEvent(new main.element.contentWindow.Event('visibilitychange'));
    await wait(chooseRestart,'restart was missing for running GUI instances');
    chooseRestart().click();
    const instanceRow=pid=>doc(main).querySelector(`input[aria-label="选择实例 PID ${pid}"]`)?.closest('tr');
    const restartInstance=()=>[...(instanceRow(101)?.querySelectorAll('button')??[])].find(button=>button.textContent==='重启');
    await wait(restartInstance,'restart did not take the user to the eligible instances');
    assert(![...instanceRow(103).querySelectorAll('button')].some(button=>button.textContent==='重启'),'protected instance exposed restart');
    assert(!main.messages.slice(restartStart).some(message=>message.method==='restart_preview'),'choosing an instance list targeted an app');
    const confirmationButton=label=>[...doc(main).querySelectorAll('.ant-modal-footer button')]
      .find(button=>!button.disabled&&button.getClientRects().length>0&&button.textContent.replace(/\s/g,'')===label);
    restartInstance().click();
    await wait(()=>confirmationButton('确认重启此实例'),'restart confirmation did not open');
    assert(!main.messages.slice(restartStart).some(message=>message.method==='restart_confirm'),'restart ran before confirmation');
    await checkReviewLayout(main,confirmationButton('确认重启此实例'));
    [...confirmationButton('确认重启此实例').closest('.ant-modal-footer').querySelectorAll('button')]
      .find(button=>button.textContent.replace(/\s/g,'')==='取消').click();
    await wait(()=>{const action=restartInstance();return action&&!action.disabled;},'cancel did not release the restart action');
    assert(!main.messages.slice(restartStart).some(message=>message.method==='restart_confirm'),'cancelling restart still executed it');
    restartInstance().click();
    await wait(()=>restartInstance()?.disabled&&confirmationButton('确认重启此实例'),'restart review did not reopen');
    confirmationButton('确认重启此实例').click();
    await wait(()=>instanceRow(104)&&!instanceRow(101),'the new process did not replace the selected running instance in the detail');
    assert(instanceRow(102)&&instanceRow(103),'restart affected other instances');
    assert(main.messages.slice(restartStart).filter(message=>message.method==='restart_confirm').length===1,'restart was submitted more than once');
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
    const readConversations=()=>[...doc(main).querySelectorAll('.codex-contexts button')].find(button=>button.textContent==='读取对话与子进程');
    await wait(readConversations,'read conversations action was missing');
    readConversations().click();
    const workerButton=()=>doc(main).querySelector('.codex-worker-link');
    await wait(workerButton,'related process action was missing');
    const conversationPane=workerButton().closest('.codex-contexts');
    assert(conversationPane.clientHeight>0&&conversationPane.scrollHeight>conversationPane.clientHeight,'short conversation panel had no usable scroll area');
    workerButton().scrollIntoView({block:'nearest'});
    await wait(()=>{
      const button=workerButton(),box=button.getBoundingClientRect();
      return button.contains(doc(main).elementFromPoint(box.x+box.width/2,box.y+box.height/2));
    },'scrolling the conversation panel did not expose the related process action');
    workerButton().click();
    await wait(()=>doc(main).querySelector('.context-detail-modal .ant-modal-title')?.textContent==='布局测试对话','related process details did not open');
    doc(main).querySelector('.context-detail-modal .ant-modal-close').click();
    checks.push('Codex conversation tab is reachable at 520×400 and the process action scrolls into view with the trend expanded at 845×531');
    doc(main).querySelector('.detail-modal .ant-modal-close').click();

    main.restrictedFixture=true;
    doc(main).dispatchEvent(new main.element.contentWindow.Event('visibilitychange'));
    const uninstall=()=>[...doc(main).querySelectorAll('button')].find(button=>button.textContent==='停用并卸载');
    await wait(uninstall,'system monitoring action was missing');
    uninstall().click();
    const systemReview=label=>[...doc(main).querySelectorAll('.privileged-confirmation .ant-modal-confirm-btns button')]
      .find(button=>button.textContent.replace(/\s/g,'')===label);
    await wait(()=>systemReview('卸载'),'system monitoring review was missing');
    await checkReviewLayout(main,systemReview('卸载'));
    systemReview('取消').click();
    assert(!main.messages.some(message=>message.method==='privileged_disable'),'checking layout executed a privileged operation');
    checks.push('restart, startup, Finder and system monitoring reviews center and keep footer actions visible; long service details scroll');
    checks.push('application detail links to registered Finder extensions even when stopped, scoped to its app');
    const detail=await frame('widget-detail.html',true);
    await wait(()=>detail.messages.some(message=>message.type==='flowhub:widget-ready'),'detail ready missing');
    detail.send({type:'flowhub:widget-init',context:{preview:true,config:{selection:{groupId:'app:codex'}}}});
    await wait(()=>doc(detail).querySelector('.ant-modal-title')?.textContent.includes('Codex'),'selected detail failed to open');
    checks.push('management table and selected native detail preview');
    for(const element of frames)assert(element.contentWindow.__probe.errors.length===0,element.contentWindow.__probe.errors.join('; '));
    assert(errors.length===0,errors.join('; '));
    document.querySelector('#result').textContent=JSON.stringify({ok:true,checks});
  } catch(error) {document.querySelector('#result').textContent=JSON.stringify({ok:false,error:String(error),checks,frames:frames.map(element=>({url:element.src,body:element.contentDocument?.body.innerHTML.slice(0,1500),errors:element.contentWindow.__probe?.errors,messages:hosts.get(element.contentWindow)?.messages.slice(-5)}))});}
  finally {for(const element of frames)element.remove();}
})();
