import { type HTMLAttributes, type ReactNode } from "react";

import "./page-controls.css";
import { cx } from "./cx";

export type ToolbarDensity = "compact" | "comfortable";

export interface ToolbarProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  label?: string;
  appearance?: "plain" | "surface";
  density?: ToolbarDensity;
}

export function Toolbar({
  children,
  label = "工具栏",
  appearance = "surface",
  density = "compact",
  className,
  ...props
}: ToolbarProps) {
  return (
    <div
      {...props}
      role={props.role ?? (appearance === "plain" ? "group" : "toolbar")}
      aria-label={props["aria-label"] ?? label}
      className={cx(
        "fh-toolbar",
        appearance === "plain" ? "fh-toolbar--plain" : "flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--fh-border,#294336)] bg-[var(--fh-surface,#101f17)] text-sm",
        appearance === "surface" && (density === "compact" ? "p-1.5" : "p-2.5"),
        className,
      )}
    >
      {children}
    </div>
  );
}
