import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";
import "./widget-editor-layout.css";

export interface WidgetEditorLayoutProps {
  className?: string;
  previewClassName?: string;
  previewLabel?: string;
  preview: ReactNode;
  children: ReactNode;
}

/** Keep both panes mounted when the available width changes. */
export function WidgetEditorLayout({
  className, previewClassName, previewLabel = "卡片预览", preview, children,
}: WidgetEditorLayoutProps) {
  return <div className={cx("fh-widget-editor-layout", className)}>
    <section className={cx("fh-widget-preview", previewClassName)} aria-label={previewLabel}>
      {preview}
    </section>
    {children}
  </div>;
}

export interface WidgetPreviewCardProps extends Omit<HTMLAttributes<HTMLDivElement>, "inert"> {
  /** Opt in only for preview-specific controls, never for live card actions. */
  interactive?: boolean;
}

/** A clipped preview surface. The host supplies the same material as the desktop. */
export function WidgetPreviewCard({ interactive = false, className, ...props }: WidgetPreviewCardProps) {
  return <div {...props} className={cx("fh-widget-preview-card", className)} inert={!interactive} />;
}
