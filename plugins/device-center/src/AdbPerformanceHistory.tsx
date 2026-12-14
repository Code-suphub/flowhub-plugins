import {useEffect,useRef,useState} from 'react';
import {InlineNotice,Checkbox,HistoryChart,Select,Tabs,TabsList,TabsPanel,TabsTrigger} from '@flowhub/plugin-common/react';
import type {Api} from './api';
import {time} from './model';
import {DeviceDetailDisclosure} from './DeviceDetailDisclosure';

type Metric='cpu'|'memory'|'storage';
type Point={at:number;cpu:number|null;memory:[number,number]|null;storage:[number,number,number]|null};
type Report={deviceId:string;hours:number;enabled:boolean;intervalSeconds:number;from:number;to:number;points:Point[];error:string|null};
const metrics:[Metric,string][]=[['cpu','CPU'],['memory','内存'],['storage','存储']];
const retention=[{value:'48',label:'48 小时'},{value:'168',label:'7 天'}];
const gib=(kib:number)=>(kib/1024**2).toFixed(1);

export function AdbPerformanceHistory({api,id,sampledAt,online}:{api:Api;id:string;sampledAt?:number;online:boolean}){
 const [storedReport,setReport]=useState<Report|null>(null);
 const report=storedReport?.deviceId===id?storedReport:null;
 const [metric,setMetric]=useState<Metric>('cpu');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const generation=useRef(0),saving=useRef(false);
 useEffect(()=>{
  if(api.preview)return;
  let active=true,timer:ReturnType<typeof setTimeout>;
  async function poll(){
   if(document.visibilityState==='hidden'||saving.current){timer=setTimeout(()=>void poll(),15_000);return;}
   const revision=generation.current;
   try{const next=await api.request<Report>('adb_performance_history',{id});if(active&&revision===generation.current){
    if(next.deviceId!==id){setReport(null);throw Error('历史记录与当前设备不匹配，已停止显示');}
    setReport(next);setError('');
   }}
   catch(reason){if(active&&revision===generation.current)setError(reason instanceof Error?reason.message:'无法读取性能历史');}
   if(active)timer=setTimeout(()=>void poll(),15_000);
  }
  void poll();
  return()=>{active=false;clearTimeout(timer);};
 },[api,id,sampledAt]);
 async function settings(hours:number,enabled:boolean){
  if(!report||busy||api.preview)return;
  saving.current=true;generation.current++;
  setBusy(true);setError('');
  try{const next=await api.request<Report>('adb_performance_history_settings',{id,hours,enabled});if(next.deviceId!==id){setReport(null);throw Error('历史记录与当前设备不匹配，已停止显示');}setReport(next);}
  catch(reason){setError(reason instanceof Error?reason.message:'无法保存性能记录设置');}
  finally{saving.current=false;setBusy(false);}
 }
 const readings=report?.points.filter(point=>point.cpu!==null||point.memory||point.storage)??[];
 return <section className="dc-performance-history dc-telemetry-history" aria-label="性能历史" data-history-device={id}>
  <div className="dc-telemetry-bar">
   <h4>历史走势</h4>
   {report&&!report.enabled?<span className="dc-telemetry-paused" role="status">已暂停记录</span>:null}
  </div>
  {error||report?.error?<InlineNotice className="dc-warning" tone="error">{error||report?.error}</InlineNotice>:null}
  {report&&readings.length?<><Tabs value={metric} onValueChange={value=>setMetric(value as Metric)}>
   <TabsList aria-label="性能曲线指标" className="mb-2 inline-flex gap-1">{metrics.map(([key,label])=><TabsTrigger className="dc-button" key={key} value={key}>{label}</TabsTrigger>)}</TabsList>
   {metrics.map(([key,label])=><TabsPanel key={key} value={key}>
    <HistoryChart label={label+'占用历史曲线'} from={report.from} to={report.to} gapMs={150_000}
     points={report.points.map(point=>({at:point.at,value:key==='cpu'?point.cpu:point[key]&&point[key]![1]>0?point[key]![0]/point[key]![1]*100:null}))}
     formatValue={point=>{const reading=report.points.find(p=>p.at===point.at);const amount=key==='cpu'?null:reading?.[key];return key==='cpu'?point.value!.toFixed(1)+'%':amount?`${gib(amount[0])} / ${gib(amount[1])} GiB · ${point.value!.toFixed(1)}%`:'未提供';}}/>
   </TabsPanel>)}
  </Tabs><p className="dc-telemetry-status">{readings.length} 次采样 · 最近 {time(readings.at(-1)!.at)}</p></>:report?<p className="dc-telemetry-status" role="status">
   {report.enabled?(online?'暂无记录，连接时每分钟采样。':'暂无记录，等待设备重新连接。'):'暂无历史记录。'}
  </p>:!error?<p role="status" className="dc-telemetry-status">正在读取性能历史…</p>:null}
  {report?<DeviceDetailDisclosure label="记录设置" summary={report.enabled?`保留 ${report.hours===168?'7 天':'48 小时'}`:undefined}>
   <div className="dc-telemetry-settings">
    <Checkbox label="持续记录" checked={report.enabled} disabled={busy} onChange={enabled=>void settings(report.hours,enabled)}/>
    <div className="dc-telemetry-retention">
     <span>保留时间</span>
     <Select fitMenuToContent ariaLabel="性能历史保留时间" className="dc-history-select" triggerClassName="dc-button" options={retention} value={String(report.hours)} disabled={busy} onChange={hours=>void settings(Number(hours),report.enabled)}/>
    </div>
   </div>
   {report.hours===168?<p className="dc-telemetry-caution" role="status">切到 48 小时会清理更早的性能记录。</p>:null}
   <p className="dc-telemetry-status">设置适用于所有手机。外设中心运行时，每分钟采样已连接并授权的手机，最多同时记录 16 台。只保存整机读数，不记录各 App。暂停、离线或采样失败时曲线会断开。</p>
  </DeviceDetailDisclosure>:null}
 </section>;
}
