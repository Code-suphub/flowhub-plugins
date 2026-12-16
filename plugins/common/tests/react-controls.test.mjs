import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { JSDOM } from "jsdom";
import { act, createElement as h, createRef, useState } from "react";

let window;
let document;
function createDocument() {
  ({ window } = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true }));
  ({ document } = window);
  Object.assign(globalThis, {
    window, document, HTMLElement: window.HTMLElement, innerWidth: window.innerWidth, innerHeight: window.innerHeight,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
}
// 初始化 React DOM 时需要可用的 document，才能注册原生 input 事件。
createDocument();
const { createRoot } = await import("react-dom/client");
const { useSettingsSave, useQueryRead, useNotice, NoticeBanner, pollWhileVisible, LoadFeedback, DialogShell, formatBytes, formatPercent, DetailActions, DisclosureButton, ListAction, SideNavigation, formatGiB, formatTimestamp, formatUptime, formatRate, Combobox, HistoryChart, historyAxis, Icon, DialogActions, Field, Disclosure, WidgetCard, WidgetCardBody, SettingRow, StatusLabel, Sparkline, DetailLayout, MetricSummary, TrendToolbar, WidgetEditorLayout, WidgetPreviewCard, ConfirmDialog, SearchToolbar, SortableSettingsList, InlineNotice, DetailList, FormSection, EmptyState, ItemCount, StatusDot, PageHeader, SegmentedControl, Toolbar, Button, CopyButton, useCopyAction, RefreshButton, FilterBar, DataTable, DropdownMenu, HelpPopover, Pagination, SearchInput, Select, StatItem, Switch, Tabs } =
  await import("../dist/index.js");
window.close();
let root;

beforeEach(() => {
  createDocument();
  root = createRoot(document.getElementById("root"));
});

test("有搜索词时 Escape 清空并保留焦点，空值、输入法和调用方拦截时不清空", async () => {
  let outer=0, cleared=0;
  await render(h("div",{onKeyDown:()=>outer++},
    h(SearchInput,{defaultValue:"机器", onClear:()=>cleared++,
      onKeyDown:event=>{if (event.ctrlKey) event.preventDefault();}})));
  const field=query("input");
  field.focus();
  for (const extra of [{isComposing:true},{keyCode:229},{ctrlKey:true}]) {
    await act(()=>field.dispatchEvent(new window.KeyboardEvent("keydown",{
      key:"Escape", bubbles:true, cancelable:true, ...extra,
    })));
    assert.equal(field.value,"机器");
  }
  outer=0;
  await press(field,"Escape");
  assert.equal(field.value,"");
  assert.equal(document.activeElement,field);
  assert.equal(outer,0);
  await press(field,"Escape");
  assert.equal(outer,1);
  assert.equal(cleared,1);
});

test("弹窗组合输入、连续选字与长按 Enter 不提交或取消，恢复后可以正常提交", async () => {
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  let submitted=0, closed=0, enters=0;
  await render(h(DialogShell,{open:true,title:"输入测试",onOpenChange:()=>closed++},
    h("form",{onSubmit:event=>{event.preventDefault();submitted++;}},h("input",{onKeyDown:event=>{if(event.key==="Enter") enters++;}}),h("textarea"))));
  const input=query("input");
  const compose=type=>act(()=>input.dispatchEvent(new window.CompositionEvent(type,{bubbles:true})));
  const send=()=>act(()=>query("form").dispatchEvent(new window.Event("submit",{cancelable:true,bubbles:true})));
  const cancel=()=>act(()=>query("dialog").dispatchEvent(new window.Event("cancel",{cancelable:true})));
  await act(()=>input.dispatchEvent(new window.KeyboardEvent("keydown",{key:"Enter",keyCode:229,bubbles:true})));
  assert.equal(enters,0);
  await press(input,"Enter");
  assert.equal(enters,1);
  await send();
  assert.equal(submitted,0);
  await compose("compositionstart");
  await send();
  await cancel();
  await compose("compositionend");
  await send();
  await compose("compositionstart");
  await delay(100);
  await send();
  assert.equal(submitted,0);
  assert.equal(closed,0);
  await compose("compositionend");
  await delay(100);
  for (const target of [input,query("textarea")]) {
    const event=new window.KeyboardEvent("keydown",{bubbles:true,cancelable:true,key:"Enter",repeat:true});
    await act(()=>target.dispatchEvent(event));
    assert.equal(event.defaultPrevented,target===input);
  }
  await send();
  assert.equal(submitted,1);
  await cancel();
  assert.equal(closed,1);
});

test("仅报告 229 的输入法事件也不会提交或选择下拉项", async () => {
  let changes=0;
  await render(h(Combobox,{value:"a",options:[{value:"a",label:"甲"},{value:"b",label:"乙"}],onChange:()=>changes++}));
  const input=query('[role=combobox]');
  await press(input,"ArrowDown");
  for (const extra of [{keyCode:229},{repeat:true}]) {
    await act(()=>input.dispatchEvent(new window.KeyboardEvent("keydown",{bubbles:true,cancelable:true,key:"Enter",...extra})));
    assert.equal(changes,0);
    assert.ok(query('[role=listbox]'));
  }
  await press(input,"Escape");
  assert.equal(query('[role=listbox]'),null);
});

test("搜索下拉随容器滚动和窗口缩放翻转，保持搜索词和选项焦点", async () => {
  let top = 420;
  const options = Array.from({length:10}, (_,i) => ({value:String(i),label:"指标"+i}));
  await render(h("div", {id:"scroller", style:{overflowY:"auto"}},
    h(Combobox, {value:"0",options,onChange:()=>assert.fail("重新定位不能选择选项")})));
  const parent = query("#scroller");
  parent.getBoundingClientRect = () => ({top:0,bottom:500});
  Object.defineProperty(parent, "clientHeight", {value:500});
  query(".fh-combobox").getBoundingClientRect = () => ({top, bottom:top+36, left:10, right:180});
  const input = query('[role="combobox"]');
  await press(input,"ArrowDown");
  const menu = query(".fh-floating-surface");
  const active = input.getAttribute("aria-activedescendant");
  const value = input.value;
  assert.ok(menu.classList.contains("bottom-full"));
  top = 60;
  await act(() => parent.dispatchEvent(new window.Event("scroll")));
  assert.ok(menu.classList.contains("top-full"));
  top = 200;
  window.innerHeight = 270;
  await act(() => window.dispatchEvent(new window.Event("resize")));
  assert.ok(menu.classList.contains("bottom-full"));
  assert.equal(input.getAttribute("aria-activedescendant"), active);
  assert.equal(input.value,value);
  await press(input,"Escape");
  assert.equal(query(".fh-floating-surface"),null);
});

test("监控图标复用同一尺寸和描边，不重复朗读装饰图标", async () => {
  const names = ["cpu","memory","disk","load","swap","rx","tx"];
  await render(h("div",null,names.map(name=>h(Icon,{key:name,name}))));
  const icons = [...document.querySelectorAll("svg")];
  assert.equal(icons.length,names.length);
  assert.equal(new Set(icons.map(icon=>icon.querySelector("path").getAttribute("d"))).size,names.length);
  for (const icon of icons) {
    assert.equal(icon.getAttribute("width"),"16");
    assert.equal(icon.getAttribute("stroke-width"),"1.8");
    assert.equal(icon.getAttribute("aria-hidden"),"true");
  }
});
afterEach(async () => {
  await act(() => root.unmount());
  window.close();
});

const render = (element) => act(() => root.render(element));
const query = (selector) => document.querySelector(selector);
const click = (element) => act(async () => { element.click(); });
const frame = () => act(() => new Promise((resolve) =>
  window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)),
));
const press = (element, key) => act(() => element.dispatchEvent(
  new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
));
const pointer = (element, type) => act(() => element.dispatchEvent(
  new window.PointerEvent(type, { pointerType: "mouse", bubbles: true }),
));
const clearButton = () => query('[aria-label="清除搜索"]');

test("Combobox 区分键盘高亮与已选项，关闭后收起公共箭头", async () => {
  const previous = globalThis.getComputedStyle;
  globalThis.getComputedStyle = window.getComputedStyle.bind(window);
  try {
    await render(h(Combobox, {value:"a", onChange:()=>assert.fail("Escape 不提交"),
      options:[{value:"a",label:"甲"},{value:"b",label:"乙",disabled:true},{value:"c",label:"丙"}]}));
    const input = query('[role="combobox"]');
    const toggle = query(".fh-combobox__toggle");
    assert.ok(toggle.querySelector(".fh-disclosure-chevron"));
    await press(input,"ArrowDown");
    assert.equal(toggle.getAttribute("aria-expanded"),"true");
    assert.equal(toggle.getAttribute("aria-controls"),query('[role="listbox"]').id);
    await press(input,"ArrowDown");
    const active = query('[data-highlighted="true"]');
    assert.equal(active.id,input.getAttribute("aria-activedescendant"));
    assert.equal(active.textContent,"丙");
    assert.ok(query('[aria-selected="true"] svg[aria-hidden="true"]'));
    assert.equal(query('[aria-selected="true"]').textContent,"甲");
    await press(input,"Escape");
    assert.equal(toggle.getAttribute("aria-expanded"),"false");
    assert.equal(query('[role="listbox"]'),null);
  } finally {
    if (previous) globalThis.getComputedStyle = previous;
    else delete globalThis.getComputedStyle;
  }
});

test("SearchInput 转发原生属性与 ref，优先调用 onClear 并回焦", async () => {
  const ref = createRef();
  let clears = 0;
  function Search() {
    const [value, setValue] = useState("机器");
    return h(SearchInput, {
      value, ref, containerClassName: "filter-layout", id: "keyword", name: "q", type: "search", className: "caller-class",
      "aria-label": "搜索机器", onChange: () => assert.fail("显式清除由 onClear 处理"),
      onClear: () => { clears++; setValue(""); },
    });
  }
  await render(h(Search));
  const input = query("#keyword");
  assert(ref.current === input);
  assert.equal(input.type, "search");
  assert.equal(input.name, "q");
  assert.equal(input.getAttribute("aria-label"), "搜索机器");
  assert(input.classList.contains("caller-class"));
  assert(input.parentElement.classList.contains("filter-layout"));
  assert(!input.parentElement.classList.contains("w-full"));
  assert(!input.hasAttribute("containerclassname"));
  const clear = clearButton();
  assert.equal(clear.type, "button");
  await act(() => clear.focus());
  await click(clear);
  assert.equal(clears, 1);
  assert.equal(input.value, "");
  assert(document.activeElement === input);
  assert(!clearButton());
});

test("SearchInput 通过 React onChange 清空受控值，禁用时隐藏清除按钮", async () => {
  const changes = [];
  function Search({ disabled }) {
    const [value, setValue] = useState("请求");
    return h(SearchInput, {
      value, disabled,
      onChange: (event) => {
        assert(event.currentTarget === query("input"));
        changes.push(event.currentTarget.value);
        setValue(event.currentTarget.value);
      },
    });
  }
  await render(h(Search, { disabled: true }));
  assert(!clearButton());
  await render(h(Search, { disabled: false }));
  await click(clearButton());
  assert.deepEqual(changes, [""]);
  assert.equal(query("input").value, "");
  assert(document.activeElement === query("input"));
});

test("SearchInput 支持非受控输入、清空和表单重置", async () => {
  await render(h("form", null, h(SearchInput, { defaultValue: "初始值" })));
  const input = query("input");
  await click(clearButton());
  assert.equal(input.value, "");
  assert(!clearButton());
  query("form").reset();
  await frame();
  assert.equal(input.value, "初始值");
  assert(clearButton());
  await act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(input, "");
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  assert(!clearButton());
});

test("RefreshButton 阻止重入，失败允许重试，外部读取期间保持禁用", async () => {
  const ref = createRef();
  let calls = 0, reject;
  const onRefresh = () => ++calls === 1 ? new Promise((_, fail) => { reject = fail; }) : Promise.resolve();
  await render(h(RefreshButton, { ref, onRefresh }));
  const button = ref.current;
  await act(async () => { button.click(); button.click(); });
  assert.equal(calls, 1);
  assert(button.disabled);
  assert.equal(button.getAttribute("aria-busy"), "true");
  await act(async () => reject(new Error("test")));
  assert.match(query('[role="alert"]').textContent, /刷新失败/);
  await click(button);
  assert.equal(calls, 2);
  assert(!query('[role="alert"]'));
  assert(!button.disabled);
  await render(h(RefreshButton, { ref, onRefresh, loading: true, iconOnly: true, icon: "↻" }));
  assert(ref.current.disabled);
  assert.equal(ref.current.getAttribute("aria-label"), "刷新");
  await click(ref.current);
  assert.equal(calls, 2);
});

test("FilterBar 清空搜索保留状态筛选，输入框和刷新按钮可分别回焦", async () => {
  const input = createRef(), refresh = createRef();
  let result;
  function Sample() {
    const [query, setQuery] = useState("Mac");
    const [scope, setScope] = useState("on");
    return h(FilterBar, {
      label: "机器筛选", ref: input, query, onQueryChange: setQuery, search: { label: "搜索" },
      filter: { options: [{ value: "on", label: "在线" }], value: scope, onChange: setScope, "aria-label": "状态" },
      refresh: { ref: refresh, onRefresh: () => { result = [query, scope]; } },
    });
  }
  await render(h(Sample));
  await click(clearButton());
  assert(input.current && document.activeElement === input.current);
  assert.match(query(".fh-filter-select").textContent, /在线/);
  await click(refresh.current);
  assert.deepEqual(result, ["", "on"]);
});

test("useCopyAction 复制中防重入，取消时无成功提示，拒绝时可提供手动选择", async () => {
  let finish, calls = 0, failures = 0;
  function Sample() {
    const { buttonRef, state, run } = useCopyAction(async () => {
      if (++calls === 1) return new Promise(resolve => { finish = resolve; });
      throw new Error("拒绝");
    }, { keepFailure: true, onFailure: () => { failures++; } });
    return h("button", { ref: buttonRef, onClick: event => void run(event.currentTarget) }, state.status);
  }
  await render(h(Sample));
  const button = query("button");
  await act(async () => { button.click(); button.click(); });
  assert.equal(calls, 1);
  assert.equal(button.textContent, "pending");
  await act(async () => finish(false));
  assert.equal(button.textContent, "idle");
  await click(button);
  assert.equal(button.textContent, "failed");
  assert.equal(failures, 1);
});

test("CopyButton 优先使用 Clipboard API，反馈 1.5 秒后复位", async () => {
  const copied = [];
  Object.defineProperty(window.navigator, "clipboard", {
    configurable: true, value: { writeText: async (text) => { copied.push(text); } },
  });
  document.execCommand = () => assert.fail("Clipboard API 成功后无需降级");
  await render(h(CopyButton, {
    text: "abc", label: "复制路径", copiedLabel: "路径已复制", size: "sm", variant: "primary", className: "custom",
  }));
  const button = query(".custom");
  const status = query('[role="status"]');
  assert(button.classList.contains("min-h-11"));
  assert.equal(button.textContent, "复制路径");
  await click(button);
  assert.deepEqual(copied, ["abc"]);
  assert.equal(button.textContent, "路径已复制");
  assert.equal(status.textContent, "路径已复制");
  await act(() => delay(1510));
  assert.equal(button.textContent, "复制路径");
  assert.equal(status.textContent, "");
});

test("CopyButton 提供手动复制时直接选中原文，不再调用临时复制命令", async () => {
  const field = createRef();
  let commands = 0;
  document.execCommand = () => { commands++; return true; };
  await render(h("div", null, h("textarea", { ref: field, defaultValue: "report" }),
    h(CopyButton, { text: "report", onManualCopy: () => { field.current.focus(); field.current.select(); } })));
  await click(query("button"));
  assert.equal(commands, 0);
  assert(document.activeElement === field.current);
  assert.equal(field.current.selectionEnd, 6);
});

test("CopyButton 在原生弹窗内降级复制，清理临时文本框并还原焦点", async () => {
  Object.defineProperty(window.navigator, "clipboard", {
    configurable: true, value: { writeText: async () => { throw new window.DOMException("拒绝访问", "NotAllowedError"); } },
  });
  let called = false;
  document.execCommand = (command) => {
    called = true;
    assert.equal(command, "copy");
    const textarea = query("dialog textarea");
    assert.equal(textarea.readOnly, true);
    assert.equal(textarea.value, "降级复制");
    assert.equal(textarea.selectionEnd, textarea.value.length);
    assert(document.activeElement === textarea);
    return true;
  };
  await render(h("dialog", { open: true }, h(CopyButton, { text: "降级复制" })));
  const button = query("button");
  await act(() => button.focus());
  await click(button);
  assert(called);
  assert(!query("textarea"));
  assert(document.activeElement === button);
  assert.equal(query('[role="status"]').textContent, "已复制");
});

test("CopyButton 对 false、异常及缺失的复制命令都显示和播报失败", async () => {
  await render(h(CopyButton, { text: "示例" }));
  const button = query("button");
  for (const execCommand of [() => false, () => { throw new Error("命令异常"); }, undefined]) {
    document.execCommand = execCommand;
    await click(button);
    assert.equal(button.textContent, "复制失败");
    assert.equal(query('[role="status"]').textContent, "复制失败");
    assert(!query("textarea"));
  }
});

test("DialogActions 关联外部表单，尊重校验、提交和独立的取消状态", async () => {
  let saved = 0, cancelled = 0;
  const sample = (busy, cancelDisabled) => h("div", null,
    h("form", { id: "edit", onSubmit: e => { e.preventDefault(); saved++; } }, h("input", { required: true })),
    h("footer", null, h(DialogActions, { form: "edit", busy, cancelDisabled, onCancel: () => cancelled++,
      confirmLabel: "保存", busyLabel: "保存中…" })));
  await render(sample(false));
  const cancel = query("footer button"), save = query('[type="submit"]');
  await click(save);
  assert.equal(saved, 0);
  query("input").value = "名称";
  await click(save);
  assert.equal(saved, 1);
  await render(sample(true));
  assert(cancel.disabled && save.disabled);
  assert.equal(save.textContent, "保存中…");
  await render(sample(true, false));
  await click(cancel);
  await click(save);
  assert.equal(cancelled, 1);
  assert.equal(saved, 1);
});

test("Field 将帮助移出标签，保留必填、说明和错误的关联", async () => {
  const sample = error => h(Field, { label: "标题", htmlFor: "name", help: "示例", error, hint: "输入名称" },
    h("input", { id: "name", required: true, "aria-describedby": "extra" }));
  await render(sample());
  const input = query("input"), button = query("button");
  assert(!query("label button"));
  assert.equal(query("label").control, input);
  assert(query(".fh-field__required"));
  assert.equal(button.getAttribute("aria-label"), "标题说明");
  assert.equal(input.getAttribute("aria-describedby"), "extra name-hint");
  await act(() => button.focus());
  assert.equal(document.getElementById(button.getAttribute("aria-controls")).textContent, "示例");
  await press(button, "Escape");
  assert(document.activeElement === button);
  await render(sample("名称重复"));
  assert.equal(input.getAttribute("aria-invalid"), "true");
  assert.equal(input.getAttribute("aria-describedby"), "extra name-error");
  assert.equal(query('[role="alert"]').textContent, "名称重复");
});

test("HelpPopover 贴右对齐、限制宽度，优先关闭内层说明", async () => {
  let outer = 0;
  await render(h("div", { onKeyDown: () => outer++ },
    h(HelpPopover, { placement: "topRight", maxWidth: 300, zIndex: 1500 }, "帮助")));
  const button = query("button");
  button.getBoundingClientRect = () => ({ top: 205, bottom: 229, left: 506, right: 530 });
  await click(button);
  const panel = query('[role="region"]');
  assert.equal(panel.style.left, "230px");
  assert.equal(panel.style.zIndex, "1500");
  assert.equal(panel.style.top, "197px");
  window.innerWidth = 260;
  await act(() => window.dispatchEvent(new window.Event("resize")));
  assert.equal(panel.style.width, "236px");
  assert.equal(panel.style.left, "12px");
  await press(button, "Escape");
  assert(!query('[role="region"]'));
  assert.equal(outer, 0);
});

test("HelpPopover 悬停预览后首次点击保持展开，再次点击关闭", async () => {
  await render(h(HelpPopover, { label: "帮助" }, "说明内容"));
  const trigger = query('button[aria-label="帮助"]');
  const panel = () => query('[role="region"]');
  assert(trigger.querySelector('svg[aria-hidden="true"]'));
  assert(trigger.classList.contains("min-h-8"));
  await pointer(trigger, "pointerover");
  assert.equal(panel()?.textContent, "说明内容");
  await pointer(trigger, "pointerout");
  assert(!panel());
  await pointer(trigger, "pointerover");
  await click(trigger);
  await pointer(trigger, "pointerout");
  assert.equal(trigger.getAttribute("aria-expanded"), "true");
  await click(trigger);
  assert(!panel());
  await act(() => trigger.focus());
  assert(panel());
  await press(trigger, "Escape");
  assert(!panel());
  assert(document.activeElement === trigger);
});

test("Select 聚焦列表并高亮当前选项，选中项统一用 SVG 对勾", async () => {
  await render(h(Select, {
    id: "mode", value: "a",
    options: [{ value: "a", label: "甲" }, { value: "b", label: "乙", disabled: true }, { value: "c", label: "丙" }],
    onChange: (value) => assert.equal(value, "c"),
  }));
  const trigger = query("#mode");
  await press(trigger, "ArrowDown");
  await frame();
  const list = query("#mode-listbox");
  assert(list, "方向键应打开列表");
  assert.equal(document.activeElement.id, list.id);
  assert(list.classList.contains("outline-none"));
  assert(![...list.classList].some((name) => name.startsWith("focus-visible:ring")));
  const selected = list.querySelector('[aria-selected="true"]');
  assert(selected.querySelector(".fh-select__indicator svg path"));
  assert(selected.classList.contains("outline-1"));
  await press(list, "ArrowDown");
  assert.equal(list.getAttribute("aria-activedescendant"), "mode-option-2");
  await press(list, "Enter");
  await frame();
  assert(!query("#mode-listbox"));
  assert(document.activeElement === trigger);
});

test("Select 在缺少原生 popover 时把菜单限制在较矮的滚动区域内", async () => {
  const bounds = (top, height) => ({ top, height, bottom: top + height, left: 0, right: 180 });
  Object.defineProperty(window.HTMLUListElement.prototype, "scrollHeight", { get: () => 220 });
  await render(h("div", { id: "clip", style: { overflowY: "auto" } },
    h(Select, { id: "mode", value: "a", options: [{ value: "a", label: "甲" }], onChange: () => {} }),
  ));
  const clip = query("#clip");
  clip.getBoundingClientRect = () => bounds(100, 66);
  Object.defineProperty(clip, "clientHeight", { value: 66 });
  query(".fh-select").getBoundingClientRect = () => bounds(104, 44);
  await click(query("#mode"));
  const list = query("#mode-listbox");
  assert(list);
  assert(!list.hasAttribute("popover"));
  assert.equal(list.style.maxHeight, "58px");
  assert.equal(list.style.top, "0px");
});

test("DropdownMenu 无操作隐藏，单项直接操作并保留禁用状态", async () => {
  let count = 0;
  const item = {id:"edit", label:"编辑", onSelect:()=>count++};
  const menu = items => h(DropdownMenu, {label:"更多", ariaLabel:"更多操作", items});
  await render(menu([]));
  assert(!query("button"));
  await render(menu([{...item,disabled:true}]));
  assert(query("button").disabled);
  await render(menu([item]));
  assert.equal(query("button").textContent, "编辑");
  assert(!query("[aria-haspopup]"));
  await click(query("button"));
  assert.equal(count,1);
});

test("DropdownMenu 由菜单项接收焦点，选择操作或 Escape 后返回触发器", async () => {
  let selected = false;
  await render(h(DropdownMenu, {
    label: "操作", ariaLabel: "机器操作",
    items: [{ id: "copy", label: "复制", onSelect: () => { selected = true; } }, { id:"edit", label:"编辑", onSelect:()=>{} }],
  }));
  const trigger = query('[aria-haspopup="menu"]');
  trigger.getBoundingClientRect = () => ({ width: 32, left: 0, right: 32, top: 0, bottom: 32 });
  await press(trigger, "ArrowDown");
  assert(query('[role="menu"]').classList.contains("outline-none"));
  const item = query('[role="menuitem"]');
  assert(item.classList.contains("text-sm"));
  assert(item.classList.contains("focus-visible:ring-2"));
  assert(document.activeElement === item);
  await press(item, "Escape");
  assert(document.activeElement === trigger);
  await click(trigger);
  await click(query('[role="menuitem"]'));
  assert(selected);
  assert(document.activeElement === trigger);
});

test("Tabs 面板默认跳过 Tab 焦点，允许调用方显式加入焦点顺序", async () => {
  await render(h(Tabs, { defaultValue: "one" },
    h(Tabs.List, null, h(Tabs.Trigger, { value: "one" }, "概览"), h(Tabs.Trigger, { value: "two" }, "日志")),
    h(Tabs.Panel, { value: "one" }, h("input", { "aria-label": "筛选" })),
    h(Tabs.Panel, { value: "two", tabIndex: 0 }, "日志内容"),
  ));
  const first = query('[role="tab"]');
  assert(!first.className.match(/uppercase|tracking-/));
  assert.equal(query('[role="tabpanel"]').hasAttribute("tabindex"), false);
  await press(first, "ArrowRight");
  assert.equal(document.activeElement.textContent, "日志");
  assert.equal(query('[role="tabpanel"]').tabIndex, 0);
});

test("紧凑按钮、统计数值、分页与少列表格使用升级后的基础样式", async () => {
  await render(h("div", null,
    h(Button, { size: "xs" }, "新增"),
    h(StatItem, { label: "计数", value: "3 台" }),
    h(Pagination, { page: 2, pages: 3, onChange: () => {} }),
    h(DataTable, { columns: [{ key: "name", header: "机器" }], rows: [], getRowKey: () => "one" }),
  ));
  assert(query("button").classList.contains("min-h-8"));
  assert(query('[role="listitem"]').classList.contains("tabular-nums"));
  assert(!query("strong").classList.contains("font-mono"));
  assert(query("output").classList.contains("tabular-nums"));
  assert(!query("table").className.includes("min-w-"));
  assert(!query("th").className.match(/uppercase|tracking-/));
});

test("header and filters keep accessible labels and typed, controlled selections", async () => {
  const changes = [];
  const panel = (value, disabled = false) => h(PageHeader, { title: "应用", actions:
    h(Toolbar, { appearance: "plain", label: "筛选" },
      h(SegmentedControl, { label: "范围", options: [
        { value: "all", label: "全部" }, { value: 3, label: "前三" }, { value: 5, label: "前五", disabled: true },
      ], value, disabled, onChange: next => changes.push(next) })) });
  await render(panel("all"));
  assert.equal(query("header h1").textContent, "应用");
  assert.ok(query('[role=group][aria-label=筛选] [aria-label=范围]'));
  await click(query("button:last-child"));
  await click(query("button:nth-child(2)"));
  assert.deepEqual(changes, [3]);
  assert.equal(query("button[aria-pressed=true]").textContent, "全部");
  await render(panel(3, true));
  assert.equal(query("button[aria-pressed=true]").textContent, "前三");
  assert.equal(query("button:enabled"), null);
});

test("counts distinguish zero from missing values and indicators stay decorative", async () => {
  await render(h("div", null, h(ItemCount,{value:0}),h(ItemCount,{value:null,parentheses:true}),h(ItemCount,{value:0,total:12,parentheses:true}),
    h(StatusDot,{tone:"warning"})));
  assert.equal(query("#root").textContent, "0(—)(0 / 12)");
  assert.ok(query('.fh-status-dot[data-tone=warning][aria-hidden=true]'));
});

test("统一时间、速率和时长格式，区分缺测、零值与不足一小时的运行时间", () => {
  const midnight = new Date(2026, 0, 2, 0, 3, 4).getTime();
  assert.equal(formatTimestamp(midnight), "00:03:04");
  assert.equal(formatTimestamp(midnight, "minutes"), "00:03");
  assert.match(formatTimestamp(midnight, "day"), /^01.02$/);
  assert.match(formatTimestamp(midnight, "full"), /^2026.01.02.*00:03:04$/);
  assert.match(formatTimestamp(midnight, "precise"), /^01.02.*00:03:04$/);
  assert.equal(formatTimestamp(NaN, "clock", "等待采集"), "等待采集");
  assert.equal(formatTimestamp(1e18), "—");
  assert.equal(formatGiB(1024 ** 2, "KiB"), "1.0");
  assert.equal(formatGiB(1024 ** 3, "B", 2), "1.00");
  assert.equal(formatGiB(-1, "B"), "—");
  assert.equal(formatRate(0), "0.0 KB/s");
  assert.equal(formatRate(1000), "1.0 MB/s");
  assert.equal(formatRate(-1), "—");
  assert.equal(formatUptime(null), "—");
  assert.equal(formatUptime(0), "0 秒");
  assert.equal(formatUptime(360, "compact"), "6 分");
  assert.equal(formatUptime(90000), "1 天 1 时");
  assert.equal(formatUptime(172800, "compact"), "2.0 天");
});

test("分段切换时保留来源到详情区域的关联", async () => {
  await render(h(SegmentedControl, {id:"sources", label:"采集来源", value:"ssh", controls:"details",
    options:[{value:"ssh",label:"SSH",id:"source-ssh"}], onChange:()=>{}}));
  const trigger = query("#sources #source-ssh");
  assert.equal(trigger.getAttribute("aria-controls"),"details");
  assert.equal(trigger.getAttribute("aria-pressed"),"true");
});

test("single-choice segments preserve native radio semantics and numeric values", async () => {
  const changes = [];
  await render(h(SegmentedControl, { label:"时间范围", radioName:"time", value:1,
    options:[{label:"一天",value:1},{label:"一周",value:7},{label:"一个月",value:30,disabled:true}],
    onChange: value => changes.push(value) }));
  assert.equal(query("legend").textContent, "时间范围");
  assert.equal(query("input:checked").name, "time");
  await click(query('input[value="30"]'));
  await click(query('input[value="7"]'));
  assert.deepEqual(changes, [7]);
  assert.equal(query("input:checked").value, "1");
});

test("feedback announces only the message and preserves the retry action", async () => {
  let retried = 0;
  await render(h(InlineNotice,{tone:"error",action:h("button",{onClick:()=>retried++},"重试")},"读取失败"));
  assert.equal(query('[role="alert"]').textContent,"读取失败");
  await click(query("button"));
  assert.equal(retried,1);
  await render(h(InlineNotice,{tone:"progress"},"加载中"));
  assert.equal(query('[role="status"]').textContent,"加载中");
  await render(h(InlineNotice,{tone:"warning",role:"none"},"静态说明"));
  assert.equal(query("[role]"),null);
  await render(h(EmptyState,{title:"正在读取",appearance:"plain",loading:true}));
  assert.ok(query('section[role="status"] [aria-hidden="true"]'));
});

test("plain settings keep native legend and fieldset with structured details", async () => {
  await render(h(FormSection,{legend:"详情布局",appearance:"plain",disabled:true},
    h(DetailList,{layout:"columns"},h("div",null,h("dt",null,"端口"),h("dd",null,"22")))));
  assert.equal(query("fieldset:disabled > legend").textContent,"详情布局");
  assert.equal(query('dl[data-layout="columns"] dt + dd').textContent,"22");
});

test("SearchToolbar 清空时保留筛选并将焦点还给输入框", async () => {
  const ref = createRef();
  function Sample() {
    const [query, setQuery] = useState("abc");
    return h(SearchToolbar, { label:"筛选", query, onQueryChange:setQuery, ref, search:{label:"设备",shortcut:"⌘ K"} },
      h("input", {type:"checkbox", defaultChecked:true}));
  }
  await render(h(Sample));
  assert.equal(query("kbd"), null);
  await click(clearButton());
  assert.equal(document.activeElement, ref.current);
  assert.equal(ref.current.value, "");
  assert.equal(query("kbd").textContent, "⌘ K");
  assert.ok(query("input[type=checkbox]").checked);
});

test("SortableSettingsList 跳过固定项、拒绝越界及跨组拖放，播报移动位置", async () => {
  const moves = [];
  const onMove = (...args) => moves.push(args);
  const items = [{key:"a",label:"甲"}, {key:"b",label:"乙",fixed:true}, {key:"c",label:"丙"}];
  await render(h("div", null, h(SortableSettingsList, {items,onMove}),
    h(SortableSettingsList, {items:[{key:"d",label:"丁"},{key:"e",label:"戊"}],onMove})));
  const first = query('[aria-label="上移甲"]');
  assert.equal(first.title, "上移甲");
  assert.equal(first.getAttribute("aria-disabled"), "true");
  await click(first);
  assert.equal(query('[aria-label="上移乙"]'), null);
  await click(query('[aria-label="上移丙"]'));
  assert.deepEqual(moves, [["c","a"]]);
  assert.equal(query('[role="status"]').textContent, "丙已移至第 1 位");
  const drag = (key, type) => act(() => {
    const event = new window.Event(type, {bubbles:true,cancelable:true});
    event.dataTransfer = {setData() {}};
    query('[data-key="'+key+'"]').dispatchEvent(event);
  });
  await drag("a","dragstart");
  await drag("d","drop");
  await drag("a","dragend");
  await drag("a","dragstart");
  await drag("b","drop");
  assert.equal(moves.length, 1);
  await drag("a","dragstart");
  await drag("c","dragover");
  assert.equal(query('[data-target=true]').dataset.key, "c");
  await drag("c","drop");
  assert.deepEqual(moves[1], ["a","c"]);
  assert.equal(query('[data-target=true]'), null);
});

test("Icon 使用相同的坐标系、线宽和装饰语义", async () => {
  for (const name of ["check","refresh","edit","close","trash","expand","info","chevronDown","external","search","copy"]) {
    await render(h(Icon, {name, size:14}));
    const svg=query("svg");
    assert.equal(svg.getAttribute("width"), "14");
    assert.equal(svg.getAttribute("viewBox"), "0 0 24 24");
    assert.equal(svg.getAttribute("stroke-width"), "1.8");
    assert.equal(svg.getAttribute("aria-hidden"), "true");
    assert(svg.querySelector("path").getAttribute("d"));
  }
});

test("HistoryChart 阶梯读数保留零值、单点、缺测与超时断点", async () => {
  const points = [10,0,null,40,50].map((value,i)=>({at:i===4?100:i,value}));
  const props = {label:"电量",from:0,to:100,interpolation:"step",fixedRange:true,gapMs:5,showPoints:true};
  await render(h(HistoryChart, {...props, points}));
  const svg=query("svg");
  assert.match(svg.querySelector("path").getAttribute("d"), /^M[^M]+H[^M]+V[^M]+M[^M]+M/);
  assert.equal(svg.querySelectorAll("circle").length,4);
  await press(svg,"Home");
  await press(svg,"ArrowRight");
  assert.equal(query("output strong").textContent,"0.0%");
  await press(svg,"ArrowRight");
  assert.equal(query("output strong").textContent,"未提供");
  await press(svg,"End");
  assert.equal(query("output strong").textContent,"50.0%");
  await render(h(HistoryChart, {...props,points:[points[2]],emptyText:"暂无电量"}));
  assert.equal(query('[role="status"]').textContent,"暂无电量");
  assert(!query("svg"));
});

test("HistoryChart 多条曲线分别断线，读数按同一时刻展示，负值和窄幅数据保留在轴内", async () => {
  const axis=historyAxis([-4,0,3,NaN]);
  assert(axis.min<=-4 && axis.max>=3 && axis.ticks.every(Number.isFinite));
  assert(historyAxis([92,93],true).min>80);
  const points=[{at:0,values:[1,-4]},{at:1,values:[null,0]},{at:2,values:[3,1]}];
  await render(h(HistoryChart,{points,from:0,to:2,axis,label:"流量",unit:"MB",detail:true,fixedRange:true,
    series:[{label:"上行",color:"red"},{label:"下行",color:"blue"}]}));
  const svg=query("svg");
  const paths=svg.querySelectorAll("path");
  assert.equal(paths.length,2);
  assert.equal(paths[0].getAttribute("d").split("M").length,3);
  assert.equal(paths[1].getAttribute("d").split("L").length,3);
  assert.doesNotMatch(svg.outerHTML,/NaN|Infinity/);
  await press(svg,"Home");
  assert.match(query("output").textContent,/下行-4 MB/);
  await press(svg,"ArrowRight");
  assert.match(query("output").textContent,/上行—下行0 MB/);
  assert.equal(query(".fh-history-chart__cursor").querySelectorAll("circle").length,1);
  await press(svg,"End");
  assert.match(query("output").textContent,/上行3 MB/);
});

test("ConfirmDialog 保留业务文案，初始焦点在安全操作", async () => {
  window.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  const dialog = busy=>h(ConfirmDialog,{open:true,title:"放弃修改？",cancelLabel:"继续编辑",confirmLabel:"放弃修改",
    busy,busyLabel:"处理中…",danger:true,onDismiss:()=>{},onConfirm:()=>{}}, "说明");
  await render(dialog(false));
  await frame();
  assert.equal(document.activeElement.textContent,"继续编辑");
  assert.equal(query("footer button:last-child").getAttribute("data-fh-variant"),"danger");
  await render(dialog(true));
  assert.equal(query("footer button:last-child").textContent,"处理中…");
});

test("Switch 受控切换，忙碌和禁用时阻止重复操作", async () => {
  const changes = [];
  const sample = props => h(Switch, {"aria-label":"同步", onChange:value=>changes.push(value), ...props});
  await render(sample({checked:false}));
  const button = query('[role="switch"]');
  await click(button);
  assert.equal(button.getAttribute("aria-checked"), "false");
  await render(sample({checked:true,loading:true}));
  assert.equal(button.getAttribute("aria-checked"), "true");
  assert.equal(button.getAttribute("aria-busy"), "true");
  assert.ok(button.disabled);
  await click(button);
  await render(sample({checked:true,disabled:true}));
  await click(button);
  await render(sample({checked:true}));
  await click(button);
  assert.deepEqual(changes,[true,false]);
});

test("ConfirmDialog 默认聚焦取消，忙时拦截 Esc、遮罩和重复确认", async () => {
  const actions = [];
  window.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  const sample = (busy,disabled) => h(ConfirmDialog, {open:true,busy,disabled,title:"确认",confirmLabel:"继续",
    onConfirm:()=>actions.push("confirm"), onDismiss:()=>actions.push("dismiss")}, "说明");
  await render(sample(false,true));
  await frame();
  assert.equal(document.activeElement.textContent, "取消");
  const confirm = query("footer button:last-child");
  assert.ok(confirm.disabled);
  await render(sample(false,false));
  await click(query("dialog"));
  assert.deepEqual(actions, []);
  await click(confirm);
  await render(sample(true,false));
  const dialog = query("dialog");
  const cancel = new window.Event("cancel", {cancelable:true});
  await act(() => { dialog.dispatchEvent(cancel); });
  assert.ok(cancel.defaultPrevented);
  await click(dialog);
  for (const button of dialog.querySelectorAll("button")) {
    assert.ok(button.disabled);
    await click(button);
  }
  assert.deepEqual(actions, ["confirm"]);
  await render(sample(false,false));
  await click(query("footer button"));
  assert.deepEqual(actions, ["confirm","dismiss"]);
});

test("DetailLayout exposes one header, semantic readings, controls and footer in order", async () => {
  await render(h(DetailLayout, {
    header:h("h1",null,"整机 CPU"),headerClassName:"cpu-heading","aria-label":"整机历史",
    summary:h(MetricSummary,{label:"区间摘要", items:[
      {label:"当前",value:0,detail:"12:00"},{label:"平均",value:null},{label:"峰值",value:"82%"},
    ]}),
    footer:h("footer",null,"每分钟采样"),
  }, h(TrendToolbar,{label:"查看范围",heading:"历史趋势"},h("button",null,"1 天"))));
  assert.equal(query(".cpu-heading h1").textContent,"整机 CPU");
  assert.deepEqual(Array.from(query("section").children, child=>child.tagName), ["HEADER","DL","DIV","FOOTER"]);
  assert.deepEqual(Array.from(document.querySelectorAll("dd strong"), el=>el.textContent),["0","—","82%"]);
  assert.equal(query('dl[aria-label="区间摘要"] dd span').textContent,"12:00");
  assert.equal(query('[role="group"][aria-label="查看范围"] h2').textContent,"历史趋势");
  await render(h(MetricSummary,{label:"空",items:[]}));
  assert.equal(query("dl"),null);
});

test("WidgetEditorLayout preserves the draft and keyboard focus as preview updates", async () => {
  function Example() {
    const [label,setLabel]=useState("CPU");
    return h(WidgetEditorLayout,{preview:h("strong",null,label)},
      h("main",null,h("button",{onClick:()=>setLabel("内存")},"切换指标")));
  }
  await render(h(Example));
  const button=query("main button");
  button.focus();
  await click(button);
  assert.equal(query('section[aria-label="卡片预览"] strong').textContent,"内存");
  assert.equal(document.activeElement,button);
});

test("WidgetCard 保持正文、页脚和标题操作独立，切换状态不替换根元素", async () => {
  const card = heading => h(WidgetCard, {as:"main",heading,
    actions:heading && h(StatusLabel, {tone:"warning"}, "过期")},
    h(WidgetCardBody,{tabIndex:0}, "数据"),h("footer",null,"页脚"));
  await render(card(null));
  const main = query("main");
  assert.equal(query(".fh-widget-card-head"),null);
  await render(card(h("strong",null,"监控")));
  assert.equal(query("main"),main);
  assert.equal(query(".fh-widget-card-head strong").textContent,"监控");
  assert.equal(query(".fh-status-label").textContent,"过期");
  assert.equal(query(".fh-status-label .fh-status-dot").getAttribute("aria-hidden"),"true");
  assert.equal(query(".fh-widget-card-body").nextElementSibling.tagName,"FOOTER");
});

test("Sparkline 只绘制窗口内读数，缺值和过长间隔分段，填充不相连", async () => {
  const points = [[-10,99],[0,2],[1,3],[2,null],[3,2],[4,5],[8,1],[9,2],[10,NaN]];
  await render(h(Sparkline,{points,windowSize:10,maxGap:2}));
  assert.equal(document.querySelectorAll("svg g").length,3);
  assert.match(query("g path").getAttribute("d"),/^M0\.00,/);
  assert.equal(query("svg").getAttribute("aria-hidden"),"true");
  assert.doesNotMatch(query("svg").outerHTML,/NaN|Infinity/);
  for(const part of document.querySelectorAll("svg g")){
    assert.equal(part.querySelectorAll("path").length,2);
    assert.ok(part.lastElementChild.getAttribute("d").startsWith("M"));
  }
});

test("Sparkline 的零值、单点、空态和并排渐变相互独立",async () => {
  await render(h("div",null,
    h(Sparkline,{points:[[0,0],[1,0]]}),h(Sparkline,{points:[[5,0]]}),
    h(Sparkline,{points:[[NaN,1],[2,null]]})));
  const [flat,single,empty]=document.querySelectorAll("svg");
  assert.equal(flat.querySelector("path[fill=none]").getAttribute("d"),"M0.00,11.00 112.00,11.00");
  assert.equal(single.querySelector("circle").getAttribute("cx"),"56.00");
  assert.ok(empty.querySelector("path[stroke-dasharray]"));
  assert.equal(new Set(Array.from(document.querySelectorAll("linearGradient"),g=>g.id)).size,3);
});

test("SettingRow 通过原生标签切换，禁用行不响应，样例不改变名称",async () => {
  const ref=createRef();
  const changes=[];
  await render(h(SettingRow,{ref,label:"CPU",sample:"24%",checked:false,onChange:v=>changes.push(v)}));
  assert.equal(query("label").htmlFor,ref.current.id);
  assert.equal(query("small").getAttribute("aria-hidden"),"true");
  await click(query("label"));
  await render(h(SettingRow,{ref,label:"CPU",checked:true,compact:true,disabled:true,onChange:v=>changes.push(v)}));
  await click(query("label"));
  assert.deepEqual(changes,[true]);
  assert.ok(query(".fh-setting-row--compact"));
});

test("WidgetPreviewCard defaults to inert and keeps the same node for preview controls",async()=>{
  await render(h(WidgetPreviewCard,{className:"example","data-folded":true},"卡片"));
  const card=query(".fh-widget-preview-card.example");
  assert.ok(card.hasAttribute("inert"));
  assert.equal(card.dataset.folded,"true");
  await render(h(WidgetPreviewCard,{interactive:true},"设置"));
  assert.equal(card,query(".fh-widget-preview-card"));
  assert.equal(card.hasAttribute("inert"),false);
});

test("Disclosure 保留原生开合、焦点与子表单，更新提示不会重置展开状态",async()=>{
  const ref=createRef(), changes=[];
  const view=hint=>h(Disclosure,{label:"诊断",hint,ref,onToggle:e=>changes.push(e.currentTarget.open)},
    h("input",{defaultValue:"初始"}));
  await render(view("等待"));
  const summary=query("summary");
  assert.equal(ref.current.open,false);
  assert.equal(summary.firstElementChild.getAttribute("aria-hidden"),"true");
  summary.focus();
  await click(summary);
  await act(()=>delay(5));
  query("input").value="草稿";
  await render(view("已读取"));
  assert.equal(ref.current.open,true);
  assert.equal(document.activeElement,summary);
  assert.equal(query("summary small").textContent,"已读取");
  await click(summary);
  await act(()=>delay(5));
  assert.deepEqual(changes,[true,false]);
  assert.equal(query("input").value,"草稿");
});

test("嵌套 Disclosure 只切换自身，可指定初始展开并省略提示",async()=>{
  await render(h(Disclosure,{label:"外层",open:true},h(Disclosure,{label:"内层"},"内容")));
  const outer=query("details"),inner=query("details details");
  assert.ok(outer.open && !inner.open);
  assert.equal(query("summary small"),null);
  await click(inner.querySelector("summary"));
  assert.ok(inner.open && outer.open);
  await click(outer.querySelector("summary"));
  assert.ok(!outer.open && inner.open);
});

test("页面导航区分未知、空列表和无计数，禁用项不触发选择", async () => {
  const choices = [];
  await render(h(SideNavigation, { mode: "pages", label: "范围", value: "a", onChange: v => choices.push(v),
    items: [{value:"a",label:"容器",count:0},{value:"b",label:"镜像",count:null,disabled:true},{value:"c",label:"设置"}] }));
  const [active, disabled, settings] = query('nav[aria-label="范围"]').querySelectorAll("button");
  assert.equal(active.getAttribute("aria-current"), "page");
  assert.equal(active.textContent, "容器0");
  assert.equal(disabled.textContent, "镜像—");
  assert.equal(settings.textContent, "设置");
  await click(disabled);
  await click(settings);
  assert.deepEqual(choices, ["c"]);
});

test("侧栏标签沿用 Tabs 的纵向键盘导航和面板关联", async () => {
  await render(h(Tabs, {defaultValue:"one",orientation:"vertical"},
    h(SideNavigation, {mode:"tabs",label:"编辑分区",items:[{value:"one",label:"基础"},{value:"two",label:"连接"}]}),
    h(Tabs.Panel, {value:"one"}, "名称"), h(Tabs.Panel, {value:"two"}, "地址")));
  await press(query('[role="tab"]'), "ArrowDown");
  assert.equal(document.activeElement.textContent, "连接");
  assert.equal(document.activeElement.getAttribute("aria-selected"), "true");
  assert.equal(document.activeElement.getAttribute("aria-controls"), query('[role="tabpanel"]').id);
});

test("列表按钮转发焦点，分组展开和详情操作不提交外层表单", async () => {
  const ref = createRef();
  let trigger;
  function Section() {
    const [open, setOpen] = useState(false);
    return h("form", {onSubmit: event => {event.preventDefault(); assert.fail("意外提交");}},
      h(ListAction, {ref,appearance:"row","aria-pressed":true,onClick:e=>{trigger=e.currentTarget;}}, "查看"),
      h(DisclosureButton, {expanded:open,"aria-controls":"content",onClick:()=>setOpen(!open)}, "分组"),
      h(DetailActions, {label:"详情操作",id:"content",hidden:!open}, h(Button,{disabled:true},"执行")));
  }
  await render(h(Section));
  await click(ref.current);
  assert.equal(trigger, ref.current);
  const toggle = query('[aria-controls="content"]');
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  await click(toggle);
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  assert.ok(toggle.querySelector(".fh-disclosure-chevron"));
  const group = query('[role="group"][aria-label="详情操作"]');
  assert.equal(group.hidden, false);
  assert.ok(group.querySelector("button").disabled);
  await click(toggle);
  assert.ok(group.hidden);
});

test("自动刷新在隐藏时停表，恢复时合并请求，卸载后不补发", async () => {
  const timers = new Map();
  let id = 0;
  window.setInterval = callback => { timers.set(++id, callback); return id; };
  window.clearInterval = key => timers.delete(key);
  function hide(hidden) {
    Object.defineProperty(document,"hidden",{configurable:true,value:hidden});
    document.dispatchEvent(new window.Event("visibilitychange"));
  }
  hide(true);
  const reads = [];
  const stop = pollWhileVisible(1000, () => new Promise(resolve => reads.push(resolve)));
  assert.equal(timers.size,0);
  assert.equal(reads.length,0);
  hide(false);
  assert.equal(timers.size,1);
  timers.get(id)();
  assert.equal(reads.length,1);
  hide(true);
  assert.equal(timers.size,0);
  hide(false);
  hide(true);
  hide(false);
  assert.equal(reads.length,1);
  reads[0]();
  await Promise.resolve();
  assert.equal(reads.length,2);
  hide(true);
  hide(false);
  stop();
  reads[1]();
  await Promise.resolve();
  hide(false);
  assert.equal(timers.size,0);
  assert.equal(reads.length,2);
});

test("首次读取、已有内容刷新与失败重试使用相同状态提示", async () => {
  let retries=0;
  const view=(loading,hasData,error)=>h(LoadFeedback,{loading,hasData,error,initialLabel:"正在读取…",retry:()=>retries++});
  await render(view(true,false));
  assert.equal(query('[role="status"]').textContent,"正在读取…");
  await render(view(true,true));
  assert.equal(query(".fh-notice"),null);
  await render(view(false,true,"读取失败"));
  assert.match(query('[role="status"]').textContent,/上次成功/);
  await click(query("button"));
  assert.equal(retries,1);
  await render(view(true,false,"读取失败"));
  assert.ok(query("button").disabled);
  assert.equal(query('[role="alert"]').textContent,"读取失败");
});

test("弹窗取消只发关闭请求，父组件可先确认草稿，再关闭并回焦", async () => {
  window.HTMLDialogElement.prototype.showModal = function() { this.open=true; this.querySelector("button").focus(); };
  window.HTMLDialogElement.prototype.close = function() { this.open=false; };
  let requests=0;
  const view=open=>h("main",null,h("button",{id:"owner"},"编辑"),
    h(DialogShell,{open,title:"编辑内容",onOpenChange:next=>{assert.equal(next,false);requests++;}},h("input")));
  await render(view(false));
  const owner=query("#owner");
  owner.focus();
  await render(view(true));
  await frame();
  const dialog=query("dialog");
  await click(dialog);
  assert.equal(requests,0);
  const cancel=new window.Event("cancel",{cancelable:true});
  await act(()=>dialog.dispatchEvent(cancel));
  assert.equal(cancel.defaultPrevented,true);
  assert.equal(requests,1);
  assert.ok(dialog.open);
  await render(view(false));
  await frame();
  assert.equal(document.activeElement,owner);
  assert.equal(requests,1);
});

test("百分比允许多核读数，内存和镜像分别使用二进制和十进制", () => {
  assert.equal(formatPercent(0),"0.0%");
  assert.equal(formatPercent(182.57),"182.6%");
  assert.equal(formatPercent(99.9,0),"100%");
  assert.equal(formatPercent(null,1,"采样中"),"采样中");
  assert.equal(formatPercent(-1),"—");
  assert.equal(formatBytes(0,"memory"),"0 MiB");
  assert.equal(formatBytes(1024**3,"memory"),"1.00 GiB");
  assert.equal(formatBytes(10**9,"decimal"),"1.00 GB");
  assert.equal(formatBytes(NaN,"decimal","未知"),"未知");
});

test("连续保存串行合并，旧写入失败也不覆盖最新快照，重试只写最后一份", async () => {
  const writes=[];
  let settings;
  function View() {
    settings=useSettingsSave(value=>new Promise((resolve,reject)=>writes.push({value,resolve,reject})));
    return null;
  }
  await render(h(View));
  await act(()=>{void settings.save(1);void settings.save(2);void settings.save(3);});
  assert.equal(settings.state,"saving");
  assert.deepEqual(writes.map(w=>w.value),[1]);
  await act(()=>writes[0].reject(Error("old")));
  assert.deepEqual(writes.map(w=>w.value),[1,3]);
  assert.equal(settings.state,"saving");
  await act(()=>writes[1].reject(Error("offline")));
  assert.equal(settings.state,"failed");
  await act(()=>settings.retry());
  assert.equal(writes[2].value,3);
  await act(()=>writes[2].resolve());
  assert.equal(settings.state,"idle");
});

test("查询共享同一在途读取，切换目标忽略旧结果，暂停保留原行",async()=>{
  let result;
  const pending=[];
  const read=()=>new Promise(resolve=>pending.push(resolve));
  function View({id,enabled=true}) {
    result=useQueryRead({key:id,read,enabled});
    return h("div",null,result.data);
  }
  await render(h(View,{id:"a"}));
  await act(()=>result.retry());
  assert.equal(pending.length,1);
  await render(h(View,{id:"b"}));
  await act(()=>pending[1]("乙"));
  await act(()=>pending[0]("甲"));
  assert.equal(result.data,"乙");
  await render(h(View,{id:"b",enabled:false}));
  assert.equal(result.data,"乙");
  await render(h(View,{id:"a"}));
  assert.equal(result.data,undefined);
  await act(()=>root.render(null));
  await act(()=>pending[2]("晚到"));
});

test("通知刷新重置计时，旧定时器不能清掉新提示，告警保留到手动关闭",async()=>{
  let feedback;
  const timers=[];
  window.setTimeout=(fn,ms)=>{timers.push({fn,ms});return timers.length;};
  window.clearTimeout=()=>{};
  function View(){feedback=useNotice();return h(NoticeBanner,feedback);}
  await render(h(View));
  await act(()=>feedback.notify("保存完成","success"));
  await act(()=>feedback.notify("再次保存","success"));
  assert.deepEqual(timers.map(x=>x.ms),[4000,4000]);
  await act(()=>timers[0].fn());
  assert.equal(query('[role=status]').textContent,"再次保存");
  await act(()=>feedback.notify("需要注意","warning"));
  await act(()=>timers[1].fn());
  assert.equal(query('[role=alert]').textContent,"需要注意");
  assert.equal(timers.length,2);
  await click(query('[aria-label="关闭通知"]'));
  assert.equal(query(".fh-notice"),null);
});

test("慢读取完成后才计时，隐藏取消定时，重新显示立即读取", async t=>{
  const timers=new Map(), reads=[];
  let sequence=0;
  t.mock.method(globalThis,"setTimeout",(fn,ms)=>{timers.set(++sequence,{fn,ms});return sequence;});
  t.mock.method(globalThis,"clearTimeout",id=>timers.delete(id));
  const stop=pollWhileVisible(5000,()=>new Promise(resolve=>reads.push(resolve)),{afterRead:true});
  assert.equal(timers.size,0);
  reads[0]();await Promise.resolve();
  assert.equal(timers.get(sequence).ms,5000);
  const hide=value=>{
    Object.defineProperty(document,"hidden",{value,configurable:true});
    document.dispatchEvent(new window.Event("visibilitychange"));
  };
  hide(true);assert.equal(timers.size,0);
  hide(false);assert.equal(reads.length,2);
  stop();reads[1]();await Promise.resolve();
  assert.equal(timers.size,0);
});

test("同步连点只执行一次，失败后释放锁，不自动重试", async () => {
  const {useExclusiveAction} = await import('../dist/index.js');
  let action, attempts = 0, finish;
  function Example() {
    action = useExclusiveAction();
    return h("button", {disabled:action.busy});
  }
  await render(h(Example));
  let request;
  await act(async () => {
    request = action.run(() => {attempts++; return new Promise(resolve => { finish = resolve; });});
    await action.run(() => {attempts++;});
  });
  assert.equal(attempts,1);
  assert.equal(query('button').disabled,true);
  await act(async () => { finish(); await request; });
  await act(async () => { await assert.rejects(action.run(()=>{throw Error("failed");}), /failed/); });
  await act(async () => action.run(()=>{attempts++;}));
  assert.equal(attempts,2);
  assert.equal(query('button').disabled,false);
});

test("搜索快捷键忽略输入法、重复与打开的对话框", async () => {
  await render(h('div',null,h(SearchInput,{searchShortcut:true}),h('dialog')));
  const field=query('input');
  field.getClientRects=()=>[{}];
  const press=(extra={})=>window.dispatchEvent(new window.KeyboardEvent('keydown',{key:'k',metaKey:true,cancelable:true,...extra}));
  for(const extra of [{isComposing:true},{keyCode:229},{repeat:true},{shiftKey:true},{altKey:true}]) assert.equal(press(extra),true);
  query('dialog').open=true;
  assert.equal(press(),true);
  query('dialog').open=false;
  assert.equal(press(),false);
  assert.equal(document.activeElement,field);
});

test("详情回到重建后的同一行，记录消失回到筛选框，保留新焦点", async () => {
  const {useListReturn}=await import('../dist/index.js');
  let nav, frame, top;
  const ref=createRef();
  window.requestAnimationFrame=fn=>{frame=fn;return 1;};
  window.scrollTo=opts=>{top=opts.top;};
  function Rows({id}) {
    nav=useListReturn(ref,'data-item','#filter');
    return h('section',{ref},h('input',{id:'filter'}),h('button',{key:id,'data-item':id}),h('button',{id:'new'}));
  }
  await render(h(Rows,{id:'a'}));
  window.scrollY=123;nav.remember('a');
  await render(h(Rows,{id:'b'}));await render(h(Rows,{id:'a'}));
  nav.restore(true); frame();
  assert.equal(document.activeElement,query('[data-item=a]'));
  assert.equal(top,123);
  await render(h(Rows,{id:'b'}));nav.restore(true);frame();
  assert.equal(document.activeElement,query('#filter'));
  nav.restore(true);query('#new').focus();frame();
  assert.equal(document.activeElement,query('#new'));
});

test("耗时和数值共用精度及空值约定",async()=>{
  const {formatNumber,formatElapsed}=await import('../dist/index.js');
  assert.deepEqual([formatNumber(1234.562,2),formatNumber(null),formatElapsed(-1),formatElapsed(1310)],['1,234.56','—','0.0 秒','1.3 秒']);
});
