import {CopyButton} from '@flowhub/plugin-common/react';

export function CopyAction({text}:{text:string}){
  return <CopyButton text={text} size="sm" className="copy-button"/>;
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
