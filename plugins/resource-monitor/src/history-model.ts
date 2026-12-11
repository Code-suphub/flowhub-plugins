import type {HistoryChartPoint} from '@flowhub/plugin-common/react';
export type ResourceMetric='cpu'|'footprint'|'rss'|'memoryUsed'|'swapUsed'|'diskUsed'|'diskAvailable';
export type SystemHistoryView='cpu'|'memory'|'swap'|'disk';
export const systemHistoryViews:Record<SystemHistoryView,{id:string;label:string;metrics:[ResourceMetric,string][]}>={
 cpu:{id:'system:cpu',label:'整机 CPU',metrics:[['cpu','整机 CPU']]},
 memory:{id:'system:memory',label:'物理内存',metrics:[['memoryUsed','物理内存已用']]},
 swap:{id:'system:swap',label:'Swap',metrics:[['swapUsed','Swap 已用']]},
 disk:{id:'system:startup-disk',label:'启动盘',metrics:[['diskUsed','已用空间'],['diskAvailable','可用空间']]},
};
export const systemHistoryView=(id:string|undefined)=>Object.values(systemHistoryViews).find(view=>view.id===id);
export type ResourcePoint={at:number;run:number;segment:number}&Partial<Record<ResourceMetric,number|null>>;
export interface ResourceReport {groupId:string;hours:number;intervalSeconds:number;from:number;to:number;points:ResourcePoint[];truncated:boolean;error:string|null}
const availableReading=(value:number|null|undefined):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=0;

export function historyRange(report:ResourceReport,hours:number){
 if(!hours)return report;
 const from=Math.max(report.from,report.to-hours*3_600_000);
 return {...report,from,points:report.points.filter(point=>point.at>=from&&point.at<=report.to)};
}

export function historyStats(report:ResourceReport,metric:ResourceMetric){
 let count=0,sum=0;
 let latest:{at:number;value:number}|undefined,peak:typeof latest;
 for(const row of report.points){
  const value=row[metric];
  if(row.at<report.from||row.at>report.to||!availableReading(value))continue;
  count++;
  sum+=value;
  if(!latest||row.at>=latest.at)latest={at:row.at,value};
  if(!peak||value>peak.value)peak={at:row.at,value};
 }
 return {count,latest,peak,average:count?sum/count:undefined};
}

function capacityAxis(low:number,high:number){
 if(high===0)return {min:0,max:1,ticks:[0,0.25,0.5,0.75,1]};
 const padding=Math.max((high-low)*0.06,high*0.005,0.01);
 const min=Math.max(0,low-padding);
 const max=high+padding;
 const ideal=(max-min)/5;
 const magnitude=10**Math.floor(Math.log10(ideal));
 const step=[1,2,2.5,5,10].map(value=>value*magnitude).find(value=>value>=ideal)??10*magnitude;
 const first=Math.ceil(min/step),last=Math.floor(max/step);
 // Round away floating-point tails so the axis shows the intended tick values.
 const ticks=Array.from({length:last-first+1},(_,index)=>Number(((first+index)*step).toPrecision(12)));
 return {min,max,ticks};
}

export function historyModel(report:ResourceReport,metric:ResourceMetric,{adaptiveCapacity=false}={}){
 const values=report.points.map(p=>p[metric]).filter(availableReading);
 const maximum=Math.max(0,...values);
 const disk=metric==='diskUsed'||metric==='diskAvailable';
 const [factor,unit]:[number,string]=metric==='cpu'?[1,'%']:disk?(maximum>=1e12?[1e12,' TB']:[1e9,' GB']):
   maximum<1024**3?[1024**2,' MiB']:[1024**3,' GiB'];
 const scaled=maximum/factor;
 const magnitude=10**Math.floor(Math.log10(Math.max(1,scaled)));
 const max=metric==='cpu'?Math.max(100,Math.ceil(scaled/100)*100):[1,2,5,10].map(n=>n*magnitude).find(n=>n>=scaled)??10*magnitude;
 const points:HistoryChartPoint[]=[];let previous:ResourcePoint|undefined;
 for(const row of report.points){
  if(previous&&(row.run!==previous.run||row.segment!==previous.segment)&&row.at>previous.at)points.push({at:previous.at+Math.min(1,(row.at-previous.at)/2),value:null});
  const value=row[metric];points.push({at:row.at,value:availableReading(value)?value/factor:null});previous=row;
 }
 const axis=adaptiveCapacity&&metric!=='cpu'&&values.length
  ?capacityAxis(Math.min(...values)/factor,scaled)
  :undefined;
 return {points,max,unit,factor,axis};
}
