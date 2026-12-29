import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';

function loadTsx(name) {
  const result = buildSync({
    entryPoints: [fileURLToPath(new URL('../src/' + name, import.meta.url))],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    external: ['react', 'react/jsx-runtime', 'react-dom', '@flowhub/plugin-common/react'],
  });
  const mod = { exports: {} };
  const fakeRequire = id => {
    if (id === 'react' || id === 'react/jsx-runtime' || id === 'react-dom' || id === '@flowhub/plugin-common/react') {
      return {};
    }
    throw new Error(`未预期的测试依赖: ${id}`);
  };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(fakeRequire, mod, mod.exports);
  return mod.exports;
}

const recovery = loadTsx('PhoneRecovery.tsx');

test('shouldShowAutoRecoveryNote suppresses duplicate online status when ADB card is online', () => {
  assert.equal(
    recovery.shouldShowAutoRecoveryNote({ status: 'idle', autoEnabled: true, automatic: { reason: 'online' } }, true),
    false,
  );
  assert.equal(
    recovery.shouldShowAutoRecoveryNote({ status: 'idle', autoEnabled: true, automatic: { reason: 'online' } }, false),
    true,
  );
  assert.equal(
    recovery.shouldShowAutoRecoveryNote({ status: 'idle', autoEnabled: true, automatic: { reason: 'waiting-offline' } }, true),
    true,
  );
  assert.equal(
    recovery.shouldShowAutoRecoveryNote({ status: 'idle', autoEnabled: true, automatic: { reason: 'cooldown', attempts: 1, maxAttempts: 3 } }, false),
    true,
  );
  assert.equal(
    recovery.shouldShowAutoRecoveryNote({ status: 'idle', autoEnabled: false, automatic: { reason: 'waiting-offline' } }, false),
    false,
  );
  assert.equal(
    recovery.shouldShowAutoRecoveryNote({ status: 'running', autoEnabled: true, automatic: { reason: 'recovering' } }, false),
    false,
  );
});

test('PhoneBridge requires confirmation before removing a paired phone and App renders warnings and footer', () => {
  const bridge = readFileSync(new URL('../src/PhoneBridge.tsx', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(bridge, /<ConfirmDialog[\s\S]*confirmLabel="取消配对"/);
  assert.match(bridge, /setUnpairing\(p\)/);
  assert.doesNotMatch(bridge, /onClick=\{\(\)=>void remove\(p\)\}/);
  assert.match(app, /\{phoneBridge\.warning\}/);
  assert.match(app, /<footer className="dc-footer">/);
  assert.match(app, /className="dc-devices"/);
  assert.match(app, /placeholder="搜索别名、型号或序列号"/);
});
