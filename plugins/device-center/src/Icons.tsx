import {Icon as ActionIcon} from '@flowhub/plugin-common/react';
import {useState} from 'react';
import {mdiBluetooth,mdiUsb,mdiMonitor,mdiLaptop,mdiCellphone,mdiHeadphones,mdiKeyboard,mdiMouse,mdiHarddisk,mdiUsbFlashDrive,mdiDevices,mdiPowerPlug,mdiBatteryCharging,mdiClockOutline} from '@mdi/js';
import {resolveDeviceArt,type Artwork,type Device,type DeviceCatalog} from './model';
const paths:Record<string,string>={adb:mdiCellphone,bluetooth:mdiBluetooth,usb:mdiUsb,display:mdiMonitor,monitor:mdiMonitor,laptop:mdiLaptop,phone:mdiCellphone,headphones:mdiHeadphones,keyboard:mdiKeyboard,mouse:mdiMouse,drive:mdiHarddisk,hub:mdiUsbFlashDrive,device:mdiDevices,power:mdiPowerPlug,battery:mdiBatteryCharging,events:mdiClockOutline};
export function Icon({name,className=''}:{name:string;className?:string}){
 if(name==='refresh'||name==='copy'||name==='external'||name==='info'||name==='search'){
  return <ActionIcon name={name} className={'dc-icon '+className}/>;
 }
 return <svg className={'dc-icon '+className} viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]||paths.device}/></svg>;
}
export function DeviceArt({device,artwork,catalog}:{device:Device;artwork:Artwork;catalog?:DeviceCatalog}) {
 const [failed,setFailed]=useState('');
 const art=resolveDeviceArt(device,artwork,catalog);
 const src=failed===art.src?art.fallback:art.src;
 return <span className={'dc-device-art '+(failed!==art.fallback?'has-art':'')}>
  {failed===art.fallback?<Icon name={device.kind}/>:<img src={src} alt={src===art.src?art.label:'设备类别示意图'} onError={()=>setFailed(src)}/>}
 </span>;
}
