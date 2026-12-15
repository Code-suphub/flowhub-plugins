import {useEffect,useRef,useState,type CSSProperties} from 'react';
import { ListAction, pollWhileVisible, useSettingsSave, SettingsFeedback, formatTimestamp, FormSection,Button,SegmentedControl,SettingRow,WidgetCard,WidgetCardBody,DialogShell,DisclosureChevron} from '@flowhub/plugin-common/react';
import {RequestDetails} from './RequestDetails';
import {SummaryLayoutPicker,SystemSummary} from './SystemSummary';
import {systemHistoryViews} from './history-model';
import {displayError,errorText} from './errors';
import type {DisplayError} from './errors';
import {accountingDisplay,bytes,cpu,defaultRankingOrder,newerSnapshot,widgetRows} from './model';
import {AppMark,applicationIdentity,useApplications} from './applications';
import {cardLimitOptions,cardMetricFields,cardPreferences,cardRowLimit,cardSortOptions,visibleMetrics} from './card-preferences';
import type {Api,Config,Context,Sort,StatusSnapshot} from './types';

export function Card({api,context}:{api:Api;context:Context}) {
  const [snapshot,setSnapshot]=useState<StatusSnapshot|undefined>(context.snapshot);const [error,setError]=useState<DisplayError>('');
  const hasWidgetSnapshot=useRef(false);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [sortingSaving,setSortingSaving]=useState(false);
  const [sortingError,setSortingError]=useState<DisplayError>('');
  const [overrides,setOverrides]=useState<Partial<Config>>({});
  const persistence=useSettingsSave((value:Partial<Config>)=>api.saveCardConfig(value));
  const saveState=persistence.state;
  const pending=useRef<Partial<Config>>({});
  const saved=context.config;
  const canSave=!api.preview&&context.canSaveConfig===true;
  useEffect(()=>{
    if(saveState==='idle'&&Object.keys(overrides).length>0&&Object.entries(overrides).every(([key,value])=>saved?.[key as keyof Config]===value)){
      pending.current={};
      setOverrides({});
    }
  },[saved,overrides,saveState]);
  useEffect(()=>{
    const seed=context.snapshot;
    if(seed&&!hasWidgetSnapshot.current)setSnapshot(previous=>newerSnapshot(seed,previous)?seed:previous);
  },[context.snapshot]);
  useEffect(()=>{
    let disposed=false;
    const stop=pollWhileVisible(5000,async()=>{try{const next=await api.status();if(!disposed){hasWidgetSnapshot.current=true;setSnapshot(old=>newerSnapshot(next,old)?next:old);setError('');}}catch(e){if(!disposed)setError(displayError(e));}},{afterRead:true});
    return()=>{disposed=true;stop();};
  },[api]);
  const config={...saved,...overrides};
  const preferences=cardPreferences(config);
  const {showAccounting}=preferences;
  const sorting=snapshot?.sorting??{...defaultRankingOrder,key:preferences.sort};
  const arrow=sorting.order==='ascend'?'↑':'↓';
  const metrics=visibleMetrics(preferences);
  const hiddenSort=metrics.some(metric=>metric.value===sorting.key)?undefined:sorting.key==='processCount'?'进程数':cardSortOptions.find(metric=>metric.value===sorting.key)?.label;
  const rows=widgetRows(snapshot,{...config,sort:preferences.sort});
  const applications=useApplications(api,rows);
  const stale=!!snapshot?.at&&Date.now()-snapshot.at>20000;
  function change(patch:Partial<Config>) {
    if(!canSave)return;
    const next={...pending.current,...patch};
    pending.current=next;
    setOverrides(next);
    void persistence.save(next);
  }
  async function changeSorting(key:Sort) {
    setSortingSaving(true);
    setSortingError('');
    try{
      await api.invoke('set_view_preferences',{sorting:{key,order:sorting.key===key&&sorting.order==='descend'?'ascend':'descend'}});
      const next=await api.status();
      setSnapshot(previous=>newerSnapshot(next,previous)?next:previous);
    }catch(error){setSortingError(displayError(error));}
    finally{setSortingSaving(false);}
  }
  const style={'--widget-metrics':metrics.length} as CSSProperties;

  return <WidgetCard as="main" className="widget widget--card p-3" style={style}
    headerClassName="widget-header gap-2 mb-2"
    heading={<strong>{config.title||context.title||'资源监控'}</strong>}
    actions={
      <Button data-fh-card-control="" size="sm" className="compact-button widget-settings-trigger" aria-haspopup="dialog" aria-expanded={settingsOpen} onClick={event=>{
        // WebKit does not focus buttons on pointer click. Give the dialog the same opener as keyboard input.
        event.currentTarget.focus({preventScroll:true});
        setSettingsOpen(true);
      }}>
        显示设置<DisclosureChevron/>
      </Button>
    }>
    {api.preview?<p className="muted text-xs mb-1">模拟数据</p>:null}
    {saveState==='failed' && <SettingsFeedback state={saveState} message="卡片设置未保存" disabled={!canSave} retry={persistence.retry}/>}
    {sortingError?<div className="warning text-xs"><p role="alert">{errorText(sortingError)}</p><RequestDetails error={sortingError}/></div>:null}
    {error||snapshot?.error||stale?<div className="warning text-xs"><p role="alert">{errorText(error||snapshot?.error||'数据已过期')}</p><RequestDetails error={error}/></div>:null}
    {!(context.overviewVisible&&preferences.summaryLayout==='auto')&&<SystemSummary system={snapshot?.system} layout={preferences.summaryLayout}
      onOpenHistory={api.preview?undefined:view=>api.navigate(systemHistoryViews[view].id)}/>}
    <WidgetCardBody className="widget-list" role="region" aria-label="应用资源列表，可滚动查看" tabIndex={0}>
      <div className="widget-grid widget-columns muted text-xs">
        <span className="widget-identity">应用</span>
        {metrics.map(metric=><ListAction key={metric.value} appearance="row" className="widget-sort" title={`按${metric.label}${sorting.key===metric.value&&sorting.order==='descend'?'升序':'降序'}排列，排行和卡片同步`}
          aria-label={`按${metric.label}排序`} aria-pressed={sorting.key===metric.value} disabled={api.preview||!snapshot?.sorting||sortingSaving} onClick={()=>void changeSorting(metric.value)}>
          {metric.value==='accounting'?'记账':metric.label}{sorting.key===metric.value?<span aria-hidden="true"> {arrow}</span>:null}
        </ListAction>)}
      </div>
      {rows.map(row=>{
        const label=applicationIdentity(row,applications);
        const accounting=showAccounting?accountingDisplay(row):undefined;
        const values:Record<Sort,string>={
          cpu:cpu(row.values.cpu),
          footprint:bytes(row.values.footprint)+(row.incomplete?' *':''),
          memory:bytes(row.values.rss),
          accounting:accounting?.text??'—',
        };
        return <ListAction appearance="row" className="widget-row widget-grid" key={row.id} disabled={api.preview} onClick={()=>api.navigate(row.id)}>
          <span className="widget-identity flex items-center gap-2 min-w-0">
            <AppMark name={label.name} iconKey={row.iconKey} application={row.appPath?applications[row.appPath]:undefined}/>
            <strong className="truncate" title={label.name}>{label.name}</strong>
          </span>
          {metrics.map(metric=><span key={metric.value} className="numeric" title={metric.value==='accounting'?accounting?.hint:values[metric.value]}>
            <span className="sr-only">{metric.label} </span>{values[metric.value]}
          </span>)}
        </ListAction>;
      })}
      {!rows.length?<p className="muted text-xs py-4">{snapshot?.at?'当前范围暂无应用':'等待首次采样…'}</p>:null}
    </WidgetCardBody>
    <footer className="flex flex-wrap items-center justify-between gap-1 mt-2 text-xs muted">
      <span>{config.display==='top'?'前 ':'全部 '}{rows.length} 项 · {hiddenSort?`按${hiddenSort} ${arrow}`:snapshot?.at?`${formatTimestamp(snapshot.at)} 更新`:'未采集'}</span>
      <ListAction className="text-link" disabled={api.preview} onClick={()=>api.navigate()}>完整排行</ListAction>
    </footer>
    <DialogShell open={settingsOpen} onOpenChange={setSettingsOpen} title="显示设置" className="widget-settings-dialog" contentClassName="widget-settings-content"
      footer={!api.preview?<span className="mr-auto muted text-xs" role="status">{canSave?(saveState==='saving'?'保存中…':saveState==='failed'?'未保存':'修改自动保存'):'当前无法保存卡片设置'}</span>:undefined}>
      <SummaryLayoutPicker value={preferences.summaryLayout} disabled={!canSave} onChange={summaryLayout=>change({summaryLayout})}/>
      <FormSection appearance="plain" legend="显示指标">
        <div className="widget-setting-metrics">
          {cardSortOptions.map(({value,label})=>value==='cpu'?null:<SettingRow compact key={value} label={label}
            checked={preferences[cardMetricFields[value]]} disabled={!canSave} onChange={checked=>change({[cardMetricFields[value]]:checked})} containerClassName="widget-setting-checkbox"/>)}
        </div>
      </FormSection>
      <CardRangePicker config={config} disabled={!canSave} onChange={change}/>
    </DialogShell>
  </WidgetCard>;
}

export function CardRangePicker({config,disabled=false,onChange}:{
  config:Config; disabled?:boolean; onChange:(patch:Partial<Config>)=>void;
}) {
  const rowLimit=cardRowLimit(config.limit);
  const limit=config.display==='top'?rowLimit:'all';
  return <FormSection appearance="plain" legend="显示范围">
    <SegmentedControl className="widget-setting-options widget-setting-range" label="显示范围"
      value={limit} disabled={disabled}
      options={(['all',...cardLimitOptions(rowLimit)] as const).map(value=>({value,label:value==='all'?'完整列表':`前 ${value}`}))}
      onChange={value=>onChange(value==='all'?{display:'all'}:{display:'top',limit:value})}/>
  </FormSection>;
}
