import {useEffect,useId,useMemo,useRef,useState} from 'react';
import './history-chart.css';

export type HistoryChartPoint={at:number;value:number|null};
export type HistoryChartProps={points:HistoryChartPoint[];from:number;to:number;label:string;max?:number;unit?:string;height?:number;formatValue?:(point:HistoryChartPoint)=>string;gapMs?:number;fixedRange?:boolean;axis?:{min:number;max:number;ticks:readonly number[]};detail?:boolean};
const clock=new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const precise=new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
const timeOfDay=new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const dayOfMonth=new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit'});
const timeSteps=[5,10,15,30,60,120,180,240,360,720,1440,2880,5760].map(minutes=>minutes*60_000);

function timeTicks(from:number,to:number,width:number){
 const target=(to-from)/Math.max(1,Math.floor(width/118));
 const step=timeSteps.find(interval=>interval>=target)??Infinity;
 if(!Number.isFinite(step))return [];
 const offset=new Date(to).getTimezoneOffset()*60_000;
 const first=Math.ceil((from-offset)/step)*step+offset;
 const edge=(to-from)*66/width;
 const ticks:{at:number;label:string}[]=[];
 const formatter=step>=86_400_000?dayOfMonth:to-from>86_400_000?clock:timeOfDay;
 for(let at=first;at<to-edge;at+=step){
  if(at>from+edge)ticks.push({at,label:formatter.format(at)});
 }
 return ticks;
}

/** 依据容器实际宽度自适应 SVG 坐标系，避免宽屏或紧凑高度下文字被拉伸。 */
export function HistoryChart({points,from,to,label,max=100,unit='%',height=132,formatValue,gapMs=120_000,fixedRange=false,axis,detail=false}:HistoryChartProps){
 const description=useId();
 const root=useRef<HTMLDivElement>(null);
 const [viewWidth,setViewWidth]=useState(400);
 const [active,setActive]=useState<number|null>(null);
 const [focused,setFocused]=useState(false);
 const viewHeight=Math.max(72,Math.round(height));
 const low=axis?.min??0,high=axis?.max??max;
 const axisTicks=axis?.ticks??[0,max/2,max];
 const tickWidth=Math.max(...axisTicks.map(value=>(value+unit).length));
 const leftPad=axis?Math.max(36,tickWidth*5+7):36;
 const rightPad=16,topPad=10,bottomPad=24;
 const plotWidth=Math.max(80,viewWidth-leftPad-rightPad);
 const plotHeight=Math.max(36,viewHeight-topPad-bottomPad);
 const plotBottom=topPad+plotHeight;
 const model=useMemo(()=>{
  const rows=points.filter(p=>Number.isFinite(p.at)&&p.at>=from&&p.at<=to).sort((a,b)=>a.at-b.at);
  const valid=(p:HistoryChartPoint|undefined):p is HistoryChartPoint&{value:number}=>p?.value!=null&&Number.isFinite(p.value)&&p.value>=low&&p.value<=high;
  const first=rows.find(valid)?.at;
  const start=fixedRange?from:Math.max(from,Math.min(first??to,to-5*60_000));
  const x=(at:number)=>leftPad+(at-start)/Math.max(1,to-start)*plotWidth;
  const y=(value:number)=>topPad+(high-value)/(high-low)*plotHeight;
  const isolated:{at:number;value:number}[]=[];
  let count=0,path='';
  for(const [index,p] of rows.entries()){
   if(!valid(p))continue;
   const previous=rows[index-1],next=rows[index+1];
   const connected=valid(previous)&&p.at-previous.at<=gapMs;
   path+=(connected?'L':'M')+x(p.at).toFixed(2)+','+y(p.value).toFixed(2);
   if(!connected&&(!valid(next)||next.at-p.at>gapMs))isolated.push(p);
   count++;
  }
  return {rows,start,x,y,path,count,isolated};
 },[points,from,to,low,high,gapMs,leftPad,plotWidth,plotHeight,fixedRange]);
 const hasData=model.count>0;
 useEffect(()=>{
  const element=root.current;
  if(!element||typeof ResizeObserver==='undefined')return;
  const sync=(measuredWidth:number)=>{
   const width=Math.round(measuredWidth);
   if(width>=180)setViewWidth(current=>Math.abs(current-width)>=2?width:current);
  };
  sync(element.clientWidth);
  const observer=new ResizeObserver(([entry])=>sync(entry.contentRect.width));
  observer.observe(element);
  return()=>observer.disconnect();
 },[hasData]);
 const index=active===null?null:Math.min(active,model.rows.length-1);
 const selected=index===null?null:model.rows[index];
 const validSelected=selected?.value!=null&&Number.isFinite(selected.value)&&selected.value>=low&&selected.value<=high;
 const ticks=axis&&plotHeight<110?axisTicks.filter((_,position)=>position%2===0):axisTicks;
 const times=detail&&hasData?timeTicks(model.start,to,plotWidth):[];
 const selectedX=selected?model.x(selected.at):0;
 const selectedY=validSelected?model.y(selected.value!):topPad;
 const tooltipWidth=144;
 const tooltipLeft=selectedX+tooltipWidth+10<=viewWidth?selectedX+10:Math.max(0,selectedX-tooltipWidth-10);
 const tooltipTop=Math.max(0,Math.min(viewHeight-47,selectedY>=50?selectedY-46:selectedY+10));
 const readout=selected?<><time dateTime={new Date(selected.at).toISOString()}>{precise.format(selected.at)}</time><strong>{validSelected?(formatValue?.(selected)??selected.value?.toFixed(1)+unit):'未提供'}</strong></>:null;
 const hint=model.count===1?'已记录首个采样点，下一次采样后形成曲线':'悬浮或聚焦图表可查看采样值';
 function pointer(clientX:number,rect:DOMRect){
  const at=model.start+Math.max(0,Math.min(1,((clientX-rect.left)/Math.max(1,rect.width)*viewWidth-leftPad)/plotWidth))*(to-model.start);
  let low=0,high=model.rows.length-1;
  while(low<high){const mid=Math.floor((low+high)/2);if(model.rows[mid].at<at)low=mid+1;else high=mid;}
  if(low>0&&at-model.rows[low-1].at<model.rows[low].at-at)low--;
  setActive(low);
 }
 if(!hasData)return <div className="fh-history-chart__empty" role="status">此指标暂无历史读数</div>;
 return <div className={detail?'fh-history-chart fh-history-chart--detail':'fh-history-chart'} ref={root}>
  <svg viewBox={`0 0 ${viewWidth} ${viewHeight}`} style={{height:viewHeight}} role="img" aria-label={label} aria-describedby={description} tabIndex={0}
   onFocus={()=>{setFocused(true);setActive(model.rows.length-1);}} onBlur={()=>{setFocused(false);setActive(null);}}
   onPointerMove={event=>{if(model.rows.length)pointer(event.clientX,event.currentTarget.getBoundingClientRect());}}
   onPointerLeave={()=>{if(!focused)setActive(null);}}
   onKeyDown={event=>{
    if(!model.rows.length||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    setActive(event.key==='Home'?0:event.key==='End'?model.rows.length-1:Math.max(0,Math.min(model.rows.length-1,(index??model.rows.length-1)+(event.key==='ArrowLeft'?-1:1))));
   }}>
   {[...ticks].reverse().map(value=><g key={value} className="fh-history-chart__grid"><line x1={leftPad} x2={leftPad+plotWidth} y1={model.y(value)} y2={model.y(value)}/><text x={leftPad-4} y={model.y(value)+3} textAnchor="end">{value}{unit}</text></g>)}
   {times.map(({at,label})=><g key={at} className="fh-history-chart__time-tick"><line x1={model.x(at)} x2={model.x(at)} y1={topPad} y2={plotBottom}/>
    <text x={model.x(at)} y={viewHeight-6} textAnchor="middle">{label}</text></g>)}
   <path d={model.path}/>
   {model.isolated.map(point=><circle key={point.at} cx={model.x(point.at)} cy={model.y(point.value)} r="2.5"/>)}
   {selected?<g className="fh-history-chart__cursor"><line x1={selectedX} x2={selectedX} y1={topPad} y2={plotBottom}/>{validSelected?<circle cx={selectedX} cy={selectedY} r={detail?4:3}/>:null}</g>:null}
   <text x={leftPad} y={viewHeight-6}>{clock.format(model.start)}</text><text x={leftPad+plotWidth} y={viewHeight-6} textAnchor="end">{clock.format(to)}</text>
  </svg>
  <p className="sr-only" id={description}>聚焦图表后，用左右方向键查看采样，Home 和 End 跳到首尾。中断处不连线。</p>
  {detail?<p className="fh-history-chart__hint" aria-hidden={Boolean(readout)}>{readout?null:hint}</p>:null}
  <output className={detail?(readout?'fh-history-chart__readout':'sr-only'):undefined}
   style={detail&&readout?{left:`${tooltipLeft/viewWidth*100}%`,top:tooltipTop,width:tooltipWidth}:undefined}
   aria-live={focused?'polite':'off'}>{readout??(detail?null:hint)}</output>
 </div>;
}
