import { useEffect, useState } from "react";
import { ConfirmDialog } from "./ConfirmDialog";

/** Route close button, Cancel, backdrop and Escape through one decision. Never store drafts here. */
export function useDraftClose({dirty, busy, close, identity, description, className}: {
  dirty: boolean; busy?: boolean; close: () => void; identity?: string;
  description?: string; className?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => setConfirming(false), [identity, dirty]);
  function requestClose() {
    if (busy) return;
    if (dirty) setConfirming(true);
    else close();
  }
  const confirmation = confirming && dirty && <ConfirmDialog open size="xs" danger busy={busy}
    title="放弃这次修改？" description={description ?? "尚未保存的修改将丢失。"} className={className}
    cancelLabel="继续编辑" confirmLabel="放弃修改" onDismiss={() => setConfirming(false)}
    onConfirm={() => { setConfirming(false); close(); }}>{null}</ConfirmDialog>;
  return { requestClose, confirmation };
}
