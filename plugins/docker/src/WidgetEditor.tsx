import {useEffect, useState} from 'react';
import {Button, Checkbox, Select} from '@flowhub/plugin-common/react';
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
  return <main className="docker-widget-editor">
    <fieldset><legend>容器类型</legend>
      <div className="docker-widget-segments">{types.map(({value,label}) =>
        <Button key={value} size="sm" variant="ghost" aria-pressed={config.type===value} onClick={() =>
          setConfig({...config,type:value,project:value==='standalone'||(value==='compose'&&!config.project)?'*':config.project})}>{label}</Button>
      )}</div>
    </fieldset>
    {config.type !== 'standalone' && <div><label htmlFor="project">显示范围</label>
      <Select id="project" aria-label="显示范围" options={groups} value={config.project} onChange={project=>setConfig({...config,project})}/>
    </div>}
    <fieldset><legend>列表顺序</legend>
      <div className="docker-widget-segments">{orders.map(({value,label}) =>
        <Button key={value} size="sm" variant="ghost" aria-pressed={config.order===value}
          onClick={()=>setConfig({...config,order:value})}>{label}</Button>
      )}</div>
      <p>按项目分组，组内按所选方式排列。</p>
    </fieldset>
    <fieldset><legend>显示内容</legend>
      <Checkbox label="显示容器类型切换栏" checked={config.showFilters} onChange={showFilters=>setConfig({...config,showFilters})}/>
      <Checkbox label="列表只显示异常容器" checked={config.onlyIssues} onChange={onlyIssues=>setConfig({...config,onlyIssues})}/>
    </fieldset>
    {snapshot?.error && <p role="status">{snapshot.error}</p>}
  </main>;
}
