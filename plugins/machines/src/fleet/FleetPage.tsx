import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { Button, Checkbox, DataTable, DialogShell, DropdownMenu, Combobox, SearchInput, cx } from '@flowhub/plugin-common/react';
import { MachineInspector } from './MachineInspector';
import './inspector.css';

import {
  fleetMetricStatus,
  type FleetHost,
  type FleetHostAction,
  type FleetMetricStatus,
  type FleetPageProps,
} from './types';

const STATUS_LABELS: Record<FleetMetricStatus, string> = {
  success: '正常',
  failed: '失败',
  timeout: '超时',
  cancelled: '已取消',
  interrupted: '结果未知',
  stale: '已过期',
  unknown: '未采集',
};

const STATUS_HINTS: Record<FleetMetricStatus, string> = {
  success: '最近采集成功',
  failed: '最近一次采集失败',
  timeout: '最近一次采集超时',
  cancelled: '最近一次采集已取消',
  interrupted: '应用退出，采集结果未知',
  stale: '超过两个采集周期未更新',
  unknown: '尚未有采集记录',
};

interface FleetCheckboxProps {
  checked: boolean;
  mixed?: boolean;
  label: ReactNode;
  ariaLabel: string;
  id?: string;
  dataSelect?: string;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
}

function FleetCheckbox({
  checked,
  mixed = false,
  label,
  ariaLabel,
  id,
  dataSelect,
  disabled,
  onChange,
  className,
}: FleetCheckboxProps) {
  return (
    <Checkbox
      id={id}
      aria-label={ariaLabel}
      aria-checked={mixed ? 'mixed' : checked}
      data-select={dataSelect}
      checked={checked}
      disabled={disabled}
      label={label}
      onChange={onChange}
      className={cx('fleet__checkbox', mixed && 'fleet__checkbox--mixed', className)}
      containerClassName="fleet__checkbox-wrap"
    />
  );
}

interface MetricValueProps {
  value: number | undefined;
  unit: string;
  muted?: boolean;
}

function MetricValue({ value, unit, muted = false }: MetricValueProps) {
  const valid = value !== undefined && Number.isFinite(value);
  return (
    <span className={cx('fleet__metric-value', muted && 'fleet__metric-value--muted')}>
      {valid ? Number(value).toFixed(1) : '—'}
      {valid ? <small>{unit}</small> : null}
    </span>
  );
}

function formatUptime(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return '—';
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  return days > 0 ? `${days} 天 ${hours} 时` : `${hours} 时`;
}

function formatTime(timestamp: number | undefined): string {
  if (!timestamp) return '等待采集';
  return new Date(timestamp).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function HostIdentity({ host, inspected, onInspect }: { host: FleetHost; inspected: boolean; onInspect: (button: HTMLButtonElement) => void }) {
  return (
    <button type="button" className="fleet__inspect" data-inspect-host={host.id} aria-pressed={inspected} aria-label={`查看 ${host.name} 的详情`} onClick={event => onInspect(event.currentTarget)}>
    <span className="fleet__identity" title={host.alias ? `连接标识：${host.alias}` : undefined}>
      <strong>
        {host.name}
        {host.readOnly ? <em>仅查询</em> : null}
      </strong>
      <small><span data-host-group>{host.group}</span>{host.group ? ' · ' : ''}<code>{host.alias}</code></small>
    </span>
    </button>
  );
}

interface StatusBadgeProps {
  status: FleetMetricStatus;
  error?: string;
}

function StatusBadge({ status, error }: StatusBadgeProps) {
  return (
    <span
      className={cx('fleet__status', `fleet__status--${status}`)}
      title={error || STATUS_HINTS[status]}
    >
      <span className="fleet__status-dot" aria-hidden="true" />
      {STATUS_LABELS[status]}
    </span>
  );
}

interface HostActionsProps {
  host: FleetHost;
  disabled: boolean;
  onCollect: (hostId: string) => void;
  onAction: (action: FleetHostAction, host: FleetHost) => void;
}

function HostActions({ host, disabled, onCollect, onAction }: HostActionsProps) {
  const [confirming, setConfirming] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <div className="fleet__row-actions">
      <DropdownMenu className="fleet__row-menu" label="更多" ariaLabel={`打开 ${host.name} 的更多操作`} items={[
        { id: 'collect', label: '采集', disabled, onSelect: () => onCollect(host.id) },
        { id: 'edit', label: '编辑', disabled, onSelect: () => onAction('edit', host) },
        { id: 'collections', label: '采集记录', onSelect: () => onAction('collections', host) },
        { id: 'command', label: '命令', disabled, onSelect: () => onAction('command', host) },
        { id: 'terminal', label: '系统终端', disabled: disabled || host.readOnly, onSelect: () => onAction('terminal', host) },
        { id: 'copy', label: '复制', disabled, onSelect: () => onAction('copy', host) },
        { id: 'delete', label: '移除机器', danger: true, disabled, onSelect: () => setConfirming(true) },
      ]} />
      <DialogShell open={confirming} onOpenChange={setConfirming} title="移除机器" initialFocusRef={cancelRef} className="fleet__remove-dialog"
        footer={<><Button ref={cancelRef} variant="ghost" onClick={() => setConfirming(false)}>取消</Button><Button variant="danger" disabled={disabled} onClick={() => { if (disabled) return; setConfirming(false); onAction('delete', host); }}>确认移除</Button></>}>
        <p>确定从清单移除“{host.name}”？不会删除远端数据。</p>
      </DialogShell>
    </div>
  );
}

interface FleetEmptyStateProps {
  hasHosts: boolean;
  hidden?: boolean;
  onAddHost: () => void;
  onReset: () => void;
}

function FleetEmptyState({ hasHosts, hidden = false, onAddHost, onReset }: FleetEmptyStateProps) {
  return (
    <div id="empty" className="fleet__empty" hidden={hidden} role="status">
      <span className="fleet__empty-mark" aria-hidden="true">
        ∿
      </span>
      <h3>{hasHosts ? '没有匹配的机器' : '从一台机器开始'}</h3>
      <p>
        {hasHosts
          ? '尝试清除搜索词或切换分组筛选。'
          : '手动添加一台机器并填写 SSH 连接信息。添加机器不会自动执行远程命令。'}
      </p>
      <Button variant={hasHosts ? 'secondary' : 'primary'} onClick={hasHosts ? onReset : onAddHost}>
        {hasHosts ? '清除筛选' : '添加第一台机器'}
      </Button>
    </div>
  );
}

function metricValue(
  snapshot: FleetPageProps['snapshot'],
  config: FleetPageProps['config'],
  now: number,
  host: FleetHost,
): { status: FleetMetricStatus; values: NonNullable<FleetPageProps['snapshot']['metrics'][string]>['values'] } {
  const metric = snapshot.metrics[host.id];
  const status = fleetMetricStatus(metric, config.intervalSeconds, now);
  return {
    status,
    values: status === 'success' ? metric?.values : undefined,
  };
}

export function FleetPage({
  api = null,
  active = true,
  jobs = [],
  inspectRequest,
  snapshot,
  config,
  actions,
  initialSelectedHostIds,
  selectedHostIds: controlledSelectedHostIds,
  className,
  now = Date.now(),
}: FleetPageProps) {
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(true);
  const [detailRequested, setDetailRequested] = useState(false);
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 1100px)').matches);
  const returnTarget = useRef<HTMLButtonElement | null>(null);
  const listScroll = useRef(0);
  const root = useRef<HTMLDivElement>(null);
  const inspectedHost = inspectedId ? snapshot.hosts.find(host => host.id === inspectedId) : snapshot.hosts[0];
  const hasInspector = detailOpen && (snapshot.hosts.length > 0 || inspectedId !== null);
  useEffect(() => {
    if (!inspectRequest) return;
    returnTarget.current = null; listScroll.current = window.scrollY;
    setInspectedId(inspectRequest.hostId); setDetailOpen(true); setDetailRequested(true);
  }, [inspectRequest]);
  useEffect(() => {
    if (active && narrow && detailRequested && detailOpen) root.current?.querySelector<HTMLButtonElement>('[aria-label="返回机器列表"]')?.focus();
  }, [active, narrow, detailRequested, detailOpen, inspectedHost?.id]);
  useEffect(() => {
    const media = window.matchMedia?.('(max-width: 1100px)');
    if (!media) return;
    const update = () => setNarrow(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  function inspect(host: FleetHost, button: HTMLButtonElement) {
    returnTarget.current = button;
    listScroll.current = window.scrollY;
    setInspectedId(host.id); setDetailOpen(true); setDetailRequested(true);
  }
  function closeDetail() {
    setDetailOpen(false); setDetailRequested(false);
    requestAnimationFrame(() => {
      const target = returnTarget.current ?? [...(root.current?.querySelectorAll<HTMLButtonElement>('[data-inspect-host]') ?? [])].find(button => button.dataset.inspectHost === inspectedHost?.id) ?? root.current?.querySelector<HTMLInputElement>('#filter');
      target?.focus({ preventScroll: true }); if (narrow) window.scrollTo({ top: listScroll.current });
    });
  }
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const [internalSelectedIds, setInternalSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(initialSelectedHostIds),
  );
  const isSelectionControlled = controlledSelectedHostIds !== undefined;
  const selectedIds = useMemo(
    () => new Set(isSelectionControlled ? controlledSelectedHostIds : internalSelectedIds),
    [controlledSelectedHostIds, internalSelectedIds, isSelectionControlled],
  );

  const orderedHostIds = (ids: ReadonlySet<string>): string[] =>
    snapshot.hosts.filter((host) => ids.has(host.id)).map((host) => host.id);

  const commitSelection = (next: Set<string>) => {
    if (!isSelectionControlled) setInternalSelectedIds(next);
    actions.onSelectionChange(orderedHostIds(next));
  };

  useEffect(() => {
    const hostIds = new Set(snapshot.hosts.map((host) => host.id));
    const current = selectedIds;
    const next = new Set([...current].filter((id) => hostIds.has(id)));
    if (next.size === current.size) return;
    if (!isSelectionControlled) setInternalSelectedIds(next);
    actions.onSelectionChange(orderedHostIds(next));
  }, [actions, isSelectionControlled, selectedIds, snapshot.hosts]);

  /* Keep the callback payload stable and host-ordered for the legacy command workbench. */
  const replaceSelection = (update: (current: Set<string>) => void) => {
    const next = new Set(selectedIds);
    update(next);
    commitSelection(next);
  };

  const toggleHost = (hostId: string, checked: boolean) => {
    replaceSelection((next) => {
      if (checked) next.add(hostId);
      else next.delete(hostId);
    });
  };

  const groups = useMemo(
    () =>
      [...new Set(snapshot.hosts.map((host) => host.group).filter((value): value is string => Boolean(value)))]
        .sort((left, right) => left.localeCompare(right, 'zh-CN')),
    [snapshot.hosts],
  );

  const visibleHosts = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return snapshot.hosts.filter((host) => {
      const searchable = `${host.name} ${host.alias} ${host.group || ''}`.toLocaleLowerCase();
      return (!group || host.group === group) && (!normalizedQuery || searchable.includes(normalizedQuery));
    });
  }, [group, query, snapshot.hosts]);

  const toggleVisible = (checked: boolean) => {
    replaceSelection((next) => {
      visibleHosts.forEach((host) => (checked ? next.add(host.id) : next.delete(host.id)));
    });
  };

  const statusByHost = useMemo(
    () =>
      new Map(snapshot.hosts.map((host) => [
        host.id,
        fleetMetricStatus(snapshot.metrics[host.id], config.intervalSeconds, now),
      ])),
    [config.intervalSeconds, now, snapshot.hosts, snapshot.metrics],
  );

  const selectedVisibleCount = visibleHosts.filter((host) => selectedIds.has(host.id)).length;
  const allVisibleSelected = visibleHosts.length > 0 && selectedVisibleCount === visibleHosts.length;
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected;
  const interactive = config.enabled;
  const selectedHostIds = orderedHostIds(selectedIds);

  const resetFilters = () => {
    setQuery('');
    setGroup('');
  };

  const columns = useMemo(
    () => [
      {
        key: 'select',
        header: (
          <FleetCheckbox
            id="selectAll"
            ariaLabel="选择当前筛选机器"
            checked={allVisibleSelected}
            mixed={someVisibleSelected}
            disabled={!interactive || visibleHosts.length === 0}
            label=""
            onChange={toggleVisible}
          />
        ),
        className: 'fleet__select-cell',
        headerClassName: 'fleet__select-cell',
        render: (host: FleetHost) => (
          <FleetCheckbox
            dataSelect={host.id}
            ariaLabel={`选择 ${host.name}`}
            checked={selectedIds.has(host.id)}
            disabled={!interactive}
            label=""
            onChange={(checked) => toggleHost(host.id, checked)}
          />
        ),
      },
      {
        key: 'host',
        header: '机器',
        className: 'fleet__host-cell',
        headerClassName: 'fleet__host-cell',
        render: (host: FleetHost) => <HostIdentity host={host} inspected={detailOpen && host.id === inspectedHost?.id} onInspect={button => inspect(host, button)} />,
      },
      {
        key: 'status',
        header: '状态',
        render: (host: FleetHost) => {
          const metric = snapshot.metrics[host.id];
          const status = statusByHost.get(host.id) || 'unknown';
          return (
            <span className="fleet__status-cell">
              <StatusBadge status={status} error={metric?.error} />
              <small>{formatTime(metric?.at)}</small>
            </span>
          );
        },
      },
      {
        key: 'cpu',
        header: 'CPU',
        render: (host: FleetHost) => <MetricValue value={metricValue(snapshot, config, now, host).values?.cpu} unit="%" muted={statusByHost.get(host.id) !== 'success'} />,
      },
      {
        key: 'memory',
        header: '内存',
        render: (host: FleetHost) => <MetricValue value={metricValue(snapshot, config, now, host).values?.memory} unit="%" muted={statusByHost.get(host.id) !== 'success'} />,
      },
      {
        key: 'disk',
        header: '根磁盘',
        render: (host: FleetHost) => <MetricValue value={metricValue(snapshot, config, now, host).values?.disk} unit="%" muted={statusByHost.get(host.id) !== 'success'} />,
      },
      {
        key: 'load',
        className: 'fleet__secondary-column',
        headerClassName: 'fleet__secondary-column',
        header: '负载 / 运行',
        render: (host: FleetHost) => {
          const values = metricValue(snapshot, config, now, host).values;
          return (
            <span className="fleet__load-cell">
              <MetricValue value={values?.load} unit="" muted={!values} />
              <small>{formatUptime(values?.uptime)}</small>
            </span>
          );
        },
      },
      {
        key: 'actions',
        header: '操作',
        className: 'fleet__actions-cell',
        render: (host: FleetHost) => (
          <HostActions
            host={host}
            disabled={!interactive}
            onCollect={actions.onCollectHost}
            onAction={actions.onHostAction}
          />
        ),
      },
    ],
    [
      actions,
      allVisibleSelected,
      config,
      interactive,
      now,
      selectedIds,
      snapshot,
      someVisibleSelected,
      statusByHost,
      visibleHosts,
      detailOpen,
      inspectedHost?.id,
    ],
  );

  const total = snapshot.hosts.length;
  const healthy = snapshot.hosts.filter((host) => statusByHost.get(host.id) === 'success').length;
  const problem = snapshot.hosts.filter((host) => {
    const status = statusByHost.get(host.id);
    return status !== 'success' && status !== 'unknown';
  }).length;

  return (
    <div ref={root} className={cx('fleet', hasInspector && 'fleet--detail-open', detailRequested && 'fleet--detail-requested', className)}>
      <div className="fleet__split">
      <section className="fleet__panel" aria-labelledby="fleet-list-title">
        <header className="fleet__section-head">
          <h2 id="fleet-list-title">已纳管机器</h2>
          <div className="fleet__head-actions">
            <Button size="xs" variant="ghost" aria-label={detailOpen ? '收起机器详情' : '展开机器详情'} aria-expanded={detailOpen} disabled={!snapshot.hosts.length} onClick={() => { if (detailOpen) closeDetail(); else { setDetailOpen(true); setDetailRequested(true); } }}>详情</Button>
            <dl className="fleet__summary" aria-label="机器概况">
              <div><dt>总量</dt><dd>{total}</dd></div>
              <div className="fleet__summary--healthy"><dt>正常</dt><dd>{healthy}</dd></div>
              <div className="fleet__summary--problem"><dt>异常</dt><dd>{problem}</dd></div>
              <div className="fleet__summary--active"><dt>排队</dt><dd>{snapshot.activeJobs.length}</dd></div>
            </dl>
            <Button id="addHost" size="xs" variant="primary" disabled={!interactive} onClick={actions.onAddHost}>
              <span aria-hidden="true">＋</span> 添加机器
            </Button>
          </div>
        </header>

        <div className="fleet__toolbar" aria-label="机器筛选与操作">
          <div className="fleet__search">
            <SearchInput
              id="filter"
              type="search"
              aria-label="搜索机器"
              value={query}
              placeholder="搜索名称、别名或分组…"
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
          </div>
          <div className="fleet__filter">
            <Combobox
              placeholder="搜索分组"
              id="group"
              ariaLabel="筛选分组"
              value={group}
              options={[{ value: '', label: '全部分组' }, ...groups.map((value) => ({ value, label: value }))]}
              onChange={setGroup}
            />
          </div>
          <Button
            id="collectSelected"
            className="fleet__collect"
            variant="secondary"
            disabled={!interactive || selectedHostIds.length === 0}
            onClick={() => actions.onCollectSelected(selectedHostIds)}
          >
            采集所选 <span className="fleet__selected-count">{selectedHostIds.length || ''}</span>
          </Button>
        </div>

        <div id="hostRows" className="fleet__table-wrap">
          {visibleHosts.length > 0 ? (
            <DataTable
              columns={columns}
              rows={visibleHosts}
              getRowKey={(host) => host.id}
              caption="已纳管机器列表"
              emptyState={null}
            />
          ) : null}
        </div>
        <FleetEmptyState
          hasHosts={total > 0}
          hidden={visibleHosts.length > 0}
          onAddHost={actions.onAddHost}
          onReset={resetFilters}
        />
      </section>
      {hasInspector ? <MachineInspector host={inspectedHost} metric={inspectedHost ? snapshot.metrics[inspectedHost.id] : undefined} interval={config.intervalSeconds} now={now} api={api} active={active && (!narrow || detailRequested)} jobs={jobs} disabled={!interactive} onClose={closeDetail} onAction={action => { if (inspectedHost) actions.onHostAction(action, inspectedHost); }} /> : null}
      </div>
    </div>
  );
}
