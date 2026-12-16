import {useEffect,useState} from 'react';
import { Toolbar, TableFrame, ListAction, formatTimestamp, Button,Pagination,Select,StatusDot} from '@flowhub/plugin-common/react';
import {resourceHelp} from './helpProps';
import {HelpPopover,SearchInput,CopyButton} from '@flowhub/plugin-common/react';
import {codexOwnerFootprintLabel,codexOwnerThreadCounts,splitCodexUnassignedProcesses} from './codex-context-model';
import {bytes,processKey} from './model';
import type {ContextRow} from './model';
import type {CodexContextQuery,CodexScope,PageContexts,Process} from './types';

export const defaultCodexQuery:CodexContextQuery = {scope:'desktop',offset:0,search:''};

const scopes:Array<{value:CodexScope;label:string}> = [
  {value:'desktop',label:'桌面对话'},
  {value:'owners',label:'后台持有'},
  {value:'workers',label:'有工作进程'},
  {value:'local',label:'全部本机'},
  {value:'archived',label:'桌面已归档'},
];

const sharedRoles=[
  {key:'rendering',label:'界面渲染与 GPU'},
  {key:'services',label:'上下文服务'},
  {key:'application',label:'应用本体及其他'},
] as const;

export function CodexContexts({contexts,rows,unassigned,busy,canOpen,read,inspect,open,showUnassigned}:{
  contexts?:PageContexts;
  rows:ContextRow[];
  unassigned:Process[];
  busy:boolean;
  canOpen:boolean;
  read:(query:CodexContextQuery)=>void;
  inspect:(id:string)=>void;
  open:(token:string)=>void;
  showUnassigned:()=>void;
}) {
  const page=contexts?.codexPage;
  const query=page??defaultCodexQuery;
  const [search,setSearch]=useState(query.search);
  const [resultPage,setResultPage]=useState(1);
  useEffect(()=>{setSearch(query.search);setResultPage(1);},[query.scope,query.search]);
  const expired=!!contexts&&Date.now()-(contexts.diagnostics?.at??contexts.at)>=300000;
  const linked=rows.filter(row=>row.liveProcesses.length>0);
  const held=expired?[]:rows.filter(row=>!row.expired&&row.liveOwners.length>0);
  const ownerScope=query.scope==='owners';
  const runtimeScope=ownerScope||query.scope==='workers';
  const runtimeRows=runtimeScope?(ownerScope?held:linked).filter(row=>[
    row.title,row.detail,...row.processes.map(p=>String(p.pid)),...row.liveOwners.map(p=>String(p.pid)),
  ].some(value=>value.toLocaleLowerCase().includes(query.search.toLocaleLowerCase())))
    .sort((left,right)=>(right.footprint??-1)-(left.footprint??-1)||left.title.localeCompare(right.title)):[];
  const resultPages=Math.max(1,Math.ceil(runtimeRows.length/12));
  const currentPage=Math.min(resultPage,resultPages);
  const visible=runtimeScope?runtimeRows.slice((currentPage-1)*12,currentPage*12):rows.filter(row=>!row.outsidePage);
  const writerServers=contexts?.diagnostics?.writerServers??0;
  const shared=splitCodexUnassignedProcesses(unassigned,expired?[]:rows);
  const ownerThreadCounts=codexOwnerThreadCounts(held);

  function changeScope(scope:CodexScope){
    setSearch('');
    setResultPage(1);
    read({scope,offset:0,search:''});
  }

  function clearSearch(){
    setSearch('');
    setResultPage(1);
    read({...query,offset:0,search:''});
  }

  return <section className="codex-contexts" aria-label="Codex 对话与工作进程" aria-busy={busy} tabIndex={0}>
    {contexts?<div className="codex-context-summary">
      <Button size="sm" className="codex-summary-metric codex-summary-shortcut" disabled={busy}
        aria-pressed={ownerScope} onClick={()=>changeScope('owners')}>
        <span className="muted">后台持有</span>
        <strong className="numeric">{writerServers&&!expired?`${held.length} 条`:'—'}</strong>
      </Button>
      <Button size="sm" className="codex-summary-metric codex-summary-shortcut" disabled={busy}
        aria-pressed={query.scope==='workers'} onClick={()=>changeScope('workers')}>
        <span className="muted">有工作进程</span>
        <strong className="numeric">{expired?'—':`${linked.length} 条`}</strong>
      </Button>
      <div className="codex-shared-summary" role="group" aria-label="共享底座与未归属进程">
        <div className="codex-shared-metrics">
          {sharedRoles.map(({key,label})=>{
            const {processes,footprint,incomplete}=shared[key];
            return <div key={key} className="codex-summary-metric">
              <span className="muted">{label}</span>
              <div className="codex-shared-value">
                <strong className="numeric">{bytes(footprint)}{incomplete?' *':''}</strong>
                <span className="muted numeric">{processes.length} 个进程</span>
              </div>
            </div>;
          })}
        </div>
        <Button size="sm" variant="ghost" className="compact-button codex-shared-processes" disabled={!unassigned.length} onClick={showUnassigned}>
          查看进程（{unassigned.length}）
        </Button>
      </div>
    </div>:null}
    <Toolbar appearance="plain" label="Codex 对话筛选" className="codex-context-toolbar">
      <div className="codex-context-range">
        <span className="muted">显示</span>
        <Select className="codex-context-scope" ariaLabel="显示对话范围" options={scopes} value={query.scope}
          disabled={busy} onChange={value=>changeScope(value as CodexScope)}/>
      </div>
      {contexts?<form className="codex-context-search" onSubmit={event=>{event.preventDefault();if(busy)return;setResultPage(1);read({...query,offset:0,search:search.trim()});}}>
        <SearchInput searchShortcut containerClassName="search-field codex-search-input" aria-label="搜索 Codex 对话" placeholder={runtimeScope?'标题、项目目录或 PID':'标题或项目目录'} value={search}
          onChange={event=>setSearch(event.target.value)} onClear={clearSearch} maxLength={200} disabled={busy}/>
        <Button type="submit" size="sm" className="compact-button" disabled={busy}>搜索</Button>
      </form>:null}
      <div className="codex-context-actions">
        <Button size="sm" className="compact-button" disabled={busy} onClick={()=>read(query)}>
          {busy?'读取中…':contexts?'刷新关联':'读取对话与子进程'}
        </Button>
        <HelpPopover {...resourceHelp} label="Codex 关联与内存口径" zIndex={1500}>
          <div className="resource-help-list">
            <div><strong>后台持有</strong> Codex 的 app-server 打开了该对话写入文件，可能正在生成或在后台保留。状态中的足迹取自对应服务 PID 本身。同一服务持有多条对话时，这些对话共享该进程内存，无法按条平分。</div>
            <div><strong>共享底座</strong> 界面渲染与 GPU、上下文服务及其未归属子进程、应用本体及其他进程按组统计。「*」表示仅部分进程有足迹数据。</div>
            <div><strong>独立子进程足迹</strong> 按对话 ID 汇总工作进程的内存足迹。「—」表示没有可计入的足迹，对话仍可能占用共享底座的内存。此页可见时自动刷新，关联五分钟后失效。</div>
            <div><strong>内存回收</strong> 足迹无法用于估算关闭对话可释放的内存。</div>
          </div>
        </HelpPopover>
      </div>
    </Toolbar>
    {contexts?<div>
      <TableFrame className="codex-conversations" role="table" aria-label="Codex 对话">
        <colgroup>
          <col/><col className="codex-state-column"/><col className="codex-memory-column"/><col className="codex-action-column"/>
        </colgroup>
        <thead className="codex-conversation-head" role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">对话</th>
            <th role="columnheader" scope="col">本机状态</th>
            <th role="columnheader" scope="col">独立子进程足迹</th>
            <th role="columnheader" scope="col"><span className="sr-only">操作</span></th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {visible.map(row=>{
            const liveOwners=expired||row.expired?[]:row.liveOwners;
            return <tr key={row.id} className="codex-conversation" role="row">
              <td className="codex-conversation-name" role="cell">
                {row.liveProcesses.length||liveOwners.length
                  ? <ListAction className="name-link context-title" title={row.title} aria-haspopup="dialog" onClick={()=>inspect(row.id)}>{row.title}</ListAction>
                  : <span className="context-title" title={row.title}>{row.title}</span>}
                {row.detail?<div className="codex-conversation-directory">
                  <span className="muted codex-conversation-path" title={row.detail}>{row.detail}</span>
                  <CopyButton size="sm" className="copy-button" text={row.detail}/>
                </div>:null}
              </td>
              <td className="codex-conversation-state" role="cell">
                <div className="codex-worker-state">
                  {row.liveProcesses.length
                    ? <Button size="sm" variant="ghost" className="compact-button codex-worker-link" onClick={()=>inspect(row.id)}>
                        <StatusDot className="live-dot" tone="positive"/>{row.liveProcesses.length} 个进程
                      </Button>
                    : !liveOwners.length?<span className="muted">{expired||row.expired?'关联已过期':row.processes.length||row.owners?.length?'已不在当前采样':'未观察到'}</span>:null}
                  {liveOwners.length?<div className="muted codex-owner-state">
                    <span>后台持有 </span>
                    {liveOwners.map(owner=>{
                      const key=processKey(owner);
                      const {label,description}=codexOwnerFootprintLabel(owner,ownerThreadCounts.get(key)??1);
                      return <span key={key} className="codex-owner-service" title={description}>
                        <span className="numeric">PID {owner.pid}</span><span className="numeric">{label}</span>
                      </span>;
                    })}
                  </div>:null}
                  {row.archived&&query.scope!=='archived'?<span className="muted">已归档</span>:null}
                </div>
              </td>
              <td className="codex-conversation-memory" role="cell">
                <span className="codex-worker-memory numeric" aria-label={`独立子进程足迹 ${bytes(row.footprint)}`}>
                  {bytes(row.footprint)}{row.incomplete&&row.footprint!=null?' *':''}
                </span>
              </td>
              <td className="codex-conversation-action" role="cell">
                <Button size="sm" variant="ghost" className="compact-button codex-open-dialog"
                  disabled={!canOpen||row.expired||!row.token} onClick={()=>row.token&&open(row.token)}
                  aria-label={`在 Codex 打开 ${row.title}`}>打开</Button>
              </td>
            </tr>;
          })}
        </tbody>
      </TableFrame>
      {!visible.length?<p className="codex-context-empty muted" role="status">
        {query.search?'没有匹配的对话':ownerScope?(writerServers?'暂未观察到后台持有的对话':'暂未取得 Codex 后台持有信息'):runtimeScope?'暂未观察到关联的工作进程':'此范围暂无对话'}
      </p>:null}
      {runtimeScope&&resultPages>1?<Pagination page={currentPage} pages={resultPages} onChange={setResultPage} ariaLabel="对话分页"/>:null}
      {!runtimeScope&&page&&(page.previousOffset!=null||page.nextOffset!=null)?<nav className="codex-context-pagination" aria-label="Codex 对话分页">
        <span className="muted numeric">{visible.length?`第 ${page.offset+1}–${page.offset+visible.length} 条`:'此页暂无对话'}</span>
        <Button size="sm" variant="ghost" disabled={busy||page.previousOffset==null} onClick={()=>page.previousOffset!=null&&read({...query,offset:page.previousOffset})}>上一页</Button>
        <Button size="sm" variant="ghost" disabled={busy||page.nextOffset==null} onClick={()=>page.nextOffset!=null&&read({...query,offset:page.nextOffset})}>下一页</Button>
      </nav>:null}
      <p className="muted text-xs mt-2">关联采集于 {formatTimestamp(contexts.diagnostics?.at??contexts.at)}
        {contexts.diagnostics?.unreadable?` · ${contexts.diagnostics.unreadable} 个进程的标记不可读取`:''}</p>
    </div>:!busy?<p className="codex-context-empty muted">读取后查看本机对话和关联的工作进程。</p>:null}
  </section>;
}
