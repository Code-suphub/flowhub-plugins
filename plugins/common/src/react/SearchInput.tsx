import { useSearchShortcut } from './interaction';
import { isComposingKey } from "./keyboard";
import { Icon } from "./Icon";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

import { Button } from "./Button";
import { Input, type InputProps } from "./Input";
import { cx } from "./cx";

export interface SearchInputProps extends InputProps {
  /** 替换默认的 inline-block 和全宽布局。className 仍传给原生输入框。 */
  containerClassName?: string;
  /** 传入时由调用方处理受控值，省略时通过输入框的 onChange 通知。 */
  searchShortcut?: boolean;
  onClear?: () => void;
}

/** 为输入框提供清除按钮，原生属性和 ref 均指向输入框。 */
export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput(
  { searchShortcut = false, className, containerClassName, defaultValue, value, disabled, readOnly, onInput, onClear, onKeyDown, ...props },
  ref,
) {
  const inputRef = useRef<HTMLInputElement>(null);
  useSearchShortcut(inputRef, searchShortcut);
  useImperativeHandle(ref, () => inputRef.current!, []);
  const [inputValue, setInputValue] = useState(() => String(defaultValue ?? ""));
  const canShowClear = !disabled && String(value ?? inputValue).length > 0;

  useEffect(() => {
    const input = inputRef.current;
    const form = input?.form;
    const view = input?.ownerDocument.defaultView;
    if (value != null || !input || !form || !view) return;

    let frame = 0;
    const syncAfterReset = () => {
      view.cancelAnimationFrame(frame);
      frame = view.requestAnimationFrame(() => setInputValue(input.value));
    };
    form.addEventListener("reset", syncAfterReset);
    return () => {
      form.removeEventListener("reset", syncAfterReset);
      view.cancelAnimationFrame(frame);
    };
  }, [props.form, value]);

  function clear(): void {
    const input = inputRef.current;
    if (!input || input.disabled || input.readOnly) return;
    input.focus({ preventScroll: true });

    if (onClear) {
      if (value == null) {
        input.value = "";
        setInputValue("");
      }
      onClear();
      return;
    }

    // 使用原生 setter 写值，让 React 从真实 input 事件生成 onChange。
    const view = input.ownerDocument.defaultView;
    if (!view) return;
    const setValue = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, "value")?.set;
    setValue?.call(input, "");
    input.dispatchEvent(new view.Event("input", { bubbles: true }));
  }

  return (
    <span className={cx("fh-search-input relative min-w-0 align-middle", containerClassName ?? "inline-block w-full")}>
      <Input
        aria-keyshortcuts={searchShortcut ? "Meta+K Control+K" : undefined}
        {...props}
        ref={inputRef}
        defaultValue={defaultValue}
        value={value}
        disabled={disabled}
        readOnly={readOnly}
        className={cx("[&::-webkit-search-cancel-button]:appearance-none", canShowClear && "pr-10", className)}
        onKeyDown={event => {
          onKeyDown?.(event);
          if (event.defaultPrevented || event.key !== "Escape" || isComposingKey(event.nativeEvent)) return;
          if (readOnly || !event.currentTarget.value) return;
          event.preventDefault();
          event.stopPropagation();
          clear();
        }}
        onInput={(event) => {
          if (value == null) setInputValue(event.currentTarget.value);
          onInput?.(event);
        }}
      />
      {canShowClear ? (
        <Button
          size="xs"
          variant="ghost"
          className="fh-search-clear absolute inset-y-0 right-1.5 my-auto h-8 w-8 p-0 text-lg"
          aria-label="清除搜索"
          disabled={readOnly}
          onClick={clear}
        >
          <Icon name="close" />
        </Button>
      ) : null}
    </span>
  );
});
