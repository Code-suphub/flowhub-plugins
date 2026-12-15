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

test('旧入口和 React 页面都应使用公共卡片、分段、弹窗和编辑器',()=>{
  const issues=audit([
    ['a/ui/widget-card.html','<header class="my-title fh-widget-card-head">'],
    ['a/ui/app.js','document.createElement("dialog")'],
    ['a/ui/widget/card.js','confirmation.showModal()'],
    ['a/src/Card.tsx','<div className="filters fh-segments"/>'],
    ['b/src/Editor.tsx','<div className="fh-widget-editor-layout"><div className="fh-sortable-list"/></div>'],
  ]);
  assert.equal(issues.length,6);
  assert.deepEqual(audit([
    ['a/src/Card.tsx','<WidgetCard actions={<WidgetCardAction/>}><WidgetCardBody/></WidgetCard>'],
    ['b/src/Editor.tsx','<WidgetEditorFields><SortableSettingsList/><SegmentedControl/></WidgetEditorFields>'],
    ['common/src/react/DialogShell.tsx','dialog.showModal()'],
  ]),[]);
});

test('插件不能重绘公共控件或从消息桥重建设置导航',()=>{
  const issues=audit([
    ['a/src/panel.css','.a .fh-tabs__trigger:hover { background:var(--bg) } [role="tab"] {border-radius:6px}'],
    ['a/src/form.css','.fh-select__trigger {min-height:28px} .fh-combobox__control {font-size:14px} .fh-switch:focus-visible {outline:0}'],
    ['a/src/form.tsx','<Checkbox role="switch" />'],
    ['a/gallery/main.tsx',"import {Switch as Toggle} from 'antd'"],
    ['a/ui/widget/widget-settings-bridge.js',"document.createElement('nav')"],
  ]);
  assert.equal(issues.length,8);
  assert.deepEqual(audit([
    ['a/src/layout.css','.fh-tabs__trigger svg {height:14px} .fh-combobox__control > svg {color:var(--fg)} [role=tab]{flex:1} .fh-select__trigger {width:100%}'],
    ['common/src/react/Switch.tsx','<button role="switch" />'],
  ]),[]);
});

test('阻止独立分段控件、脱离主题的静态确认框与局部表格底色',()=>{
  const issues=audit([
    ['a/src/view.tsx',"import {Modal, Segmented as Range} from 'antd'; Modal.confirm({})"],
    ['a/src/table.css','.ant-table { --ant-table-header-bg:var(--bg) }'],
  ]);
  assert.equal(issues.length,3);
  assert.deepEqual(audit([['a/src/table.css','.ant-table {min-width:400px}']]),[]);
});
