import {useEffect, useState} from 'react';
import {FormSection,SegmentedControl, SettingRow, Select} from '@flowhub/plugin-common/react';
import type {HostContext} from './api';

interface Snapshot {rows?: Array<{project?: string}>; error?: string}
const defaults = {project: '*', type: 'all', onlyIssues: false, order: 'default', showFilters: true};
const types = [{value:'all', label:'全部'}, {value:'compose', label:'Compose'}, {value:'standalone', label:'独立容器'}];
const orders = [{value:'default', label:'默认顺序'}, {value:'issues', label:'异常优先'}, {value:'name', label:'按名称'}];

export function WidgetEditor({context}: {context: HostContext}) {
  const bridge = window.FlowHubWidget!;
  const [config, setConfig] = useState(() => ({...defaults, ...context.config}));
  const [snapshot, setSnapshot] = useState(context.snapshot as Snapshot | undefined);
  useEffect(() => {
    if (context.preview) return;
    let alive = true;
    void bridge.invoke<Snapshot>({action:'snapshot'}).then(data => {
      if (alive) setSnapshot(data);
    }, error => { if (alive) setSnapshot(old => ({...old, error:String(error)})); });
    return () => { alive = false; };
  }, [bridge, context.preview]);
  useEffect(() => {
    bridge.editor(() => config, () => setConfig(defaults));
    bridge.draft(config);
  }, [bridge, config]);
  const projects = [...new Set((snapshot?.rows ?? []).map(row => row.project || ''))].sort();
  if (config.project !== '*' && !projects.includes(config.project)) projects.push(config.project);
  const groups = [{value:'*', label:'全部项目'}, ...projects.filter(Boolean).map(value => ({value, label:value}))];
  if (config.type === 'all') groups.push({value:'',label:'独立容器'});
  return <main className="docker-widget-editor fh-widget-editor">
    <FormSection appearance="plain" legend="容器类型">
      <SegmentedControl label="容器类型" options={types} value={config.type} onChange={type =>
        setConfig({...config,type,project:type==='standalone'||(type==='compose'&&!config.project)?'*':config.project})}/>
    </FormSection>
    {config.type !== 'standalone' && <div><label htmlFor="project">显示范围</label>
      <Select id="project" aria-label="显示范围" options={groups} value={config.project} onChange={project=>setConfig({...config,project})}/>
    </div>}
    <FormSection appearance="plain" legend="列表顺序">
      <SegmentedControl label="列表顺序" options={orders} value={config.order} onChange={order=>setConfig({...config,order})}/>
      <p>按项目分组，组内按所选方式排列。</p>
    </FormSection>
    <FormSection appearance="plain" legend="显示内容">
      <SettingRow label="显示容器类型切换栏" checked={config.showFilters} onChange={showFilters=>setConfig({...config,showFilters})}/>
      <SettingRow label="列表只显示异常容器" checked={config.onlyIssues} onChange={onlyIssues=>setConfig({...config,onlyIssues})}/>
    </FormSection>
    {snapshot?.error && <p role="status">{snapshot.error}</p>}
  </main>;
}
