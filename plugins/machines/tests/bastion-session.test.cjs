const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync('src/command/useBastionSession.ts', 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b; }); return {promise,resolve,reject}; };
const flush = async () => { for (let i=0;i<5;i++) await Promise.resolve(); };
function harness(api, hidden=false) {
  const slots=[], effects=[], timers=new Map(), errors=[];
  let cursor=0, timerId=0, now=1000, active=true, host={id:'a',bastion:{target:'a'}}, value;
  const document={hidden};
  const react = {
    useRef(initial) { const i=cursor++; return slots[i] ??= {current:initial}; },
    useState(initial) { const i=cursor++; if (!(i in slots)) slots[i]=initial; return [slots[i], next => {slots[i]=typeof next==='function'?next(slots[i]):next;}]; },
    useMemo(fn,deps) { const i=cursor++; if (!slots[i] || deps.some((d,j)=>d!==slots[i].deps[j])) slots[i]={deps,value:fn()}; return slots[i].value; },
    useEffect(fn,deps) { const i=cursor++; if (!slots[i] || deps.some((d,j)=>d!==slots[i].deps[j])) { const previous=slots[i]; slots[i]={deps}; effects.push(()=>{previous?.cleanup?.(); slots[i].cleanup=fn();}); } },
  };
  const exports={}; const onError=e=>errors.push(e);
  vm.runInNewContext(code, {exports, require:()=>react, document, Date:{now:()=>now}, window:{setTimeout(fn){const id=++timerId;timers.set(id,fn);return id;}, clearTimeout(id){timers.delete(id);}}});
  const render = () => { cursor=0; value=exports.useBastionSession(api,host,active,onError); while(effects.length) effects.shift()(); return value; };
  return { render, errors, timers, document, switch(id){host={id,bastion:{target:id}};return render();}, active(value){active=value;return render();}, tick(ms=1500){now+=ms;const entries=[...timers];timers.clear();for(const [,fn] of entries)fn();} };
}
test('old host responses cannot replace the new host or clear its busy state', async () => {
  const requests=[];
  const h=harness((action,payload)=>{const d=deferred();requests.push({action,id:payload.hostId,...d});return d.promise;});
  h.render(); const oldPoll=requests[0];
  const oldAction=h.render().sessionAction('bastionStart');
  assert.equal(h.render().bastionBusy,true);
  assert.equal(h.switch('b').bastionBusy,false);
  const newPoll=requests.at(-1);
  const newAction=h.render().sessionAction('bastionStart');
  const newActionRequest=requests.at(-1);
  oldPoll.resolve({connected:true,output:'wrong old output'});
  requests[1].reject(Error('wrong old error'));
  await oldAction; await flush();
  assert.equal(h.render().bastionBusy,true);
  assert.equal(h.render().bastion.connected,false);
  assert(!h.errors.includes('wrong old error'));
  newActionRequest.resolve({connected:true,output:'new action'});await newAction;
  newPoll.resolve({connected:false,output:'stale new poll'});await flush();
  assert.equal(h.render().bastion.output,'new action');
  assert.equal(h.render().bastionBusy,false);
});
test('polling waits for completion and actions keep the visible session stable', async () => {
  const requests=[];
  const h=harness((action)=>{const d=deferred();requests.push({action,...d});return d.promise;});
  h.render();h.tick();h.tick();assert.equal(requests.length,1);
  requests[0].resolve({connected:true,output:'ready'});await flush();
  assert.equal(h.render().bastion.output,'ready');
  const action=h.render().sessionAction('bastionSend');
  assert.equal(h.render().bastion.connected,true);
  h.tick();await flush();assert.equal(requests.length,2);
  requests[1].resolve({connected:true,output:'sent'});await action;
  assert.equal(h.render().bastion.output,'sent');
  h.tick();assert.equal(requests.length,3);
});

test('a hidden host window reads the initial session once and then pauses polling', async () => {
  let calls=0;
  const h=harness(async()=>{calls++;return {connected:true,output:'existing session'};},true);
  h.render();await flush();assert.equal(h.render().bastion.connected,true);assert.equal(calls,1);
  h.tick();await flush();h.tick();await flush();assert.equal(calls,1);
});

test('transient failures retry with backoff without sending commands or overlapping login', async () => {
  const calls=[];const reconnect=deferred();
  const h=harness((action)=>{calls.push(action);return action==='bastionReconnect'?reconnect.promise:Promise.resolve({connected:false,phase:'failed',reconnectable:true,output:'timed out'});});
  h.render();await flush();
  h.tick(4999);await flush();assert.equal(calls.filter(a=>a==='bastionReconnect').length,0);
  h.tick(1);await flush();assert.equal(calls.at(-1),'bastionReconnect');assert.equal(h.render().bastionBusy,true);
  h.tick(60000);await flush();assert.equal(calls.filter(a=>a==='bastionReconnect').length,1);
  reconnect.resolve({connected:false,phase:'failed',reconnectable:true,output:'still timed out'});await flush();
  // The delay starts after the attempt completes, even when login itself is slow.
  h.tick(14999);await flush();
  assert.equal(calls.filter(a=>a==='bastionReconnect').length,1);
  h.tick(1);await flush();assert.equal(calls.filter(a=>a==='bastionReconnect').length,2);
  assert(calls.every(a=>a==='bastionState'||a==='bastionReconnect'));
});

test('manual stop, authentication failures, hidden pages and inactive workspaces never auto reconnect', async () => {
  for(const state of [
    {phase:'disconnected',paused:true,reconnectable:true},
    {phase:'failed',reconnectable:false},
    {phase:'authenticating',reconnectable:false},
  ]) {
    const calls=[];
    const h=harness(async action=>{calls.push(action);return {connected:false,output:'state',...state};});
    h.render();await flush();h.tick(60000);await flush();h.tick(60000);await flush();
    assert(calls.every(a=>a==='bastionState'));
  }
  const calls=[];
  const h=harness(async action=>{calls.push(action);return {connected:false,phase:'failed',reconnectable:true,output:'timeout'};});
  h.render();await flush();h.document.hidden=true;h.tick(60000);await flush();
  assert.equal(calls.length,1);
  h.active(false);h.tick(60000);await flush();assert.equal(calls.length,1);
});

test('manual disconnect and host changes cancel scheduled recovery', async () => {
  const calls=[];
  const h=harness(async(action,payload)=>{calls.push([action,payload.hostId]);return action==='bastionStop'
    ?{connected:false,phase:'disconnected',paused:true,output:'stopped'}
    :{connected:false,phase:'failed',reconnectable:true,output:'timeout'};});
  h.render();await flush();
  await h.render().sessionAction('bastionStop');
  h.switch('b');await flush();h.tick(4999);await flush();
  assert(!calls.some(([action])=>action==='bastionReconnect'));
  h.tick(1);await flush();
  assert.deepEqual(calls.filter(([action])=>action==='bastionReconnect'),[['bastionReconnect','b']]);
});

test('a late failed poll after a manual stop cannot initiate recovery', async () => {
  const requests=[];
  const h=harness((action)=>{const d=deferred();requests.push({action,...d});return d.promise;});
  h.render();
  const stop=h.render().sessionAction('bastionStop');
  requests[1].resolve({connected:false,phase:'disconnected',paused:true,output:'stopped'});await stop;
  requests[0].resolve({connected:false,phase:'failed',reconnectable:true,output:'old timeout'});await flush();
  assert.equal(h.render().bastion.paused,true);
  assert(!requests.some(r=>r.action==='bastionReconnect'));
});
