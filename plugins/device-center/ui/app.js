(() => {
'use strict';
const node=document.getElementById('app');
const surface=document.body.dataset.surface||'main';
const isWidget=surface!=='main';
const hostWindow=window.parent!==window;
const widgetParams=new URLSearchParams(location.hash.slice(1));
const widgetToken=widgetParams.get('flowhubWidgetToken');
const preview=!hostWindow||(isWidget&&!widgetToken)||new URLSearchParams(location.search).has('preview');
if(new URLSearchParams(location.search).has('embedded'))document.body.classList.add('embedded');
const p=new URLSearchParams(location.search);
let loading=false,done=false,widgetContext={},widgetReady=false,widgetActive=widgetParams.get('flowhubWidgetActive')!=='0';
const pending=new Map();
let poll=null,modePoll=null,modeRetry=null,modePending=false,modeReading=null;
let widgetCategory='overview';
const widgetScroll={};
const layouts={auto:'自动',horizontal:'横排',vertical:'纵排'};
const normalizeLayout=value=>typeof value==='string'&&Object.hasOwn(layouts,value)?value:'auto';
const wideCard=window.matchMedia?.('(min-width: 480px)');
function deviceAxis(config){
  const layout=normalizeLayout(config?.deviceLayout);
  return layout==='horizontal'||(layout==='auto'&&wideCard?.matches)?'x':'y';
}
let savingLayout=false,layoutError='';
function layoutControl(quick){
  const selected=normalizeLayout(widgetContext.config?.deviceLayout);
  const options=Object.entries(layouts).map(([value,label])=>
    `<label><input type="radio" name="deviceLayout" value="${value}" ${selected===value?'checked':''}><span>${label}</span></label>`
  ).join('');
  return `<fieldset ${quick?'data-fh-card-control ':''}class="device-layout${quick?' quick':''}" aria-label="设备排列" ${quick&&(!widgetContext.canSaveConfig||savingLayout||preview)?'disabled':''}>${options}</fieldset>`;
}
async function changeLayout(event){
  const deviceLayout=event.target.value;
  if(preview||!widgetContext.canSaveConfig||savingLayout||!Object.hasOwn(layouts,deviceLayout))return;
  if(drag)cancelPointer();
  const previous=widgetContext;
  savingLayout=true;layoutError='';
  event.currentTarget.disabled=true;
  try{
    const result=await request({action:'configureCard',patch:{deviceLayout}});
    if(!result?.saved)throw Error('设备排列未保存');
    // The host may already have sent a newer context while completing the write.
    if(previous===widgetContext)widgetContext={...previous,config:{...previous.config,deviceLayout}};
  }catch{
    // The host can echo an optimistic patch before reporting a failed write.
    if(widgetContext.config?.deviceLayout===deviceLayout){
      widgetContext={...widgetContext,config:{...widgetContext.config,deviceLayout:previous.config?.deviceLayout}};
    }
    layoutError='未能保存设备排列，请重试。';
  }finally{
    savingLayout=false;
    const restore=document.hasFocus?.()&&document.activeElement===document.body;
    redraw();
    if(restore)node.querySelector('[name=deviceLayout]:checked')?.focus({preventScroll:true});
  }
}
function rememberScroll(list){
  if(list?.dataset?.widgetListCategory)widgetScroll[list.dataset.widgetListCategory]={top:list.scrollTop,left:list.scrollLeft};
}
const orderTools=window.FlowHubDeviceOrder;
let orderDraft=null,orderSaving=false,orderError='',orderNotice='',drag=null,dragFrame=null;
const powerIntervals=[5,10,30,60];
const powerInterval=()=>powerIntervals.includes(Number(widgetContext?.config?.powerIntervalSeconds))?Number(widgetContext.config.powerIntervalSeconds):5;
const cardDefinitions={
  power:{label:'供电概览',description:'整机耗电与供电来源',icon:'power',visible:true},
  devices:{label:'设备列表',description:'连接记录与设备筛选',icon:'overview',visible:true},
  keyboard:{label:'K75 键位模式',description:'通过有线 USB 读取 Mac 或 Windows 键位',icon:'keyboard',visible:false}
};
function cards(config=widgetContext?.config){
  const saved=Array.isArray(config?.cards)?config.cards:[];
  const result=new Map();
  for(const card of saved){
    if(typeof card?.id==='string'&&Object.hasOwn(cardDefinitions,card.id)&&typeof card.visible==='boolean'&&!result.has(card.id))result.set(card.id,card.visible);
  }
  for(const [id,definition] of Object.entries(cardDefinitions))if(!result.has(id))result.set(id,definition.visible);
  return [...result].map(([id,visible])=>({id,visible}));
}
const paths={
  overview:'<rect x="3" y="3" width="18" height="15" rx="3"/><path d="M9 22h6m-3-4v4"/>',
  bluetooth:'<path d="m7 7 10 10-5 4V3l5 4L7 17"/>',
  usb:'<path d="M12 3v17m-4-14 4-3 4 3M7 12h5l5 5m-10-5v5m10 0h3v3h-3v-3M5 17h4v4H5v-4Z"/>',
  display:'<rect x="2.5" y="3.5" width="19" height="14" rx="2"/><path d="M8 21h8m-4-3v3"/>',
  power:'<path d="M13 2 4 13h7l-1 9 10-12h-7V2Z"/>',
  events:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.2-2l2-1-2-4-2 1a7 7 0 0 0-3-2l-.5-2h-4l-.5 2a7 7 0 0 0-3 2l-2-1-2 4 2 1a7 7 0 0 0 0 4l-2 1 2 4 2-1a7 7 0 0 0 3 2l.5 2h4l.5-2a7 7 0 0 0 3-2l2 1 2-4-2-1a7 7 0 0 0 .2-2Z"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.2"/><path d="m15 15 6 6"/>',
  dots:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  chevron:'<path d="m9 5 7 7-7 7"/>',
  warning:'<path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9v4m0 4v.01"/>',
  laptop:'<rect x="4" y="4" width="16" height="13" rx="2"/><path d="M2 20h20l-2-3H4l-2 3Z"/>',
  battery:'<rect x="2" y="7" width="18" height="10" rx="2"/><path d="M22 10v4"/>',
  refresh:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 9A7 7 0 0 1 18 7l2 5M4 12l2 5a7 7 0 0 0 12-2"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',
  close:'<path d="m5 5 14 14M19 5 5 19"/>',
  grip:'<circle cx="9" cy="5" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="19" r="1"/>',
  keyboard:'<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h1m4 0h1m4 0h1M6 13h1m4 0h1m4 0h1m-8 3h6"/>',
  headset:'<path d="M4 13v-2a8 8 0 0 1 16 0v2M4 13h4v7H6a2 2 0 0 1-2-2v-5Zm16 0h-4v7h2a2 2 0 0 0 2-2v-5Z"/>',
  device:'<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>'
};
const svg=(name,cls='')=>`<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${paths[name]||paths.device}</svg>`;
const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const label={overview:'概览',bluetooth:'蓝牙设备',usb:'USB 与移动设备',display:'显示器',adb:'ADB',power:'供电',events:'历史事件',settings:'设置'};
const adbState=state=>({device:'已连接',unauthorized:'未授权',offline:'离线','no permissions':'权限不足',recovery:'Recovery',sideload:'Sideload',bootloader:'Bootloader',connecting:'连接中',authorizing:'授权中'})[state]||state||'状态未提供';
const adbTransport=transport=>({usb:'USB',tcp:'TCP/IP',wireless:'无线调试',emulator:'模拟器'})[transport]||'连接方式未提供';
const connectionLabel=connection=>({easytier:'EasyTier',tailscale:'Tailscale'})[connection.source]||adbTransport(connection.transport);
const demo={
  at:Date.now(),stale:false,
  devices:[
    {id:'a',name:'AirPods Pro 2',category:'bluetooth',kind:'headphones',detail:'音频设备',battery:'82%',status:'connected',badges:[['已连接','green']]},
    {id:'b',name:'Magic Mouse',category:'bluetooth',kind:'mouse',detail:'鼠标',battery:'67%',status:'connected',badges:[['已连接','green']]},
    {id:'c',name:'Keychron K3',category:'bluetooth',kind:'keyboard',detail:'键盘',battery:'100%',status:'connected',badges:[['已连接','green']]},
    {id:'d',name:'Pixel 9 Pro',category:'usb',kind:'phone',detail:'USB-C',status:'connected'},
    {id:'e',name:'iPhone 15',category:'usb',kind:'phone',detail:'USB',status:'connected'},
    {id:'f',name:'Samsung T7 SSD',category:'usb',kind:'drive',detail:'USB 3.2 Gen 2 · 10 Gbps',status:'connected',badges:[['USB 3.2 Gen 2','gray'],['10 Gbps','gray']]},
    {id:'g',name:'SD Card Reader',category:'usb',kind:'hub',detail:'USB',status:'connected',badges:[['已连接','green']]},
    {id:'h',name:'DELL U2723QE',category:'display',kind:'monitor',pixelResolution:'3840 × 2160',refreshRate:'60 Hz',detail:'3840 × 2160 · 60 Hz',status:'connected',role:'主显示器'},
    {id:'i',name:'LG UltraFine',category:'display',kind:'monitor',pixelResolution:'2560 × 1440',refreshRate:'60 Hz',detail:'2560 × 1440 · 60 Hz',status:'connected',role:'竖屏'}
  ],
  power:{adapterWatts:'96',inputWatts:56.8,systemWatts:25.4,batterySideWatts:31.4,externalConnected:true,source:'MacBook 供电状态',charging:true,cableLimitWatts:null,
    sampledAt:Date.now(),note:'系统报告的采样值；电池功率按电压×电流估算，并非线缆实测。'},
  events:[
    {at:Date.now()-380000,name:'连接 Pixel 9 Pro',category:'usb',action:'connected'},
    {at:Date.now()-840000,name:'外接显示器 DELL U2723QE 已接入',category:'display',action:'connected'},
    {at:Date.now()-1790000,name:'线缆能力无法识别',category:'power',action:'unknown'},
    {at:Date.now()-2400000,name:'Samsung T7 SSD 已连接',category:'usb',action:'connected'}
  ],previewAnomalies:1
};
let data=preview?structuredClone(demo):{at:0,stale:true,devices:[],events:[],power:{},error:null};
let artwork,artworkRequested=false;
function photo(d){
 const art=globalThis.FlowHubDeviceArt.resolve(d,artwork,data.catalog);
 return `<span class="device-photo"><img src="${art.src}" data-fallback="${art.fallback}" alt="${art.label}" loading="lazy"></span>`;
}
function displayType(d){return ({'built-in':'内置','external':'外接'})[d.displayConnection]||'类型未知';}
function displayBadge(d){return d.category==='display'?`<span class="display-connection">${displayType(d)}</span>`:'';}
function displaySpec(d){
  if(d.category!=='display'||!d.pixelResolution)return d.detail||'';
  const dimensions=String(d.pixelResolution).match(/^(\d+)\s*[×xX]\s*(\d+)$/);
  // Use exact pixel pairs, including portrait orientation; never classify the
  // Retina logical size or guess a class from just one dimension.
  const key=dimensions?dimensions.slice(1).map(Number).sort((a,b)=>b-a).join('x'):'';
  const names={'1280x720':'720P','1920x1080':'1080P','2560x1440':'2K',
    '3840x2160':'4K','4096x2160':'4K','5120x2880':'5K','6016x3384':'6K',
    '6144x3456':'6K','7680x4320':'8K'};
  return [names[key]||d.pixelResolution,d.refreshRate].filter(Boolean).join(' · ');
}
function battery(pct,threshold){
  const match=/^(\d+(?:\.\d+)?)%$/.exec(String(pct).trim());
  const level=match?Number(match[1]):NaN;
  if(!Number.isFinite(level)||level<0||level>100)return '';
  const low=threshold===undefined?level<=20:level<threshold;
  return `<span class="battery-reading${low?' low':''}" aria-label="${low&&threshold!==undefined?'低电量':'电量'} ${level}%"><span class="battery-val">${level}%</span><span class="battery-indicator${low?' low':''}" style="--battery-level:${level/100}" aria-hidden="true"></span></span>`;
}
function row(d,position,total,parent){
 const adb=d.adb,preferences=data.adbPreferences;
 const cached=adb&&(!data.adb?.at||data.adb.stale||data.adb.error||Date.now()-data.adb.at>30_000);
 const name=(adb&&(preferences?.aliases?.[d.id]||adb.legacyIds?.map(id=>preferences?.aliases?.[id]).find(Boolean)||adb.sharedAlias))||d.name;
 const connections=adb?.connections||[];
 const description=adb
   ?connections.length>1?[...new Set(connections.map(connectionLabel))].join(' / ')
     :[connections[0]?connectionLabel(connections[0]):adbTransport(adb.transport),adb.serial].join(' · ')
   :[displaySpec(d),parent?'经 '+(parent.usb?.manufacturer||parent.name):''].filter(Boolean).join(' · ')||'已连接';
 const state=adb?`<span class="device-adb-state" data-tone="${cached?'stale':adb.state==='device'?'connected':'disconnected'}">${cached?'上次 · ':''}${safe(adbState(adb.state))}</span>`:'';
 const reading=adb
   ?(!cached&&adb.state==='device'&&d.battery?battery(d.battery,preferences?.lowBatteryThreshold??30):'')||'<span class="battery-unknown">电量未知</span>'
   :d.battery?battery(d.battery):'';
 return `<div class="device-row" role="listitem" aria-posinset="${position}" aria-setsize="${total}" data-order-item="${safe(d.id)}">
   <button class="device-open" type="button" data-device="${safe(d.id)}">
     ${photo(d)}<span class="device-name-wrap">
       <span class="device-title"><span class="device-name" title="${safe(name)}">${safe(name)}${displayBadge(d)}</span>${state}</span>
       <span class="device-sub" title="${safe(description)}">${safe(description)}</span>
     </span>${reading}
   </button>
   <button class="device-order-handle" type="button" data-order-handle="${safe(d.id)}"
     aria-label="调整 ${safe(name)} 的顺序" aria-description="拖动排序，或沿排列方向按方向键移动，Home 和 End 移到首尾"
     title="拖动排序，或沿排列方向按方向键移动"${preview||orderSaving||orderDraft?' disabled':''}>${svg('grip')}</button>
 </div>`;
}
function powerValues(power){
  const number=value=>{const n=value===null||value===undefined||value===''?null:Number(value);return n!==null&&Number.isFinite(n)?n:null;};
  const watt=value=>{const n=number(value);return n!==null&&Number.isFinite(n)?`${Math.abs(n).toFixed(1)}W`:'未提供';};
  const battery=number(power.batterySideWatts);
  const batteryLabel=battery===null?'电池功率':battery>0?'电池充电':battery<0?'电池放电':'电池待机';
  return {input:watt(power.inputWatts),system:watt(power.systemWatts),battery:watt(power.batterySideWatts),batteryLabel};
}
function powerFlow(power){
  const reading=powerValues(power),battery=Number(power.batterySideWatts);
  const external=typeof power.externalConnected==='boolean'?power.externalConnected:['外接电源','AC Power','UPS'].includes(power.source)?true:['电池供电','Battery Power'].includes(power.source)?false:null;
  if(power.source==='UPS')return {source:'UPS',state:'UPS 供电',detail:''};
  if(external===false)return {source:'电池',state:'电池正在放电',detail:''};
  if(external===true){
    if(power.batteryPresent===false)return {source:'外接电源',state:'交流电供电，无内置电池',detail:''};
    if(power.batterySideWatts!=null&&Number.isFinite(battery)&&battery<0)return {source:'混合供电',state:`电池补充供电 ${reading.battery}（估算）`,detail:`电池 ${reading.battery}`};
    if(power.batterySideWatts!=null&&Number.isFinite(battery)&&battery>0)return {source:'外接电源',state:`电池充电 ${reading.battery}（估算）`,detail:`充电 ${reading.battery}`};
    return {source:'外接电源',state:power.charging===false?'电池未充电':power.charging===true?'电池充电功率未提供':'电池状态未提供',detail:power.charging===false?'未充电':''};
  }
  return {source:'未提供',state:power.powerSourceError||'供电状态未提供',detail:''};
}
function keyboardCandidates(){
  return data.devices.filter(d=>d.keyboardModeCandidate&&d.status==='connected');
}
function modeText(){
  const candidates=keyboardCandidates();
  if(candidates.length>1)return '有多把候选键盘';
  if(!candidates.length)return data.at?'未检测到有线 K75':'正在检测…';
  if(widgetContext.editorPreview)return '保存后读取';
  const reading=modeReading?.id===candidates[0].id?modeReading.value:null;
  if(reading?.status==='unavailable')return '无法读取';
  if(reading?.status!=='read')return '正在读取…';
  return reading.mode==='mac'?'Mac 模式':reading.mode==='windows'?'Windows 模式':'模式未知';
}
async function refreshKeyboardMode(followUp=false){
  if(done||preview||widgetContext.editorPreview||!widgetActive||document.hidden||modePending||!cards().some(card=>card.id==='keyboard'&&card.visible))return;
  const candidates=keyboardCandidates();
  if(candidates.length!==1){modeReading=null;return;}
  const {id}=candidates[0];
  modePending=true;
  let value;
  try{value=await rpc('keyboard_mode',{id});}
  catch{value={status:'unavailable'};}
  finally{modePending=false;}
  if(done||!widgetActive)return;
  modeReading={id,value};
  const mode=node.querySelector('#widgetKeyboardMode');
  if(mode){const text=modeText();if(text!==mode.textContent)mode.textContent=text;}
  if(followUp&&value?.status==='pending')modeRetry=setTimeout(()=>void refreshKeyboardMode(),400);
}
function updatePager(list){
  const pager=node.querySelector('.device-pager');
  if(!pager)return;
  const end=list.scrollWidth-list.clientWidth;
  pager.hidden=!horizontalList(list)||end<=1;
  pager.firstElementChild.disabled=list.scrollLeft<=1;
  pager.lastElementChild.disabled=list.scrollLeft>=end-1;
}
function bindPager(list){
  const pager=node.querySelector('.device-pager');
  if(!pager)return;
  pager.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button)return;
    const width=list.querySelector('.device-row')?.getBoundingClientRect().width;
    if(!width)return;
    const step=Math.max(1,Math.floor((list.clientWidth+1)/width));
    list.scrollLeft=(Math.round(list.scrollLeft/width)+Number(button.dataset.page)*step)*width;
  });
  list.addEventListener('scroll',()=>updatePager(list),{passive:true});
  updatePager(list);
}
function widgetView(){
  const config=widgetContext?.config||{};
  const devices=orderTools.sort(data.devices.filter(d=>d.category==='adb'||d.status==='connected'),orderDraft||data.widgetOrder?.ids||[]);
  const filtered=widgetCategory==='overview'?devices:devices.filter(d=>d.category===widgetCategory);
  const s=filtered,w=data.power||{};
  const title=String(config.title||widgetContext.title||'外设中心').slice(0,40),stale=widgetCategory==='adb'?(!data.adb?.at||data.adb.stale||Boolean(data.adb.error)):data.stale||Boolean(data.error),error=widgetCategory==='adb'?data.adb?.error:data.error;
  const status=!preview&&stale?`<p class="warning-message" role="status">${error?'设备读取失败：'+safe(error):'设备状态已过期'}，以下为上次采集结果。</p>`:'';
  const heading=(stale?'上次':'当前')+(filtered.some(d=>d.category==='adb')?'设备记录':'连接设备')+(widgetCategory==='overview'?'':` · ${label[widgetCategory]}`);
  const shown=` · ${filtered.length} 个`;
  const reading=powerValues(w),flow=powerFlow(w);
  const powerError=w.telemetryError?`<p class="warning-message" role="status">当前功率读取失败：${safe(w.telemetryError)}</p>`:'';
  const counts=[['全部',devices.length,'overview'],['蓝牙',devices.filter(d=>d.category==='bluetooth').length,'bluetooth'],['USB',devices.filter(d=>d.category==='usb').length,'usb'],['显示器',devices.filter(d=>d.category==='display').length,'display'],['ADB',devices.filter(d=>d.category==='adb').length,'adb']];
  const filters=counts.map(([title,value,key])=>`<button type="button" data-fh-card-control class="widget-metric" data-widget-category="${key}" aria-pressed="${widgetCategory===key}" aria-label="查看${title}设备">${svg(key)}<span>${safe(title)}</span><strong>${value}</strong></button>`).join('');
  const deviceById=new Map(devices.map(device=>[device.id,device]));
  const items=s.length?s.map((d,index)=>row(d,index+1,s.length,deviceById.get(d.usb?.parentId))).join(''):`<p class="empty">${widgetCategory==='overview'?'当前没有检测到已连接设备':'当前分类没有检测到已连接设备'}</p>`;
  const issue=orderError||data.widgetOrder?.error;
  const orderStatus=issue?`<div class="widget-order-error" role="alert">${safe(issue)}${orderDraft&&!orderSaving?'<div><button id="widgetOrderRetry" type="button">重试保存</button><button id="widgetOrderDiscard" type="button">撤销排序</button></div>':''}</div>`:'';
  const pager=`<span class="device-pager" hidden>
    <button type="button" data-page="-1" aria-label="上一组设备">${svg('chevron')}</button>
    <button type="button" data-page="1" aria-label="下一组设备">${svg('chevron')}</button>
  </span>`;
  const content={
    power:`<section data-widget-card="power" aria-label="供电概览"><button type="button" data-fh-card-control class="widget-power" id="widgetPower" aria-label="查看供电详情" title="${safe(w.powerUnavailableReason||w.note||'查看输入功率、电池充放电与适配器详情')}"><span class="widget-power-metric"><span>整机耗电</span><strong>${reading.system}</strong></span><span class="widget-power-metric"><span>供电来源</span><span class="widget-source-value" title="${safe(flow.state)}"><strong>${flow.source}</strong>${flow.detail?`<small>${safe(flow.detail)}</small>`:''}</span></span></button>${powerError}</section>`,
    devices:`<section class="widget-devices" data-widget-card="devices" aria-label="设备列表">${status}<div class="widget-counts">${filters}</div><div class="widget-section"><span>${heading}${shown}</span><span class="widget-order-notice" role="status">${safe(orderNotice)}</span>${pager}</div>${orderStatus}<div class="widget-device-list" data-axis="${deviceAxis(config)}" data-widget-list-category="${widgetCategory}" role="list" aria-label="设备列表">${items}</div></section>`,
    keyboard:`<section class="widget-keyboard" data-widget-card="keyboard" aria-label="K75 键位模式">${svg('keyboard')}<span>K75 键位</span><strong id="widgetKeyboardMode" role="status">${modeText()}</strong></section>`
  };
  const visible=cards(config).filter(card=>card.visible);
  return `<main class="widget fh-widget-card"><header class="widget-head fh-widget-card-head"><span class="brand-mark">${svg('overview')}</span><strong>${safe(title)}</strong>${visible.some(card=>card.id==='devices')?layoutControl(true):''}<button class="icon-control more" id="widgetOpen" type="button" aria-label="打开外设中心">${svg('dots')}</button></header>${layoutError?'<div class="widget-order-error" role="alert">'+layoutError+'</div>':''}<div class="widget-cards fh-widget-card-body">${visible.map(card=>content[card.id]).join('')||'<p class="empty">可在组件编辑中选择要显示的卡片</p>'}</div></main>${preview?'<span class="preview-tag">演示数据</span>':''}`;
}
function editorView(){
  const conf=widgetContext?.config||{};
  const rows=cards(conf).map(({id,visible})=>{
    const {label,description,icon}=cardDefinitions[id];
    return `<div class="editor-card" role="listitem" data-order-item="${id}">
      <label><input type="checkbox" data-card-visible aria-label="显示${label}" ${visible?'checked':''}><span class="brand-mark">${svg(icon)}</span><span><strong>${label}</strong><small>${description}</small></span></label>
      <button type="button" data-shift="-1" aria-label="上移${label}">${svg('chevron')}</button>
      <button type="button" data-shift="1" aria-label="下移${label}">${svg('chevron')}</button>
      <button class="device-order-handle" type="button" data-order-handle="${id}" aria-label="调整${label}的顺序" aria-description="拖动排序，也可使用上下方向键移动，Home 和 End 移到首尾" title="拖动排序，或用上下方向键移动">${svg('grip')}</button>
    </div>`;
  }).join('');
  return `<main class="editor fh-widget-editor"><section aria-labelledby="widget-cards-heading"><h2 id="widget-cards-heading">展示内容 <small id="editor-count"></small></h2><p>拖动或点击箭头调整顺序，至少保留一项。</p><div class="editor-cards" role="list" aria-labelledby="widget-cards-heading">${rows}</div></section>
    <section class="layout-field" aria-labelledby="layout-title">
      <h2 id="layout-title">设备排列</h2>
      ${layoutControl(false)}
      <p>自动模式下，宽卡片横排，窄卡片纵排。</p>
    </section>
    <div class="editor-field"><label for="widget-interval">功率采样间隔</label><select id="widget-interval">${powerIntervals.map(n=>`<option value="${n}" ${powerInterval()===n?'selected':''}>${n} 秒</option>`).join('')}</select></div></main>`;
}
function editorConfig(){
  const interval=Number(node.querySelector('#widget-interval')?.value||5);
  const rows=[...node.querySelectorAll('[data-order-item]')];
  const selected=rows.length?rows.map(row=>({id:row.dataset.orderItem,visible:row.querySelector('[data-card-visible]').checked})):cards();
  return {deviceLayout:normalizeLayout(node.querySelector('[name=deviceLayout]:checked')?.value??widgetContext.config?.deviceLayout),
    title:String(widgetContext.config?.title||widgetContext.title||'外设中心').slice(0,40),limit:'all',
    powerIntervalSeconds:powerIntervals.includes(interval)?interval:5,cards:selected};
}
function updateEditor(){
  const config=editorConfig();
  const visible=config.cards.filter(item=>item.visible).length;
  const count=node.querySelector('#editor-count');
  if(count)count.textContent='已选 '+visible+' 项';
  node.querySelectorAll('[data-order-item]').forEach((row,index)=>{
    const check=row.querySelector('[data-card-visible]');
    check.disabled=check.checked&&visible===1;
    row.querySelector('[data-shift="-1"]').disabled=index===0;
    row.querySelector('[data-shift="1"]').disabled=index===config.cards.length-1;
  });
  if(widgetToken&&widgetReady)window.parent.postMessage({type:'flowhub:widget-draft',token:widgetToken,config},'*');
}
function moveCard(source,target,after,ensureVisible=false){
  const list=node.querySelector('.editor-cards');
  const rows=[...list.querySelectorAll('[data-order-item]')];
  const moved=rows.find(row=>row.dataset.orderItem===source);
  const destination=rows.find(row=>row.dataset.orderItem===target);
  if(!moved||!destination||moved===destination)return false;
  list.insertBefore(moved,after?destination.nextSibling:destination);
  updateEditor();
  const handle=moved.querySelector('[data-order-handle]');
  handle.focus({preventScroll:true});
  if(ensureVisible)handle.scrollIntoView({block:'nearest'});
  return true;
}
function redraw(focusId,ensureVisible=false){
  if(done||drag)return;
  rememberScroll(node.querySelector('.widget-device-list'));
  const active=document.hasFocus?.()?document.activeElement:null;
  const ownFocus=focusId&&(!active||active===document.body||active.dataset?.orderHandle===focusId);
  const focus=active?.name==='deviceLayout'?{layout:true}:
    active?.dataset?.page?{page:active.dataset.page}:
    ownFocus?{handle:focusId}:
    active?.dataset?.orderHandle?{handle:active.dataset.orderHandle}:
    active?.dataset?.device?{device:active.dataset.device}:
    active?.dataset?.widgetCategory?{category:active.dataset.widgetCategory}:null;
  node.innerHTML=surface==='editor'?editorView():widgetView();
  node.querySelectorAll('[data-widget-category]').forEach(btn=>btn.addEventListener('click',()=>{widgetCategory=btn.dataset.widgetCategory;redraw();}));
  node.querySelector('.device-layout.quick')?.addEventListener('change',changeLayout);
  const widgetList=node.querySelector('.widget-device-list');
  if(widgetList){
    const position=widgetScroll[widgetCategory];
    widgetList.scrollTop=position?.top||0;
    widgetList.scrollLeft=position?.left||0;
    bindPager(widgetList);
  }
  node.querySelectorAll('[data-device]').forEach(btn=>btn.addEventListener('click',()=>{
    const d=data.devices.find(x=>x.id===btn.dataset.device);if(!d)return;
    if(isWidget){if(!preview&&widgetToken)window.parent.postMessage({type:'flowhub:widget-navigate',token:widgetToken,action:'detail',selection:{deviceId:d.id}},'*');}
  }));
  node.querySelector('#widgetOpen')?.addEventListener('click',()=>{if(!preview&&widgetToken)window.parent.postMessage({type:'flowhub:widget-navigate',token:widgetToken,action:'detail',selection:{view:widgetCategory}},'*');});
  node.querySelector('#widgetPower')?.addEventListener('click',()=>{if(!preview&&widgetToken)window.parent.postMessage({type:'flowhub:widget-navigate',token:widgetToken,action:'detail',selection:{view:'power'}},'*');});
  node.querySelector('#widgetOrderRetry')?.addEventListener('click',()=>{if(orderDraft)void saveOrder(orderDraft);});
  node.querySelector('#widgetOrderDiscard')?.addEventListener('click',()=>{orderDraft=null;orderError='';orderNotice='';redraw();});
  bindOrder(widgetList,moveDevice,()=>preview||orderSaving||savingLayout||Boolean(orderDraft));
  bindOrder(node.querySelector('.editor-cards'),moveCard,()=>false);
  if(surface==='editor'){
    updateEditor();
    const editor=node.querySelector('.editor');
    if(editor){
      // Scope the shared DOM adapter to this render so old listeners go away with the editor.
      const fields=window.FlowHubCommon?.selects?.mount(editor);
      const trigger=editor.querySelector('.fh-select-trigger');
      if(trigger){
        trigger.id='widget-interval-trigger';
        editor.querySelector('label[for="widget-interval"]').htmlFor=trigger.id;
        editor.querySelector('.fh-select-menu').classList.add('fh-floating-surface');
      }
      editor.addEventListener('change',()=>{fields?.sync();updateEditor();});
    }
    node.querySelectorAll('[data-shift]').forEach(button=>button.addEventListener('click',()=>{
      const row=button.closest('[data-order-item]');
      const down=button.dataset.shift==='1';
      const other=down?row.nextElementSibling:row.previousElementSibling;
      if(other)moveCard(row.dataset.orderItem,other.dataset.orderItem,down,true);
    }));
  }
  if(focus&&document.hasFocus?.()){
    const selector=focus.handle?'[data-order-handle]':focus.device?'[data-device]':'[data-widget-category]';
    const target=focus.layout?node.querySelector('[name=deviceLayout]:checked'):
      focus.page?node.querySelector(`[data-page="${focus.page}"]`):[...node.querySelectorAll(selector)].find(el=>(el.dataset.orderHandle||el.dataset.device||el.dataset.widgetCategory)===(focus.handle||focus.device||focus.category));
    target?.focus({preventScroll:true});
    if(ensureVisible&&ownFocus){target?.scrollIntoView({block:'nearest',inline:'nearest'});rememberScroll(widgetList);}
  }
  for(const img of node.querySelectorAll('img'))img.addEventListener('error',()=>{
    if(img.getAttribute('src')!==img.dataset.fallback){
      img.src=img.dataset.fallback;
      img.alt='设备类别示意图';
    }else img.replaceWith(document.createTextNode('◇'));
  });
  if(isWidget&&widgetToken&&widgetReady){window.parent.postMessage({type:'flowhub:widget-size',token:widgetToken,height:Math.ceil(document.documentElement.scrollHeight)},'*');}
}
function rpc(method,extra={}){
  return request({action:'management',method,params:{...extra,powerIntervalSeconds:powerInterval()}});
}
function request(payload){
  if(preview)return Promise.resolve(demo);
  const id='dc-preview-'+Date.now()+'-'+Math.random().toString(16).slice(2);
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(id);reject(new Error('设备响应超时'));},44000);
    pending.set(id,{resolve,reject,timer});
    const msg=isWidget?{type:'flowhub:widget-rpc',id,token:widgetToken,params:payload}:{type:'flowhub:request',id,method:payload.method,params:payload.params};
    window.parent.postMessage(msg,'*');
  });
}
async function saveOrder(ids,focusId,ensureVisible=false){
  if(preview||orderSaving)return;
  orderDraft=ids;orderSaving=true;orderError='';orderNotice='保存中…';redraw(focusId,ensureVisible);
  try{
    const result=await rpc('widget_order_set',{ids,expectedRevision:data.widgetOrder?.revision||0});
    if(done)return;
    data={...data,widgetOrder:result};orderDraft=null;orderNotice='顺序已保存';
  }catch(error){
    if(done)return;
    orderError=String(error);orderNotice='尚未保存';
    // A timeout can happen after a successful write. Read back before offering
    // a retry; never blindly repeat a preference write with an old revision.
    try{const next=await rpc('snapshot');if(!done&&Array.isArray(next.devices)){data=next;if(JSON.stringify(data.widgetOrder?.ids)===JSON.stringify(ids)){orderDraft=null;orderError='';orderNotice='顺序已保存';}}}catch{}
  }finally{orderSaving=false;if(!done)redraw(focusId);}
}
function moveDevice(source,target,after=false,ensureVisible=false){
  if(preview||orderSaving||orderDraft)return false;
  const order=orderTools.merge(data.widgetOrder?.ids||[],data.devices);
  const next=orderTools.move(order,source,target,after);
  if(JSON.stringify(next)===JSON.stringify(order))return false;
  void saveOrder(next,source,ensureVisible);return true;
}
function endDrag(){
  if(dragFrame!==null){cancelAnimationFrame(dragFrame);dragFrame=null;}
  const previous=drag;drag=null;
  previous?.ghost?.remove();
  try{if(previous?.handle.hasPointerCapture(previous.pointerId))previous.handle.releasePointerCapture(previous.pointerId);}catch{}
  previous?.list.classList.remove('is-order-dragging');
  previous?.sourceRow.classList.remove('is-dragging');
  previous?.target?.removeAttribute('data-drop');
  previous?.rows?.forEach(({row})=>row.style.removeProperty('--drag-shift'));
}
function liftRow(active){
  const {list,sourceRow}=active;
  const bounds=list.getBoundingClientRect();
  const origin=sourceRow.getBoundingClientRect();
  const horizontal=horizontalList(list);
  active.horizontal=horizontal;
  active.scrollKey=horizontal?'scrollLeft':'scrollTop';
  active.rows=[...list.querySelectorAll('[data-order-item]')].map(row=>{
    const rect=row.getBoundingClientRect();
    const midpoint=horizontal?rect.left-bounds.left+list.scrollLeft+rect.width/2:rect.top-bounds.top+list.scrollTop+rect.height/2;
    return {row,midpoint};
  });
  active.sourceIndex=active.rows.findIndex(item=>item.row===sourceRow);
  active.extent=horizontal?origin.width:origin.height;
  active.pointerOffset=horizontal?active.startX-origin.left:active.startY-origin.top;
  const ghost=sourceRow.cloneNode(true);
  ghost.classList.add('widget-drag-ghost');
  ghost.removeAttribute('data-order-item');
  ghost.setAttribute('aria-hidden','true');
  ghost.inert=true;
  for(const child of ghost.querySelectorAll('[data-device],[data-order-handle],[data-card-visible]')){
    child.removeAttribute('data-device');
    child.removeAttribute('data-order-handle');
    child.removeAttribute('data-card-visible');
  }
  if(horizontal){
    ghost.classList.add('horizontal-ghost');
    ghost.style.left='0';
    ghost.style.top=origin.top+'px';
  }else ghost.style.left=origin.left+'px';
  ghost.style.width=origin.width+'px';
  ghost.style.height=origin.height+'px';
  document.body.append(ghost);
  active.ghost=ghost;
  sourceRow.classList.add('is-dragging');
  list.classList.add('is-order-dragging');
}
function showDropGap(active,gap){
  if(active.gap===gap)return;
  active.gap=gap;
  active.target?.removeAttribute('data-drop');
  const {rows,sourceIndex,extent}=active;
  const moved=gap!==null&&gap!==sourceIndex&&gap!==sourceIndex+1;
  const destination=moved?(gap>sourceIndex?gap-1:gap):sourceIndex;
  active.target=moved?(rows[gap]||rows[rows.length-1]).row:null;
  active.after=moved&&gap===rows.length;
  if(active.target)active.target.dataset.drop=active.after?'after':'before';
  rows.forEach(({row},index)=>{
    let shift=0;
    if(index===sourceIndex)shift=destination-sourceIndex;
    else if(destination<sourceIndex&&index>=destination&&index<sourceIndex)shift=1;
    else if(destination>sourceIndex&&index>sourceIndex&&index<=destination)shift=-1;
    row.style.setProperty('--drag-shift',shift*extent+'px');
  });
}
function dragPosition(list,x,y){
  if(!drag)return;
  drag.x=x;
  drag.y=y;
  const bounds=list.getBoundingClientRect();
  const inside=x>=bounds.left&&x<=bounds.right&&y>=bounds.top&&y<=bounds.bottom;
  // Use the original row positions so animated neighbors never move the hit targets.
  const pointer=drag.horizontal?x:y;
  const start=drag.horizontal?bounds.left:bounds.top,end=drag.horizontal?bounds.right:bounds.bottom;
  const offset=pointer-start+list[drag.scrollKey];
  const next=inside?drag.rows.findIndex(({midpoint})=>offset<midpoint):-1;
  showDropGap(drag,inside?(next===-1?drag.rows.length:next):null);
  const along=Math.max(start,Math.min(end-drag.extent,pointer-drag.pointerOffset));
  const left=drag.horizontal?along:Math.max(-5,Math.min(5,x-drag.startX));
  const top=drag.horizontal?Math.max(-5,Math.min(5,y-drag.startY)):along;
  drag.ghost.style.transform=`translate3d(${left}px,${top}px,0)`;
  drag.scroll=!inside?0:pointer<start+24?-6:pointer>end-24?6:0;
}
function scrollDrag(list){
  if(dragFrame!==null||!drag?.scroll)return;
  const scroll=()=>{
    dragFrame=null;
    if(!drag?.scroll)return;
    const key=drag.scrollKey,before=list[key];
    list[key]+=drag.scroll;
    if(list[key]!==before){dragPosition(list,drag.x,drag.y);scrollDrag(list);}
  };
  dragFrame=requestAnimationFrame(scroll);
}
function movePointer(event){
  if(!drag||event.pointerId!==drag.pointerId)return;
  if(!drag.moved&&Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)<5)return;
  event.preventDefault();
  event.stopPropagation();
  if(!drag.moved){
    drag.moved=true;
    liftRow(drag);
  }
  dragPosition(drag.list,event.clientX,event.clientY);scrollDrag(drag.list);
}
function finishPointer(event){
  if(!drag||event.pointerId!==drag.pointerId)return;
  event.preventDefault();event.stopPropagation();if(drag.moved)dragPosition(drag.list,event.clientX,event.clientY);
  const {id,target,after,moved,move,list}=drag;endDrag();
  if((!moved||!target||!move(id,target.dataset.orderItem,after))&&list.matches('.widget-device-list'))redraw(id);
}
function cancelPointer(){if(drag){const {id,list}=drag;endDrag();if(list.matches('.widget-device-list'))redraw(id);}}
function leaveWidget(event){if(!event.relatedTarget)cancelPointer();}
function horizontalList(list){
  return list.dataset.axis==='x';
}
function bindOrder(list,move,disabled){
  if(!list)return;
  for(const handle of list.querySelectorAll('[data-order-handle]')){
    handle.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&drag){event.preventDefault();event.stopPropagation();cancelPointer();return;}
      if(disabled()||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
      const [back,forward]=horizontalList(list)?['ArrowLeft','ArrowRight']:['ArrowUp','ArrowDown'];
      if(![back,forward,'Home','End'].includes(event.key))return;
      event.preventDefault();event.stopPropagation();
      if(event.repeat)return;
      const keys=[...list.querySelectorAll('[data-order-item]')].map(el=>el.dataset.orderItem),id=handle.dataset.orderHandle,index=keys.indexOf(id);
      const target=event.key==='Home'?0:event.key==='End'?keys.length-1:event.key===back?index-1:index+1;
      if(keys[target])move(id,keys[target],event.key===forward||event.key==='End',true);
    });
    handle.addEventListener('pointerdown',event=>{
      if(disabled()||drag||event.button!==0||!event.isPrimary)return;
      event.preventDefault();event.stopPropagation();handle.focus({preventScroll:true});
      drag={
        id:handle.dataset.orderHandle,handle,list,move,sourceRow:handle.closest('[data-order-item]'),
        pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,
        target:null,after:false,scroll:0,moved:false
      };
      handle.setPointerCapture(event.pointerId);
    });
    for(const type of ['pointercancel','lostpointercapture'])handle.addEventListener(type,cancelPointer);
    handle.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();});
  }
}
async function refresh(force=false){
  if(done||loading)return;
  loading=true;
  try{const next=await rpc(force?'refresh':'snapshot');if(!done&&Array.isArray(next.devices)){
    data=next;
    if(modeReading&&!keyboardCandidates().some(device=>device.id===modeReading.id))modeReading=null;
    redraw();
    if(!modeReading)void refreshKeyboardMode(true);
  }}
  catch(err){if(!done){data={...data,error:String(err),stale:true};redraw();}}
  finally{loading=false;}
}
function startPolling(){
  clearInterval(poll);
  clearInterval(modePoll);
  clearTimeout(modeRetry);
  if(done||surface==='editor'||preview||!widgetActive)return;
  poll=setInterval(()=>{if(!document.hidden&&(!isWidget||widgetReady))void refresh();},powerInterval()*1000);
  if(surface==='card'&&!widgetContext.editorPreview&&cards().some(card=>card.id==='keyboard'&&card.visible))modePoll=setInterval(()=>void refreshKeyboardMode(),3000);
}
function receive(event){
  if(done||event.source!==window.parent)return;
  const msg=event.data;
  if(!msg||typeof msg!=='object'||isWidget&&widgetToken&&msg.token!==widgetToken)return;
  if(surface==='card'&&msg.type==='flowhub:widget-lifecycle'){
    widgetActive=msg.active===true;
    if(!widgetActive){modeReading=null;startPolling();}
    return;
  }
  if(isWidget&&msg.type==='flowhub:widget-init'){
    const editing=widgetReady&&msg.context?.editorPreview===true;
    widgetReady=true;widgetContext=msg.context||{};
    if(editing){redraw();return;}
    if(!cards().some(card=>card.id==='keyboard'&&card.visible))modeReading=null;
    redraw();startPolling();
    if(surface!=='editor')void refresh();
    if(surface==='card'&&!preview&&!artworkRequested){
      artworkRequested=true;
      void rpc('device_icons').then(result=>{if(!done){artwork=result;redraw();}}).catch(()=>{});
    }
    return;
  }
  if(surface==='editor'&&widgetReady&&msg.type==='flowhub:widget-editor-change'){
    if(msg.change?.reset){
      widgetContext={...widgetContext,config:{title:widgetContext.config?.title}};
      redraw();
    }else if(typeof msg.change?.title==='string'&&msg.change.title!==(widgetContext.title||'')){
      widgetContext={...widgetContext,title:msg.change.title,config:{...widgetContext.config,title:msg.change.title}};
      updateEditor();
    }
    return;
  }
  if(surface==='editor'&&msg.type==='flowhub:widget-save'){
    const config=editorConfig();
    if(!config.cards.some(card=>card.visible)){
      window.parent.postMessage({type:'flowhub:widget-config',id:msg.id,token:widgetToken,error:'请至少选择一项展示内容'},'*');return;
    }
    window.parent.postMessage({type:'flowhub:widget-config',id:msg.id,token:widgetToken,config},'*');return;
  }
  if(msg.type===(isWidget?'flowhub:widget-result':'flowhub:response')){
    const entry=pending.get(msg.id);if(!entry)return;
    pending.delete(msg.id);clearTimeout(entry.timer);
    if(msg.error)entry.reject(new Error(String(msg.error)));else entry.resolve(msg.result);
  }
}
window.addEventListener('message',receive);
document.addEventListener?.('pointermove',movePointer,true);
document.addEventListener?.('pointerup',finishPointer,true);
document.addEventListener?.('pointerout',leaveWidget);
window.addEventListener('blur',cancelPointer);
function resizeList(){
  cancelPointer();
  const list=node.querySelector('.widget-device-list');
  if(!list)return;
  list.dataset.axis=deviceAxis(widgetContext.config);
  updatePager(list);
  if(list.contains(document.activeElement))document.activeElement.scrollIntoView({block:'nearest',inline:'nearest'});
}
window.addEventListener('resize',resizeList);
redraw();
if(isWidget&&hostWindow&&widgetToken)window.parent.postMessage({type:'flowhub:widget-ready',token:widgetToken},'*');
else if(!preview)void refresh();
if(!isWidget)startPolling();
window.addEventListener('pagehide',()=>{done=true;endDrag();startPolling();window.removeEventListener('message',receive);window.removeEventListener('blur',cancelPointer);window.removeEventListener('resize',resizeList);document.removeEventListener?.('pointermove',movePointer,true);document.removeEventListener?.('pointerup',finishPointer,true);document.removeEventListener?.('pointerout',leaveWidget);for(const entry of pending.values()){clearTimeout(entry.timer);entry.reject(Error('页面已关闭'));}pending.clear();},{once:true});
})();
