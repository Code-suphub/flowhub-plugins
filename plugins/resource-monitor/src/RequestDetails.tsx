import {useRef} from 'react';
import { Textarea,formatElapsed,CopyButton,Disclosure} from '@flowhub/plugin-common/react';
import {RequestError} from './errors';

// Also used by the lightweight card; keep management/antd dependencies out.
export function RequestDetails({error}:{error:unknown}){
  const field=useRef<HTMLTextAreaElement>(null);
  if(!(error instanceof RequestError))return null;
  return <Disclosure className="request-diagnostics text-xs mt-1"
    label={`${error.label} · traceId ${error.traceId.slice(0,8)}… · 排查信息`}>
    <div className="mt-1">请求 <code>{error.method}</code> · 耗时 {formatElapsed(error.elapsedMs)}</div>
    <div className="flex flex-wrap items-center gap-2"><code className="break-all">traceId: {error.traceId}</code><CopyButton key={error.traceId} className="text-link" text={error.report()} label="复制排查信息"
      onManualCopy={()=>{field.current?.focus();field.current?.select();}}/></div>
    <Textarea ref={field} readOnly rows={4} aria-label="错误排查信息，可选中复制" className="request-report" value={error.report()} onFocus={event=>event.currentTarget.select()}/>
  </Disclosure>;
}
