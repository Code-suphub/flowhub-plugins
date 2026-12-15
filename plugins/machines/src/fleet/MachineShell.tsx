import type { ReactNode } from 'react';
import { Button, PageHeader, Tabs } from '@flowhub/plugin-common/react';
import type { MachinesApi, MachinesRun } from '../api/machines';
import type { CommandWorkspaceProps } from '../command/types';
import type { HistoryJobDetail } from '../history/types';
import { MachineNavigation, MachineWorkspace } from './MachineWorkspace';
import { ThemeSwitch } from './ThemeSwitch';
import type { MachineTab } from './MachineWorkspace';
import { MonitorSettings } from '../monitoring/MonitorSettings';
import { BackupWorkspace, type BackupApi } from '../backup/BackupWorkspace';

export interface MachineShellProps {
  refreshToken?: number;
  prefillRequest?: CommandWorkspaceProps['prefillRequest'];
  onRefillCommand?: (job: HistoryJobDetail) => void;
  onOpenMachine?: (hostId: string) => void;
  onEditConnection?: (hostId: string) => void;
  editor: ReactNode;
  backupApi: BackupApi | null;
  collections: ReactNode;
  selectedHostIds: readonly string[];
  onSelectionChange: (hostIds: readonly string[]) => void;
  onMonitorSaved: () => void;
  api: MachinesApi | null;
  run: MachinesRun | null;
  available: boolean;
  version: string;
  notice: { text: string; error: boolean };
  onDismissNotice: () => void;
  fleet: ReactNode;
  activeTab: MachineTab;
  onTabChange: (tab: MachineTab, focus?: boolean) => void;
  focusTab: MachineTab | null;
}

export function MachineShell({ available, version, notice, onDismissNotice, fleet, api, run, selectedHostIds, onSelectionChange, onMonitorSaved, backupApi, collections, editor, activeTab, onTabChange, focusTab, onOpenMachine, onEditConnection, prefillRequest, onRefillCommand, refreshToken }: MachineShellProps) {
  const embedded = window.parent !== window && new URLSearchParams(location.search).has('embedded');
  return <div className={embedded ? 'machine-shell embedded fh-workspace' : 'machine-shell fh-workspace'}>
    <Tabs value={activeTab} onValueChange={value => onTabChange(value as MachineTab)}>
    {window.FlowHubMachineSettings ? <PageHeader>
      <Button variant="ghost" size="xs" onClick={window.FlowHubMachineSettings.close}>返回监控曲线</Button>
      <strong className="fh-page-title">机器设置</strong>
    </PageHeader> : <PageHeader className="masthead">
      <h1>机器管理<span className="version" id="version">{version}</span></h1>
      <MachineNavigation activeTab={activeTab} focusTab={focusTab} />
      <div className="actions"><ThemeSwitch /><div id="monitorSettingsReactRoot"><MonitorSettings api={api} onSaved={onMonitorSaved} /></div><div id="backupReactRoot"><BackupWorkspace api={backupApi} /></div></div>
    </PageHeader>}
    <div id="notice" className={`notice${notice.error ? ' error' : ''}`} hidden={!notice.text}>
      <span role={notice.error ? 'alert' : 'status'}>{notice.text}</span>
      <Button size="xs" variant="ghost" aria-label="关闭通知" onClick={onDismissNotice}>关闭</Button>
    </div>
    <div id="unavailable" className="empty" hidden={available}><h2>机器插件尚未启用</h2><p>请在 FlowHub 设置的「插件市场」中安装或启用。</p></div>
    <main hidden={!available} className="machine-main"><div id="machineWorkspaceRoot"><MachineWorkspace fleet={fleet} api={api} run={run} available={available} selectedHostIds={selectedHostIds} onSelectionChange={onSelectionChange} activeTab={activeTab} onOpenMachine={onOpenMachine} onEditConnection={onEditConnection} prefillRequest={prefillRequest} onRefillCommand={onRefillCommand} refreshToken={refreshToken} /></div></main>
    </Tabs>
    <div id="collectionsReactRoot">{collections}</div>
    <div id="hostEditorReactRoot">{editor}</div>
  </div>;
}
