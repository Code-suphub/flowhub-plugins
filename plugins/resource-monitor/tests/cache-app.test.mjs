// Exercise App's actual effects/handlers with controlled promises and a hook
// runtime. DOM/CSP rendering is covered separately by card-entry.test.mjs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const hookKey=Symbol.for('flowhub.cache-app.hooks');
const result=await build({entryPoints:[new URL('../src/App.tsx',import.meta.url).pathname],bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'controlled-app',setup(build){
 build.onResolve({filter:/^react(?:\/jsx-runtime)?$|^antd$|^@ant-design\/cssinjs$|^@local\/common-components\/react\/antd$|^@flowhub\/plugin-common\/react$|^\.\/applications$|^\.\/ResourceHistory$/},args=>({path:args.path,namespace:'controlled-app'}));
 build.onLoad({filter:/.*/,namespace:'controlled-app'},({path})=>({resolveDir:fileURLToPath(new URL('..',import.meta.url)),contents:path==='react'?`const hooks=()=>globalThis[Symbol.for('flowhub.cache-app.hooks')];${['useState','useRef','useEffect','useMemo','useCallback','useDeferredValue','useId'].map(name=>`export const ${name}=(...args)=>hooks().${name}(...args);`).join('')}`:
 path==='react/jsx-runtime'?`export const jsx=(type,props)=>({type,props});export const jsxs=jsx;export const Fragment='Fragment';`:
 path==='./ResourceHistory'?`export const ResourceHistory='ResourceHistory';`:
 path==='./applications'?`export const AppMark='AppMark';const empty={};export const useApplications=()=>empty;export const applicationIdentity=g=>({name:g.presentation?.name||g.name,description:g.source||'',originName:g.origin?.name||'',sourceText:'',sources:[]});export const sourceNames=s=>s.map(x=>x.name).join('、');`:
 path==='@local/common-components/react/antd'?`export const createCommonAntdTheme=()=>({});`:
 `export {scheduleSearch} from '../common/src/react/search-delay';export {pollWhileVisible} from '../common/src/react/visible-poll';export const NoMatches='NoMatches';export const ListAction='button';export {formatElapsed,formatGiB,formatTimestamp} from '../common/src/react/format';${['Icon','CopyButton','FilterBar','RefreshButton','DetailActions','DisclosureButton','Disclosure','StatusDot','ItemCount','PageHeader','Toolbar','SearchToolbar','SegmentedControl','Alert','ConfigProvider','Descriptions','Drawer','Empty','Popover','Switch','Table','Tabs','Tag','StyleProvider','Button','DropdownMenu','HelpPopover','Input','Textarea','TableFrame','SearchInput','Pagination','Select'].map(name=>`export const ${name}='${name}';`).join('')}export const Modal=Object.assign(function Modal(){},{displayName:'Modal',confirm:options=>globalThis[Symbol.for('flowhub.cache-app.hooks')].confirm(options)});export const theme={};`}));
}}]});
const {App}=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
const modelBuild=await build({entryPoints:[new URL('../src/model.ts',import.meta.url).pathname],bundle:true,write:false,platform:'node',format:'esm'});
const model=await import(`data:text/javascript;base64,${Buffer.from(modelBuild.outputFiles[0].text).toString('base64')}`);
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
function fixture(t){
 const records=[],calls=[],timers=new Map();let cursor=0,pending=[],dirty=false,mounted=true,tree,sequence=0,time=0,writes=0,confirmation;
 const document=new EventTarget();document.hidden=false;document.getElementById=()=>null;const originalDocument=Object.getOwnPropertyDescriptor(globalThis,'document');Object.defineProperty(globalThis,'document',{configurable:true,writable:true,value:document});
 const timeout=(callback,delay)=>{const id=++sequence;timers.set(id,{callback,at:time+delay});return id;};
 t.mock.method(globalThis,'setTimeout',timeout);t.mock.method(globalThis,'clearTimeout',id=>timers.delete(id));
 const runtime={
   confirm(options){confirmation=options;},
   useState(initial){const index=cursor++;const record=records[index]??(records[index]={value:typeof initial==='function'?initial():initial});return [record.value,next=>{assert.ok(mounted,'state write after unmount');record.value=typeof next==='function'?next(record.value):next;dirty=true;writes++;}];},
   useRef(initial){return records[cursor++]??(records[cursor-1]={current:initial});},
   useEffect(effect,deps){const index=cursor++,old=records[index],changed=!old||deps.some((dep,i)=>!Object.is(dep,old.deps[i]));const record=records[index]={...old,effect,deps};if(changed)pending.push(record);},
   useMemo(make,deps){const index=cursor++,old=records[index];if(!old||deps.some((dep,i)=>!Object.is(dep,old.deps[i])))records[index]={deps,value:make()};return records[index].value;},
   useCallback(callback,deps){return runtime.useMemo(()=>callback,deps);},
   useDeferredValue(value){return value;},
   useId(){return `fixture-${cursor++}`;}
 };
 globalThis[hookKey]=runtime;
 const api={preview:false,widget:false,invoke(method,params={}){return new Promise((resolve,reject)=>calls.push({method,params,resolve,reject}));}};
 const view={calls,timers,api,get writes(){return writes;},get confirmation(){return confirmation;},
   render(){let runs=0;do{assert.ok(++runs<25);cursor=0;pending=[];dirty=false;tree=App({api,context:{}});for(const record of pending)record.cleanup?.();for(const record of pending)record.cleanup=record.effect();}while(dirty);return tree;},
   async settle(){await flush();if(dirty)view.render();await flush();if(dirty)view.render();},
   async advance(ms){time+=ms;for(const [id,timer] of [...timers])if(timer.at<=time){timers.delete(id);timer.callback();await view.settle();}},
   nodes(type,root=tree){const found=[];function visit(node){if(!node||typeof node!=='object')return;if(Array.isArray(node)){node.forEach(visit);return;}if(node.type===type||node.type?.displayName===type)found.push(node);visit(node.props?.children);visit(node.props?.action);visit(node.props?.headerAction);visit(node.props?.title);if(node.type==='Tabs'){visit(node.props.tabBarExtraContent);visit(node.props.items?.find(item=>item.key===node.props.activeKey)?.children);}}visit(root);return found;},
   table(){return view.nodes('Table').find(node=>node.props.columns[0].key==='name');},
   detail(){return view.nodes('Modal')[0];},
   open(row){const cell=view.table().props.columns[0].render(undefined,row);let button;function find(node){if(!node||typeof node!=='object')return;if(Array.isArray(node))return node.forEach(find);if(node.type==='button'&&node.props.className==='name-link')button=node;find(node.props?.children);}find(cell);button.props.onClick();view.render();},
   unmount(){if(!mounted)return;for(const record of records)record.cleanup?.();mounted=false;}
 };
 t.after(()=>{view.unmount();delete globalThis[hookKey];if(originalDocument)Object.defineProperty(globalThis,'document',originalDocument);else delete globalThis.document;});view.render();return view;
}
const rowDrawer=view=>view.nodes('Drawer').find(node=>node.props.id==='resource-row-detail');
const managementMenu=view=>view.nodes('DropdownMenu').find(node=>node.props.ariaLabel.startsWith('系统管理')).props;
const privilegedItem=(view,action)=>managementMenu(view).items.find(item=>item.id===`privileged-${action}`);
const privilegedNotices=view=>view.nodes('div').filter(node=>node.props.className==='privileged-notice');
const detailTrigger={currentTarget:{isConnected:true,getClientRects:()=>[{}],focus(){}}};
const snapshot=(revision=2)=>({...model.sampleSnapshot(),at:1000+revision,revision});
async function seed(view){const full=snapshot();const read=view.calls.find(call=>call.method==='ranking_snapshot');read.resolve(model.rankingFrom(full,'',false));await view.settle();return full;}

test('ranking renders legacy accounting preference as footprint without updating the saved sort',async t=>{
 const view=fixture(t),ranked=model.rankingFrom(snapshot(),'',false);
 ranked.sorting={key:'accounting',order:'ascend'};
 ranked.groups=ranked.groups.slice(0,2).map((group,index)=>({...group,footprint:2-index,systemAccounting:{footprint:index+1}}));
 view.calls[0].resolve(ranked);await view.settle();
 const table=view.table().props;
 assert.equal(table.columns.some(column=>column.key==='accounting'),false);
 assert.equal(table.columns.find(column=>column.key==='footprint').sortOrder,'ascend');
 assert.deepEqual(table.dataSource.map(group=>group.id),[ranked.groups[1].id,ranked.groups[0].id]);
 assert.equal(table.scroll.x,430);
 assert.deepEqual(ranked.sorting,{key:'accounting',order:'ascend'});
 assert.ok(!view.calls.some(call=>call.method==='set_view_preferences'));
});

test('ranking groups system actions in a dropdown and keeps desktop settings separate',async t=>{
 const view=fixture(t);
 view.calls[0].resolve({...model.rankingFrom(snapshot(),'',false),scriptRunningCount:3});await view.settle();
 const menu=()=>managementMenu(view);
 assert.equal(menu().className,'compact-button monitor-management-menu');
 assert.ok(view.nodes('Button').some(node=>node.props.className?.includes('monitor-desktop-action')&&node.props.children==='本机概览'));
 assert.deepEqual(menu().items.map(item=>item.label),['后台服务','自启动','访达扩展','脚本来源 (3)']);
 menu().items[0].onSelect();view.render();
 view.calls.findLast(call=>call.method==='services_snapshot').resolve({supported:true,services:[{paused:true}]});
 await view.settle();
 assert.equal(menu().items[0].label,'后台服务 (1 已暂停)');
});

const detailTabs=view=>view.nodes('Tabs').find(node=>node.props.id==='process-detail-tabs').props;
const contextReads=view=>view.calls.filter(call=>call.method==='contexts');
const codexPane=view=>detailTabs(view).items.find(item=>item.key==='pages').children.props;
async function openContextGroup(view,full,kind){
 const groupId=`app:${kind}`;
 view.open(view.table().props.dataSource.find(row=>row.id===groupId));
 view.calls.findLast(call=>call.method==='group_detail').resolve(model.detailFrom(full,groupId));
 await view.settle();
 view.calls.findLast(call=>call.method==='application_state').resolve({canQuit:false,contextKind:kind});
 await view.settle();
 detailTabs(view).onChange('pages');
 view.render();
}

test('Codex related modal shows owner-only conversations and refreshes the service drawer by process identity',async t=>{
 const view=fixture(t),full=await seed(view);
 await openContextGroup(view,full,'codex');
 const data=model.sampleContexts('codex');
 const owner={...full.groups.find(group=>group.id==='app:codex').processes[0],pid:1403,instanceId:'owner-instance',
   groupId:'external-service',name:'codex',executable:'/test/codex-cli/codex',cwd:'/test/old',footprint:128*2**20};
 const service={label:'test.app-server',name:'Codex 后台服务',loaded:true,identity:owner};
 view.calls.findLast(call=>call.method==='services_snapshot').resolve({supported:true,services:[service]});await view.settle();
 const [workerThread,ownerThread]=data.entries;
 workerThread.owners=[owner];ownerThread.owners=[owner];
 const updateSample=async(process,revision)=>{
   const call=view.calls.findLast(call=>call.method==='group_detail');
   assert.ok(call.params.contextPids.includes(owner.pid));
   call.resolve({...model.detailFrom(full,'app:codex'),revision,contextProcesses:[process]});
   await view.settle();
 };
 contextReads(view).at(-1).resolve(data);await view.settle();
 await updateSample(owner,3);
 codexPane(view).inspect(ownerThread.id);view.render();
 const modal=()=>view.nodes('Modal').find(node=>node.props.className?.includes('context-detail-modal'));
 assert.equal(modal().props.title,ownerThread.title);
 assert.equal(view.nodes('div',modal()).find(node=>node.props.className?.includes('context-detail-directory')).props.children[1].props.children,ownerThread.detail);
 const ownerSection=()=>view.nodes('section',modal()).find(node=>node.props['aria-label']==='后台持有服务进程');
 const tables=()=>view.nodes('Table',modal());
 assert.deepEqual(tables().map(node=>node.props.dataSource),[[],[owner]]);
 assert.equal(view.nodes('li',ownerSection())[0].props.children.join(''),'PID 1403 · 共享 2 条 · 128 MiB');
 const ownerCell=tables()[1].props.columns.find(column=>column.key==='name').render(undefined,owner);
 const details=view.nodes('button',ownerCell).find(node=>node.props.className==='name-link');
 details.props.onClick(detailTrigger);view.render();
 const drawerAttribute=key=>view.nodes('Descriptions',rowDrawer(view))[0].props.items.find(item=>item.key===key).children;
 assert.equal(drawerAttribute('path').props.children,owner.executable);
 assert.equal(drawerAttribute('service-registration'),service.label);
 assert.match(rowDrawer(view).props.title,/PID 1403$/);

 await view.advance(5000);
 view.calls.findLast(call=>call.method==='services_snapshot').resolve({supported:true,services:[{...service,name:'Codex 服务（已更新）'}]});
 const refreshed={...owner,cwd:'/test/latest',footprint:256*2**20};
 const updatedThread={...ownerThread,title:'刷新后的对话',detail:'/test/latest-project'};
 contextReads(view).at(-1).resolve({...data,entries:[{...workerThread,owners:[]},updatedThread]});await view.settle();
 await updateSample(refreshed,4);
 assert.equal(modal().props.title,updatedThread.title);
 assert.deepEqual(tables()[1].props.dataSource,[refreshed]);
 assert.equal(view.nodes('li',ownerSection())[0].props.children.join(''),'PID 1403 · 1 条 · 256 MiB');
 assert.equal(drawerAttribute('cwd').props.children,refreshed.cwd);
 assert.match(drawerAttribute('usage'),/足迹 256 MiB/);
 assert.equal(drawerAttribute('service-name'),'Codex 服务（已更新）');
 assert.equal(drawerAttribute('contexts'),`后台持有 ${updatedThread.title}`);

 codexPane(view).read(data.codexPage);view.render();
 contextReads(view).at(-1).resolve({...data,entries:[{...updatedThread,owners:[]}]});await view.settle();
 assert.equal(modal().props.open,true);
 assert.equal(ownerSection(),undefined);
});

test('visible Codex reads immediately and ignores old reads after hiding, leaving or closing',async t=>{
 const view=fixture(t),full=await seed(view);
 await openContextGroup(view,full,'codex');
 const initial=contextReads(view)[0];
 assert.deepEqual(initial.params,{groupId:'app:codex',scope:'desktop',offset:0,search:''});
 assert.equal(codexPane(view).busy,true);
 document.hidden=true;document.dispatchEvent(new Event('visibilitychange'));view.render();
 initial.resolve(model.sampleContexts('codex'));await view.settle();
 assert.equal(codexPane(view).contexts,undefined);
 assert.equal(codexPane(view).busy,false);
 await view.advance(10000);
 assert.equal(contextReads(view).length,1);

 document.hidden=false;document.dispatchEvent(new Event('visibilitychange'));view.render();
 const resumed=contextReads(view).at(-1);
 assert.notEqual(resumed,initial);
 const data=model.sampleContexts('codex');
 resumed.resolve(data);await view.settle();
 await view.advance(5000);
 const poll=contextReads(view).at(-1);
 assert.notEqual(poll,resumed);
 assert.equal(codexPane(view).busy,false);
 await view.advance(5000);
 assert.equal(contextReads(view).at(-1),poll,'automatic reads must not overlap');
 detailTabs(view).onChange('processes');view.render();
 poll.resolve({...data,entries:[]});await view.settle();
 await view.advance(10000);
 assert.equal(contextReads(view).at(-1),poll);

 detailTabs(view).onChange('pages');view.render();
 assert.equal(codexPane(view).contexts,data);
 const reentered=contextReads(view).at(-1);
 assert.notEqual(reentered,poll);
 view.detail().props.onCancel();view.render();
 await openContextGroup(view,full,'arc');
 reentered.resolve({...data,hint:'stale Codex result'});await view.settle();
 await view.advance(10000);
 assert.equal(contextReads(view).at(-1),reentered);
 const readArc=view.nodes('Button').find(node=>node.props.children==='读取标签');
 readArc.props.onClick();view.render();
 assert.deepEqual(contextReads(view).at(-1).params,{groupId:'app:arc'});
});

test('Codex manual query, refresh and open take precedence over pending silent reads',async t=>{
 const view=fixture(t),full=await seed(view);
 await openContextGroup(view,full,'codex');
 const data=model.sampleContexts('codex');
 contextReads(view)[0].resolve(data);await view.settle();
 await view.advance(5000);
 const firstPoll=contextReads(view).at(-1);
 assert.equal(codexPane(view).canOpen,true);
 const query={scope:'local',offset:12,search:'fixture'};
 codexPane(view).read(query);view.render();
 const search=contextReads(view).at(-1);
 assert.deepEqual(search.params,{groupId:'app:codex',...query});
 assert.equal(codexPane(view).busy,true);
 firstPoll.resolve({...data,entries:[]});await view.settle();
 assert.equal(codexPane(view).busy,true);
 assert.equal(codexPane(view).contexts,data);
 const searched={...data,codexPage:{...data.codexPage,...query}};
 search.resolve(searched);await view.settle();

 await view.advance(5000);
 const secondPoll=contextReads(view).at(-1);
 assert.deepEqual(secondPoll.params,search.params);
 codexPane(view).read(query);view.render();
 const refresh=contextReads(view).at(-1);
 assert.notEqual(refresh,secondPoll);
 assert.equal(codexPane(view).busy,true);
 refresh.resolve(searched);await view.settle();
 secondPoll.reject(Error('obsolete background failure'));await view.settle();
 assert.equal(codexPane(view).busy,false);
 assert.ok(!view.nodes('Alert').some(node=>node.props.title==='obsolete background failure'));

 await view.advance(5000);
 const lastPoll=contextReads(view).at(-1);
 codexPane(view).open(searched.entries[0].token);view.render();
 const open=view.calls.at(-1);
 assert.equal(open.method,'open_context');
 assert.deepEqual(open.params,{groupId:'app:codex',token:searched.entries[0].token});
 lastPoll.resolve({...data,entries:[]});await view.settle();
 assert.equal(codexPane(view).busy,true);
 assert.equal(codexPane(view).contexts,searched);
 open.resolve({ok:true});await view.settle();
 assert.equal(codexPane(view).busy,false);
});

test('main polls only summaries; opening and closing detail scopes process reads and ignores late selections',async t=>{
 const view=fixture(t),full=await seed(view);
 assert.deepEqual(view.calls.map(call=>call.method),['ranking_snapshot']);
 view.open(view.table().props.dataSource[0]);const first=view.calls.at(-1);assert.equal(first.method,'group_detail');assert.deepEqual(first.params.trackedPids,[]);
 const closeButton=()=>view.nodes('Button').find(node=>node.props['aria-label']==='关闭详情');
 assert.ok(closeButton(),'detail must remain closable while loading');
 assert.equal(view.detail().props.closable,false);
 assert.equal(view.detail().props.keyboard,true);
 assert.equal(view.detail().props.title.props.className,'sr-only');
 const other=view.table().props.dataSource[1];view.open(other);const second=view.calls.at(-1);
 second.resolve(model.detailFrom(full,other.id));await view.settle();first.resolve(model.detailFrom(full,first.params.groupId));await view.settle();
 assert.equal(view.detail().props.open,true);assert.equal(view.nodes('Table').find(node=>node.props.pagination.pageSize===12).props.dataSource[0].groupId,other.id);
 await view.advance(5000);const recent=view.calls.slice(-2);assert.ok(recent.some(call=>call.method==='ranking_snapshot'));const detail=recent.find(call=>call.method==='group_detail');assert.equal(detail.params.groupId,other.id);assert.deepEqual(detail.params.trackedPids,full.groups.find(g=>g.id===other.id).processes.map(p=>p.pid));
 closeButton().props.onClick();view.render();detail.resolve(model.detailFrom(snapshot(4),other.id));recent.find(call=>call.method==='ranking_snapshot').resolve(model.rankingFrom(snapshot(4),'',false));await view.settle();
 assert.equal(view.detail().props.open,false);await view.advance(5000);assert.equal(view.calls.at(-1).method,'ranking_snapshot');assert.equal(view.calls.some(call=>call.method==='snapshot'||call.method==='refresh'),false);
 view.unmount();const writes=view.writes;view.calls.at(-1).resolve(model.rankingFrom(snapshot(6),'',false));await flush();assert.equal(view.writes,writes);assert.equal(view.timers.size,0);
});
test('manual sampling does not stop summary polls and an older manual response cannot replace newer failure state',async t=>{
 const view=fixture(t);await seed(view);
 view.nodes('RefreshButton')[0].props.onRefresh();view.render();const manual=view.calls.at(-1);assert.equal(manual.method,'refresh_summary');
 await view.advance(5000);const poll=view.calls.at(-1);assert.equal(poll.method,'ranking_snapshot');
 const latest={...snapshot(6),error:'newest collection failure',sampling:false};poll.resolve(model.rankingFrom(latest,'',false));await view.settle();
 manual.resolve(model.rankingFrom(snapshot(4),'',false));await view.settle();assert.equal(view.nodes('Alert').some(node=>node.props.title==='newest collection failure'),true);
 const last=view.calls.at(-1);last.resolve(model.rankingFrom(latest,'',false));await view.settle();assert.equal(view.nodes('Alert').some(node=>node.props.title==='newest collection failure'),true);
});

test('open ranking and process detail recover automatically after backend reload resets revision',async t=>{
 const view=fixture(t);
 const old={...snapshot(240),at:Date.now()-21000,stale:true,sampling:true};
 view.calls.find(call=>call.method==='ranking_snapshot').resolve(model.rankingFrom(old,'',false));await view.settle();
 assert.ok(view.nodes('Alert').some(node=>node.props.title==='数据已过期，请刷新后再操作。'));
 const row=view.table().props.dataSource[0];
 view.open(row);
 view.calls.find(call=>call.method==='group_detail').resolve(model.detailFrom(old,row.id));await view.settle();
 await view.advance(5000);
 const reads=view.calls.slice(-2);
 const fresh={...snapshot(2),at:Date.now()};
 const group=fresh.groups.find(group=>group.id===row.id);
 group.processes[0].memory=1234;
 reads.find(call=>call.method==='ranking_snapshot').resolve(model.rankingFrom(fresh,'',false));
 reads.find(call=>call.method==='group_detail').resolve(model.detailFrom(fresh,row.id));await view.settle();
 assert.equal(view.nodes('Alert').some(node=>node.props.title==='数据已过期，请刷新后再操作。'),false);
 assert.equal(view.nodes('Table').find(node=>node.props.pagination.pageSize===12).props.dataSource.find(p=>p.pid===group.processes[0].pid).memory,1234);
 assert.equal(view.calls.some(call=>call.method==='refresh_summary'),false);
});

test('a service with only stop exposes a direct button and still requests a preview',async t=>{
 const view=fixture(t),full=snapshot(),group=full.groups[0];
 group.id='service:worker';group.name='Worker';delete group.appPath;
 const root={...group.processes[0],instanceId:'worker-1',protected:false};
 group.processes=[root];group.instances=[{id:root.instanceId,root,count:1,canTerminate:true}];
 view.calls.find(call=>call.method==='ranking_snapshot').resolve(model.rankingFrom(full,'',false));await view.settle();
 view.open(view.table().props.dataSource.find(row=>row.id===group.id));
 view.calls.find(call=>call.method==='group_detail').resolve(model.detailFrom(full,group.id));await view.settle();
 assert.equal(view.nodes('DropdownMenu').some(node=>node.props.ariaLabel==='更多应用操作'),false);
 const stop=()=>view.nodes('Button').find(node=>node.props.className?.includes('detail-stop')).props;
 assert.equal(stop().children,'结束实例');
 view.api.preview=true;view.render();assert.equal(stop().disabled,true);
 view.api.preview=false;view.render();assert.equal(stop().disabled,false);
 stop().onClick();view.render();
 assert.equal(view.calls.at(-1).method,'terminate_preview');
});

test('detail bulk action switches from all operable instances to explicit checkbox selection',async t=>{
 const view=fixture(t),full=snapshot(),group=full.groups[0];
 group.instances=group.processes.slice(0,3).map((p,index)=>({id:`instance-${index}`,root:p,count:1,canTerminate:index<2}));
 group.processes=group.processes.map((p,index)=>({...p,instanceId:`instance-${index}`,protected:index===2,uid:index===2?0:p.uid,protection:index===2?'其他用户或系统账户':''}));
 view.calls.find(call=>call.method==='ranking_snapshot').resolve(model.rankingFrom(full,'',false));await view.settle();
 view.open(view.table().props.dataSource.find(row=>row.id===group.id));
 view.calls.find(call=>call.method==='group_detail').resolve(model.detailFrom(full,group.id));await view.settle();
 const tabs=view.nodes('Tabs').find(node=>node.props.id==='process-detail-tabs');
 assert.equal(tabs.props.activeKey,'instances');
 assert.deepEqual(tabs.props.items.map(item=>item.key),['instances','processes']);
 const detailTabs=()=>view.nodes('Tabs').find(node=>node.props.id==='process-detail-tabs').props;
 const selectionStop=()=>view.nodes('Button',detailTabs().tabBarExtraContent).find(node=>node.props.children==='结束所选');
 assert.equal(selectionStop(),undefined);
 const instances=()=>view.nodes('Table').find(node=>node.props.rowSelection);
 assert.equal(instances().props.rowSelection.getCheckboxProps(group.instances[2]).disabled,true);
 const services=view.calls.find(call=>call.method==='services_snapshot');
 services.resolve({at:Date.now(),supported:true,services:[{id:'unrelated',appPath:'/Applications/Other.app'}]});await view.settle();
 assert.equal(view.nodes('Button').filter(node=>Array.isArray(node.props.children)&&node.props.children.includes('后台服务 (')).length,0);
 view.nodes('DropdownMenu').find(node=>node.props.ariaLabel==='更多应用操作').props.items.find(item=>item.id==='stop').onSelect();view.render();
 let request=view.calls.at(-1);assert.equal(request.method,'terminate_preview');assert.deepEqual(request.params.instanceIds,['instance-0','instance-1']);
 request.reject(Error('fixture cancelled'));await view.settle();
 instances().props.rowSelection.onChange(['instance-1']);view.render();
 assert.equal(selectionStop().props.variant,'danger');
 assert.equal(selectionStop().props.disabled,false);
 detailTabs().onChange('processes');view.render();assert.equal(selectionStop(),undefined);
 detailTabs().onChange('instances');view.render();
 view.api.preview=true;view.render();assert.equal(selectionStop().props.disabled,true);
 view.api.preview=false;view.render();
 selectionStop().props.onClick();view.render();
 request=view.calls.at(-1);assert.equal(request.method,'terminate_preview');assert.deepEqual(request.params.instanceIds,['instance-1']);
 assert.equal(selectionStop().props.disabled,true,'preview in flight must disable repeated stops');
 assert.equal(view.calls.some(call=>call.method==='terminate_confirm'),false,'selection must only prepare a reviewable plan');
 request.reject(Error('fixture cancelled'));await view.settle();
 instances().props.rowSelection.onChange(['exited-instance']);view.render();
 assert.equal(selectionStop().props.disabled,true);
 assert.match(selectionStop().props.title,/已退出或不可操作/);
 selectionStop().props.onClick();assert.equal(view.calls.at(-1),request);
 view.nodes('Button',detailTabs().tabBarExtraContent).find(node=>node.props.children==='清除').props.onClick();view.render();
 assert.equal(selectionStop(),undefined);
 assert.deepEqual(instances().props.rowSelection.selectedRowKeys,[]);
});

async function prepareAppLifecycle(view,kind){
 const full=await seed(view),group=full.groups.find(item=>item.id==='app:arc');
 const root={...group.processes[0],instanceId:'original'};
 group.processes=[root];group.instances=[{id:'original',root,count:1,memory:root.memory,footprint:root.footprint,cpu:root.cpu,canTerminate:true}];
 view.open(view.table().props.dataSource.find(row=>row.id===group.id));
 view.calls.findLast(call=>call.method==='group_detail').resolve(model.detailFrom(full,group.id));await view.settle();
 view.calls.findLast(call=>call.method==='application_state').resolve({canQuit:true,quitInstances:['original']});await view.settle();
 const menu=view.nodes('DropdownMenu').find(node=>node.props.ariaLabel==='更多应用操作').props.items;
 assert.ok(!menu.some(item=>item.id==='quit'));
 if(kind==='quit')view.nodes('Button').find(node=>node.props.children==='退出应用').props.onClick();
 else menu.find(item=>item.id===kind).onSelect();
 view.render();
 const method=kind==='stop'?'terminate':kind==='forceQuit'?'quit':kind;
 const preview=view.calls.findLast(call=>call.method===method+'_preview');
 assert.ok(preview);
 assert.equal(preview.params.force===true,kind==='forceQuit');
 preview.resolve({token:'lifecycle',expiresIn:30,targets:[root],appPath:group.appPath,name:group.name,root,instanceId:'original'});
 await view.settle();
 const okText={quit:'确认退出此实例',forceQuit:'确认强制退出此实例',restart:'确认重启此实例',stop:'确认结束'}[kind];
 view.nodes('Modal').find(node=>node.props.open&&node.props.okText===okText).props.onOk();view.render();
 const confirm=view.calls.findLast(call=>call.method===method+'_confirm');
 assert.deepEqual(confirm.params,{token:'lifecycle',confirmed:true,...(kind==='stop'?{force:false}:kind==='forceQuit'?{force:true}:{})});
 return {full,group,root,confirm};
}

test('force quit confirms only the app main without requesting a process tree',async t=>{
 const view=fixture(t);
 const {confirm,full}=await prepareAppLifecycle(view,'forceQuit');
 assert.ok(!view.calls.some(call=>call.method==='terminate_preview'));
 confirm.resolve({requested:false,results:[],snapshot:full});await view.settle();
});

test('normal quit keeps detail while the main process remains and closes even if helpers linger',async t=>{
 const view=fixture(t);let closed=0;view.api.closeDetail=()=>closed++;
 const {full,group,root,confirm}=await prepareAppLifecycle(view,'quit');
 const current={...full,at:Date.now()+100,revision:9};
 confirm.resolve({requested:true,results:[{pid:root.pid,requested:true}],snapshot:current});await view.settle();
 assert.equal(view.detail().props.open,true);assert.equal(closed,0);
 await view.advance(5000);
 const helper={...root,pid:root.pid+1,executable:'/fixture/Helper',instanceId:'helper'};
 const background={...group,processes:[helper],instances:[{...group.instances[0],id:'helper',root:helper}]};
 const sample={...current,at:current.at+5000,revision:10,groups:full.groups.map(item=>item.id===group.id?background:item)};
 view.calls.findLast(call=>call.method==='group_detail').resolve(model.detailFrom(sample,group.id));await view.settle();
 assert.equal(view.detail().props.open,false);assert.equal(closed,1);
});

test('ending an instance keeps detail until exit is confirmed',async t=>{
 const view=fixture(t);let closed=0;view.api.closeDetail=()=>closed++;
 const {full,group,root,confirm}=await prepareAppLifecycle(view,'stop');
 const current={...full,at:Date.now()+100,revision:9};
 confirm.resolve({results:[{pid:root.pid,sent:true,exited:false}],snapshot:current});await view.settle();
 assert.equal(view.detail().props.open,true);assert.equal(closed,0);
 await view.advance(5000);
 const sample={...current,at:current.at+5000,revision:10,groups:full.groups.filter(item=>item.id!==group.id)};
 view.calls.findLast(call=>call.method==='group_detail').resolve(model.detailFrom(sample,group.id));await view.settle();
 assert.equal(view.detail().props.open,false);assert.equal(closed,1);
});

test('a failed termination leaves detail open',async t=>{
 const view=fixture(t);let closed=0;view.api.closeDetail=()=>closed++;
 const {full,group,root,confirm}=await prepareAppLifecycle(view,'stop');
 const sample={...full,at:Date.now()+100,revision:9,groups:full.groups.filter(item=>item.id!==group.id)};
 confirm.resolve({results:[{pid:root.pid,sent:false,exited:false,error:'结束失败'}],snapshot:sample});await view.settle();
 assert.equal(view.detail().props.open,true);assert.equal(closed,0);
});

test('restart waits for the verified instance identity and switches detail to its process list',async t=>{
 const view=fixture(t);const {full,group,root,confirm}=await prepareAppLifecycle(view,'restart');
 const nextRoot={...root,pid:root.pid+2000,started:root.started+10_000,instanceId:'restarted'};
 const sample={...full,at:Date.now()+100,revision:10};
 const replace=(sample,processes,instances)=>({...sample,groups:full.groups.map(item=>item.id===group.id?{...group,processes,instances}:item)});
 const wrong={...nextRoot,started:nextRoot.started-1};
 confirm.resolve({requested:true,reopened:true,restartTarget:nextRoot,results:[{pid:root.pid,requested:true}],
  snapshot:replace(sample,[wrong],[{...group.instances[0],root:wrong,id:'reused-pid'}])});await view.settle();
 assert.ok(view.nodes('div').some(node=>node.props.className==='detail-restart-wait'));
 await view.advance(5000);
 const newSample=replace({...sample,at:sample.at+5000,revision:11},[nextRoot],[{...group.instances[0],id:'restarted',root:nextRoot}]);
 view.calls.findLast(call=>call.method==='group_detail').resolve(model.detailFrom(newSample,group.id));await view.settle();
 assert.equal(view.detail().props.open,true);
 assert.equal(view.nodes('div').some(node=>node.props.className==='detail-restart-wait'),false);
 assert.equal(detailTabs(view).activeKey,'processes');
 const processes=view.nodes('Table').find(node=>node.props.className==='detail-list-table').props.dataSource;
 assert.deepEqual(processes.map(process=>process.pid),[nextRoot.pid]);
});

test('instance drawer switches rows, follows samples and terminates only the reviewed instance',async t=>{
 const view=fixture(t),full=await seed(view),group=full.groups[0];
 group.instances=group.processes.slice(0,2).map((root,index)=>({id:`instance-${index}`,root,count:1,canTerminate:true}));
 view.open(view.table().props.dataSource.find(row=>row.id===group.id));
 view.calls.find(call=>call.method==='group_detail').resolve(model.detailFrom(full,group.id));await view.settle();
 const table=()=>view.nodes('Table').find(node=>node.props.rowSelection).props;
 const instance=(index=0)=>table().dataSource[index];
 const name=(index=0)=>view.nodes('button',table().columns[0].render(undefined,instance(index))).find(node=>node.props.className==='name-link');
 const actionsCell=table().columns.find(column=>column.key==='actions').render(undefined,instance());
 const drawer=()=>rowDrawer(view);
 const actions=()=>view.nodes('Button',drawer().props.footer);
 assert.equal(table().expandable,undefined);
 assert.deepEqual(view.nodes('Button',actionsCell).map(node=>node.props.children),['结束']);
 assert.equal(view.nodes('DropdownMenu',actionsCell).length,0);
 assert.equal(name().props['aria-expanded'],false);
 name().props.onClick(detailTrigger);view.render();
 assert.equal(drawer().props.open,true);
 assert.equal(name().props['aria-expanded'],true);
 assert.equal(table().rowClassName(instance()),'row-detail-selected');
 assert.equal(view.detail().props.keyboard,false);

 name(1).props.onClick(detailTrigger);view.render();
 assert.equal(name().props['aria-expanded'],false);
 assert.equal(table().rowClassName(instance(1)),'row-detail-selected');
 assert.match(drawer().props.title,new RegExp(`PID ${instance(1).root.pid}$`));
 name().props.onClick(detailTrigger);view.render();

 await view.advance(5000);
 const refreshed=snapshot(4),newGroup=refreshed.groups[0];
 const root={...group.instances[0].root,executable:'/latest/fixture/worker'};
 newGroup.instances=[{...group.instances[0],root,cpu:12.3},group.instances[1]];
 newGroup.processes=newGroup.processes.map(process=>process.pid===root.pid?root:process);
 view.calls.findLast(call=>call.method==='group_detail').resolve(model.detailFrom(refreshed,group.id));await view.settle();
 assert.equal(name().props['aria-expanded'],true);
 const items=view.nodes('Descriptions',drawer())[0].props.items;
 assert.equal(items.find(item=>item.key==='path').children.props.children,root.executable);
 assert.match(items.find(item=>item.key==='usage').children,/12.3%/);

 view.api.preview=true;view.render();
 assert.equal(actions().find(node=>node.props.children==='结束实例').props.disabled,true);
 assert.equal(actions().find(node=>node.props.children==='查看进程').props.disabled,false);
 view.api.preview=false;view.render();
 actions().find(node=>node.props.children==='结束实例').props.onClick();view.render();
 const preview=view.calls.at(-1);
 assert.equal(preview.method,'terminate_preview');
 assert.deepEqual(preview.params,{groupId:group.id,instanceId:'instance-0',force:false});
 const token='fixture-instance-stop';
 preview.resolve({token,expiresIn:30,targets:[root],scope:{kind:'instance',root,webkitMainOnly:true}});await view.settle();
 assert.ok(!view.calls.some(call=>call.method==='terminate_confirm'));
 const review=view.nodes('Modal').find(node=>node.props.className==='terminate-review');
 assert.ok(view.nodes('p',review).some(node=>node.props.children==='含受保护 WebKit 辅助进程的实例只结束应用主进程。'));
 assert.equal(view.nodes('div',review).filter(node=>node.props.className==='confirm-target').length,1);
 review.props.onOk();
 const confirm=view.calls.at(-1);
 assert.equal(confirm.method,'terminate_confirm');
 assert.deepEqual(confirm.params,{token,confirmed:true,force:false});
 const stopped=snapshot(6);
 stopped.groups[0].instances=[group.instances[1]];
 stopped.groups[0].processes=stopped.groups[0].processes.filter(process=>process.pid!==root.pid);
 confirm.resolve({results:[{pid:root.pid,exited:true}],snapshot:stopped});await view.settle();
 assert.equal(drawer().props.open,true);
 assert.equal(view.nodes('div',drawer()).find(node=>node.props.role==='status').props.children[0].props.children,'已退出');
 assert.equal(actions().find(node=>node.props.children==='结束实例').props.disabled,true);
 drawer().props.onClose();view.render();
 assert.equal(drawer().props.open,false);
 assert.equal(view.detail().props.keyboard,false);
 drawer().props.afterOpenChange(false);view.render();
 assert.equal(view.detail().props.open,true);
 assert.equal(view.detail().props.keyboard,true);
});

test('single-instance detail sorts and refreshes the selected process drawer by identity',async t=>{
 const view=fixture(t),full=snapshot(),group=full.groups[0];
 group.instances=[{id:'one',root:group.processes[0],canTerminate:true}];
 group.processes=group.processes.map(process=>({...process,instanceId:'one'}));
 view.calls.find(call=>call.method==='ranking_snapshot').resolve(model.rankingFrom(full,'',false));
 await view.settle();
 view.open(view.table().props.dataSource.find(row=>row.id===group.id));
 view.calls.find(call=>call.method==='group_detail').resolve(model.detailFrom(full,group.id));
 await view.settle();

 const tabs=view.nodes('Tabs').find(node=>node.props.id==='process-detail-tabs');
 assert.equal(tabs.props.activeKey,'processes');
 assert.deepEqual(tabs.props.items.map(item=>item.key),['processes','instances']);
 const table=()=>view.nodes('Table').find(node=>node.props.pagination.pageSize===12);
 const pids=()=>table().props.dataSource.map(process=>process.pid);
 assert.deepEqual(pids(),[401,400,402]);
 table().props.onChange({}, {}, {columnKey:'memory',order:'ascend'},{action:'sort'});
 view.render();
 assert.deepEqual(pids(),[402,400,401]);
 const first=table().props.dataSource[0];
 const nameCell=table().props.columns.find(column=>column.key==='name').render(undefined,first);
 const toggle=()=>view.nodes('button',nameCell).find(node=>node.props.className==='name-link');
 assert.equal(table().props.columns.find(column=>column.key==='action').render(undefined,first).props.children,'结束');
 toggle().props.onClick(detailTrigger);view.render();
 assert.equal(table().props.expandable,undefined);
 assert.equal(table().props.rowClassName(first),'row-detail-selected');
 assert.match(rowDrawer(view).props.title,/PID 402$/);
 const lock=()=>view.nodes('Button').find(node=>node.props.children==='锁定顺序');
 lock().props.onClick();view.render();
 assert.equal(lock().props['aria-pressed'],true);

 await view.advance(5000);
 const newer=snapshot(4);
 const refreshed=newer.groups[0];
 refreshed.instances=group.instances;
 refreshed.processes=group.processes.map(process=>process.pid===402?{...process,memory:3000000000,cwd:'/latest/sample'}:process);
 refreshed.processes.push({...refreshed.processes[0],pid:499,memory:1});
 view.calls.findLast(call=>call.method==='group_detail').resolve(model.detailFrom(newer,group.id));
 await view.settle();
 assert.deepEqual(pids(),[402,400,401,499]);
 const drawer=()=>rowDrawer(view);
 assert.equal(view.nodes('Descriptions',drawer())[0].props.items.find(item=>item.key==='cwd').children.props.children,'/latest/sample');
 lock().props.onClick();view.render();
 assert.deepEqual(pids(),[499,400,401,402]);
 view.nodes('Select').find(node=>node.props['aria-label']==='进程快捷筛选').props.onChange('service');
 view.render();
 assert.deepEqual(pids(),[402]);

 view.calls.findLast(call=>call.method==='ranking_snapshot').resolve(model.rankingFrom(newer,'',false));
 await view.settle();
 await view.advance(5000);
 const moved=snapshot(6);
 const remaining=refreshed.processes.filter(process=>model.processKey(process)!==model.processKey(first));
 moved.groups[0].processes=[...remaining,{...first,started:first.started+1,cwd:'/reused/pid'}];
 moved.groups[1].processes.push(first);
 view.calls.findLast(call=>call.method==='ranking_snapshot').resolve(model.rankingFrom(moved,'',false));
 view.calls.findLast(call=>call.method==='group_detail').resolve(model.detailFrom(moved,group.id,[first.pid]));
 await view.settle();
 const status=()=>view.nodes('div',drawer()).find(node=>node.props.role==='status').props.children[0].props.children;
 assert.equal(status(),'已移到其他分组');
 assert.equal(view.nodes('Descriptions',drawer())[0].props.items.find(item=>item.key==='cwd').children.props.children,'/latest/sample');
 assert.equal(view.nodes('Button',drawer().props.footer).find(node=>node.props.children==='结束').props.disabled,true);

 await view.advance(5000);
 const exited=snapshot(8);
 exited.groups[0].processes=moved.groups[0].processes;
 view.calls.findLast(call=>call.method==='group_detail').resolve(model.detailFrom(exited,group.id,[first.pid]));
 await view.settle();
 assert.equal(status(),'已退出');
 assert.equal(drawer().props.open,true);
 assert.equal(table().props.rowClassName(moved.groups[0].processes.at(-1)),'');
 drawer().props.onClose();view.render();
 assert.equal(table().props.rowClassName(first),'');
});

test('trend preference persists and storage errors keep the current collapse choice usable',async t=>{
 const storage=new Map();
 const storageKey='flowhub.resource-monitor.trend-collapsed';
 let denied=true;
 const originalWindow=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage:{
   getItem(key){if(denied)throw Error('读取被拒绝');return storage.get(key)??null;},
   setItem(key,value){if(denied)throw Error('写入被拒绝');storage.set(key,value);},
 }}});
 t.after(()=>{if(originalWindow)Object.defineProperty(globalThis,'window',originalWindow);else delete globalThis.window;});
 const view=fixture(t),full=await seed(view),group=full.groups[0];
 view.open(view.table().props.dataSource.find(row=>row.id===group.id));
 view.calls.find(call=>call.method==='group_detail').resolve(model.detailFrom(full,group.id));
 await view.settle();
 const toggle=()=>view.nodes('Button').find(node=>node.props['aria-controls']==='process-detail-trend');
 const historyAction=()=>view.nodes('ResourceHistory')[0].props.headerAction;
 const summaryToggle=()=>view.nodes('Button',view.nodes('div').find(node=>node.props.className?.startsWith('detail-summary-tools'))).find(node=>node.props.className?.includes('trend-toggle'));
 const warning=()=>view.nodes('p').some(node=>node.props.role==='status'&&node.props.children.includes('趋势图偏好'));
 assert.equal(toggle().props['aria-expanded'],true);
 assert.equal(historyAction(),toggle());
 assert.equal(toggle().props.children,'收起趋势图');
 assert.equal(summaryToggle(),undefined);
 assert.ok(warning());
 toggle().props.onClick();view.render();
 assert.equal(toggle().props['aria-expanded'],false);
 assert.equal(summaryToggle(),toggle());
 assert.equal(toggle().props.children,'展开趋势图');
 assert.equal(historyAction(),undefined);
 assert.ok(warning());
 denied=false;
 toggle().props.onClick();view.render();
 assert.equal(storage.get(storageKey),'false');
 assert.ok(!warning());
 toggle().props.onClick();view.render();
 assert.equal(storage.get(storageKey),'true');
 view.detail().props.onCancel();view.render();
 view.open(view.table().props.dataSource.find(row=>row.id===group.id));
 view.calls.findLast(call=>call.method==='group_detail').resolve(model.detailFrom(full,group.id));
 await view.settle();
 assert.equal(toggle().props['aria-expanded'],false);
});

test('opaque sandbox storage SecurityError degrades cleanly without surfacing an error banner',async t=>{
 const originalWindow=Object.getOwnPropertyDescriptor(globalThis,'window');
 const securityError=()=>{const err=new Error('The operation is insecure.');err.name='SecurityError';return err;};
 Object.defineProperty(globalThis,'window',{configurable:true,value:{location:{origin:'null'},localStorage:{
   getItem(){throw securityError();},
   setItem(){throw securityError();},
 }}});
 t.after(()=>{if(originalWindow)Object.defineProperty(globalThis,'window',originalWindow);else delete globalThis.window;});
 const view=fixture(t),full=await seed(view),group=full.groups[0];
 view.open(view.table().props.dataSource.find(row=>row.id===group.id));
 view.calls.find(call=>call.method==='group_detail').resolve(model.detailFrom(full,group.id));
 await view.settle();
 const toggle=()=>view.nodes('Button').find(node=>node.props['aria-controls']==='process-detail-trend');
 const warning=()=>view.nodes('p').some(node=>node.props.role==='status'&&String(node.props.children).includes('趋势图偏好'));
 assert.equal(toggle().props['aria-expanded'],true);
 assert.equal(warning(),false);
 toggle().props.onClick();view.render();
 assert.equal(toggle().props['aria-expanded'],false);
 assert.equal(warning(),false);
});

test('authorization status has one in-flight query and a timeout preserves known approval',async t=>{
 const view=fixture(t),full=snapshot();full.groups[0].processes[0].uid=0;
 view.calls.find(call=>call.method==='ranking_snapshot').resolve(model.rankingFrom(full,'',false));await view.settle();
 const queries=()=>view.calls.filter(call=>call.method==='privileged_status');
 assert.equal(queries().length,1);
 for(let i=0;i<3;i++)await view.advance(5000);
 assert.equal(queries().length,1,'slow status requests must not accumulate');
 queries()[0].resolve({ok:true,status:'enabled',rootControl:true,message:'control approved'});await view.settle();
 assert.equal(privilegedItem(view,'disable').label,'系统监控服务（已启用） · 停用并卸载');
 assert.equal(privilegedNotices(view).length,0);
 await view.advance(5000);assert.equal(queries().length,2);
 queries()[1].reject(Error('temporary timeout'));await view.settle();
 assert.equal(privilegedItem(view,'disable').label,'系统监控服务（已启用） · 停用并卸载');
 assert.equal(privilegedItem(view,'enable'),undefined);
 assert.equal(privilegedNotices(view).length,1);
 assert.ok(view.nodes('p').some(node=>node.props.role==='status'&&String(node.props.children).includes('自动重试')));
});

test('system monitoring service status and authorization actions stay in the system management menu',async t=>{
 const view=fixture(t);
 const ranked=model.rankingFrom(snapshot(),'',true);
 view.calls.find(call=>call.method==='ranking_snapshot').resolve({...ranked,hasRestrictedProcesses:false});await view.settle();
 const states=[
   ['notRegistered','未安装','管理员授权安装'],['needsUpdate','待更新','授权更新'],
   ['needsRepair','待修复','授权修复'],['unreachable','连接异常','授权修复'],['enabled','已启用'],
 ];
 for(const [status,label,action] of states){
   view.calls.findLast(call=>call.method==='privileged_status').resolve({ok:true,status,message:'fixture service status'});await view.settle();
   assert.equal(privilegedNotices(view).length,0);
   assert.ok(!view.nodes('Alert').some(node=>node.props.title==='fixture service status'));
   assert.equal(managementMenu(view).className.includes('monitor-management-attention'),!!action);
   const item=privilegedItem(view,action?'enable':'disable');
   assert.equal(item.label,`系统监控服务（${label}） · ${action??'停用并卸载'}`);
   assert.equal(item.disabled,false);
   item.onSelect();
   assert.equal(view.confirmation.title,action?'授权系统监控服务？':'卸载系统监控服务？');
   assert.ok(!view.calls.some(call=>['privileged_enable','privileged_disable'].includes(call.method)));
   await view.advance(5000);
 }
});

async function startInstallation(view){
 const full=snapshot();full.groups[0].processes[0].uid=0;
 view.calls.find(call=>call.method==='ranking_snapshot').resolve(model.rankingFrom(full,'',false));await view.settle();
 view.calls.find(call=>call.method==='privileged_status').resolve({ok:true,status:'needsUpdate',message:'upgrade required',vivoStartupSupported:true});await view.settle();
 const update=privilegedItem(view,'enable');assert.match(update.label,/授权更新$/);assert.equal(update.disabled,false);
 update.onSelect();
 assert.doesNotMatch(view.confirmation.content,/vivo/i);
 assert.match(view.confirmation.content,/管理员授权.*后台服务和受支持的自启动项/);
 const pending=view.confirmation.onOk();view.render();
 view.calls.find(call=>call.method==='privileged_enable').reject(Error('authentication wait timed out'));await pending;await view.settle();
}
test('a late successful installation clears its old timeout only after a fresh confirmed status',async t=>{
 const view=fixture(t);await startInstallation(view);
 const failure=()=>privilegedNotices(view).find(node=>view.nodes('strong',node).some(title=>title.props.children==='安装或升级结果尚未确认'));
 assert.ok(failure());
 assert.ok(view.nodes('Button').some(node=>node.props.children==='核实中…'));
 let query=view.calls.filter(call=>call.method==='privileged_status').at(-1);
 query.resolve({ok:true,status:'enabled',message:'old cached approval',checking:true});await view.settle();assert.ok(failure(),'cached approval must not resolve an uncertain installation');
 await view.advance(5000);query=view.calls.filter(call=>call.method==='privileged_status').at(-1);
 query.resolve({ok:true,status:'enabled',rootControl:true,serviceControl:true,message:'approved',stale:true,warning:'temporarily unreachable'});await view.settle();assert.ok(failure(),'stale approval must not hide uncertainty');
 await view.advance(5000);query=view.calls.filter(call=>call.method==='privileged_status').at(-1);
 query.resolve({ok:true,status:'enabled',rootControl:true,serviceControl:true,message:'approved',checking:false});await view.settle();
 assert.equal(failure(),undefined);assert.equal(privilegedNotices(view).length,0);
 assert.equal(privilegedItem(view,'disable').label,'系统监控服务（已启用） · 停用并卸载');
 assert.equal(view.nodes('Button').some(node=>node.props.children==='重新授权安装'),false);
 assert.equal(view.calls.filter(call=>call.method==='privileged_enable').length,1,'status recovery must never retry installation');
});
test('an unresolved installation exposes status verification and an explicit reviewed retry',async t=>{
 const view=fixture(t);await startInstallation(view);
 view.calls.filter(call=>call.method==='privileged_status').at(-1).resolve({ok:true,status:'needsUpdate',message:'still needs update',checking:false});await view.settle();
 const retry=view.nodes('Button').find(node=>node.props.children==='重新授权安装');assert.ok(retry&&!retry.props.disabled);
 assert.equal(view.calls.filter(call=>call.method==='privileged_enable').length,1);
 view.nodes('Button').find(node=>node.props.children==='核实状态').props.onClick();view.render();
 const queries=view.calls.filter(call=>call.method==='privileged_status');assert.equal(queries.length,3);
 view.nodes('Button').find(node=>node.props.children==='核实中…').props.onClick();await view.settle();
 assert.equal(view.calls.filter(call=>call.method==='privileged_status').length,3,'status verification must not overlap');
 queries.at(-1).resolve({ok:true,status:'needsUpdate',message:'still needs update',checking:false});await view.settle();
 view.nodes('Button').find(node=>node.props.children==='重新授权安装').props.onClick();
 assert.ok(view.confirmation.content.includes('管理员授权'));assert.equal(view.calls.filter(call=>call.method==='privileged_enable').length,1,'retry must wait for the review confirmation');
 const pending=view.confirmation.onOk();view.render();assert.equal(view.calls.filter(call=>call.method==='privileged_enable').length,2);
 view.calls.filter(call=>call.method==='privileged_enable').at(-1).reject(Error('fixture cancelled'));await pending;await view.settle();
});

test('ranking retains its help and routes the system summary to the local overview',async t=>{
 const view=fixture(t);
 assert.ok(!view.nodes('div').some(node=>node.props.className==='system-strip'));
 view.nodes('Button').find(node=>node.props.children==='本机概览').props.onClick();
 assert.equal(view.calls.at(-1).method,'flowhub_status');
 view.calls.at(-1).resolve(null);
 const nodeText=node=>typeof node==='string'||typeof node==='number'?String(node):Array.isArray(node)?node.map(nodeText).join(''):node?.props?.children?nodeText(node.props.children):'';
 const rankingHelpText=nodeText(view.nodes('HelpPopover').find(node=>node.props.label==='统计口径与监控范围'));
 assert.equal(rankingHelpText.includes('* 表示部分可读')&&rankingHelpText.includes('单核 100%'),true);
});
