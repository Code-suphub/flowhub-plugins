import { forwardRef, useRef, useState, type ReactNode } from "react";
import { Button, type ButtonProps } from "./Button";
import { IconButton } from "./IconButton";

export interface RefreshButtonProps extends Omit<ButtonProps, "onClick" | "children" | "type"> {
  onRefresh: () => void | Promise<unknown>;
  loading?: boolean;
  label?: string;
  loadingLabel?: string;
  icon?: ReactNode;
  iconOnly?: boolean;
}

/** Keep background reads and manual refreshes mutually exclusive. */
export const RefreshButton = /* @__PURE__ */ forwardRef<HTMLButtonElement, RefreshButtonProps>(function RefreshButton(
  { onRefresh, loading, disabled, label = "刷新", loadingLabel = "刷新中…", icon, iconOnly, size = "sm", ...props }, ref,
) {
  const lock = useRef(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = loading || pending;
  async function refresh() {
    if (disabled || loading || lock.current) return;
    lock.current = true;
    setFailed(false);
    setPending(true);
    try { await onRefresh(); }
    catch { setFailed(true); }
    finally {
      lock.current = false;
      setPending(false);
    }
  }
  const action = { ...props, disabled: disabled || busy, "aria-busy": busy, onClick: refresh };
  return <>
    {iconOnly && icon
      ? <IconButton {...action} ref={ref} label={label}>{icon}</IconButton>
      : <Button {...action} ref={ref} size={size}>{icon}<span>{busy ? loadingLabel : label}</span></Button>}
    {failed && <span role="alert" className="text-xs text-[var(--fh-danger)]">刷新失败，请重试</span>}
  </>;
});
