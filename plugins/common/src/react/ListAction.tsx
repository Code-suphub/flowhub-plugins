import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cx } from "./cx";
import "./list-action.css";

export interface ListActionProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> {
  appearance?: "text" | "row";
}

/** Open a detail from a name or a whole row. Keep the native button as the return-focus target. */
export const ListAction = forwardRef<HTMLButtonElement, ListActionProps>(function ListAction(
  { appearance = "text", className, ...props }, ref,
) {
  return <button {...props} ref={ref} type="button" className={cx("fh-list-action", "fh-list-action--" + appearance, className)} />;
});
