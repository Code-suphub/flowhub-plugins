// Development-only dependency of the design studio. No native or network transport.
import {detailFrom,rankingFrom,sampleContexts,sampleScriptActivity,sampleSnapshot,statusFrom} from '../src/model';
import type {Api,Config,Group,RankingOrder,BackgroundService,Process,Snapshot} from '../src/types';
import type {ResourceReport} from '../src/history-model';

const GiB=2**30;
export type Scenario='normal'|'stale'|'empty'|'pressure';
function aggregate(group:Group) {
  const totals=(rows:Process[])=>({
    memory:rows.reduce((n,p)=>n+(p.memory||0),0),
    footprint:rows.reduce((n,p)=>n+(p.footprint||0),0),
    cpu:rows.reduce((n,p)=>n+(p.cpu||0),0),
    canTerminate:rows.every(p=>!p.protected),incomplete:false,footprintIncomplete:false
  });
  const ids=[...new Set(group.processes.map(p=>p.instanceId!))];
  return {...group,...totals(group.processes),instances:ids.map(id=>{
    const members=group.processes.filter(p=>p.instanceId===id);
    return {id,root:members[0],count:members.length,...totals(members)};
  })};
}

function demoSnapshot(){
  const sample=sampleSnapshot();
  const readings=[18.4,11.8,7.2,4.9,2.1,1.3,.6,3.6];
  sample.groups=sample.groups.map((g,i)=>{
    g.processes.forEach((p,k)=>{
      p.instanceId=g.id+'-1';
      p.cpu=readings[i]*(k===0&&g.processes.length>1?.65:k===0?1:.35/(g.processes.length-1));
    });
    if(g.id==='app:qq')g.processes[1].instanceId=g.id+'-2';
    if(g.id==='android:410')g.iconKey='android';
    return aggregate(g);
  });
  return sample;
}

export function history(snapshot:Snapshot,groupId:string,hours:number,empty=false):ResourceReport {
  const to=Date.now(),from=to-hours*3600000;
  const row=snapshot.groups.find(g=>g.id===groupId);
  const n=hours*60;
  const points=empty?[]:Array.from({length:n+1},(_,i)=>{
    const j=n-i, z=Math.sin(j*.037),w=Math.sin(j*.43),v=Math.sin(j*1.231)*Math.sin(j*.071);
    const pulse=Math.max(0,Math.sin(j*.106))**16*(.66+.34*Math.cos(j*.021));
    const memoryUsed=(snapshot.system.usedMemory||0)+GiB*(.48*z+.21*w+.09*v-.36*pulse);
    const diskAvailable=(snapshot.system.startupDisk?.availableBytes||0)+Math.floor(j/26)*24e6+Math.floor(j/53)*42e6;
    const cpu=Math.max(0,(row?.cpu??snapshot.system.cpuUsage??0)*(1+.33*z+.18*w+.14*v)+24*pulse);
    return {at:to-j*60000,run:1,segment:1,cpu:row?cpu:Math.min(100,cpu),
      memoryUsed,diskAvailable,diskUsed:500e9-diskAvailable,swapUsed:(snapshot.system.swapUsed||0)+(Math.floor(j/23)-Math.floor(j/37))*12e6,
      footprint:(row?.footprint||0)*(1+.09*z+.04*w+.04*v),rss:(row?.memory||0)*(1+.05*z+.015*v)};
  });
  return {groupId,hours,intervalSeconds:60,from,to,points,truncated:false,error:null};
}

function service(name:string,index:number):BackgroundService{
  const app=index>1;
  const label=app?'demo.'+name.toLowerCase()+'.sync':'homebrew.mxcl.'+name;
  const program=app?'/Applications/'+name+'.app/Contents/MacOS/'+name:'/opt/homebrew/opt/'+name+'/bin/'+(name==='redis'?'redis-server':name);
  return {id:String(index+1).repeat(64),label,name:app?name+' 同步助手':name,domain:'gui/501',
    plistPath:'/Users/demo/Library/LaunchAgents/'+label+'.plist',program,appPath:app?'/Applications/'+name+'.app':null,
    restart:'always',restartHint:'服务会自动重新启动',loaded:true,paused:false,userOwned:true,
    identity:index===1?null:{pid:1201+index,uid:501,started:1700000000000+index,executable:program},
    canStop:true,canResume:false,blockedReason:''};
}

export function createSession(){
  const data=demoSnapshot();
  const services=['redis','nginx','Codex','Arc'].map(service);
  const startup=[['MySQL','mysql'],['PostgreSQL','postgresql'],['Codex','launch-agent'],['Arc','launch-agent']].map(([name,kind],i)=>({
    id:'demo.'+kind+i,name,kind,state:i===1?'disabled':'enabled',loaded:i!==1,revision:'demo-'+i,pid:900+i,stopRevision:'demo-stop-'+i
  }));
  const extensions=['Codex','Arc','Safari'].map((name,i)=>({name:name+' 文件扩展',id:'demo.finder.'+i,
    appPath:'/Applications/'+name+'.app',bundlePath:'/Applications/'+name+'.app/Contents/PlugIns/Files.appex',
    state:i===0?'enabled':'disabled',runningCount:i===0?1:0,revision:'demo-'+i}));
  const scripts=sampleScriptActivity();
  const event={id:'request-1',windowId:12,owner:scripts.records[0].process,firstSeen:Date.now()-24000,lastSeen:Date.now(),visible:true,candidateCount:1,candidates:scripts.records.slice(0,1),canReplay:true};
  const observer={supported:true,enabled:true,available:true,interval:1,keychainNames:false,records:scripts.records,observations:[event]};
  const actions=new Map<string,()=>unknown>();
  let retention=168,helper=false,serial=0;
  const plan=(confirm:()=>unknown)=>{const token=String(++serial);actions.set(token,confirm);return {token,expiresIn:30};};
  const state={
    scenario:'normal' as Scenario,includeSystem:false,sorting:{key:'footprint',order:'descend'} as RankingOrder,
    config:{title:'资源监控',display:'all',showFootprint:true,showRss:false} as Config,
    editor:()=>({} as Config),
    notify:(_message:string)=>{},navigate:(_group?:string)=>{},close:()=>{},save:()=>{},overview:()=>{},
    current():Snapshot {
      const stale=state.scenario==='stale',empty=state.scenario==='empty';
      return {...data,at:empty?0:Date.now()-(stale?160000:0),stale,system:empty?{}:{...data.system,
        ...(state.scenario==='pressure'?{cpuUsage:86.4,pressure:'warning',usedMemory:29.4*GiB}: {})},
        groups:empty?[]:data.groups,includeSystem:state.includeSystem,sorting:state.sorting,scriptRunningCount:scripts.records.filter(r=>r.running).length};
    },
    status(){
      const snap=state.current();
      const status=statusFrom(snap);
      if(state.includeSystem)status.rows=statusFrom({...snap,groups:snap.groups.map(g=>({...g,system:false}))}).rows;
      const {key,order}=state.sorting;
      const value=(r:typeof status.rows[number])=>key==='processCount'?r.count:key==='accounting'?r.systemAccounting?.footprint||0:r.values[key]||0;
      status.rows.sort((a,b)=>(value(a)-value(b))*(order==='ascend'?1:-1));
      return {...status,sorting:state.sorting};
    }
  };
  function respond(method:string,p:Record<string,any>){
    const snap=state.current();
    const group=snap.groups.find(g=>g.id===p.groupId||g.processes.some(row=>row.pid===p.identity?.pid));
    const privilege=()=>({ok:true,status:helper?'enabled':'notRegistered',message:helper?'已授权':'未安装',checking:false,vivoStartupSupported:true,vivoStartupControl:helper});
    switch(method){
      case 'snapshot':case 'refresh':return snap;
      case 'status_snapshot':return state.status();
      case 'set_view_preferences':
        if(p.sorting)state.sorting=p.sorting;
        if(typeof p.includeSystem==='boolean')state.includeSystem=p.includeSystem;
        return rankingFrom(state.current(),p.query,state.includeSystem);
      case 'ranking_snapshot':case 'refresh_summary':return rankingFrom(snap,p.query,state.includeSystem);
      case 'group_detail':return detailFrom(snap,p.groupId,p.trackedPids,p.contextPids);
      case 'application_state':return {canQuit:!!group?.appPath&&group.canTerminate,quitInstances:group?.canTerminate?group.instances?.map(i=>i.id):[],message:'',
        contextKind:p.groupId==='app:codex'?'codex':p.groupId==='app:arc'?'arc':null};
      case 'application_metadata':return {applications:[]};
      case 'contexts':case 'arc_tasks':{
        const kind=p.groupId==='app:arc'?'arc':'codex';
        if(!group)throw Error('该应用已退出');
        const linked=group.processes[kind==='arc'?1:2];
        const result=sampleContexts(kind,linked?snap:demoSnapshot(),p);
        if(!linked)for(const entry of result.entries)entry.processes=[];
        return result;
      }
      case 'resource_history_settings':case 'resource_history':
        if(method==='resource_history_settings'&&(p.hours===48||p.hours===168))retention=p.hours;
        return history(snap,p.groupId,p.recent?2:retention,state.scenario==='empty');
      case 'services_snapshot':return {at:Date.now(),supported:true,services:structuredClone(services)};
      case 'service_preview':{
        const item=services.find(s=>s.id===p.id)!;
        return {action:p.action,service:{...item},...plan(()=>{
          const stop=p.action==='stop';Object.assign(item,{loaded:!stop,paused:stop,identity:stop?null:service(item.name.split(' ')[0],services.indexOf(item)).identity,canResume:stop,canStop:!stop});
          return {ok:true,message:item.name+(stop?' 已暂停':' 已恢复')};
        })};
      }
      case 'service_confirm':case 'quit_confirm':case 'restart_confirm':case 'terminate_confirm':{
        const act=actions.get(p.token);actions.delete(p.token);
        if(!act||!p.confirmed)throw Error('请重新确认');
        return act();
      }
      case 'quit_preview':case 'restart_preview':case 'terminate_preview':{
        if(!group)throw Error('进程已退出');
        const ids=p.instanceIds??(p.instanceId?[p.instanceId]:null);
        const targets=group.processes.filter(t=>p.identity?t.pid===p.identity.pid:!ids||ids.includes(t.instanceId));
        if(!targets.length||targets.some(t=>t.protected))throw Error('所选进程不可操作');
        const instances=group.instances?.filter(i=>!ids||ids.includes(i.id));
        return {name:group.name,force:false,targets,root:targets[0],instanceId:p.instanceId,appPath:group.appPath,
          scope:{kind:p.identity?'process':p.instanceIds?'instances':'instance',instances,name:group.name,root:targets[0]},...plan(()=>{
            const remaining=group.processes.filter(t=>!targets.includes(t));
            const restart=method==='restart_preview';
            const next=restart?targets.map(t=>({...t,pid:t.pid+5000,started:Date.now()*1000,instanceId:t.instanceId+'-new'})):[];
            data.groups=data.groups.flatMap(g=>g.id!==group.id?[g]:remaining.length||restart?[aggregate({...g,processes:[...remaining,...next]})]:[]);
            return {requested:true,reopened:restart,restartTarget:next[0],results:targets.map(t=>({pid:t.pid,sent:true,requested:true,exited:true})),snapshot:state.current()};
          })};
      }
      case 'startup_snapshot':return {rows:structuredClone(startup)};
      case 'startup_set':case 'startup_stop':{
        const row=startup.find(item=>item.id===p.id)!;
        if(method==='startup_set')row.state=p.enabled?'enabled':'disabled';
        row.loaded=method==='startup_set'&&p.enabled;
        if(!row.loaded)Object.assign(row,{pid:undefined,stopRevision:undefined});
        return {enabled:!!p.enabled,processChanged:true,stopped:true};
      }
      case 'finder_extensions_snapshot':return {rows:structuredClone(extensions)};
      case 'finder_extension_set':{
        const row=extensions.find(item=>item.id===p.id)!;
        row.state=p.enabled?'enabled':'disabled';row.runningCount=0;
        return {enabled:p.enabled,runningCount:0};
      }
      case 'script_activity':return scripts;
      case 'script_observer_status':case 'script_observer_config':
        if(typeof p.enabled==='boolean')observer.enabled=p.enabled;
        if(typeof p.keychainNames==='boolean')observer.keychainNames=p.keychainNames;
        return {...observer,at:Date.now(),revision:Date.now()};
      case 'script_observer_event':return event;
      case 'privileged_status':return privilege();
      case 'privileged_enable':case 'privileged_disable':helper=method==='privileged_enable';return privilege();
      case 'flowhub_status':state.overview();return {};
      case 'script_observer_replay':case 'focus_app':case 'open_context':case 'accessibility_settings':case 'login_items_settings':
        state.notify('已模拟窗口跳转，未调用 macOS');return {shown:true};
      default:throw Error('未知预览操作 '+method);
    }
  }
  const api:Api={preview:false,widget:false,invoke:async<T,>(method:string,params={})=>respond(method,params) as T,
    status:async()=>state.status(),editor:fn=>{state.editor=fn;},navigate:id=>state.navigate(id),closeDetail:()=>state.close(),
    saveCardConfig:async patch=>{state.config={...state.config,...patch};state.save();},
    ready(){},dispose(){actions.clear();},subscribe:()=>()=>{}};
  return Object.assign(state,{api});
}
