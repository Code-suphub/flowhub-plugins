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
export function historyModel(report:ResourceReport,metric:ResourceMetric){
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
 return {points,max,unit,factor};
}
