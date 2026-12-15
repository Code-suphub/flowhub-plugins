import type { ReactNode } from "react";
import { Tabs } from "./Tabs";
import { ItemCount } from "./Indicators";
import { cx } from "./cx";
import "./side-navigation.css";

interface NavigationItem<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  /** Omit to hide, null while pending, zero for a known empty list. */
  count?: number | null;
  disabled?: boolean;
}

export type SideNavigationProps<T extends string> = {
  label: string;
  items: readonly NavigationItem<T>[];
  className?: string;
  itemClassName?: string;
} & (
  | { mode: "tabs" }
  | { mode: "pages"; value: T; onChange: (value: T) => void; disabled?: boolean }
);

/** Tab selection and orientation belong to the surrounding Tabs. Page navigation uses native buttons. */
export function SideNavigation<T extends string>(props: SideNavigationProps<T>) {
  const className = cx("fh-side-nav", props.className);
  const items = props.items.map(({ value, icon, label, count, disabled }) => {
    const content = <>
      {icon && <span className="fh-side-nav__icon" aria-hidden="true">{icon}</span>}
      <span className="fh-side-nav__label">{label}</span>
      {count !== undefined && <ItemCount className="fh-side-nav__count" value={count}/>}
    </>;
    if (props.mode === "tabs") {
      return <Tabs.Trigger key={value} className={props.itemClassName} value={value} disabled={disabled}>
        {content}
      </Tabs.Trigger>;
    }
    return <button key={value} type="button" className={props.itemClassName}
      aria-current={value === props.value ? "page" : undefined}
      disabled={props.disabled || disabled} onClick={() => props.onChange(value)}>
      {content}
    </button>;
  });
  return props.mode === "tabs"
    ? <Tabs.List appearance="sidebar" className={className} aria-label={props.label}>{items}</Tabs.List>
    : <nav className={className} aria-label={props.label}>{items}</nav>;
}
