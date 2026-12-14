import './card-content.css';
import { WidgetCard, WidgetCardBody, StatusLabel } from '@flowhub/plugin-common/react';
import { Trends } from './Trends';
import { details, orderedKeys, type DetailKey } from './order';
import { useEffect, useState } from 'react';
import { flag, expiry, traffic } from './metadata.cjs';
import type { WidgetContext, WidgetRow } from './types';

const labels: Record<string, string> = { healthy: '正常', error: '异常', stale: '已过期', unknown: '未采集' };
const tone = (status?: string) => status === 'healthy' ? 'positive' : status === 'error' ? 'danger' : status === 'stale' ? 'warning' : 'neutral';
const statusLabel = (row: WidgetRow) => row.statusLabel || labels[row.status ?? 'unknown'] || '未知';
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;

// Keep the source-specific wording and units of the formatted traffic and expiry summaries.
function metricText(text: string) {
  const separator = text.indexOf(' ');
  return separator < 0 ? text : <><span className="metric-label">{text.slice(0, separator)}</span>{text.slice(separator)}</>;
}

function MachineMetrics({ row, metrics, order, expiryInfo, now, preview }: { row: WidgetRow; metrics: string[]; order?: string[]; expiryInfo: ReturnType<typeof expiry>; now: number; preview?: boolean }) {
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState(false);
  async function openPanel() {
    if (preview || opening) return;
    setOpening(true);
    setOpenError(false);
    try { await window.FlowHubWidget.invoke({ action: 'machineSettings', request: { action: 'openZgoCloudPanel', payload: {} } }); }
    catch { setOpenError(true); }
    finally { setOpening(false); }
  }
  const rate = (key: 'tx' | 'rx') => { const value = number(row.values?.[key]); return value == null ? '—' : value >= 1000 ? `${(value / 1000).toFixed(1)} MB/s` : `${value.toFixed(1)} KB/s`; };
  const trafficInfo = metrics.includes('traffic') ? traffic(row.traffic, now, row.status ?? 'unknown') : null;
  const load = metrics.includes('load') && <span><span className="metric-label">负载</span> {number(row.values?.load)?.toFixed(1) ?? '—'}</span>;
  const seconds = number(row.values?.uptime);
  const uptime = metrics.includes('uptime') && <span><span className="metric-label">运行</span> {seconds == null ? '—' : `${(seconds / 86400).toFixed(1)} 天`}</span>;
  const tx = metrics.includes('tx') && <span aria-label={`上传速率 ${rate('tx')}`}>↑ {rate('tx')}</span>;
  const rx = metrics.includes('rx') && <span aria-label={`下载速率 ${rate('rx')}`}>↓ {rate('rx')}</span>;
  const usage = trafficInfo && (trafficInfo.zgoCloudAuth && !preview
    ? <button type="button" className="traffic-metric traffic-auth" disabled={opening} aria-label={`流量需认证 · ${openError ? '重试打开' : '打开'} ZgoCloud 控制面板`}
        title={openError ? '打开失败，请重试或在浏览器访问 server.zgocloud.cc/login' : trafficInfo.hint} onClick={() => void openPanel()}>
        {opening ? '正在打开…' : openError ? '打开失败 · 重试' : trafficInfo.label}
      </button>
    : <div className="traffic-metric" data-kind={trafficInfo.kind} title={[trafficInfo.title, trafficInfo.hint].filter(Boolean).join(" · ")} aria-label={[trafficInfo.kind === 'usage' ? '流量采集结果' : '', trafficInfo.label, trafficInfo.title, trafficInfo.hint].filter(Boolean).join(" · ")}><b>{metricText(trafficInfo.label)}</b></div>);
  const countdown = expiryInfo && <span className={`expiry ${expiryInfo.expired ? 'expired' : expiryInfo.urgent ? 'urgent' : ''}`} aria-label={expiryInfo.text} title={`到期时间：${new Date(row.expiresAt!).toLocaleString()}`}>{metricText(expiryInfo.text.replace(/^剩余/, '余'))}</span>;
  const nodes: Record<DetailKey, React.ReactNode> = { traffic: usage, load, uptime, tx, rx, expiry: countdown };
  const keys = orderedKeys(details, order).filter(key => nodes[key]);
  if (!keys.length) return null;
  return <div className="ordered-metrics">
    {keys.map((key, i) => i % 2 === 0 && <div className="metric-pair" key={key}>
      {keys.slice(i, i + 2).map(item => <div key={item} data-metric={item}>{nodes[item]}</div>)}
    </div>)}
  </div>;
}

export function Card({ context, readHistory = !context.preview }: { context: WidgetContext; readHistory?: boolean }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const config = context.config ?? {};
  const view = !config.view || config.view === 'widget' ? 'machine' : config.view as string;
  const rows = context.snapshot?.rows ?? [];
  const row = config.row ? rows.find((item) => item.id === config.row) : (view === 'machine' ? rows[0] : undefined);
  const metrics = Array.isArray(config.metrics) ? config.metrics as string[] : ['cpu', 'memory', 'disk'];
  const title = context.title || (config.title as string) || row?.name || '机器管理';
  if (!context.snapshot) return <WidgetCard className="card"><p className="empty">正在等待插件状态…</p></WidgetCard>;
  if (context.snapshot?.error) return <WidgetCard className="card"><p className="empty">{context.snapshot.error}</p></WidgetCard>;
  if (view === 'overview') return <WidgetCard className="card"><div className="overview-total">{rows.length}<small>个实例</small></div><div className="overview-status"><StatusLabel tone="positive">{rows.filter((item) => item.status === 'healthy').length} 正常</StatusLabel><StatusLabel tone="danger">{rows.filter((item) => item.status === 'error' || item.status === 'stale').length} 异常 / 过期</StatusLabel></div></WidgetCard>;
  if (view !== 'machine') {
    const visible = view === 'alerts' ? rows.filter((item) => item.status !== 'healthy') : rows;
    return <WidgetCard className="card" headerClassName="card-head" heading={<h2>{title}</h2>}>
      <WidgetCardBody className="card-body">{visible.length ? visible.map((item) => <div className="row" key={item.id}><div className="row-head"><b>{item.name}</b><StatusLabel tone={tone(item.status)}>{statusLabel(item)}</StatusLabel></div><div className="values">{Object.entries(item.values ?? {}).filter(([, value]) => number(value) != null).slice(0, 5).map(([key, value]) => <span key={key}><small>{({ cpu: 'CPU', memory: '内存', disk: '磁盘', load: '负载', uptime: '运行秒数' } as Record<string, string>)[key] ?? key}</small>{number(value)?.toLocaleString(undefined, { maximumFractionDigits: 1 })}{['cpu', 'memory', 'disk'].includes(key) ? '%' : ''}</span>)}</div><time>{item.at ? new Date(item.at).toLocaleTimeString() : '尚无采集数据'}</time></div>) : <p className="empty">{view === 'alerts' ? '当前没有异常' : '暂无状态数据'}</p>}</WidgetCardBody>
    </WidgetCard>;
  }
  if (!row) return <WidgetCard className="card"><p className="empty">{context.snapshot ? '目标已移除或尚无数据' : '正在等待插件状态…'}</p></WidgetCard>;
  const expiryInfo = config.showExpiry === false ? null : expiry(row.expiresAt, now);
  return <WidgetCard className="card card--machine" headerClassName="card-head"
    heading={<h2>{config.showCountry !== false && flag(row.countryCode) && <span>{flag(row.countryCode)}</span>}{title}</h2>}
    actions={<StatusLabel title={`${row.source || '监控'} 采集 · ${statusLabel(row)}`} className="status" tone={tone(row.status)}>
      {row.status === 'healthy' ? '在线' : statusLabel(row)}
    </StatusLabel>}>
    <WidgetCardBody className="card-body">
      <Trends row={row} metrics={metrics} order={config.displayOrder} read={readHistory} now={now} preview={context.preview}/>
      <MachineMetrics key={row.id} row={row} metrics={metrics} order={config.displayOrder} expiryInfo={expiryInfo} now={now} preview={context.preview}/>
    </WidgetCardBody>
  </WidgetCard>;
}
