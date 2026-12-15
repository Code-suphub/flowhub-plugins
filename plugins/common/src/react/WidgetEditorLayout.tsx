import type { HTMLAttributes, ReactNode } from "react";
import { SegmentedControl } from "./SegmentedControl";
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

/** The host owns the preview for single-pane editors. */
export function WidgetEditorFields({className, ...props}: HTMLAttributes<HTMLElement>) {
  return <main {...props} className={cx("fh-editor-fields",className)}/>;
}

export function WidgetPreviewToolbar({original=false,onChange}: {
  original?: boolean; onChange?: (value: boolean) => void;
}) {
  return onChange ? <SegmentedControl label="预览内容" className="preview-toolbar" value={original?"before":"current"}
    options={[{value:"current",label:"实时预览"},{value:"before",label:"修改前"}]}
    onChange={value=>onChange(value==="before")}/> : <span className="fh-preview-caption">实时预览</span>;
}
