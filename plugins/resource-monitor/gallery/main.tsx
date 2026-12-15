import {Fragment,useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Modal, Table} from 'antd';
import { useDraftClose, useNotice, NoticeBanner, NoMatches, SettingsFeedback, useSettingsSave, LoadFeedback, Switch, Select, DropdownMenu, HelpPopover, SideNavigation, DisclosureButton, ListAction, DetailActions, formatTimestamp, formatRate, formatUptime, Button, Combobox, Icon, HistoryChart, historyAxis, DetailList, EmptyState, FormSection, InlineNotice, DataTable, DialogActions, Field, Input, DialogShell, ItemCount, StatusLabel, SettingRow, PageHeader, ConfirmDialog, SortableSettingsList, FilterBar, CopyButton, SegmentedControl, Toolbar} from '@flowhub/plugin-common/react';
import {LayoutSample} from './LayoutSample';
import {Theme} from '../src/App';
import {ResourceDrawer} from '../src/ResourceDrawer';
import {RequestDetails} from '../src/RequestDetails';
import {RequestError} from '../src/errors';
import '../src/styles.css';
import './styles.css';

const rows = [
  {name:'FlowHub', count:4, memory:612, cpu:3.6},
  {name:'Safari', count:8, memory:1284, cpu:2.4},
  {name:'终端', count:2, memory:98, cpu:0.8},
  {name:'Docker', count:6, memory:842, cpu:1.3},
  {name:'备忘录', count:1, memory:74, cpu:0.2},
];
const metrics = [
  {key:'count',label:'进程数',unit:''},
  {key:'memory',label:'内存',unit:' MiB'},
  {key:'cpu',label:'CPU',unit:'%'},
] as const;
type Metric = typeof metrics[number];
const params = new URLSearchParams(location.search);
const html = document.documentElement;
const scheme = [{value:'light',label:'浅色'},{value:'dark',label:'深色'}];
const materials = [{value:'glass',label:'玻璃'},{value:'solid',label:'普通'}];
const widths = [{value:900,label:'宽窗'},{value:380,label:'窄窗'}];

const pluginPages = [
  {value:'resource-monitor',label:'资源监控'}, {value:'machines',label:'机器监控'},
  {value:'device-center',label:'外设中心'}, {value:'docker',label:'Docker'},
  {value:'social-hub',label:'社交聚合'}, {value:'twofa',label:'验证码'},
];

function Gallery() {
  const [plugin,setPlugin] = useState('');
  const [page,setPage] = useState('table');
  const [mode,setMode] = useState('light');
  const [material,setMaterial] = useState('glass');
  const [width,setWidth] = useState(900);
  const frame = useRef<HTMLIFrameElement>(null);
  const syncMaterial = () => frame.current?.contentWindow?.postMessage({type:'gallery-material',material},'*');
  useEffect(syncMaterial,[material]);
  const src = new URL(location.href);
  src.search = new URLSearchParams({sample:'1',mode,page}).toString();
  if (plugin) {
    src.pathname = src.pathname.replace(/[^/]+$/, plugin+'.html');
    src.search = new URLSearchParams({mode}).toString();
  }
  return <main className="gallery">
    <PageHeader title="公共组件预览">
      <Toolbar appearance="plain" label="预览环境">
        <SegmentedControl label="明暗" value={mode} options={scheme} onChange={setMode}/>
        <SegmentedControl label="材质" value={material} options={materials} onChange={setMaterial}/>
        <SegmentedControl label="窗口宽度" value={width} options={widths} onChange={setWidth}/>
      </Toolbar>
    </PageHeader>
    {document.body.hasAttribute('data-plugin-gallery') &&
      <SegmentedControl label="插件页面" value={plugin} onChange={setPlugin}
        options={[{value:'',label:'公共组件'},...pluginPages]}/>}
    {!plugin && <SegmentedControl label="预览页面"  value={page} onChange={setPage} options={[
      {value:'table',label:'表格与弹层'},{value:'browse',label:'列表与详情'},{value:'controls',label:'控件与浮层'},{value:'history',label:'整机趋势'},{value:'series',label:'采样曲线'},{value:'editor',label:'组件设置'},
    ]}/>}
    <div className="stage" data-mode={mode}>
      <iframe ref={frame} onLoad={syncMaterial} title="正式组件交互示例" src={src.href} style={{width}}/>
    </div>
    <p>模拟数据 · {plugin?'使用正式页面组件，未连接宿主。按 ⌘ K 搜索，按 Esc 清空搜索词。':page==='history'?'切换整机指标和时间范围，聚焦曲线后可用方向键查看采样。':
      page==='controls'?'滚动指标列表后打开下拉框，试试搜索、方向键和 Esc。设置只影响当前预览。':
      page==='browse'?'切换分组、收起列表或选择应用，标记只在本次预览中保留。':
      page==='series'?'用方向键或悬停查看读数。清空与恢复只影响本页的模拟记录。':
      page==='editor'?'调整显示指标和顺序，卡片随草稿更新。切换页面将重置草稿。':
      '点击列名排序，窄窗内可横向滚动，按 Esc 关闭弹层。'}</p>
  </main>;
}

const indicators=[
  {value:'cpu',label:'CPU'}, {value:'memory',label:'内存'}, {value:'disk',label:'磁盘'},
  {value:'swap',label:'交换空间'}, {value:'load',label:'负载'}, {value:'rx',label:'下载速率'}, {value:'tx',label:'上传速率'},
] as const;

function ControlsSample() {
  const [metric,setMetric]=useState('cpu');
  const [showIcons,setShowIcons]=useState(true);
  const [showValues,setShowValues]=useState(true);
  const values=['12.4%', '8.9 GiB', '62%', '512 MiB', '0.73', '328 KB/s', '24 KB/s'];
  return <Theme>
    <PageHeader title="监控指标" className="sample-header">
      <Toolbar label="指标设置" appearance="plain">
        <HelpPopover label="指标说明" placement="bottomRight">列表显示模拟读数，选中的指标会排在最前面。</HelpPopover>
        <DropdownMenu label={<Icon name="more"/>} ariaLabel="更多设置" items={[
          {id:'reset',label:'恢复默认',onSelect:()=>{setShowValues(true);setShowIcons(true);setMetric('cpu');}},
          {id:'hide',label:'隐藏读数',onSelect:()=>setShowValues(false)},
        ]}/>
      </Toolbar>
    </PageHeader>
    <section className="sample-body">
      <Toolbar label="指标显示" appearance="plain">
        <label className="sample-reading"><Switch aria-label="显示图标" checked={showIcons} onChange={setShowIcons}/>显示图标</label>
        <label className="sample-reading"><Switch aria-label="显示读数" checked={showValues} onChange={setShowValues}/>显示读数</label>
      </Toolbar>
      <div className="sample-metrics">
        {indicators.map(({value,label},i)=><div className="sample-reading" key={value} style={{order:value===metric?-1:0}}>
          {showIcons&&<Icon name={value}/>}{label}{showValues&&<strong>{values[i]}</strong>}
        </div>)}
      </div>
      <div className="sample-selectors">
        <Select aria-label="首选指标" value={metric} options={[...indicators]} onChange={setMetric}/>
        <Combobox aria-label="查找指标" value={metric} options={[...indicators]} onChange={setMetric}/>
      </div>
    </section>
  </Theme>;
}

function BrowseSample() {
  const [filter,setFilter]=useState('all');
  const [expanded,setExpanded]=useState(true);
  const [selected,setSelected]=useState(rows[0]);
  const [marked,setMarked]=useState<string[]>([]);
  const active=rows.filter(row=>row.cpu>=2);
  const visible=filter==='all'?rows:active;
  const pinned=marked.includes(selected.name);
  return <Theme>
    <PageHeader title="应用列表" className="sample-header"><ItemCount value={visible.length}/></PageHeader>
    <section className="sample-body browse-sample">
      <SideNavigation mode="pages" label="应用范围" value={filter} onChange={next=>{
        setFilter(next);
        setExpanded(true);
        setSelected((next==='all'?rows:active)[0]);
      }} items={[{value:'all',label:'全部应用',count:rows.length},{value:'active',label:'CPU ≥ 2%',count:active.length}]}/>
      <section>
        <DisclosureButton expanded={expanded} aria-controls="apps" onClick={()=>setExpanded(!expanded)}>运行中的应用</DisclosureButton>
        <div id="apps" hidden={!expanded}>
          {visible.map(row=><ListAction appearance="row" key={row.name} aria-pressed={row===selected} onClick={()=>setSelected(row)}>
            {row.name}<span>{row.cpu}%</span>
          </ListAction>)}
        </div>
      </section>
      <section aria-label="应用详情">
        <strong>{selected.name}</strong>
        <DetailList>{metrics.map(m=><Fragment key={m.key}><dt>{m.label}</dt><dd>{selected[m.key]}{m.unit}</dd></Fragment>)}</DetailList>
        <DetailActions label="应用操作">
          <Button size="sm" aria-pressed={pinned} onClick={()=>setMarked(pinned?marked.filter(name=>name!==selected.name):[...marked,selected.name])}>
            {pinned?'取消关注':'关注应用'}
          </Button>
          <Button size="sm" variant="danger" disabled={!marked.length} onClick={()=>setMarked([])}>清空关注</Button>
        </DetailActions>
      </section>
    </section>
  </Theme>;
}

function SeriesSample() {
  const [confirming,setConfirming]=useState(false);
  const [cleared,setCleared]=useState(false);
  const [to]=useState(()=>Math.floor(Date.now()/60000)*60000);
  const [minutes,setMinutes]=useState(60);
  const from=to-minutes*60000;
  const samples=cleared?[]:Array.from({length:61},(_,i)=>({
    at:to-60000*(60-i),
    values:[i>24&&i<30?null:Math.round(18+9*Math.sin(i/4)+6*Math.cos(i)),Math.round(9+5*Math.cos(i/5))]
  }));
  const battery=samples.filter((_,i)=>i%5===0).map(({at},i)=>({at,value:i===5?null:92-i*2}));
  return <Theme>
    <PageHeader title="采样曲线" className="sample-header">
      <Button size="xs" variant="ghost" onClick={()=>cleared?setCleared(false):setConfirming(true)}>
        <Icon name={cleared?'refresh':'trash'}/>{cleared?'恢复示例':'清空示例'}
      </Button>
    </PageHeader>
    <section className="sample-body">
      <Toolbar label="趋势时间范围" appearance="plain">
        <strong>网络速率</strong>
        <SegmentedControl label="时间范围" radioName="sample-range" value={minutes} onChange={setMinutes}
          options={[{value:15,label:'15 分钟'},{value:30,label:'30 分钟'},{value:60,label:'1 小时'}]}/>
      </Toolbar>
      <HistoryChart label="网络速率" points={samples} fixedRange detail height={156}
        from={from} to={to} unit=" MB/s" axis={historyAxis(samples.filter(p=>p.at>=from).flatMap(p=>p.values.filter((v):v is number=>v!==null)))}
        series={[{label:'下载',color:'var(--fh-info,#548fbf)'},{label:'上传',color:'var(--fh-warning,#c77d26)'}]}/>
      <strong>外设电量</strong>
      <HistoryChart label="外设电量" points={battery} fixedRange detail height={142} showPoints interpolation="step"
        from={from} to={to} gapMs={10*60000} formatValue={p=>p.value+'%'}/>
    </section>
    <ConfirmDialog title="清空示例记录？" open={confirming} danger cancelLabel="保留记录" confirmLabel="清空"
      onDismiss={()=>setConfirming(false)} onConfirm={()=>{setCleared(true);setConfirming(false);}}>
      此操作仅清空当前预览中的模拟记录，随时可以恢复。
    </ConfirmDialog>
  </Theme>;
}

const sampleError=new RequestError('模拟采样超时','refresh_summary','demo-001-sample-request','组件预览',Date.now()-1500,1500,'timeout');

function FeedbackSample() {
  const [state,setState] = useState('error');
  const [sampleAt] = useState(Date.now);
  const feedback = useNotice("success");
  const demoFailure = useRef(true);
  const persistence = useSettingsSave(async (_:boolean)=>{
    if (demoFailure.current) {
      demoFailure.current=false;
      throw Error("模拟失败");
    }
    demoFailure.current=true;
    feedback.notify("设置已保存");
  });
  const [layout,setLayout] = useState<'rows'|'columns'>('columns');
  return <section className="sample-body">
    <FormSection appearance="plain" className="sample-feedback" legend="采样反馈"
      actions={<Button size="xs" onClick={()=>void persistence.save(true)}>模拟保存失败</Button>}>
      <SettingsFeedback state={persistence.state} retry={persistence.retry}
        message="设置未保存，请检查存储空间后重试。"/>
      <NoticeBanner {...feedback}/>
      <SegmentedControl label="模拟采样状态" value={state} onChange={setState}
        options={[{value:'loading',label:'加载中'},{value:'empty',label:'无数据'},
          {value:'error',label:'失败'},{value:'stale',label:'过期'},{value:'success',label:'正常'}]}/>
    </FormSection>
    {state==='loading'?<LoadFeedback loading hasData={false} initialLabel="正在读取设备…"/>:
      state==='empty'?<EmptyState size="compact" appearance="plain" title="暂无连接事件" description="设备连接发生变化后会在这里记录。"/>:
      <>
        {state==='success'?<InlineNotice tone="success">已获取最新数据</InlineNotice>:
          <LoadFeedback loading={false} hasData initialLabel="正在读取设备…"
            error={state==='error'?'读取失败':'数据已过期'} retryLabel="重新读取" retry={()=>setState('success')}/>}
        {state==='error'&&<RequestDetails error={sampleError}/>}
        <FormSection appearance="plain" legend="详情布局">
          <SegmentedControl label="详情布局" value={layout} onChange={setLayout}
            options={[{value:'columns',label:'分栏'},{value:'rows',label:'逐行'}] as const}/>
        </FormSection>
        <DetailList layout={layout}>
          {[['设备名称','工作室显示器'],['连接方式','USB-C'],['分辨率','3840 × 2160'],['刷新率','60 Hz'],
            ['最近采样',formatTimestamp(sampleAt,'precise')],['下载速率',formatRate(1250)],['运行时长',formatUptime(94200)]].map(([key,value])=>
            layout==='columns'?<div key={key}><dt>{key}</dt><dd>{value}</dd></div>:
            <Fragment key={key}><dt>{key}</dt><dd>{value}</dd></Fragment>)}
        </DetailList>
      </>}
  </section>;
}

function Sample() {
  const [columns,setColumns] = useState<readonly Metric[]>(metrics);
  const [showStatus,setShowStatus] = useState(true);
  const [feedback,setFeedback] = useState(false);
  const [overlay,setOverlay] = useState('');
  const [query,setQuery] = useState('');
  const [table,setTable] = useState('antd');
  const [draftTable,setDraftTable] = useState('antd');
  const [draftHeading,setDraftHeading] = useState('');
  const [heading,setHeading] = useState('应用与进程');
  const [saving,setSaving] = useState(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const close = () => setOverlay('');
  const [scope,setScope] = useState('all');
  const draft=useDraftClose({identity:overlay,dirty:overlay==='dialog'&&(draftHeading!==heading||draftTable!==table),busy:saving,close});
  const searchRef=useRef<HTMLInputElement>(null);
  const reset=<NoMatches title="没有匹配的应用" reset={()=>{setQuery('');setScope('all');searchRef.current?.focus();}}/>;
  const matched = rows.filter(row=>row.name.toLowerCase().includes(query.trim().toLowerCase()));
  const busy = matched.filter(row=>row.cpu >= 2);
  const visible = scope==='all' ? matched : busy;
  const tableTypes = [{value:'antd',label:'固定列'},{value:'plain',label:'基础表格'}];
  const options = <SegmentedControl label="表格类型" value={table} onChange={setTable}
    options={tableTypes}/>;
  return <Theme>
    <PageHeader title={feedback?'反馈与详情':heading} className="sample-header">
      <Toolbar appearance="plain" label="查看弹层">
        <Button size="sm" onClick={()=>setFeedback(!feedback)}>{feedback?'返回表格':'反馈与详情'}</Button>
        {!feedback&&<><Button size="sm" onClick={()=>{setDraftHeading(heading);setDraftTable(table);setOverlay('dialog');}}>对话框</Button>
        <Button size="sm" onClick={()=>setOverlay('modal')}>确认窗</Button>
        <Button size="sm" onClick={()=>setOverlay('drawer')}>显示设置</Button></>}
      </Toolbar>
    </PageHeader>
    {feedback?<FeedbackSample/>:<section className="sample-body">
      <FilterBar ref={searchRef} label="筛选与显示" query={query} onQueryChange={setQuery}
        search={{label:'搜索应用',placeholder:'搜索应用'}}
        refresh={{onRefresh:()=>new Promise<void>(resolve=>setTimeout(resolve,650))}}
        actions={options}/>
      <Toolbar label="采样状态与筛选" appearance="plain">
        <SegmentedControl label="CPU 筛选" radioName="cpu-filter" value={scope} onChange={setScope} options={[
          {value:'all',label:<>全部 <ItemCount value={matched.length}/></>},
          {value:'busy',label:<>CPU ≥ 2% <ItemCount value={busy.length}/></>},
        ]}/>
        {showStatus&&<StatusLabel tone="positive">采样正常</StatusLabel>}
      </Toolbar>
      {table==='antd'?<Table size="small" pagination={false} rowKey="name" dataSource={visible}
        scroll={{x:530}} locale={{emptyText:reset}} showSorterTooltip={false}
        columns={[
          {title:'应用',dataIndex:'name',fixed:'start',width:136},
          ...columns.map(({key,label,unit})=>({
            title:label, dataIndex:key, align:'right' as const,
            render:(value:number)=>value+unit,
            sorter:(a:typeof rows[number],b:typeof rows[number])=>a[key]-b[key],
            defaultSortOrder:key==='cpu'?'descend' as const:undefined,
          })),
        ]}/>:<DataTable rows={visible} getRowKey={row=>row.name} tableClassName="min-w-[530px]"
          caption="应用与进程" emptyState={reset} columns={[
            {key:'app',header:'应用',accessor:'name'},
            ...columns.map(({key,label,unit})=>({key,header:label,render:(row:typeof rows[number])=>row[key]+unit})),
          ]}/>}
      <Toolbar label="显示结果" appearance="plain">
        <p role="status">共 {visible.length} 个应用</p>
        <CopyButton label="复制列表" text={visible.map(row=>row.name).join('\n')} disabled={!visible.length}/>
        <Button size="xs" variant="ghost" onClick={()=>setOverlay('reset')}>恢复列顺序</Button>
      </Toolbar>
    </section>}
    <DialogShell title="表格显示" open={overlay==='dialog'} closeDisabled={saving} initialFocusRef={titleInput}
      onOpenChange={open=>{if(!open) draft.requestClose();}}
      footer={<DialogActions form="preview-heading" busy={saving} onCancel={draft.requestClose} confirmLabel="保存" busyLabel="保存中…"/>}>
      {draft.confirmation}
      {overlay==='dialog'&&<form id="preview-heading" onSubmit={event=>{
        event.preventDefault();
        if (saving) return;
        const name=titleInput.current?.value.trim();
        if (!name) { titleInput.current?.focus(); return; }
        setSaving(true);
        setTimeout(()=>{setHeading(name);setTable(draftTable);setSaving(false);close();},650);
      }}>
        <Field label="列表标题" htmlFor="list-heading" help="只在当前预览中生效，重新打开预览后恢复默认标题。">
          <Input ref={titleInput} id="list-heading" required maxLength={18} pattern=".*\S.*" disabled={saving} value={draftHeading} onChange={e=>setDraftHeading(e.target.value)}/>
        </Field>
        {!saving && <DropdownMenu label="标题预设" ariaLabel="标题预设" showChevron
          items={['应用与进程','资源用量'].map(name=>({id:name,label:name,onSelect:()=>{
            setDraftHeading(name);
          }}))}/>}
        <SegmentedControl className="mt-3" label="表格类型" value={draftTable} onChange={setDraftTable} disabled={saving}
          options={tableTypes}/>
      </form>}
    </DialogShell>
    <ConfirmDialog open={overlay==='reset'} title="恢复默认列顺序？" confirmLabel="恢复顺序"
      onDismiss={close} onConfirm={()=>{setColumns(metrics);close();}}>
      按进程数、内存、CPU 排列，保留当前筛选条件。
    </ConfirmDialog>
    <Modal title="恢复默认显示？" open={overlay==='modal'} onCancel={close} cancelText="取消" okText="恢复默认"
      onOk={()=>{setColumns(metrics);setHeading('应用与进程');setTable('antd');setQuery('');setScope('all');close();}}>恢复固定列和默认列顺序，并清空搜索和筛选条件。</Modal>
    <ResourceDrawer title="显示设置" open={overlay==='drawer'} onClose={close}>
      <div className="sample-body">
        <Field label="快速筛选应用" htmlFor="preview-app">
          <Combobox id="preview-app" placeholder="搜索或选择应用" value={query} onChange={setQuery}
            options={[{value:'',label:'全部应用'},...rows.map(({name})=>({value:name,label:name}))]}/>
        </Field>
        <strong>表格类型</strong>{options}
        <FormSection legend="列顺序" appearance="plain">
          <SortableSettingsList items={columns} onMove={(from,to)=>{
            const next=[...columns];
            const start=next.findIndex(item=>item.key===from);
            const end=next.findIndex(item=>item.key===to);
            next.splice(end,0,...next.splice(start,1));
            setColumns(next);
          }}/>
        </FormSection>
        <SettingRow label="显示采样状态" sample="采样正常" checked={showStatus} onChange={setShowStatus}/>
        <strong>状态标记示例</strong>
        <StatusLabel>等待采样</StatusLabel>
        <StatusLabel tone="positive">采样正常</StatusLabel>
        <StatusLabel tone="warning">数据已过期</StatusLabel>
        <StatusLabel tone="danger">采样失败</StatusLabel>
      </div>
    </ResourceDrawer>
  </Theme>;
}

const sample = params.has('sample') && window !== window.parent;
if (sample) {
  html.dataset.theme = params.get('mode')==='dark'?'dark':'light';
  const surface=params.get('page')==='editor'?'editor':'detail';
  html.toggleAttribute('data-fh-'+surface,true);
  // Match the host's effective material, including changes while a dialog is open.
  const solid=window.matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
  let glass=false;
  const applyMaterial=()=>html.toggleAttribute('data-fh-glass-'+surface,glass&&!solid.matches);
  solid.addEventListener('change',applyMaterial);
  window.addEventListener('message',event=>{
    if(event.source!==window.parent||event.data?.type!=='gallery-material')return;
    glass=event.data.material==='glass';
    applyMaterial();
  });
}
const page=params.get('page');
createRoot(document.getElementById('root')!).render(!sample?<Gallery/>:
  page==='controls'?<ControlsSample/>:page==='browse'?<BrowseSample/>:page==='series'?<SeriesSample/>:page==='history'||page==='editor'?<Theme><LayoutSample editor={page==='editor'}/></Theme>:<Sample/>);
