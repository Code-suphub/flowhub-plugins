import type { StatusTone } from '@flowhub/plugin-common/react';
import type { FleetMetricStatus } from './types';

export const collectionTone: Record<FleetMetricStatus, StatusTone> = {
  success: 'positive', failed: 'danger', timeout: 'danger', unknown: 'neutral',
  cancelled: 'warning', interrupted: 'warning', stale: 'warning',
};
