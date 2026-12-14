import type { ReactNode } from "react";
import { cx } from "./cx";
import "./metric-summary.css";

export interface MetricSummaryProps {
  label: string;
  items: readonly { key?: string; label: string; value: ReactNode; detail?: ReactNode }[];
  className?: string;
}

/** A compact definition list for two or three related readings, including units. */
export function MetricSummary({ label, items, className }: MetricSummaryProps) {
  if (!items.length) return null;
  return <dl className={cx("fh-metric-summary", className)} aria-label={label}>
    {items.map(item => <div key={item.key ?? item.label}>
      <dt>{item.label}</dt>
      <dd>
        <strong>{item.value ?? "—"}</strong>
        {item.detail != null && <span>{item.detail}</span>}
      </dd>
    </div>)}
  </dl>;
}
