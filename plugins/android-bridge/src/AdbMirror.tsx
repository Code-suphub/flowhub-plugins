import {useEffect,useId,useRef,useState} from 'react';
import {InlineNotice,Button} from '@flowhub/plugin-common/react';
import type {Api} from './api';
import {Icon} from './Icons';

type Reply={status:'idle'|'connecting'|'starting'|'running'|'stopping'|'failed';route?:string|null;error?:string|null};
const active=(status:Reply['status'])=>['connecting','starting','running','stopping'].includes(status);

export function AdbMirror({api,id,unauthorized=false}:{api:Api;id:string;unauthorized?:boolean}) {
 const [reply,setReply]=useState<Reply>({status:'idle'});
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [helpOpen,setHelpOpen]=useState(false);
 const helpId=useId();
 const mounted=useRef(true),pending=useRef(false),generation=useRef(0);
 useEffect(()=>{
  mounted.current=true;
  if(api.preview)return ()=>{mounted.current=false;};
  let timer:ReturnType<typeof setTimeout>;
  const poll=async()=>{
   const version=generation.current;
   try{const next=await api.request<Reply>('adb_mirror_status',{id});if(mounted.current&&!pending.current&&generation.current===version)setReply(next);}
   catch(e){if(mounted.current&&!pending.current&&generation.current===version)setError(e instanceof Error?e.message:'无法读取投屏状态');}
   if(mounted.current)timer=setTimeout(()=>void poll(),1000);
  };
  void poll();
  return ()=>{mounted.current=false;clearTimeout(timer);};
 },[api,id]);
 async function act(method:'adb_mirror_start'|'adb_mirror_stop') {
  if(pending.current||api.preview)return;
  pending.current=true;generation.current++;setBusy(true);setError('');
  try{const next=await api.request<Reply>(method,{id});if(mounted.current)setReply(next);}
  catch(e){if(mounted.current)setError(e instanceof Error?e.message:'投屏操作失败');}
  finally{pending.current=false;if(mounted.current)setBusy(false);}
 }
 const working=active(reply.status);
 const failed=reply.status==='failed'||Boolean(error||reply.error);
 const status=reply.status==='connecting'?'正在检查可用线路…':reply.status==='starting'?'正在等待视频…':reply.status==='running'?'投屏窗口已打开':reply.status==='stopping'?'正在关闭投屏…':'';
 return <section className="dc-mirror" aria-label="手机投屏">
  <div className="dc-mirror-toolbar">
   <Button variant="ghost" className="dc-button dc-mirror-guide" aria-expanded={helpOpen}
    aria-controls={helpId} onClick={()=>setHelpOpen(value=>!value)}>投屏说明</Button>
   {working
    ? <Button className="dc-button" data-mirror-stop disabled={busy||reply.status==='stopping'} onClick={()=>void act('adb_mirror_stop')}>结束投屏</Button>
    : <Button variant="primary" className="dc-button dc-mirror-start" data-mirror-start disabled={api.preview||busy||unauthorized} onClick={()=>void act('adb_mirror_start')}><Icon name="display"/>{failed?'重试投屏':'开始投屏'}</Button>}
  </div>
  <p className="dc-mirror-status" role="status">{api.preview?'只读预览':busy?'正在处理…':status}
   {reply.route&&status?' · '+reply.route:''}</p>
  {!api.preview&&unauthorized?<InlineNotice className="dc-warning" tone="warning">请先在手机上确认调试授权，然后刷新设备。</InlineNotice>:null}
  {error||reply.error?<InlineNotice className="dc-warning" tone="error">{error||reply.error}</InlineNotice>:null}
  <div id={helpId} className="dc-mirror-guide-content" hidden={!helpOpen}>
   <ul className="dc-mirror-help">
    <li>首次使用时，在手机开启调试并完成配对。开始投屏前会检查线路并核对手机身份。</li>
    <li>画面在这台 Mac 的 scrcpy 窗口打开。关掉此详情后投屏仍会继续，点击「结束投屏」或关闭投屏窗口即可停止。</li>
    <li>受保护的页面可能显示为黑屏。</li>
   </ul>
  </div>
 </section>;
}
