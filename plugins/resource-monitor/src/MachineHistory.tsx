import {useEffect,useId,useState} from 'react';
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
  const id=useId(),field=fields[metric];
  const samples=points.slice(-121).filter(p=>p[field]!=null&&Number.isFinite(p[field]));
  const values=samples.map(p=>p[field]!);
  const min=Math.min(...values),max=Math.max(...values);
  const end=points.at(-1)?.at??0;
  let line='',fill='',start=0,previous=0;
  samples.forEach((p,i)=>{
    const x=100-(end-p.at)/72000;
    const y=max===min?16:29-25*(p[field]!-min)/(max-min);
    const move=!i||p.at-samples[i-1].at>95000;
    if(move){
      if(i)fill+=' L'+previous+',32 '+start+',32Z';
      start=x;
    }
    const command=(move?'M':'L')+x.toFixed(2)+','+y.toFixed(2);
    line+=command;fill+=command;previous=x;
  });
  return <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop stopColor="currentColor" stopOpacity=".23"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>
    {line.includes('L')?<><path d={fill+' L'+previous+',32 '+start+',32Z'} fill={'url(#'+id+')'}/>
      <path d={line} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" strokeWidth="1.5" strokeLinejoin="round"/></>:
      <path d="M0 16H100" stroke="currentColor" opacity=".4" strokeDasharray="2 5"/>}
  </svg>;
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
    const text=value==null?'—':key==='cpu'?value.toFixed(1)+'%':key==='disk'&&total?Math.round(value/total*100)+'%':bytes(value).replace(/(\.\d)\d GiB$/,'$1 GiB');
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
