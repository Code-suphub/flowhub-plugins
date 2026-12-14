import { usageLevel } from './level';
import { previewHistory } from './preview-history';
import { Sparkline } from '@flowhub/plugin-common/react';
import { useEffect, useState } from 'react';
import { gauges, orderedKeys, type GaugeKey } from './order';
import type { WidgetRow } from './types';

type Sample = [number, number | null];
const names = { cpu: 'CPU', memory: '内存', disk: '磁盘' };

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
    <span className="unit">{names[metric]}</span><Sparkline points={samples} minSpan={0.5}/><strong>{label}</strong>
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
