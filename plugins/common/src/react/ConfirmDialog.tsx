import { useRef, type ReactNode } from "react";
import { DialogActions, type DialogActionsProps } from "./DialogActions";
import { DialogShell, type DialogShellProps } from "./DialogShell";

export interface ConfirmDialogProps extends Pick<DialogShellProps,
  "open" | "title" | "description" | "children" | "className" | "contentClassName">,
  Pick<DialogActionsProps, "cancelLabel" | "busyLabel" | "size" | "cancelVariant"> {
  onDismiss: () => void;
  onConfirm: () => void;
  confirmLabel: ReactNode;
  busy?: boolean;
  disabled?: boolean;
  danger?: boolean;
}

/** 操作结果由调用方处理，失败时允许保留输入并重试。 */
export function ConfirmDialog({ onDismiss, onConfirm, confirmLabel, cancelLabel, busyLabel, size, cancelVariant,
  busy, disabled, danger, ...props }: ConfirmDialogProps) {
  const cancel = useRef<HTMLButtonElement>(null);
  return <DialogShell {...props} dismissOnBackdrop={false} initialFocusRef={cancel} closeDisabled={busy} aria-busy={busy}
    onOpenChange={open => { if (!open && !busy) onDismiss(); }}
    footer={<DialogActions cancelRef={cancel} busy={busy} disabled={disabled} danger={danger}
      cancelLabel={cancelLabel} busyLabel={busyLabel} size={size} cancelVariant={cancelVariant}
      onCancel={onDismiss} onConfirm={onConfirm} confirmLabel={confirmLabel} />} />;
}
