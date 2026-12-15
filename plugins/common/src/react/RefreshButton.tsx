import { useExclusiveAction } from "./interaction";
import { forwardRef, useState, type ReactNode } from "react";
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
  const { busy: pending, run } = useExclusiveAction();
  const [failed, setFailed] = useState(false);
  const busy = loading || pending;
  async function refresh() {
    if (disabled || loading) return;
    await run(async () => {
      setFailed(false);
      try { await onRefresh(); }
      catch { setFailed(true); }
    });
  }
  const action = { ...props, disabled: disabled || busy, "aria-busy": busy, onClick: refresh };
  return <>
    {iconOnly && icon
      ? <IconButton {...action} ref={ref} label={label}>{icon}</IconButton>
      : <Button {...action} ref={ref} size={size}>{icon}<span>{busy ? loadingLabel : label}</span></Button>}
    {failed && <span role="alert" className="text-xs text-[var(--fh-danger)]">刷新失败，请重试</span>}
  </>;
});
