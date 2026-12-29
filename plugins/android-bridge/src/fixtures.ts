import type { Snapshot } from './model';

/** 独立浏览器预览专用只读示例数据，不包含真实设备标识。 */
export function demo(scenario = ''): Snapshot {
  const now = Date.now();
  if (scenario === 'empty') {
    return {
      at: now,
      stale: false,
      devices: [],
      events: [],
      adb: { available: true, at: now, checkedAt: now, stale: false, intervalSeconds: 10 },
      adbPreferences: { aliases: {}, lowBatteryThreshold: 30, revision: 0 },
    };
  }
  const stale = scenario === 'stale' || scenario === 'error';
  return {
    at: stale ? now - 90_000 : now,
    stale,
    devices: [
      {
        id: 'adb-0123456789abcdef',
        name: 'REDMI K80',
        category: 'adb',
        kind: 'phone',
        detail: 'EasyTier · 127.0.0.1:17354',
        status: 'connected',
        battery: '82%',
        adb: {
          serial: '127.0.0.1:17354',
          state: 'device',
          transport: 'tcp',
          source: 'easytier',
          model: '24117RK2CC',
          sharedAlias: '示例手机',
          connections: [{ serial: '127.0.0.1:17354', state: 'device', transport: 'tcp', source: 'easytier' }],
        },
      },
    ],
    events: [
      {
        at: now - 5 * 60_000,
        name: '示例手机',
        category: 'adb',
        action: 'connected',
        deviceId: 'adb-0123456789abcdef',
        route: 'easytier',
        state: 'device',
      },
    ],
    adb: {
      available: true,
      at: stale ? now - 90_000 : now,
      checkedAt: now,
      stale,
      error: scenario === 'error' ? '示例错误：ADB 查询超时' : null,
      intervalSeconds: 10,
    },
    adbPreferences: { aliases: {}, lowBatteryThreshold: 30, revision: 0 },
  };
}
