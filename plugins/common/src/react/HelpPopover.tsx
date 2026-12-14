import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import { cx } from "./cx";

export interface HelpPopoverProps {
  children: ReactNode;
  label?: string;
  className?: string;
  panelClassName?: string;
  triggerClassName?: string;
  placement?: "bottomLeft" | "bottomRight" | "topLeft" | "topRight";
  maxWidth?: number;
  zIndex?: number;
}

interface PanelPosition {
  left: number;
  top: number;
  width: number;
}

/** 悬停或聚焦时预览说明，点击后保持展开，再点击可关闭。 */
export function HelpPopover({
  children,
  label = "显示说明",
  className,
  panelClassName, triggerClassName, placement = "bottomLeft", maxWidth = 352, zIndex = 1000,
}: HelpPopoverProps) {
  const generatedId = useId().replace(/:/g, "");
  const panelId = `fh-help-${generatedId}`;
  const rootRef = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLSpanElement>(null);
  const [mode, setMode] = useState<"closed" | "preview" | "pinned">("closed");
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leaveTimer.current), []);
  const open = mode !== "closed";
  const [position, setPosition] = useState<PanelPosition | null>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) setMode("closed");
    }

    function handleEscape(event: KeyboardEvent): void {
      if (event.key !== "Escape") return;
      if (event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      // 回焦可能触发预览，最后关闭以免被回焦重新打开。
      triggerRef.current?.focus({ preventScroll: true });
      setMode("closed");
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleEscape, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }

    // Keep the panel in its dialog and theme, above transformed or clipped ancestors.
    const surface = panelRef.current;
    if (surface?.showPopover) {
      try {
        surface.setAttribute("popover", "manual");
        surface.showPopover();
      } catch {
        surface.removeAttribute("popover");
      }
    }

    function updatePosition(): void {
      const trigger = triggerRef.current;
      const panel = panelRef.current;
      if (!trigger || !panel) return;

      const margin = 12;
      const gap = 8;
      const triggerRect = trigger.getBoundingClientRect();
      const width = Math.max(0, Math.min(maxWidth, window.innerWidth - margin * 2));
      const height = panel.getBoundingClientRect().height;
      const left = Math.min(
        window.innerWidth - width - margin,
        Math.max(margin, placement.endsWith("Right") ? triggerRect.right - width : triggerRect.left),
      );
      const below = triggerRect.bottom + gap;
      const roomAbove = triggerRect.top - gap - margin;
      const roomBelow = window.innerHeight - margin - below;
      const above = placement.startsWith("top")
        ? roomAbove >= height || roomAbove > roomBelow
        : roomBelow < height && roomAbove > roomBelow;
      const top = Math.max(margin, Math.min(window.innerHeight - margin - height,
        above ? triggerRect.top - gap - height : below));

      setPosition({ left, top, width });
    }

    updatePosition();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updatePosition);
    if (surface) observer?.observe(surface);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      observer?.disconnect();
      if (surface?.hasAttribute("popover")) surface.hidePopover?.();
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, placement, maxWidth]);

  const panelStyle: CSSProperties = {
    position: "fixed", margin: 0, right: "auto", bottom: "auto", zIndex,
    left: position?.left ?? -9999, top: position?.top ?? -9999,
    width: position?.width ?? `min(${maxWidth}px, calc(100vw - 24px))`,
    maxHeight: "calc(100dvh - 24px)", overflow: "auto", overscrollBehavior: "contain",
    boxSizing: "border-box", overflowWrap: "anywhere", whiteSpace: "normal",
    visibility: position ? undefined : "hidden",
  };

  function preview(): void {
    clearTimeout(leaveTimer.current);
    setMode((current) => current === "closed" ? "preview" : current);
  }

  return (
    <span
      ref={rootRef}
      className={cx("fh-help relative inline-flex align-middle", className)}
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch") preview();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "touch" && !triggerRef.current?.matches(":focus-visible")) {
          const closePreview = () => setMode((current) => current === "preview" ? "closed" : current);
          // Allow the pointer to cross the gap to the scrollable panel.
          if (event.relatedTarget instanceof window.Node) leaveTimer.current = setTimeout(closePreview, 160);
          else closePreview();
        }
      }}
      onFocusCapture={preview}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setMode("closed");
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName ?? "fh-help__trigger inline-flex h-8 min-h-8 w-8 min-w-8 shrink-0 items-center justify-center rounded-md border-0 bg-transparent p-0 text-[var(--fh-muted,#a9c0b2)] transition-colors hover:text-[var(--fh-text,#ffffff)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fh-accent,#b9f2ca)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--fh-canvas,#09130e)]"}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-describedby={open ? panelId : undefined}
        onClick={() => setMode((current) => current === "pinned" ? "closed" : "pinned")}
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
          <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="8" cy="5" r=".8" fill="currentColor" />
          <path d="M8 7.5v3.7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </button>
      {open ? (
        <span
          ref={panelRef}
          id={panelId}
          role="region"
          aria-label={label}
          style={panelStyle}
          className={cx(
            "fh-help__content fixed rounded-[10px] border border-[var(--fh-border,#355442)] bg-[var(--fh-surface,#0c1912)] px-3 py-2.5 text-left text-sm font-normal normal-case tracking-normal leading-6 text-[var(--fh-text,#bed0c4)] shadow-[var(--fh-popover-shadow,0_8px_24px_rgba(0,0,0,0.22))]",
            panelClassName,
          )}
        >
          {children}
        </span>
      ) : null}
    </span>
  );
}
