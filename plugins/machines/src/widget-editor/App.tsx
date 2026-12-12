import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Combobox, DisclosureChevron, Field } from '@flowhub/plugin-common/react';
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

function widgetConfig({ row, selected, order }: EditorState): MachineWidgetConfig {
  const metrics = selected.filter((key): key is MachineMetricKey => key !== 'expiry' && key !== 'country');
  return {
    view: 'machine', row, metrics,
    showCountry: selected.includes('country'),
    showExpiry: selected.includes('expiry'),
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
  if (key === 'traffic') return traffic(row.traffic, Date.now(), row.status).label;
  const value = row.values?.[key];
  if (value == null || !Number.isFinite(value)) return '—';
  if (key === 'load') return value.toFixed(1);
  if (key === 'uptime') return (value / 86400).toFixed(1) + ' 天';
  if (key === 'rx' || key === 'tx') return value >= 1000 ? (value / 1000).toFixed(1) + ' MB/s' : value.toFixed(1) + ' KB/s';
  return Math.round(value) + '%';
}

export function App() {
  const [state, setState] = useState(INITIAL_STATE);
  const [sorting, setSorting] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [compare, setCompare] = useState(false);
  const [title, setTitle] = useState('');
  const original = useRef(INITIAL_STATE);
  const current = useRef(state);
  current.current = state;

  useEffect(() => {
    window.FlowHubWidget.onInit(({ snapshot, config, title }) => {
      const rows = snapshot?.rows ?? [];
      const requested = config?.row || rows[0]?.id || '';
      const initial: EditorState = {
        row: rows.some(item => item.id === requested) ? requested : '',
        rows, selected: selectedOptionsFromConfig(config), initialized: true,
        order: Array.isArray(config?.displayOrder) ? displayOrder(config.displayOrder) : undefined,
      };
      original.current = initial;
      setState(initial);
      setTitle(title || '');
      setSorting(false);
      setCompare(false);
    });
    window.FlowHubWidget.editor(() => {
      const error = errorFor(current.current);
      if (error) throw new Error(error);
      return widgetConfig(current.current);
    });
  }, []);

  if (!state.initialized) return <p role="status">{EDITOR_LABELS.loading}</p>;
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
  // In the original two-block layout, rates precede the load/uptime summary.
  const compactRates = !selected.includes('traffic') && !(selected.includes('expiry') && expiry(row?.expiresAt))
    && (selected.includes('tx') || selected.includes('rx')) && (selected.includes('load') || selected.includes('uptime'));
  const order = state.order ?? displayOrder(compactRates ? ['tx', 'rx'] : undefined);

  return <main className="widget-editor">
    <Field label={EDITOR_LABELS.machine} htmlFor="machine-row">
      <Combobox id="machine-row" value={state.row} options={machineOptionsFromRows(state.rows)}
        onChange={value => change({ row: value })} placeholder="输入机器名称、来源或状态"
        emptyMessage="没有匹配的机器" ariaLabel={EDITOR_LABELS.machine} disabled={!state.rows.length} />
    </Field>
    <section className="editor-preview" aria-label="卡片预览">
      <div className="preview-toolbar">
        <div className="flex">
          <Button size="xs" variant="ghost" aria-pressed={!compare} onClick={() => { setCompare(false); setExpanded(true); }}>实时预览</Button>
          <Button size="xs" variant="ghost" aria-pressed={compare} onClick={() => { setCompare(true); setExpanded(true); }}>修改前</Button>
        </div>
        <Button size="xs" variant="ghost" aria-expanded={expanded} aria-controls="card-preview"
          aria-label={expanded ? '收起预览' : '展开预览'} onClick={() => setExpanded(!expanded)}>
          {expanded ? '220 × 130' : '展开'}<DisclosureChevron />
        </Button>
      </div>
      <div className="preview-card" id="card-preview" hidden={!expanded}>
        {preview.row ? <Card context={{ config: widgetConfig(preview), title, snapshot: { rows: preview.rows }, preview: true }} />
          : <span className="m-auto">{EDITOR_LABELS.selectMachine}</span>}
      </div>
    </section>
    <div className="editor-controls">
      <div className="editor-actions">
        <b>显示预设</b><small>{preset ? '' : '自定义 · '}已选 {selected.length} 项</small>
        <Button variant="ghost" size="xs" onClick={() => change({ selected: selectedOptionsFromConfig(undefined), order: undefined })}>恢复默认</Button>
      </div>
      <div className="presets grid grid-cols-3 gap-2">
        {presets.map(item => <Button size="xs" key={item.title} aria-pressed={preset === item}
          onClick={() => change({ selected: item.keys })}>{item.title}</Button>)}
      </div>
      <div className="editor-actions">
        <b>{sorting ? '卡片顺序' : EDITOR_LABELS.metrics}</b>
        <Button variant="ghost" size="xs" aria-pressed={sorting} onClick={() => setSorting(!sorting)}>
          {sorting ? '完成排序' : '调整顺序'}
        </Button>
      </div>
      {error && <p className="widget-editor__status" data-tone="error" role="alert">{error}</p>}
      {sorting ? <MetricOrder order={order} selected={selected} onMove={order => change({ order })} onToggle={toggle} />
        : optionGroups.map(({ title, keys }) => <fieldset className="option-group" key={title}>
            <legend>{title}</legend>
            <div className="widget-editor__metric-grid">
              {keys.map(key => {
                const value = sample(row, key);
                return <Checkbox key={key} checked={selected.includes(key)} aria-label={optionLabels[key]}
                  containerClassName={key === 'traffic' ? 'traffic-option' : ''}
                  label={<>{optionLabels[key]}<small aria-hidden="true" title={value}>{value}</small></>}
                  onChange={checked => toggle(key, checked)} />;
              })}
            </div>
          </fieldset>)}
    </div>
  </main>;
}
