// No workspace install needed. Scan UI sources only, never bundled code or fixtures.
import {readFileSync, readdirSync} from 'node:fs';
import {resolve,relative} from 'node:path';
import {pathToFileURL} from 'node:url';

const plugins=resolve(import.meta.dirname,'../plugins');
function* sources(dir) {
  for(const file of readdirSync(dir,{withFileTypes:true})) {
    const path=resolve(dir,file.name);
    if(file.isDirectory()) yield* sources(path);
    else if(file.isFile() && /\.(?:tsx?|css|jsx?)$/.test(file.name)) yield path;
  }
}

// Some controls are entire layout regions, file pickers or manual copy targets.
// Keep exceptions tied to a single element, not an entire file or plugin.
const native = [
  ['docker/src/App.tsx', /^<button .*className="docker-group-drag"/],
  ['machines/src/command/CommandWorkspace.tsx', /^<button .*data-task-target=/],
  ['machines/src/widget/CardContent.tsx', /^<button .*className="traffic-metric traffic-auth"/],
  ['resource-monitor/src/App.tsx', /^<button .*className="(?:text-link )?process-tag"/],
  ['resource-monitor/src/Card.tsx', /^<button .*className="(?:widget-sort|widget-row widget-grid|text-link)"/],
  ['resource-monitor/src/CodexContexts.tsx', /^<table className="codex-conversations"/],
  ['resource-monitor/src/MachineHistory.tsx', /^<button key=\{key\} type="button" data-metric=/],
  ['resource-monitor/src/SystemSummary.tsx', /^<button .*widget-history-trigger/],
  ['resource-monitor/src/RequestDetails.tsx', /^<textarea .*readOnly.*request-report/],
  ['twofa/src/ImportAccount.tsx', /^<input .*type="file"/],
];

export function audit(files) {
  const errors=[], definitions=new Map();
  const reserved=new Set(['App','Card','Editor','Theme']);
  for (const [file,source] of files) {
    const report=(offset,issue)=>errors.push(file+':'+source.slice(0,offset).split('\n').length+' '+issue);
    if (/\.tsx?$/.test(file)) {
      for(const m of source.matchAll(/(?:function|class|const)\s+([A-Z]\w*)\s*(?:\(|=\s*(?:\(|forwardRef)|extends\s+React)/g)) {
        if (reserved.has(m[1]) || !file.endsWith('.tsx')) continue;
        // These wrappers adapt shared components to device glyphs, metric data and layout.
        if ((file==='device-center/src/Icons.tsx' && m[1]==='Icon' && source.includes('<ActionIcon')) ||
            (file==='machines/src/monitoring/MonitorSettings.tsx' && m[1]==='HistoryChart' && source.includes('<TimeSeriesChart')) ||
            (file==='resource-monitor/src/SearchInput.tsx' && m[1]==='SearchInput' && source.includes('<SharedSearchInput'))) continue;
        const previous=definitions.get(m[1]);
        if(previous && previous.split('/')[0]!==file.split('/')[0])
          report(m.index,'同名组件 '+m[1]+'，请核对 '+previous);
        else definitions.set(m[1],file);
      }
    }
    if(file.startsWith('common/')) continue;
    if (/\.[jt]sx$/.test(file)) {
      for(const m of source.matchAll(/<(button|dialog|select|table|input|textarea)\b[^\n>]{0,300}/g)) {
        if(!native.some(([path,re])=>file===path && re.test(m[0]))) report(m.index,'请复用公共控件或 antd · '+m[1]);
      }
    }
    for(const m of source.matchAll(/(?:^|[;{,\s])(?:background(?:-color)?|border-color|color|stroke|fill|backgroundColor)\s*:\s*["']?(?:#[\da-f]{3,8}\b|(?:rgb|hsl)a?\(|white\b|black\b)/gi))
      report(m.index,'主题色应使用语义变量 · '+m[0].trim());
    for(const m of source.matchAll(/\bfunction\s+createTransport\s*\([^)]*\)\s*\{\s*(?:const|let) pending\b/g))
      report(m.index,'复用 plugin-common/transport');
  }
  return errors;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const files=[];
  for (const dir of readdirSync(plugins,{withFileTypes:true})) {
    if(!dir.isDirectory() || !readdirSync(resolve(plugins,dir.name)).includes('src')) continue;
    for(const path of sources(resolve(plugins,dir.name,'src'))) files.push([relative(plugins,path),readFileSync(path,'utf8')]);
  }
  const errors=audit(files);
  if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}
  else console.log('共享 UI 约定检查通过，共 '+files.length+' 个源文件');
}
