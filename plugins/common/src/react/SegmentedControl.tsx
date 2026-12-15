import type { ReactNode } from "react";
import { cx } from "./cx";
import "./page-controls.css";

export interface SegmentedControlProps<T extends string | number> {
  label: string;
  id?: string;
  /** Optional shared region controlled by the buttons. */
  controls?: string;
  className?: string;
  /** Use native single-selection semantics and arrow keys for range controls. */
  radioName?: string;
  options: readonly { id?: string; value: T; label: ReactNode; disabled?: boolean }[];
  value: T;
  disabled?: boolean;
  onChange: (value: T) => void;
}

/** A group of pressable settings, not tab navigation. Tab and Enter work natively. */
export function SegmentedControl<T extends string | number>({
  label, id, controls, className, radioName, options, value, disabled, onChange,
}: SegmentedControlProps<T>) {
  if (radioName) {
    return (
      <fieldset id={id} className={cx("fh-segments fh-segments--radio", className)} disabled={disabled}>
        <legend className="sr-only">{label}</legend>
        {options.map(option => (
          <label key={typeof option.value + ":" + option.value}>
            <input id={option.id} aria-controls={controls} className="sr-only" type="radio" name={radioName} value={option.value}
              disabled={option.disabled} checked={value === option.value} onChange={() => onChange(option.value)} />
            <span>{option.label}</span>
          </label>
        ))}
      </fieldset>
    );
  }
  return (
    <div id={id} className={cx("fh-segments", className)} role="group" aria-label={label}>
      {options.map(option => (
        <button type="button" id={option.id} aria-controls={controls} key={typeof option.value + ":" + option.value}
          aria-pressed={value === option.value} disabled={disabled || option.disabled}
          onClick={() => { if (option.value !== value) onChange(option.value); }}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
