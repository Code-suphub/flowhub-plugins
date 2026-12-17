import {formatNumber} from '@flowhub/plugin-common/format';
import {memo,useEffect,useId,useMemo,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {confirmationProps} from './confirmationLayout';
import {Modal} from 'antd';
import { useDraftClose,SegmentedControl,pollWhileVisible, formatTimestamp, Button,DetailLayout,MetricSummary,TrendToolbar,DisclosureChevron,EmptyState,HistoryChart,Tabs,TabsList,TabsPanel,TabsTrigger} from '@flowhub/plugin-common/react';
import {resourceHelp} from './helpProps';
import {HelpPopover} from '@flowhub/plugin-common/react';
import type {Api} from './types';
import {bytes} from './model';
import {historyModel,historyRange,historyStats,systemHistoryView,systemHistoryViews,type ResourceMetric,type ResourceReport} from './history-model';
const applicationMetrics:[ResourceMetric,string][]=[['cpu','CPU'],['footprint','活跃足迹'],['rss','RSS']];
const retention=[{value:'48',label:'48 小时'},{value:'168',label:'7 天'}];
const viewingRanges=[{value:1,label:'1 小时'},{value:24,label:'24 小时'},{value:72,label:'3 天'},{value:0,label:'全部'}];

/** 展示应用或整机指标的历史采样与全局保留设置。 */
export const ResourceHistory=memo(function ResourceHistory({api,groupId,active=true,headerAction}:{api:Api;groupId:string;active?:boolean;headerAction?:ReactNode}){
 const systemView=systemHistoryView(groupId);
 const startupDisk=systemView===systemHistoryViews.disk;
 const metrics=systemView?.metrics??applicationMetrics;
 const [stored,setStored]=useState<ResourceReport>();const report=stored?.groupId===groupId?stored:undefined;
 const [metric,setMetric]=useState<ResourceMetric>(systemView?.metrics[0][0]??'footprint'),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [viewHours,setViewHours]=useState(24);
 const [retentionDraft,setRetentionDraft]=useState<string|null>(null);
 const rangeName=useId(),retentionName=useId();
 const chartSpace=useRef<HTMLDivElement>(null);
 const [chartHeight,setChartHeight]=useState(92);
 const live=useRef(true),saving=useRef(false),revision=useRef(0);
 const [reload,setReload]=useState(0);
 useEffect(()=>{
  live.current=true;
  return()=>{live.current=false;};
 },[]);
 useEffect(()=>{
  if(!active)return;
  let disposed=false;
  async function read(){
   if(!saving.current&&!document.hidden){
    const version=revision.current;
    try{const next=await api.invoke<ResourceReport>('resource_history',{groupId});if(!disposed&&live.current&&version===revision.current){
     if(next.groupId!==groupId){setStored(undefined);throw Error('历史记录与当前选择不匹配，已停止显示');}
     setStored(next);setError('');
    }}catch(reason){if(!disposed&&live.current&&version===revision.current)setError(reason instanceof Error?reason.message:'无法读取资源历史');}
   }
  }
  const stop=pollWhileVisible(15_000,read,{afterRead:true});
  return()=>{disposed=true;stop();};
 },[active,api,groupId,reload]);
 const hasReport=Boolean(report);
 useEffect(()=>{
  const element=chartSpace.current;
  if(!element||typeof ResizeObserver==='undefined')return;
  const observer=new ResizeObserver(([entry])=>setChartHeight(Math.max(82,Math.round(entry.contentRect.height)-22)));
  observer.observe(element);
  return()=>observer.disconnect();
 },[hasReport,metric]);

 async function change(hours:number){
  if(api.preview||saving.current)return false;saving.current=true;revision.current++;setBusy(true);setError('');
  try{const next=await api.invoke<ResourceReport>('resource_history_settings',{groupId,hours});if(live.current){
   if(next.groupId!==groupId){setStored(undefined);throw Error('历史记录与当前选择不匹配，已停止显示');}
   setStored(next);
   if(viewHours>next.hours)setViewHours(24);
   return true;
  }}catch(reason){if(live.current)setError(reason instanceof Error?reason.message:'无法保存保留时间');}
  finally{saving.current=false;if(live.current)setBusy(false);}
  return false;
 }
 const selectedHours=report&&viewHours>report.hours?24:viewHours;
 const visibleReport=useMemo(()=>report?historyRange(report,selectedHours):undefined,[report,selectedHours]);
 const model=useMemo(()=>visibleReport?historyModel(visibleReport,metric,{adaptiveCapacity:true}):undefined,[visibleReport,metric]);
 const stats=useMemo(()=>systemView&&visibleReport?historyStats(visibleReport,metric):undefined,[systemView,visibleReport,metric]);
 const errorNotice=error||report?.error?<div className="flex items-center gap-2 mb-2"><p role="alert" className="danger text-xs">{error||report?.error}</p><Button size="sm" variant="ghost" disabled={busy} onClick={()=>setReload(value=>value+1)}>重新读取</Button></div>:null;

 const storedRetention=retention.find(option=>Number(option.value)===report?.hours);
 const shrinking=retentionDraft!==null&&!!report&&Number(retentionDraft)<report.hours;
 const retentionButton=<Button variant="secondary" size="sm" className="system-history-retention"
  aria-haspopup="dialog" disabled={!storedRetention||busy||api.preview} onClick={()=>setRetentionDraft(storedRetention?.value??null)}>
  <span className="muted">{systemView?'数据保留':'保留'}</span> <strong>{storedRetention?.label??'—'}</strong>
  <DisclosureChevron/>
 </Button>;
 const retentionClose=useDraftClose({dirty:retentionDraft!==null&&retentionDraft!==storedRetention?.value,
  identity:groupId,busy,close:()=>setRetentionDraft(null)});
 const retentionEditor=<Modal {...confirmationProps(busy)} title="历史数据保留" className="history-retention-dialog" open={retentionDraft!==null} width={360} zIndex={1250}
  okText="应用"
  okButtonProps={{disabled:!storedRetention||retentionDraft===storedRetention.value||api.preview}}
  onCancel={()=>{if(!saving.current)retentionClose.requestClose();}}
  onOk={async()=>{if(storedRetention&&retentionDraft!==null&&retentionDraft!==storedRetention.value&&await change(Number(retentionDraft)))setRetentionDraft(null);}}>
  {retentionClose.confirmation}
  <p className="muted mb-3">此设置同时用于整机和应用历史。当前保留 {storedRetention?.label??'—'}。</p>
  <SegmentedControl label="数据保留时长" radioName={retentionName} options={retention} value={retentionDraft??''} disabled={busy}
   onChange={value=>setRetentionDraft(value)}/>
  {shrinking?<p className="system-history-warning warning" role="status">应用后会清理早于 48 小时的历史记录。</p>:null}
  {error?<p className="danger mt-2" role="alert">{error}</p>:null}
 </Modal>;
 const rangeControl=<SegmentedControl label="查看范围" radioName={rangeName} value={selectedHours} onChange={setViewHours}
  options={viewingRanges.map(option=>({...option,disabled:!!report&&option.value>report.hours}))} disabled={!report}/>;
 if(systemView){
  const describeMetric=systemView===systemHistoryViews.cpu?'使用率 · 整机上限 100%':startupDisk?'启动磁盘容量': '已用容量';
  const format=(value:number|undefined)=>value===undefined||!model?'—':startupDisk?`${(value/model.factor).toFixed(2)}${model.unit}`:metric==='cpu'?`${value.toFixed(1)}%`:bytes(value);
  const metricLabel=metrics.find(([key])=>key===metric)?.[1]??systemView.label;
  const plot=<div ref={chartSpace} className="system-history-plot">
   {visibleReport&&model?(stats?.count?<HistoryChart key={selectedHours} height={chartHeight} points={model.points} from={visibleReport.from} to={visibleReport.to}
    detail fixedRange={selectedHours!==0} max={model.max} axis={model.axis} unit={model.unit} gapMs={95_000}
    label={metricLabel+'历史曲线'} formatValue={point=>format(point.value!*model.factor)}/>:<EmptyState size="compact"
    title="所选范围暂无读数" description={selectedHours?'后台会继续采样，可切换到更长的范围。':'后台会继续采样。'}/>)
    :!error?<p className="muted" role="status">正在读取历史…</p>:null}
  </div>;
  const statistics=[
   {label:'最新采样',value:stats?.latest?.value,detail:stats?.latest?formatTimestamp(stats.latest.at, 'sample'):'暂无读数'},
   {label:'区间平均',value:stats?.average,detail:stats?`${formatNumber(stats.count, 0)} 条读数`:'—'},
   {label:'区间峰值',value:stats?.peak?.value,detail:stats?.peak?formatTimestamp(stats.peak.at, 'sample'):'暂无读数'},
  ];
  return <DetailLayout className="system-history" aria-label={`${systemView.label}历史`} data-history-group={groupId}
   headerClassName="system-history-header" header={<>
    <div><h1>{systemView.label}</h1><p className="muted">{describeMetric}</p></div>
    {retentionButton}
   </>} summary={<MetricSummary className="system-history-stats fh-detail-tile" label="所选范围摘要"
    items={statistics.map(item=>({...item,value:format(item.value)}))}/>}>
   {retentionEditor}
   <Tabs className="system-history-body" value={metric} onValueChange={value=>setMetric(value as ResourceMetric)}>
    <TrendToolbar className="system-history-toolbar" label="历史趋势范围"
     heading={startupDisk?<TabsList appearance="segmented" aria-label="资源历史指标" className="resource-history-segments">{metrics.map(([key,label])=><TabsTrigger key={key} value={key} className="resource-history-tab">{label}</TabsTrigger>)}</TabsList>:metric==='cpu'?'使用率趋势':'用量趋势'}>
     {rangeControl}
    </TrendToolbar>
    {errorNotice}
    {startupDisk?metrics.map(([key])=><TabsPanel key={key} value={key} className="system-history-panel fh-detail-tile">{key===metric?plot:null}</TabsPanel>)
     :<div className="system-history-panel fh-detail-tile">{plot}</div>}
   </Tabs>
   <footer className="system-history-footer muted">
    <span className="flex items-center gap-1">每 {report?.intervalSeconds??60} 秒采样
     <HelpPopover {...resourceHelp} label="采样说明" placement="topLeft">
      <div className="resource-help-list">
       <div>关闭窗口后继续采样，缺失读数留空。</div>
       <div>仅保存指标、时间和应用匿名标识。</div>
      </div>
     </HelpPopover>
    </span>
    {model?.axis?<span>纵轴按区间缩放</span>:null}
    {startupDisk?<span>已用空间包含 APFS 容器共享占用</span>:null}
    {report?.truncated?<span>仅显示最近 12000 次采样</span>:null}
   </footer>
  </DetailLayout>;
 }

 return <section className="resource-history application-history" aria-label="应用资源历史" data-history-group={groupId}>
  {retentionEditor}
  <Tabs value={metric} onValueChange={value=>setMetric(value as ResourceMetric)}>
  <TrendToolbar className="resource-history-toolbar" label="应用历史趋势范围" heading={<strong>历史趋势</strong>}>
   {report&&metrics.length>1?<TabsList appearance="segmented" aria-label="资源历史指标" className="resource-history-segments">{metrics.map(([key,label])=><TabsTrigger key={key} value={key} className="resource-history-tab">{label}</TabsTrigger>)}</TabsList>:null}
   <div className="resource-history-retention flex items-center gap-1.5">
    {rangeControl}
    {retentionButton}
    <HelpPopover {...resourceHelp} label="资源历史说明" zIndex={1500}>
     <div className="resource-help-list">
      <div><strong>采样频率</strong> 后台每分钟保存一次读数，关闭页面后继续记录。</div>
      <div><strong>保留策略</strong> 对应用和整机指标一起生效，缩短时会清理过期记录。</div>
      <div><strong>CPU 口径</strong> 按单核 100% 计，可超过 100%。</div>
      <div><strong>断点与隐私</strong> 缺失读数留空。仅保存指标、时间和应用匿名标识。</div>
     </div>
    </HelpPopover>
    {headerAction}
   </div>
  </TrendToolbar>
  {errorNotice}
  {visibleReport?metrics.map(([key,label])=><TabsPanel key={key} value={key}>
    <div ref={key===metric?chartSpace:undefined} className="resource-history-plot">{visibleReport.points.length&&model?<HistoryChart detail height={chartHeight} points={model.points} from={visibleReport.from} to={visibleReport.to}
     fixedRange={selectedHours!==0} max={model.max} axis={model.axis} unit={model.unit} gapMs={95_000} label={label+'历史曲线'}
     formatValue={point=>key==='cpu'?point.value!.toFixed(1)+'%':bytes(point.value!*model.factor)}/>:<EmptyState size="compact" title="所选范围暂无历史读数" description="后台会继续采样，可切换查看范围。"/>}</div>
   </TabsPanel>):!error?<p role="status" className="muted text-xs py-3">正在读取历史…</p>:null}
  {model?<p className="resource-history-axis muted text-xs">{model.axis?'纵轴按区间缩放':metric==='cpu'?'纵轴从 0% 开始':'纵轴从 0 开始'}</p>:null}
  {report?.truncated?<p className="muted text-xs">仅显示最近 12000 次采样</p>:null}
  </Tabs>
 </section>;
});
