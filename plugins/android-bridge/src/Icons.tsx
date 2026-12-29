import { Icon as ActionIcon } from '@flowhub/plugin-common/react';
import { mdiCellphone, mdiClockOutline, mdiDevices, mdiUsb } from '@mdi/js';

const paths: Record<string, string> = {
  adb: mdiCellphone,
  phone: mdiCellphone,
  usb: mdiUsb,
  events: mdiClockOutline,
  device: mdiDevices,
};

export function Icon({ name, className = '' }: { name: string; className?: string }) {
  if (name === 'refresh' || name === 'copy' || name === 'external' || name === 'info' || name === 'search') {
    return <ActionIcon name={name} className={'dc-icon ' + className} />;
  }
  return (
    <svg className={'dc-icon ' + className} viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[name] || paths.device} />
    </svg>
  );
}
