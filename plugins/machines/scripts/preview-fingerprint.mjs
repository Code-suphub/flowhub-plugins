// Widget React 构建产物的交互回归与公共下拉计算样式指纹。
//
// 机器 React 页面另由 layout-audit 覆盖。这里把公共 Select 的计算样式（只取
// 声明性属性，不含依赖字体度量的 width/height）落成基线文件，重构后必须逐项一致。
//
//   node scripts/preview-fingerprint.mjs --write    # 重新生成基线
//   node scripts/preview-fingerprint.mjs            # 与基线比对，不一致 exit 1
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inlineCommonHtml } from '../../../scripts/inline-common.mjs';

const here = resolve(fileURLToPath(new URL('.', import.meta.url)));
const ui = resolve(here, '..', 'ui');
const buildUi = resolve(here, '..', 'build/ui');
const baselinePath = resolve(here, '..', 'tests', 'fixtures', 'select-control-fingerprint.json');
const write = process.argv.includes('--write');

// 只取声明性属性：宽度/高度会随字体与文本变化，不纳入指纹。
const PROPERTIES = [
  'display', 'position', 'inset', 'top', 'right', 'left', 'bottom', 'zIndex',
  'padding', 'margin', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight',
  'borderWidth', 'borderStyle', 'borderColor', 'borderRadius', 'boxShadow',
  'backgroundColor', 'color', 'fontSize', 'fontWeight', 'fontFamily', 'lineHeight',
  'textAlign', 'whiteSpace', 'overflow', 'overflowY', 'gap', 'justifyContent', 'alignItems', 'cursor'
];
const SELECTORS = ['.fh-select', '.fh-select__trigger', '.fh-select__menu', '.fh-select__option', '.fh-select__option[aria-selected="true"]'];
const COMBOBOX_SELECTORS = ['.fh-combobox', '.fh-combobox__control', '.fh-combobox__input', '.fh-combobox__menu', '.fh-combobox__option', '.fh-combobox__option[aria-selected="true"]'];
// 这里必须加载真实构建产物，不允许空页面/旧脚本 404 被当成有效基线。
const PAGES = ['widget-card.html', 'widget-detail.html', 'widget-editor.html'];
const WIDTHS = [1400, 600, 380];
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json' };

function server() {
  const instance = createServer(async (request, response) => {
    const name = decodeURIComponent(new URL(request.url, 'http://x').pathname).replace(/^\/+/, '') || 'machines.html';
    const generated = /^(?:react\/widget-editor|widget\/(?:card|detail))\.(?:js|css)$/.test(name);
    const common = name.startsWith('_common/');
    const base = common ? resolve(here, '../../common/ui') : generated ? buildUi : ui;
    const path = resolve(base, common ? name.slice('_common/'.length) : name);
    if (!path.startsWith(base + '/') || !existsSync(path)) { response.writeHead(404).end(); return; }
    const source = `http://127.0.0.1:${instance.address().port}`;
    response.writeHead(200, { 'content-type': TYPES[extname(name)] || 'application/octet-stream', 'cache-control': 'no-store',
      // Standalone fixtures need same-origin JSON; script restrictions match the desktop.
      'content-security-policy': `default-src 'none'; script-src ${source}; style-src ${source} 'unsafe-inline'; img-src ${source} data:; font-src ${source}; connect-src ${source}; base-uri 'none'; form-action 'none'` });
    const raw = await readFile(path, 'utf8');
    response.end(extname(name) === '.html' ? inlineCommonHtml(raw, {scriptPrefix:'_common'}) : raw);
  });
  return new Promise(resolve => instance.listen(0, '127.0.0.1', () => resolve(instance)));
}

async function chrome() {
  const candidates = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
  const executable = candidates.find(candidate => existsSync(candidate));
  if (!executable) return null;
  const profile = await mkdtemp(join(tmpdir(), 'flowhub-fingerprint-'));
  const browserArgs = [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--disable-gpu',
  ];
  // This isolated fixture browser does not use stored credentials.
  if (process.platform === 'darwin') browserArgs.push('--use-mock-keychain');
  const child = spawn(executable, [...browserArgs, 'about:blank'], { stdio: 'ignore' });
  for (let attempt = 0; attempt < 300 && !existsSync(join(profile, 'DevToolsActivePort')); attempt += 1) await new Promise(resolve => setTimeout(resolve, 100));
  if (!existsSync(join(profile, 'DevToolsActivePort'))) { child.kill('SIGKILL'); throw new Error('Chrome 未能启动'); }
  const [port] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n');
  let target = null;
  for (let attempt = 0; attempt < 60 && !target; attempt += 1) {
    const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(response => response.json()).catch(() => []);
    target = targets.find(entry => entry.type === 'page' && entry.webSocketDebuggerUrl) || null;
    if (!target) await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!target) { child.kill('SIGKILL'); throw new Error('没有找到页面调试目标'); }
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('CDP 连接失败')), { once: true });
  });
  const pending = new Map();
  const events = [];
  const errors = [];
  let nextId = 1;
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    if (message.id && pending.has(message.id)) { pending.get(message.id)(message.result); pending.delete(message.id); return; }
    events.push(message.method);
  });
  const send = (method, params = {}) => {
    const id = nextId++;
    socket.send(JSON.stringify({ id, method, params }));
    return new Promise(resolve => pending.set(id, resolve));
  };
  return {
    send,
    async load(url) {
      events.length = 0;
      errors.length = 0;
      await send('Page.navigate', { url });
      for (let attempt = 0; attempt < 100 && !events.includes('Page.loadEventFired'); attempt += 1) await new Promise(resolve => setTimeout(resolve, 50));
      // React and the preview JSON initialize asynchronously; do not measure a blank frame.
      for (let attempt = 0; attempt < 100; attempt++) {
        const ready = await send('Runtime.evaluate', {expression: '!!document.querySelector("#widget-root > *, #root .fh-select, #root .fh-combobox")', returnByValue:true});
        if (ready.result?.value) {
          await send('Runtime.evaluate', {expression:'document.fonts.ready',awaitPromise:true});
          return;
        }
        if (errors.length) throw Error(`${url}: ${errors.join('; ')}`);
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      throw Error(`${url}: React 初始化超时 ${errors.join('; ')}`);
    },
    async close() {
      socket.close();
      child.kill('SIGKILL');
      await new Promise(resolve => { if (child.exitCode !== null) resolve(); else { child.once('exit', resolve); setTimeout(resolve, 2000); } });
      for (let attempt = 0; attempt < 5; attempt += 1) {
        try { await rm(profile, { recursive: true, force: true }); break; } catch { await new Promise(resolve => setTimeout(resolve, 200)); }
      }
    }
  };
}

const EXPRESSION = `(async () => {
  // Measure declared end states rather than a scheduler-dependent animation frame.
  const stable = document.createElement('style');
  stable.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
  document.head.append(stable);
  const properties = ${JSON.stringify(PROPERTIES)};
  const capture = (element, pseudo) => {
    if (!element) return null;
    const style = getComputedStyle(element, pseudo || undefined);
    return Object.fromEntries(properties.map(property => [property, style[property]]));
  };
  const out = {};
  const all = [...document.querySelectorAll('.fh-select, .fh-combobox')];
  // 只量当前可见的下拉：隐藏面板/未打开的 dialog 里 rect 为 0，量不到真实样式。
  const shells = all.filter(shell => shell.getBoundingClientRect().width > 0);
  out.__selects = all.length;
  out.__visibleSelects = shells.length;
  const scope = shells[0] || null;
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const trigger = scope?.querySelector('.fh-select__trigger, .fh-combobox__toggle');
  if (trigger) { trigger.click(); await frame(); }
  // The fingerprint records the menu without a keyboard focus ring.
  const active = document.activeElement;
  if (active?.matches('.fh-select__menu:focus-visible')) active.blur();
  const selectors = scope?.classList.contains('fh-combobox') ? ${JSON.stringify(COMBOBOX_SELECTORS)} : ${JSON.stringify(SELECTORS)};
  for (const selector of selectors) {
    const element = scope?.matches(selector) ? scope : scope?.querySelector(selector);
    out[selector] = capture(element, null);
  }
  if (trigger) {
    out.__menuOpen = !!scope.querySelector('[role="listbox"]');
    if (!out.__menuOpen) throw Error('React 下拉未能打开');
    trigger.click(); await frame();
  }
  if (!document.querySelector('#widget-root > *, #root > *')) throw Error('Widget 未渲染，不能用空页面通过检查');
  if (location.pathname.includes('detail')) {
    for (let attempt=0; attempt<40 && document.querySelectorAll('.history-detail-charts .fh-history-chart svg').length<6; attempt++) await frame();
    const cards=[...document.querySelectorAll('.history-detail-charts .chart-card')];
    if(cards.length!==6 || cards.some(card=>!card.querySelector('.fh-history-chart svg'))) throw Error('六项曲线应在同一视图加载');
    if(new Set(cards.map(card=>Math.round(card.getBoundingClientRect().left))).size !== (innerWidth<=560?1:2)) throw Error('历史曲线列数不符合窗口宽度');
    if(!document.querySelector('.history-range input:checked')) throw Error('时间范围应保留当前选项');
  }
  if (location.pathname.includes('editor') && !trigger) throw Error('Widget 缺少 React 下拉');
  if (document.documentElement.scrollWidth > innerWidth + 1) throw Error('Widget 页面横向溢出');
  stable.remove();
  return out;
})()`;

const INTERACTIONS = `(async () => {
  const tick = () => new Promise(resolve => setTimeout(resolve, 30));
  const check = (condition, message) => { if (!condition) throw Error(message); };
  const waitFor = async (condition, message) => {
    const deadline = performance.now() + 3000;
    while (!condition()) {
      check(performance.now() < deadline, message);
      await tick();
    }
  };
  const init = context => window.postMessage({type:'flowhub:widget-init',token:null,context}, '*');
  if (location.pathname.includes('editor')) {
    init({config:{row:'ssh-one',metrics:['cpu']},snapshot:{rows:[
      {id:'ssh-one',name:'同名机器',source:'SSH',status:'unknown'},
      {id:'netdata-one',name:'同名机器',source:'Netdata',status:'error'},
      {id:'ssh-two',name:'mac-mini',source:'SSH',status:'healthy'}
    ]}}); await tick();
    await waitFor(() => document.querySelector('.machine-selection strong')?.textContent === '同名机器', '目标选择器未完成初始化');
    const input = document.querySelector('#machine-row');
    const query = async value => {
      input.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);
      input.dispatchEvent(new Event('input',{bubbles:true})); await tick();
    };
    const key = async value => { input.dispatchEvent(new KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true})); await tick(); };
    await query('采集失败');
    await waitFor(() => document.querySelectorAll('[role="option"]').length === 1, '应按采集状态过滤机器');
    check(document.querySelector('[role="option"]').textContent.includes('Netdata'), '同名机器应按来源区分');
    check(window.FlowHubWidget.validate().row === 'ssh-one', '输入检索不应修改已选机器');
    await key('Enter');
    check(window.FlowHubWidget.validate().row === 'netdata-one', '回车应保存正确的机器 ID');
    await query('MAC-MINI');
    check(document.querySelectorAll('[role="option"]').length === 1, '机器名称搜索应忽略大小写');
    await key('Escape');
    check(window.FlowHubWidget.validate().row === 'netdata-one', '取消检索应保留原选择');
    await query('不存在的机器');
    check(document.querySelector('.fh-combobox__menu').textContent.includes('没有匹配的机器'), '无匹配机器应显示提示');
    await key('Enter');
    check(window.FlowHubWidget.validate().row === 'netdata-one', '不能将检索文字保存成机器 ID');
    await key('Escape');
    await query('SSH');
    window.dispatchEvent(new Event('blur')); await tick();
    check(!document.querySelector('.fh-combobox__menu'), '窗口失焦后搜索选项不能残留');
    check(window.FlowHubWidget.validate().row === 'netdata-one', '失焦关闭不能改变已选机器');
    await query('SSH');
    const owner = input.closest('.fh-combobox');
    owner.style.display = 'none'; await tick();
    check(!document.querySelector('.fh-combobox__menu'), '所属控件隐藏时搜索选项应关闭');
    owner.style.display = ''; await tick();
    check(!document.querySelector('.fh-combobox__menu'), '所属控件重新显示时不能自动复活旧选项');
    const click = async title => {
      const button = [...document.querySelectorAll('button')].find(node =>
        node.textContent.trim() === title || node.getAttribute('aria-label') === title);
      check(button, '找不到编辑操作 ' + title);
      button.click(); await tick();
    };
    await click('全部');
    check(window.FlowHubWidget.validate().metrics.length === 8, '全部预设应包含八项指标');
    const tabs = [...document.querySelectorAll('.option-layout [role="tab"]')];
    check(tabs.length === 2 && tabs[1].textContent === '调整顺序' && tabs[1].offsetWidth > 60, '调整顺序必须是独立可见的标签页');
    check(getComputedStyle(document.querySelector('.fh-combobox__control > svg')).visibility === 'hidden', '选中时国旗不能与搜索图标叠加');
    await click('调整顺序');
    check(tabs[1].getAttribute('aria-selected') === 'true' && !!document.querySelector('.order-row'), '切换后应进入排序模式');
    await click('上移内存'); await click('上移负载');
    const saved = window.FlowHubWidget.validate();
    check(saved.displayOrder[0] === 'memory' && saved.displayOrder[3] === 'load', '两组顺序应独立保存');
    await click('修改前');
    check(document.querySelector('.trend .unit')?.textContent === 'CPU', '修改前应显示初始配置');
    init({ config: saved, snapshot: { rows: [{id:'netdata-one',name:'同名机器',source:'Netdata'}] } });
    await tick();
    check(document.querySelector('.trend .unit')?.textContent === '内存', '重新打开后趋势顺序丢失');
    check(document.querySelector('.ordered-metrics [data-metric]')?.dataset.metric === 'load', '重新打开后信息顺序丢失');
    await click('恢复默认');
    check(!window.FlowHubWidget.validate().displayOrder, '恢复默认应清除自定义排序');
  }
  if (location.pathname.includes('card')) {
    const card = document.querySelector('.card');
    const pending = [];
    window.FlowHubWidget.invoke = params => new Promise(resolve => pending.push({params,resolve}));
    const snapshot = {rows:[{id:'a',name:'A',status:'healthy',values:{cpu:25}}]};
    init({config:{view:'widget',row:'a'},title:'自定义标题',snapshot}); await tick();
    check(document.querySelector('.card') === card, '重复初始化不能重复创建 React root');
    check(document.querySelector('h2')?.textContent.includes('自定义标题'), '宿主标题必须保留');
    check(document.querySelectorAll('.trend svg').length === 3, '兼容旧 widget 视图');
    await waitFor(() => pending.length === 3, '每个趋势应读取一次历史');
    for (const {params, resolve} of pending) {
      check(params.row === 'a' && params.seconds === 3600 && params.action === 'history', '历史目标或范围错误');
      resolve({data:[[1,2],[2,3],[3,null],[4,2],[5,5]]});
    }
    await waitFor(() => document.querySelectorAll('.trend svg g').length === 6, '缺失样本必须断开折线');
    init({config:{row:'a'},snapshot}); await tick();
    check(pending.length === 3, '快照刷新不应重复读取历史');
    const color = selector => getComputedStyle(document.querySelector(selector)).color;
    for (const [cpu,memory,disk,levels] of [
      [79,80,95,'normal,warning,critical'], [null,94,100,'missing,warning,critical']
    ]) {
      init({config:{row:'a'},snapshot:{rows:[{id:'a',name:'A',status:'healthy',values:{cpu,memory,disk}}]}});
      await waitFor(() => [...document.querySelectorAll('.trend')].map(node => node.dataset.level).join() === levels,
        '占用等级应区分无数据、正常、80% 预警和 95% 告警');
      check(new Set([...document.querySelectorAll('.trend strong')].map(node => getComputedStyle(node).color)).size === 3,
        '指标数值应按等级分色');
      check(color('.trend[data-level=warning] strong') === color('.trend[data-level=warning]') &&
        color('.trend[data-level=critical] strong') === color('.trend[data-level=critical]'), '高占用的折线与读数颜色应一致');
    }
    for (const [traffic,label] of [
      [{source:'localSsh',mode:'usage',partial:true,used:540123828605,total:536870912000},'已采集 503.03/500 GiB'],
      [{remaining:499.92*1073741824,total:500*1073741824},'剩余 499.92/500 GiB'],
      [{error:'zgoCloud 认证已过期，请重新从浏览器复制 Cookie 和 XSRF Token'},'流量需认证']
    ]) {
      init({config:{row:'a',metrics:['traffic']},snapshot:{rows:[{id:'a',name:'zogcloud',status:'healthy',traffic:{...traffic,at:new Date().toISOString()}}]}});
      await waitFor(() => document.querySelector('.traffic-metric')?.textContent.trim() === label, '流量类型与数值必须在卡片上明确显示：'+label);
      if (label === '流量需认证') {
        check(document.querySelector('button.traffic-auth')?.getAttribute('aria-label')?.includes('打开 ZgoCloud 控制面板'),
          '认证提示应能打开 ZgoCloud 控制面板');
      }
    }
    init({config:{row:'removed'},snapshot}); await tick();
    check(document.body.textContent.includes('目标已移除'), '已删除目标不能回退显示另一机器');
  }
  if (location.pathname.includes('detail')) {
    const calls = [];
    window.FlowHubWidget.invoke = params => new Promise((resolve,reject) => calls.push({params,resolve,reject}));
    // React schedules render/effects asynchronously; a fixed 30 ms is not a completion signal on CI.
    init({config:{row:'first'},preview:false});
    await waitFor(() => calls.length === 7, '应读取机器信息和六项历史指标');
    init({config:{row:'second'},preview:false});
    await waitFor(() => calls.length === 14, '目标更新应重新读取机器信息和历史');
    const end=Math.floor(Date.now()/1000);
    const samples=[[end-180,80],[end-120,null],[end-60,84],[end,83]];
    calls.slice(7).filter(call=>call.params.action==='history').forEach((call,index) => index === 0
      ? call.reject(Error('mock failed')) : call.resolve({data:samples,unit:call.params.metric==='rx'||call.params.metric==='tx'?'KB/s':'%'}));
    calls.slice(7).find(call=>call.params.action==='detail').resolve({machineId:'actual-host',address:'2001:db8::1234',port:2222,row:{id:'second',name:'Second',source:'SSH',status:'error',statusLabel:'采集失败',error:'<script>untrusted error</script>',at:1700000000000},
      collection:{lastAttemptAt:1700000000000,lastSuccessAt:1700000000000}});
    await waitFor(() => [...document.querySelectorAll('[role="alert"]')].some(item=>item.textContent.includes('mock failed')), '错误必须可见，不能丢弃其它成功曲线');
    check(document.querySelector('header code')?.textContent==='2001:db8::1234', '详情应显示连接 IP');
    check(document.querySelector('header [role="alert"]')?.textContent.includes('<script>untrusted error</script>')&&!document.querySelector('header script'), '采集错误应作为文本展示');
    const editLink=document.querySelector('header a');
    check(editLink?.textContent==='编辑机器'&&editLink.getAttribute('href').includes('row=actual-host&machineTab=connection'), '编辑入口必须使用真实机器 ID 和连接页签');
    const panel = document.querySelector('.history-detail-charts');
    const charts = () => panel.querySelectorAll('.chart-card .fh-history-chart svg');
    check(charts().length === 5, '单项读取失败时仍应显示其余五项曲线');
    check(!document.querySelector('.collection-details') && document.querySelectorAll('.machine-detail-meta time').length===1,
      '尝试和成功时间相同，只显示一个时间');
    calls.slice(0,7).forEach(call=>call.resolve(call.params.action==='detail'?{machineId:'wrong-host',address:'wrong-address',row:{id:'first'}}:{data:[[end,99]],unit:'%'})); await tick();
    check(document.querySelector('header code')?.textContent==='2001:db8::1234'&&!editLink.href.includes('wrong-host'), '过期机器信息不得替换当前地址或编辑目标');
    check(!panel.textContent.includes('99.00'), '过期请求不得覆盖当前指标');
    const chart = charts()[0];
    const bounds = chart.getBoundingClientRect();
    chart.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: bounds.left + bounds.width * .5, clientY: bounds.top + bounds.height * .5 })); await tick();
    check(!!panel.querySelector('.fh-history-chart__readout time') && !!panel.querySelector('.fh-history-chart__cursor line'), '曲线应显示十字线与时间数值');
    const zoomButton=chart.closest('.chart-card').querySelector('button');
    zoomButton.focus();zoomButton.click();await tick();
    const dialog = document.querySelector('dialog[open]');
    check(dialog && dialog.getBoundingClientRect().width > 0, '放大弹窗应显示');
    check(getComputedStyle(dialog).position === 'fixed', '公共弹窗必须有构建后的定位样式');
    check(dialog.getBoundingClientRect().right <= innerWidth + 1, '放大弹窗不能越界');
    check(!dialog.querySelector('[aria-haspopup="dialog"]'), '放大的曲线不能重复放大');
    check(dialog.querySelectorAll('.chart-summary b').length === 3 && dialog.querySelector('.chart-summary').textContent.includes('82.33'), '放大后应展示有效采样的最低、平均和最高值，空档不算零');
    dialog.querySelector('button[aria-label="关闭"]')?.click(); await tick();
    check(!document.querySelector('dialog[open]'), '关闭弹窗');
    check(document.activeElement === zoomButton, '关闭后应恢复放大按钮焦点');
    const week=document.querySelector('.history-range input[value="604800"]');
    week.click();
    await waitFor(()=>calls.length===20,'切换时间范围应刷新六项指标');
    check(week.checked && calls.slice(14).every(call=>call.params.seconds===604800),'六项指标应共用七天范围');
    for (const call of calls.slice(14)) call.resolve({data:samples,unit:'%'});
    await waitFor(()=>charts().length===6,'时间范围切换后六项曲线应显示在同一视图');
    check(Number.parseFloat(panel.querySelector('[data-metric=memory] .fh-history-chart__grid text').textContent)>0,'内存轴应随读数范围缩放');
    init({config:{row:'failed-only'},preview:false});
    await waitFor(()=>calls.length===27,'新目标应读取详情和历史');
    for(const call of calls.slice(20))call.resolve(call.params.action==='detail'
      ? {machineId:'actual-host',address:'203.0.113.10',row:{id:'failed-only',status:'error'},collection:{lastAttemptAt:1700000000000,lastSuccessAt:1699900000000}}
      : {data:[[end-60,null],[end,null]],attempts:94,successfulAttempts:0,validSamples:0});
    await waitFor(()=>document.querySelector('.chart-empty')?.textContent.includes('94 次采集均失败'),'失败采集不能显示为没有采集记录');
    const collection=document.querySelector('.collection-details');
    check(collection && !collection.open && document.querySelector('.machine-detail-meta').textContent.includes('最近成功'),'详情应区分成功和尝试时间');
    collection.querySelector('summary').click();
    check(collection.open && collection.textContent.includes('最近尝试') && !collection.textContent.includes('最近成功'),'展开后只显示最近尝试');
  }
  return true;
})()`;

async function main() {
  execFileSync('pnpm', ['run', 'build:react'], { cwd: resolve(here, '..'), stdio: 'inherit' });
  const instance = await server();
  const port = instance.address().port;
  let client;
  try { client = await chrome(); }
  catch (error) { instance.close(); throw error; }
  if (!client) {
    console.log('跳过下拉指纹：没有找到 Chrome（可用 CHROME_PATH 指定）');
    instance.close();
    return;
  }
  const fingerprint = {};
  try {
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    for (const theme of ['dark', 'light']) for (const page of PAGES) {
      const key = `${theme}/${page}`;
      fingerprint[key] = {};
      for (const width of WIDTHS) {
        await client.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
        await client.load(`http://127.0.0.1:${port}/${page}`);
        await client.send('Runtime.evaluate', { expression: `window.FlowHubTheme.set('${theme}')` });
        const { result, exceptionDetails } = await client.send('Runtime.evaluate', { expression: EXPRESSION, returnByValue: true, awaitPromise: true });
        if (exceptionDetails) throw new Error(`${page} @${width}: ${exceptionDetails.exception?.description || exceptionDetails.text}`);
        fingerprint[key][width] = result.value;
        if (width === 380 && process.argv.includes('--screenshots')) {
          const folder = await mkdtemp(join(tmpdir(), 'flowhub-widget-review-'));
          const shot = await client.send('Page.captureScreenshot', { format: 'png' });
          const target = join(folder, page.replace('.html', '.png'));
          await writeFile(target, Buffer.from(shot.data, 'base64'));
          console.log(`Screenshot: ${target}`);
        }
        const interaction = await client.send('Runtime.evaluate', {expression:INTERACTIONS,returnByValue:true,awaitPromise:true});
        if (interaction.exceptionDetails) throw Error(`${page} @${width}: ${interaction.exceptionDetails.exception?.description || interaction.exceptionDetails.text}`);
      }
    }
    for (const theme of ['light','dark']) for (const [width,height] of [[160,140],[218,128],[220,130],[184,184],[240,218],[320,184]]) {
      await client.send('Emulation.setDeviceMetricsOverride', {width,height,deviceScaleFactor:1,mobile:false});
      await client.load(`http://127.0.0.1:${port}/widget-card.html`);
      const compact = await client.send('Runtime.evaluate', {awaitPromise:true,returnByValue:true,expression:`(async () => {
        window.FlowHubTheme.set('${theme}');
        window.postMessage({type:'flowhub:widget-init',token:null,context:{
          title:'tencent-sh',config:{row:'a',metrics:['cpu','memory','disk','traffic','tx','rx','load','uptime']},
          snapshot:{rows:[{id:'a',status:'healthy',expiresAt:Date.now()+354*86400000+8*3600000,
            traffic:{remaining:247.66e9,total:300e9,divisor:1e9,at:new Date().toISOString()},
            values:{cpu:3,memory:33,disk:34,tx:106,rx:107.3,load:0.1,uptime:86400*25}}]}
        }}, '*');
        await new Promise(resolve=>setTimeout(resolve,80));
        const body=document.querySelector('.card-body');
        const footer=document.querySelector('.ordered-metrics');
        const rates=footer.querySelector('[data-metric=rx]'),countdown=footer.querySelector('.expiry');
        const ink = query => getComputedStyle(footer.querySelector(query)).color;
        if(new Set(['[data-metric=rx]', '[data-metric=tx]', '.traffic-metric b', '[data-metric=load]', '.metric-label'].map(ink)).size !== 5)throw Error('下载、上传、流量、普通读数和标签应分色');
        if(!footer.querySelector('[data-metric=uptime]')?.textContent.includes('运行') || !countdown)throw Error('底部内容缺失');
        if(getComputedStyle(rates).fontFamily!==getComputedStyle(countdown).fontFamily || getComputedStyle(rates).fontSize!==getComputedStyle(countdown).fontSize)throw Error('网速和其他元数据字体不统一');
        const traffic=document.querySelector('.traffic-metric b');
        // The muted label and the value may produce separate inline fragments on one line.
        const fragments = [...traffic.getClientRects()];
        if(traffic.textContent!=='剩余 247.66/300 GB'||!fragments.length||fragments.some(rect=>Math.abs(rect.top-fragments[0].top)>1))throw Error('流量含义、数值或单位错误，或被拆行');
        if(rates.getBoundingClientRect().top<traffic.getBoundingClientRect().bottom)throw Error('网速未放到用量下一行');
        for(const node of document.querySelectorAll('.metric-pair,.traffic-metric,[data-metric],.trend')){
          const rect=node.getBoundingClientRect();if(rect.left<0||rect.right>innerWidth||node.scrollWidth>node.clientWidth+1)throw Error('指标横向溢出 '+node.textContent);
        }
        if(body.scrollHeight>body.clientHeight+1 || footer.getBoundingClientRect().bottom>innerHeight-3)throw Error('小卡片内容被裁切');
        if(document.querySelectorAll('.trend').length!==3 || document.querySelector('.trend svg').getBoundingClientRect().height<10)throw Error('趋势图被过度压缩');
        return true;
      })()`});
      if(compact.exceptionDetails)throw Error(`${theme} ${width}×${height}: ${compact.exceptionDetails.exception?.description}`);
      for (const [tx,rx,uptime] of [[85.4,17.4,20.3],[12.7,17.5,395.1]]) {
        const merged=await client.send('Runtime.evaluate',{awaitPromise:true,returnByValue:true,expression:`(async()=>{
          window.postMessage({type:'flowhub:widget-init',token:null,context:{title:'compact',config:{row:'a',showExpiry:false,metrics:['cpu','memory','disk','tx','rx','load','uptime']},snapshot:{rows:[{id:'a',status:'healthy',values:{cpu:10,memory:76,disk:92,tx:${tx},rx:${rx},load:1.5,uptime:${uptime}*86400}}]}}},'*');
          await new Promise(resolve=>setTimeout(resolve,80));
          const meta=document.querySelector('.ordered-metrics');
          if(meta.children.length!==2||meta.querySelectorAll('[data-metric]').length!==4)throw Error('精简指标没有两两排列');
          for(const node of meta.querySelectorAll('span')){const rect=node.getBoundingClientRect();if(rect.left<0||rect.right>innerWidth)throw Error('精简指标横向溢出');}
          const body=document.querySelector('.card-body');if(body.scrollHeight>body.clientHeight+1)throw Error('精简卡片内容被裁切');
          return true;
        })()`});
        if(merged.exceptionDetails)throw Error(`${theme} ${width}×${height} merged: ${merged.exceptionDetails.exception?.description}`);
      }
    }
    await client.send('Emulation.setDeviceMetricsOverride',{width:320,height:184,deviceScaleFactor:1,mobile:false});
    const counts=await client.send('Runtime.evaluate',{awaitPromise:true,returnByValue:true,expression:`(async()=>{
      for(const enabled of [[0,1],[0,2],[0,3],[1,2],[1,3],[2,3],[0,1,2],[0,1,3],[0,2,3],[1,2,3]]){
        const metrics=['cpu','memory','disk',...(enabled.includes(0)?['traffic']:[]),...(enabled.includes(1)?['tx','rx']:[]),...(enabled.includes(2)?['load','uptime']:[])];
        window.postMessage({type:'flowhub:widget-init',token:null,context:{title:'counts',config:{row:'a',metrics,showExpiry:enabled.includes(3)},snapshot:{rows:[{id:'a',status:'healthy',expiresAt:Date.now()+336*86400000,traffic:{remaining:247.66e9,total:300e9,divisor:1e9,at:new Date().toISOString()},values:{cpu:10,memory:76,disk:92,tx:85.4,rx:17.4,load:1.5,uptime:20.3*86400}}]}}},'*');
        await new Promise(resolve=>setTimeout(resolve,80));
        const expected=['traffic','load','rx','tx','uptime','expiry'].filter(key=>metrics.includes(key)||(key==='expiry'&&enabled.includes(3)));
        const items=[...document.querySelectorAll('.metric-pair [data-metric]')];
        if(items.map(item=>item.dataset.metric).join()!==expected.join())throw Error('展示项顺序错误: '+enabled);
        for(let i=1;i<items.length;i+=2){
          const left=items[i-1].getBoundingClientRect(),right=items[i].getBoundingClientRect();
          if(Math.abs(left.top-right.top)>1||left.right>right.left)throw Error('同排指标未对齐: '+enabled);
        }
      }
      return true;
    })()`});
    if(counts.exceptionDetails)throw Error(counts.exceptionDetails.exception?.description);
    console.log('PASS: 六档尺寸深浅主题完整展示，趋势、信息分组与排序一致');
  } finally {
    await client.close();
    instance.close();
  }

  if (write) {
    await mkdir(resolve(here, '..', 'tests', 'fixtures'), { recursive: true });
    await writeFile(baselinePath, `${JSON.stringify(fingerprint, null, 2)}\n`);
    console.log(`基线已写入 ${baselinePath.replace(resolve(here, '..') + '/', '')}`);
    return;
  }

  const baseline = JSON.parse(await readFile(baselinePath, 'utf8'));
  const problems = [];
  for (const page of Object.keys(baseline)) {
    for (const width of Object.keys(baseline[page])) {
      const before = baseline[page][width];
      const after = fingerprint[page]?.[width];
      if (!after) { problems.push(`${page} @${width}px 没有取到指纹`); continue; }
      for (const selector of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (selector.startsWith('__')) {
          if (String(before[selector]) !== String(after[selector])) problems.push(`${page} @${width}px ${selector}: ${before[selector]} → ${after[selector]}`);
          continue;
        }
        const left = before[selector];
        const right = after[selector];
        if (!left || !right) { if (!!left !== !!right) problems.push(`${page} @${width}px ${selector}: 存在性变化`); continue; }
        for (const property of Object.keys(left)) {
          if (String(left[property]) !== String(right[property])) {
            problems.push(`${page} @${width}px ${selector} ${property}: ${left[property]} → ${right[property]}`);
          }
        }
      }
    }
  }
  if (problems.length) {
    console.log(`${problems.length} 处下拉样式与基线不一致：\n- ${problems.slice(0, 25).join('\n- ')}${problems.length > 25 ? `\n…还有 ${problems.length - 25} 处` : ''}`);
    process.exitCode = 1;
    return;
  }
  const selects = Object.values(fingerprint).reduce((sum, page) => sum + Math.max(...Object.values(page).map(entry => entry.__selects || 0)), 0);
  console.log(`PASS: ${PAGES.length} 个页面 × ${WIDTHS.length} 档宽度的自绘下拉计算样式与基线逐项一致（每页最多 ${selects} 个下拉）`);
}

main().catch(error => { console.error(`下拉指纹失败：${error.message}`); process.exitCode = 1; });
