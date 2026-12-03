import {useEffect,useRef,useState} from 'react';
import {Alert,Descriptions,Empty,Modal,Tag} from 'antd';
import {Button,Select} from '@flowhub/plugin-common/react';
import {SearchInput} from './SearchInput';
import {RequestDetails} from './RequestDetails';
import {displayError,errorText,RequestError} from './errors';
import type {DisplayError} from './errors';
import type {Api,BackgroundService,ServicePlan,ServiceSnapshot} from './types';
import {ResourceDrawer} from './ResourceDrawer';
import {confirmationLayout} from './confirmationLayout';
import {filterServices,serviceInScope,serviceStatus,type ServiceFilter} from './service-model';

const serviceFilters=[
  {value:'all',label:'全部'},
  {value:'running',label:'运行中'},
  {value:'paused',label:'已暂停'},
  {value:'idle',label:'未运行'},
] satisfies {value:ServiceFilter;label:string}[];
const statusLabels={running:'运行中',paused:'已暂停',idle:'已登记，等待触发'};
const statusColors={running:'green',paused:'orange',idle:undefined};

export {restartLabel,sameServiceProcess} from './service-model';

/** 轮询服务登记，并在操作核对和执行期间暂停轮询。 */
export function useBackgroundServices(api:Api,active:boolean){
  const [data,setData]=useState<ServiceSnapshot>(),[error,setError]=useState<DisplayError>('');
  const reading=useRef<Promise<void>|undefined>(undefined),operations=useRef(0),latest=useRef<()=>Promise<void>>(async()=>{});
  useEffect(()=>{
    if(!active)return;
    let alive=true,timer:ReturnType<typeof setTimeout>|undefined;
    async function read(){
      clearTimeout(timer);if(reading.current)return reading.current;
      if(operations.current||document.hidden){timer=setTimeout(()=>void read(),5000);return;}
      const pending=(async()=>{try{const value=await api.invoke<ServiceSnapshot>('services_snapshot');if(alive){setData(value);setError('');}}
      catch(reason){if(alive)setError(displayError(reason));}
      finally{reading.current=undefined;if(alive)timer=setTimeout(()=>void read(),5000);}})();
      reading.current=pending;return pending;
    }
    latest.current=read;void read();
    const visible=()=>{if(!document.hidden)void read();};document.addEventListener('visibilitychange',visible);
    return()=>{alive=false;clearTimeout(timer);document.removeEventListener('visibilitychange',visible);latest.current=async()=>{};};
  },[api,active]);
  async function withOperation<T,>(action:()=>Promise<T>):Promise<T>{
    operations.current++;
    try{await reading.current;return await action();}
    finally{operations.current--;}
  }
  return {data,error,refresh:()=>latest.current(),withOperation};
}

/** 展示登记服务及其暂停、恢复确认流程。 */
export function BackgroundServices({api,data,error,scope,onClose,onRefresh,onChanged,onAuthorize,withOperation}:{api:Api;data?:ServiceSnapshot;error:DisplayError;scope?:{appPath?:string;ids?:string[];name?:string};onClose:()=>void;onRefresh:()=>Promise<void>;onChanged:()=>void;onAuthorize:()=>void;withOperation:<T>(action:()=>Promise<T>)=>Promise<T>}){
  const [query,setQuery]=useState(''),[plan,setPlan]=useState<ServicePlan>(),[busy,setBusy]=useState(false),[failure,setFailure]=useState<DisplayError>(''),[notice,setNotice]=useState('');
  const [status,setStatus]=useState<ServiceFilter>('all');
  const [expires,setExpires]=useState(0),[remaining,setRemaining]=useState(0);
  const alive=useRef(true),operating=useRef(false);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{if(!plan)return;const tick=()=>setRemaining(Math.max(0,Math.ceil((expires-Date.now())/1000)));tick();const timer=setInterval(tick,500);return()=>clearInterval(timer);},[plan,expires]);
  async function prepare(service:BackgroundService,action:'stop'|'resume'){
    if(api.preview||operating.current)return;operating.current=true;setBusy(true);setFailure('');setNotice('');
    try{const value=await withOperation(()=>api.invoke<ServicePlan>('service_preview',{id:service.id,action}));if(alive.current){setPlan(value);setExpires(Date.now()+value.expiresIn*1000);}}
    catch(reason){if(alive.current)setFailure(displayError(reason));}
    finally{operating.current=false;if(alive.current)setBusy(false);}
  }
  async function execute(){
    if(!plan||remaining<=0||api.preview||operating.current)return;operating.current=true;setBusy(true);setFailure('');
    try{const result=await withOperation(()=>api.invoke<{ok:boolean;message:string}>('service_confirm',{token:plan.token,confirmed:true}));if(alive.current){setNotice(result.message);setPlan(undefined);onChanged();await onRefresh();}}
    catch(reason){if(alive.current){setFailure(displayError(reason));setPlan(undefined);}}
    finally{operating.current=false;if(alive.current)setBusy(false);}
  }
  const scoped=data?.services.filter(service=>serviceInScope(service,scope))??[];
  const rows=filterServices(scoped,query,status);
  const shownError=failure||error;
  return <ResourceDrawer open title={scope?.name?`${scope.name} · 后台服务`:'后台服务'} zIndex={1400} onClose={()=>{if(!busy&&!plan)onClose();}} closable={!busy&&!plan} mask={{closable:!busy&&!plan}} keyboard={!busy&&!plan} className="background-service-drawer">
    <div className="resource-drawer-toolbar">
      <SearchInput className="drawer-search" value={query} onChange={event=>setQuery(event.target.value)} onClear={()=>setQuery('')}
        placeholder="搜索服务名称、PID 或路径" aria-label="搜索后台服务"/>
      <Select className="drawer-filter" aria-label="后台服务状态" options={serviceFilters}
        value={status} onChange={value=>setStatus(value as ServiceFilter)}/>
      <Button size="sm" className="compact-button" disabled={busy||!!plan} onClick={()=>{setFailure('');void onRefresh();}}>刷新</Button>
    </div>
    {api.preview?<Alert type="info" title="只读预览，不执行服务操作。" className="mt-2"/>:null}
    {shownError?<Alert type="warning" showIcon title={errorText(shownError)} description={shownError instanceof RequestError?<RequestDetails error={shownError}/>:undefined} className="mt-2" action={/授权|升级|未连接|连接系统/.test(errorText(shownError))?<Button size="sm" onClick={onAuthorize}>检查授权</Button>:<Button size="sm" onClick={()=>{setFailure('');void onRefresh();}}>刷新列表</Button>}/>:null}
    {notice?<Alert type="success" showIcon title={notice} className="mt-2"/>:null}
    <div className="resource-drawer-list">
      <div className="grid gap-3">{rows.map(service=>{
        const state=serviceStatus(service);
        return <article className="background-service-record" key={service.id}>
        <div className="flex flex-wrap items-center gap-2"><strong className="min-w-0 flex-1">{service.name}</strong><Tag color={statusColors[state]}>{statusLabels[state]}</Tag></div>
        <div className="muted text-xs mt-1">{service.label} · {service.domain}{service.identity?` · PID ${service.identity.pid}`:''}{!service.paused&&service.restartHint?` · ${service.restartHint}`:''}</div>
        <details className="text-xs mt-2"><summary>配置与范围</summary><div className="path muted mt-1">程序：{service.program}<br/>配置：{service.plistPath}</div></details>
        {service.blockedReason?<p className="warning text-xs mt-2">{service.blockedReason}</p>:null}
        <div className="flex justify-end mt-2">{service.paused?<Button size="sm" disabled={api.preview||busy||!!plan||!service.canResume} onClick={()=>void prepare(service,'resume')}>恢复</Button>:<Button size="sm" variant="danger" disabled={api.preview||busy||!!plan||!service.canStop} onClick={()=>void prepare(service,'stop')}>暂停服务</Button>}</div>
      </article>;})}</div>
      {!rows.length?<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={data?(scoped.length?'没有符合筛选条件的后台服务':'当前范围没有可管理的后台服务'):error?'服务列表暂不可读取':'正在读取后台服务…'}/>:null}
    </div>
    <Modal {...confirmationLayout} title={plan?.action==='stop'?'停止这个后台服务？':'恢复这个后台服务？'} open={!!plan} zIndex={1600} confirmLoading={busy} closable={!busy} mask={{closable:!busy}} keyboard={!busy} onCancel={()=>{if(!busy)setPlan(undefined);}} onOk={()=>void execute()} okText={remaining<=0?'确认已过期':plan?.action==='stop'?'确认停止服务':'确认恢复启动'} cancelText="取消" okButtonProps={{danger:plan?.action==='stop',disabled:api.preview||remaining<=0}} cancelButtonProps={{disabled:busy}}>
      <Alert type="warning" showIcon title={plan?.action==='stop'?'暂停服务并请求进程退出，可能中断连接或任务。':'按原配置恢复服务，可能立即启动相关进程。'} className="mb-3"/>
      {plan?.action==='stop'?<p className="muted text-xs mb-3">{plan.service.domain==='system'?'本次开机内暂停，影响所有用户。自启动设置保留。':'暂停仅限当前会话，自启动设置保留。'}</p>:null}
      {plan?<Descriptions column={1} size="small" items={[{key:'label',label:'服务',children:plan.service.label},{key:'domain',label:'范围',children:plan.service.domain},{key:'pid',label:'当前 PID',children:plan.service.identity?.pid??'未运行'},{key:'program',label:'程序',children:<span className="path">{plan.service.program}</span>},{key:'path',label:'配置文件',children:<span className="path">{plan.service.plistPath}</span>}]}/>:null}
      {failure?<Alert type="error" title={errorText(failure)} description={failure instanceof RequestError?<RequestDetails error={failure}/>:undefined}/>:null}
    </Modal>
  </ResourceDrawer>;
}
