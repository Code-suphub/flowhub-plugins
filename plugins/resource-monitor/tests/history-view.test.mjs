// Controlled transport races use the real history component; packaged DOM,
// chart keyboard handling and themes are covered by card-entry.test.mjs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const hookKey=Symbol.for('flowhub.history-hooks');
const bundled=await build({entryPoints:[new URL('../src/ResourceHistory.tsx',import.meta.url).pathname],bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'history-hooks',setup(build){
 build.onResolve({filter:/^react(?:\/jsx-runtime)?$|^@flowhub\/plugin-common\/react$|^antd$/},args=>({path:args.path,namespace:'history-hooks'}));
 build.onLoad({filter:/.*/,namespace:'history-hooks'},({path})=>({resolveDir:fileURLToPath(new URL('..',import.meta.url)),contents:path==='react'?`const hooks=()=>globalThis[Symbol.for('flowhub.history-hooks')];export const memo=component=>component;export const useId=()=>':history-help:';${['useState','useRef','useEffect','useMemo'].map(name=>`export const ${name}=(...args)=>hooks().${name}(...args);`).join('')}`:path==='react/jsx-runtime'?`export const jsx=(type,props)=>({type,props});export const jsxs=jsx;export const Fragment='Fragment';`:path==='antd'?`export const Modal='Modal',Popover='Popover';`:`export function useDraftClose({close}){return {requestClose:close}} export {pollWhileVisible} from '../common/src/react/visible-poll';export {formatTimestamp} from '../common/src/react/format';${['SegmentedControl','Button','DetailLayout','MetricSummary','TrendToolbar','DisclosureChevron','EmptyState','HelpPopover','HistoryChart','Select','Tabs','TabsList','TabsPanel','TabsTrigger'].map(name=>`export const ${name}='${name}';`).join('')}`}));
}}]});
const {ResourceHistory}=await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`);
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
function fixture(t,{preview=false,active=true,headerAction,groupId='app:first'}={}){
 let cursor=0,pending=[],dirty=false,mounted=true,tree,sequence=0,writes=0;
 const records=[],calls=[],timers=new Map();const document=new EventTarget();document.hidden=false;
 const original=Object.getOwnPropertyDescriptor(globalThis,'document');Object.defineProperty(globalThis,'document',{configurable:true,value:document});
 t.mock.method(globalThis,'setTimeout',(fn,delay)=>{const id=++sequence;timers.set(id,{fn,delay});return id;});t.mock.method(globalThis,'clearTimeout',id=>timers.delete(id));
 globalThis[hookKey]={
  useState(initial){const index=cursor++,record=records[index]??(records[index]={value:typeof initial==='function'?initial():initial});return[record.value,next=>{assert.ok(mounted,'state write after unmount');record.value=typeof next==='function'?next(record.value):next;dirty=true;writes++;}];},
  useRef(initial){return records[cursor++]??(records[cursor-1]={current:initial});},
  useMemo(make,deps){const index=cursor++,old=records[index];if(!old||deps.some((dep,i)=>!Object.is(dep,old.deps[i])))records[index]={deps,value:make()};return records[index].value;},
  useEffect(effect,deps){const index=cursor++,old=records[index],changed=!old||deps.some((dep,i)=>!Object.is(dep,old.deps[i]));const record=records[index]={...old,effect,deps};if(changed)pending.push(record);}
 };
 const api={preview,invoke(method,params){return new Promise((resolve,reject)=>calls.push({method,params,resolve,reject}));}};
 const view={calls,timers,document,get writes(){return writes;},
  render(){let runs=0;do{assert.ok(++runs<20);cursor=0;pending=[];dirty=false;tree=ResourceHistory({api,groupId,active,headerAction});for(const r of pending)r.cleanup?.();for(const r of pending)r.cleanup=r.effect();}while(dirty);},
  setActive(value){active=value;view.render();},
  async settle(){await flush();if(dirty)view.render();await flush();if(dirty)view.render();},
  async poll(){const timer=[...timers].find(([,timer])=>timer.delay===15000);assert.ok(timer);timers.delete(timer[0]);timer[1].fn();await view.settle();},
  nodes(type){const result=[];const visit=node=>{if(!node||typeof node!=='object')return;if(Array.isArray(node))return node.forEach(visit);if(node.type===type)result.push(node);visit(node.props?.header);visit(node.props?.heading);visit(node.props?.summary);visit(node.props?.children);};visit(tree);return result;},
  unmount(){if(!mounted)return;for(const r of records)r.cleanup?.();mounted=false;}
 };
 t.after(()=>{view.unmount();delete globalThis[hookKey];if(original)Object.defineProperty(globalThis,'document',original);else delete globalThis.document;});view.render();return view;
}
const report=(hours=48)=>({groupId:'app:first',hours,intervalSeconds:60,from:0,to:100000,points:[{at:60000,cpu:3,footprint:1048576,rss:524288,run:1,segment:1}],error:null,truncated:false});
test('startup disk history displays decimal capacity and switches between used and available',async t=>{
 const groupId='system:startup-disk',v=fixture(t,{groupId});
 assert.deepEqual(v.calls[0].params,{groupId});
 v.calls[0].resolve({...report(),groupId,points:[{at:60000,diskUsed:350e9,diskAvailable:150e9,run:0,segment:0}]});await v.settle();
 assert.deepEqual(v.nodes('TabsTrigger').map(tab=>tab.props.children),['已用空间','可用空间']);
 assert.equal(v.nodes('Tabs')[0].props.value,'diskUsed');
 assert.deepEqual(v.nodes('HistoryChart')[0].props.points,[{at:60000,value:350}]);
 v.nodes('Tabs')[0].props.onValueChange('diskAvailable');v.render();
 const chart=v.nodes('HistoryChart').find(node=>node.props.label==='可用空间历史曲线');
 assert.deepEqual(chart.props.points,[{at:60000,value:150}]);
 assert.equal(chart.props.formatValue(chart.props.points[0]),'150.00 GB');
});
test('each host history displays its own metric and preserves a zero reading',async t=>{
 for(const [groupId,label,unit,value] of [
  ['system:cpu','整机 CPU','%',23.5],['system:memory','物理内存已用',' GiB',2],['system:swap','Swap 已用',' MiB',0],
 ])await t.test(groupId,async subtest=>{
  const v=fixture(subtest,{groupId});
  v.calls[0].resolve({...report(),groupId,points:[{at:60000,cpu:23.5,memoryUsed:2*1024**3,swapUsed:0,run:0,segment:0}]});await v.settle();
  assert.equal(v.nodes('TabsTrigger').length,0);
  const [chart]=v.nodes('HistoryChart');
  assert.equal(chart.props.label,`${label}历史曲线`);
  assert.equal(chart.props.unit,unit);
  assert.deepEqual(chart.props.points,[{at:60000,value}]);
 });
});
test('host viewing range filters the summary and chart without changing retention',async t=>{
 const groupId='system:cpu',v=fixture(t,{groupId}),hour=3_600_000,to=168*hour;
 v.calls[0].resolve({...report(168),groupId,to,points:[
  {at:to-30*hour,cpu:98,run:0,segment:0},
  {at:to-2*hour,cpu:72,run:0,segment:0},
  {at:to-60_000,cpu:0,run:0,segment:0},
  {at:to,cpu:null,run:0,segment:0},
 ]});await v.settle();
 const values=()=>v.nodes('MetricSummary')[0].props.items.map(item=>item.value);
 assert.deepEqual(values(),['0.0%','36.0%','72.0%']);
 assert.equal(v.nodes('HistoryChart')[0].props.from,to-24*hour);
 v.nodes('SegmentedControl').find(n=>n.props.label==='查看范围').props.onChange(1);v.render();
 assert.deepEqual(values(),['0.0%','0.0%','0.0%']);
 assert.equal(v.nodes('HistoryChart')[0].props.from,to-hour);
 assert.equal(v.calls.length,1);
});
test('host retention edits can be canceled and shortening requires apply',async t=>{
 const groupId='system:cpu',v=fixture(t,{groupId});
 v.calls[0].resolve({...report(168),groupId});await v.settle();
 const modal=()=>v.nodes('Modal')[0].props;
 const open=()=>{v.nodes('Button').find(node=>node.props['aria-haspopup']==='dialog').props.onClick();v.render();};
 const choose48=()=>{v.nodes('SegmentedControl').find(n=>n.props.label==='数据保留时长').props.onChange('48');v.render();};
 open();choose48();
 assert.ok(v.nodes('p').some(node=>node.props.children==='应用后会清理早于 48 小时的历史记录。'));
 modal().onCancel();v.render();assert.equal(modal().open,false);assert.equal(v.calls.length,1);
 v.nodes('SegmentedControl').find(n=>n.props.label==='查看范围').props.onChange(72);v.render();
 open();choose48();
 const save=modal().onOk();
 assert.deepEqual(v.calls.at(-1).params,{groupId,hours:48});
 v.calls.at(-1).resolve({...report(),groupId});await save;await v.settle();
 assert.equal(modal().open,false);
 assert.equal(v.nodes('SegmentedControl').find(n=>n.props.label==='查看范围').props.value,24);
 assert.equal(v.nodes('SegmentedControl').find(n=>n.props.label==='查看范围').props.options.find(option=>option.value===72).disabled,true);
});
test('history keeps its header action beside retention while loading and groups metric tabs',async t=>{
 const headerAction={type:'Button',props:{children:'收起趋势图'}};
 const v=fixture(t,{headerAction});
 const actions=()=>v.nodes('div').find(node=>node.props.className?.includes('resource-history-retention')).props.children;
 assert.equal(actions().at(-1),headerAction);
 assert.equal(v.nodes('TabsList').length,0);
 v.calls[0].resolve(report());await v.settle();
 assert.equal(actions().at(-1),headerAction);
 assert.equal(v.nodes('TabsList')[0].props.className,'resource-history-segments');
 assert.deepEqual(v.nodes('TabsTrigger').map(tab=>tab.props.value),['cpu','footprint','rss']);
 assert.equal(v.nodes('Tabs')[0].props.value,'footprint');
 v.nodes('Tabs')[0].props.onValueChange('rss');v.render();
 assert.equal(v.nodes('Tabs')[0].props.value,'rss');
});
test('collapsed trends stop polling and stale reads cannot overwrite the next expansion',async t=>{
 const v=fixture(t,{active:false});
 assert.equal(v.calls.length,0);
 v.setActive(true);assert.equal(v.calls.length,1);
 v.setActive(false);
 v.document.dispatchEvent(new Event('visibilitychange'));await v.settle();
 assert.equal(v.calls.length,1);
 v.setActive(true);assert.equal(v.calls.length,2);
 v.calls[1].resolve(report(168));await v.settle();
 v.calls[0].resolve(report());await v.settle();
 assert.ok(v.nodes('strong').some(n=>n.props.children==='7 天'));
 assert.equal(v.timers.size,1);
 v.nodes('Tabs')[0].props.onValueChange('rss');v.render();
 v.setActive(false);assert.equal(v.timers.size,0);
 v.setActive(true);assert.equal(v.nodes('Tabs')[0].props.value,'rss');
 assert.equal(v.calls.length,3);
});
test('history avoids overlapping reads, pauses hidden polling and ignores responses after close',async t=>{
 const v=fixture(t);assert.equal(v.calls.length,1);v.document.dispatchEvent(new Event('visibilitychange'));await v.settle();assert.equal(v.calls.length,1);
 v.calls[0].resolve(report());await v.settle();assert.equal(v.nodes('HistoryChart').length,3);
 v.document.hidden=true;await v.poll();assert.equal(v.calls.length,1);
 v.document.hidden=false;v.document.dispatchEvent(new Event('visibilitychange'));await v.settle();assert.equal(v.calls.length,2);
 v.unmount();const writes=v.writes;v.calls[1].resolve(report());await flush();assert.equal(v.writes,writes);assert.equal(v.timers.size,0);
});
test('saving retention cannot be overwritten by an older read and failures remain visible',async t=>{
 const v=fixture(t);v.calls[0].resolve(report());await v.settle();await v.poll();const older=v.calls.at(-1);
 const button=()=>v.nodes('Button').find(node=>node.props['aria-haspopup']==='dialog').props;
 const edit=value=>{
  button().onClick();v.render();v.nodes('SegmentedControl').find(n=>n.props.label==='数据保留时长').props.onChange(value);v.render();
  return v.nodes('Modal')[0].props.onOk();
 };
 const applying=edit('168');const save=v.calls.at(-1);assert.equal(save.method,'resource_history_settings');assert.deepEqual(save.params,{groupId:'app:first',hours:168});
 save.resolve(report(168));await applying;await v.settle();older.resolve(report());await v.settle();
 assert.ok(v.nodes('strong').some(n=>n.props.children==='7 天'));
 const failing=edit('48');v.calls.at(-1).reject(Error('磁盘不可写'));await failing;await v.settle();
 assert.equal(v.nodes('Modal')[0].props.open,true);
 assert.ok(v.nodes('strong').some(n=>n.props.children==='7 天'));
 assert.ok(v.nodes('p').some(n=>n.props.role==='alert'&&n.props.children==='磁盘不可写'));
});
test('wrong application report clears the chart and preview cannot write retention',async t=>{
 const v=fixture(t,{preview:true});v.calls[0].resolve(report());await v.settle();
 assert.equal(v.nodes('Button').find(node=>node.props['aria-haspopup']==='dialog').props.disabled,true);
 await v.nodes('Modal')[0].props.onOk();assert.equal(v.calls.length,1);
 await v.poll();v.calls.at(-1).resolve({...report(),groupId:'app:other'});await v.settle();assert.equal(v.nodes('HistoryChart').length,0);assert.ok(v.nodes('p').some(n=>String(n.props.children).includes('不匹配')));
});
test('application capacity history follows the viewing interval without clamping the CPU scale',async t=>{
 const v=fixture(t),hour=3_600_000,to=48*hour,gib=1024**3;
 v.calls[0].resolve({...report(),to,points:[
  {at:hour,footprint:7*gib,cpu:1,run:0,segment:0},
  {at:to-2*hour,footprint:1*gib,cpu:240,run:0,segment:0},
  {at:to,footprint:2*gib,cpu:5,run:0,segment:0},
 ]});await v.settle();
 const chart=label=>v.nodes('HistoryChart').find(node=>node.props.label===label).props;
 assert.ok(chart('活跃足迹历史曲线').axis.min>0);
 assert.ok(chart('活跃足迹历史曲线').axis.max<2.2);
 v.nodes('SegmentedControl').find(n=>n.props.label==='查看范围').props.onChange(0);v.render();
 assert.ok(chart('活跃足迹历史曲线').axis.max>7);
 v.nodes('Tabs')[0].props.onValueChange('cpu');v.render();
 assert.equal(chart('CPU历史曲线').axis,undefined);
 assert.equal(chart('CPU历史曲线').max,300);
});
