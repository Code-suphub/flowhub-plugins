import {useEffect,useRef,useState} from 'react';
import {publishWidgetDraft,Checkbox,Combobox,Field,FormSection,Input,SortableSettingsList,WidgetEditorFields,WidgetPreviewToolbar,WidgetEditorLayout,WidgetPreviewCard} from '@flowhub/plugin-common/react';
import {SummaryLayoutPicker} from './SystemSummary';
import {cardMetricFields,cardPreferences,cardRowLimit,cardSortOptions,visibleMetrics} from './card-preferences';
import type {Api,Config,Context} from './types';
import {Card,CardRangePicker} from './Card';

// Keep existing consumers compatible; the card entry imports Card directly.
export {Card} from './Card';

export function CardEditor({api,context}:{api:Api;context:Context}){
  const [draft,setDraft]=useState(context.config);
  useEffect(()=>setDraft(context.config),[context.config]);
  return <WidgetEditorLayout className="monitor-editor" previewClassName="monitor-editor-preview"
    previewLabel="实时预览" preview={<>
      <WidgetPreviewToolbar/>
      <WidgetPreviewCard className="monitor-preview-card">
        {(context.config||context.snapshot||context.preview!==undefined)&&<Card api={api} context={{...context,config:draft,canSaveConfig:false}}/>}
      </WidgetPreviewCard>
      {context.overviewVisible&&(draft?.summaryLayout??'auto')==='auto'&&<small>整机指标已在本机概览中显示</small>}
    </>}>
    <Editor api={api} context={context} onDraft={setDraft}/>
  </WidgetEditorLayout>;
}

function editorConfig(config:Config):Config {
  return {
    title:(config.title??'').trim().slice(0,40),
    ...cardPreferences(config),
    display:config.display==='top'?'top':'all',
    limit:cardRowLimit(config.limit),
    groupId:config.groupId??'',
  };
}

export function Editor({api,context,onDraft}:{api:Api;context:Context;onDraft?:(config:Config)=>void}) {
  const [config,setConfig]=useState<Config>(context.config??{});const draft=useRef(config);draft.current=config;
  // Compare the same normalized fields that will actually be persisted.
  api.editor(()=>editorConfig(draft.current));
  useEffect(()=>{
    setConfig(context.config??{});
    if(context.config)publishWidgetDraft(editorConfig(context.config));
  },[context.config]);
  const change=(patch:Partial<Config>)=>{
    const next={...draft.current,...patch};
    draft.current=next;
    setConfig(next);
    onDraft?.(next);
    publishWidgetDraft(editorConfig(next));
  };
  const preferences=cardPreferences(config);
  const visible=visibleMetrics(preferences);
  return <WidgetEditorFields className="editor grid gap-4">
    <Field label="卡片标题" htmlFor="card-title"><Input id="card-title" maxLength={40} value={config.title??''} placeholder="应用资源" onChange={e=>change({title:e.target.value})}/></Field>
    <Field label="关注范围" htmlFor="card-group"><Combobox id="card-group" aria-label="关注范围" placeholder="搜索应用" value={config.groupId??''} onChange={groupId=>change({groupId})} options={[{value:'',label:'全部应用'},...(context.snapshot?.rows??[]).map(r=>({value:r.id,label:r.name})),...(config.groupId&&!context.snapshot?.rows?.some(r=>r.id===config.groupId)?[{value:config.groupId,label:'已退出的关注应用'}]:[])]}/></Field>
    <SummaryLayoutPicker value={preferences.summaryLayout} onChange={summaryLayout=>change({summaryLayout})}/>
    <FormSection appearance="plain" legend="指标顺序">
      <div className="metric-editor-list">
        <SortableSettingsList rowClassName="metric-editor-row"
          items={preferences.metricOrder.map(key=>{
            const label=cardSortOptions.find(item=>item.value===key)!.label;
            const checked=visible.some(item=>item.value===key);
            return {key,label,fixed:!checked,content:<>
              <Checkbox label={label} checked={checked} disabled={key==='cpu'} onChange={enabled=>{
                if(key!=='cpu')change({[cardMetricFields[key]]:enabled});
              }}/>
              {key==='cpu'&&<small className="muted">常显</small>}
            </>};
          })}
          onMove={(from,to)=>{
            const keys=visible.map(item=>item.value);
            const start=keys.indexOf(from), end=keys.indexOf(to);
            if(start<0||end<0)return;
            keys.splice(start,1);
            keys.splice(end,0,from);
            // 隐藏指标保留原位置，只重新排列可见项。
            let i=0;
            change({metricOrder:preferences.metricOrder.map(key=>keys.includes(key)?keys[i++]:key)});
          }}/>
      </div>
    </FormSection>
    <CardRangePicker config={config} onChange={change}/>
  </WidgetEditorFields>;
}
