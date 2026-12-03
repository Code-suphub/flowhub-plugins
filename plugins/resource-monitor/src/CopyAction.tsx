import {useEffect,useRef,useState} from 'react';
import {Button} from '@flowhub/plugin-common/react';

const feedbackDuration=1500;
type CopyStatus='idle'|'copied'|'failed';

/** 优先使用 Clipboard API，权限受限时用临时文本框执行传统复制。 */
async function writeClipboard(text:string,button:HTMLButtonElement){
  const doc=button.ownerDocument;
  try {
    const clipboard=doc.defaultView?.navigator.clipboard;
    if(clipboard?.writeText){
      await clipboard.writeText(text);
      return true;
    }
  } catch {
    // 嵌入页面可能禁止 Clipboard API，继续尝试浏览器的复制命令。
  }

  // 临时文本框留在按钮所在的弹层内，避免弹层把焦点拦回其他控件。
  const container=button.parentElement;
  if(!container||!button.isConnected)return false;
  const previousFocus=doc.activeElement;
  const textarea=doc.createElement('textarea');
  textarea.value=text;
  textarea.readOnly=true;
  textarea.tabIndex=-1;
  textarea.style.cssText='position:fixed;inset:0 auto auto 0;opacity:0;pointer-events:none';
  container.append(textarea);
  try {
    textarea.focus({preventScroll:true});
    textarea.select();
    return doc.execCommand('copy');
  } finally {
    // 降级复制也要保留原操作位置，命令失败时同样清理临时节点。
    textarea.remove();
    if(doc.defaultView&&previousFocus instanceof doc.defaultView.HTMLElement)previousFocus.focus({preventScroll:true});
  }
}

/** 复制指定文本，并短暂显示及播报结果。 */
export function CopyAction({text}:{text:string}){
  const button=useRef<HTMLButtonElement>(null);
  const copying=useRef(false);
  const reset=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const [status,setStatus]=useState<CopyStatus>('idle');
  useEffect(()=>()=>clearTimeout(reset.current),[]);

  async function copy(trigger:HTMLButtonElement){
    if(copying.current)return;
    copying.current=true;
    let copied=false;
    try {
      copied=await writeClipboard(text,trigger);
    } catch {
      // 复制命令不可用或抛出异常时，统一给出可见的失败反馈。
      copied=false;
    } finally {
      copying.current=false;
    }
    if(!button.current)return;
    clearTimeout(reset.current);
    setStatus(copied?'copied':'failed');
    reset.current=setTimeout(()=>setStatus('idle'),feedbackDuration);
  }

  const label=status==='copied'?'已复制':status==='failed'?'复制失败':'复制';
  return <>
    <Button ref={button} type="button" size="sm" variant="ghost" className="copy-button" data-copy-status={status}
      onClick={event=>void copy(event.currentTarget)}>{label}</Button>
    <span role="status" className="sr-only">{status==='idle'?'':label}</span>
  </>;
}

/** 显示可换行的路径，复制时只包含路径本身。占位值只显示文字。 */
export function PathValue({children,fallback='不可读取',suffix=''}:{children?:string|null;fallback?:string;suffix?:string}){
  const text=children??'';
  const path=text.trim();
  const copyable=!!path&&path!==fallback&&path!=='不可读取'&&path!=='—';
  return <span className="copyable-path">
    <span className="path">{path?text:fallback}{suffix}</span>
    {copyable?<CopyAction text={text}/>:null}
  </span>;
}
