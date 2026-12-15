import { useMemo } from 'react';
import { HistoryChart, historyAxis } from '@flowhub/plugin-common/react';

type Row = readonly (number | null)[];

interface Props {
  rows: readonly Row[];
  series: readonly string[];
  unit?: string;
  colors?: readonly string[];
  label: string;
  compact?: boolean;
  zoomed?: boolean;
}


const DEFAULT_COLORS = ['var(--fh-accent,#69b7e8)', '#e9a05d', '#8dcc9b', '#d394ca'];

/** Machine history uses Unix seconds and one value per column. Preserve absent samples as gaps. */
export function TimeSeriesChart({ rows, series, unit = '', colors = DEFAULT_COLORS, label, compact, zoomed }: Props) {
  const {points, axis, from, to} = useMemo(() => {
    const points = rows.filter(row => Number.isFinite(row[0]))
      .map(row => ({at: row[0]! * 1000, values: row.slice(1, series.length + 1)}))
      .sort((a,b) => a.at - b.at);
    const values = points.flatMap(point => point.values).filter((v): v is number => v !== null && Number.isFinite(v));
    const to = points.at(-1)?.at ?? 0;
    return {points, axis: historyAxis(values, zoomed), from: Math.min(points[0]?.at ?? to, to - 1000), to};
  }, [rows, series.length, zoomed]);
  const lines = series.map((label, i) => ({label, color: colors[i % colors.length] ?? DEFAULT_COLORS[0]}));
  return <HistoryChart label={label} detail fixedRange from={from} to={to} gapMs={Infinity}
    points={points} axis={axis} series={lines} unit={unit} height={compact ? 148 : 196}
    emptyText="此范围没有历史采样" />;
}
