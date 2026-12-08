import './detail-styles.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, DialogShell, Select, Tabs } from '@flowhub/plugin-common/react';
import type { FlowHubWidgetApi, WidgetContext, WidgetDetail } from './types';
import { TimeSeriesChart } from '../monitoring/TimeSeriesChart';
import { HISTORY_METRICS, HISTORY_METRIC_KEYS, HISTORY_RANGES, type HistoryMetric } from '../monitoring/history-metrics';

type HistoryResult = { unit?: string; data?: Array<[number, number | null]>; error?: string; attempts?: number; successfulAttempts?: number; validSamples?: number };

function initialRange() {
  const range = new URLSearchParams(location.search).get('range');
  return HISTORY_RANGES.some(option => option.value === range) ? range! : '86400';
}

function sampleTime(at?: string | number | null) {
  if (at == null) return null;
  const time = new Date(at);
  return Number.isFinite(time.getTime()) ? <time dateTime={time.toISOString()}>{time.toLocaleString()}</time> : null;
}

const historyGroups = [
  { value: 'system', label: '系统', metrics: ['cpu', 'memory', 'disk', 'load'] },
  { value: 'network', label: '网络', metrics: ['rx', 'tx'] },
] as const satisfies readonly { value: string; label: string; metrics: readonly HistoryMetric[] }[];

function Chart({ metric, result, onZoom }: { metric: HistoryMetric; result?: HistoryResult; onZoom?: () => void }) {
  const zoomButton = useRef<HTMLButtonElement>(null);
  const label = HISTORY_METRICS[metric];
  const valid = result?.data?.filter((item) => Number.isFinite(item[1])) ?? [];
  const empty = !result ? '正在读取历史…' : result.attempts === 0 ? '这个时间范围没有采集记录。' : result.attempts && result.successfulAttempts === 0 ? `这个时间范围的 ${result.attempts} 次采集均失败，没有有效指标。` : '这个时间范围没有这项指标的有效采样。';
  return <section className="chart-card" data-zoomable={onZoom ? '' : undefined} onClick={onZoom && (() => {
    zoomButton.current?.focus({ preventScroll: true });
    onZoom();
  })}>
    <div className="chart-head">
      <h2>{label}</h2>
      <span>{valid.length ? `最近采样 ${(valid.at(-1)![1] as number).toFixed(2)} ${result?.unit ?? ''}` : '暂无数据'}</span>
      {onZoom ? <Button ref={zoomButton} size="xs" variant="ghost" aria-label={`放大${label}历史曲线`} aria-haspopup="dialog">放大</Button> : null}
    </div>
    {valid.length ? <TimeSeriesChart rows={result!.data!} series={[label]} unit={result?.unit} colors={['#f7a454']} label={`${label}历史曲线`} /> : <div className="chart-empty" role={result?.error ? 'alert' : 'status'}>{result?.error || empty}</div>}
  </section>;
}

function Detail({ context }: { context: WidgetContext }) {
  const [range, setRange] = useState(initialRange); const [results, setResults] = useState<Record<string, HistoryResult>>({}); const [loading, setLoading] = useState(false); const [zoom, setZoom] = useState<HistoryMetric | null>(null); const row = (context.config?.row as string) || context.snapshot?.rows?.[0]?.id || ''; const name = context.title || context.snapshot?.rows?.find((item) => item.id === row)?.name || '机器详情';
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
    setLoading(true);
    setResults({});
    try {
      const entries = await Promise.all(HISTORY_METRIC_KEYS.map(async (metric): Promise<[string, HistoryResult]> => {
        try {
        const result = context.preview
          ? {
              unit: metric === 'rx' || metric === 'tx' ? 'KB/s' : metric === 'load' ? '' : '%',
              data: Array.from({ length: 90 }, (_, index) => [
                Date.now() / 1000 - Number(range) + index * Number(range) / 89,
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
  const zoomResult = zoom ? results[zoom] : undefined;
  return <><header className="mb-5 flex flex-col gap-3">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1>{name}</h1>{editUrl ? <a href={editUrl} className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--fh-accent)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--fh-accent)]">编辑机器</a> : null}</div>
    {context.preview ? <p className="m-0 text-xs text-[var(--fh-muted)]">浏览器预览 · 模拟数据</p> : null}
    <dl className="m-0 flex flex-wrap gap-x-6 gap-y-2 text-sm">
      <div className="min-w-0"><dt className="text-xs text-[var(--fh-muted)]">IP / 主机</dt><dd className="m-0 break-all"><code>{info?.address || (current?.error ? '读取失败' : info ? '未配置' : '读取中…')}</code>{info?.port ? <span className="ml-2 text-xs text-[var(--fh-muted)]">端口 {info.port}</span> : null}</dd></div>
      <div><dt className="text-xs text-[var(--fh-muted)]">采集来源</dt><dd className="m-0">{target?.source || '—'}</dd></div>
      <div><dt className="text-xs text-[var(--fh-muted)]">{info?.collection ? '最近尝试' : '最近采样'}</dt><dd className="m-0">{sampleTime(info?.collection?.lastAttemptAt ?? target?.at) || '尚无记录'}</dd></div>
      {info?.collection ? <div><dt className="text-xs text-[var(--fh-muted)]">最近成功</dt><dd className="m-0">{sampleTime(info.collection.lastSuccessAt) || '尚无成功记录'}</dd></div> : null}
    </dl>
    <div className="border-t border-[var(--fh-border)] pt-3"><p className={`m-0 text-sm ${target?.status === 'error' ? 'text-[var(--fh-danger)]' : 'text-[var(--fh-muted)]'}`}>{status}</p>{collectionError ? <p className="mt-1 mb-0 whitespace-pre-wrap break-words text-sm text-[var(--fh-danger)]" role="alert">{collectionError}</p> : null}{current?.error || info?.connectionError ? <p className="mt-1 mb-0 text-sm text-[var(--fh-danger)]" role="alert">{current?.error || info?.connectionError}</p> : null}{removed ? <p className="mt-1 mb-0 text-sm text-[var(--fh-danger)]" role="alert">目标已移除，请重新选择机器。</p> : null}</div>
  </header><main><div className="toolbar"><Button size="sm" onClick={() => { void load(); void loadDetail(); }} disabled={loading}>{loading ? '读取中…' : '刷新'}</Button><label>时间范围<Select options={HISTORY_RANGES} value={range} onChange={setRange} ariaLabel="时间范围" /></label></div><Tabs defaultValue="system" className="history-detail-tabs">
      <Tabs.List aria-label="监控指标" className="history-detail-tablist">
        {historyGroups.map(({value, label}) => <Tabs.Trigger key={value} value={value}>{label}</Tabs.Trigger>)}
      </Tabs.List>
      {historyGroups.map(({value, metrics}) => <Tabs.Panel key={value} value={value}>
        <div className="history-detail-charts">
          {metrics.map(metric => <Chart key={metric} metric={metric} result={results[metric]} onZoom={() => setZoom(metric)} />)}
        </div>
      </Tabs.Panel>)}
    </Tabs><p className="note">显示已保存的监控采样。未采集、FlowHub 未运行的时段保留空档。</p></main><DialogShell open={zoom !== null} onOpenChange={(open) => !open && setZoom(null)} title={zoom ? HISTORY_METRICS[zoom] : ''} contentClassName="zoom-content">{zoom && <Chart metric={zoom} result={zoomResult} />}</DialogShell></>;
}

const root = document.querySelector('#widget-root');
const bridge = (window as Window & { FlowHubWidget: FlowHubWidgetApi }).FlowHubWidget;
if (root) {
  const app = createRoot(root);
  bridge.onInit((context) => app.render(<Detail context={context} />));
}
