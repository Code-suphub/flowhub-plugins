import { useCallback, useEffect, useRef, useState } from "react";
import { InlineNotice, type NoticeTone } from "./InlineNotice";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";

type Notice = { text: string; tone: NoticeTone };

export function useNotice(defaultTone: NoticeTone = "info") {
  const [notice, setNotice] = useState<Notice>();
  const dismiss = useCallback(() => setNotice(undefined), []);
  const notify = useCallback((text: string, tone: NoticeTone = defaultTone) => {
    setNotice(text ? { text, tone } : undefined);
  }, [defaultTone]);
  useEffect(() => {
    if (!notice || !["success", "info"].includes(notice.tone)) return;
    const timer = window.setTimeout(() => setNotice(current => current === notice ? undefined : current), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return { notice, notify, dismiss };
}

export function NoticeBanner({ notice, dismiss, className }: {
  notice?: Notice; dismiss: () => void; className?: string;
}) {
  return notice ? <InlineNotice className={className} tone={notice.tone}
    role={notice.tone === "warning" || notice.tone === "error" ? "alert" : "status"}
    action={<IconButton label="关闭通知" onClick={dismiss}><Icon name="close"/></IconButton>}>
    {notice.text}
  </InlineNotice> : null;
}

type SaveState = "idle" | "saving" | "failed";

/** Queue complete preference snapshots only. Coalesce edits made during a slow write. */
export function useSettingsSave<T>(write: (value: T) => void | Promise<unknown>) {
  const [state, setState] = useState<SaveState>("idle");
  const running = useRef(false);
  const pending = useRef<{value: T} | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);

  async function save(value: T) {
    pending.current = {value};
    if (running.current) return;
    running.current = true;
    setState("saving");
    try {
      while (pending.current) {
        const snapshot: {value: T} = pending.current;
        try {
          await write(snapshot.value);
        } catch {
          if (pending.current !== snapshot) continue;
          if (live.current) setState("failed");
          return;
        }
        if (pending.current === snapshot) pending.current = null;
      }
      if (live.current) setState("idle");
    } finally {
      running.current = false;
    }
  }
  return { state, save, retry: () => { if (pending.current) void save(pending.current.value); } };
}

export function SettingsFeedback({state, retry, message = "设置未保存", disabled, className}: {
  state: SaveState; retry: () => void; message?: string; disabled?: boolean; className?: string;
}) {
  if (state === "idle") return null;
  if (state === "saving") return <InlineNotice className={className} appearance="plain" tone="progress">保存中…</InlineNotice>;
  return <InlineNotice className={className} tone="error"
    action={<Button size="xs" disabled={disabled} onClick={retry}>重试</Button>}>{message}</InlineNotice>;
}
