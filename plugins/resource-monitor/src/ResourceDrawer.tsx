import {Drawer} from 'antd';
import type {DrawerProps} from 'antd';

/** 管理抽屉共用尺寸与正文布局，工具条和滚动列表由各业务页提供。 */
export function resourceDrawerProps({compact=false,locked=false,restoreFocus=true}={}) {
  return {
    size:compact?'min(460px, 100vw)':'min(620px, 100vw)',
    closable:locked?false:{'aria-label':compact?'关闭详情':'关闭',placement:'end'},
    mask:{closable:!locked},keyboard:!locked,
    focusable:{trap:true,focusTriggerAfterClose:restoreFocus},
    classNames:{body:'resource-drawer-body',header:'resource-drawer-header',wrapper:'resource-drawer-wrapper'},
  } satisfies DrawerProps;
}

export function ResourceDrawer({locked,...props}:Omit<DrawerProps,keyof ReturnType<typeof resourceDrawerProps> | 'width'> & {locked?:boolean}) {
  return <Drawer {...props} {...resourceDrawerProps({locked})}/>;
}
