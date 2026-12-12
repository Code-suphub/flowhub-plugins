import type { HistoryMetric } from '../monitoring/history-metrics';
import type { WidgetRow } from './types';

// Only invoked for a preview context. Use the same point format as widget_api.
export function previewHistory(row: WidgetRow | undefined, metric: HistoryMetric, end: number, seconds: number) {
  const unit = metric === 'rx' || metric === 'tx' ? 'KB/s' : metric === 'load' ? '' : '%';
  const current = row?.values?.[metric];
  const data: [number, number | null][] = [];
  if (current == null || !Number.isFinite(current)) return { unit, data };
  for (let i = 0; i <= 120; i++) {
    const t = i / 120;
    const variation = Math.sin(i * 1.71) * Math.cos(i * .23);
    const burst = Math.pow(Math.max(0, Math.sin(i * .12)), 8);
    const value = {
      cpu: current + 4 * variation + 22 * burst,
      memory: current + 2 * Math.sin(i * .11) + variation,
      disk: current - Math.floor((1 - t) * 5) * .18,
      load: current * (1 + .6 * burst + .25 * variation),
      rx: current * (.74 + Math.abs(variation) * .6 + 1.5 * burst),
      tx: current * (.9 + .4 * variation + Math.abs(Math.sin(i * .19))),
    }[metric];
    const missing = row?.status === 'stale' && t > .78;
    data.push([end - (1 - t) * seconds, missing ? null : i === 120 ? current : Math.max(0, Math.min(unit === '%' ? 100 : Infinity, value))]);
  }
  return { unit, data };
}
