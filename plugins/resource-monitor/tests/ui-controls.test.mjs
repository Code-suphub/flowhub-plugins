import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const hookKey=Symbol.for('flowhub.ui-controls.hooks');
const bundle=await build({
  stdin:{contents:`export {SearchInput} from './src/SearchInput';export {CopyAction,PathValue} from './src/CopyAction';`,
    resolveDir:fileURLToPath(new URL('..',import.meta.url))},
  bundle:true,write:false,format:'esm',jsx:'automatic',plugins:[{name:'ui-controls',setup(build){
    const mocks={
      react:`const hooks=()=>globalThis[Symbol.for('flowhub.ui-controls.hooks')];
        export const useState=(value)=>hooks().useState(value);
        export const useRef=(value)=>hooks().useRef(value);
        export const useEffect=(fn)=>hooks().useEffect(fn);`,
      'react/jsx-runtime':`export const jsx=(type,props)=>({type,props});export const jsxs=jsx;export const Fragment='Fragment';`,
      '@flowhub/plugin-common/react':`export const Input='Input',Button='Button';`,
    };
    build.onResolve({filter:/^react(?:\/jsx-runtime)?$|^@flowhub\/plugin-common\/react$/},args=>({path:args.path,namespace:'ui-controls'}));
    build.onLoad({filter:/.*/,namespace:'ui-controls'},({path})=>({contents:mocks[path]}));
  }}],
});
const {SearchInput,CopyAction,PathValue}=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

function mount(t,Component,props){
  let index=0,cleanup;
  const slots=[];
  globalThis[hookKey]={
    useState(value){const slot=slots[index++]??(slots[index-1]={value});return [slot.value,next=>{slot.value=next;}];},
    useRef(value){return slots[index++]??(slots[index-1]={current:value});},
    useEffect(effect){cleanup??=effect();},
  };
  t.after(()=>{cleanup?.();delete globalThis[hookKey];});
  return (current=props)=>{index=0;return Component(current);};
}

test('search preserves native input props, clears once and restores input focus',t=>{
  const onClear=t.mock.fn();
  const focus=t.mock.fn(()=>assert.equal(onClear.mock.callCount(),1));
  const props={className:'drawer-search',style:{width:180},'aria-label':'搜索后台服务',placeholder:'服务名称',maxLength:200,
    disabled:false,value:'postgres',onChange:t.mock.fn(),onClear};
  const render=mount(t,SearchInput,props);
  const tree=render();
  const [input,clear]=tree.props.children;
  assert.equal(tree.props.className,'search-field drawer-search');
  assert.equal(input.type,'Input');
  for(const key of ['style','aria-label','placeholder','maxLength','disabled','value','onChange'])assert.equal(input.props[key],props[key]);
  assert.equal(clear.props.type,'button');
  assert.equal(clear.props['aria-label'],'清除搜索');
  input.props.ref.current={focus};
  clear.props.onClick();
  assert.equal(focus.mock.callCount(),1);
  assert.equal(render({...props,value:''}).props.children[1],null);
  assert.equal(render({...props,disabled:true}).props.children[1],null);
});

function copyFixture(t,{clipboard,execCommand=()=>true}={}){
  t.mock.timers.enable({apis:['setTimeout']});
  const render=mount(t,CopyAction,{text:'  /示例项目/worker\n402  '});
  class Element {focus(){doc.activeElement=this;}}
  const active=new Element();
  const textarea=new Element();
  textarea.style={};
  textarea.select=t.mock.fn();
  textarea.remove=t.mock.fn();
  const container={append:t.mock.fn()};
  const doc={activeElement:active,defaultView:{HTMLElement:Element,navigator:{clipboard}},
    execCommand:t.mock.fn(execCommand),createElement:t.mock.fn(()=>textarea)};
  const [button]=render().props.children;
  const trigger={ownerDocument:doc,parentElement:container,isConnected:true};
  button.props.ref.current=trigger;
  function click(){button.props.onClick({currentTarget:trigger});}
  async function settle(){for(let i=0;i<4;i++)await Promise.resolve();}
  function labels(){return render().props.children.map(node=>node.props.children);}
  return {active,click,container,doc,labels,settle,textarea};
}

test('copy uses Clipboard API, announces success and resets after 1.5 seconds',async t=>{
  const writeText=t.mock.fn(async()=>{});
  const {click,doc,labels,settle}=copyFixture(t,{clipboard:{writeText}});
  assert.deepEqual(labels(),['复制','']);
  click();click();await settle();
  assert.equal(writeText.mock.callCount(),1);
  assert.deepEqual(writeText.mock.calls[0].arguments,['  /示例项目/worker\n402  ']);
  assert.equal(doc.execCommand.mock.callCount(),0);
  assert.deepEqual(labels(),['已复制','已复制']);
  t.mock.timers.tick(1499);
  assert.equal(labels()[0],'已复制');
  t.mock.timers.tick(1);
  assert.deepEqual(labels(),['复制','']);
});

test('copy falls back after Clipboard API rejection and restores focus',async t=>{
  const {active,click,container,doc,labels,settle,textarea}=copyFixture(t,{
    clipboard:{writeText:async()=>{throw Error('permission denied');}},
  });
  click();await settle();
  assert.deepEqual(doc.createElement.mock.calls[0].arguments,['textarea']);
  assert.deepEqual(container.append.mock.calls[0].arguments,[textarea]);
  assert.equal(textarea.value,'  /示例项目/worker\n402  ');
  assert.equal(textarea.readOnly,true);
  assert.equal(textarea.select.mock.callCount(),1);
  assert.deepEqual(doc.execCommand.mock.calls[0].arguments,['copy']);
  assert.equal(textarea.remove.mock.callCount(),1);
  assert.equal(doc.activeElement,active);
  assert.deepEqual(labels(),['已复制','已复制']);
});

for(const [failure,execCommand] of [['returns false',()=>false],['throws',()=>{throw Error('copy unavailable');}]]){
  test(`copy reports failure and cleans up when fallback ${failure}`,async t=>{
    const {active,click,doc,labels,settle,textarea}=copyFixture(t,{execCommand});
    click();await settle();
    assert.deepEqual(labels(),['复制失败','复制失败']);
    assert.equal(textarea.remove.mock.callCount(),1);
    assert.equal(doc.activeElement,active);
    t.mock.timers.tick(1500);
    assert.deepEqual(labels(),['复制','']);
  });
}

test('PathValue copies the full path without its PID suffix and omits actions for placeholders',()=>{
  const path='/Applications/Example.app';
  const [value,copy]=PathValue({children:path,suffix:' · PID 402'}).props.children;
  assert.equal(value.props.className,'path');
  assert.equal(value.props.children.join(''),`${path} · PID 402`);
  assert.equal(copy.type,CopyAction);
  assert.equal(copy.props.text,path);
  for(const placeholder of ['不可读取','—','未取得；按工作目录推断','',null]){
    assert.equal(PathValue({children:placeholder,fallback:'未取得；按工作目录推断'}).props.children[1],null);
  }
});
