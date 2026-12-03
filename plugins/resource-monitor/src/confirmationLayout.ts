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
