import type { MetricKey as MachineMetricKey, OrderedKey } from '../widget/order';
import type { WidgetRow } from '../widget/types';

export type { MachineMetricKey };
export type DisplayOptionKey = MachineMetricKey | 'country' | 'expiry';

export interface MachineRow extends WidgetRow {
  kind?: string;
  [key: string]: unknown;
}

export interface MachineSnapshot {
  rows?: MachineRow[];
  [key: string]: unknown;
}

export interface StoredMachineWidgetConfig {
  view?: string;
  row?: string;
  metrics?: MachineMetricKey[];
  showCountry?: boolean;
  showExpiry?: boolean;
  displayOrder?: OrderedKey[];
}

export interface MachineWidgetConfig {
  view: 'machine';
  row: string;
  metrics: MachineMetricKey[];
  showCountry: boolean;
  showExpiry: boolean;
  useStandardSize?: boolean;
  displayOrder?: OrderedKey[];
}

export interface FlowHubWidgetInitContext {
  config?: StoredMachineWidgetConfig;
  snapshot?: MachineSnapshot;
  title?: string;
  preview?: boolean;
  cardSize?: { width: number; height: number };
}

export interface FlowHubWidgetBridge {
  onInit(callback: (context: FlowHubWidgetInitContext) => void): void;
  editor(validate: () => MachineWidgetConfig): void;
  validate?: () => MachineWidgetConfig;
  invoke<TResult = unknown>(params: Record<string, unknown>): Promise<TResult>;
}

export interface EditorState {
  row: string;
  rows: MachineRow[];
  selected: DisplayOptionKey[];
  order?: OrderedKey[];
  initialized: boolean;
  useStandardSize?: boolean;
}

declare global {
  interface Window {
    FlowHubWidget: FlowHubWidgetBridge;
  }

  var FlowHubWidget: FlowHubWidgetBridge;
}

export {};
