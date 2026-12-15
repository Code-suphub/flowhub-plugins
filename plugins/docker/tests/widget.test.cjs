const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const {view,reconcileStopResult}=require('../ui/widget/widget-model.js');
const snapshot={rows:[{project:'app',state:'running',status:'error'},{project:'app',state:'running',status:'healthy'},{project:'',state:'exited',status:'unknown'}]};
test('project filtering, unhealthy running count and stopped state remain distinct',()=>{
  const v=view(snapshot,{project:'app',onlyIssues:true});assert.equal(v.running,2);assert.equal(v.issues,1);assert.equal(v.stopped,0);assert.equal(v.visible.length,1);
  assert.equal(view(snapshot,{project:''}).stopped,1);assert.equal(view(snapshot,{project:'removed'}).rows.length,0);
});

test('card ordering preserves counts and does not mutate the shared snapshot',()=>{
  const data={rows:[{name:'worker-11',status:'healthy',state:'running'},{name:'worker-2',status:'error',state:'running'}]};
  for(const order of ['issues','name']){
    const result=view(data,{order});
    assert.equal(result.visible[0].name,'worker-2');
    assert.equal(result.running,2);
    assert.equal(result.issues,1);
    assert.equal(data.rows[0].name,'worker-11');
  }
});
test('missing and expired snapshots cannot imply healthy live data',()=>{
  assert.ok(view(null).pending);assert.ok(view({...snapshot,at:Date.now()-61000}).error);assert.equal(view({...snapshot,error:'offline'}).error,'offline');
});
test('type filter distinguishes Compose from standalone containers and intersects project selection',()=>{
  assert.equal(view(snapshot,{type:'compose'}).rows.length,2);
  assert.equal(view(snapshot,{type:'standalone'}).rows.length,1);
  assert.equal(view(snapshot,{project:'app',type:'standalone'}).rows.length,0);
  assert.equal(view(snapshot,{type:'compose',onlyIssues:true}).visible.length,1);
});
test('new snapshots clear an unconfirmed stop after the target is verified stopped',()=>{
  const operation={context:'colima',at:100,results:[{id:'redis',name:'redis',stopped:false,error:'未确认停止'}]};
  const next=reconcileStopResult(operation,{context:'colima',at:101,rows:[{id:'redis',state:'exited'}]});
  assert.equal(next.results[0].stopped,true);assert.equal(next.results[0].error,null);
  assert.equal(operation.results[0].stopped,false);
});
test('old, unreadable or unrelated snapshots cannot claim a stop succeeded',()=>{
  const operation={context:'colima',at:100,results:[{id:'redis',stopped:false}]};
  for(const update of [
    {at:99,rows:[{id:'redis',state:'exited'}]},
    {at:101,error:'offline',rows:[{id:'redis',state:'exited'}]},
    {at:101,rows:[{id:'other',state:'exited'}]},
    {at:101,rows:[{id:'redis',state:'running'}]},
  ])assert.equal(reconcileStopResult(operation,{context:'colima',...update}).results[0].stopped,false);
  assert.equal(reconcileStopResult(operation,{context:'other',at:101,rows:[]}),null);
});

test('card navigates only from explicit controls and keeps stopped containers visible without a stop button',async t=>{
  const read=file=>fs.readFileSync(path.join(__dirname,'../ui',file),'utf8');
  const dom=new JSDOM(read('widget-card.html'),{runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,doc=w.document;
  t.after(()=>w.close());
  const requests=[];
  const runtime={context:'local',at:Date.now(),rows:[
    {id:'active',name:'api',project:'app',state:'running',status:'healthy',summary:'正在运行'},
    {id:'stopped',name:'db',project:'',state:'exited',status:'unknown',summary:'已停止'}
  ]};
  w.FlowHubWidget={onInit:init=>init({config:{project:'*'},snapshot:runtime,preview:true}),navigate:(...args)=>requests.push(args)};
  w.eval(read('widget/widget-model.js'));
  const card=require('esbuild').buildSync({
    entryPoints:[path.join(__dirname,'../src/card-main.tsx')],bundle:true,write:false,format:'iife',
    jsx:'automatic',loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"production"'},
    alias:{react:path.dirname(require.resolve('react/package.json')),'react-dom':path.dirname(require.resolve('react-dom/package.json'))}
  });
  w.eval(card.outputFiles[0].text);
  for(let i=0;i<60&&!doc.querySelector('[data-stop]');i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(doc.querySelectorAll('header button').length,2);
  doc.body.click();doc.querySelector('#content').click();doc.querySelector('.overview').click();doc.querySelector('.row').click();
  assert.deepEqual(requests,[]);
  assert.ok(doc.querySelector('[data-stop="active"]'));
  assert.equal(doc.querySelector('[data-stop="stopped"]'),null);
  assert.match(doc.querySelector('[data-open-container="stopped"]').textContent,/已停止/);
  doc.querySelector('#title').click();
  doc.querySelector('[data-page="editor"]').click();
  doc.querySelector('[data-page="images"]').click();
  doc.querySelector('[data-open-project="app"]').click();
  doc.querySelector('[data-open-container="stopped"]').click();
  assert.deepEqual(JSON.parse(JSON.stringify(requests)),[
    ['detail'],['editor'],['detail',{kind:'images',context:'local'}],
    ['detail',{kind:'project',project:'app',context:'local'}],
    ['detail',{kind:'container',id:'stopped',context:'local'}]
  ]);
});
