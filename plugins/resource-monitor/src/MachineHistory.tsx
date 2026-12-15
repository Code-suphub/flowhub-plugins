import {useEffect,useState} from 'react';
import { formatGiB, Sparkline} from '@flowhub/plugin-common/react';
import {ResourceHistory} from './ResourceHistory';
import {systemHistoryViews,type ResourcePoint,type ResourceReport,type SystemHistoryView} from './history-model';
import type {Api} from './types';
import {bytes} from './model';

const metrics=['cpu','memory','disk','swap'] as const;
const titles={cpu:'整机 CPU',memory:'物理内存',disk:'启动盘',swap:'交换空间'};
const fields={cpu:'cpu',memory:'memoryUsed',disk:'diskUsed',swap:'swapUsed'} as const;
const icons={
 cpu:'M4 4H16V16H4Z M7 7H13V13H7Z M7 1V4 M13 1V4 M7 16V19 M13 16V19 M1 7H4 M1 13H4 M16 7H19 M16 13H19',
 memory:'M2 5H18V14H2Z M6 8V11 M10 8V11 M14 8V11 M5 14V16 M10 14V16 M15 14V16',
 disk:'M1 12L4 4H16L19 12V16H1Z M1 11H19 M5 13.5H6 M9 13.5H10',
 swap:'M2 6H17L13 2 M18 14H3L7 18',
};

function Spark({points,metric}:{points:ResourcePoint[];metric:SystemHistoryView}){
  const samples=points.slice(-121);
  const series:[number,number|null][]=[];
  for(const [index,point] of samples.entries()){
    const previous=samples[index-1];
    if(previous&&(previous.run!==point.run||previous.segment!==point.segment))series.push([point.at,null]);
    series.push([point.at,point[fields[metric]]??null]);
  }
  return <Sparkline points={series} windowSize={7_200_000} maxGap={95_000} size="regular"/>;
}

export function MetricStrip({api,active,select}:{api:Api;active?:SystemHistoryView;select:(id:SystemHistoryView)=>void}){
  const [reports,setReports]=useState<ResourceReport[]>([]);
  useEffect(()=>{
    let disposed=false,pending=false;
    async function refresh(){
      if(document.hidden||pending)return;
      pending=true;
      try{
        const next=await Promise.all(['system:cpu','system:startup-disk'].map(groupId=>api.invoke<ResourceReport>('resource_history',{groupId,recent:true})));
        if(!disposed&&next[0].groupId==='system:cpu'&&next[1].groupId==='system:startup-disk')setReports(next);
      }catch{if(!disposed)setReports([]);}
      finally{pending=false;}
    }
    void refresh();
    const timer=setInterval(refresh,60000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{disposed=true;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[api]);
  return <div className="studio-metrics" role="group" aria-label="整机历史指标">{metrics.map(key=>{
    const points=reports[key==='disk'?1:0]?.points??[];
    const last=points.at(-1),value=last?.[fields[key]];
    const total=(last?.diskAvailable??0)+(last?.diskUsed??0);
    const text=value==null?'—':key==='cpu'?value.toFixed(1)+'%':key==='disk'&&total?Math.round(value/total*100)+'%':value>=1024**3?formatGiB(value,'B')+' GiB':bytes(value);
    return <button key={key} type="button" data-metric={key} title={titles[key]+' · 近 2 小时'} aria-pressed={active===key} onClick={()=>select(key)}>
      <span><svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d={icons[key]} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round"/></svg>{titles[key]}</span>
      <strong>{text}</strong><Spark metric={key} points={points}/>
    </button>;
  })}</div>;
}

export function MachineHistory({api,initial}:{api:Api;initial:string}){
  const current=metrics.find(k=>systemHistoryViews[k].id===initial)??'cpu';
  const [preview,setPreview]=useState<SystemHistoryView>(current);
  const active=api.preview?preview:current;
  return <>
    <MetricStrip api={api} active={active} select={key=>{
      if(active===key)return;
      if(api.preview)setPreview(key);
      else api.navigate(systemHistoryViews[key].id);
    }}/>
    <ResourceHistory key={active} groupId={systemHistoryViews[active].id} api={api}/>
  </>;
}
