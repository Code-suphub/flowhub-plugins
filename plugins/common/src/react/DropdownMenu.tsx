import { isComposingKey } from './keyboard';
import { floatingPosition, followAnchor, showFloatingSurface } from './floating';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button';
import { DisclosureChevron } from './DisclosureChevron';
import { cx } from './cx';
import { observePopupOwner } from '../../../../../common-components/packages/frontend/dom/popup';

export interface DropdownMenuItem {
  id: string;
  label: string;
  disabled?: boolean;
  danger?: boolean;
  onSelect: () => void;
}

export interface DropdownMenuProps {
  label: ReactNode;
  ariaLabel: string;
  items: readonly DropdownMenuItem[];
  className?: string;
  showChevron?: boolean;
}

export function DropdownMenu(props: DropdownMenuProps) {
  const { items, className } = props;
  if (!items.length) return null;
  if (items.length > 1) return <MultiActionMenu {...props} />;
  const [item] = items;
  return <Button size="sm" variant={item.danger ? "danger" : "ghost"} className={className}
    disabled={item.disabled} onClick={() => item.onSelect()}>{item.label}</Button>;
}

/** 打开后聚焦可用操作，支持点击外部关闭，并在键盘退出时回焦。 */
function MultiActionMenu({ label, ariaLabel, items, className, showChevron = false }: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const firstFocus = useRef<'first' | 'last'>('first');
  const id = useId();
  const enabled = () => [...(menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
  function close(restore = false) {
    setOpen(false);
    if (restore) trigger.current?.focus({ preventScroll: true });
  }
  function positionMenu() {
    if (!trigger.current || !menu.current) return;
    const anchor = trigger.current!.getBoundingClientRect();
    const box = menu.current!.getBoundingClientRect();
    if (!anchor.width || anchor.bottom < 0 || anchor.top > window.innerHeight || anchor.right < 0 || anchor.left > window.innerWidth) { close(); return; }
    setPosition(floatingPosition(anchor, box.width, box.height));
  }
  useLayoutEffect(() => {
    if (!open) return;
    const hide = menu.current?.closest('dialog[open]') ? showFloatingSurface(menu.current) : undefined;
    const release = followAnchor(trigger.current!, menu.current!, positionMenu);
    const buttons = enabled();
    ((firstFocus.current === 'last' ? buttons.at(-1) : buttons[0]) ?? menu.current)?.focus({ preventScroll: true });
    return () => { release(); hide?.(); };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const stopWatching = trigger.current ? observePopupOwner(trigger.current, () => close()) : undefined;
    const outside = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('pointerdown', outside);
    return () => {
      stopWatching?.();
      document.removeEventListener('pointerdown', outside);
    };
  }, [open]);
  return <>
    <Button ref={trigger} size="sm" variant="ghost" className={className} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={ariaLabel}
      onClick={() => { firstFocus.current = 'first'; setOpen(value => !value); }}
      onKeyDown={event => {
        if (event.defaultPrevented || isComposingKey(event.nativeEvent)) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          firstFocus.current = event.key === 'ArrowUp' ? 'last' : 'first';
          setOpen(true);
        }
      }}>
      {label}{showChevron?<DisclosureChevron/>:null}
    </Button>
    {open ? createPortal(<div ref={menu} id={id} role="menu" tabIndex={-1} aria-label={ariaLabel}
      className="fh-dropdown-menu fh-floating-surface fixed z-[1000] grid min-w-[136px] max-w-[calc(100vw-16px)] max-h-[calc(100dvh-16px)] gap-1 overflow-auto rounded-lg border border-[var(--fh-border,#355442)] bg-[var(--fh-surface,#101f17)] p-1 outline-none shadow-[var(--fh-popover-shadow,0_8px_24px_rgba(0,0,0,0.22))]"
      style={{...position, right:'auto', bottom:'auto', margin:0}}
      onBlur={event => { if (event.relatedTarget !== trigger.current && !event.currentTarget.contains(event.relatedTarget as Node | null)) close(); }}
      onKeyDown={event => {
        if (event.defaultPrevented || isComposingKey(event.nativeEvent)) return;
        const buttons = enabled(), index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
        else if (event.key === 'Tab') { close(true); }
        else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
          buttons[next]?.focus();
        }
      }}>
      {items.map(item => <button key={item.id} type="button" role="menuitem" tabIndex={-1} disabled={item.disabled}
        className={cx('rounded-md border-0 bg-transparent px-3 py-2 text-left text-sm hover:bg-[var(--fh-surface-soft,#20382a)] focus:bg-[var(--fh-surface-soft,#20382a)] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--fh-accent,#b9f2ca)] forced-colors:focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-40', item.danger ? 'text-[var(--fh-danger,#ff9fa8)]' : 'text-[var(--fh-text,#dce9e0)]')}
        onClick={() => { close(true); item.onSelect(); }}>{item.label}</button>)}
    </div>, trigger.current?.closest('dialog[open]') ?? document.body) : null}
  </>;
}
