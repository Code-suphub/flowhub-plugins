import {test} from 'node:test';
import assert from 'node:assert/strict';
import {audit} from './check-shared-ui.mjs';

test('共享规范识别跨插件同名控件、原生副本和写死的主题颜色',()=>{
  const issues=audit([
    ['common/src/react/Picker.tsx','export function Picker(){}'],
    ['a/src/Form.tsx','export function Picker(){return <select/>}'],
    ['a/src/field.css','.field{background:#ffffff;color:var(--fh-text)}'],
    ['b/src/Row.tsx','const Row = () => <button style={{color:"rgb(1,2,3)"}}/>'],
  ]);
  assert.equal(issues.length,5);
  assert.match(issues.join(' '),/同名组件 Picker/);
  assert.match(issues.join(' '),/公共控件/);
  assert.match(issues.join(' '),/语义变量/);
});

test('页面标题、行操作与窄窗表格不能退回到私有实现',()=>{
  const issues=audit([
    ['docker/src/App.tsx','<main className="fh-workspace"><header><button type="button" className="docker-group-drag"/></header></main>'],
    ['resource-monitor/src/CodexContexts.tsx','<table className="codex-conversations"/>'],
    ['resource-monitor/src/Card.tsx','<button\nclassName="widget-sort"/>'],
  ]);
  assert.equal(issues.length,4);
  assert.match(issues[0],/PageHeader/);
});

test('允许使用现成组件、主题变量和有说明的原生控件',()=>{
  assert.deepEqual(audit([
    ['a/src/Row.tsx','export function Row(){return <Button/>}'],
    ['b/src/Form.tsx','const Form = () => <Select/>'],
    ['b/src/label.css','.x{color:var(--fh-text,#eee)}'],
    ['twofa/src/ImportAccount.tsx','<input hidden type="file"/>'],
  ]),[]);
});
