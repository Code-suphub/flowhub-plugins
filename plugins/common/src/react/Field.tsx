import {
  cloneElement,
  isValidElement,
  useId,
  type ReactElement,
  type ReactNode,
} from "react";

import { HelpPopover } from "./HelpPopover";
import { cx } from "./cx";

export interface FieldProps {
  label: ReactNode;
  htmlFor: string;
  children: ReactNode;
  help?: ReactNode;
  helpLabel?: string;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  className?: string;
}

export function Field({
  label,
  htmlFor,
  children,
  help,
  helpLabel,
  hint,
  error,
  required,
  className,
}: FieldProps) {
  const generatedId = useId();
  const messageId = `${htmlFor || generatedId}-${error ? "error" : "hint"}`;
  const describedBy = hint || error ? messageId : undefined;
  const child = isValidElement<Record<string, unknown>>(children) ? children : null;
  const isRequired = required ?? (child?.props.required === true);
  const control = child
    ? cloneElement(child as ReactElement<Record<string, unknown>>, {
        "aria-describedby": [
          child.props["aria-describedby"],
          describedBy,
        ]
          .filter(Boolean)
          .join(" ") || undefined,
        "aria-invalid": error ? true : child.props["aria-invalid"],
      })
    : children;

  const caption = (
    <label htmlFor={htmlFor}
      className="fh-field__label pointer-events-none text-sm font-medium normal-case tracking-normal text-[var(--fh-muted,#9db3a6)]">
      {label}{isRequired && <>
        <span aria-hidden="true" className="fh-field__required ml-1 text-[var(--fh-danger,#ff9fa8)]">*</span>
        {child?.props.required !== true && <span className="sr-only">必填</span>}
      </>}
    </label>
  );
  return (
    <div className={cx("fh-field grid min-w-0 gap-2", className)}>
      {help ? <div className="fh-field__heading flex min-w-0 items-center gap-2">
        {caption}
        <HelpPopover placement="topLeft" label={helpLabel ?? (typeof label === "string" ? label + "说明" : "字段说明")}>{help}</HelpPopover>
      </div> : caption}
      {control}
      {error ? (
        <p
          id={messageId}
          className="fh-field__error text-xs leading-5 text-[var(--fh-danger,#ff9fa8)]"
          role="alert"
        >
          {error}
        </p>
      ) : hint ? (
        <p
          id={messageId}
          className="fh-field__hint text-xs leading-5 text-[var(--fh-muted,#789082)]"
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}
