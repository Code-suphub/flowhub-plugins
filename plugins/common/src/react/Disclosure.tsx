import { forwardRef, type ButtonHTMLAttributes, type DetailsHTMLAttributes, type ReactNode } from "react";
import { cx } from "./cx";
import { DisclosureChevron } from "./DisclosureChevron";
import "./disclosure.css";

export interface DisclosureProps extends DetailsHTMLAttributes<HTMLDetailsElement> {
  label: ReactNode;
  hint?: ReactNode;
  summaryClassName?: string;
}

/** Native disclosure semantics, keyboard activation and toggle events. No extra body wrapper. */
export const Disclosure = forwardRef<HTMLDetailsElement, DisclosureProps>(function Disclosure(
  { label, hint, className, summaryClassName, children, ...props }, ref,
) {
  return <details {...props} ref={ref} className={cx("fh-disclosure", className)}>
    <summary className={cx("fh-disclosure-summary", summaryClassName)}>
      <DisclosureChevron />
      <span className="fh-disclosure-label">{label}</span>
      {hint != null && <small className="fh-disclosure-hint">{hint}</small>}
    </summary>
    {children}
  </details>;
});

export interface DisclosureButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "aria-expanded"> {
  expanded: boolean;
}

/** Controlled expansion for async or exclusive sections. The owner decides whether to mount the body. */
export const DisclosureButton = forwardRef<HTMLButtonElement, DisclosureButtonProps>(function DisclosureButton(
  { expanded, children, className, ...props }, ref,
) {
  return <button {...props} ref={ref} type="button" aria-expanded={expanded} className={cx("fh-disclosure-button", className)}>
    {children}
    <DisclosureChevron />
  </button>;
});
