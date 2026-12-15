import {useEffect,useId,useMemo,useRef,useState} from 'react';
import './history-chart.css';

export type HistoryChartPoint={at:number;value:number|null};
export type HistorySeriesPoint = {at:number;values:readonly (number|null)[]};
type HistoryLine = {label:string;color:string};
type Sample = HistoryChartPoint | HistorySeriesPoint;
export type HistoryChartProps = {
 from:number;to:number;label:string;max?:number;unit?:string;height?:number;gapMs?:number;
 fixedRange?:boolean;axis?:{min:number;max:number;ticks:readonly number[]};detail?:boolean;
 interpolation?:'linear'|'step';showPoints?:boolean;emptyText?:string;
} & (
 | {points:HistoryChartPoint[];series?:never;formatValue?:(point:HistoryChartPoint)=>string}
 | {points:HistorySeriesPoint[];series:readonly HistoryLine[];formatValue?:never}
);

function valueAt(row:Sample|undefined,index:number){
 return row && 'values' in row ? row.values[index] : row?.value;
}
const numberFormat=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
/** Round data bounds to readable ticks, optionally zooming in on a non-negative metric. */
export function historyAxis(values: readonly number[], zoomed = false) {
  let low = Infinity, high = -Infinity;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  if (low === Infinity) return { min: 0, max: 1, ticks: [0, 0.5, 1] };
  const padding = zoomed ? Math.max(1, (high - low) * 0.1) : Math.max(0.1, high * 0.08);
  const floor = zoomed && low >= 0 ? Math.max(0, low - padding) : Math.min(0, low);
  const ceiling = Math.max(high + padding, floor + padding);
  const ideal = (ceiling - floor) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(ideal));
  const step = ([1, 2, 2.5, 5, 10].find(value => value * magnitude >= ideal) ?? 10) * magnitude;
  const first = Math.floor(floor / step), last = Math.ceil(ceiling / step);
  const ticks = Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(10)));
  return { min: ticks[0], max: ticks.at(-1)!, ticks };
}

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
 // Reserve both the edge label and half an interior timestamp at 11px.
 const edge=(to-from)*112/width;
 const ticks:{at:number;label:string}[]=[];
 const formatter=step>=86_400_000?dayOfMonth:to-from>86_400_000?clock:timeOfDay;
 for(let at=first;at<to-edge;at+=step){
  if(at>from+edge)ticks.push({at,label:formatter.format(at)});
 }
 return ticks;
}

/** 依据容器实际宽度自适应 SVG 坐标系，避免宽屏或紧凑高度下文字被拉伸。 */
export function HistoryChart({points,from,to,label,max=100,unit='%',height=132,formatValue,gapMs=120_000,fixedRange=false,axis,detail=false,
 series,interpolation='linear',showPoints=false,emptyText='此指标暂无历史读数'}:HistoryChartProps){
 const description=useId();
 const root=useRef<HTMLDivElement>(null);
 const [viewWidth,setViewWidth]=useState(400);
 const [active,setActive]=useState<number|null>(null);
 const [focused,setFocused]=useState(false);
 const viewHeight=Math.max(72,Math.round(height),series?32+series.length*16:0);
 const low=axis?.min??0,high=axis?.max??max;
 const axisTicks=axis?.ticks??[0,max/2,max];
 const tickWidth=Math.max(...axisTicks.map(value=>(value+unit).length));
 const leftPad=Math.max(36,Math.ceil(tickWidth*6.8)+7);
 const rightPad=16,topPad=10,bottomPad=24;
 const plotWidth=Math.max(80,viewWidth-leftPad-rightPad);
 const plotHeight=Math.max(36,viewHeight-topPad-bottomPad);
 const plotBottom=topPad+plotHeight;
 const lineCount=series?.length??1;
 const model=useMemo(()=>{
  const rows=points.filter(p=>Number.isFinite(p.at)&&p.at>=from&&p.at<=to).sort((a,b)=>a.at-b.at);
  const valid=(v:number|null|undefined):v is number=>v!=null&&Number.isFinite(v)&&v>=low&&v<=high;
  const hasValue=(p:Sample)=>'values' in p?p.values.some((v,i)=>i<lineCount&&valid(v)):valid(p.value);
  const first=rows.find(hasValue)?.at;
  const start=fixedRange?from:Math.max(from,Math.min(first??to,to-5*60_000));
  const x=(at:number)=>leftPad+(at-start)/Math.max(1,to-start)*plotWidth;
  const y=(value:number)=>topPad+(high-value)/(high-low)*plotHeight;
  const lines=Array.from({length:lineCount},(_,line)=>{
   const dots:{at:number;value:number}[]=[];
   let path='';
   for(const [index,p] of rows.entries()){
    const v=valueAt(p,line);
    if(!valid(v))continue;
    const previous=rows[index-1],next=rows[index+1];
    const connected=valid(valueAt(previous,line))&&p.at-previous.at<=gapMs;
    const px=x(p.at).toFixed(2),py=y(v).toFixed(2);
    if(connected&&interpolation==='step')path+='H'+px+'V'+py;
    else path+=(connected?'L':'M')+px+','+py;
    if(showPoints||(!connected&&(!valid(valueAt(next,line))||next.at-p.at>gapMs)))dots.push({at:p.at,value:v});
   }
   return {path,dots};
  });
  const count=rows.reduce((total,row)=>total+Number(hasValue(row)),0);
  return {rows,start,x,y,lines,count,valid};
 },[points,from,to,low,high,gapMs,leftPad,plotWidth,plotHeight,fixedRange,interpolation,lineCount,showPoints]);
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
 const primary=selected&&'values' in selected?selected.values.find(model.valid):selected?.value;
 const validSelected=model.valid(primary);
 const ticks=axis&&plotHeight<110?axisTicks.filter((_,position)=>position%2===0||position===axisTicks.length-1):axisTicks;
 const edgeTime=plotWidth>=160?clock:to-model.start<86_400_000?timeOfDay:dayOfMonth;
 const times=detail&&hasData?timeTicks(model.start,to,plotWidth):[];
 const selectedX=selected?model.x(selected.at):0;
 const selectedY=validSelected?model.y(primary!):topPad;
 const tooltipWidth=Math.min(viewWidth,series?208:144);
 const tooltipLeft=selectedX+tooltipWidth+10<=viewWidth?selectedX+10:Math.max(0,selectedX-tooltipWidth-10);
 const tooltipHeight=series?Math.min(viewHeight,32+series.length*16):47;
 const tooltipTop=Math.max(0,Math.min(viewHeight-tooltipHeight,selectedY>=tooltipHeight?selectedY-tooltipHeight:selectedY+10));
 const readout=selected?<><time dateTime={new Date(selected.at).toISOString()}>{precise.format(selected.at)}</time>
  {series?series.map(({label,color},i)=>{
   const value=valueAt(selected,i);
   return <span key={i} className="fh-history-chart__series">
    <i style={{background:color}}/><span>{label}</span>
    <b>{model.valid(value)?numberFormat.format(value)+' '+unit:'—'}</b>
   </span>;
  }):<strong>{validSelected&&'value' in selected?(formatValue?.(selected)??selected.value?.toFixed(1)+unit):'未提供'}</strong>}
 </>:null;
 const hint=model.count===1?'已记录首个采样点，下一次采样后形成曲线':'悬浮或聚焦图表可查看采样值';
 function pointer(clientX:number,rect:DOMRect){
  const at=model.start+Math.max(0,Math.min(1,((clientX-rect.left)/Math.max(1,rect.width)*viewWidth-leftPad)/plotWidth))*(to-model.start);
  let low=0,high=model.rows.length-1;
  while(low<high){const mid=Math.floor((low+high)/2);if(model.rows[mid].at<at)low=mid+1;else high=mid;}
  if(low>0&&at-model.rows[low-1].at<model.rows[low].at-at)low--;
  setActive(low);
 }
 if(!hasData)return <div className="fh-history-chart__empty" role="status">{emptyText}</div>;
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
   {model.lines.map(({path},i)=><path key={i} d={path} style={series?{stroke:series[i].color}:undefined}/>)}
   {model.lines.map(({dots},line)=>dots.map((point,i)=><circle key={i} cx={model.x(point.at)} cy={model.y(point.value)}
    style={series?{fill:series[line].color}:undefined} r={showPoints&&dots.length>120?1:2.5}/>))}
   {selected?<g className="fh-history-chart__cursor">
    <line x1={selectedX} x2={selectedX} y1={topPad} y2={plotBottom}/>
    {series&&validSelected?<line x1={leftPad} x2={leftPad+plotWidth} y1={selectedY} y2={selectedY}/>:null}
    {model.lines.map((_,line)=>{
     const v=valueAt(selected,line);
     return model.valid(v)?<circle key={line} cx={selectedX} cy={model.y(v)} r={detail?4:3}
      style={series?{fill:series[line].color}:undefined}/>:null;
    })}
   </g>:null}
   <text x={leftPad} y={viewHeight-6}>{edgeTime.format(model.start)}</text><text x={leftPad+plotWidth} y={viewHeight-6} textAnchor="end">{edgeTime.format(to)}</text>
  </svg>
  <p className="sr-only" id={description}>聚焦图表后，用左右方向键查看采样，Home 和 End 跳到首尾。中断处不连线。</p>
  {detail?<p className="fh-history-chart__hint" aria-hidden={Boolean(readout)}>{readout?null:hint}</p>:null}
  <output className={detail?(readout?'fh-history-chart__readout':'sr-only'):undefined}
   style={detail&&readout?{left:`${tooltipLeft/viewWidth*100}%`,top:tooltipTop,width:tooltipWidth,maxHeight:series?viewHeight:undefined}:undefined}
   aria-live={focused?'polite':'off'}>{readout??(detail?null:hint)}</output>
 </div>;
}
