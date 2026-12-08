import {memo,useEffect,useMemo,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {Button,EmptyState,HistoryChart,Select,Tabs,TabsList,TabsPanel,TabsTrigger} from '@flowhub/plugin-common/react';
import {InfoPopover} from './InfoPopover';
import type {Api} from './types';
import {bytes} from './model';
import {historyModel,systemHistoryView,systemHistoryViews,type ResourceMetric,type ResourceReport} from './history-model';
const applicationMetrics:[ResourceMetric,string][]=[['cpu','CPU'],['footprint','活跃足迹'],['rss','RSS']];
const retention=[{value:'48',label:'48 小时'},{value:'168',label:'7 天'}];

/** 展示应用或整机指标的历史采样与全局保留设置。 */
export const ResourceHistory=memo(function ResourceHistory({api,groupId,headerAction}:{api:Api;groupId:string;headerAction?:ReactNode}){
 const systemView=systemHistoryView(groupId);
 const startupDisk=systemView===systemHistoryViews.disk;
 const metrics=systemView?.metrics??applicationMetrics;
 const [stored,setStored]=useState<ResourceReport>();const report=stored?.groupId===groupId?stored:undefined;
 const [metric,setMetric]=useState<ResourceMetric>(systemView?.metrics[0][0]??'footprint'),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const live=useRef(true),reading=useRef(false),saving=useRef(false),revision=useRef(0);
 const [reload,setReload]=useState(0);
 useEffect(()=>{
  live.current=true;let disposed=false,timer:ReturnType<typeof setTimeout>;
  async function read(){
   clearTimeout(timer);
   if(!reading.current&&!saving.current&&!document.hidden){
    reading.current=true;const version=revision.current;
    try{const next=await api.invoke<ResourceReport>('resource_history',{groupId});if(!disposed&&live.current&&version===revision.current){
     if(next.groupId!==groupId){setStored(undefined);throw Error('历史记录与当前选择不匹配，已停止显示');}
     setStored(next);setError('');
    }}catch(reason){if(!disposed&&live.current&&version===revision.current)setError(reason instanceof Error?reason.message:'无法读取资源历史');}
    finally{reading.current=false;}
   }
   if(!disposed){clearTimeout(timer);timer=setTimeout(()=>void read(),15_000);}
  }
  const visible=()=>{if(!document.hidden)void read();};
  void read();document.addEventListener('visibilitychange',visible);
  return()=>{disposed=true;live.current=false;clearTimeout(timer);document.removeEventListener('visibilitychange',visible);};
 },[api,groupId,reload]);
 async function change(hours:number){
  if(api.preview||saving.current)return;saving.current=true;revision.current++;setBusy(true);setError('');
  try{const next=await api.invoke<ResourceReport>('resource_history_settings',{groupId,hours});if(live.current){
   if(next.groupId!==groupId){setStored(undefined);throw Error('历史记录与当前选择不匹配，已停止显示');}
   setStored(next);
  }}catch(reason){if(live.current)setError(reason instanceof Error?reason.message:'无法保存保留时间');}
  finally{saving.current=false;if(live.current)setBusy(false);}
 }
 const model=useMemo(()=>report?historyModel(report,metric):undefined,[report,metric]);
 return <section className="resource-history" aria-label="资源历史" data-history-group={groupId}>
  <Tabs value={metric} onValueChange={value=>setMetric(value as ResourceMetric)}>
  <div className="resource-history-toolbar">
   {systemView?null:<strong className="text-xs">历史曲线</strong>}
   {report&&metrics.length>1?<TabsList aria-label="资源历史指标" className="resource-history-segments">{metrics.map(([key,label])=><TabsTrigger key={key} value={key} className="resource-history-tab">{label}</TabsTrigger>)}</TabsList>:null}
   <div className="resource-history-retention flex items-center gap-1.5">
    <span className="muted text-xs">保留</span>
    <Select ariaLabel="资源历史保留时间" options={retention} value={String(report?.hours??48)} disabled={!report||busy||api.preview} onChange={hours=>void change(Number(hours))}/>
    <InfoPopover label="资源历史说明" zIndex={1500}>
     <div className="resource-help-list">
      <div><strong>采样频率</strong> 后台每分钟保存一次读数，关闭页面后继续记录。</div>
      <div><strong>保留策略</strong> 对应用和整机指标一起生效，缩短时会清理过期记录。</div>
      {startupDisk?<div><strong>已用空间</strong> 总容量减去可用空间，包含 APFS 容器中其他共享卷的占用。</div>:null}
      {systemView===systemHistoryViews.cpu?<div><strong>CPU 口径</strong> 整机上限为 100%，显示采样时刻的使用率。</div>:null}
      {systemView?null:<div><strong>CPU 口径</strong> 按单核 100% 计，可超过 100%。</div>}
      <div><strong>断点与隐私</strong> 缺失读数留空。仅保存指标、时间和应用匿名标识。</div>
     </div>
    </InfoPopover>
    {headerAction}
   </div>
  </div>
  {report?.hours===168?<p className="muted text-xs">改回 48 小时会清理更早记录。</p>:null}
  {error||report?.error?<div className="flex items-center gap-2 mb-2"><p role="alert" className="danger text-xs">{error||report?.error}</p><Button size="sm" variant="ghost" disabled={busy} onClick={()=>setReload(value=>value+1)}>重新读取</Button></div>:null}
  {report?metrics.map(([key,label])=><TabsPanel key={key} value={key}>
    <div className="resource-history-plot">{report.points.length&&model?<HistoryChart height={systemView?160:86} points={model.points} from={report.from} to={report.to} max={model.max} unit={model.unit} gapMs={95_000} label={label+'历史曲线'} formatValue={point=>startupDisk?`${point.value!.toFixed(2)}${model.unit}`:key==='cpu'?point.value!.toFixed(1)+'%':bytes(point.value!*model.factor)}/>:<EmptyState size="compact" title={systemView?`暂无${systemView.label}历史记录`:'暂无此应用的历史记录'} description="后台会自动积累，下一分钟继续采样。"/>}</div>
   </TabsPanel>):!error?<p role="status" className="muted text-xs py-3">正在读取历史…</p>:null}
  {report?.truncated?<p className="muted text-xs">仅显示最近 12000 次采样</p>:null}
  </Tabs>
 </section>;
});
