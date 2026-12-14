import type {ReactNode} from 'react';
import {HelpPopover,type HelpPopoverProps} from '@flowhub/plugin-common/react';

/** 资源监控在紧凑工具栏中使用 24px 无边框按钮。 */
export function InfoPopover({label,children,zIndex=1600,placement='bottomRight',maxWidth=340}:{
  label:string;children:ReactNode;
} & Pick<HelpPopoverProps,'zIndex'|'placement'|'maxWidth'>) {
  return <HelpPopover label={label} placement={placement} maxWidth={maxWidth} zIndex={zIndex}
    triggerClassName="info-popover-trigger" panelClassName="resource-help-panel resource-help-popover">
    {children}
  </HelpPopover>;
}
InfoPopover.displayName='InfoPopover';
