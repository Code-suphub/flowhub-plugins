import { useRef, useState, type ReactNode } from "react";
import { cx } from "./cx";
import { DisclosureChevron } from "./DisclosureChevron";
import { IconButton } from "./IconButton";
import "./sortable-settings.css";

export interface SortableSettingsListProps<K extends string> {
  items: readonly { key: K; label: string; content?: ReactNode; actions?: ReactNode; fixed?: boolean }[];
  rowClassName?: string;
  /** For touch/pointer reordering with a custom insertion preview, replace HTML drag with a handle. */
  renderHandle?: (key: K, label: string, grip: ReactNode) => ReactNode;
  onMove: (from: K, to: K) => void;
}

/** 每个列表是独立的拖放范围。固定项保留内容交互，不作为移动目标。 */
export function SortableSettingsList<K extends string>({ items, rowClassName, renderHandle, onMove }: SortableSettingsListProps<K>) {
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

  return <>
    {items.map(({ key, label, fixed, content, actions }) => {
      const index = positions.get(key);
      const draggable = !fixed && movable.length > 1;
      const grip = <svg width="13" height="18" aria-hidden="true" fill="currentColor" className="fh-sortable-grip">
          {[5,9,13].map(y => <g key={y}><circle cx="4" cy={y} r="1.1"/><circle cx="9" cy={y} r="1.1"/></g>)}
        </svg>;
      return <div data-order-item={renderHandle ? key : undefined} key={key} className={cx("fh-sortable-row", rowClassName)} data-key={key}
        data-target={target === key} data-fixed={!!fixed} draggable={renderHandle ? undefined : draggable}
        onDragStart={event => {
          if (renderHandle || !draggable) return;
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
        {renderHandle ? draggable && renderHandle(key, label, grip) : grip}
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
  </>;
}
