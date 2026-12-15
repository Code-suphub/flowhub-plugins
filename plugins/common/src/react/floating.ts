import { useLayoutEffect, useState, type RefObject } from "react";

function verticalSpace(anchor: DOMRect, top: number, bottom: number, height: number,
  margin = 8, gap = 6, preferAbove = false) {
  const above = Math.max(0, anchor.top - top - margin - gap);
  const below = Math.max(0, bottom - anchor.bottom - margin - gap);
  const flip = preferAbove ? above >= height || above > below : below < height && above > below;
  return { above, below, placement: flip ? "above" as const : "below" as const };
}

/** Fixed portal menus and native help popovers share viewport clamping. */
export function floatingPosition(anchor: DOMRect, width: number, height: number,
  alignRight = true, preferAbove = false, margin = 8, gap = 6) {
  const { placement } = verticalSpace(anchor, 0, window.innerHeight, height, margin, gap, preferAbove);
  const left = alignRight ? anchor.right - width : anchor.left;
  const top = placement === "above" ? anchor.top - height - gap : anchor.bottom + gap;
  return {
    left: Math.max(margin, Math.min(left, window.innerWidth - margin - width)),
    top: Math.max(margin, Math.min(top, window.innerHeight - margin - height)),
  };
}

/** Retain the owner dialog's focus scope while escaping overflow and transforms. */
export function showFloatingSurface(surface: HTMLElement) {
  if (!surface.showPopover) return;
  try {
    surface.setAttribute("popover", "manual");
    surface.showPopover();
    return () => {
      if (surface.matches(":popover-open")) surface.hidePopover();
      surface.removeAttribute("popover");
    };
  } catch {
    surface.removeAttribute("popover");
  }
}

/** Follow the anchor, but don't reposition when the user scrolls inside the popup. */
export function followAnchor(anchor: HTMLElement, panel: HTMLElement, measure: () => void) {
  function onScroll(event: Event) {
    if (!(event.target instanceof window.Node && panel.contains(event.target))) measure();
  }
  measure();
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
  observer?.observe(anchor);
  observer?.observe(panel);
  window.addEventListener("resize", measure);
  window.addEventListener("scroll", onScroll, true);
  return () => {
    observer?.disconnect();
    window.removeEventListener("resize", measure);
    window.removeEventListener("scroll", onScroll, true);
  };
}

/** Keep listboxes inline when possible so modal focus, theme and option scrolling stay local. */
export function useListboxPlacement(open: boolean, shellRef: RefObject<HTMLElement | null>,
  menuRef: RefObject<HTMLElement | null>, options: readonly unknown[], fitMenuToContent = false) {
  const [placement, setPlacement] = useState<"above" | "below">("below");
  const [menuMaxHeight, setMenuMaxHeight] = useState(256);
  useLayoutEffect(() => {
    if (!open || !shellRef.current || !menuRef.current) return;

    function measure(): void {
      const shell = shellRef.current;
      const menu = menuRef.current;
      if (!shell || !menu) return;

      const viewportBottom = window.innerHeight;
      const viewportRight = document.documentElement.clientWidth || window.innerWidth;
      let top = 0;
      let bottom = viewportBottom;
      let left = 0;
      let right = viewportRight;
      for (let parent = shell.parentElement; parent; parent = parent.parentElement) {
        const { overflowX, overflowY } = window.getComputedStyle(parent);
        const clipsY = /^(auto|scroll|hidden|clip|overlay)$/.test(overflowY);
        const clipsX = fitMenuToContent && /^(auto|scroll|hidden|clip|overlay)$/.test(overflowX);
        if (!clipsX && !clipsY) continue;
        const bounds = parent.getBoundingClientRect();
        if (clipsY) {
          const innerTop = bounds.top + parent.clientTop;
          top = Math.max(top, innerTop);
          bottom = Math.min(bottom, innerTop + parent.clientHeight);
        }
        if (clipsX) {
          const innerLeft = bounds.left + parent.clientLeft;
          left = Math.max(left, innerLeft);
          right = Math.min(right, innerLeft + parent.clientWidth);
        }
      }

      const trigger = shell.getBoundingClientRect();
      const anchorVisible = trigger.bottom > top && trigger.top < bottom;
      const desiredHeight = Math.min(256, menu.scrollHeight || 256);
      const maxInlineSpace = Math.max(trigger.top - top, bottom - trigger.bottom) - 14;
      const maxViewportSpace = Math.max(trigger.top, viewportBottom - trigger.bottom) - 14;
      // 原生 popover 保留 DOM 层级和主题继承，同时可在模态弹窗内脱离裁切。
      // 容器内能显示至少两行时保留原位，较长的菜单仍可自行滚动。
      const needsSpace = anchorVisible && Math.min(desiredHeight, 96) > maxInlineSpace;
      const lift = needsSpace && maxViewportSpace > maxInlineSpace
        && typeof menu.showPopover === "function";
      if (lift) {
        if (!menu.matches(":popover-open")) {
          menu.setAttribute("popover", "manual");
          menu.showPopover();
        }
        top = 0;
        bottom = viewportBottom;
        left = 0;
        right = viewportRight;
      } else {
        menu.removeAttribute("popover");
      }

      const { above: spaceAbove, below: spaceBelow, placement: nextPlacement } =
        verticalSpace(trigger, top, bottom, desiredHeight);
      // 无法脱离裁切时，允许菜单覆盖触发器附近的空间，避免只剩几像素可滚动。
      const overlap = needsSpace && !lift;
      const inlineHeight = Math.max(0, bottom - top - 8);
      const inlineTop = Math.max(top + 4, Math.min(trigger.bottom + 6, bottom - 4 - Math.min(desiredHeight, inlineHeight)));
      const origin = trigger.left + shell.clientLeft;
      Object.assign(menu.style, {
        position: lift ? "fixed" : "",
        margin: lift || overlap ? "0" : "",
        top: lift ? (nextPlacement === "below" ? `${trigger.bottom + 6}px` : "auto")
          : overlap ? `${inlineTop - trigger.top - shell.clientTop}px` : "",
        bottom: lift || overlap ? (lift && nextPlacement === "above" ? `${viewportBottom - trigger.top + 6}px` : "auto") : "",
        right: lift ? "auto" : "",
        width: lift && !fitMenuToContent ? `${Math.min(shell.clientWidth, viewportRight - 8)}px` : "",
        minWidth: lift && fitMenuToContent ? `${Math.min(shell.clientWidth, viewportRight - 8)}px` : "",
      });
      if (fitMenuToContent) {
        left += 4;
        right -= 4;
        menu.style.setProperty("--fh-menu-available-width", `${Math.max(0, right - left)}px`);
      }
      if (lift || fitMenuToContent) {
        const menuLeft = Math.max(left, Math.min(origin, right - menu.offsetWidth));
        menu.style.left = `${lift ? menuLeft : menuLeft - origin}px`;
      } else {
        menu.style.left = "";
      }
      setPlacement(nextPlacement);
      const availableHeight = overlap ? inlineHeight : nextPlacement === "above" ? spaceAbove : spaceBelow;
      setMenuMaxHeight(Math.min(256, availableHeight));
    }

    return followAnchor(shellRef.current, menuRef.current, measure);
  }, [open, fitMenuToContent, options, shellRef, menuRef]);
  return { placement, menuMaxHeight };
}
