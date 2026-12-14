import type { HTMLAttributes } from "react";
import { cx } from "./cx";
import "./indicators.css";

export type StatusTone = "neutral" | "positive" | "warning" | "danger";

/** Decorative only. Keep the human-readable status in the adjacent label. */
export function StatusDot({ tone = "neutral", className }: { tone?: StatusTone; className?: string }) {
  return <span aria-hidden="true" className={cx("fh-status-dot", className)} data-tone={tone} />;
}

export function ItemCount({ value, total, className, parentheses = false }: {
  value: number | null | undefined;
  total?: number;
  className?: string;
  parentheses?: boolean;
}) {
  const text = total == null ? value ?? "—" : `${value ?? "—"} / ${total}`;
  return <span className={cx("fh-item-count", className)}>{parentheses ? `(${text})` : text}</span>;
}

export interface StatusLabelProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: StatusTone;
}

/** The label carries the meaning; the dot is decorative. */
export function StatusLabel({ tone = "neutral", className, children, ...props }: StatusLabelProps) {
  return <span {...props} data-tone={tone} className={cx("fh-status-label", className)}>
    <StatusDot tone={tone}/><span className="fh-status-text">{children}</span>
  </span>;
}
