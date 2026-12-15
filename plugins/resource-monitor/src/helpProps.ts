import type {HelpPopoverProps} from '@flowhub/plugin-common/react';

// Remain above the process drawers and their review dialogs.
export const resourceHelp = {
  zIndex:1600,placement:'bottomRight',maxWidth:340,
  triggerClassName:'info-popover-trigger',panelClassName:'resource-help-panel resource-help-popover',
} satisfies Partial<HelpPopoverProps>;
