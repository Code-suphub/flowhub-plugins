import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {inlineCommonHtml} from '../../../scripts/inline-common.mjs';
import {readFileSync,writeFileSync} from 'node:fs';

// Both the native package and the CI-only browser fixtures use these entries.
writeFileSync('build/ui/widget-editor.html',inlineCommonHtml(readFileSync('src/widget-editor/index.html','utf8'),{scriptPrefix:'_common'}));
execFileSync('pnpm',['run','build:react'],{stdio:'inherit'});
const machinesHtml='build/ui/machines.html';
const fleetAsset = ext => {
  const name = 'react/fleet.' + ext;
  const version = createHash('sha256').update(readFileSync('build/ui/' + name)).digest('hex').slice(0, 12);
  return name + '?v=' + version;
};
const machines=readFileSync(machinesHtml,'utf8')
  .replace('<link data-flowhub-fleet rel="stylesheet">',`<link rel="stylesheet" href="${fleetAsset('css')}">`)
  .replace('<script data-flowhub-fleet></script>',`<script src="${fleetAsset('js')}"></script>`);
writeFileSync(machinesHtml,machines);
execFileSync(process.execPath,['scripts/check-react-build.mjs'],{stdio:'inherit'});
