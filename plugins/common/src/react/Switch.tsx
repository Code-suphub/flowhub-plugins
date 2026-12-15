import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";
import "./switch.css";

export interface SwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "role" | "type" | "onChange" | "onClick" | "aria-checked"> {
  checked: boolean;
  loading?: boolean;
  onChange: (checked: boolean) => void;
}

/** A controlled FlowHub switch. Supply an enclosing label or aria-label. */
export function Switch({checked, loading, disabled, onChange, className, ...props}: SwitchProps) {
  return <button {...props} type="button" role="switch" aria-checked={checked}
    aria-busy={loading || undefined} disabled={disabled || loading}
    className={cx("fh-switch", className)} onClick={() => onChange(!checked)}>
    <span aria-hidden="true" className="fh-switch-thumb" />
  </button>;
}
