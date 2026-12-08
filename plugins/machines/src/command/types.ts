import type { MachinesApi, MachinesRun } from '../api/machines';

export interface CommandTemplate {
  name: string;
  command: string;
}

export interface CommandHost {
  id: string;
  name: string;
  alias: string;
  group?: string;
  readOnly?: boolean;
  bastion?: { script: string; target: string; command: string };
}

export interface CommandState {
  targetRevisions?: Record<string, string>;
  config: {
    enabled: boolean;
    hosts: readonly CommandHost[];
    templates?: readonly CommandTemplate[];
    installed?: { templates?: readonly CommandTemplate[] } | null;
    sharedConfigFile?: string;
    reuseConnections?: boolean;
    connectionIdleSeconds?: number;
  };
}

export type CommandJobStatus = 'queued' | 'running' | 'success' | 'failed' | 'timeout' | 'cancelled' | 'interrupted';

export interface CommandJob {
  id: string;
  hostId: string;
  name: string;
  alias: string;
  command: string;
  status: CommandJobStatus;
  startedAt: number;
  finishedAt?: number | null;
  exitCode?: number | null;
  stdout?: string;
  stderr?: string;
}

export interface BastionState {
  connected: boolean;
  phase?: 'disconnected' | 'authenticating' | 'connecting' | 'gateway' | 'ready' | 'busy' | 'failed';
  paused?: boolean;
  reconnectable?: boolean;
  exitCode?: number | null;
  output: string;
}

export interface CommandWorkspaceProps {
  refreshToken?: number;
  prefillRequest?: { sequence: number; hostId: string; alias: string; command: string } | null;
  onOpenMachine?: (hostId: string) => void;
  onEditConnection?: (hostId: string) => void;
  selectedHostIds: readonly string[];
  onSelectionChange: (hostIds: readonly string[]) => void;
  active?: boolean;
  api: MachinesApi | null;
  run: MachinesRun | null;
}
