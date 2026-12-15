import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";

import type { SelectOption } from "./Select";
import { cx } from "./cx";
import { Icon } from "./Icon";
import { DisclosureChevron } from "./DisclosureChevron";
import { Button } from "./Button";
import { observePopupOwner } from '../../../../../common-components/packages/frontend/dom/popup';

export interface ComboboxOption extends SelectOption {
  search?: string;
}

export interface ComboboxProps {
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  id?: string;
  name?: string;
  placeholder?: string;
  emptyMessage?: string;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  inputClassName?: string;
  menuClassName?: string;
  /** Persist typed values as well as selected options. */
  allowCustomValue?: boolean;
  /** Preserve scripts and other values containing line breaks. */
  multiline?: boolean;
}

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase();
}

export function Combobox(props: ComboboxProps) {
  return <ComboboxControl {...props} />;
}

export interface MultiComboboxProps extends Omit<ComboboxProps, 'value' | 'onChange' | 'allowCustomValue' | 'multiline'> {
  value: string[];
  onChange: (value: string[]) => void;
  maxSelected?: number;
}

export function MultiCombobox({ value, onChange, maxSelected, ...props }: MultiComboboxProps) {
  return <ComboboxControl {...props} value="" onChange={() => {}} multipleValue={value} onMultipleChange={onChange} maxSelected={maxSelected} />;
}

function ComboboxControl({
  options,
  value,
  onChange,
  id,
  name,
  placeholder = "输入或选择",
  emptyMessage = "没有匹配项",
  ariaLabel,
  ariaDescribedBy,
  "aria-label": ariaLabelAttribute,
  "aria-describedby": ariaDescribedByAttribute,
  disabled = false,
  required = false,
  className,
  inputClassName,
  menuClassName,
  allowCustomValue = false,
  multiline = false,
  multipleValue,
  onMultipleChange,
  maxSelected = Infinity,
}: ComboboxProps & { multipleValue?: string[]; onMultipleChange?: (value: string[]) => void; maxSelected?: number }) {
  const generatedId = useId().replace(/:/g, "");
  const comboboxId = id ?? `fh-combobox-${generatedId}`;
  const listboxId = `${comboboxId}-listbox`;
  const shellRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const scrollActiveRef = useRef(false);
  const keyboardSelectionRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [menuPlacement, setMenuPlacement] = useState<"above" | "below">("below");
  const [menuMaxHeight, setMenuMaxHeight] = useState(256);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const selectedOption = options.find((option) => option.value === value);
  const isSelected = (option: ComboboxOption) => multipleValue ? multipleValue.includes(option.value) : option.value === value;
  const isDisabled = (option: ComboboxOption) => option.disabled || Boolean(multipleValue && multipleValue.length >= maxSelected && !isSelected(option));
  const summary = multipleValue?.map((item) => options.find((option) => option.value === item)?.label ?? item).join('、');
  const resolvedAriaLabel = ariaLabelAttribute ?? ariaLabel;
  const resolvedAriaDescribedBy = ariaDescribedByAttribute ?? ariaDescribedBy;
  useEffect(() => {
    const dismiss = () => { setOpen(false); setQuery(''); };
    if (!open) return;
    if (disabled) { dismiss(); return; }
    return shellRef.current ? observePopupOwner(shellRef.current, dismiss) : undefined;
  }, [open, disabled]);

  const filteredOptions = useMemo(() => {
    const keyword = normalize(query);
    if (!keyword) return options;
    return options.filter((option) => normalize(`${option.label} ${option.value} ${option.search ?? ''}`).includes(keyword));
  }, [options, query]);

  const activeOption = filteredOptions[activeIndex];
  const activeOptionId = open && activeOption
    ? `${comboboxId}-option-${activeIndex}`
    : undefined;

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent): void {
      if (shellRef.current?.contains(event.target as Node)) return;
      setOpen(false);
      setQuery("");
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  useEffect(() => {
    setActiveIndex((current) => current >= 0 && current < filteredOptions.length && !filteredOptions[current].disabled
      ? current : filteredOptions.findIndex((option) => !option.disabled));
  }, [filteredOptions]);

  useLayoutEffect(() => {
    if (!open || !shellRef.current) return;
    const shell = shellRef.current;
    let scrollParent = shell.parentElement;
    while (scrollParent && !/(auto|scroll)/.test(getComputedStyle(scrollParent).overflowY)) scrollParent = scrollParent.parentElement;
    const boundary = scrollParent?.getBoundingClientRect();
    const trigger = shell.getBoundingClientRect();
    const top = Math.max(0, boundary?.top ?? 0) + 8;
    const bottom = Math.min(window.innerHeight, boundary?.bottom ?? window.innerHeight) - 8;
    const above = Math.max(0, trigger.top - top - 6);
    const below = Math.max(0, bottom - trigger.bottom - 6);
    const placement = below < 256 && above > below ? "above" : "below";
    setMenuPlacement(placement);
    setMenuMaxHeight(Math.min(256, placement === "above" ? above : below));
  }, [open]);

  useEffect(() => {
    if (!scrollActiveRef.current || !activeOptionId || !menuRef.current) return;
    scrollActiveRef.current = false;
    const option = document.getElementById(activeOptionId);
    if (!option) return;
    const menu = menuRef.current;
    const item = option.getBoundingClientRect();
    const viewport = menu.getBoundingClientRect();
    if (item.top < viewport.top) menu.scrollTop -= viewport.top - item.top;
    else if (item.bottom > viewport.bottom) menu.scrollTop += item.bottom - viewport.bottom;
  }, [activeOptionId, menuMaxHeight, menuPlacement, query]);

  function openMenu(): void {
    if (disabled || !options.length) return;
    scrollActiveRef.current = true;
    keyboardSelectionRef.current = false;
    const selectedIndex = filteredOptions.findIndex((option) => option.value === value && !option.disabled);
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : filteredOptions.findIndex((option) => !option.disabled));
    setOpen(true);
  }

  function closeMenu(): void {
    setOpen(false);
    setQuery("");
  }

  function commit(option: ComboboxOption | undefined): void {
    if (disabled || !option || isDisabled(option)) return;
    if (multipleValue && onMultipleChange) {
      onMultipleChange(isSelected(option) ? multipleValue.filter((item) => item !== option.value) : [...multipleValue, option.value]);
      return;
    }
    onChange(option.value);
    closeMenu();
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  function moveActive(direction: 1 | -1): void {
    if (!filteredOptions.length) return;
    scrollActiveRef.current = true;
    setActiveIndex((current) => {
      const origin = current >= 0 ? current : (direction === 1 ? -1 : 0);
      for (let offset = 1; offset <= filteredOptions.length; offset += 1) {
        const index = (origin + direction * offset + filteredOptions.length) % filteredOptions.length;
        if (!isDisabled(filteredOptions[index])) return index;
      }
      return current;
    });
  }

  function handleInput(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>): void {
    setQuery(event.target.value);
    if (allowCustomValue) onChange(event.target.value);
    keyboardSelectionRef.current = false;
    scrollActiveRef.current = true;
    setActiveIndex(0);
    setOpen(true);
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>): void {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) openMenu();
      else moveActive(event.key === "ArrowDown" ? 1 : -1);
      keyboardSelectionRef.current = true;
    } else if (event.key === "Enter" && open && !(multiline && event.shiftKey)) {
      event.preventDefault();
      if (allowCustomValue && !keyboardSelectionRef.current) closeMenu();
      else commit(activeOption);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
    } else if (event.key === "Tab") {
      closeMenu();
    }
  }

  const inputProps = {
    id: comboboxId,
    role: "combobox",
    autoComplete: "off",
    className: cx("fh-combobox__input min-h-10 min-w-0 flex-1 !rounded-none !border-0 !bg-transparent px-2.5 text-sm text-[var(--fh-text,#e5f0e9)] !shadow-none !outline-none placeholder:text-[var(--fh-muted,#70877a)] disabled:cursor-not-allowed", inputClassName),
    value: allowCustomValue ? value : open ? query : (multipleValue ? (multipleValue.length > 2 ? `已选 ${multipleValue.length} 项` : summary ?? '') : selectedOption?.label ?? ""),
    title: allowCustomValue ? value : summary,
    placeholder,
    "aria-label": resolvedAriaLabel,
    "aria-describedby": resolvedAriaDescribedBy,
    "aria-autocomplete": "list" as const,
    "aria-controls": listboxId,
    "aria-expanded": open,
    "aria-activedescendant": activeOptionId,
    "aria-required": required || undefined,
    disabled,
    onFocus: openMenu,
    onBlur: (event: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (!shellRef.current?.contains(event.relatedTarget as Node)) closeMenu();
    },
    onChange: handleInput,
    onKeyDown: handleKeyDown,
  };

  return (
    <div ref={shellRef} className={cx("fh-combobox relative min-w-0", className)} data-open={open || undefined} onBlur={event => { if (!shellRef.current?.contains(event.relatedTarget as Node)) closeMenu(); }}>
      {name ? (multipleValue ?? [value]).map(item => <input key={item} type="hidden" name={name} value={item} disabled={disabled} />) : null}
      <div className="fh-combobox__control flex min-h-11 min-w-0 items-center overflow-hidden rounded-[10px] border border-[var(--fh-border,#304b3c)] bg-[var(--fh-canvas,#0b1711)] shadow-[inset_0_1px_0_rgba(255,255,255,0.025)] transition-[border-color,background-color,box-shadow] hover:border-[var(--fh-border,#557462)] hover:bg-[var(--fh-canvas,#0e1c15)] focus-within:border-[var(--fh-accent,#a9e8bc)] focus-within:ring-1 focus-within:ring-[var(--fh-accent,#b9f2ca)] motion-reduce:transition-none">
        <svg aria-hidden="true" viewBox="0 0 20 20" className="ml-3 h-4 w-4 shrink-0 text-[var(--fh-muted,#6f8979)]" fill="none">
          <circle cx="8.5" cy="8.5" r="5" stroke="currentColor" strokeWidth="1.6" />
          <path d="m12.3 12.3 4 4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6" />
        </svg>
        {multiline ? <textarea {...inputProps} rows={Math.min(4, Math.max(1, value.split('\n').length))} ref={element => { inputRef.current = element; }} /> : <input {...inputProps} type="text" ref={element => { inputRef.current = element; }} />}
        <button
          type="button"
          tabIndex={-1}
          className="fh-combobox__toggle grid min-h-10 w-10 shrink-0 place-items-center !border-0 !bg-transparent text-[var(--fh-muted,#8eaa99)] !shadow-none hover:text-[var(--fh-text,#ffffff)] disabled:cursor-not-allowed disabled:opacity-45"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-label={open ? "收起选项" : "展开选项"}
          disabled={disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (open) closeMenu();
            else {
              openMenu();
              inputRef.current?.focus();
            }
          }}
        >
          <DisclosureChevron />
        </button>
      </div>

      {open && !disabled ? (
        <div ref={menuRef} style={{ maxHeight: menuMaxHeight, overscrollBehavior: 'contain' }} className={cx("fh-combobox__menu absolute z-50 w-full overflow-y-auto rounded-[10px] border border-[var(--fh-border,#355442)] bg-[var(--fh-canvas,#0b1711)] p-1.5 text-sm text-[var(--fh-text,#dce9e0)] shadow-[0_18px_50px_rgba(0,0,0,0.42)]", menuPlacement === "above" ? "bottom-full mb-1.5" : "top-full mt-1.5", menuClassName)}>
        {multipleValue ? <div className="flex items-center justify-between gap-2 px-2 py-1">
          <Button size="sm" variant="ghost" disabled={disabled || !filteredOptions.some(option => !isDisabled(option) && !isSelected(option))} onMouseDown={event => event.preventDefault()} onClick={() => onMultipleChange?.([...new Set([...multipleValue, ...filteredOptions.filter(option => !option.disabled).map(option => option.value)])].slice(0, maxSelected))}>选择筛选结果</Button>
          <Button size="sm" variant="ghost" disabled={disabled || !multipleValue.length} onMouseDown={event => event.preventDefault()} onClick={() => onMultipleChange?.([])}>清空</Button>
        </div> : null}
        <ul id={listboxId} role="listbox" aria-multiselectable={multipleValue ? true : undefined} aria-label={resolvedAriaLabel ?? "可选项"} className="m-0 list-none p-0">
          {filteredOptions.length ? filteredOptions.map((option, index) => (
            <li
              key={option.value}
              id={`${comboboxId}-option-${index}`}
              role="option"
              aria-selected={isSelected(option)}
              data-highlighted={index === activeIndex && !isDisabled(option) || undefined}
              aria-disabled={isDisabled(option) || undefined}
              className={cx(
                "fh-combobox__option flex min-h-10 cursor-pointer items-center rounded-[7px] px-3 py-2 outline-none",
                index === activeIndex && !isDisabled(option) && "bg-[var(--fh-surface,#1a3024)] forced-colors:outline-1 forced-colors:outline-[Highlight] text-[var(--fh-text,#ffffff)]",
                isSelected(option) && "font-semibold text-[var(--fh-accent,#b9efc9)]",
                isDisabled(option) ? "cursor-not-allowed text-[var(--fh-muted,#52685b)]" : "hover:bg-[var(--fh-surface,#16291f)]",
              )}
              onMouseEnter={() => { if (!isDisabled(option)) setActiveIndex(index); }}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => commit(option)}
            >
              {multipleValue ? <span aria-hidden="true" className="mr-2 w-4 shrink-0">{isSelected(option) ? '☑' : '☐'}</span> : null}
              <span className="truncate">{option.label}</span>
              {!multipleValue && isSelected(option) && <Icon name="check" className="ml-auto shrink-0" />}
            </li>
          )) : <li className="px-3 py-3 text-[var(--fh-muted,#70877a)]" role="presentation">{emptyMessage}</li>}
        </ul>
        </div>
      ) : null}
    </div>
  );
}
