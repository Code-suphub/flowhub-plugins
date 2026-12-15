import {useEffect,useState} from 'react';
import { formatGiB, Button} from '@flowhub/plugin-common/react';
import type {Api} from './api';
import {time} from './model';
import {AdbPerformanceHistory} from './AdbPerformanceHistory';
import {DeviceDetailDisclosure} from './DeviceDetailDisclosure';
import {Icon} from './Icons';

type Sample={status:'read';sampledAt:number;cpuPercent:number|null;memory:{usedKiB:number;totalKiB:number}|null;storage:{usedKiB:number;totalKiB:number;availableKiB:number;mountPoint:string}|null};
type Reply=Sample|{status:'pending'}|{status:'unavailable';error:string};

export function AdbPerformance({api,id,online=true}:{api:Api;id:string;online?:boolean}) {
 const [attempt,setAttempt]=useState(0);
 const [reply,setReply]=useState<Reply>({status:'pending'});
 useEffect(()=>{
  if(api.preview)return;
  if(!online){setReply({status:'unavailable',error:'当前连接不可用，仍可查看已保存曲线'});return;}
  let active=true,timer:ReturnType<typeof setTimeout>|undefined;
  const deadline=Date.now()+6500;
  async function poll(refresh=false) {
   try {
    const value=await api.request<Reply>('adb_performance',{id,refresh});
    if(!active)return;
    if(value.status!=='pending'){setReply(value);return;}
    if(Date.now()>=deadline)throw Error('采样等待超时，请重试');
    timer=setTimeout(()=>void poll(),250);
   } catch(error){
    if(active)setReply({status:'unavailable',error:error instanceof Error?error.message:'无法读取设备性能'});
   }
  }
  void poll(attempt>0);
  return ()=>{active=false;clearTimeout(timer);};
 },[api,id,attempt,online]);
 if(api.preview)return null;
 const busy=reply.status==='pending';
 const sample=reply.status==='read'?reply:null;
 const memory=sample?.memory;
 const storage=sample?.storage;
 return <section aria-label="设备性能">
  <div className="dc-telemetry-bar">
   <h4>当前读数</h4>
   {sample?<time dateTime={new Date(sample.sampledAt).toISOString()}>{time(sample.sampledAt)}</time>:null}
   <Button variant="ghost" className="dc-button" disabled={busy||!online} onClick={()=>{setReply({status:'pending'});setAttempt(value=>value+1);}}>
    <Icon name="refresh"/>重新采样
   </Button>
  </div>
  {sample?<dl className="dc-telemetry-readings">
   <div><dt>CPU 使用率</dt><dd>{sample.cpuPercent==null?'—':sample.cpuPercent+'%'}</dd></div>
   <div><dt>内存占用</dt><dd>{memory?<>{formatGiB(memory.usedKiB,'KiB')} <small>GiB</small></>:'—'}</dd>{memory?<dd className="dc-telemetry-reading-note">共 {formatGiB(memory.totalKiB,'KiB')} GiB</dd>:null}</div>
   <div><dt>内部存储</dt><dd>{storage?<>{formatGiB(storage.usedKiB,'KiB')} <small>GiB</small></>:'—'}</dd>{storage?<dd className="dc-telemetry-reading-note">共 {formatGiB(storage.totalKiB,'KiB')} GiB{storage.totalKiB>0?` · ${(100*storage.usedKiB/storage.totalKiB).toFixed(1)}%`:null}<br/>可用 {formatGiB(storage.availableKiB,'KiB')} GiB</dd>:null}</div>
  </dl>:<p className="dc-telemetry-status" role={online&&!busy?'alert':'status'}>{reply.status==='unavailable'?reply.error:'正在读取 CPU、内存和存储…'}</p>}
  <AdbPerformanceHistory api={api} id={id} sampledAt={sample?.sampledAt} online={online}/>
  <DeviceDetailDisclosure label="采样口径">
   CPU 为短时全核使用率。内存已用量为总量减去系统报告的可用量。内部存储读取 Android /data 分区，不重复统计共享存储，也不含 SD 卡。系统报告的可用空间可能扣除保留空间。
  </DeviceDetailDisclosure>
 </section>;
}
