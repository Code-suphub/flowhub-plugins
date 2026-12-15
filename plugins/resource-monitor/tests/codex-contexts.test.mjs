import assert from 'node:assert/strict';
import Module,{createRequire} from 'node:module';
import {test} from 'node:test';
import {runInThisContext} from 'node:vm';
import {build} from 'esbuild';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const hookKey=Symbol.for('flowhub.codex-contexts.test-hooks');
const {outputFiles:[bundle]}=await build({
  stdin:{
    contents:`export {CodexContexts} from './CodexContexts';
    export {SearchInput} from '@flowhub/plugin-common/react';
    export {contextRows,filterProcesses,processKey,sampleContexts,sampleSnapshot} from './model';
    export {codexOwnerFootprintLabel,codexOwnerThreadCounts,splitCodexUnassignedProcesses} from './codex-context-model';`,
    resolveDir:new URL('../src/',import.meta.url).pathname,
  },
  bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',
  loader:{'.css':'empty'},
  external:['react','react-dom','antd'],
  plugins:[{name:'codex-context-hooks',setup(build){
    build.onResolve({filter:/^react$/},args=>args.importer.endsWith('/CodexContexts.tsx')
      ?{path:args.path,namespace:'codex-context-hooks'}:undefined);
    build.onLoad({filter:/^react$/,namespace:'codex-context-hooks'},()=>({contents:`
      import * as react from 'react';
      const hooks=()=>globalThis[Symbol.for('flowhub.codex-contexts.test-hooks')]??react;
      export const useState=(...args)=>hooks().useState(...args);
      export const useEffect=(...args)=>hooks().useEffect(...args);
    `}));
  }}],
});
const module={exports:{}};
runInThisContext(Module.wrap(bundle.text))(module.exports,createRequire(import.meta.url),module);
const {CodexContexts,SearchInput,contextRows,filterProcesses,processKey,sampleContexts,sampleSnapshot,
  codexOwnerFootprintLabel,codexOwnerThreadCounts,splitCodexUnassignedProcesses}=module.exports;

function codexFixture(scope='desktop'){
  const snapshot=sampleSnapshot();
  const contexts=sampleContexts('codex',snapshot,{scope});
  const [main,,worker]=snapshot.groups[0].processes;
  const server={...worker,pid:403,ppid:main.pid,name:'codex',
    executable:'/Applications/Codex.app/Contents/Resources/codex-cli/codex',footprint:195*2**20};
  worker.ppid=server.pid;
  snapshot.groups[0].processes.push(server);
  for(const row of contexts.entries)row.owners=[server];
  return {snapshot,contexts};
}

function render(scope='desktop',busy=false,{snapshot,contexts,rows=contextRows(contexts,snapshot)}=codexFixture(scope)){
  const processes=snapshot.groups.find(group=>group.id==='app:codex').processes;
  const unassigned=filterProcesses(processes,{filter:'unmapped',linked:new Set(rows.flatMap(row=>row.liveProcesses.map(processKey)))});
  const noop=()=>{};
  return renderToStaticMarkup(createElement(CodexContexts,{
    contexts,rows,unassigned,busy,canOpen:false,read:noop,inspect:noop,open:noop,showUnassigned:noop,
  }));
}

test('Codex shares four semantic columns across the heading and every conversation',()=>{
  const markup=render();
  const header=markup.match(/<thead[^>]*>(.*?)<\/thead>/)[1];
  assert.deepEqual([...header.matchAll(/<th role="columnheader" scope="col">(.*?)<\/th>/g)]
    .map(([,label])=>label.replace(/<[^>]+>/g,'')),['对话','本机状态','独立子进程足迹','操作']);
  const body=markup.match(/<tbody[^>]*>(.*?)<\/tbody>/)[1];
  const rows=[...body.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map(([,row])=>row);
  assert.equal(rows.length,2);
  for(const row of rows){
    assert.deepEqual([...row.matchAll(/<td class="codex-conversation-(\w+)" role="cell">/g)]
      .map(([,column])=>column),['name','state','memory','action']);
  }
  assert.match(rows[0],/<td class="codex-conversation-state"[^>]*>(?:(?!<\/td>).)*live-dot/);
  assert.match(rows[1],/<td class="codex-conversation-state"[^>]*>(?:(?!<\/td>).)*后台持有/);
  assert.match(rows[1],/PID 403<\/span><span class="numeric">共享 2 条 · 195 MiB/);
  assert.match(rows[1],/aria-label="独立子进程足迹 —">—<\/span>/);
  assert.match(rows[1],/disabled="" aria-label="在 Codex 打开/);
});

test('Codex keeps range, search and refresh controls in one toolbar with labelled shortcuts',()=>{
  const markup=render('owners');
  const toolbar=markup.slice(markup.indexOf('class="codex-context-toolbar"'),markup.indexOf('<table'));
  const controls=['显示对话范围','搜索 Codex 对话','>搜索</button>','>刷新关联</button>','Codex 关联与内存口径'];
  const positions=controls.map(label=>toolbar.indexOf(label));
  assert.ok(positions.every((position,index)=>position>=0&&position>(positions[index-1]??-1)));
  assert.match(toolbar,/<form class="codex-context-search">.*<button[^>]+type="submit"[^>]*>搜索<\/button><\/form>/);
  assert.match(markup,/aria-pressed="true"><span class="muted">后台持有<\/span><strong class="numeric">2 条<\/strong>/);
  assert.match(markup,/aria-pressed="false"><span class="muted">有工作进程<\/span><strong class="numeric">1 条<\/strong>/);
  assert.match(markup,/role="group" aria-label="共享底座与未归属进程">.*界面渲染与 GPU.*上下文服务.*应用本体及其他.*查看进程（3）<\/button><\/div>/);
  assert.match(render('desktop',true),/aria-busy="true".*aria-label="搜索 Codex 对话"[^>]*disabled=""/);
});

function mountContexts(t,props){
  const state=[],effectDeps=[];
  let stateIndex,effectIndex,effects,changed;
  globalThis[hookKey]={
    useState(initial){
      const index=stateIndex++;
      const slot=state[index]??(state[index]={value:initial});
      return [slot.value,value=>{if(!Object.is(value,slot.value)){slot.value=value;changed=true;}}];
    },
    useEffect(effect,deps){
      const previous=effectDeps[effectIndex];
      effectDeps[effectIndex++]=deps;
      if(!previous||deps.some((dep,index)=>!Object.is(dep,previous[index])))effects.push(effect);
    },
  };
  t.after(()=>delete globalThis[hookKey]);
  return (current=props)=>{
    let root;
    do {
      stateIndex=0;effectIndex=0;effects=[];changed=false;
      root=CodexContexts(current);
      effects.forEach(effect=>effect());
    } while(changed);
    function find(predicate,node){
      if(!node||typeof node!=='object')return;
      if(Array.isArray(node))return node.map(child=>find(predicate,child)).find(Boolean);
      return predicate(node)?node:find(predicate,node.props?.children);
    }
    return predicate=>find(predicate,root);
  };
}

test('clearing Codex SearchInput immediately resets the query and the local page',t=>{
  const {snapshot,contexts}=codexFixture('owners');
  const owner=contextRows(contexts,snapshot)[1];
  const rows=Array.from({length:13},(_,index)=>({...owner,id:`thread-${index}`,title:`项目 ${index}`}));
  const query={scope:'owners',offset:24,search:'项目'};
  const read=t.mock.fn();
  const props={contexts:{...contexts,codexPage:query},rows,unassigned:[],busy:false,read};
  const render=mountContexts(t,props);
  const search=find=>find(node=>node.props?.['aria-label']==='搜索 Codex 对话');
  const pagination=find=>find(node=>node.props?.ariaLabel==='对话分页');
  assert.ok(search(render()).type===SearchInput);
  assert.equal(search(render()).props.containerClassName,'search-field codex-search-input');
  pagination(render()).props.onChange(2);
  assert.equal(pagination(render()).props.page,2);
  search(render()).props.onClear();
  assert.deepEqual(read.mock.calls[0].arguments,[{...query,offset:0,search:''}]);
  assert.equal(read.mock.callCount(),1);
  assert.equal(search(render()).props.value,'');
  assert.equal(pagination(render()).props.page,1);

  const external={...props,contexts:{...contexts,codexPage:{...query,search:'外部查询'}}};
  assert.equal(search(render(external)).props.value,'外部查询');
  search(render(external)).props.onChange({target:{value:'未提交'}});
  assert.equal(search(render({...external,contexts:{...external.contexts,codexPage:{...external.contexts.codexPage}}})).props.value,'未提交');
});

test('only linked titles inspect a conversation and long directories keep a separate copy control',t=>{
  const {snapshot,contexts}=codexFixture();
  const [worker,owner]=contextRows(contexts,snapshot);
  const directory=`/test/${'nested-project/'.repeat(40)}中文目录`;
  const staticRow={...owner,id:'unlinked',title:'没有关联',detail:directory,liveOwners:[]};
  const rows=[worker,owner,staticRow];
  const inspect=t.mock.fn();
  const find=mountContexts(t,{contexts,rows,unassigned:[],busy:false,inspect})();
  const title=row=>find(node=>node.props?.title===row.title&&node.props?.className?.includes('context-title'));
  for(const row of [worker,owner]){
    const button=title(row);
    assert.match(renderToStaticMarkup(button), /^<button\b[^>]*\btype="button"/);
    button.props.onClick();
  }
  assert.deepEqual(inspect.mock.calls.map(call=>call.arguments),[[worker.id],[owner.id]]);
  assert.equal(title(staticRow).type,'span');
  const path=find(node=>node.props?.className==='codex-conversation-directory'&&node.props.children[0].props.title===directory);
  assert.equal(path.props.children[0].props.children,directory);
  assert.equal(path.props.children[1].type.name,'CopyButton');
  assert.equal(path.props.children[1].props.text,directory);
});

test('unassigned roles partition processes and preserve the measured total across service trees',()=>{
  const {snapshot,contexts}=codexFixture();
  const [main,renderer,worker,cli]=snapshot.groups[0].processes;
  const make=(pid,ppid,name,role='进程',footprint=pid)=>({...worker,pid,ppid,name,role,footprint,executable:`/test/${name}`});
  const owner=make(404,main.pid,'codex');
  const repl=make(405,owner.pid,'node_repl');
  const host=make(406,repl.pid,'codex-code-mode-host');
  const cua=make(407,worker.pid,'cua_node');
  const gpu=make(408,owner.pid,'gpu','GPU');
  const crashpad=make(409,main.pid,'crashpad','进程',null);
  const unrelated=make(411,411,'standalone','后台服务');
  const otherCliTool={...make(412,main.pid,'node'),executable:'/test/codex-cli/node'};
  const unassigned=[main,renderer,cli,owner,repl,host,cua,gpu,crashpad,unrelated,otherCliTool];
  snapshot.groups[0].processes=[...unassigned,worker];
  contexts.entries[0].owners=[owner];
  contexts.entries[1].owners=[];
  const rows=contextRows(contexts,snapshot,snapshot.at);
  const {rendering,services,application}=splitCodexUnassignedProcesses(unassigned,rows);
  assert.deepEqual(rendering.processes,[renderer,gpu]);
  assert.deepEqual(services.processes,[cli,owner,repl,host,cua]);
  assert.deepEqual(application.processes,[main,crashpad,unrelated,otherCliTool]);
  const groups=[rendering,services,application];
  assert.equal(new Set(groups.flatMap(group=>group.processes)).size,unassigned.length);
  assert.equal(groups.reduce((count,group)=>count+group.processes.length,0),unassigned.length);
  assert.equal(groups.reduce((total,group)=>total+group.footprint,0),unassigned.reduce((total,process)=>total+(process.footprint??0),0));
  assert.equal(application.incomplete,true);
  const missing=splitCodexUnassignedProcesses([crashpad],[]);
  assert.equal(missing.application.footprint,null);
  assert.equal(missing.rendering.footprint,0);
  const expired=splitCodexUnassignedProcesses(unassigned,contextRows(contexts,snapshot,snapshot.at+300000));
  assert.deepEqual(expired.services.processes,[cli]);
});

test('owner footprints use the current PID identity and count distinct conversations across pages',()=>{
  const {snapshot,contexts}=codexFixture();
  const shared=snapshot.groups[0].processes[3];
  const single={...shared,pid:404,footprint:64*2**20};
  const [first,second]=contexts.entries;
  const stale={...single,started:single.started-1};
  first.owners=[{...shared,footprint:1},shared,single,stale];
  second.outsidePage=true;
  contexts.entries.push({...second});
  snapshot.groups[0].processes.push(single);
  const rows=contextRows(contexts,snapshot,snapshot.at);
  assert.deepEqual(rows[0].liveOwners,[shared,single]);
  const counts=codexOwnerThreadCounts(rows);
  assert.equal(counts.get(processKey(shared)),2);
  assert.equal(counts.get(processKey(single)),1);
  assert.equal(counts.has(processKey(stale)),false);
  assert.deepEqual(codexOwnerFootprintLabel(shared,2),{
    label:'共享 2 条 · 195 MiB',
    description:'PID 403 的服务进程足迹为 195 MiB。这 2 条对话共享该进程内存，无法按条平分。',
  });
  assert.deepEqual(codexOwnerFootprintLabel(single,1),{
    label:'1 条 · 64 MiB',
    description:'PID 404 的服务进程足迹为 64 MiB。当前持有 1 条对话。',
  });
  assert.equal(codexOwnerFootprintLabel({...single,footprint:null},1).label,'1 条 · —');
  assert.match(render('desktop',false,{snapshot,contexts,rows}),/PID 404<\/span><span class="numeric">1 条 · 64 MiB/);
});

test('missing, replaced or expired owners leave the conversation state without an old footprint',()=>{
  const {snapshot,contexts}=codexFixture();
  const rows=contextRows(contexts,snapshot,snapshot.at);
  const missing=structuredClone(snapshot);
  missing.groups[0].processes[3].started++;
  const missingMarkup=render('desktop',false,{snapshot:missing,contexts});
  assert.match(missingMarkup,/已不在当前采样/);
  assert.doesNotMatch(missingMarkup,/codex-owner-service/);
  contexts.diagnostics.at-=300000;
  const expiredMarkup=render('desktop',false,{snapshot,contexts,rows});
  assert.match(expiredMarkup,/关联已过期/);
  assert.doesNotMatch(expiredMarkup,/codex-owner-service/);
});
