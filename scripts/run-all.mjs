import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {checkBuiltUi} from './check-built-ui.mjs';

const task = process.argv[2];
if (task !== 'build' && task !== 'test') throw new Error('用法：node scripts/run-all.mjs <build|test>');
const root = path.resolve(import.meta.dirname, '..');
const ids = fs.readdirSync(path.join(root, 'plugins'))
  .filter(id => fs.existsSync(path.join(root, 'plugins', id, 'flowhub-plugin.json')))
  .sort();
if (ids.length === 0) throw new Error('plugins/ 下没有找到插件');
for (const id of ids) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'plugins', id, 'package.json'), 'utf8'));
  if (!pkg.scripts?.[task]) { console.log(`跳过 ${id}：没有 ${task} 脚本`); continue; }
  const manager = fs.existsSync(path.join(root, 'plugins', id, 'pnpm-lock.yaml')) ? 'pnpm' : 'npm';
  console.log(`==> ${id}: ${manager} run ${task}`);
  execFileSync(manager, [manager === 'pnpm' ? '--dir' : '--prefix', path.join('plugins', id), 'run', task], {cwd: root, stdio: 'inherit'});
  if (task === 'build') {
    const errors = checkBuiltUi(path.join(root, 'plugins', id, 'build'));
    if (errors.length) throw new Error(errors.join('\n'));
  }
}

if (task === 'build' && process.env.FLOWHUB_HOST_ROOT) {
  execFileSync(process.env.FLOWHUB_PYTHON || 'python3', ['scripts/check-rendered-ui.py'], {cwd: root, stdio: 'inherit'});
}
