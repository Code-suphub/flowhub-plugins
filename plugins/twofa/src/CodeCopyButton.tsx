import type {ReactNode} from 'react';
import {Button, Input, useCopyAction, writeClipboard} from '@flowhub/plugin-common/react';

export async function copyToken(text: string, trigger: HTMLButtonElement): Promise<void> {
  try { await writeClipboard(text, trigger); }
  catch { throw new Error('无法自动复制，请手动复制验证码。'); }
}

export function CodeCopyButton({copy, label, caption, code, fallbackText, disabled, onFailure}: {
  copy(trigger: HTMLButtonElement): Promise<void | false>;
  label: string;
  caption: string;
  code?: ReactNode;
  fallbackText?: string;
  disabled?: boolean;
  onFailure?(): void;
}) {
  const {buttonRef: button, state, run} = useCopyAction(copy, {keepFailure:true, onFailure});
  const feedback = {idle:caption, pending:'复制中…', copied:'已复制', failed:'复制失败'}[state.status];
  return <>
    <Button ref={button} size="xs" variant={code ? 'ghost' : 'secondary'}
      aria-busy={state.status === 'pending'} className={code ? 'token-copy' : 'mail-copy'} disabled={disabled}
      aria-label={state.status === 'idle' ? label : `${label}，${feedback}`}
      onClick={event => void run(event.currentTarget)}>
      {code}
      <span className={code ? 'token-copy-hint' : undefined}>{feedback}</span>
    </Button>
    <span className="sr-only" role="status">{state.status === 'copied' ? `${label}，已复制` : ''}</span>
    {state.status === 'failed' ? <div className="copy-failure">
      <p className="error text-xs" role="alert">{state.error}</p>
      {fallbackText ? <Input readOnly value={fallbackText} aria-label="手动复制验证码"
        className="token-fallback" onFocus={event => event.currentTarget.select()}/> : null}
    </div> : null}
  </>;
}
