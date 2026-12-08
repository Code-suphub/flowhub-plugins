import {useEffect, useRef, useState, type ReactNode} from 'react';
import {Button, Input} from '@flowhub/plugin-common/react';

export async function copyToken(text: string, trigger: HTMLButtonElement): Promise<void> {
  const doc = trigger.ownerDocument;
  const clipboard = doc.defaultView?.navigator.clipboard;
  try {
    if (clipboard?.writeText) {
      await clipboard.writeText(text);
      return;
    }
  } catch {
    // 嵌入页面可能禁止 Clipboard API，继续尝试传统复制命令。
  }
  const failure = '无法自动复制，请手动复制验证码。';
  if (!trigger.isConnected || typeof doc.execCommand !== 'function') throw new Error(failure);

  const previousFocus = doc.activeElement;
  const field = doc.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.tabIndex = -1;
  field.style.cssText = 'position:fixed;inset:0 auto auto 0;opacity:0;pointer-events:none';
  doc.body.append(field);
  try {
    field.select();
    if (doc.execCommand('copy')) return;
  } catch {
    // 两种方式都失败后，卡片提供手动选择。
  } finally {
    const restoreFocus = doc.activeElement === field;
    field.remove();
    if (restoreFocus && previousFocus instanceof HTMLElement) previousFocus.focus({preventScroll:true});
  }
  throw new Error(failure);
}

type CopyState = {status: 'idle' | 'pending' | 'copied'} | {status: 'failed'; error: string};

export function CodeCopyButton({copy, label, caption, code, fallbackText, disabled, onFailure}: {
  copy(trigger: HTMLButtonElement): Promise<void | false>;
  label: string;
  caption: string;
  code?: ReactNode;
  fallbackText?: string;
  disabled?: boolean;
  onFailure?(): void;
}) {
  const [state, setState] = useState<CopyState>({status:'idle'});
  const button = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const reset = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(reset.current), []);

  async function run(trigger: HTMLButtonElement) {
    if (pending.current) return;
    pending.current = true;
    clearTimeout(reset.current);
    setState({status:'pending'});
    try {
      const copied = await copy(trigger);
      if (!button.current) return;
      if (copied === false) {
        setState({status:'idle'});
        return;
      }
      setState({status:'copied'});
      reset.current = setTimeout(() => setState({status:'idle'}), 1500);
    } catch (error) {
      if (!button.current) return;
      setState({status:'failed', error:error instanceof Error ? error.message : '复制失败，请重试'});
      onFailure?.();
    } finally {
      pending.current = false;
    }
  }

  const feedback = {idle:caption, pending:'复制中…', copied:'已复制', failed:'复制失败'}[state.status];
  return <>
    <Button ref={button} size="xs" variant={code ? 'ghost' : 'secondary'}
      className={code ? 'token-copy' : 'mail-copy'} disabled={disabled}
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
