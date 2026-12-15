import type {ModalProps} from 'antd';

export const confirmationLayout={
  centered:true,
  classNames:{
    container:'flex max-h-[calc(100dvh_-_24px)] flex-col',
    header:'shrink-0',
    body:'flex min-h-0 flex-col overflow-y-auto',
    footer:'shrink-0',
  },
} satisfies Pick<ModalProps,'centered'|'classNames'>;

// Use Ant's native focus trap and portals. The cancel action is the safe initial target.
export function confirmationProps(busy:boolean, allowMask=true) {
  return {
    ...confirmationLayout,
    confirmLoading:busy,
    keyboard:!busy,
    mask:{closable:allowMask&&!busy},
    closable:!busy,
    cancelText:'取消',
    cancelButtonProps:{disabled:busy,autoFocus:!busy},
    focusable:{trap:true,focusTriggerAfterClose:true},
  } satisfies ModalProps;
}
