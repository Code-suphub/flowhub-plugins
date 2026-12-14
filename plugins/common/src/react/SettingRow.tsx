import { forwardRef } from "react";
import { Checkbox, type CheckboxProps } from "./Checkbox";
import { cx } from "./cx";
import "./setting-row.css";

export interface SettingRowProps extends CheckboxProps {
  /** Optional visual example, independent of the input's accessible name. */
  sample?: string;
  compact?: boolean;
}

export const SettingRow = forwardRef<HTMLInputElement, SettingRowProps>(function SettingRow(
  { label, sample, compact, containerClassName, ...props }, ref,
) {
  return <Checkbox {...props} ref={ref}
    containerClassName={cx("fh-setting-row", compact && "fh-setting-row--compact", containerClassName)}
    label={<>{label}{sample != null && <small aria-hidden="true" title={sample}>{sample}</small>}</>} />;
});
