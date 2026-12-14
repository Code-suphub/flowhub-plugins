import { useEffect, useRef, useState } from "react";

import { Button, type ButtonProps } from "./Button";

export interface CopyButtonProps extends Pick<ButtonProps, "size" | "variant" | "className" | "disabled"> {
  text: string;
  label?: string;
  copiedLabel?: string;
  /** Prefer selecting an existing field over a temporary textarea on clipboard denial. */
  onManualCopy?: () => void;
}

type CopyState = { status: "idle" | "pending" | "copied" } | { status: "failed"; error: string };

export async function writeClipboard(text: string, trigger: HTMLButtonElement, fallback: "command" | "manual" = "command"): Promise<void> {
  const doc = trigger.ownerDocument;
  try {
    const clipboard = doc.defaultView?.navigator.clipboard;
    if (clipboard?.writeText) {
      await clipboard.writeText(text);
      return;
    }
  } catch {
    // 嵌入页面可能拒绝 Clipboard API，继续检查传统复制命令的结果。
  }

  if (fallback === "manual") throw new Error("请手动复制");
  // 文本框留在当前弹窗内，避免原生模态弹窗阻止选中文本。
  const container = trigger.closest("dialog[open], [role=dialog], [role=alertdialog]") ?? trigger.parentElement;
  if (!trigger.isConnected || !container || typeof doc.execCommand !== "function") {
    throw new Error("浏览器无法执行复制");
  }
  const previousFocus = doc.activeElement;
  const textarea = doc.createElement("textarea");
  textarea.value = text;
  textarea.readOnly = true;
  textarea.tabIndex = -1;
  textarea.style.cssText = "position:fixed;inset:0 auto auto 0;opacity:0;pointer-events:none";
  container.append(textarea);
  try {
    textarea.focus({ preventScroll: true });
    textarea.select();
    if (!doc.execCommand("copy")) throw new Error("浏览器拒绝了复制命令");
  } finally {
    const restoreFocus = doc.activeElement === textarea;
    textarea.remove();
    if (restoreFocus && doc.defaultView && previousFocus instanceof doc.defaultView.HTMLElement) {
      previousFocus.focus({ preventScroll: true });
    }
  }
}

/** Returning false cancels feedback, e.g. while a fresh verification code is requested. */
export function useCopyAction(
  copy: (trigger: HTMLButtonElement) => Promise<void | false>,
  { onFailure, keepFailure = false }: { onFailure?: () => void; keepFailure?: boolean } = {},
) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const reset = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [state, setState] = useState<CopyState>({ status: "idle" });
  useEffect(() => () => clearTimeout(reset.current), []);

  async function run(trigger: HTMLButtonElement) {
    if (pending.current || trigger.disabled) return;
    pending.current = true;
    clearTimeout(reset.current);
    setState({ status: "pending" });
    try {
      const result = await copy(trigger);
      if (buttonRef.current !== trigger) return;
      if (result === false) {
        setState({ status: "idle" });
        return;
      }
      setState({ status: "copied" });
    } catch (error) {
      if (buttonRef.current !== trigger) return;
      setState({ status: "failed", error: error instanceof Error ? error.message : "复制失败，请重试" });
      onFailure?.();
      if (keepFailure) return;
    } finally {
      pending.current = false;
    }
    reset.current = setTimeout(() => setState({ status: "idle" }), 1500);
  }
  return { buttonRef, state, run };
}

export function CopyButton({
  text, label = "复制", copiedLabel = "已复制", size = "xs", variant = "ghost", onManualCopy, ...props
}: CopyButtonProps) {
  const { buttonRef, state: { status }, run } = useCopyAction(trigger => writeClipboard(text, trigger, onManualCopy ? "manual" : "command"), { onFailure: onManualCopy });
  const feedback = status === "copied" ? copiedLabel : status === "failed" ? "复制失败" : "";
  return <>
    <Button {...props} ref={buttonRef} size={size} variant={variant}
      data-copy-status={status} aria-busy={status === "pending"}
      onClick={event => void run(event.currentTarget)}>{feedback || label}</Button>
    <span role="status" className="sr-only">{feedback}</span>
  </>;
}
