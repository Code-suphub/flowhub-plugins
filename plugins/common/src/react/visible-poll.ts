/** Read-only refreshes. The reader owns error presentation and ignores stale results on unmount. */
export function pollWhileVisible(
  intervalMs: number,
  read: () => Promise<void>,
  { immediate = true, afterRead = false }: { immediate?: boolean; afterRead?: boolean } = {},
): () => void {
  let timer: number | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let active = true;
  let running = false;
  let resumePending = false;

  // Slow RPCs need a full quiet period after each read, rather than a fixed cadence.
  function scheduleNext() {
    if (afterRead && intervalMs > 0 && active && !document.hidden) timeout = setTimeout(tick, intervalMs);
  }

  async function tick() {
    if (!active || document.hidden || running) return;
    running = true;
    try {
      await read();
    } finally {
      running = false;
      if (resumePending) {
        resumePending = false;
        void tick();
      } else scheduleNext();
    }
  }

  function sync(refresh: boolean) {
    if (timer !== undefined) window.clearInterval(timer);
    clearTimeout(timeout);
    timer = undefined;
    if (document.hidden) {
      resumePending = false;
      return;
    }
    if (!afterRead && intervalMs > 0) timer = window.setInterval(tick, intervalMs);
    if (refresh) {
      if (running) resumePending = true;
      else void tick();
    } else scheduleNext();
  }

  let hidden = document.hidden;
  const visibilityChanged = () => {
    if (hidden === document.hidden && !hidden && running) return;
    hidden = document.hidden;
    sync(true);
  };
  document.addEventListener("visibilitychange", visibilityChanged);
  sync(immediate);
  return () => {
    active = false;
    resumePending = false;
    if (timer !== undefined) window.clearInterval(timer);
    clearTimeout(timeout);
    document.removeEventListener("visibilitychange", visibilityChanged);
  };
}
