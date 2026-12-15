import {useEffect,useState} from 'react';
import { ListAction, LoadFeedback, pollWhileVisible, formatPercent, Icon, Sparkline} from '@flowhub/plugin-common/react';
import {ResourceHistory} from './ResourceHistory';
import {systemHistoryViews,type ResourcePoint,type ResourceReport,type SystemHistoryView} from './history-model';
import type {Api} from './types';
import {bytes} from './model';

const metrics=['cpu','memory','disk','swap'] as const;
const titles={cpu:'整机 CPU',memory:'物理内存',disk:'启动盘',swap:'交换空间'};
const fields={cpu:'cpu',memory:'memoryUsed',disk:'diskUsed',swap:'swapUsed'} as const;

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
  const [error,setError]=useState('');
  const [reading,setReading]=useState(true);
  const [revision,retry]=useState(0);
  useEffect(()=>{
    let disposed=false;
    async function refresh(){
      setReading(true);
      try{
        const next=await Promise.all(['system:cpu','system:startup-disk'].map(groupId=>api.invoke<ResourceReport>('resource_history',{groupId,recent:true})));
        if(disposed)return;
        if(next[0].groupId!=='system:cpu'||next[1].groupId!=='system:startup-disk')throw Error('指标不匹配');
        setReports(next);
        setError('');
      }catch{if(!disposed)setError('整机指标读取失败');}
      finally{if(!disposed)setReading(false);}
    }
    const stop=pollWhileVisible(60000,refresh);
    return ()=>{disposed=true;stop();};
  },[api,revision]);
  return <>
    <LoadFeedback initialLabel="正在读取整机指标…" hasData={reports.length>0}
      loading={reading} error={error} retryLabel="重试读取指标" retry={()=>retry(n=>n+1)}/>
    <div className="studio-metrics" role="group" aria-label="整机历史指标">{metrics.map(key=>{
    const points=reports[key==='disk'?1:0]?.points??[];
    const last=points.at(-1),value=last?.[fields[key]];
    const total=(last?.diskAvailable??0)+(last?.diskUsed??0);
    const text=value==null?'—':key==='cpu'?formatPercent(value):key==='disk'&&total?formatPercent(value/total*100,0):bytes(value);
    return <ListAction key={key} appearance="row" data-metric={key} title={titles[key]+' · 近 2 小时'} aria-pressed={active===key} onClick={()=>select(key)}>
      <span><Icon name={key}/>{titles[key]}</span>
      <strong>{text}</strong><Spark metric={key} points={points}/>
    </ListAction>;
  })}</div></>;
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
