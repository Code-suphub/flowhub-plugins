import {useEffect,useRef,useState} from 'react';
import {Select} from 'antd';
import {Button,Checkbox,DisclosureChevron,Input} from '@flowhub/plugin-common/react';
import {SummaryLayoutPicker} from './SystemSummary';
import {cardMetricFields,cardPreferences,cardRowLimit,cardSortOptions,visibleMetrics} from './card-preferences';
import type {Api,Config,Context} from './types';
import {Card,CardRangePicker} from './Card';

// Keep existing consumers compatible; the card entry imports Card directly.
export {Card} from './Card';

export function CardEditor({api,context}:{api:Api;context:Context}){
  const [draft,setDraft]=useState(context.config);
  useEffect(()=>setDraft(context.config),[context.config]);
  return <div className="monitor-editor">
    <section className="monitor-editor-preview" aria-label="实时预览">
      <span>实时预览</span>
      <div className="monitor-preview-card" inert>
        {(context.config||context.snapshot||context.preview!==undefined)&&<Card api={api} context={{...context,config:draft,canSaveConfig:false}}/>}
      </div>
      {context.overviewVisible&&(draft?.summaryLayout??'auto')==='auto'&&<small>整机指标已在本机概览中显示</small>}
    </section>
    <Editor api={api} context={context} onDraft={setDraft}/>
  </div>;
}

export function Editor({api,context,onDraft}:{api:Api;context:Context;onDraft?:(config:Config)=>void}) {
  const [config,setConfig]=useState<Config>(context.config??{});const draft=useRef(config);draft.current=config;
  // Register the save callback before announcing ready in main.tsx.
  api.editor(()=>({
    title:(draft.current.title??'').trim().slice(0,40),
    ...cardPreferences(draft.current),
    display:draft.current.display==='top'?'top':'all',
    limit:cardRowLimit(draft.current.limit),
    groupId:draft.current.groupId??'',
  }));
  useEffect(()=>{setConfig(context.config??{});},[context.config]);
  const change=(patch:Partial<Config>)=>{
    const next={...draft.current,...patch};
    draft.current=next;
    setConfig(next);
    onDraft?.(next);
  };
  const preferences=cardPreferences(config);
  const visible=visibleMetrics(preferences);
  return <main className="editor grid gap-4 p-4">
    <label className="grid gap-2 text-sm">卡片标题<Input maxLength={40} value={config.title??''} placeholder="应用资源" onChange={e=>change({title:e.target.value})}/></label>
    <label className="grid gap-2 text-sm">关注范围<Select aria-label="关注范围" showSearch optionFilterProp="label" value={config.groupId??''} onChange={groupId=>change({groupId})} options={[{value:'',label:'全部应用'},...(context.snapshot?.rows??[]).map(r=>({value:r.id,label:r.name})),...(config.groupId&&!context.snapshot?.rows?.some(r=>r.id===config.groupId)?[{value:config.groupId,label:'已退出的关注应用'}]:[])]}/></label>
    <SummaryLayoutPicker value={preferences.summaryLayout} onChange={summaryLayout=>change({summaryLayout})}/>
    <fieldset className="widget-settings-group">
      <legend>指标顺序</legend>
      <div className="metric-editor-list">
        {preferences.metricOrder.map(key=>{
          const label=cardSortOptions.find(item=>item.value===key)!.label;
          const index=visible.findIndex(item=>item.value===key);
          return <div className="metric-editor-row" key={key} data-visible={index>=0}>
            <Checkbox label={label} checked={index>=0} disabled={key==='cpu'} onChange={checked=>{
              if(key!=='cpu')change({[cardMetricFields[key]]:checked});
            }}/>
            {key==='cpu'&&<small className="muted">常显</small>}
            {index>=0&&([-1,1] as const).map(step=>{
              const target=visible[index+step]?.value;
              const action=(step<0?'上移':'下移')+label;
              return <Button key={step} variant="ghost" size="xs" title={action} aria-label={action} disabled={!target}
                onClick={()=>change({metricOrder:preferences.metricOrder.map(item=>item===key?target:item===target?key:item)})}>
                <DisclosureChevron/>
              </Button>;
            })}
          </div>;
        })}
      </div>
    </fieldset>
    <CardRangePicker config={config} onChange={change}/>
  </main>;
}
