import { usageLevel } from './level';
import { previewHistory } from './preview-history';
import { useEffect, useId, useState } from 'react';
import { gauges, orderedKeys, type GaugeKey } from './order';
import type { WidgetRow } from './types';

type Sample = [number, number | null];
const names = { cpu: 'CPU', memory: '内存', disk: '磁盘' };

function Sparkline({ points }: { points: Sample[] }) {
  const id = useId();
  const usable = points.filter(([at]) => Number.isFinite(at));
  const values = usable.flatMap(([, v]) => v != null && Number.isFinite(v) ? [v] : []);
  const lo = Math.min(...values), hi = Math.max(...values);
  const from = usable[0]?.[0], span = (usable.at(-1)?.[0] ?? from) - from;
  const paths: string[][] = [];
  let start = true;
  if (span > 0) for (const [at, value] of usable) {
    if (value == null || !Number.isFinite(value)) { start = true; continue; }
    if (start) paths.push([]);
    const x = (at - from) * 112 / span;
    const y = 11 - (value - (lo + hi) / 2) * 16 / Math.max(hi - lo, 0.5);
    paths[paths.length - 1].push(x.toFixed(2) + ',' + y.toFixed(2));
    start = false;
  }
  return <svg viewBox="0 0 112 22" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id={id} x2="0" y2="1">
      <stop stopColor="currentColor" stopOpacity=".15"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/>
    </linearGradient></defs>
    {paths.length ? paths.map((parts, i) => {
      if (parts.length === 1) {
        const [x,y] = parts[0].split(',');
        return <circle key={i} cx={x} cy={y} r="1" fill="currentColor"/>;
      }
      const line = 'M' + parts.join(' ');
      return <g key={i}>
        <path d={line + 'V22H' + parts[0].split(',')[0] + 'Z'} fill={'url(#' + id + ')'}/>
        <path d={line} stroke="currentColor" fill="none" strokeWidth="1.2" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
      </g>;
    }) : <path d="M0 11H112" stroke="currentColor" opacity=".25" strokeDasharray="2 4"/>}
  </svg>;
}

function Trend({ row, metric, read, minute, preview }: { row: WidgetRow; metric: GaugeKey; read: boolean; minute: number; preview?: boolean }) {
  const [points, setPoints] = useState<Sample[]>([]);
  const sample = row.values?.[metric];
  const value = sample != null && Number.isFinite(sample) ? sample : null;
  const label = value != null ? Math.round(value) + '%' : '—';
  const level = usageLevel(value);
  const status = { missing: '暂无数据', normal: '正常', warning: '占用偏高', critical: '占用过高' }[level];
  // One request per visible series per minute, regardless of canvas snapshot refreshes.
  useEffect(() => {
    if (preview || !read || document.hidden) return;
    let current = true;
    window.FlowHubWidget.invoke<{ data?: Sample[] }>({ action: 'history', row: row.id, metric, seconds: 3600 })
      .then(result => { if (current) setPoints(result.data ?? []); })
      .catch(() => { if (current) setPoints([]); });
    return () => { current = false; };
  }, [row.id, metric, read, minute, preview]);
  const samples = preview ? previewHistory(row, metric, minute * 60, 3600).data : points;
  const continuous = samples.some(([, v], i) => i > 0 && v != null && samples[i - 1][1] != null);
  return <div className="trend" data-level={level} role="img" aria-label={`${names[metric]} ${label}，${status}`}
    title={status + ' · ' + (continuous ? '最近 1 小时' : '暂无连续采样')}>
    <span className="unit">{names[metric]}</span><Sparkline points={samples}/><strong>{label}</strong>
  </div>;
}

export function Trends({ row, metrics, order, read, now, preview }: {
  row: WidgetRow; metrics: string[]; order?: string[]; read: boolean; now: number; preview?: boolean;
}) {
  const keys = orderedKeys(gauges, order).filter(key => metrics.includes(key));
  return keys.length ? <div className="trends">{keys.map(metric =>
    <Trend key={row.id + ':' + metric} row={row} metric={metric} read={read} minute={Math.floor(now / 60000)} preview={preview}/>
  )}</div> : null;
}
