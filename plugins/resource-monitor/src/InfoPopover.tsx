import {useId,useState,type ReactNode} from 'react';
import {Popover} from 'antd';

/** 以无外框单层信息图标点击展开说明浮层（默认右对齐）。 */
export function InfoPopover({label,children,zIndex,placement='bottomRight'}:{
  label:string;children:ReactNode;zIndex?:number;placement?:'bottomRight'|'bottomLeft'|'topRight'|'topLeft';
}) {
  const [open,setOpen]=useState(false);
  const panelId=useId();
  return <Popover open={open} onOpenChange={setOpen} trigger="click" placement={placement}
    arrow={false} zIndex={zIndex} destroyOnHidden
    classNames={{container:'resource-help-panel'}}
    content={<div id={panelId} role="region" aria-label={label}>{children}</div>}>
    <button type="button" className="info-popover-trigger" aria-label={label}
      aria-expanded={open} aria-controls={open?panelId:undefined}>
      <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="8" cy="8" r="6.25"/>
        <path d="M8 7.2v3.6M8 5.1h.01" strokeLinecap="round"/>
      </svg>
    </button>
  </Popover>;
}
InfoPopover.displayName='InfoPopover';
