import { useEffect, useRef, useState } from "react";

import { Button, type ButtonProps } from "./Button";

export interface CopyButtonProps extends Pick<ButtonProps, "size" | "variant" | "className" | "disabled"> {
  text: string;
  label?: string;
  copiedLabel?: string;
}

type CopyStatus = "idle" | "copied" | "failed";

async function writeClipboard(text: string, trigger: HTMLButtonElement): Promise<void> {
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

  // 文本框留在当前弹窗内，避免原生模态弹窗阻止选中文本。
  const container = trigger.closest("dialog[open]") ?? doc.body;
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

/** 复制文本，并在按钮和状态播报中显示 1.5 秒的操作结果。 */
export function CopyButton({
  text,
  label = "复制",
  copiedLabel = "已复制",
  size = "xs",
  variant = "ghost",
  ...props
}: CopyButtonProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const copying = useRef(false);
  const reset = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [status, setStatus] = useState<CopyStatus>("idle");
  const feedback = status === "copied" ? copiedLabel : status === "failed" ? "复制失败" : "";

  useEffect(() => () => clearTimeout(reset.current), []);

  async function copy(trigger: HTMLButtonElement): Promise<void> {
    if (copying.current) return;
    copying.current = true;
    clearTimeout(reset.current);
    setStatus("idle");
    try {
      await writeClipboard(text, trigger);
      if (buttonRef.current) setStatus("copied");
    } catch {
      // 两种复制方式均不可用或失败时，直接反馈给用户。
      if (buttonRef.current) setStatus("failed");
    } finally {
      copying.current = false;
      if (buttonRef.current) reset.current = setTimeout(() => setStatus("idle"), 1500);
    }
  }

  return (
    <>
      <Button
        {...props}
        ref={buttonRef}
        size={size}
        variant={variant}
        data-copy-status={status}
        onClick={(event) => void copy(event.currentTarget)}
      >
        {status === "idle" ? label : feedback}
      </Button>
      <span role="status" className="sr-only">{feedback}</span>
    </>
  );
}
