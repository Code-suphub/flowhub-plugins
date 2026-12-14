import type {ReactNode} from 'react';
import {InlineNotice,DetailList,Tabs} from '@flowhub/plugin-common/react';
import type {Api} from './api';
import {AdbAliasRow} from './AdbPreferenceEditor';
import {AdbMirror} from './AdbMirror';
import {AdbPerformance} from './AdbPerformance';
import {BatteryHistoryContent} from './BatteryHistory';
import {adbConnectionLabel, adbState, adbTransport, eventLabel, eventTime, time, type AdbConnection, type AdbInfo, type DeviceEvent} from './model';

export function DeviceDetailDisclosure({
  label, summary, children,
}: {label: string; summary?: string; children: ReactNode}) {
  return <details className="dc-phone-disclosure">
    <summary>
      <span>{label}</span>
      {summary ? <small>{summary}</small> : null}
    </summary>
    <div className="dc-phone-disclosure-content">{children}</div>
  </details>;
}

function Connection({connection, historical}: {connection: AdbConnection; historical: boolean}) {
  const tone = historical ? 'stale' : connection.state === 'device' ? 'connected' : 'disconnected';
  return <li>
    <div>
      <strong>{adbConnectionLabel(connection,true)}</strong>
      {connection.role === 'primary' ? <small>主入口</small> : null}
      {connection.role === 'fallback' ? <small>备用入口</small> : null}
      {connection.identityVerified === false ? <small>身份待核对</small> : null}
    </div>
    <span className="dc-adb-state" data-tone={tone}>
      {historical ? '上次 · ' : ''}{adbState(connection.state)}
    </span>
    <code>{connection.serial}</code>
  </li>;
}

export function AdbConnectionDetails({
  connections, primarySerial, historical,
}: {connections: AdbConnection[]; primarySerial: string; historical: boolean}) {
  const main = connections.find(connection => connection.role === 'primary')
    ?? connections.find(connection => connection.serial === primarySerial)
    ?? connections[0];
  if (!main) return null;
  const others = connections.filter(connection => connection !== main);
  const connected = others.filter(connection => connection.state === 'device' && connection.identityVerified !== false).length;

  return <section className="dc-adb-connections dc-phone-connections" aria-labelledby="dc-phone-connections">
    <h4 id="dc-phone-connections">连接线路</h4>
    <ul><Connection connection={main} historical={historical}/></ul>
    {others.length ? <DeviceDetailDisclosure label={`其他线路（${others.length}）`}
      summary={!historical && connected ? `${connected} 条已连接` : undefined}>
      <ul>{others.map(connection => <Connection key={connection.serial} connection={connection} historical={historical}/>)}</ul>
    </DeviceDetailDisclosure> : null}
  </section>;
}

type AdbDeviceDetailProps = {
  api: Api;
  id: string;
  adb: AdbInfo;
  artwork: ReactNode;
  battery: number | null;
  lowBattery: boolean;
  historical: boolean;
  removed: boolean;
  online: boolean;
  recentEvents: DeviceEvent[];
  checkedAt?: number;
  scanError?: string | null;
  alias: string;
  saveAlias: (value: string) => Promise<void>;
};

export function adbIdentifierLabel(adb: AdbInfo) {
  if (adb.transport === 'tcp') return 'ADB 地址';
  return adb.transport === 'usb' ? 'USB 序列号' : 'ADB 标识';
}

export function AdbDeviceDetail({
  api, id, adb, artwork, battery, lowBattery, historical, removed, online,
  recentEvents, checkedAt, scanError, alias, saveAlias,
}: AdbDeviceDetailProps) {
  const connections = adb.connections?.length ? adb.connections : [adb];
  const verified = connections.some(connection => connection.state === 'device' && connection.identityVerified === true);
  const identity = verified ? (historical ? '上次已核验' : '已核验') : '本次未核验';
  const status = removed ? '本次扫描未检测到' : historical ? '上次采集结果' : adbState(adb.state);
  const tone = removed ? 'disconnected' : historical ? 'stale' : adb.state === 'device' ? 'connected' : 'disconnected';
  const canReadPerformance = ['device', 'offline'].includes(adb.state);

  return <>
    <div className="dc-phone-summary">
      <div className="dc-detail-hero dc-phone-overview">
        {artwork}
        <div className="dc-detail-heading">
          <span className="dc-adb-state" data-tone={tone}>{status}</span>
          <span>ADB 设备</span>
        </div>
        {battery!==null?<strong className={'dc-detail-battery '+(lowBattery?'low':'')}
          aria-label={`${lowBattery?'低电量':'电量'} ${battery}%`}>
          <span className="dc-phone-battery-label">电量</span>{battery}<small>%</small>
        </strong>:<small className="dc-detail-spec">电量未知</small>}
        <div className="dc-detail-device-actions">
          <AdbMirror key={id} api={api} id={id} unauthorized={adb.state==='unauthorized'}/>
        </div>
      </div>
      {removed?<InlineNotice className="dc-warning" tone="warning">设备已离开当前连接列表，以下为上次信息。</InlineNotice>:null}
      {scanError?<InlineNotice className="dc-warning" tone="error">{scanError}</InlineNotice>:null}
    </div>
    <Tabs defaultValue="connections" className="dc-phone-tabs">
      <Tabs.List aria-label="设备详情" className="dc-phone-tablist">
        <Tabs.Trigger value="connections">连接</Tabs.Trigger>
        <Tabs.Trigger value="performance">性能</Tabs.Trigger>
        <Tabs.Trigger value="battery">电量</Tabs.Trigger>
        <Tabs.Trigger value="info">设备信息</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Panel value="connections" forceMount className="dc-phone-tabpanel">
        <AdbConnectionDetails primarySerial={adb.serial} connections={connections} historical={historical}/>
        <section className="dc-recent-events" aria-label="最近连接事件">
          <h4>最近连接事件</h4>
          {recentEvents.length?<ul>{recentEvents.map((event,index)=><li key={event.at+'-'+index}>
            <span>{eventLabel(event)}</span><time>{eventTime(event.at)}</time>
          </li>)}</ul>:<p>暂无连接变化</p>}
        </section>
      </Tabs.Panel>
      <Tabs.Panel value="performance" className="dc-phone-tabpanel dc-telemetry">
        {!api.preview&&canReadPerformance?<AdbPerformance key={id} api={api} id={id} online={online}/>
          :<p className="dc-telemetry-status" role="status">{api.preview?'预览未连接实际设备。':'连接设备并完成调试授权后可查看性能。'}</p>}
      </Tabs.Panel>
      <Tabs.Panel value="battery" className="dc-phone-tabpanel dc-telemetry">
        <BatteryHistoryContent key={id} api={api} id={id} embedded/>
      </Tabs.Panel>
      <Tabs.Panel value="info" forceMount className="dc-phone-tabpanel">
        <DetailList layout="columns" className="dc-detail-facts dc-phone-facts">
          <div><dt>型号</dt><dd>{adb.model||'未提供'}</dd></div>
          <div><dt>产品</dt><dd>{adb.product||'未提供'}</dd></div>
          <div className="dc-phone-identity-status"><dt>硬件身份</dt>
            <dd><span className="dc-adb-state" data-tone={verified&&!historical?'connected':'stale'}>{identity}</span></dd>
          </div>
          {verified?<div className="dc-verified-device-id"><dt>设备标识</dt><dd><code>{id}</code></dd></div>:null}
          {!adb.connections?.length&&adb.transportId?<div><dt>传输 ID</dt><dd>{adb.transportId}</dd></div>:null}
        </DetailList>
        {!api.preview?<AdbAliasRow key={id} saved={alias} disabled={removed} sharedAlias={adb.sharedAlias} save={saveAlias}/>:null}
        <p className="dc-detail-note">{historical?'上次采集于 ':'采集于 '}{time(checkedAt)} · 本机 ADB</p>
      </Tabs.Panel>
    </Tabs>
  </>;
}
