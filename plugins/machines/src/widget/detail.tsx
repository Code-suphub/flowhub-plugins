import './detail-styles.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, DialogShell, HistoryChart } from '@flowhub/plugin-common/react';
import type { FlowHubWidgetApi, WidgetContext, WidgetDetail } from './types';
import { HISTORY_METRICS, HISTORY_METRIC_KEYS, HISTORY_RANGES, type HistoryMetric } from '../monitoring/history-metrics';

type HistoryResult = { unit?: string; data?: Array<[number, number | null]>; error?: string; attempts?: number; successfulAttempts?: number; validSamples?: number };

function initialRange() {
  const range = new URLSearchParams(location.search).get('range');
  return HISTORY_RANGES.some(option => option.value === range) ? range! : '86400';
}

function sampleTime(at?: string | number | null) {
  const time = at == null ? NaN : new Date(at).getTime();
  return Number.isFinite(time) ? new Date(time) : null;
}

const shortTime = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function chartAxis(values: number[], metric: HistoryMetric) {
  const low = Math.min(...values), high = Math.max(...values);
  const zoomed = metric === 'memory' || metric === 'disk';
  const padding = zoomed ? Math.max(1, (high - low) * 0.1) : Math.max(0.1, high * 0.08);
  const floor = zoomed ? Math.max(0, low - padding) : Math.min(0, low);
  const ceiling = Math.max(high + padding, floor + padding);
  const ideal = (ceiling - floor) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(ideal));
  const step = ([1, 2, 2.5, 5, 10].find(value => value * magnitude >= ideal) ?? 10) * magnitude;
  const first = Math.floor(floor / step), last = Math.ceil(ceiling / step);
  const ticks = Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(10)));
  return { min: ticks[0], max: ticks.at(-1)!, ticks };
}

function Chart({ metric, result, from, to, onZoom }: {
  metric: HistoryMetric; result?: HistoryResult; from: number; to: number; onZoom?: () => void;
}) {
  const label = HISTORY_METRICS[metric];
  const points = (result?.data ?? []).filter(([at]) => Number.isFinite(at))
    .map(([at, value]) => ({ at: at * 1000, value })).sort((a, b) => a.at - b.at);
  const values = points.map(point => point.value).filter((value): value is number => value !== null && Number.isFinite(value));
  const latest = values.at(-1);
  const empty = !result ? '正在读取历史…' : result.attempts === 0 ? '这个时间范围没有采集记录。' : result.attempts && result.successfulAttempts === 0 ? `这个时间范围的 ${result.attempts} 次采集均失败，没有有效指标。` : '这个时间范围没有这项指标的有效采样。';
  return <section className="chart-card" data-metric={metric}>
    <div className="chart-head">
      <div>
        <h2><i aria-hidden="true" />{label}</h2>
        <div className="chart-latest">
          {latest === undefined ? <span className="chart-missing">暂无数据</span> : <>
            <span className="sr-only">区间最近读数 </span>{latest.toFixed(2)}<span className="chart-unit">{result?.unit}</span>
          </>}
        </div>
      </div>
      {onZoom && latest !== undefined ? <Button size="xs" variant="ghost" aria-label={`放大${label}历史曲线`} aria-haspopup="dialog" onClick={onZoom}>放大</Button> : null}
    </div>
    {latest === undefined
      ? <div className="chart-empty" role={result?.error ? 'alert' : 'status'}>{result?.error || empty}</div>
      : <HistoryChart points={points} from={from} to={to} fixedRange detail
          axis={chartAxis(values, metric)} height={onZoom ? 144 : 256}
          gapMs={Infinity} unit={result?.unit ?? ''} label={`${label}历史曲线`}
          formatValue={point => `${point.value!.toFixed(2)}${result?.unit ? ' ' + result.unit : ''}`} />}
  </section>;
}

function Detail({ context }: { context: WidgetContext }) {
  const [range, setRange] = useState(initialRange);
  const [results, setResults] = useState<Record<string, HistoryResult>>({});
  const [rangeEnd, setRangeEnd] = useState(Date.now);
  const [loading, setLoading] = useState(false);
  const [zoom, setZoom] = useState<HistoryMetric | null>(null);
  const row = (context.config?.row as string) || context.snapshot?.rows?.[0]?.id || ''; const name = context.title || context.snapshot?.rows?.find((item) => item.id === row)?.name || '机器详情';
  const request = useRef(0);
  const detailRequest = useRef(0);
  const selected = context.snapshot?.rows?.find(item => item.id === row);
  const snapshot = useRef(context.snapshot);
  snapshot.current = context.snapshot;
  const [detail, setDetail] = useState<{ key: string; value?: WidgetDetail; error?: string } | null>(null);
  const loadDetail = useCallback(async () => {
    const token = ++detailRequest.current;
    setDetail({ key: row });
    try {
      let value: WidgetDetail;
      if (context.preview) {
        const target = snapshot.current?.rows?.find(item => item.id === row);
        if (!target) throw Error('目标已移除，请重新选择机器');
        value = { row: target, machineId: target.machineId ?? target.id, address: target.address, port: target.port };
      } else value = await bridge.invoke({ action: 'detail', row }) as WidgetDetail;
      if (token === detailRequest.current) setDetail({ key: row, value });
    } catch (error) {
      if (token === detailRequest.current) setDetail({ key: row, error: `机器信息读取失败：${String(error)}` });
    }
  }, [context.preview, row, selected?.at]);
  useEffect(() => { void loadDetail(); return () => { detailRequest.current++; }; }, [loadDetail]);
  const load = useCallback(async () => {
    const token = ++request.current;
    const end = Date.now();
    setLoading(true);
    setRangeEnd(end);
    setResults({});
    try {
      const entries = await Promise.all(HISTORY_METRIC_KEYS.map(async (metric): Promise<[string, HistoryResult]> => {
        try {
        const result = context.preview
          ? {
              unit: metric === 'rx' || metric === 'tx' ? 'KB/s' : metric === 'load' ? '' : '%',
              data: Array.from({ length: 90 }, (_, index) => [
                end / 1000 - Number(range) + index * Number(range) / 89,
                index > 35 && index < 43 ? null : Math.max(0, metric === 'load' ? 1 + Math.sin(index / 8) : 40 + 20 * Math.sin(index / 8)),
              ] as [number, number | null]),
            }
          : await bridge.invoke({ action: 'history', row, metric, seconds: Number(range) });
        return [metric, result as HistoryResult];
        } catch (error) {
          return [metric, { error: `历史读取失败：${String(error)}` }];
        }
      }));
      if (token === request.current) setResults(Object.fromEntries(entries));
    } finally {
      if (token === request.current) setLoading(false);
    }
  }, [context.preview, context.snapshot, range, row]);
  useEffect(() => { void load(); return () => { request.current++; }; }, [load]);
  const current = detail?.key === row ? detail : null;
  const info = current?.value;
  const target = selected ?? info?.row;
  const collectionError = target?.status === 'healthy' ? null : selected?.error || ((!selected || selected.at === info?.row.at) ? info?.row.error : null);
  const removed = !!context.snapshot?.rows && !selected;
  const machineId = removed ? null : info?.machineId;
  const editUrl = machineId ? `machines.html?widgetSettings=1&row=${encodeURIComponent(machineId)}&machineTab=connection&returnRange=${encodeURIComponent(range)}${location.hash}` : null;
  const status = target?.statusLabel || ({ healthy: '采集正常', error: '采集失败', stale: '数据已过期', unknown: '尚未采集' } as Record<string, string>)[target?.status ?? 'unknown'] || '尚未采集';
  const success = sampleTime(info?.collection ? info.collection.lastSuccessAt : target?.at);
  const attempt = sampleTime(info?.collection?.lastAttemptAt);
  const separateAttempt = attempt && attempt.getTime() !== success?.getTime() ? attempt : null;
  const error = current?.error || info?.connectionError;
  const statusKind = target?.status ?? 'unknown';
  const end = Math.max(rangeEnd, ...Object.values(results).map(result => (result.data?.at(-1)?.[0] ?? 0) * 1000));
  const start = Math.min(rangeEnd - Number(range) * 1000, ...Object.values(results).map(result => (result.data?.[0]?.[0] ?? Infinity) * 1000));
  const statusTimeLabel = info?.collection ? '最近成功' : '最近采样';
  return <>
    <header className="machine-detail-header">
      <div className="machine-detail-heading">
        <div className="machine-detail-title">
          <h1>{name}</h1><span className="collection-status" data-status={statusKind}>{status}</span>
        </div>
        {editUrl ? <a href={editUrl} className="machine-edit">编辑机器</a> : null}
      </div>
      <div className="machine-detail-meta">
        <span>
          <code>{info?.address || (current?.error ? '读取失败' : info ? '未配置' : '读取中…')}</code>
          {info?.port ? <span className="connection-port">端口 {info.port}</span> : null}
        </span>
        {target?.source && <span>{target.source}</span>}
        <span>{statusTimeLabel} {success
          ? <time dateTime={success.toISOString()} title={success.toLocaleString()}>{shortTime.format(success)}</time>
          : '暂无记录'}</span>
      </div>
      {separateAttempt && <details className="collection-details">
        <summary>采集详情</summary>
        <div>最近尝试 <time dateTime={separateAttempt.toISOString()}>{separateAttempt.toLocaleString()}</time></div>
      </details>}
      {collectionError && <p className="machine-error" role="alert">{collectionError}</p>}
      {error && <p className="machine-error" role="alert">{error}</p>}
      {removed && <p className="machine-error" role="alert">目标已移除，请重新选择机器。</p>}
    </header>
    <main>
      <div className="history-toolbar">
        <h2>历史趋势</h2>
        <div className="history-controls">
          <fieldset className="history-range">
            <legend className="sr-only">时间范围</legend>
            {HISTORY_RANGES.map(({ value, label }) => <label key={value} title={label}>
              <input className="sr-only" type="radio" name="machine-history-range" value={value}
                checked={range === value} onChange={() => setRange(value)} />
              <span>{label.replace(/^最近 /, '')}</span>
            </label>)}
          </fieldset>
          <Button size="sm" disabled={loading} onClick={() => { void load(); void loadDetail(); }}>
            {loading ? '读取中…' : '刷新'}
          </Button>
        </div>
      </div>
      <div className="history-detail-charts" aria-busy={loading}>
        {HISTORY_METRIC_KEYS.map(metric =>
          <Chart key={metric} metric={metric} result={results[metric]} from={start} to={end} onZoom={() => setZoom(metric)} />)}
      </div>
      <p className="history-note">{context.preview && '模拟数据 · '}空档表示缺少有效采样。纵轴按指标的读数范围调整。</p>
    </main>
    <DialogShell open={zoom !== null} onOpenChange={open => !open && setZoom(null)}
      title={zoom ? `${HISTORY_METRICS[zoom]}历史曲线` : ''} className="machine-chart-dialog" contentClassName="machine-chart-dialog-content">
      {zoom && <Chart metric={zoom} result={results[zoom]} from={start} to={end} />}
    </DialogShell>
  </>;
}

const root = document.querySelector('#widget-root');
const bridge = (window as Window & { FlowHubWidget: FlowHubWidgetApi }).FlowHubWidget;
if (root) {
  const app = createRoot(root);
  bridge.onInit((context) => app.render(<Detail context={context} />));
}
