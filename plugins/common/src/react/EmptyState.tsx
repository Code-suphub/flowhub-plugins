import { type HTMLAttributes, type ReactNode } from "react";

import { cx } from "./cx";

export type EmptyStateSize = "compact" | "default";

export interface EmptyStateProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  eyebrow?: ReactNode;
  size?: EmptyStateSize;
  appearance?: "surface" | "plain";
  loading?: boolean;
}

export function EmptyState({
  title,
  description,
  action,
  icon,
  eyebrow,
  size = "default",
  appearance = "surface",
  loading = false,
  className,
  ...props
}: EmptyStateProps) {
  return (
    <section
      data-appearance={appearance}
      data-size={size}
      role={loading ? "status" : undefined}
      {...props}
      className={cx(
        "fh-empty-state flex min-w-0 flex-col items-center justify-center px-6 text-center",
        appearance === "surface" && "rounded-[12px] border border-dashed border-[var(--fh-border,#355442)] bg-[var(--fh-canvas,#0b1711)]",
        size === "compact" ? "min-h-40 py-8" : "min-h-64 py-12",
        className,
      )}
    >
      {loading && !icon && (
        <span aria-hidden="true" className="size-4 rounded-full border-2 border-current border-r-transparent text-[var(--fh-muted)] motion-safe:animate-spin" />
      )}
      {icon ? (
        <div
          aria-hidden="true"
          className="mb-4 flex h-12 w-12 items-center justify-center rounded-[10px] border border-[var(--fh-border,#355442)] bg-[var(--fh-surface,#101f17)] font-mono text-xl text-[var(--fh-muted,#8fb79e)]"
        >
          {icon}
        </div>
      ) : null}
      {eyebrow ? (
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--fh-muted,#6f907d)]">
          {eyebrow}
        </p>
      ) : null}
      <h2 className="mt-2 text-base font-semibold text-[var(--fh-text,#e8f2eb)]">{title}</h2>
      {description ? (
        <p className="mt-2 max-w-[34rem] text-sm leading-6 text-[var(--fh-muted,#789082)]">{description}</p>
      ) : null}
      {action ? <div className="fh-empty-state__actions mt-5 flex max-w-full flex-wrap justify-center gap-2">{action}</div> : null}
    </section>
  );
}
