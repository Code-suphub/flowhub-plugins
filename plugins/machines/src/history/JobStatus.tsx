import { StatusLabel, type StatusTone } from '@flowhub/plugin-common/react';
import type { HistoryStatus } from './types';

export const jobLabels: Record<HistoryStatus, string> = {
  queued: '排队', running: '执行中', success: '成功', failed: '失败',
  timeout: '超时', cancelled: '已取消', interrupted: '结果未知',
};

const tones: Record<HistoryStatus, StatusTone> = {
  queued: 'neutral', running: 'neutral', success: 'positive', failed: 'danger',
  timeout: 'danger', cancelled: 'neutral', interrupted: 'warning',
};

export function JobStatus({ status, className }: { status: HistoryStatus; className?: string }) {
  return <StatusLabel className={className} data-status={status} tone={tones[status]}>
    {jobLabels[status] ?? status}
  </StatusLabel>;
}
