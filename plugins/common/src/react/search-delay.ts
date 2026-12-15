/** Call from an effect. Clearing a remote search should restore the full list immediately. */
export function scheduleSearch(query: string, run: () => void) {
  if (!query.trim()) {
    run();
    return;
  }
  const timer = setTimeout(run, 250);
  return () => clearTimeout(timer);
}
