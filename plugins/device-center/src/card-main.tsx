import {createRoot} from 'react-dom/client';
import {createPortal, flushSync} from 'react-dom';
import {bindPointerOrder, WidgetCard, WidgetCardBody, WidgetCardAction, Icon, SegmentedControl} from '@flowhub/plugin-common/react';
import {Icon as DeviceIcon} from './Icons';
import './card.css';

type CardProps = {
  counts:[string,number,string][]; category:string; onCategory:(value:string)=>void;
  title:string; preview:boolean; layoutError:string; layouts:Record<string,string>;
  layout:string; showLayout:boolean; disabled:boolean; onLayout:(value:string)=>void; onOpen:()=>void;
};
declare global {
  interface Window {
    bindDeviceOrder:typeof bindPointerOrder;
    renderDeviceCard:(props:CardProps)=>{body:HTMLElement;filters:HTMLElement};
  }
}

const root=createRoot(document.getElementById('app')!);
// The non-React device list replaces its rows on each snapshot. Keep one filter mount across refreshes.
const filters=document.createElement('div');
filters.className='widget-counts';
window.bindDeviceOrder=bindPointerOrder;
window.renderDeviceCard=({counts,category,onCategory,title,preview,layoutError,layouts,layout,showLayout,disabled,onLayout,onOpen})=>{
  // The live device controller owns the rows and scroll position, React owns the shell.
  flushSync(()=>root.render(<WidgetCard as="main" className="widget" headerClassName="widget-head"
    heading={<><span className="brand-mark"><Icon name="screen" size={15}/></span><strong>{title}</strong></>}
    actions={<>{showLayout && <SegmentedControl className="device-layout quick" label="设备排列"
      radioName="deviceLayout" options={Object.entries(layouts).map(([value,label])=>({value,label}))}
      value={layout} disabled={disabled} onChange={onLayout}/>}
      <WidgetCardAction id="widgetOpen" label="打开外设中心" icon="external" onClick={onOpen}/></>}>
    {showLayout && createPortal(<SegmentedControl label="设备分类" value={category} onChange={onCategory}
      options={counts.map(([label,count,key])=>({id:'widget-category-'+key,value:key,
        label:<><DeviceIcon name={key} className="icon"/><span>{label}</span><strong>{count}</strong></>}))}/>,filters)}
    {layoutError && <div className="widget-order-error" role="alert">{layoutError}</div>}
    <WidgetCardBody className="widget-cards" id="device-rows"/>
    {preview && <span className="preview-tag">演示数据</span>}
  </WidgetCard>));
  return {body:document.getElementById('device-rows')!,filters};
};
window.addEventListener('pagehide',()=>root.unmount(),{once:true});
