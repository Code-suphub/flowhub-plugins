import {useEffect,useRef,useState,type ReactNode} from 'react';
import {InlineNotice,Button,Checkbox,HelpPopover} from '@flowhub/plugin-common/react';
import type {Api} from './api';

type Reply={status:'idle'|'running'|'success'|'failed'|'deferred';stage?:string;error?:string;identityVerified?:boolean;autoEnabled?:boolean;automatic?:{reason?:string;attempts?:number;maxAttempts?:number}};
const reasons:Record<string,string>={'online':'ADB 在线','waiting-offline':'等待持续离线','cooldown':'等待下次尝试','exhausted':'自动尝试已达上限','viewing':'正在远控，暂缓恢复','phone-busy':'手机忙，等待空闲','foreground-unknown':'等待确认手机空闲','user-active':'手机正在使用','manual-required':'需要检查绑定、授权或解锁','bridge-offline':'等待 Phone Bridge 上线','upgrade-required':'请升级手机 Phone Bridge','awaiting-scan':'等待连接检查','storage-error':'自动恢复状态保存失败','start-failed':'自动恢复未能启动','recovering':'正在自动恢复'};
const stages:Record<string,string>={'connecting-phone':'连接 Phone Bridge','wake':'点亮手机','easytier':'确认 EasyTier 网络','wireless-settings':'打开无线调试','wireless-enable':'开启无线调试','wireless-port':'读取连接端口','phone-ready':'手机准备完成','connecting-adb':'恢复电脑连接','verifying-adb':'核对手机身份','ready':'ADB 已恢复'};

export interface PhoneRecoveryParts {
 /** 手动触发 ADB 恢复的按钮与说明气泡。 */
 recoverControl: ReactNode;
 /** 自动恢复开关与说明气泡。 */
 autoControl: ReactNode;
 /** 有信息增量的恢复状态提示或错误提示。 */
 statusNotice: ReactNode;
}

/** 根据恢复状态和宿主 ADB 在线状态决定是否展示自动恢复说明，避免与卡片标题重复显示“ADB 在线”。 */
export function shouldShowAutoRecoveryNote(reply: Reply, adbOnline: boolean): boolean {
 if (!reply.autoEnabled || reply.status === 'running') return false;
 if (adbOnline && reply.automatic?.reason === 'online') return false;
 return true;
}

export function PhoneRecovery({
 api,
 id,
 available,
 disabled,
 adbOnline = false,
 onBusy,
 children,
}:{
 api:Api;
 id:string;
 available:boolean;
 disabled:boolean;
 /** 关联 ADB 卡片当前是否在线，为真时抑制重复的“ADB 在线”文字。 */
 adbOnline?:boolean;
 onBusy:(value:boolean)=>void;
 /** 传入自定义布局函数时，由调用方将恢复按钮、自动恢复开关和状态提示安放到双行卡片中。 */
 children?:(parts:PhoneRecoveryParts)=>ReactNode;
}) {
 const [reply,setReply]=useState<Reply>({status:'idle'}),[error,setError]=useState(''),[pending,setPending]=useState(false),[configSaving,setConfigSaving]=useState(false);
 const mounted=useRef(true),requesting=useRef(false),generation=useRef(0),busyCallback=useRef(onBusy);busyCallback.current=onBusy;
 useEffect(()=>{mounted.current=true;if(!api.preview){const version=generation.current;void api.request<Reply>('phone_recovery_status',{id}).then(r=>{if(mounted.current&&generation.current===version)setReply(r);}).catch(e=>{if(mounted.current&&generation.current===version)setError(e instanceof Error?e.message:'无法读取恢复进度');});}return()=>{mounted.current=false;busyCallback.current(false);};},[api,id]);
 useEffect(()=>{busyCallback.current(pending||configSaving||reply.status==='running');},[pending,configSaving,reply.status]);
 useEffect(()=>{
  if((reply.status!=='running'&&!reply.autoEnabled)||api.preview)return;
  let alive=true,inflight=false;
  const poll=async()=>{if(inflight)return;inflight=true;try{const next=await api.request<Reply>('phone_recovery_status',{id});if(alive){setReply(next);setError('');}}catch(e){if(alive)setError(e instanceof Error?e.message:'无法读取恢复进度');}finally{inflight=false;}};
  const timer=setInterval(()=>void poll(),reply.status==='running'?900:10000);void poll();return()=>{alive=false;clearInterval(timer);};
 },[api,id,reply.status,reply.autoEnabled]);
 async function start(){if(requesting.current||api.preview||!available||reply.status==='running')return;requesting.current=true;generation.current++;setPending(true);setError('');
  try{const r=await api.request<Reply>('phone_recover',{id});if(mounted.current)setReply(previous=>({...previous,...r}));}catch(e){if(mounted.current)setError(e instanceof Error?e.message:'无法启动恢复');}finally{requesting.current=false;if(mounted.current)setPending(false);}
 }
 async function configure(enabled:boolean){if(configSaving||api.preview)return;setConfigSaving(true);setError('');try{const r=await api.request<Reply>('phone_auto_recovery',{id,enabled});if(mounted.current)setReply(previous=>({...previous,...r}));}catch(e){if(mounted.current)setError(e instanceof Error?e.message:'无法保存自动恢复设置');}finally{if(mounted.current)setConfigSaving(false);}}

 const showAutoNote=shouldShowAutoRecoveryNote(reply,adbOnline);
 const autoLabel=showAutoNote?`${reasons[reply.automatic?.reason||'']||'自动监测中'}${(reply.automatic?.attempts||0)>0?' · '+reply.automatic?.attempts+'/'+(reply.automatic?.maxAttempts||3):''}`:'';
 const recoverControl=<span className="dc-recovery-inline"><Button className="dc-button" data-phone-recover disabled={api.preview||disabled||!available||pending||reply.status==='running'} onClick={()=>void start()}>{pending||reply.status==='running'?'恢复中…':'恢复 ADB'}</Button><HelpPopover label="ADB 恢复说明">无线调试端口可用时优先后台重连。需要时会打开手机设置。核对已配对设备的身份后才报告成功。</HelpPopover></span>;
 const autoControl=<span className="dc-recovery-inline"><Checkbox label="自动恢复" checked={reply.autoEnabled??false} disabled={api.preview||!available||configSaving} onChange={value=>void configure(value)} containerClassName="min-h-6 gap-1.5 text-[11px]" className="h-3.5 w-3.5"/><HelpPopover label="自动恢复规则">持续离线 90 秒后尝试恢复。失败后间隔 5 分钟，每次离线最多尝试 3 次。正在远控时等待，需要打开设置时还会确认手机空闲且已解锁。关闭开关会停止后续尝试。</HelpPopover>{showAutoNote?<span className="dc-phone-status" data-auto-recovery-state role="status">{autoLabel}</span>:null}</span>;
 const statusNotice=(reply.status==='running'||(reply.status==='success'&&reply.identityVerified)||error||reply.error)?<div className="dc-phone-recovery-feedback">
  {reply.status==='running'?<p className="dc-phone-status" role="status">{stages[reply.stage||'']||'正在恢复…'}</p>:reply.status==='success'&&reply.identityVerified?<p className="dc-phone-status" role="status">ADB 已恢复，手机身份已核对</p>:null}
  {error||reply.error?<InlineNotice className="dc-warning" tone="error">{error||reply.error}</InlineNotice>:null}
 </div>:null;

 if(children)return <>{children({recoverControl,autoControl,statusNotice})}</>;
 return <div className="dc-phone-recovery" aria-label="ADB 恢复">
  <div className="dc-phone-recovery-controls">{recoverControl}{autoControl}</div>
  {statusNotice}
 </div>;
}
