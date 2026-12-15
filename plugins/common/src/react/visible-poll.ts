/** Read-only refreshes. The reader owns error presentation and ignores stale results on unmount. */
export function pollWhileVisible(
  intervalMs: number,
  read: () => Promise<void>,
  { immediate = true }: { immediate?: boolean } = {},
): () => void {
  let timer: number | undefined;
  let active = true;
  let running = false;
  let resumePending = false;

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
      }
    }
  }

  function sync(refresh: boolean) {
    window.clearInterval(timer);
    timer = undefined;
    if (document.hidden) {
      resumePending = false;
      return;
    }
    if (intervalMs > 0) timer = window.setInterval(tick, intervalMs);
    if (refresh) {
      if (running) resumePending = true;
      else void tick();
    }
  }

  const visibilityChanged = () => sync(true);
  document.addEventListener("visibilitychange", visibilityChanged);
  sync(immediate);
  return () => {
    active = false;
    resumePending = false;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", visibilityChanged);
  };
}
