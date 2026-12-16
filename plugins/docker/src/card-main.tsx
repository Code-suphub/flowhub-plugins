import {useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Button, ConfirmDialog, formatTimestamp, pollWhileVisible, DisclosureChevron, Icon, IconButton, SegmentedControl,
  WidgetCard, WidgetCardAction, WidgetCardBody} from '@flowhub/plugin-common/react';
import type {HostContext, StopPlan} from './api';
import {containerTypes} from './widget-options';
import './card.css';

type Row = {id:string; name:string; project?:string; state:string; summary:string; status:string};
type Snapshot = {context?:string; at?:number; rows?:Row[]; error?:string; pending?:boolean};
type Request = {scope:'container';id:string} | {scope:'project';project:string};
type Plan = StopPlan & {snapshot?:Snapshot};
type Result = {context:string; at?:number; results:{id:string;name:string;stopped:boolean;error?:string}[]};
type Context = HostContext & {snapshot?:Snapshot; editorPreview?:boolean};
declare global {
  interface Window {
    DockerWidgetModel:{
      view(snapshot:Snapshot, config:Context['config']):{
        rows:Row[];visible:Row[];running:number;issues:number;project:string;error?:string;pending?:boolean;
      };
      reconcileStopResult(operation:Result|null,snapshot:Snapshot):Result|null;
    };
  }
}
const bridge=window.FlowHubWidget! as unknown as {
  onInit:(receive:(context:Context)=>void)=>void;
  invoke:<T>(params:Record<string,unknown>)=>Promise<T>;
  navigate:(page:'editor'|'detail',selection?:object)=>void;
};
const active=(row:Row)=>['running','restarting','paused'].includes(row.state);

function DockerCard(){
  const [context,setContext]=useState<Context>({});
  const [snapshot,setSnapshot]=useState<Snapshot>({pending:true});
  const [type,setType]=useState<string>();
  const [collapsed,setCollapsed]=useState(new Set<string>());
  const [review,setReview]=useState<{plan:Plan; request:Request}>();
  const [operating,setOperating]=useState(false);
  const [notice,setNotice]=useState('');
  const [operation,setOperation]=useState<Result|null>(null);
  const reviewContext=useRef<string|undefined>(undefined);
  const current=useRef<Context|undefined>(undefined);
  const lock=useRef<'reading'|'planning'|'confirming'|'stopping'|null>(null);
  const opener=useRef<HTMLButtonElement|null>(null);
  const title=useRef<HTMLButtonElement>(null);

  function accept(next:Snapshot) {
    setSnapshot(next);
    setOperation(old=>window.DockerWidgetModel.reconcileStopResult(old,next));
  }
  async function refresh(){
    const source=current.current;
    if(!source||source.preview||lock.current||document.hidden)return;
    lock.current='reading';
    try{
      const next=await bridge.invoke<Snapshot>({action:'snapshot'});
      if(source===current.current)accept(next);
    }catch(error){
      if(source===current.current)setSnapshot(old=>({...old,error:String(error)}));
    }finally{lock.current=null;}
  }
  useEffect(()=>{
    bridge.onInit(data=>{
      const previous=current.current;
      current.current=data;
      if(lock.current==='confirming'&&(data.preview||data.snapshot?.context&&data.snapshot.context!==reviewContext.current)){
        dismiss();
        setNotice('环境已变化，请重新核对停止目标。');
      }
      setContext(data);
      if(data.snapshot){
        const next=data.snapshot;
        setSnapshot(old=>(old.at??0)>(next.at??0)&&old.context===next.context?old:next);
        setOperation(old=>window.DockerWidgetModel.reconcileStopResult(old,next));
      }
      if(!data.editorPreview||!previous)void refresh();
    });
    return pollWhileVisible(5000,refresh,{immediate:false});
  },[]);

  async function prepare(request:Request,trigger:HTMLButtonElement){
    if(context.preview||lock.current)return;
    opener.current=trigger;
    lock.current='planning';
    setOperation(null);
    setNotice('正在核对停止目标…');
    try{
      const plan=await bridge.invoke<Plan>({action:'stop_preview',context:snapshot.context,...request});
      if(current.current?.preview||plan.context!==snapshot.context||
        (current.current?.snapshot?.context!==context.snapshot?.context&&current.current?.snapshot?.context!==plan.context)){
        setNotice('环境已变化，请重新核对停止目标。');return;
      }
      if(plan.snapshot)accept(plan.snapshot);
      if(!plan.targets?.length){setNotice('目标已停止，无需重复操作。');return;}
      setNotice('');
      reviewContext.current=plan.context;
      lock.current='confirming';
      setReview({plan,request});
    }catch(error){setNotice(String(error));}
    finally{if(lock.current==='planning')lock.current=null;}
  }
  function dismiss(){
    lock.current=null;
    reviewContext.current=undefined;
    setReview(undefined);
    setOperating(false);
    requestAnimationFrame(()=>{
      if(lock.current==='confirming'||lock.current==='stopping')return;
      const target=opener.current;
      if(document.activeElement===document.body||document.activeElement?.closest('.docker-card-confirm'))
        (target?.isConnected&&!target.disabled?target:title.current)?.focus({preventScroll:true});
    });
  }
  async function execute(){
    if(!review||lock.current!=='confirming'||current.current?.preview)return;
    if(review.plan.context!==snapshot.context){dismiss();setNotice('环境已变化，请重新核对停止目标。');return;}
    lock.current='stopping';
    setOperating(true);
    const {plan,request}=review;
    try{
      const response=await bridge.invoke<{snapshot:Snapshot;results:Result['results']}>({
        action:'stop_confirm',...request,context:plan.context,ids:plan.targets.map(r=>r.id),confirmed:true,
      });
      accept(response.snapshot);
      setOperation({context:plan.context,at:response.snapshot.at,results:response.results});
    }catch(error){setNotice(String(error));}
    finally{dismiss();void refresh();}
  }

  const selected=type??context.config?.type??'all';
  const v=window.DockerWidgetModel.view(snapshot,{...context.config,type:selected});
  const groups=new Map<string,Row[]>();
  for(const row of v.visible){
    const key=row.project||'';
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(row);
  }
  const failures=operation?.results.filter(row=>!row.stopped)??[];
  const navigate=(selection:object)=>bridge.navigate('detail',{...selection,context:snapshot.context});
  return <WidgetCard as="main" className="docker-card" heading={<>
    <span aria-hidden="true">▱</span>
    <Button ref={title} variant="ghost" size="xs" className="card-title" title="打开 Docker 详情"
      onClick={()=>bridge.navigate('detail')}><strong id="title">{context.title||(v.project==='*'?'Docker 容器':v.project||'独立容器')}</strong>
      <Icon name="external" size={12}/></Button>
    <span className="context">{snapshot.context}</span>
  </>} actions={<WidgetCardAction data-page="editor" label="配置组件" icon="settings" onClick={()=>bridge.navigate('editor')}/>}>
    {context.config?.showFilters!==false&&<SegmentedControl label="容器类型" options={containerTypes} value={selected} onChange={setType}/>}
    <WidgetCardBody id="content">
      {v.error||v.pending?<p role="status" className={v.error?'warning':''}>{v.error||'正在采集本机容器状态…'}</p>:<>
        <div className="overview"><span><strong>{v.running}</strong> / {v.rows.length} 运行</span>
          <span className={v.issues?'warning':''}>{v.issues} 异常</span></div>
        {!groups.size&&<p>{v.rows.length?'当前没有异常容器':'此范围暂无容器'}</p>}
        {Array.from(groups,([project,rows])=>{
          const count=v.rows.filter(r=>(r.project||'')===project&&active(r)).length;
          const folded=collapsed.has(project);
          return <section key={project}>
            <div className="project-head">{project?<>
              <IconButton label={(folded?'展开':'收起')+' '+project} aria-expanded={!folded}
                onClick={()=>setCollapsed(old=>{const next=new Set(old);if(folded)next.delete(project);else next.add(project);return next;})}>
                <DisclosureChevron/></IconButton>
              <Button variant="ghost" size="xs" className="object-link" data-open-project={project}
                onClick={()=>navigate({kind:'project',project})}>{project}</Button>
              <Button size="xs" data-project={project} disabled={context.preview||!count}
                aria-label={'停止项目 '+project+' 的全部容器'} onClick={e=>void prepare({scope:'project',project},e.currentTarget)}>
                停止全部{count?' · '+count:''}</Button>
            </>:<strong>独立容器</strong>}</div>
            {!folded&&rows.map(row=><div className="row" key={row.id}>
              <Button variant="ghost" size="xs" className="object-link" data-open-container={row.id}
                onClick={()=>navigate({kind:'container',id:row.id})}><strong>{row.name}</strong>
                <small className={row.status==='error'?'warning':''}>{row.summary}</small></Button>
              {active(row)&&<Button size="xs" data-stop={row.id} disabled={context.preview}
                aria-label={'停止容器 '+row.name} onClick={e=>void prepare({scope:'container',id:row.id},e.currentTarget)}>停止</Button>}
            </div>)}
          </section>;
        })}
      </>}
    </WidgetCardBody>
    <div role="status" className="result">{notice}
      {operation&&<strong>{operation.results.length-failures.length} 个已停止{failures.length?'，'+failures.length+' 个未确认停止':''}</strong>}
      {failures.map(row=><p key={row.id}>{row.name}：{row.error}</p>)}
    </div>
    <footer><span>{snapshot.at?formatTimestamp(snapshot.at)+' 更新'+(context.preview?' · 模拟':''):'等待首次采集'}</span>
      <Button size="xs" data-fh-card-control="" data-page="images" onClick={()=>navigate({kind:'images'})}>镜像 <Icon name="external" size={12}/></Button>
    </footer>
    {review&&<ConfirmDialog open title={review.request.scope==='project'?'停止整个项目？':'停止容器？'}
      className="docker-card-confirm" onDismiss={dismiss} onConfirm={()=>void execute()} busy={operating}
      disabled={context.preview} danger confirmLabel="确认停止" busyLabel="停止中…" size="xs">
      <p>{review.plan.context} · {review.plan.targets.length} 个容器。保留容器、网络和数据卷。</p>
      <ul>{review.plan.targets.map(row=><li key={row.id}>{row.name}</li>)}</ul>
    </ConfirmDialog>}
  </WidgetCard>;
}

const root=createRoot(document.getElementById('root')!);
root.render(<DockerCard/>);
window.addEventListener('pagehide',()=>root.unmount(),{once:true});
