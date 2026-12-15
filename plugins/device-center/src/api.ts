import {createTransport} from '@flowhub/plugin-common/transport';
import {demo} from './fixtures';
import type {Context} from './model';

export function createApi(host:Window,timeout=44_000) {
 const preview=host.parent===host;
 const widget=host.document.body.dataset.surface==='detail';
 const token=new URLSearchParams(host.location.hash.slice(1)).get('flowhubWidgetToken');
 const subscribers=new Set<(context:Context)=>void>();
 let context:Context={},ready=preview||!widget,closed=false,sequence=0;
 const scenario=preview?new URLSearchParams(host.location.search).get('scenario')||'':'';
 const transport=createTransport(host,{
  timeout, closed:'页面已关闭', timeoutMessage:'设备响应超时，请重试',
  id:()=> 'dc-'+Date.now()+'-'+ ++sequence,
  widget:widget?{token,init(value){context=(value||{}) as Context;ready=true;subscribers.forEach(fn=>fn(context));}}:undefined,
 });
 function request<T>(method:string,params:Record<string,unknown>={}):Promise<T> {
  if(closed)return Promise.reject(Error('页面已关闭'));
  if(preview){if(method==='device_icons')return Promise.resolve({available:false,icons:{}} as T);if(method==='snapshot'||method==='refresh'||method==='adb_refresh')return Promise.resolve(demo(scenario) as T);return Promise.reject(Error('只读预览不执行设备操作'));}
  if(!ready)return Promise.reject(Error('等待组件初始化'));
  return transport.invoke<T>(method,params);
 }
 return {preview,widget,request,getContext:()=>context,
  onReady(fn:(context:Context)=>void){subscribers.add(fn);if(ready)fn(context);return ()=>{subscribers.delete(fn);};},
  start(){if(widget&&!preview&&token)host.parent.postMessage({type:'flowhub:widget-ready',token},'*');},
  dispose(){closed=true;transport.dispose();subscribers.clear();}
 };
}
export type Api=ReturnType<typeof createApi>;
