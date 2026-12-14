import {Drawer} from 'antd';
import type {DrawerProps} from 'antd';

/** 管理抽屉共用尺寸与正文布局，工具条和滚动列表由各业务页提供。 */
export function ResourceDrawer({closable,...props}:Omit<DrawerProps,'classNames'|'size'|'width'>) {
  return <Drawer {...props} size="min(620px, 100vw)"
    closable={closable===false?false:{'aria-label':'关闭',...(typeof closable==='object'?closable:{}),placement:'end'}}
    classNames={{body:'resource-drawer-body',header:'resource-drawer-header',wrapper:'resource-drawer-wrapper'}}/>;
}
