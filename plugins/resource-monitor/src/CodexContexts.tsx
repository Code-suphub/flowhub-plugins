import {useState} from 'react';
import {Button,Input,Pagination,Select} from '@flowhub/plugin-common/react';
import {InfoPopover} from './InfoPopover';
import {bytes} from './model';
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
  const linked=rows.filter(row=>row.liveProcesses.length>0);
  const held=rows.filter(row=>row.liveOwners.length>0);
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
  const expired=!!contexts&&Date.now()-(contexts.diagnostics?.at??contexts.at)>=300000;
  const measured=unassigned.filter(process=>process.footprint!=null);
  const unassignedFootprint=measured.length?measured.reduce((total,process)=>total+(process.footprint??0),0):unassigned.length?null:0;
  const hasIncompleteFootprint=measured.length>0&&measured.length<unassigned.length;

  function changeScope(scope:CodexScope){
    setSearch('');
    setResultPage(1);
    read({scope,offset:0,search:''});
  }

  return <section className="codex-contexts" aria-label="Codex 对话与工作进程" aria-busy={busy} tabIndex={0}>
    {contexts?<div className="codex-context-summary">
      <Button size="sm" variant="ghost" className="codex-summary-shortcut" disabled={busy}
        aria-pressed={ownerScope} onClick={()=>changeScope('owners')}>
        <span className="muted">后台持有</span>
        <strong className="numeric">{writerServers&&!expired?`${held.length} 条`:'—'}</strong>
      </Button>
      <Button size="sm" variant="ghost" className="codex-summary-shortcut" disabled={busy}
        aria-pressed={query.scope==='workers'} onClick={()=>changeScope('workers')}>
        <span className="muted">有工作进程</span>
        <strong className="numeric">{expired?'—':`${linked.length} 条`}</strong>
      </Button>
      <div>
        <span className="muted">共享或未归属进程足迹</span>
        <strong className="numeric">{bytes(unassignedFootprint)}{hasIncompleteFootprint?' *':''}</strong>
      </div>
      <Button size="sm" variant="ghost" className="compact-button codex-shared-processes" disabled={!unassigned.length} onClick={showUnassigned}>
        查看进程（{unassigned.length}）
      </Button>
    </div>:null}
    <div className="codex-context-toolbar">
      <div className="flex items-center gap-2">
        <span className="muted">显示</span>
        <Select className="codex-context-scope" ariaLabel="显示对话范围" options={scopes} value={query.scope}
          disabled={busy} onChange={value=>changeScope(value as CodexScope)}/>
      </div>
      <div className="flex items-center gap-1.5">
        <Button size="sm" className="compact-button" disabled={busy} onClick={()=>read(query)}>
          {busy?'读取中…':contexts?'刷新关联':'读取对话与子进程'}
        </Button>
        <InfoPopover label="Codex 关联与内存口径" zIndex={1500}>
          <div className="resource-help-list">
            <div><strong>后台持有</strong> Codex 的 app-server 打开了该对话写入文件，可能正在生成或在后台保留。</div>
            <div><strong>进程关联</strong> 工作进程按 Codex 对话 ID 关联；共享界面、渲染器、GPU、后台服务及未识别进程留在应用层。</div>
            <div><strong>子进程足迹</strong> 为关联进程内存合计，不代表关闭对话可释放的内存；关联五分钟后失效，可手动刷新。</div>
          </div>
        </InfoPopover>
      </div>
    </div>
    {contexts?<div>
      <form className="codex-context-search" onSubmit={event=>{event.preventDefault();setResultPage(1);read({...query,offset:0,search:search.trim()});}}>
        <Input aria-label="搜索 Codex 对话" placeholder={runtimeScope?'标题、项目目录或 PID':'标题或项目目录'} value={search}
          onChange={event=>setSearch(event.target.value)} maxLength={200}/>
        <Button type="submit" size="sm" className="compact-button" disabled={busy}>搜索</Button>
      </form>
      <div className="codex-conversation-head" aria-hidden="true">
        <span>对话</span><span>本机状态</span><span>子进程足迹</span><span/>
      </div>
      <ul className="codex-conversations" aria-label="Codex 对话">
        {visible.map(row=><li key={row.id} className="codex-conversation">
          <div className="codex-conversation-name">
            <span className="context-title" title={row.title}>{row.title}</span>
            {row.detail?<span className="muted codex-conversation-path" title={row.detail}>{row.detail}</span>:null}
          </div>
          <div className="codex-worker-state">
            {row.liveProcesses.length
              ? <Button size="sm" variant="ghost" className="compact-button codex-worker-link" onClick={()=>inspect(row.id)}>
                  <span className="live-dot" aria-hidden="true"/>{row.liveProcesses.length} 个进程
                </Button>
              : !row.liveOwners.length?<span className="muted">{row.expired?'关联已过期':row.processes.length||row.owners?.length?'已不在当前采样':'未观察到'}</span>:null}
            {row.liveOwners.length?<span className="muted">后台持有 <span className="numeric">PID {row.liveOwners.map(p=>p.pid).join('、')}</span></span>:null}
            {row.archived&&query.scope!=='archived'?<span className="muted">已归档</span>:null}
          </div>
          <span className="codex-worker-memory numeric" aria-label={`子进程足迹 ${bytes(row.footprint)}`}>
            {bytes(row.footprint)}{row.incomplete&&row.footprint!=null?' *':''}
          </span>
          <Button size="sm" variant="ghost" className="compact-button codex-open-dialog"
            disabled={!canOpen||row.expired||!row.token} onClick={()=>row.token&&open(row.token)}
            aria-label={`在 Codex 打开 ${row.title}`}>打开</Button>
        </li>)}
      </ul>
      {!visible.length?<p className="codex-context-empty muted" role="status">
        {query.search?'没有匹配的对话':ownerScope?(writerServers?'暂未观察到后台持有的对话':'暂未取得 Codex 后台持有信息'):runtimeScope?'暂未观察到关联的工作进程':'此范围暂无对话'}
      </p>:null}
      {runtimeScope&&resultPages>1?<Pagination page={currentPage} pages={resultPages} onChange={setResultPage} ariaLabel="对话分页"/>:null}
      {!runtimeScope&&page&&(page.previousOffset!=null||page.nextOffset!=null)?<nav className="codex-context-pagination" aria-label="Codex 对话分页">
        <span className="muted numeric">{visible.length?`第 ${page.offset+1}–${page.offset+visible.length} 条`:'此页暂无对话'}</span>
        <Button size="sm" variant="ghost" disabled={busy||page.previousOffset==null} onClick={()=>page.previousOffset!=null&&read({...query,offset:page.previousOffset})}>上一页</Button>
        <Button size="sm" variant="ghost" disabled={busy||page.nextOffset==null} onClick={()=>page.nextOffset!=null&&read({...query,offset:page.nextOffset})}>下一页</Button>
      </nav>:null}
      <p className="muted text-xs mt-2">关联采集于 {new Date(contexts.diagnostics?.at??contexts.at).toLocaleTimeString()}
        {contexts.diagnostics?.unreadable?` · ${contexts.diagnostics.unreadable} 个进程的标记不可读取`:''}</p>
    </div>:!busy?<p className="codex-context-empty muted">读取后查看本机对话和关联的工作进程。</p>:null}
  </section>;
}
