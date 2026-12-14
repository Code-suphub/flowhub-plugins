import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cx } from "./cx";
import "./page-controls.css";

export interface PageHeaderProps extends Omit<ComponentPropsWithoutRef<"header">, "title"> {
  title?: ReactNode;
  actions?: ReactNode;
}

/** Keep metadata and actions as direct children so each page can wrap independently. */
export function PageHeader({ title, actions, children, className, ...props }: PageHeaderProps) {
  return (
    <header {...props} className={cx("fh-page-header", className)}>
      {title != null && <h1>{title}</h1>}
      {children}
      {actions}
    </header>
  );
}
