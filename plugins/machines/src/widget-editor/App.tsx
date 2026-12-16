import { useEffect, useRef, useState } from 'react';
import { publishWidgetDraft, formatUptime, formatRate, InlineNotice, Button, SettingRow, Combobox, DisclosureChevron, Field, Tabs, WidgetEditorFields, WidgetPreviewToolbar, WidgetEditorLayout, WidgetPreviewCard } from '@flowhub/plugin-common/react';
import { Card } from '../widget/CardContent';
import { expiry, flag, traffic } from '../widget/metadata.cjs';
import { displayOrder } from '../widget/order';
import { MetricOrder } from './MetricOrder';
import {
  EDITOR_LABELS, machineOptionsFromRows, optionGroups, optionLabels, presets, selectedOptionsFromConfig,
} from './options';
import type {
  DisplayOptionKey, EditorState, MachineMetricKey, MachineRow, MachineWidgetConfig,
} from './types';

const INITIAL_STATE: EditorState = { row: '', rows: [], selected: [], initialized: false };

function widgetConfig({ row, selected, order, useStandardSize }: EditorState): MachineWidgetConfig {
  const metrics = selected.filter((key): key is MachineMetricKey => key !== 'expiry' && key !== 'country');
  return {
    view: 'machine', row, metrics,
    showCountry: selected.includes('country'),
    showExpiry: selected.includes('expiry'),
    ...(useStandardSize && { useStandardSize }),
    ...(order && { displayOrder: order }),
  };
}

function errorFor(state: EditorState): string {
  if (!state.rows.length) return EDITOR_LABELS.noMachines;
  if (!state.row) return EDITOR_LABELS.selectMachine;
  if (!widgetConfig(state).metrics.length) return EDITOR_LABELS.selectMetric;
  return '';
}

function sample(row: MachineRow | undefined, key: DisplayOptionKey) {
  if (!row) return '';
  if (key === 'country') return flag(row.countryCode);
  if (key === 'expiry') {
    const info = expiry(row.expiresAt);
    if (!info) return '未设置';
    if (info.expired) return '已过期';
    return info.text.replace(/^剩余 (\d+ \S+).*$/, '$1');
  }
  if (key === 'traffic') {
    const { label } = traffic(row.traffic, Date.now(), row.status);
    return label.replace(/^(已采集|估算已用|共享剩余|剩余) ([\d.,]+)(?:\/[\d.,]+)? (GiB|GB)$/, '$2 $3');
  }
  const value = row.values?.[key];
  if (value == null || !Number.isFinite(value)) return '—';
  if (key === 'load') return value.toFixed(1);
  if (key === 'uptime') return formatUptime(value, 'compact');
  if (key === 'rx' || key === 'tx') return formatRate(value);
  return Math.round(value) + '%';
}

export function App() {
  const [state, setState] = useState(INITIAL_STATE);
  const [sorting, setSorting] = useState(false);
  const [hostSize, setHostSize] = useState<{ width: number; height: number }>();
  const [readHistory, setReadHistory] = useState(false);
  const [folded, setFolded] = useState(false);
  const initialTitle = useRef('');
  const [compare, setCompare] = useState(false);
  const [title, setTitle] = useState('');
  const original = useRef(INITIAL_STATE);
  const current = useRef(state);
  current.current = state;

  useEffect(() => {
    window.FlowHubWidget.onInit(({ snapshot, config, title, preview, cardSize }) => {
      const rows = snapshot?.rows ?? [];
      const requested = config?.row || rows[0]?.id || '';
      const initial: EditorState = {
        row: rows.some(item => item.id === requested) ? requested : '',
        rows, selected: selectedOptionsFromConfig(config), initialized: true,
        order: Array.isArray(config?.displayOrder) ? displayOrder(config.displayOrder) : undefined,
      };
      original.current = initial;
      setState(initial);
      setHostSize(cardSize);
      setReadHistory(!preview);
      initialTitle.current = title || '';
      setTitle(initialTitle.current);
      setSorting(false);
      setCompare(false);
    });
    window.FlowHubWidget.editor(() => {
      const error = errorFor(current.current);
      if (error) throw new Error(error);
      return widgetConfig(current.current);
    });
    const token = new URLSearchParams(location.hash.slice(1)).get('flowhubWidgetToken');
    const receive = (event: MessageEvent) => {
      if (event.source !== parent || !token || event.data?.token !== token || event.data.type !== 'flowhub:widget-editor-change') return;
      const change = event.data.change;
      if (change?.reset) reset();
      if (typeof change?.title === 'string') setTitle(change.title);
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);

  useEffect(() => {
    if (!state.initialized) return;
    // Selection is a set. Only displayOrder determines placement on the card.
    const config = widgetConfig(state);
    publishWidgetDraft({ ...config, metrics: [...config.metrics].sort(), displayOrder: displayOrder(state.order) });
  }, [state]);

  function reset() {
    setCompare(false);
    setFolded(false);
    setState(prev => ({ ...prev, selected: selectedOptionsFromConfig(undefined), order: undefined, useStandardSize: false }));
  }

  if (!state.initialized) return <InlineNotice tone="progress" appearance="plain">{EDITOR_LABELS.loading}</InlineNotice>;
  const error = errorFor(state);
  const row = state.rows.find(item => item.id === state.row);
  const preview = compare ? original.current : state;
  const selected = state.selected;
  const preset = presets.find(item => item.keys.length === selected.length && item.keys.every(key => selected.includes(key)));
  const change = (patch: Partial<EditorState>) => {
    setCompare(false);
    setState(prev => ({ ...prev, ...patch }));
  };
  const toggle = (key: DisplayOptionKey, checked: boolean) => {
    change({ selected: checked ? [...selected, key] : selected.filter(item => item !== key) });
  };
  const order = state.order ?? displayOrder();
  const customSize = hostSize && (hostSize.width !== 240 || hostSize.height !== 218);
  const compact = customSize && !preview.useStandardSize && hostSize.width <= 280 && hostSize.height <= 340;
  const size = compact ? hostSize : { width: 240, height: 218 };
  const options = machineOptionsFromRows(state.rows);
  const region = row?.countryCode && /^[A-Z]{2}$/.test(row.countryCode)
    ? new Intl.DisplayNames(['zh-CN'], { type: 'region' }).of(row.countryCode) : '';
  const description = options.find(o => o.value === row?.id)?.label.slice((row?.name.length ?? 0) + 3);
  const choice = (key: DisplayOptionKey) => {
    const value = sample(row, key);
    return <SettingRow key={key} checked={selected.includes(key)} aria-label={optionLabels[key]}
      label={optionLabels[key]} sample={value}
      onChange={checked => toggle(key, checked)} />;
  };

  return <WidgetEditorLayout className="widget-editor" previewClassName="editor-preview"
    preview={<>
      <WidgetPreviewToolbar original={compare} onChange={setCompare}/>
      <WidgetPreviewCard interactive className="preview-card" style={{ width: size.width, height: size.height }} data-folded={folded}
        data-compact={size.width < 220 || size.height <= 178}>
        {preview.row ? <Card readHistory={readHistory} context={{ config: widgetConfig(preview), title: compare ? initialTitle.current : title,
          snapshot: { rows: preview.rows }, preview: true }} /> : <span className="m-auto">{EDITOR_LABELS.selectMachine}</span>}
        {preview.row && <div className="preview-tools">
          <Button variant="ghost" aria-label={folded ? '展开预览' : '收起预览'} aria-expanded={!folded} onClick={() => setFolded(!folded)}><DisclosureChevron /></Button>
          <Button variant="ghost" aria-label="选择目标机器" onClick={() => document.getElementById('machine-row')?.focus()}>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
              <path d="M1 4h4m3 0h7M1 12h7m3 0h4"/><circle cx="6.5" cy="4" r="1.5"/><circle cx="9.5" cy="12" r="1.5"/>
            </svg>
          </Button>
        </div>}
      </WidgetPreviewCard>
      <div className="preview-size">
        <span>{customSize && !compact && !preview.useStandardSize ? '预览尺寸' : '卡片尺寸'}　{size.width} × {size.height} px</span>
        {customSize && <Button size="xs" variant="ghost"
          onClick={() => change({ useStandardSize: !state.useStandardSize })}>
          {state.useStandardSize ? `保留原尺寸 ${hostSize.width} × ${hostSize.height}` : '改用标准尺寸 240 × 218'}
        </Button>}
      </div>
    </>}>
    <WidgetEditorFields className="editor-controls">
      <Field label={EDITOR_LABELS.machine} htmlFor="machine-row">
        <div className="machine-choice">
          <Combobox id="machine-row" value={state.row} options={options}
            onChange={value => change({ row: value })} placeholder="输入机器名称、来源或状态"
            emptyMessage="没有匹配的机器" ariaLabel={EDITOR_LABELS.machine} disabled={!state.rows.length} />
          {row && <div className="machine-selection" aria-hidden="true">
            {flag(row.countryCode) && <span>{flag(row.countryCode)}</span>}
            <strong>{row.name}</strong><small>{[region, description].filter(Boolean).join(' · ')}</small>
          </div>}
        </div>
      </Field>
      <div className="editor-actions">
        <b>显示预设</b><small>{preset ? '' : '自定义 · '}已选 {selected.length} 项</small>
      </div>
      <div className="presets grid grid-cols-3 gap-2">
        {presets.map((item, i) => <Button size="xs" key={item.title} aria-pressed={preset === item}
          onClick={() => change({ selected: item.keys })}>
          <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none" strokeLinecap="round" aria-hidden="true">
            <path d="M1.5 2.5h13v11h-13z"/><path d={['M4 6h8M4 9h4','M4 5h8M4 8h8M4 11h5','M4 5h8M4 8h3m2 0h3M4 11h3m2 0h3'][i]}/>
          </svg>{item.title}</Button>)}
      </div>
      <Tabs className="option-layout" value={sorting ? 'order' : 'select'} onValueChange={value => setSorting(value === 'order')}>
        <Tabs.List aria-label="指标编辑方式">
          <Tabs.Trigger value="select">
            <svg aria-hidden="true" viewBox="0 0 16 16"><rect x="2" y="2" width="12" height="12" rx="3"/><path d="m5 8 2 2 4-4"/></svg>
            分组勾选
          </Tabs.Trigger>
          <Tabs.Trigger value="order">
            <svg aria-hidden="true" viewBox="0 0 16 16"><path d="M4 13V3m-3 3 3-3 3 3m5-3v10m-3-3 3 3 3-3"/></svg>
            调整顺序
          </Tabs.Trigger>
        </Tabs.List>
        {error && <InlineNotice className="widget-editor__status" tone="error">{error}</InlineNotice>}
        <Tabs.Panel value="order">
          <div className="order-flag">{choice('country')}</div>
          <MetricOrder order={order} selected={selected} sample={key => sample(row, key)} onMove={order => change({ order })} onToggle={toggle} />
        </Tabs.Panel>
        <Tabs.Panel value="select">{optionGroups.map(({ title, keys }) => <fieldset className="option-group" key={title}>
          <legend>{title}</legend>
          <div className="widget-editor__metric-grid">{keys.map(choice)}</div>
        </fieldset>)}</Tabs.Panel>
      </Tabs>
      {!hostSize && !new URLSearchParams(location.hash.slice(1)).has('flowhubWidgetToken') &&
        <Button variant="ghost" onClick={reset}>恢复默认</Button>}
    </WidgetEditorFields>
  </WidgetEditorLayout>;
}
