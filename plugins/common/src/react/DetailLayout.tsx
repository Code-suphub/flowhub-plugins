import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { PageHeader } from "./PageHeader";
import { Toolbar } from "./Toolbar";
import { cx } from "./cx";
import "./detail-layout.css";

export interface DetailLayoutProps extends ComponentPropsWithoutRef<"section"> {
  header: ReactNode;
  headerClassName?: string;
  summary?: ReactNode;
  footer?: ReactNode;
}

export interface DetailActionsProps extends Omit<ComponentPropsWithoutRef<"div">, "role" | "aria-label"> {
  label: string;
}

/** Preserve DOM and tab order, including the caller's menus and confirmation triggers. */
export function DetailActions({ label, className, ...props }: DetailActionsProps) {
  return <div {...props} className={cx("fh-detail-actions", className)} role="group" aria-label={label} />;
}

/** The chart or table stays in the page's own scroll container. */
export function DetailLayout({ header, headerClassName, summary, children, footer, className, ...props }: DetailLayoutProps) {
  return <section {...props} className={cx("fh-detail-layout", className)}>
    <PageHeader className={headerClassName}>{header}</PageHeader>
    {summary}
    {children}
    {footer}
  </section>;
}

export interface TrendToolbarProps {
  label: string;
  className?: string;
  heading: ReactNode;
  children: ReactNode;
}

/** Keep the existing range picker and metric tabs in their owning page. */
export function TrendToolbar({ label, className, heading, children }: TrendToolbarProps) {
  return <Toolbar appearance="plain" label={label} className={cx("fh-trend-toolbar", className)}>
    {typeof heading === "string" ? <h2>{heading}</h2> : heading}
    {children}
  </Toolbar>;
}
