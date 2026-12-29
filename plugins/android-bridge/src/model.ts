import { formatTimestamp } from '@flowhub/plugin-common/format';

export type Category = 'adb';

export interface AdbConnection {
  serial: string;
  state: string;
  transport: string;
  source?: string | null;
  role?: string | null;
  identityVerified?: boolean;
}

export interface AdbInfo extends AdbConnection {
  model?: string | null;
  product?: string | null;
  transportId?: string | null;
  sharedAlias?: string | null;
  connections?: AdbConnection[];
  legacyIds?: string[];
}

export interface AdbReport {
  available: boolean;
  at: number;
  checkedAt: number;
  stale: boolean;
  error?: string | null;
  intervalSeconds: number;
}

export interface AdbPreferences {
  aliases: Record<string, string>;
  lowBatteryThreshold: number;
  revision: number;
  error?: string | null;
}

export interface Device {
  id: string;
  name: string;
  category: Category;
  kind: string;
  detail: string;
  status: string;
  battery?: string | null;
  vendor?: string | null;
  productId?: string | null;
  adb?: AdbInfo;
  pairedPhoneId?: string;
}

export interface DeviceEvent {
  at: number;
  name: string;
  category: string;
  action: string;
  deviceId: string;
  route?: string;
  state?: string;
}

export interface BatteryPoint {
  at: number;
  percent?: number;
  source?: 'system_profiler' | 'pmset' | 'adb';
}

export interface BatteryReport {
  hours: number;
  from: number;
  to: number;
  points: BatteryPoint[];
  error?: string | null;
}

export interface Snapshot {
  at: number;
  stale: boolean;
  devices: Device[];
  events: DeviceEvent[];
  eventHistoryError?: string | null;
  error?: string | null;
  intervalSeconds?: number;
  adb?: AdbReport;
  adbPreferences?: AdbPreferences;
}

interface Selection {
  deviceId?: string;
  view?: string;
}

export interface Context {
  config?: { intervalSeconds?: number; selection?: Selection };
  selection?: Selection;
}

export function contextSelection(context: Context): Selection {
  return {
    deviceId: context.selection?.deviceId || context.config?.selection?.deviceId,
    view: context.selection?.view || context.config?.selection?.view,
  };
}

export function adbState(state?: string): string {
  return (
    ({
      device: '已连接',
      unauthorized: '未授权',
      offline: '离线',
      'no permissions': '权限不足',
      recovery: 'Recovery',
      sideload: 'Sideload',
      bootloader: 'Bootloader',
      connecting: '连接中',
      authorizing: '授权中',
    } as Record<string, string>)[state || ''] ||
    state ||
    '状态未提供'
  );
}

export function adbTransport(transport?: string): string {
  return (
    ({
      usb: 'USB',
      tcp: 'TCP/IP',
      wireless: '无线调试',
      emulator: '模拟器',
    } as Record<string, string>)[transport || ''] || '连接方式未提供'
  );
}

export function adbConnectionLabel(connection: AdbConnection, detail = false): string {
  if (connection.source === 'easytier') return detail ? 'EasyTier · 本机转发' : 'EasyTier';
  if (connection.source === 'tailscale') return detail ? 'Tailscale · 直连' : 'Tailscale';
  return adbTransport(connection.transport);
}

export function adbConnectionSummary(adb: AdbInfo): string {
  if (!adb.connections?.length) return [adbTransport(adb.transport), adb.serial].join(' · ');
  if (adb.connections.length === 1) return [adbConnectionLabel(adb.connections[0]), adb.serial].join(' · ');
  return [...new Set(adb.connections.map(connection => adbConnectionLabel(connection)))].join(' / ');
}

export function adbStale(report?: AdbReport, now = Date.now()): boolean {
  return !report?.at || report.stale || Boolean(report.error) || now - report.at > 30_000;
}

export function deviceAlias(device: Device, preferences?: AdbPreferences): string {
  return (
    preferences?.aliases[device.id] ||
    device.adb?.legacyIds?.map(id => preferences?.aliases[id]).find(Boolean) ||
    ''
  );
}

export function deviceName(device: Device, preferences?: AdbPreferences): string {
  return (device.adb && (deviceAlias(device, preferences) || device.adb.sharedAlias)) || device.name;
}

export function batteryLevel(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d+(?:\.\d+)?)%$/.exec(value.trim());
  const n = match ? Number(match[1]) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}

export function deviceBattery(device: Device, stale: boolean): number | null {
  return device.adb && (stale || device.adb.state !== 'device') ? null : batteryLevel(device.battery);
}

export function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function time(value: unknown): string {
  const n = finite(value);
  return n !== null && n > 0 ? formatTimestamp(n, 'clock', '尚未采集') : '尚未采集';
}

export function eventTime(at: number): string {
  return formatTimestamp(at, 'full', '时间未知');
}

export function eventLabel(event: DeviceEvent): string {
  const route =
    event.route === 'easytier'
      ? 'EasyTier'
      : event.route === 'tailscale'
        ? 'Tailscale'
        : event.route === 'unknown'
          ? 'ADB'
          : adbTransport(event.route);
  const state =
    event.action === 'connected'
      ? '已连接'
      : event.action === 'disconnected'
        ? '已断开'
        : event.state === 'unknown'
          ? '状态变化'
          : adbState(event.state);
  return route + ' · ' + state;
}

export function demoBatteryHistory(_id: string, now = Date.now()): BatteryReport {
  const from = now - 48 * 3_600_000;
  return {
    hours: 48,
    from,
    to: now,
    points: [
      { at: now - 72 * 60_000, percent: 62, source: 'adb' },
      { at: now - 42 * 60_000, percent: 78, source: 'adb' },
      { at: now - 12 * 60_000, percent: 84, source: 'adb' },
    ],
  };
}

export const initial: Snapshot = { at: 0, stale: true, devices: [], events: [] };
