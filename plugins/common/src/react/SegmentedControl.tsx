import type { ReactNode } from "react";
import { cx } from "./cx";
import "./page-controls.css";

export interface SegmentedControlProps<T extends string | number> {
  label: string;
  className?: string;
  options: readonly { value: T; label: ReactNode; disabled?: boolean }[];
  value: T;
  disabled?: boolean;
  onChange: (value: T) => void;
}

/** A group of pressable settings, not tab navigation. Tab and Enter work natively. */
export function SegmentedControl<T extends string | number>({
  label, className, options, value, disabled, onChange,
}: SegmentedControlProps<T>) {
  return (
    <div className={cx("fh-segments", className)} role="group" aria-label={label}>
      {options.map(option => (
        <button type="button" key={typeof option.value + ":" + option.value}
          aria-pressed={value === option.value} disabled={disabled || option.disabled}
          onClick={() => { if (option.value !== value) onChange(option.value); }}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
