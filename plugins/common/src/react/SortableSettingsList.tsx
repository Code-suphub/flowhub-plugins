import { bindPointerOrder } from "./pointer-order.js";
import "./pointer-order.css";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "./cx";
import { DisclosureChevron } from "./DisclosureChevron";
import { IconButton } from "./IconButton";
import "./sortable-settings.css";

/** Stable across polling renders. Only changes in the ordered keys replace the binding. */
export function useOrderList<K extends string>(items: readonly K[], onMove: (from: K, to: K) => void) {
  const list = useRef<HTMLDivElement>(null);
  const keys = useRef(items);
  const callback = useRef(onMove);
  const identity = JSON.stringify(items);
  useLayoutEffect(() => { keys.current = items; callback.current = onMove; });
  useLayoutEffect(() => {
    if (!list.current || keys.current.length < 2) return;
    const binding = bindPointerOrder(list.current, (from, target, after, keyboard) => {
      const start = keys.current.indexOf(from as K), end = keys.current.indexOf(target as K);
      if (start < 0 || end < 0 || start === end) return false;
      // The pointer reports an insertion gap. The public API takes a final index.
      const index = end + Number(after) - Number(start < end);
      if (index === start || keys.current[index] === undefined) return false;
      const handle = Array.from(list.current!.querySelectorAll<HTMLElement>("[data-order-handle]"))
        .find(node => node.dataset.orderHandle === from);
      callback.current(from as K, keys.current[index]);
      window.requestAnimationFrame(() => {
        if (!handle?.isConnected) return;
        if (document.activeElement === document.body) handle.focus({preventScroll:true});
        if (keyboard && document.activeElement === handle) handle.scrollIntoView?.({block:"nearest"});
      });
      return true;
    });
    return binding.dispose;
  }, [identity]);
  return list;
}

function Grip() {
  return <svg width="13" height="18" aria-hidden="true" fill="currentColor" className="fh-sortable-grip">
          {[5,9,13].map(y => <g key={y}><circle cx="4" cy={y} r="1.1"/><circle cx="9" cy={y} r="1.1"/></g>)}
        </svg>;
}

export function OrderHandle({id,label,className}: {id:string;label:string;className?:string}) {
  return <IconButton className={cx("fh-sortable-handle", className)} data-order-handle={id}
    label={"调整" + label + "的顺序"} aria-keyshortcuts="ArrowUp ArrowDown Home End Alt+ArrowUp Alt+ArrowDown" aria-description="拖动排序，方向键移动，Home 和 End 移到首尾"
    title="拖动排序，或用上下方向键移动"><Grip/></IconButton>;
}

export interface SortableSettingsListProps<K extends string> {
  items: readonly { key: K; label: string; content?: ReactNode; actions?: ReactNode; fixed?: boolean }[];
  rowClassName?: string;
  className?: string;
  onMove: (from: K, to: K) => void;
}

/** 每个列表是独立的拖放范围。固定项保留内容交互，不作为移动目标。 */
export function SortableSettingsList<K extends string>({ items, rowClassName, className, onMove }: SortableSettingsListProps<K>) {
  const dragging = useRef<K | null>(null);
  const [target, setTarget] = useState<K | null>(null);
  const [notice, setNotice] = useState("");
  const movable = items.filter(item => !item.fixed);
  const positions = new Map(movable.map((item, index) => [item.key, index]));

  function move(from: K | null, to: K) {
    if (from === null || from === to || !positions.has(from) || !positions.has(to)) return;
    onMove(from, to);
    setNotice(movable[positions.get(from)!].label + "已移至第 " + (positions.get(to)! + 1) + " 位");
  }
  function finish() {
    dragging.current = null;
    setTarget(null);
  }

  const list = useOrderList(movable.map(item => item.key), move);

  return <div className={cx("fh-sortable-list", className)} ref={list}>
    {items.map(({ key, label, fixed, content, actions }) => {
      const index = positions.get(key);
      const draggable = !fixed && movable.length > 1;
      return <div data-order-item={draggable ? key : undefined} key={key} className={cx("fh-sortable-row", rowClassName)} data-key={key}
        data-target={target === key} data-fixed={!!fixed} draggable={draggable}
        onDragStart={event => {
          if (!draggable) return;
          dragging.current = key;
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", key);
        }}
        onDragOver={event => {
          if (!draggable || dragging.current === null || dragging.current === key) return;
          event.preventDefault();
          setTarget(key);
        }}
        onDragLeave={event => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setTarget(null);
        }}
        onDrop={event => {
          event.preventDefault();
          move(dragging.current, key);
          finish();
        }}
        onDragEnd={finish}>
        {draggable ? <OrderHandle id={key} label={label}/> : <Grip/>}
        {content ?? <span className="fh-sortable-label">{label}</span>}
        {index !== undefined && [-1, 1].map(step => {
          const adjacent = movable[index + step];
          return <IconButton key={step} label={(step < 0 ? "上移" : "下移") + label}
            aria-disabled={!adjacent} className={step < 0 ? "fh-sortable-up" : undefined}
            onClick={event => {
              if (!adjacent) return;
              const button = event.currentTarget;
              move(key, adjacent.key);
              // DOM 移动时浏览器可能让按钮失焦，支持连续按键排序。
              window.requestAnimationFrame(() => {
                if (button.isConnected && document.activeElement === document.body) button.focus();
              });
            }}><DisclosureChevron /></IconButton>;
        })}
        {actions}
      </div>;
    })}
    <span className="sr-only" role="status">{notice}</span>
  </div>;
}
