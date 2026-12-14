import { useRef, type ReactNode } from "react";
import { Button } from "./Button";
import { DialogShell, type DialogShellProps } from "./DialogShell";

export interface ConfirmDialogProps extends Pick<DialogShellProps,
  "open" | "title" | "description" | "children" | "className" | "contentClassName"> {
  onDismiss: () => void;
  onConfirm: () => void;
  confirmLabel: ReactNode;
  busy?: boolean;
  disabled?: boolean;
  danger?: boolean;
}

/** 操作结果由调用方处理，失败时允许保留输入并重试。 */
export function ConfirmDialog({ onDismiss, onConfirm, confirmLabel, busy, disabled, danger, ...props }: ConfirmDialogProps) {
  const cancel = useRef<HTMLButtonElement>(null);
  return <DialogShell {...props} initialFocusRef={cancel} closeDisabled={busy} aria-busy={busy}
    onOpenChange={open => { if (!open && !busy) onDismiss(); }}
    footer={<>
      <Button ref={cancel} disabled={busy} onClick={onDismiss}>取消</Button>
      <Button variant={danger ? "danger" : "primary"} disabled={busy || disabled} onClick={onConfirm}>
        {busy ? "执行中…" : confirmLabel}
      </Button>
    </>} />;
}
