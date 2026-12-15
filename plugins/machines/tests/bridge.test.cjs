const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('sandbox bridge correlates replies and supplies UUIDs without secure-context APIs',async()=>{
  let listener,sent;const parent={postMessage(message){sent=message;}};
  const window={parent,addEventListener(type,fn){if(type==='message')listener=fn;}};
  const crypto={getRandomValues:require('node:crypto').webcrypto.getRandomValues.bind(require('node:crypto').webcrypto)};
  vm.runInNewContext(fs.readFileSync('ui/plugin-bridge.js','utf8'),{window,crypto,Uint8Array,Uint32Array,setTimeout,clearTimeout});
  assert.match(crypto.randomUUID(),/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const ts=require('typescript');
  const code=ts.transpileModule(fs.readFileSync('../common/src/transport.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports={};
  vm.runInNewContext(code,{exports,setTimeout,clearTimeout});
  const bridge={};
  const entry=ts.transpileModule(fs.readFileSync('src/api/bridge.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(entry,{exports:bridge,require:name=>{assert.equal(name,'@flowhub/plugin-common/transport');return exports;}});
  window.crypto=crypto;
  bridge.installManagementBridge(window);
  const channel=window.FlowHubPlugin;
  bridge.installManagementBridge(window);
  assert.equal(window.FlowHubPlugin,channel);
  const result=window.FlowHubPlugin.invoke('health',{});assert.equal(sent.method,'health');
  listener({source:{},data:{type:'flowhub:response',id:sent.id,result:'forged'}});
  listener({source:parent,data:{type:'flowhub:response',id:sent.id,result:'ok'}});
  assert.equal(await result,'ok');
});

test('React widget bridge announces ready only after its editor is registered',()=>{
  let listener;
  const sent=[];
  const parent={postMessage(message){sent.push(message);}};
  const currentScript={dataset:{flowhubReady:'editor'}};
  const window={parent,addEventListener(type,fn){listener=fn;}};
  const context={window,parent,document:{currentScript},location:{hash:''},URLSearchParams,setTimeout,clearTimeout,fetch(){throw Error('embedded widget must not fetch preview data');}};
  vm.runInNewContext(fs.readFileSync('ui/widget/widget-bridge.js','utf8'),context);
  context.FlowHubWidget=window.FlowHubWidget;

  assert.deepEqual(sent,[],'ready must wait for the React editor callback');
  const config={view:'machine',row:'demo',metrics:['cpu'],showCountry:true,showExpiry:false};
  window.FlowHubWidget.editor(()=>config);
  assert.equal(sent.length,1);
  assert.equal(sent[0].type,'flowhub:widget-ready');

  listener({source:parent,data:{type:'flowhub:widget-save',id:'save-1',token:null}});
  assert.equal(sent.length,2);
  assert.equal(sent[1].type,'flowhub:widget-config');
  assert.equal(sent[1].id,'save-1');
  assert.deepEqual(JSON.parse(JSON.stringify(sent[1].config)),config);
});

test('React widget bridge rejects messages outside the host/token boundary',()=>{
  let listener;
  const sent=[];
  const parent={postMessage(message){sent.push(message);}};
  const window={parent,addEventListener(type,fn){listener=fn;}};
  const context={window,parent,document:{currentScript:{dataset:{}}},location:{hash:'#flowhubWidgetToken=editor-secret'},URLSearchParams,setTimeout,clearTimeout,fetch(){throw Error('preview fetch should not run in host mode');}};
  vm.runInNewContext(fs.readFileSync('ui/widget/widget-bridge.js','utf8'),context);
  context.FlowHubWidget=window.FlowHubWidget;

  let resolved=false;
  const reply=context.FlowHubWidget.invoke({action:'snapshot'}).then(()=>{resolved=true;});
  const request=sent.at(-1);
  listener({source:{},data:{type:'flowhub:widget-result',id:request.id,token:'editor-secret',result:'forged-source'}});
  listener({source:parent,data:{type:'flowhub:widget-result',id:request.id,token:'wrong-token',result:'forged-token'}});
  assert.equal(resolved,false);
  listener({source:parent,data:{type:'flowhub:widget-result',id:request.id,token:'editor-secret',result:'ok'}});
  return reply.then(()=>assert.equal(resolved,true));
});

test('React widget bridge returns correlated save errors without leaking a stale request',()=>{
  let listener;
  const sent=[];
  const parent={postMessage(message){sent.push(message);}};
  const window={parent,addEventListener(type,fn){listener=fn;}};
  const context={window,parent,addEventListener:window.addEventListener,document:{currentScript:{dataset:{flowhubReady:'editor'}}},location:{hash:''},URLSearchParams,setTimeout,clearTimeout,fetch(){throw Error('embedded widget must not fetch preview data');}};
  vm.runInNewContext(fs.readFileSync('ui/widget/widget-bridge.js','utf8'),context);
  context.FlowHubWidget=window.FlowHubWidget;
  context.FlowHubWidget.editor(()=>{throw new Error('fixture validation failed');});
  const ready=sent.find(message=>message.type==='flowhub:widget-ready');
  assert.ok(ready);
  listener({source:parent,data:{type:'flowhub:widget-save',id:'save-error',token:null}});
  assert.equal(sent.at(-1).type,'flowhub:widget-config');
  assert.equal(sent.at(-1).id,'save-error');
  assert.equal(sent.at(-1).error,'fixture validation failed');
  assert.equal(sent.at(-1).token,null);
});
