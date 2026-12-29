import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, WidgetCard, WidgetCardAction, WidgetCardBody } from '@flowhub/plugin-common/react';
import { createApi } from './api';
import { Icon } from './Icons';
import { adbConnectionSummary, adbStale, adbState, deviceBattery, deviceName, initial, type Snapshot } from './model';
import './card.css';

function BridgeCard() {
  const [api] = useState(() => createApi(window));
  const [snapshot, setSnapshot] = useState<Snapshot>(initial);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const next = await api.request<Snapshot>('snapshot');
        if (alive) {
          setSnapshot(next);
          setError('');
        }
      } catch (err) {
        if (alive) setError(String(err instanceof Error ? err.message : err));
      }
    }
    const stop = api.onReady(() => {
      void load();
    });
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 10_000);
    api.start();
    return () => {
      alive = false;
      stop();
      window.clearInterval(timer);
      api.dispose();
    };
  }, [api]);

  const stale = adbStale(snapshot.adb);
  const devices = snapshot.devices.filter(d => d.category === 'adb');
  const threshold = snapshot.adbPreferences?.lowBatteryThreshold ?? 30;

  return (
    <WidgetCard
      as="main"
      className="widget ab-widget"
      headerClassName="widget-head"
      heading={
        <>
          <span className="brand-mark">
            <Icon name="adb" />
          </span>
          <strong>安卓桥接</strong>
          <small className="ab-count">{devices.length}</small>
        </>
      }
      actions={
        <WidgetCardAction
          label="打开安卓桥接"
          icon="external"
          onClick={() => api.navigate('detail', {})}
        />
      }
    >
      <WidgetCardBody className="widget-cards ab-rows">
        {error ? <p className="ab-error" role="alert">{error}</p> : null}
        {devices.length ? (
          devices.map(device => {
            const name = deviceName(device, snapshot.adbPreferences);
            const level = deviceBattery(device, stale);
            const low = level !== null && level < threshold;
            const status = (stale ? '上次 · ' : '') + adbState(device.adb?.state);
            const summary = device.adb ? adbConnectionSummary(device.adb) : device.detail;
            return (
              <Button
                key={device.id}
                variant="ghost"
                className="ab-row"
                onClick={() => api.navigate('detail', { deviceId: device.id })}
              >
                <span className="ab-row-main">
                  <strong title={name}>{name}</strong>
                  <small title={summary}>{summary}</small>
                </span>
                <span className="ab-row-meta">
                  <span
                    className="ab-state"
                    data-tone={stale ? 'stale' : device.adb?.state === 'device' ? 'connected' : 'disconnected'}
                  >
                    {status}
                  </span>
                  <span className={'ab-battery ' + (low ? 'low' : '')}>
                    {level === null ? '—' : `${level}%`}
                  </span>
                </span>
              </Button>
            );
          })
        ) : (
          <p className="ab-empty">{snapshot.adb?.checkedAt ? '暂无已发现的 ADB 设备' : '正在读取 ADB 设备…'}</p>
        )}
      </WidgetCardBody>
      {api.preview ? <span className="preview-tag">演示数据</span> : null}
    </WidgetCard>
  );
}

const root = createRoot(document.getElementById('app')!);
root.render(<BridgeCard />);
window.addEventListener('pagehide', () => root.unmount(), { once: true });
