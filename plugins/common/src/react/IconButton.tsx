import { forwardRef } from "react";
import { Button, type ButtonProps } from "./Button";
import { cx } from "./cx";
import "./icon-button.css";

export interface IconButtonProps extends Omit<ButtonProps, "aria-label" | "size"> {
  label: string;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, title = label, variant = "ghost", className, ...props }, ref,
) {
  return <Button {...props} ref={ref} size="xs" variant={variant} aria-label={label}
    title={title} className={cx("fh-icon-button", className)} />;
});
