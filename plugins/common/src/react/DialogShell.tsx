import { useInputGuard } from "./keyboard";
import { Icon } from "./Icon";
import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  type DialogHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";

import { IconButton } from "./IconButton";
import { cx } from "./cx";

export interface DialogShellProps
  extends Omit<DialogHTMLAttributes<HTMLDialogElement>, "children" | "title" | "open"> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  closeLabel?: string;
  closeDisabled?: boolean;
  /** Explicit decisions must not disappear on a stray pointer click. */
  dismissOnBackdrop?: boolean;
  initialFocusRef?: { current: HTMLElement | null };
  initialFocusSelection?: "end";
  contentClassName?: string;
}

function mergeRefs<T>(
  ...refs: Array<
    | ((value: T | null) => void)
    | { current: T | null }
    | null
    | undefined
  >
) {
  return (value: T | null): void => {
    refs.forEach((ref) => {
      if (typeof ref === "function") ref(value);
      else if (ref) ref.current = value;
    });
  };
}

export const DialogShell = forwardRef<HTMLDialogElement, DialogShellProps>(
  function DialogShell(
    {
      open,
      onOpenChange,
      title,
      description,
      eyebrow,
      footer,
      children,
      closeLabel = "关闭",
      closeDisabled = false,
      dismissOnBackdrop = false,
      initialFocusRef,
      initialFocusSelection,
      className,
      contentClassName,
      onCancel,
      onClose,
      onClick,
      onKeyDown,
      ...props
    },
    forwardedRef,
  ) {
    const guard = useInputGuard();
    const generatedId = useId().replace(/:/g, "");
    const titleId = `fh-dialog-${generatedId}-title`;
    const descriptionId = `fh-dialog-${generatedId}-description`;
    const dialogRef = useRef<HTMLDialogElement | null>(null);
    const bodyRef = useRef<HTMLDivElement | null>(null);
    const previousActiveElement = useRef<HTMLElement | null>(null);
    const wasOpen = useRef(false);
    const focusCycle = useRef(0);
    const closeButtonRef = useRef<HTMLButtonElement | null>(null);

    useEffect(() => () => {
      // Conditional dialogs may unmount before an open=false render can restore focus.
      const previous = previousActiveElement.current;
      if (!wasOpen.current) return;
      window.requestAnimationFrame(() => {
        if (document.activeElement === document.body && previous?.isConnected) previous.focus({ preventScroll: true });
      });
    }, []);

    useEffect(() => {
      const dialog = dialogRef.current;
      if (!dialog) return;

      if (open && !dialog.open) {
        previousActiveElement.current = document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
        const cycle = ++focusCycle.current;
        dialog.showModal();
        // A mounted dialog keeps its scroll offset between openings. Reset it
        // once, before initial focus can scroll a specific control into view.
        if (bodyRef.current) bodyRef.current.scrollTop = 0;
        wasOpen.current = true;
        window.requestAnimationFrame(() => {
          if (cycle !== focusCycle.current || !dialog.open || !dialog.isConnected) return;
          // Do not steal focus from another modal opened in the same frame.
          if (document.activeElement?.closest("dialog[open]") !== dialog && document.activeElement !== document.body) return;
          const target =
            (initialFocusRef && "current" in initialFocusRef
              ? initialFocusRef.current
              : null) ?? closeButtonRef.current;
          target?.focus();
          if (initialFocusSelection === "end" && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
            const end = target.value.length;
            target.setSelectionRange(end, end);
          }
        });
      } else if (!open && dialog.open) {
        dialog.close();
      }

      if (!open && wasOpen.current) {
        wasOpen.current = false;
        const cycle = ++focusCycle.current;
        const previous = previousActiveElement.current;
        window.requestAnimationFrame(() => {
          // Do not steal focus from a menu/dialog opened immediately after closing.
          if (cycle === focusCycle.current && (document.activeElement === document.body || dialog.contains(document.activeElement))) {
            if (previous?.isConnected) previous.focus({ preventScroll: true });
          }
        });
      }
    }, [initialFocusRef, initialFocusSelection, open]);

    function handleClose(event: SyntheticEvent<HTMLDialogElement>): void {
      // React delegates close events through the component tree, including nested dialogs.
      if (event.target !== event.currentTarget) return;
      event.stopPropagation();
      onClose?.(event);
      // The browser can deliver an earlier close event after the dialog has reopened.
      if (open && !event.currentTarget.open) onOpenChange(false);
    }

    function handleCancel(event: SyntheticEvent<HTMLDialogElement>): void {
      if (event.target !== event.currentTarget) return;
      event.stopPropagation();
      if (closeDisabled || guard.blocked()) event.preventDefault();
      onCancel?.(event);
      if (event.defaultPrevented) return;
      // Native Escape must not bypass the owner's pending/unsaved-change decision.
      event.preventDefault();
      onOpenChange(false);
    }

    function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>): void {
      onKeyDown?.(event);
      if (event.defaultPrevented || event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return;
      const dialog = event.currentTarget;
      if (!(event.target instanceof Element) || event.target.closest("dialog[open]") !== dialog) return;

      // WKWebView can move Tab from the last control out of a modal iframe.
      // Wrap its boundaries explicitly so subsequent keys still reach the dialog.
      const controls = Array.from(dialog.querySelectorAll<HTMLElement>(
        "button, input, select, textarea, a[href], area[href], [tabindex], [contenteditable=true]",
      )).filter((element) => element.tabIndex >= 0
        && !element.matches(":disabled")
        && !element.closest("[inert]")
        && element.getClientRects().length > 0
        && getComputedStyle(element).visibility === "visible");
      // During a pending confirmation all buttons may be disabled. Keep Tab in the modal.
      if (!controls.length) {
        event.preventDefault();
        event.stopPropagation();
        dialog.focus({preventScroll:true});
        return;
      }
      const first = controls[0];
      const last = controls[controls.length - 1];
      const active = document.activeElement;
      const target = event.shiftKey
        ? (active === first || active === dialog ? last : undefined)
        : (active === last || active === dialog ? first : undefined);
      if (target) {
        event.preventDefault();
        event.stopPropagation();
        target.focus();
      }
    }

    return (
      <dialog
        {...props}
        onCompositionStartCapture={event => { guard.bindings.onCompositionStartCapture(event); props.onCompositionStartCapture?.(event); }}
        onCompositionEndCapture={event => { guard.bindings.onCompositionEndCapture(); props.onCompositionEndCapture?.(event); }}
        onBlurCapture={event => { guard.bindings.onBlurCapture(event); props.onBlurCapture?.(event); }}
        onKeyDownCapture={event => { guard.bindings.onKeyDownCapture(event); if (!event.isPropagationStopped()) props.onKeyDownCapture?.(event); }}
        onSubmitCapture={event => { guard.bindings.onSubmitCapture(event); if (!event.isPropagationStopped()) props.onSubmitCapture?.(event); }}
        ref={mergeRefs(dialogRef, forwardedRef)}
        className={cx(
          "fh-dialog-shell m-auto max-h-[min(44rem,calc(100dvh-2rem))] w-[min(42rem,calc(100vw-2rem))] overflow-hidden rounded-[14px] border border-[var(--fh-border,#355442)] bg-[var(--fh-canvas,#0b1711)] p-0 text-[var(--fh-text,#dce9e0)] shadow-[0_24px_80px_rgba(0,0,0,0.58)] backdrop:bg-[var(--fh-canvas,#040b07)]/75 backdrop:backdrop-blur-[2px] focus:outline-none",
          className,
        )}
        aria-labelledby={props["aria-labelledby"] ?? titleId}
        aria-describedby={
          props["aria-describedby"] ?? (description ? descriptionId : undefined)
        }
        aria-modal="true"
        onClick={(event) => {
          onClick?.(event);
          if (dismissOnBackdrop && !closeDisabled && !event.defaultPrevented && event.target === event.currentTarget) onOpenChange(false);
        }}
        onCancel={handleCancel}
        onClose={handleClose}
        onKeyDown={handleKeyDown}
      >
        <div className={cx("fh-dialog-shell__content grid min-h-0", contentClassName)}>
          <header className="flex items-start justify-between gap-4 border-b border-[var(--fh-border,#294336)] bg-[var(--fh-surface,#101f17)] px-5 py-4">
            <div className="min-w-0">
              {eyebrow ? (
                <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--fh-muted,#6f907d)]">
                  {eyebrow}
                </p>
              ) : null}
              <h2 id={titleId} className="text-base font-semibold tracking-[0.01em] text-[var(--fh-text,#f0f7f2)]">
                {title}
              </h2>
              {description ? (
                <p id={descriptionId} className="mt-1.5 text-sm leading-5 text-[var(--fh-muted,#8fa698)]">
                  {description}
                </p>
              ) : null}
            </div>
            <IconButton ref={closeButtonRef} label={closeLabel} disabled={closeDisabled}
              className="fh-panel-close text-lg [--fh-icon-button-size:36px]" onClick={() => onOpenChange(false)}>
              <Icon name="close" />
            </IconButton>
          </header>
          <div ref={bodyRef} className="min-h-0 overflow-y-auto px-5 py-5">{children}</div>
          {footer ? (
            <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--fh-border,#294336)] bg-[var(--fh-canvas,#0d1b13)] px-5 py-3">
              {footer}
            </footer>
          ) : null}
        </div>
      </dialog>
    );
  },
);
