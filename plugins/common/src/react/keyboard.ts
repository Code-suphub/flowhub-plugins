import { useRef, type HTMLAttributes } from "react";

/** WebKit may clear isComposing on the keystroke that commits an IME candidate. */
export function isComposingKey(event: KeyboardEvent) {
  return event.isComposing || event.keyCode === 229;
}

/** One guard per dialog or standalone form. Leave native candidate selection to the IME. */
export function useInputGuard() {
  const composing = useRef<Node | null>(null);
  const lastIME = useRef(-Infinity);
  function finish() {
    composing.current = null;
    lastIME.current = performance.now();
  }
  function blocked() {
    return composing.current?.isConnected || performance.now() - lastIME.current < 80;
  }

  const bindings = {
    onCompositionStartCapture(event) { composing.current = event.target as Node; },
    onCompositionEndCapture: finish,
    onBlurCapture(event) {
      if (composing.current === event.target) finish();
    },
    onKeyDownCapture(event) {
      if (isComposingKey(event.nativeEvent) || composing.current?.isConnected) {
        lastIME.current = performance.now();
        event.stopPropagation();
        return;
      }
      // The grace period only applies to submit/cancel. A second, genuine Enter
      // must still reach the active listbox immediately after IME confirmation.
      if (!event.repeat || (event.key !== "Escape" && event.key !== "Enter")) return;
      if (event.key === "Enter" && (event.target as HTMLElement).matches("textarea, [contenteditable=true]")) return;
      event.preventDefault();
      event.stopPropagation();
    },
    onSubmitCapture(event) {
      if (blocked()) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  } satisfies HTMLAttributes<HTMLElement>;
  return { bindings, blocked };
}
