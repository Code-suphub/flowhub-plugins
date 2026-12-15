import type { HTMLAttributes, ReactNode } from "react";
import { IconButton, type IconButtonProps } from "./IconButton";
import { Icon, type IconName } from "./Icon";
import { cx } from "./cx";
import "./widget-card.css";

export interface WidgetCardProps extends HTMLAttributes<HTMLElement> {
  as?: "article" | "main";
  heading?: ReactNode;
  actions?: ReactNode;
  headerClassName?: string;
}

/** Keep the title, controls and footer outside the only scrolling region. */
export function WidgetCard({
  as: Root = "article", heading, actions, headerClassName, className, children, ...props
}: WidgetCardProps) {
  return <Root {...props} className={cx("fh-widget-card", className)}>
    {(heading != null || actions != null) &&
      <header className={cx("fh-widget-card-head", headerClassName)}>{heading}{actions}</header>}
    {children}
  </Root>;
}

export function WidgetCardBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={cx("fh-widget-card-body", className)} />;
}

/** Use a named action for icon-only card tools, including static bridge entry points. */
export function WidgetCardAction({icon, ...props}: IconButtonProps & {icon: IconName}) {
  return <IconButton data-fh-card-control="" {...props}><Icon name={icon}/></IconButton>;
}
