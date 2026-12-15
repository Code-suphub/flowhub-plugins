const {before, test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {setTimeout: delay} = require('node:timers/promises');
const {JSDOM} = require('jsdom');

let bundle;
before(async () => {
  const {build} = await import('vite');
  const [result] = await build({
    configFile: path.join(__dirname, '../vite.config.mjs'),
    logLevel: 'error',
    build: {write: false},
  });
  bundle = result.output.find(file => file.fileName === 'social-hub.js').code;
});

test('message retry preserves the current thread and never shows it for another contact', async t => {
  const ui = setup(t);
  await ui.ready();
  const items = [conversation('a','甲'),conversation('b','乙')];
  ui.response(ui.calls('connectors')[0],connectors);
  ui.response(ui.calls('conversations')[0],items);
  await wait(()=>ui.calls('messages').length===1);
  const reply=text=>({conversationId:'a',items:[{id:'demo',author:'甲',direction:'in',text}]});
  ui.response(ui.calls('messages')[0],reply('先前内容'));
  const body=()=>ui.document.querySelector('.social-hub__thread-body').textContent;
  await wait(()=>body().includes('先前内容'));
  const refresh = [...ui.document.querySelectorAll('.social-hub__header-actions button')].find(button => button.textContent.trim() === '刷新');
  assert.ok(refresh && !refresh.disabled);
  refresh.click();
  await wait(()=>ui.calls('messages').length===2);
  assert.match(body(),/先前内容/);
  ui.response(ui.calls('connectors')[1],connectors);
  ui.response(ui.calls('conversations')[1],items);
  ui.response(ui.calls('messages')[1],null,'暂时离线');
  await wait(()=>body().includes('重试读取消息'));
  assert.match(body(),/先前内容/);
  ui.document.querySelector('.social-hub__thread-body button').click();
  await wait(()=>ui.calls('messages').length===3);
  assert.equal(ui.calls('conversations').length,2);
  ui.document.querySelectorAll('.social-hub__conversation')[1].click();
  await wait(()=>ui.calls('messages').length===4);
  assert.doesNotMatch(body(),/先前内容/);
  ui.response(ui.calls('messages')[2],reply('迟到的回复'));
  ui.response(ui.calls('messages')[3],{conversationId:'b',items:[]});
  await wait(()=>body().includes('暂无消息'));
  assert.doesNotMatch(body(),/迟到的回复/);
});

const connectors = {items: [{id:'douyin', name:'抖音', mode:'待配置 Client Key', available:true}]};
function conversation(id, contact) {
  return {id, platform:'douyin', platformName:'抖音', account:'演示账号', title:'商品咨询',
    contact, preview:'还有库存吗？', unread:2, updatedAt:0};
}

async function wait(check) {
  for (let count = 0; count < 200 && !check(); count++) await delay(10);
  assert.ok(check(), 'Social Hub UI did not settle');
}

function setup(t) {
  const {window} = new JSDOM('<div id="root"></div>', {url:'http://localhost', runScripts:'outside-only', pretendToBeVisual:true});
  const {document} = window;
  window.HTMLDialogElement.prototype.showModal = function () {this.open = true;};
  window.HTMLDialogElement.prototype.close = function () {this.open = false;};
  const requests = [];
  const parent = {postMessage: request => requests.push(request)};
  Object.defineProperty(window, 'parent', {value: parent});
  const response = (request, result, error) => window.dispatchEvent(new window.MessageEvent('message', {
    source: parent, data: {type:'flowhub:response', id:request.id, result, error},
  }));

  const timers = new Map();
  let timerId = -1;
  const setTimeout = window.setTimeout.bind(window);
  const clearTimeout = window.clearTimeout.bind(window);
  window.setTimeout = (callback, duration, ...args) => {
    if (duration !== 250 && duration !== 4000) return setTimeout(callback, duration, ...args);
    const id = timerId--;
    timers.set(id, {callback, duration});
    return id;
  };
  window.clearTimeout = id => id < 0 ? timers.delete(id) : clearTimeout(id);
  async function runTimer(duration) {
    await wait(() => [...timers.values()].some(timer => timer.duration === duration));
    const matches = [...timers].filter(([, timer]) => timer.duration === duration);
    assert.equal(matches.length, 1);
    const [[id, {callback}]] = matches;
    timers.delete(id);
    callback();
  }

  window.eval(bundle);
  t.after(() => {
    window.dispatchEvent(new window.Event('pagehide'));
    window.close();
  });
  const calls = method => requests.filter(request => request.method === method);
  function fill(field, value) {
    const prototype = field.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(field, value);
    field.dispatchEvent(new window.Event('input', {bubbles:true}));
  }
  async function ready() {
    await wait(() => calls('connectors').length && calls('conversations').length);
  }
  async function load(items = [conversation('initial', '访客')]) {
    await ready();
    response(calls('connectors')[0], connectors);
    response(calls('conversations')[0], items);
    await wait(() => calls('messages').length);
    response(calls('messages')[0], {conversationId:items[0].id, items:[]});
  }
  return {window, document, calls, fill, response, ready, runTimer, load};
}

test('search debounces typing, discards stale responses, and clears with focus without reloading connectors', async t => {
  const ui = setup(t);
  await ui.load();
  const search = ui.document.querySelector('[aria-label="搜索会话"]');
  ui.fill(search, 'o');
  await wait(() => ui.document.querySelector('[aria-label="清除搜索"]'));
  ui.fill(search, 'old');
  assert.equal(ui.calls('conversations').length, 1);
  assert.equal(ui.calls('connectors').length, 1);
  assert.doesNotMatch(ui.document.querySelector('.social-hub__inbox').textContent, /正在读取/);
  await ui.runTimer(250);
  const stale = ui.calls('conversations').at(-1);
  assert.equal(stale.params.query, 'old');

  ui.fill(search, '  final  ');
  ui.response(stale, [conversation('stale', '过期结果')]);
  await delay(25);
  assert.match(ui.document.querySelector('.social-hub__conversation').textContent, /访客/);
  await ui.runTimer(250);
  const newest = ui.calls('conversations').at(-1);
  assert.equal(newest.params.query, 'final');
  ui.response(newest, [conversation('initial', '最新匹配')]);
  await wait(() => ui.document.querySelector('.social-hub__conversation').textContent.includes('最新匹配'));
  assert.equal(ui.calls('messages').length, 1);

  const clear = ui.document.querySelector('[aria-label="清除搜索"]');
  clear.focus();
  clear.click();
  await wait(() => ui.calls('conversations').length === 4);
  assert.equal(ui.calls('conversations').at(-1).params.query, undefined);
  assert.equal(search.value, '');
  assert.equal(ui.document.activeElement, search);
  assert.equal(ui.calls('connectors').length, 1);
});

test('connector failures leave conversations usable, with one persistent demo marker and a manual refresh', async t => {
  const ui = setup(t);
  await ui.ready();
  ui.response(ui.calls('conversations')[0], [conversation('initial', '访客')]);
  await wait(() => ui.document.querySelector('.social-hub__conversation'));
  ui.response(ui.calls('connectors')[0], null, '无法读取平台');
  await wait(() => ui.document.querySelector('.social-hub__error-banner'));
  const main = ui.document.querySelector('main');
  assert.equal([...main.textContent.matchAll(/演示数据|未授权/g)].length, 2);
  assert.equal(main.querySelector('.social-hub__demo-pill').textContent.trim(), '● 演示数据 · 未授权');
  assert.equal(main.querySelector('.social-hub__conversation.fh-list-action').getAttribute('aria-pressed'), 'true');
  main.querySelector('.social-hub__error-banner button').click();
  await wait(() => ui.calls('connectors').length === 2 && ui.calls('conversations').length === 2);
});

test('a failed send retains the draft and a success notice clears after four seconds', async t => {
  const ui = setup(t);
  await ui.load();
  const reply = ui.document.querySelector('#social-reply');
  const send = ui.document.querySelector('.social-hub__composer button[type="submit"]');
  ui.fill(reply, '测试回复');
  await wait(() => !send.disabled);
  send.click();
  await wait(() => ui.calls('send').length === 1);
  assert.equal(ui.calls('send')[0].params.text, '测试回复');
  ui.response(ui.calls('send')[0], {ok:false, reason:'连接器未授权'});
  await wait(() => ui.document.querySelector('.social-hub__composer [role="alert"]'));
  assert.equal(reply.value, '测试回复');

  send.click();
  await wait(() => ui.calls('send').length === 2);
  ui.response(ui.calls('send')[1], {ok:true});
  await wait(() => ui.document.querySelector('.social-hub__notice'));
  assert.equal(reply.value, '');
  assert.equal(ui.document.querySelector('.social-hub__notice').textContent, '消息已发送');
  await ui.runTimer(4000);
  await wait(() => !ui.document.querySelector('.social-hub__notice'));
});

test('the authorization notice fades while the generated link stays in the dialog', async t => {
  const ui = setup(t);
  await ui.load();
  ui.document.querySelector('.social-hub__connector button').click();
  const dialog = ui.document.querySelector('dialog');
  await wait(() => dialog.open);
  ui.fill(ui.document.querySelector('#social-client-key'), 'fixture');
  ui.fill(ui.document.querySelector('#social-redirect-uri'), 'https://example.com/callback');
  ui.document.querySelector('#social-oauth-form').dispatchEvent(new ui.window.Event('submit', {bubbles:true, cancelable:true}));
  await wait(() => ui.calls('authorize_url').length === 1);
  const link = 'https://open.douyin.com/platform/oauth/connect/?client_key=fixture';
  ui.response(ui.calls('authorize_url')[0], {ok:true, url:link});
  await wait(() => dialog.querySelector('.social-hub__oauth-result a'));
  assert.equal(dialog.querySelector('.social-hub__oauth-result a').href, link);
  assert.equal(ui.document.querySelector('.social-hub__notice').textContent, '已生成官方授权链接');
  await ui.runTimer(4000);
  await wait(() => !ui.document.querySelector('.social-hub__notice'));
  assert.equal(dialog.querySelector('.social-hub__oauth-result a').href, link);
});
