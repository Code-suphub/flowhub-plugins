import {MachineHistory} from '../src/MachineHistory';
import {CardEditor} from '../src/Widget';
import {sampleSnapshot,statusFrom} from '../src/model';
import type {Api,Context} from '../src/types';
import type {ResourceReport} from '../src/history-model';

const snapshot=statusFrom(sampleSnapshot());
const context:Context={preview:true,snapshot,config:{showFootprint:true,showRss:true,limit:5}};
const GiB=1024**3;
const end=Math.floor(Date.now()/60000)*60000;
const points=Array.from({length:3*24*60+1},(_,i)=>({
  at:end-(3*24*60-i)*60000,run:1,segment:1,
  cpu:Math.round(29+12*Math.sin(i/31)+6*Math.sin(i/4)+(i%91<5?33:0)),
  memoryUsed:GiB*(13+0.4*Math.cos(i/59)+0.1*Math.sin(i/6)),
  swapUsed:GiB*(2+0.2*Math.cos(i/27)),
  diskUsed:GiB*(402+i/480+Math.sin(i/150)),
  diskAvailable:GiB*(110-i/480-Math.sin(i/150)),
}));

// Local fixtures only. No host bridge, telemetry, or settings writes.
const api:Api={
  preview:true,widget:true,
  async invoke<T>(method:string,params:Record<string,unknown>={}){
    if(method!=='resource_history')throw Error('预览仅支持读取历史');
    const data=params.recent?points.slice(-121):points;
    const report:ResourceReport={groupId:String(params.groupId),hours:168,intervalSeconds:60,
      from:data[0].at,to:end,points:data,truncated:false,error:null};
    return report as T;
  },
  async status(){return snapshot;},subscribe(){return ()=>{};},
  editor(){},ready(){},navigate(){},dispose(){},
  async saveCardConfig(){throw Error('预览不会保存到本机');},
};

export function LayoutSample({editor}:{editor:boolean}){
  return editor?<CardEditor api={api} context={context}/>:
    <main className="monitor system-history-window">
      <MachineHistory api={api} initial="system:cpu"/>
    </main>;
}
