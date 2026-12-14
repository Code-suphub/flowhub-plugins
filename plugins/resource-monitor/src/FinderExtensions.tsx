import {useEffect,useRef,useState} from 'react';
import {Alert,Empty,Modal,Tag} from 'antd';
import {Toolbar,Button} from '@flowhub/plugin-common/react';
import {SearchInput} from './SearchInput';
import {InfoPopover} from './InfoPopover';
import {displayError,errorText,RequestError,type DisplayError} from './errors';
import {RequestDetails} from './RequestDetails';
import type {Api,FinderExtension} from './types';

import {ResourceDrawer} from './ResourceDrawer';
import {confirmationLayout} from './confirmationLayout';
import {filterFinderExtensions} from './finder-model';

const states={enabled:'已启用',disabled:'已停用',default:'由系统决定',unknown:'状态无法核实'};

/** 查看全量或单应用的访达扩展，并核对需变更的登记项。 */
export function FinderExtensions({api,appPath,onClose,onChanged}:{
  api:Api; appPath?:string; onClose:()=>void; onChanged:()=>void;
}) {
  const [query,setQuery]=useState('');
  const [data,setData]=useState<FinderExtension[]>();
  const [error,setError]=useState<DisplayError>('');
  const [notice,setNotice]=useState<{text:string;warning:boolean}>();
  const [selected,setSelected]=useState<{row:FinderExtension;enabled:boolean}>();
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const alive=useRef(false);
  const pending=useRef(false);

  async function read() {
    const result=await api.invoke<{rows:FinderExtension[]}>('finder_extensions_snapshot');
    if(alive.current)setData(result.rows);
  }

  async function refresh() {
    if(pending.current)return;
    pending.current=true;
    setLoading(true);
    setError('');
    try {await read();}
    catch(reason) {
      if(alive.current){setData(undefined);setError(displayError(reason));}
    } finally {
      pending.current=false;
      if(alive.current)setLoading(false);
    }
  }

  useEffect(()=>{
    alive.current=true;
    void refresh();
    return()=>{alive.current=false;};
  },[api]);

  async function apply() {
    if(api.preview||pending.current||!selected?.row.revision)return;
    const {row,enabled}=selected;
    pending.current=true;
    setBusy(true);
    setError('');
    setNotice(undefined);
    try {
      const result=await api.invoke<{enabled:boolean;runningCount:number|null}>('finder_extension_set',{
        id:row.id,revision:row.revision,enabled,confirmed:true,
      });
      if(alive.current){
        const running=result.runningCount;
        setNotice({warning:!enabled&&running!==0,text:enabled?'已启用，macOS 将按需加载。':
          running===0?'已停用，当前无运行实例。':running===null?'已停用，暂无法核实实例是否已退出。':`已停用，仍检测到 ${running} 个运行实例。`});
        if(!enabled)onChanged();
      }
    } catch(reason) {
      if(alive.current)setError(displayError(reason));
    } finally {
      try {if(alive.current)await read();}
      catch(reason) {if(alive.current){setData(undefined);setError(previous=>previous||displayError(reason));}}
      pending.current=false;
      if(alive.current){setBusy(false);setSelected(undefined);}
    }
  }

  const rows=filterFinderExtensions(data??[],query,appPath);
  const close=()=>{if(!busy&&!selected)onClose();};
  const inactive=api.preview||busy||loading||!!selected;
  return <ResourceDrawer open title="访达扩展" zIndex={1400} onClose={close}
    closable={!busy&&!selected} mask={{closable:!busy&&!selected}} keyboard={!busy&&!selected} className="finder-extensions-drawer">
    <Toolbar appearance="plain" label="访达扩展筛选" className="resource-drawer-toolbar">
      {!appPath?<SearchInput className="drawer-search" aria-label="搜索访达扩展" placeholder="搜索扩展名称、应用路径或 ID"
        value={query} onChange={event=>setQuery(event.target.value)} onClear={()=>setQuery('')}/>:null}
      {appPath?<span className="muted text-xs mr-auto">当前用户 · Finder Sync</span>:null}
      <div className="flex items-center gap-1.5 ml-auto">
        <Button size="sm" className="compact-button" disabled={loading||busy||!!selected} onClick={()=>void refresh()}>{loading?'读取中…':'刷新'}</Button>
        <InfoPopover label="访达扩展运行方式" zIndex={1500}>应用退出后，访达仍可加载扩展。</InfoPopover>
      </div>
    </Toolbar>
    {error?<Alert type="warning" showIcon className="mt-2" title={errorText(error)}
      description={error instanceof RequestError?<RequestDetails error={error}/>:undefined}/>:null}
    {notice?<Alert type={notice.warning?'warning':'success'} showIcon className="mt-2" title={notice.text}/>:null}
    <div className="resource-drawer-list">
      <div className="grid gap-3">{rows.map(row=><article className="background-service-record" key={row.id+row.bundlePath}>
        <div className="flex flex-wrap items-center gap-2">
          <strong>{row.name}</strong>
          <Tag color={row.state==='enabled'?'green':undefined}>{states[row.state]}</Tag>
          <Tag>{row.runningCount===null?'运行状态未知':row.runningCount>0?`运行中 · ${row.runningCount}`:'未运行'}</Tag>
        </div>
        <p className="path muted text-xs mt-1">{row.appPath} · {row.id}</p>
        <div className="startup-row-actions">
          {!row.revision&&!api.preview?<span className="muted text-xs">登记有多份或状态无法核验</span>:null}
          {row.state==='disabled'&&(row.runningCount??0)>0?<Button size="sm" disabled={inactive||!row.revision}
            onClick={()=>setSelected({row,enabled:false})}>结束残留</Button>:null}
          <Button size="sm" disabled={inactive||!row.revision}
            onClick={()=>setSelected({row,enabled:row.state==='disabled'})}>{row.state==='disabled'?'启用':'停用'}</Button>
        </div>
      </article>)}</div>
      {!rows.length?<Empty image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={loading?'正在读取访达扩展…':error?'暂无法读取访达扩展':appPath?'此应用没有已登记的访达扩展':query.trim()&&data?.length?'没有符合筛选条件的访达扩展':'没有找到已登记的访达扩展'}/>:null}
    </div>
    <Modal {...confirmationLayout} open={!!selected} className="finder-extension-review" title={selected?.enabled?`启用 ${selected.row.name}？`:`关闭 ${selected?.row.name??''} 的访达扩展？`}
      zIndex={1600} onCancel={()=>{if(!busy)setSelected(undefined);}} onOk={()=>void apply()}
      okText={selected?.enabled?'确认启用':'确认关闭'} cancelText="取消" confirmLoading={busy}
      closable={!busy} keyboard={!busy} mask={{closable:!busy}} cancelButtonProps={{disabled:busy}}
      okButtonProps={{danger:!selected?.enabled,disabled:api.preview||loading}}>
      <p>{selected?.enabled?'macOS 将按需加载。':'访达中由此扩展提供的功能将停用，运行中的实例会收到退出请求。'}</p>
      <p className="path muted text-xs mt-2">{selected?.row.id}</p>
    </Modal>
  </ResourceDrawer>;
}
