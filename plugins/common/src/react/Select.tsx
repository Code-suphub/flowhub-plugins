import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";

import { cx } from "./cx";
import { observePopupOwner } from '../../../../../common-components/packages/frontend/dom/popup';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  id?: string;
  name?: string;
  placeholder?: string;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
  fitMenuToContent?: boolean;
}

function firstEnabledIndex(options: SelectOption[]): number {
  return options.findIndex((option) => !option.disabled);
}

function lastEnabledIndex(options: SelectOption[]): number {
  for (let index = options.length - 1; index >= 0; index -= 1) {
    if (!options[index]?.disabled) return index;
  }
  return -1;
}

function nextEnabledIndex(
  options: SelectOption[],
  currentIndex: number,
  direction: 1 | -1,
): number {
  if (!options.length) return -1;

  for (let offset = 1; offset <= options.length; offset += 1) {
    const index = (currentIndex + direction * offset + options.length) % options.length;
    if (!options[index]?.disabled) return index;
  }

  return -1;
}

/** 保留页面下拉皮肤，菜单空间不足时使用浏览器顶层避开滚动容器裁切。 */
export function Select({
  options,
  value,
  onChange,
  id,
  name,
  placeholder = "请选择",
  ariaLabel,
  ariaDescribedBy,
  "aria-label": ariaLabelAttribute,
  "aria-describedby": ariaDescribedByAttribute,
  disabled = false,
  required = false,
  className,
  triggerClassName,
  menuClassName,
  fitMenuToContent = false,
}: SelectProps) {
  const generatedId = useId().replace(/:/g, "");
  const selectId = id ?? `fh-select-${generatedId}`;
  const listboxId = `${selectId}-listbox`;
  const shellRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const scrollActiveRef = useRef(false);
  const restoreFocusRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<"above" | "below">("below");
  const [menuMaxHeight, setMenuMaxHeight] = useState(256);
  const selectedIndex = options.findIndex((option) => option.value === value);
  const [activeIndex, setActiveIndex] = useState(
    selectedIndex >= 0 ? selectedIndex : firstEnabledIndex(options),
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const resolvedAriaLabel = ariaLabelAttribute ?? ariaLabel;
  const resolvedAriaDescribedBy = ariaDescribedByAttribute ?? ariaDescribedBy;
  useEffect(() => {
    if (!open) return;
    if (disabled) { setOpen(false); return; }
    return shellRef.current ? observePopupOwner(shellRef.current, () => setOpen(false)) : undefined;
  }, [open, disabled]);
  const activeOptionId =
    activeIndex >= 0 ? `${selectId}-option-${activeIndex}` : undefined;

  const enabledOptionCount = useMemo(
    () => options.reduce((count, option) => count + (option.disabled ? 0 : 1), 0),
    [options],
  );

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => menuRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (open || disabled || !restoreFocusRef.current) return;
    const frame = window.requestAnimationFrame(() => {
      restoreFocusRef.current = false;
      const trigger = triggerRef.current;
      if (!trigger) return;
      const owner = trigger.ownerDocument;
      // 保存期间触发器可能暂时禁用，只在焦点仍停留于页面时回焦。
      if (owner.activeElement === owner.body) trigger.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, disabled]);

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
      const desiredHeight = Math.min(256, menu.scrollHeight);
      const maxInlineSpace = Math.max(trigger.top - top, bottom - trigger.bottom) - 14;
      const maxViewportSpace = Math.max(trigger.top, viewportBottom - trigger.bottom) - 14;
      // 原生 popover 保留 DOM 层级和主题继承，同时可在模态弹窗内脱离裁切。
      // 容器内能显示至少两行时保留原位，较长的菜单仍可自行滚动。
      const needsSpace = anchorVisible && Math.min(desiredHeight, 96) > maxInlineSpace;
      const lift = needsSpace && maxViewportSpace > maxInlineSpace
        && typeof menu.showPopover === "function";
      if (lift) {
        if (!menu.hasAttribute("popover")) {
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

      const spaceAbove = Math.max(0, trigger.top - top - 14);
      const spaceBelow = Math.max(0, bottom - trigger.bottom - 14);
      const nextPlacement = spaceBelow < desiredHeight && spaceAbove > spaceBelow ? "above" : "below";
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
      setMenuMaxHeight(Math.min(256, menu.scrollHeight, availableHeight));
    }

    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, fitMenuToContent, options]);

  useLayoutEffect(() => {
    if (!open || !scrollActiveRef.current || !menuRef.current || !activeOptionId) return;
    scrollActiveRef.current = false;
    const menu = menuRef.current;
    const option = document.getElementById(activeOptionId);
    if (!option) return;
    const bounds = menu.getBoundingClientRect();
    const item = option.getBoundingClientRect();
    if (item.top < bounds.top) menu.scrollTop -= bounds.top - item.top;
    else if (item.bottom > bounds.bottom) menu.scrollTop += item.bottom - bounds.bottom;
  }, [activeOptionId, menuMaxHeight, open, placement]);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent): void {
      if (!shellRef.current?.contains(event.target as Node)) setOpen(false);
    }

    function handleEscape(event: KeyboardEvent): void {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  function openMenu(preferredIndex?: number): void {
    if (disabled || enabledOptionCount === 0) return;
    restoreFocusRef.current = false;
    scrollActiveRef.current = true;
    const nextIndex =
      preferredIndex ??
      (selectedIndex >= 0 && !options[selectedIndex]?.disabled
        ? selectedIndex
        : firstEnabledIndex(options));
    setActiveIndex(nextIndex);
    setOpen(true);
  }

  function commit(index: number): void {
    const option = options[index];
    if (!option || option.disabled) return;
    restoreFocusRef.current = true;
    onChange(option.value);
    setOpen(false);
  }

  function handleTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>): void {
    const enabledSelection = selectedIndex >= 0 && !options[selectedIndex]?.disabled;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      openMenu(enabledSelection ? selectedIndex : firstEnabledIndex(options));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      openMenu(enabledSelection ? selectedIndex : lastEnabledIndex(options));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openMenu();
    }
  }

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLUListElement>): void {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      scrollActiveRef.current = true;
      setActiveIndex((current) =>
        nextEnabledIndex(options, current, event.key === "ArrowDown" ? 1 : -1),
      );
    } else if (event.key === "Home") {
      event.preventDefault();
      scrollActiveRef.current = true;
      setActiveIndex(firstEnabledIndex(options));
    } else if (event.key === "End") {
      event.preventDefault();
      scrollActiveRef.current = true;
      setActiveIndex(lastEnabledIndex(options));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      commit(activeIndex);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div
      ref={shellRef}
      className={cx("fh-select relative min-w-0", className)}
      data-open={open || undefined}
    >
      {name ? (
        <input type="hidden" name={name} value={value} disabled={disabled} />
      ) : null}
      <button
        ref={triggerRef}
        id={selectId}
        type="button"
        className={cx(
          "fh-select__trigger flex min-h-11 w-full items-center justify-between gap-3 rounded-[10px] border border-[var(--fh-border,#304b3c)] bg-[var(--fh-canvas,#0b1711)] px-3.5 text-left text-sm text-[var(--fh-text,#e5f0e9)] shadow-[inset_0_1px_0_rgba(255,255,255,0.025)] transition-[border-color,background-color,box-shadow] hover:border-[var(--fh-border,#557462)] hover:bg-[var(--fh-canvas,#0e1c15)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fh-accent,#b9f2ca)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--fh-canvas,#09130e)] disabled:cursor-not-allowed disabled:opacity-45",
          triggerClassName,
        )}
        aria-label={resolvedAriaLabel}
        aria-describedby={resolvedAriaDescribedBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-required={required || undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className={cx("truncate", !selectedOption && "text-[var(--fh-muted,#70877a)]")}>
          {selectedOption?.label ?? placeholder}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 12 8"
          className={cx(
            "h-2 w-3 shrink-0 text-[var(--fh-muted,#8eaa99)] transition-transform duration-150 motion-reduce:transition-none",
            open && "rotate-180",
          )}
          fill="none"
        >
          <path d="m1 1 5 5 5-5" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>

      {open ? (
        <ul
          ref={menuRef}
          id={listboxId}
          role="listbox"
          tabIndex={-1}
          aria-label={resolvedAriaLabel ?? "可选项"}
          aria-activedescendant={activeOptionId}
          data-fit-content={fitMenuToContent || undefined}
          style={{ maxHeight: menuMaxHeight, overscrollBehavior: "contain" }}
          className={cx(
            "fh-select__menu absolute z-50 box-border overflow-y-auto rounded-[10px] border border-[var(--fh-border,#355442)] bg-[var(--fh-canvas,#0b1711)] p-1.5 text-sm text-[var(--fh-text,#dce9e0)] outline-none shadow-[var(--fh-popover-shadow,0_8px_24px_rgba(0,0,0,0.22))]",
            fitMenuToContent
              ? "w-max min-w-[min(100%,var(--fh-menu-available-width,100%))] max-w-[min(20rem,var(--fh-menu-available-width,calc(100vw_-_8px)))]"
              : "w-full",
            placement === "above" ? "bottom-full mb-1.5" : "top-full mt-1.5",
            menuClassName,
          )}
          onKeyDown={handleMenuKeyDown}
        >
          {options.map((option, index) => (
            <li
              key={option.value}
              id={`${selectId}-option-${index}`}
              role="option"
              aria-selected={option.value === value}
              aria-disabled={option.disabled || undefined}
              data-highlighted={index === activeIndex && !option.disabled || undefined}
              className={cx(
                "fh-select__option flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-[7px] px-3 py-2",
                index === activeIndex && !option.disabled && "bg-[var(--fh-surface,#1a3024)] text-[var(--fh-text,#ffffff)] outline-1 -outline-offset-1 outline-[var(--fh-accent,#a9e8bc)] forced-colors:outline-[Highlight]",
                option.value === value && "font-semibold text-[var(--fh-accent,#b9efc9)]",
                option.disabled
                  ? "cursor-not-allowed text-[var(--fh-muted,#52685b)]"
                  : "hover:bg-[var(--fh-surface,#16291f)]",
              )}
              onMouseEnter={() => {
                if (!option.disabled) setActiveIndex(index);
              }}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => commit(index)}
            >
              <span className="fh-select__option-label truncate">{option.label}</span>
              {option.value === value ? (
                <span aria-hidden="true" className="fh-select__indicator shrink-0 text-[var(--fh-accent,#a9e8bc)]">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path d="m3.5 8.5 3 3 6-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
