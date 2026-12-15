// Exercise the real fleet view with an in-memory snapshot.
import {createRoot} from 'react-dom/client';
import {FleetPage} from '../src/fleet/FleetPage';
import '../src/fleet/styles.css';
import '../src/fleet/MachineShell.css';
import '../src/fleet/themes.css';

if (window.__TAURI__ || window.FlowHubPlugin) throw Error('Preview must be offline');
const hosts = ['studio', 'build', 'media', 'archive'].map((name, index) => ({
  id: name, alias: name, name: name + '-0' + (index + 1), group: index < 2 ? '开发' : '存储',
}));
const now = Date.now();
const metrics = Object.fromEntries(hosts.map(({id}, i) => [id, {
  at: now, status: 'success' as const, values: {cpu: 8 + i * 6, memory: 63 + i, disk: 54 + i * 13, load: 0.2, uptime: 79000},
}]));
function simulate() { document.getElementById('preview-action')!.textContent = '仅预览，未执行机器操作'; }
createRoot(document.getElementById('root')!).render(<>
  <div role="status" id="preview-action"/>
  <FleetPage snapshot={{hosts, metrics, activeJobs: []}} now={now}
    config={{enabled: true, monitoring: true, intervalSeconds: 60}}
    actions={{onSelectionChange() {}, onCollectSelected:simulate, onCollectHost:simulate, onHostAction:simulate, onAddHost:simulate}}/>
</>);
