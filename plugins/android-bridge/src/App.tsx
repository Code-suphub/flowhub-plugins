import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Button,
  DialogShell,
  EmptyState,
  HelpPopover,
  InlineNotice,
  PageHeader,
  RefreshButton,
  SearchInput,
  SegmentedControl,
  useCopyAction,
  useSearchShortcut,
  writeClipboard,
} from '@flowhub/plugin-common/react';
import { AdbDeviceDetail, adbIdentifierLabel } from './AdbDetail';
import { AdbPreferenceEditor } from './AdbPreferenceEditor';
import type { Api } from './api';
import { Icon } from './Icons';
import {
  adbConnectionSummary,
  adbStale,
  adbState,
  contextSelection,
  deviceAlias,
  deviceBattery,
  deviceName,
  eventLabel,
  eventTime,
  initial,
  time,
  type AdbPreferences,
  type Device,
  type Snapshot,
} from './model';
import { PhoneBridge, type PhoneBridgeContent } from './PhoneBridge';

type Page = 'devices' | 'events';

function AndroidDeviceCard({
  device,
  stale,
  preferences,
  paired = false,
  onOpen,
}: {
  device: Device;
  stale: boolean;
  preferences?: AdbPreferences;
  paired?: boolean;
  onOpen: (device: Device) => void;
}) {
  const name = deviceName(device, preferences);
  const level = deviceBattery(device, stale);
  const low = level !== null && level < (preferences?.lowBatteryThreshold ?? 30);
  const info = device.adb ? adbConnectionSummary(device.adb) : device.detail || 'ADB 设备';
  const connection = device.adb ? (stale ? '上次 · ' : '') + adbState(device.adb.state) : '';
  const battery = level === null ? '电量未知' : `电量 ${level}%${low ? '，低电量' : ''}`;
  return (
    <Button
      variant="ghost"
      className={'dc-card fh-detail-tile ' + (stale ? 'is-stale' : '')}
      data-device={device.id}
      aria-haspopup="dialog"
      aria-label={[name, connection, paired ? '已配对' : '', battery, '查看详情'].filter(Boolean).join('，')}
      onClick={event => {
        event.currentTarget.focus();
        onOpen(device);
      }}
    >
      <span className="dc-device-art">
        <Icon name="phone" />
      </span>
      <span className="dc-card-name">
        <span className="dc-card-title">
          <strong title={name}>{name}</strong>
          {device.adb ? (
            <span
              className="dc-adb-state"
              data-tone={stale ? 'stale' : device.adb.state === 'device' ? 'connected' : 'disconnected'}
            >
              {connection}
            </span>
          ) : null}
          {paired ? <span className="dc-card-paired">已配对</span> : null}
        </span>
        <small title={info}>{info}</small>
      </span>
      <span className="dc-card-value">
        {level !== null ? (
          <>
            <strong className={low ? 'low' : ''}>
              {level}
              <small>%</small>
            </strong>
            <span className={'dc-battery-track ' + (low ? 'low' : '')} style={{ '--level': level + '%' } as CSSProperties}>
              <i />
            </span>
          </>
        ) : (
          <small>电量未知</small>
        )}
      </span>
    </Button>
  );
}

function AndroidCopyButton({ detail }: { detail: Device }) {
  const { buttonRef, state, run } = useCopyAction(
    trigger => writeClipboard(detail.adb ? detail.adb.serial : detail.name, trigger),
    { keepFailure: true },
  );
  return (
    <>
      <span className="dc-copy-status" role="status">
        {state.status === 'copied' ? '已复制' : state.status === 'failed' ? '复制受限，可选中详情文字手动复制' : ''}
      </span>
      <Button
        ref={buttonRef}
        className="dc-button"
        aria-busy={state.status === 'pending'}
        onClick={event => void run(event.currentTarget)}
      >
        <Icon name="copy" />
        {detail.adb ? '复制 ' + adbIdentifierLabel(detail.adb) : '复制摘要'}
      </Button>
    </>
  );
}

function AdbSection({
  snapshot,
  query,
  onQueryChange,
  searchInputRef,
  preview,
  phoneBridge,
  onOpen,
  onThreshold,
}: {
  snapshot: Snapshot;
  query: string;
  onQueryChange: (value: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  preview: boolean;
  phoneBridge: PhoneBridgeContent;
  onOpen: (device: Device) => void;
  onThreshold: (value: string) => Promise<void>;
}) {
  const report = snapshot.adb;
  const stale = adbStale(report);
  const adbDevices = snapshot.devices.filter(d => d.category === 'adb');
  const phones = new Map(phoneBridge.phones.map(phone => [phone.id, phone]));
  const pairedIds = new Set(adbDevices.map(device => device.pairedPhoneId));
  const needle = query.trim().toLocaleLowerCase();
  const matches = (device: Device) => {
    if (!needle) return true;
    const hay = [
      deviceName(device, snapshot.adbPreferences),
      device.name,
      device.adb?.serial,
      device.adb?.model,
      device.adb?.sharedAlias,
      device.adb?.state,
      adbState(device.adb?.state),
      phones.get(device.pairedPhoneId ?? '')?.name,
    ]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase();
    return hay.includes(needle);
  };
  const visible = adbDevices.filter(matches);
  const unmatched = phoneBridge.phones.filter(
    phone => !pairedIds.has(phone.id) && (!needle || phone.name.toLocaleLowerCase().includes(needle)),
  );
  const [thresholdOpen, setThresholdOpen] = useState(false);

  return (
    <section className="dc-group dc-adb" aria-label="ADB 设备">
      <div className="dc-group-heading">
        <div className="dc-group-label">
          <h2 className="fh-section-title">
            <Icon name="adb" />
            ADB 设备<small>({adbDevices.length})</small>
          </h2>
          <HelpPopover label="ADB 设备说明">
            已配对手机的远控和恢复操作会显示在对应的 ADB 卡片上。离线或未授权时电量显示为未知。物理 USB 拓扑请在「外设中心」查看。
          </HelpPopover>
        </div>
        <div className="dc-adb-actions">
          {phoneBridge.addPhoneButton}
          <Button
            className="dc-button"
            disabled={preview}
            aria-expanded={thresholdOpen}
            onClick={() => setThresholdOpen(value => !value)}
          >
            电量设置
          </Button>
        </div>
      </div>
      <div className="dc-adb-toolbar">
        <div className="dc-search dc-adb-search">
          <Icon name="search" />
          <SearchInput
            ref={searchInputRef}
            className="dc-input"
            type="search"
            aria-label="搜索 Android 设备"
            placeholder="搜索别名、型号或序列号"
            value={query}
            onChange={event => onQueryChange(event.currentTarget.value)}
          />
          {!query ? <kbd>⌘ K</kbd> : null}
        </div>
      </div>
      {thresholdOpen ? (
        <AdbPreferenceEditor
          kind="threshold"
          saved={String(snapshot.adbPreferences?.lowBatteryThreshold ?? 30)}
          save={onThreshold}
        />
      ) : null}
      {phoneBridge.warning}
      {report?.error ? (
        <InlineNotice className="dc-warning" tone="error">
          {report.error}
          {adbDevices.length ? ' 以下为上次采集结果。' : ''}
        </InlineNotice>
      ) : report?.at && stale ? (
        <InlineNotice className="dc-warning" tone="warning">
          ADB 数据已过期，以下为上次采集结果。
        </InlineNotice>
      ) : null}
      {visible.some(d => d.adb?.state === 'unauthorized') ? (
        <p className="dc-adb-hint" role="status">
          请在 Android 设备上确认调试授权，然后刷新。
        </p>
      ) : null}
      {visible.length ? (
        <div className="dc-device-grid">
          {visible.map(device => {
            const phone = phones.get(device.pairedPhoneId ?? '');
            const adbOnline = !stale && device.adb?.state === 'device';
            const card = (
              <AndroidDeviceCard
                key={device.id}
                device={device}
                stale={stale}
                preferences={snapshot.adbPreferences}
                paired={Boolean(phone)}
                onOpen={onOpen}
              />
            );
            return phone ? (
              <article className="dc-paired-adb-card" key={device.id}>
                {card}
                {phoneBridge.renderPhone(phone, true, adbOnline)}
              </article>
            ) : (
              card
            );
          })}
        </div>
      ) : !unmatched.length && !report?.error ? (
        <EmptyState
          loading={!report?.checkedAt}
          appearance="plain"
          className="dc-empty dc-adb-empty"
          title={
            !report?.checkedAt
              ? '正在读取 ADB 设备'
              : needle && adbDevices.length
                ? '没有匹配的 ADB 设备'
                : '没有检测到 ADB 设备'
          }
          description={
            !report?.checkedAt
              ? '首次查询可能需要几秒。'
              : needle && adbDevices.length
                ? '尝试搜索设备名、别名、型号、序列号或连接状态。'
                : '连接 Android 设备并启用调试，或添加 Phone Bridge 配对手机。'
          }
        />
      ) : null}
      {unmatched.length ? (
        <section className="dc-unlinked-phones" aria-label="未关联 ADB 的配对手机">
          <h3>未关联 ADB 的配对手机</h3>
          {unmatched.map(phone => phoneBridge.renderPhone(phone, false, false))}
        </section>
      ) : null}
    </section>
  );
}

export function App({ api }: { api: Api }) {
  const [page, setPage] = useState<Page>(() => {
    const view = api.preview ? new URLSearchParams(location.search).get('view') : '';
    return view === 'events' ? 'events' : 'devices';
  });
  const [snapshot, setSnapshot] = useState<Snapshot>(initial);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<Device | null>(null);
  const [open, setOpen] = useState(false);
  const [eventFilter, setEventFilter] = useState<{ name: string; ids: Set<string> } | null>(null);
  const requestedDevice = useRef<string | undefined>(undefined);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const reload = useRef<() => Promise<void> | void>(() => {});
  const showDevices = useCallback(() => setPage('devices'), []);
  useSearchShortcut(searchInputRef, !open, showDevices);

  useEffect(() => {
    let alive = true;
    let loading = false;
    async function load(force = false) {
      if (loading) return;
      loading = true;
      setBusy(true);
      try {
        const next = await api.request<Snapshot>(force ? 'adb_refresh' : 'snapshot');
        if (!alive) return;
        setSnapshot(previous =>
          (previous.adbPreferences?.revision ?? 0) > (next.adbPreferences?.revision ?? 0)
            ? { ...next, adbPreferences: previous.adbPreferences }
            : next,
        );
        setNotice('');
        if (requestedDevice.current && (next.at > 0 || next.adb?.at)) {
          const id = requestedDevice.current;
          requestedDevice.current = undefined;
          const found = next.devices.find(d => d.id === id || d.adb?.legacyIds?.includes(id));
          if (found) {
            setSelected(found);
            setOpen(true);
          } else {
            setNotice('该设备未出现在本次采集结果中');
          }
        }
      } catch (error) {
        if (!alive) return;
        setNotice(String(error instanceof Error ? error.message : error));
      } finally {
        loading = false;
        if (alive) setBusy(false);
      }
    }
    reload.current = () => load(true);
    const stop = api.onReady(context => {
      const sel = contextSelection(context);
      if (sel.view === 'events') setPage('events');
      if (sel.deviceId) requestedDevice.current = sel.deviceId;
      void load(false);
    });
    const timer = window.setInterval(() => {
      if (!document.hidden) void load(false);
    }, 10_000);
    return () => {
      alive = false;
      stop();
      window.clearInterval(timer);
    };
  }, [api]);

  async function saveAdbPreference(method: string, params: Record<string, unknown>) {
    const next = await api.request<AdbPreferences>(method, params);
    setSnapshot(previous => ({ ...previous, adbPreferences: next }));
  }

  const current = selected ? snapshot.devices.find(d => d.id === selected.id) : undefined;
  const detail = current ?? selected;
  const detailIds = new Set(detail ? [detail.id, ...(detail.adb?.legacyIds ?? [])] : []);
  const detailName = detail ? deviceName(detail, snapshot.adbPreferences) : '';
  const level = detail ? deviceBattery(detail, adbStale(snapshot.adb)) : null;
  const lowBattery = level !== null && level < (snapshot.adbPreferences?.lowBatteryThreshold ?? 30);
  const recentEvents = detail ? snapshot.events.filter(event => detailIds.has(event.deviceId)).slice(0, 3) : [];
  const filteredEvents = eventFilter
    ? snapshot.events.filter(event => eventFilter.ids.has(event.deviceId))
    : snapshot.events;

  const stale = adbStale(snapshot.adb);
  const updatedAt = snapshot.adb?.at || snapshot.at;
  const intervalSeconds = snapshot.adb?.intervalSeconds || snapshot.intervalSeconds || 10;

  return (
    <PhoneBridge api={api}>
      {phoneBridge => (
        <div className="dc-app fh-workspace">
          <PageHeader className="dc-header">
            <div className="dc-brand">
              <Icon name="adb" />
              <strong className="fh-page-title">安卓桥接</strong>
            </div>
            <SegmentedControl<Page>
              className="dc-tabs"
              label="页面导航"
              value={page}
              onChange={setPage}
              options={[
                { value: 'devices', label: '设备' },
                { value: 'events', label: '连接事件' },
              ]}
            />
            <div className="dc-header-actions">
              {api.preview ? <span className="dc-preview">只读演示</span> : null}
              <RefreshButton
                className="dc-button dc-refresh"
                loading={busy}
                aria-label="刷新 ADB 设备"
                title="刷新 ADB 设备"
                onRefresh={() => reload.current()}
                icon={<Icon className={busy ? 'is-spinning' : ''} name="refresh" />}
              />
            </div>
          </PageHeader>

          {notice ? (
            <InlineNotice className="dc-warning" tone="error">
              {notice}
            </InlineNotice>
          ) : null}

          <main className="dc-workspace">
            {page === 'devices' ? (
              <div className="dc-devices">
                <AdbSection
                  snapshot={snapshot}
                  query={query}
                  onQueryChange={setQuery}
                  searchInputRef={searchInputRef}
                  preview={api.preview}
                  phoneBridge={phoneBridge}
                  onOpen={device => {
                    setSelected(device);
                    setOpen(true);
                  }}
                  onThreshold={value => saveAdbPreference('adb_set_low_battery_threshold', { threshold: Number(value) })}
                />
              </div>
            ) : (
              <section className="dc-events" aria-label="连接事件">
                <div className="dc-events-heading">
                  <span>{eventFilter?.name || '连接变化'}</span>
                  {eventFilter ? (
                    <Button className="dc-button" onClick={() => setEventFilter(null)}>
                      全部事件
                    </Button>
                  ) : null}
                  <HelpPopover label="事件记录说明">
                    最近 60 条 ADB 连接事件保存在本机，重启后仍可查看。每次启动的首次扫描建立基线。
                  </HelpPopover>
                </div>
                {snapshot.eventHistoryError ? (
                  <InlineNotice className="dc-warning" tone="error">
                    {snapshot.eventHistoryError}
                  </InlineNotice>
                ) : null}
                {filteredEvents.length ? (
                  filteredEvents.map((event, index) => (
                    <div className="dc-event" key={event.at + '-' + index}>
                      <Icon name="adb" />
                      <div>
                        <strong>{eventFilter?.name || event.name}</strong>
                        <small>{eventLabel(event)}</small>
                      </div>
                      <time>{eventTime(event.at)}</time>
                    </div>
                  ))
                ) : (
                  <EmptyState
                    className="dc-empty"
                    title="暂无连接事件"
                    description="后续扫描观察到 ADB 状态变化时会在这里记录。"
                  />
                )}
              </section>
            )}
          </main>

          <footer className="dc-footer">
            <span>
              {busy ? '正在采集…' : stale ? '上次更新 ' : '更新于 '}
              {busy ? '' : time(updatedAt)}
            </span>
            <span>{page === 'events' ? '本机保留最近 60 条' : `ADB 每 ${intervalSeconds} 秒检查 · 点击设备查看详情`}</span>
          </footer>

          <DialogShell
            open={open && Boolean(detail)}
            onOpenChange={setOpen}
            title={detailName || '设备详情'}
            className="dc-dialog dc-dialog--phone"
            contentClassName="dc-dialog-content"
            footer={
              <>
                {open && detail ? <AndroidCopyButton key={detail.id} detail={detail} /> : null}
                <Button
                  variant="ghost"
                  className="dc-button"
                  onClick={() => {
                    setOpen(false);
                    setPage('events');
                    setEventFilter({ name: detailName, ids: detailIds });
                  }}
                >
                  相关事件
                </Button>
              </>
            }
          >
            {detail?.adb && open ? (
              <AdbDeviceDetail
                key={selected?.id ?? detail.id}
                api={api}
                id={detail.id}
                adb={detail.adb}
                artwork={
                  <span className="dc-device-art">
                    <Icon name="phone" />
                  </span>
                }
                battery={level}
                lowBattery={lowBattery}
                historical={!current || adbStale(snapshot.adb)}
                removed={!current}
                online={current?.adb?.state === 'device' && !adbStale(snapshot.adb)}
                recentEvents={recentEvents}
                checkedAt={snapshot.adb?.at}
                scanError={snapshot.adb?.error}
                alias={deviceAlias(detail, snapshot.adbPreferences)}
                saveAlias={alias => saveAdbPreference('adb_set_alias', { id: detail.id, alias })}
              />
            ) : null}
          </DialogShell>
        </div>
      )}
    </PhoneBridge>
  );
}
