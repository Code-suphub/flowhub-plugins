import { useId } from "react";

/** Samples are ordered. All time values must use the same unit. */
export interface SparklineProps {
  points: readonly (readonly [number, number | null])[];
  windowSize?: number;
  maxGap?: number;
  minSpan?: number;
  size?: "compact" | "regular";
}

export function Sparkline({ points, windowSize, maxGap = Infinity, minSpan = 0, size = "compact" }: SparklineProps) {
  const id = useId();
  const compact = size === "compact";
  const width = compact ? 112 : 100;
  const height = compact ? 22 : 32;
  const samples = points.filter(([at]) => Number.isFinite(at));
  const end = samples.at(-1)?.[0] ?? 0;
  const from = windowSize && windowSize > 0 ? end - windowSize : samples[0]?.[0] ?? end;
  const visible = samples.filter(([at]) => at >= from && at <= end);
  const values = visible.flatMap(([, v]) => v != null && Number.isFinite(v) ? [v] : []);
  const low = Math.min(...values), high = Math.max(...values);
  const span = Math.max(high - low, minSpan);
  const paths: string[][] = [];
  let previous: number | undefined;

  for (const [at, value] of visible) {
    if (value == null || !Number.isFinite(value)) {
      previous = undefined;
      continue;
    }
    if (previous === undefined || at - previous > maxGap || at < previous) paths.push([]);
    const x = end === from ? width / 2 : (at - from) * width / (end - from);
    const y = height / 2 - (span > 0 ? (value - (low + high) / 2) / span * (height - 6) : 0);
    paths[paths.length - 1].push(x.toFixed(2) + "," + y.toFixed(2));
    previous = at;
  }

  return <svg className="fh-sparkline" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id={id} x2="0" y2="1">
      <stop stopColor="currentColor" stopOpacity={compact ? .15 : .23}/>
      <stop offset="1" stopColor="currentColor" stopOpacity="0"/>
    </linearGradient></defs>
    {paths.length ? paths.map((parts, index) => {
      const [x, y] = parts[0].split(",");
      if (parts.length === 1) return <circle key={index} cx={x} cy={y} r="1" fill="currentColor"/>;
      const line = "M" + parts.join(" ");
      return <g key={index}>
        <path d={line + "V" + height + "H" + x + "Z"} fill={`url(#${id})`}/>
        <path d={line} stroke="currentColor" fill="none" strokeWidth={compact ? 1.2 : 1.5}
          strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
      </g>;
    }) : <path d={`M0 ${height / 2}H${width}`} stroke="currentColor" opacity=".3" strokeDasharray="2 4"/>}
  </svg>;
}
