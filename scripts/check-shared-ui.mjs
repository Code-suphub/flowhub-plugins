// No workspace install needed. Scan UI sources only, never bundled code or fixtures.
import {existsSync,readFileSync, readdirSync} from 'node:fs';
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

// File pickers stay native. All visible controls use the shared API or antd.
const native = [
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
        // These wrappers adapt shared components to device glyphs and metric data.
        if ((file==='device-center/src/Icons.tsx' && m[1]==='Icon' && source.includes('<ActionIcon')) ||
            (file==='android-bridge/src/Icons.tsx' && m[1]==='Icon' && source.includes('<ActionIcon')) ||
            (file==='machines/src/monitoring/MonitorSettings.tsx' && m[1]==='HistoryChart' && source.includes('<TimeSeriesChart'))) continue;
        const previous=definitions.get(m[1]);
        if(previous && previous.split('/')[0]!==file.split('/')[0])
          report(m.index,'同名组件 '+m[1]+'，请核对 '+previous);
        else definitions.set(m[1],file);
      }
    }
    if(file.startsWith('common/')) continue;
    if (/\.(?:[jt]sx?|html)$/.test(file)) {
      for(const m of source.matchAll(/<(?:div|header|main|section|fieldset)\b[^>]*?\bclass(?:Name)?\s*=\s*["'][^"']*?\b(fh-widget-card-head|fh-widget-card-body|fh-widget-editor-layout|fh-editor-fields|fh-segments|fh-sortable-list)(?=["'\s])/g))
        report(m.index,'请使用公共卡片、编辑器、分段或排序组件 · '+m[1]);
      for(const m of source.matchAll(/\.showModal\s*\(|\.createElement\s*\(\s*["']dialog["']|<dialog\b(?=[\s>])/g))
        report(m.index,'弹窗请使用 DialogShell、ConfirmDialog 或 antd');
    }
    if (/\.(?:[jt]sx?|html)$/.test(file)) {
      for (const m of source.matchAll(/\brole\s*=\s*["']switch["']/g))
        report(m.index,'开关请复用 Switch');
      for (const m of source.matchAll(/import\s*\{[^}]*\bSwitch\b[^}]*\}\s*from\s*['"]antd['"]/g))
        report(m.index,'开关请复用 plugin-common 的 Switch');
      for (const m of source.matchAll(/import\s*\{[^}]*\bSegmented\b[^}]*\}\s*from\s*['"]antd['"]/g))
        report(m.index,'分段选择请复用 SegmentedControl');
      for (const m of source.matchAll(/\bModal\.confirm\s*\(/g))
        report(m.index,'静态确认框无法继承窗口主题，请使用 ConfirmDialog 或受控 Modal');
      if (file.endsWith('/ui/widget/widget-settings-bridge.js'))
        for (const m of source.matchAll(/\.createElement\s*\(\s*['"]nav['"]|<nav\b/g))
          report(m.index,'设置导航请在 React 页面使用 PageHeader');
    }
    if (file.endsWith('.css')) {
      // Only inspect declarations on the control itself. Child icons and layout remain local.
      const control=/(?:\.fh-(?:tabs__trigger|select__trigger|combobox__control|switch)|\[role=["']?tab["']?\])(?=[):.#\s\[,]|$)[^\s>+~,]*$/;
      const visual=/(?:^|;)\s*(?:background(?:-color)?|color|(?:min-|max-)?height|font(?:-size|-weight)?|border(?:-[\w-]+)?|box-shadow|outline(?:-offset)?)\s*:/i;
      const css=source.replace(/\/\*[\s\S]*?\*\//g,comment=>' '.repeat(comment.length));
      for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (/\.ant-table\b|\.fh-table-wrap\b/.test(m[1]) && /--ant-table-[\w-]+-bg\s*:|--fh-grid-\w+\s*:/.test(m[2]))
          report(m.index,'表格背景由共享样式统一提供');
        if (visual.test(m[2]) && m[1].split(',').some(selector=>control.test(selector.trim())))
          report(m.index+m[1].search(/\S/),'公共控件外观应由共享样式定义 · '+m[1].trim());
      }
    }
    // Legacy controllers still render device-specific rows. Only audit shared shell contracts here.
    if(file.includes('/ui/')) continue;
    if (/\.[jt]sx$/.test(file)) {
      for(const m of source.matchAll(/\bfh-workspace\b[^>]*>\s*<header\b/g))
        report(m.index,'页面标题应复用 PageHeader 或 DetailLayout');
      for(const m of source.matchAll(/<(button|select|table|input|textarea)\b[^>]{0,300}/g)) {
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
    const root=resolve(plugins,dir.name);
    const add=path=>files.push([relative(plugins,path),readFileSync(path,'utf8')]);
    for(const path of sources(resolve(root,'src'))) add(path);
    const gallery=resolve(root,'gallery');
    if(existsSync(gallery)) for(const path of sources(gallery)) add(path);
    for(const name of ['ui/widget-card.html','ui/app.js']) {
      const path=resolve(root,name);
      if(existsSync(path)) add(path);
    }
    const widget=resolve(root,'ui/widget');
    if(existsSync(widget)) for(const path of sources(widget)) if(path.endsWith('.js')) add(path);
  }
  const errors=audit(files);
  if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}
  else console.log('共享 UI 约定检查通过，共 '+files.length+' 个源文件');
}
