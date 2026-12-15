import {useEffect,useRef,useState} from 'react';
import {Alert,Button,Empty,Tag} from 'antd';
import { DisclosureButton, formatTimestamp, Disclosure} from '@flowhub/plugin-common/react';
import {RequestDetails} from './RequestDetails';
import {applicationIdentity,useApplications} from './applications';
import {displayError,errorText,RequestError} from './errors';
import type {DisplayError} from './errors';
import type {AdministratorAuthorization,Api,ScriptNode,ScriptObserver,ScriptObservation} from './types';

/** 读取宿主观察状态，并串行提交观察配置。 */
export function useScriptObserver(api:Api){
  const [observer,setObserver]=useState<ScriptObserver>(),[error,setError]=useState<DisplayError>(''),[legacy,setLegacy]=useState(false),[loading,setLoading]=useState(false),[changing,setChanging]=useState(false);
  const mounted=useRef(true),reading=useRef(false),configuring=useRef(false),latest=useRef<()=>Promise<void>>(async()=>{});
  useEffect(()=>{
    mounted.current=true;let alive=true,native=false,timer:ReturnType<typeof setTimeout>|undefined;
    async function read(){
      clearTimeout(timer);if(reading.current||document.hidden){if(alive)timer=setTimeout(()=>void read(),1000);return;}
      reading.current=true;if(alive)setLoading(true);
      try{
        const next=await api.invoke<ScriptObserver>('script_observer_status');
        if(!next||typeof next.supported!=='boolean'||!Array.isArray(next.records)||!Array.isArray(next.observations))throw Error('自动观察需要新版 FlowHub。');
        native=true;if(alive){setObserver(previous=>previous&&(previous.revision??0)>(next.revision??0)?previous:next);setError('');}
      }catch(reason){if(alive){if(!native){setLegacy(true);return;}setError(displayError(reason));}}
      finally{reading.current=false;if(alive){setLoading(false);if(native)timer=setTimeout(()=>void read(),1000);}}
    }
    latest.current=read;void read();const visible=()=>{if(!document.hidden)void read();};document.addEventListener('visibilitychange',visible);
    return()=>{alive=false;mounted.current=false;clearTimeout(timer);document.removeEventListener('visibilitychange',visible);latest.current=async()=>{};};
  },[api]);
  async function configure(settings:Partial<Pick<ScriptObserver,'enabled'|'keychainNames'>>){
    if(api.preview||configuring.current)return;configuring.current=true;setChanging(true);setError('');
    try{const next=await api.invoke<ScriptObserver>('script_observer_config',settings);if(mounted.current)setObserver(previous=>previous&&(previous.revision??0)>(next.revision??0)?previous:next);}
    catch(reason){if(mounted.current)setError(displayError(reason));}
    finally{configuring.current=false;if(mounted.current)setChanging(false);}
  }
  return {observer,error,legacy,loading,changing,configure,refresh:()=>latest.current()};
}
const authorizationResult = {granted:'已授权', canceled:'已取消', failed:'未获授权'};

function AdministratorDetails({authorization, name}: {authorization?:AdministratorAuthorization|null; name:string}) {
  if (!authorization) {
    return <p className="muted text-xs mb-2">系统弹窗显示的请求方为 {name}。PID 和路径将在匹配到系统授权记录后显示。</p>;
  }
  return <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 mb-3 text-xs">
    <dt className="muted">授权请求进程</dt><dd className="m-0 break-all">{authorization.name}</dd>
    <dt className="muted">进程 ID</dt><dd className="m-0">{authorization.pid}</dd>
    <dt className="muted">系统记录路径</dt><dd className="m-0 path break-all">{authorization.path}</dd>
    <dt className="muted">认证结果</dt><dd className="m-0">{authorizationResult[authorization.status]} · {formatTimestamp(authorization.at)}</dd>
  </dl>;
}

function ProcessChain({chain,applications}:{chain:ScriptNode[];applications:ReturnType<typeof useApplications>}){
  return <ol className="script-chain mt-2">{chain.map(node=><li key={`${node.pid}:${node.started}`}>
    <strong>{node.appPath?applicationIdentity(node,applications).name:node.name} · PID {node.pid}</strong>
    <p className="path muted text-xs">{node.executable}</p>
  </li>)}</ol>;
}

/** 展开认证窗口记录，读取与窗口同时采集的来源线索。 */
export function AuthorizationRecords({api,observations,selectedEventId,stale,enabled}:{api:Api;observations:ScriptObservation[];selectedEventId?:string;stale:boolean;enabled:boolean}){
  const [id,setId]=useState(selectedEventId),[event,setEvent]=useState<ScriptObservation>(),[error,setError]=useState<DisplayError>(''),[loading,setLoading]=useState(false);
  const [replaying, setReplaying] = useState(false);
  const request=useRef(0);
  const administratorAt=observations.find(item=>item.id===id)?.administratorAt;
  const selectedEvent=event?.id===id?event:undefined;
  const launch=selectedEvent?.verifiedLaunch;
  const records=selectedEvent?.candidates?.filter(record=>record.id!==launch?.recordId)??[];
  const applications=useApplications(api,[...(launch?.chain??[]),...records.flatMap(record=>[record.source,...record.chain].filter((value):value is NonNullable<typeof value>=>!!value))]);
  useEffect(()=>{if(selectedEventId)setId(selectedEventId);},[selectedEventId]);
  useEffect(()=>{
    let alive=true;const sequence=++request.current;setEvent(previous=>previous?.id===id?previous:undefined);setError('');setLoading(false);setReplaying(false);
    if(id){setLoading(true);void api.invoke<ScriptObservation>('script_observer_event',{id})
      .then(next=>{if(alive&&sequence===request.current)setEvent(next);})
      .catch(reason=>{if(alive&&sequence===request.current)setError(displayError(reason));})
      .finally(()=>{if(alive&&sequence===request.current)setLoading(false);});}
    return()=>{alive=false;request.current++;};
  },[api,id,administratorAt]);
  async function replay(eventId: string) {
    const sequence = request.current;
    setReplaying(true);
    setError('');
    try {
      await api.invoke('script_observer_replay', {id: eventId});
    } catch (reason) {
      if (sequence === request.current) setError(displayError(reason));
    } finally {
      if (sequence === request.current) setReplaying(false);
    }
  }
  return <div className="script-records">
    {!observations.length?<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="尚未观察到系统认证窗口"/>:null}
    {observations.map(item=><section className="script-record" key={item.id}>
      <DisclosureButton className="script-record-toggle" expanded={id===item.id} onClick={()=>setId(id===item.id?undefined:item.id)}><span className="script-record-summary"><strong>{item.requestApp?'钥匙串访问 · '+item.requestApp:item.administratorName?`管理员认证 · ${item.launcherName?`${item.launcherName} → `:''}${item.administratorName}`:'系统认证窗口 · 来源待核实'}</strong><span className="muted text-xs">{formatTimestamp(item.firstSeen)} · 窗口 {item.windowId}{item.launcherName?'':` · ${item.candidateCount} 条同时段脚本线索`}</span></span><span className="script-record-state"><Tag color={item.visible&&!stale?'blue':undefined}>{stale?'待核实':item.visible?'可见':'最近未见'}</Tag><span className="muted text-xs">{id===item.id?'收起':'详情'}</span></span></DisclosureButton>
      {id===item.id?<div className="script-record-detail">
        {item.administratorName&&!item.requestApp?<AdministratorDetails name={item.administratorName} authorization={event?.id===item.id?event.administrator:undefined}/>
          :<p className="muted text-xs mb-2">{item.requestApp?'应用名取自系统钥匙串弹窗。脚本线索单独列出。':'窗口由系统 SecurityAgent 展示。下面仅为当时的脚本线索，不是已确认的发起方。'}</p>}
        {event?.id===item.id&&launch?<div className="text-xs"><strong>已核验启动链</strong><ProcessChain chain={launch.chain} applications={applications}/></div>:null}
        {loading?<p role="status">正在读取当时的启动链…</p>:null}
        {error?<Alert type="warning" title={errorText(error)} description={error instanceof RequestError?<RequestDetails error={error}/>:undefined}/>:null}
        {event?.id === item.id && event.canReplay && !api.preview ? <Button size="small" className="mb-2" disabled={!enabled} loading={replaying} onClick={() => void replay(item.id)}>重看右上角提示</Button> : null}
        {event?.id===item.id&&!records.length&&!item.requestApp&&!item.administratorName?<p className="muted text-xs">没有采集到可关联的脚本；可能由应用直接请求认证，或脚本已退出。</p>:null}
        {records.length>0&&item.administratorName?<p className="muted text-xs">同时段脚本线索</p>:null}
        {records.map(record=><Disclosure className="mt-2" key={record.id} open={records.length === 1&&!launch}
          summaryClassName="text-xs" label={<>{record.source?applicationIdentity(record.source,applications).name:'来源未确认'} · {record.process.name} · PID {record.process.pid}</>}>
          <ProcessChain chain={record.chain} applications={applications}/>{record.chainNote?<p className="muted text-xs">{record.chainNote}</p>:null}
        </Disclosure>)}
        {item.candidateCount>8?<p className="muted text-xs mt-2">同时段线索较多，仅保留其中 8 条。</p>:null}
      </div>:null}
    </section>)}
    {id&&!observations.some(item=>item.id===id)?<Alert type="info" title="选中的记录已过期或已被上限淘汰。"/>:null}
  </div>;
}
