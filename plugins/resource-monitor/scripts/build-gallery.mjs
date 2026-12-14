// Development only. Reuse the release bundler, never write to build/ui.
import {build} from 'vite';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';

const root = resolve(import.meta.dirname, '..');
const host = process.env.FLOWHUB_HOST_ROOT || ['flowhub','host']
  .map(dir => resolve(root,'../../..',dir))
  .find(dir => existsSync(resolve(dir,'app/ui/plugin/hosted.css')));
if (!host) throw new Error('请将 FLOWHUB_HOST_ROOT 设为 FlowHub 主仓目录');
const result = await build({
  configFile: resolve(root,'vite.config.mjs'),
  build: {write:false,lib:{entry:resolve(root,'gallery/main.tsx'),name:'FlowHubGallery'}},
});
const {output} = Array.isArray(result) ? result[0] : result;
const script = output.find(file => file.type==='chunk' && file.isEntry).code;
const css = output.filter(file => file.fileName.endsWith('.css')).map(file=>file.source);
for (const file of ['shared/palette.css','plugin/hosted.css']) {
  css.push(await readFile(resolve(host,'app/ui',file),'utf8'));
}
css.push(`@media not (prefers-reduced-transparency: reduce) {
  ${await readFile(resolve(host,'app/ui/shared/canvas-glass.css'),'utf8')}
}`);
const out = resolve(root,'dist/gallery.html');
await mkdir(resolve(root,'dist'),{recursive:true});
await writeFile(out, `<!doctype html><html lang="zh-CN" data-theme="light"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="connect-src 'none';object-src 'none';img-src data:">
<title>FlowHub · 公共组件预览</title><style>${css.join('\n')}</style>
<body><div id="root"></div><script>${script.replace(/<\/script/gi,'<\\/script')}</script></body></html>`);
console.log(out);
