import test from "node:test";
import assert from "node:assert/strict";
import {build} from "esbuild";

const bundled = await build({entryPoints:['src/transport.ts'],write:false,format:'esm',bundle:true});
const {createTransport}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].contents).toString('base64'));

test('发送失败释放请求，同 ID 在途冲突不会覆盖原请求，关闭清理监听器',async()=>{
  let listener, count=0;
  const parent={postMessage(){ if(!count++)throw Error('disconnected'); }};
  const transport=createTransport({
    parent, addEventListener(_,fn){listener=fn;}, removeEventListener(_,fn){assert.equal(listener,fn);listener=null;},
  }, {id:()=> 'abc'});
  await assert.rejects(transport.invoke('first'), /无法连接/);
  const active=transport.invoke('second');
  await assert.rejects(transport.invoke('third'), /重复/);
  assert.equal(count,2);
  listener({source:parent,data:{type:'flowhub:response',id:'abc',result:42}});
  assert.equal(await active,42);
  const last=transport.invoke('last');
  transport.dispose();transport.dispose();
  await assert.rejects(last,/关闭/);
  assert.equal(listener,null);
});
