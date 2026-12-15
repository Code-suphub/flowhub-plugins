import { useEffect, useRef, useState } from "react";
import { scheduleSearch } from "./search-delay";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";

/** A stable read callback describes one read-only request. Invalidate on the first
 * keystroke, before waiting for the quiet period. Clearing and retrying are immediate. */
export function useQueryRead<T>({read, key, query = "", enabled = true, revision = 0, keepPrevious = false}: {
  read: () => Promise<T>; key: string; query?: string; enabled?: boolean;
  revision?: number; keepPrevious?: boolean;
}) {
  const [result, setResult] = useState<{key: string; data: T}>();
  const [error, setError] = useState<{key: string; text: string}>();
  const [loading, setLoading] = useState(enabled);
  const [attempt, setAttempt] = useState(0);
  const previousQuery = useRef("");
  const flight = useRef<{read: typeof read; key: string; revision: number; promise: Promise<T>} | null>(null);
  useEffect(() => {
    if (!enabled) {
      flight.current = null;
      setLoading(false);
      // Pausing a tab must not unmount the matching rows or their focus targets.
      if (!key) setResult(undefined);
      setError(undefined);
      return;
    }
    let active = true;
    if (flight.current?.read !== read || flight.current.key !== key || flight.current.revision !== revision) flight.current = null;
    setLoading(true);
    setError(undefined);
    async function load() {
      try {
        const request = flight.current ??= {read, key, revision, promise: read()};
        const data = await request.promise;
        if (active) setResult({key, data});
      } catch (reason) {
        if (active) setError({key, text: reason instanceof Error ? reason.message : String(reason || "读取失败")});
      } finally {
        if (active) { flight.current = null; setLoading(false); }
      }
    }
    const cancel = scheduleSearch(query !== previousQuery.current ? query : "", load);
    previousQuery.current = query;
    return () => { active = false; cancel?.(); };
  }, [read, key, query, revision, attempt, enabled]);
  return {
    data: ((enabled && keepPrevious) || result?.key === key) ? result?.data : undefined,
    error: enabled && error?.key === key ? error.text : "",
    loading: enabled && loading,
    retry: () => setAttempt(value => value + 1),
  };
}

export function NoMatches({title, reset, className, description, label = "重置筛选"}: {
  title: string; description?: string; reset: () => void; className?: string; label?: string;
}) {
  return <EmptyState size="compact" appearance="plain" className={className} title={title} description={description}
    action={<Button size="xs" onClick={reset}>{label}</Button>}/>;
}
