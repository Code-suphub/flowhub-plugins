/** Send the normalized initial editor state and each edit. Only widget-save commits it. */
export function publishWidgetDraft(config: object) {
  if (typeof window === 'undefined' || window.parent === window) return;
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const token = fragment.get('flowhubWidgetToken');
  if (token && fragment.get('flowhubWidgetEditor') === '1') {
    window.parent.postMessage({ type: 'flowhub:widget-draft', token, config }, '*');
  }
}
