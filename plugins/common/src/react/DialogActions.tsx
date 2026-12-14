import type { ReactNode, Ref } from "react";
import { Button, type ButtonSize } from "./Button";

export type DialogActionsProps = {
  onCancel: () => void;
  cancelLabel?: ReactNode;
  cancelRef?: Ref<HTMLButtonElement>;
  cancelVariant?: "ghost" | "secondary";
  cancelDisabled?: boolean;
  confirmLabel: ReactNode;
  busyLabel?: ReactNode;
  busy?: boolean;
  disabled?: boolean;
  danger?: boolean;
  size?: ButtonSize;
  children?: ReactNode;
} & ({ form: string; onConfirm?: never } | { form?: never; onConfirm: () => void });

/** DialogShell owns spacing and wrapping. Native form submission keeps validation and Enter binding. */
export function DialogActions({
  form, onConfirm, onCancel, confirmLabel, busyLabel = "执行中…", cancelLabel = "取消",
  cancelRef, cancelVariant, busy = false, cancelDisabled = busy, disabled, danger, size, children,
}: DialogActionsProps) {
  return <>
    <Button ref={cancelRef} size={size} variant={cancelVariant} disabled={cancelDisabled} onClick={onCancel}>
      {cancelLabel}
    </Button>
    {children}
    <Button size={size} variant={danger ? "danger" : "primary"} type={form ? "submit" : "button"}
      form={form} onClick={onConfirm} disabled={busy || disabled} aria-busy={busy}>
      {busy ? busyLabel : confirmLabel}
    </Button>
  </>;
}
