// Keep the mock host out of plugin entry points. Each gallery panel uses its own
// Vite config, dependency graph, Tailwind output and isolated document.
import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const plugins = ['resource-monitor', 'machines', 'device-center', 'docker', 'social-hub', 'twofa'];
const mock = `
  import {createRoot} from 'react-dom/client';
  import {createApi} from './api';
  import {App} from './App';
  import './styles.css';
  const standalone = {document, location, addEventListener(){}, removeEventListener(){}};
  standalone.parent = standalone;
  const api = createApi(standalone);
  if (!api.preview) throw Error('Preview must be offline');
  const root = createRoot(document.getElementById('root'));
  window.addEventListener('pagehide', () => { root.unmount(); api.dispose(); }, {once:true});
`;
function entry(id) {
  if (id === 'resource-monitor') return mock + `
    import {Theme} from './App';
    root.render(<Theme><App api={api} context={{}}/></Theme>);`;
  if (id === 'device-center') return mock + `
    import './selection.css';
    import './phone-detail.css';
    root.render(<App api={api}/>); api.start();`;
  return mock + 'root.render(<App api={api} context={{}}/>);';
}

export async function buildPanels(build, outDir, hostStyles) {
  const base = resolve(import.meta.dirname, '../..');
  const theme = await readFile(resolve(base,'common/ui/flowhub-theme.css'),'utf8');
  for (const id of plugins) {
    const root = resolve(base, id);
    const main = resolve(root, id === 'machines' ? 'dev/Gallery.tsx' : 'src/main.tsx');
    const result = await build({
      root, configFile: resolve(root, id === 'machines' ? 'vite.fleet.config.mjs' : 'vite.config.mjs'),
      plugins: [{name:'gallery-simulated-data', enforce:'pre', load(file) {
        if (id !== 'machines' && file === main) return entry(id);
      }}],
      build: {write:false, lib:{entry:main, formats:['iife'], name:'GalleryPanel'}},
    });
    const {output} = Array.isArray(result) ? result[0] : result;
    const script = output.find(file => file.isEntry).code;
    if (!script.includes('Preview must be offline')) throw Error('Missing offline adapter: '+id);
    const styles = output.filter(file=>file.fileName.endsWith('.css')).map(file=>file.source);
    await writeFile(resolve(outDir, id+'.html'), `<!doctype html><html lang="zh-CN" data-fh-detail>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="connect-src 'none';object-src 'none';img-src data: blob:;form-action 'none'">
<title>FlowHub · ${id}</title>
<style>${[theme,...styles,...hostStyles].join('\n')}</style>
<body data-surface="main"><div id="root"></div><script>
const html=document.documentElement;
html.dataset.theme=new URLSearchParams(location.search).get('mode')==='dark'?'dark':'light';
addEventListener('message',event=>{
  if(event.source===parent && event.data?.type==='gallery-material')
    html.toggleAttribute('data-fh-glass-detail',event.data.material==='glass');
});
${script.replace(/<\/script/gi,'<\\/script')}</script></body></html>`);
  }
}
