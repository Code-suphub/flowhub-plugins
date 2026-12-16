import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKey, type RefObject } from 'react';
import { isComposingKey } from './keyboard';

/** Hold a synchronous lock before React renders disabled. Do not queue or retry writes. */
export function useExclusiveAction() {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (action: () => unknown) => {
    if (!mounted.current || lock.current) return;
    lock.current = true;
    setBusy(true);
    try { await action(); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  }, []);
  return { busy, run };
}

export function isNarrow(width: number) {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: ' + width + 'px)').matches;
}

export function useNarrow(width: number) {
  const [matches, setMatches] = useState(() => isNarrow(width));
  useEffect(() => {
    const media = window.matchMedia?.('(max-width: ' + width + 'px)');
    if (!media) return;
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [width]);
  return matches;
}

// Native dialogs and portal-based modals/drawers must both own their shortcuts.
// Ant keeps hidden portals mounted during transitions. Ignore those, and use
// the focused layer for nested portals rather than assuming DOM order is z-order.
const modalSelector = 'dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"]';
function searchLayer() {
  const focused = document.activeElement?.closest(modalSelector);
  if (focused?.getClientRects().length) return focused;
  return Array.from(document.querySelectorAll(modalSelector)).reverse().find(
    node => node.matches('dialog[open]') || (node.getClientRects().length && window.getComputedStyle(node).visibility !== 'hidden')
  ) ?? null;
}

export function useSearchShortcut(ref: RefObject<HTMLInputElement | null>, enabled: boolean, reveal?: () => void) {
  useEffect(() => {
    if (!enabled) return;
    let frame: number | undefined;
    function shortcut(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.repeat ||
          event.defaultPrevented || event.key.toLowerCase() !== 'k' || isComposingKey(event)) return;
      if (event.target instanceof window.Element &&
          event.target.closest('[contenteditable=true], .xterm, [role=menu], [role=listbox], [aria-expanded=true][role=combobox]')) return;
      if (document.querySelector('[role="menu"]:not([hidden])')) return;
      const layer = searchLayer();
      if (layer !== (ref.current?.closest(modalSelector) ?? null)) return;
      if (ref.current?.closest('[inert], [hidden], [aria-hidden=true]')) return;
      if (!reveal && (!ref.current?.getClientRects().length || ref.current.disabled)) return;
      event.preventDefault();
      if (!reveal) return ref.current?.focus();
      reveal();
      frame = window.requestAnimationFrame(() => {
        if (searchLayer() === layer && ref.current?.getClientRects().length) ref.current.focus();
      });
    }
    window.addEventListener('keydown', shortcut);
    return () => {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', shortcut);
    };
  }, [enabled, ref, reveal]);
}

export function restoreListFocus(target?: HTMLElement | null, top?: number) {
  if (searchLayer()) return;
  target?.focus({preventScroll: true});
  if (top !== undefined) window.scrollTo({top});
}

/** Keep only the list identity and viewport, never the item or its form data. */
export function useListReturn(root: RefObject<HTMLElement | null>, attribute: string, filter: string) {
  const origin = useRef({ key: '', top: 0 });
  const frame = useRef<number | undefined>(undefined);
  const cancel = useCallback(() => {
    if (frame.current !== undefined) window.cancelAnimationFrame(frame.current);
    frame.current = undefined;
  }, []);
  useEffect(() => cancel, [cancel]);
  const remember = useCallback((key: string) => {
    cancel();
    origin.current = { key, top: window.scrollY };
  }, [cancel]);
  function restore(scroll: boolean, key = origin.current.key) {
    cancel();
    const active = document.activeElement;
    frame.current = window.requestAnimationFrame(() => {
      frame.current = undefined;
      const panel = root.current;
      if (!panel || panel.closest('[hidden], [inert]') ||
          (document.activeElement !== document.body && active !== document.activeElement)) return;
      const row = Array.from(panel.querySelectorAll<HTMLElement>('[' + attribute + ']'))
        .find(node => node.getAttribute(attribute) === key && !node.matches(':disabled'));
      restoreListFocus(row ?? panel.querySelector<HTMLElement>(filter), scroll ? origin.current.top : undefined);
    });
  }
  return { remember, restore };
}

export function detailEscape(event: ReactKey, close: () => void) {
  if (event.defaultPrevented || event.key !== 'Escape' || event.repeat || isComposingKey(event.nativeEvent)) return;
  if (event.target instanceof window.Element && event.target.closest('dialog, input, textarea, [contenteditable=true], [role=menu], [aria-expanded=true]')) return;
  event.preventDefault();
  event.stopPropagation();
  close();
}
