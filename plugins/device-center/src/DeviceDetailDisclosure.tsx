import type {ReactNode} from 'react';
import {Disclosure} from '@flowhub/plugin-common/react';

export function DeviceDetailDisclosure({
  label, summary, children,
}: {label: string; summary?: string; children: ReactNode}) {
  return <Disclosure className="dc-phone-disclosure" label={label} hint={summary}>
    <div className="dc-phone-disclosure-content">{children}</div>
  </Disclosure>;
}
