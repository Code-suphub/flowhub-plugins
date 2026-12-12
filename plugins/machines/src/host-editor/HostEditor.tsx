import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  Button,
  Checkbox,
  Combobox,
  DialogShell,
  Field,
  HelpPopover,
  Input,
  Select,
  Tabs,
  cx,
} from '@flowhub/plugin-common/react';

import './styles.css';
import { EditorIcon, MachineIllustration } from './EditorIcon';
import { NetworkSettings } from './NetworkSettings';
import type {
  HostEditorActions,
  HostEditorAsyncState,
  HostEditorOption,
  HostEditorProps,
  HostEditorTab,
  HostEditorValue,
} from './types';
import { MonitoringWorkspace } from '../monitoring/MonitoringWorkspace';

const DEFAULT_COUNTRIES: readonly HostEditorOption[] = [
  { value: '', label: '不设置' },
  { value: 'cn', label: '中国大陆' },
  { value: 'sg', label: '新加坡' },
  { value: 'jp', label: '日本' },
  { value: 'us', label: '美国' },
  { value: 'de', label: '德国' },
];

const TAB_LABELS: Record<HostEditorTab, string> = {
  basic: '基础信息',
  connection: '连接配置',
  monitoring: '监控与流量',
};

function StatusLine({ state, label }: { state: HostEditorAsyncState; label: string }) {
  const role = state.status === 'error' ? 'alert' : 'status';
  const message = state.message ?? {
    idle: '尚未测试',
    loading: '正在加载配置…',
    success: '连接测试通过',
    error: '操作失败',
  }[state.status];

  return (
    <p className={cx('host-editor__status', `host-editor__status--${state.status}`)} role={role} aria-live="polite">
      <span>{label}：{message}</span>
    </p>
  );
}

function Section({ title, hint, action, children }: { title: string; hint?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="host-editor__section">
      <div className={cx('host-editor__section-head', action ? 'host-editor__section-head--action' : undefined)}>
        <h3>{title}</h3>
        {action}
        {hint ? <p>{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Choice<T extends string>({ id, label, value, options, onChange }: {
  id: string;
  label: string;
  value: T;
  options: readonly [T, string][];
  onChange: (next: T) => void;
}) {
  return <div id={id} className="host-editor__choice" role="radiogroup" aria-label={label}>
    {options.map(([key, text]) => <label key={key}>
      <input type="radio" name={id} value={key} checked={value === key} onChange={() => onChange(key)} />
      <span>{text}</span>
    </label>)}
  </div>;
}

function Sidebar({ value, jump, children }: { value: HostEditorValue; jump: boolean; children: ReactNode }) {
  const bastion = value.connectionType === 'bastion';
  const target = (bastion ? value.alias : value.sshHostname) || '未填写';
  const group = value.groupChoice === '__new' ? value.group : value.groupChoice;
  return <aside className="host-editor__sidebar">
    <div className="host-editor__identity">
      <MachineIllustration />
      <b title={value.name}>{value.name || '未命名机器'}</b>
      <span title={group}>{group || '未分组'}</span>
    </div>
    {children}
    <div className="host-editor__route" aria-label="连接路径预览">
      <div><EditorIcon name="laptop" />本机</div>
      <div className="host-editor__via">{bastion ? '堡垒机' :
        (jump ? '经 ' + (value.sshJump || '跳板机') : '直接连接') + ' · ' + (value.sshPort || '—')}</div>
      <div><EditorIcon name="target" /><span title={target}>{target}</span></div>
    </div>
  </aside>;
}

function BasicPanel({
  value,
  groups,
  countryOptions,
  errors,
  change,
  nameRef,
}: {
  value: HostEditorValue;
  groups: readonly string[];
  countryOptions: readonly HostEditorOption[];
  errors: HostEditorProps['errors'];
  change: HostEditorActions['onChange'];
  nameRef: RefObject<HTMLInputElement | null>;
}) {
  const groupOptions = useMemo(
    () => [
      { value: '', label: '未分组' },
      ...groups
        .filter((group) => group.length > 0)
        .filter((group, index, all) => all.indexOf(group) === index)
        .map((group) => ({ value: group, label: group })),
      { value: '__new', label: '＋ 新建分组' },
    ],
    [groups],
  );

  return (
    <div className="host-editor__panel-grid host-editor__basic">
      <h3>机器资料</h3>
      <div className="host-editor__grid host-editor__grid--two">
        <Field label="显示名称" htmlFor="host-editor-name" error={errors?.name} required>
          <Input ref={nameRef} id="host-editor-name" name="machine-display-name" autoComplete="off" value={value.name} required onChange={(event) => change('name', event.currentTarget.value)} placeholder="应用服务 01" />
        </Field>
        <Field label="分组" htmlFor="host-editor-group" error={errors?.groupChoice}>
          <Combobox
            placeholder="搜索分组"
            id="host-editor-group"
            value={value.groupChoice}
            options={groupOptions}
            onChange={(next) => change('groupChoice', next)}
          />
        </Field>
        <Field label="国家 / 地区" htmlFor="host-editor-country" error={errors?.countryCode}>
          <Combobox
            placeholder="搜索国家 / 地区或代码"
            emptyMessage="没有匹配的国家 / 地区"
            id="host-editor-country"
            value={value.countryCode}
            options={[...countryOptions]}
            onChange={(next) => change('countryCode', next)}
          />
        </Field>
        {value.groupChoice === '__new' ? (
          <Field label="新分组名称" htmlFor="host-editor-group-name" error={errors?.group} required>
            <Input id="host-editor-group-name" name="machine-group-name" autoComplete="off" value={value.group} required onChange={(event) => change('group', event.currentTarget.value)} autoFocus />
          </Field>
        ) : null}
        <Field label="到期时间" htmlFor="host-editor-expires-local" error={errors?.expiresLocal}>
          <Input
            id="host-editor-expires-local"
            type="datetime-local"
            value={value.expiresLocal}
            onChange={(event) => change('expiresLocal', event.currentTarget.value)}
            onClick={(event) => {
              try {
                event.currentTarget.showPicker?.();
              } catch {
                // Some browsers restrict programmatic pickers; keep native editing available.
              }
            }}
          />
        </Field>
      </div>
      <Checkbox
        role="switch"
        id="host-editor-read-only"
        label="仅允许查询"
        checked={value.readOnly}
        onChange={(checked) => change('readOnly', checked)}
        className="host-editor__checkbox"
        containerClassName="host-editor__check-row"
        aria-describedby="host-editor-read-only-hint"
      />
      <p id="host-editor-read-only-hint" className="host-editor__hint">启用后不会执行远程写入命令。</p>
    </div>
  );
}

function EndpointFields({
  value,
  errors,
  change,
  usesJumpHost,
  onJumpHostChange,
}: {
  value: HostEditorValue;
  errors: HostEditorProps['errors'];
  change: HostEditorActions['onChange'];
  usesJumpHost: boolean;
  onJumpHostChange: (usesJumpHost: boolean) => void;
}) {
  return (
    <>
      <div className="host-editor__grid host-editor__endpoint">
        <Field label="主机地址" htmlFor="host-editor-hostname" error={errors?.sshHostname} required>
          <Input id="host-editor-hostname" value={value.sshHostname} required onChange={(event) => change('sshHostname', event.currentTarget.value)} placeholder="192.168.1.100" />
        </Field>
        <Field label="SSH 端口" htmlFor="host-editor-port" error={errors?.sshPort} required>
          <Input
            id="host-editor-port"
            value={value.sshPort}
            required
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={5}
            placeholder="22"
            onChange={(event) => change('sshPort', event.currentTarget.value.replace(/\D/g, '').slice(0, 5))}
          />
        </Field>
      </div>
      <div className="host-editor__grid host-editor__grid--two">
        <Field label="登录用户" htmlFor="host-editor-user" error={errors?.sshUser} required>
          <Input id="host-editor-user" value={value.sshUser} required onChange={(event) => change('sshUser', event.currentTarget.value)} autoComplete="off" placeholder="root 或 ubuntu" />
        </Field>
        <Field label="连接路径" htmlFor="host-editor-path">
          <Select
            id="host-editor-path"
            value={usesJumpHost ? 'jump' : 'direct'}
            options={[
              { value: 'direct', label: '直接连接' },
              { value: 'jump', label: '经 SSH 跳板机' },
            ]}
            onChange={(next) => onJumpHostChange(next === 'jump')}
          />
        </Field>
        {usesJumpHost ? (
          <Field label="跳板机 SSH 别名" htmlFor="host-editor-proxy-jump" error={errors?.sshJump} className="host-editor__jump-field" required>
            <Input id="host-editor-proxy-jump" required value={value.sshJump} onChange={(event) => change('sshJump', event.currentTarget.value)} placeholder="例如 bastion" />
          </Field>
        ) : null}
      </div>
    </>
  );
}

function SshPanel({ value, errors, actions, change, usesJumpHost, onJumpHostChange }: { value: HostEditorValue; errors: HostEditorProps['errors']; actions: HostEditorActions; change: HostEditorActions['onChange']; usesJumpHost: boolean; onJumpHostChange: (usesJumpHost: boolean) => void }) {
  return (
    <>
      <Section title="目标主机">
        <EndpointFields value={value} errors={errors} change={change} usesJumpHost={usesJumpHost} onJumpHostChange={onJumpHostChange} />
      </Section>
      <Section title="身份认证" action={
        <Choice id="host-editor-auth" label="认证方式" value={value.sshAuth}
          options={[['key', '私钥'], ['password', '密码']]} onChange={next => change('sshAuth', next)} />
      }>
        {value.sshAuth === 'password' ? (
          <Field label="登录密码" htmlFor="host-editor-password" error={errors?.sshPassword}>
            <Input id="host-editor-password" type="password" value={value.sshPassword} onChange={(event) => change('sshPassword', event.currentTarget.value)} autoComplete="off" placeholder="留空保留已保存密码" />
          </Field>
        ) : (
          <Field label="私钥路径" htmlFor="host-editor-private-key" error={errors?.sshIdentity}>
            <div className="host-editor__input-action">
              <EditorIcon name="key" />
              <Input id="host-editor-private-key" value={value.sshIdentity} onChange={(event) => change('sshIdentity', event.currentTarget.value)} placeholder="~/.ssh/id_ed25519" autoComplete="off" />
              {actions.onChooseIdentity ? <Button size="sm" variant="secondary" onClick={() => void actions.onChooseIdentity?.()}>选择文件</Button> : null}
            </div>
          </Field>
        )}
      </Section>
    </>
  );
}

function BastionPanel({ value, errors, change }: { value: HostEditorValue; errors: HostEditorProps['errors']; change: HostEditorActions['onChange'] }) {
  return (
    <Section title="堡垒机连接" hint="机器 Alias 作为目标参数；连接时只发送一次所选指令。">
      <div className="host-editor__bastion-fields">
        <Field label="脚本路径或内容" htmlFor="host-editor-relay-script" error={errors?.relayScript} required>
          <Input id="host-editor-relay-script" value={value.relayScript} required onChange={(event) => change('relayScript', event.currentTarget.value)} placeholder="/Users/you/.ssh/relay.sh" />
        </Field>
        <Field label="目标连接指令" htmlFor="host-editor-command" error={errors?.relayCommand}>
          <Select
            id="host-editor-command"
            className="host-editor__bastion-command"
            value={value.relayCommand}
            options={[
              { value: 'n', label: 'n · 私有云' },
              { value: 's', label: 's · 物理机' },
              { value: 'v', label: 'v · 虚拟机' },
              { value: 'c', label: 'c · 公有云' },
              { value: 'k', label: 'k · Kerberos' },
              { value: 'o', label: 'o · 办公室服务器' },
            ]}
            onChange={(next) => change('relayCommand', next)}
          />
        </Field>
      </div>
    </Section>
  );
}

function ConnectionPanel({ value, errors, actions, change, usesJumpHost, setUsesJumpHost }: Pick<HostEditorProps, 'value' | 'errors' | 'actions'> & {
  change: HostEditorActions['onChange'];
  usesJumpHost: boolean;
  setUsesJumpHost: (enabled: boolean) => void;
}) {
  const isSsh = value.connectionType === 'ssh';

  function handleJumpHostChange(nextUsesJumpHost: boolean): void {
    setUsesJumpHost(nextUsesJumpHost);
    if (!nextUsesJumpHost && value.sshJump) change('sshJump', '');
  }

  return (
    <div className="host-editor__panel-grid">
      <section className="host-editor__section host-editor__section--connection">
        <div className="host-editor__section-head host-editor__section-head--control">
          <h3>连接方式</h3>
          <Choice id="host-editor-connection-type" label="连接方式" value={value.connectionType}
            options={[['ssh', '普通 SSH'], ['bastion', '堡垒机']]} onChange={next => change('connectionType', next)} />
        </div>
        {errors?.connectionType ? <p id="host-editor-connection-type-error" className="host-editor__connection-error" role="alert">{errors.connectionType}</p> : null}
        {!isSsh ? <div className="host-editor__grid host-editor__grid--two host-editor__connection-fields">
          <Field label="堡垒机目标" htmlFor="host-editor-alias" error={errors?.alias} required>
            <Input id="host-editor-alias" value={value.alias} required onChange={(event) => change('alias', event.currentTarget.value)} placeholder="prod-app-01" />
          </Field>
        </div> : null}
      </section>
      {isSsh ? <SshPanel value={value} errors={errors} actions={actions} change={change} usesJumpHost={usesJumpHost} onJumpHostChange={handleJumpHostChange} /> : <BastionPanel value={value} errors={errors} change={change} />}
    </div>
  );
}

function MonitoringPanel({ saved, hostId, hostName, api, footerTarget }: { saved: boolean; hostId: string; hostName: string; api?: HostEditorProps['monitoringApi']; footerTarget: HTMLElement | null }) {
  if (saved && api) return <MonitoringWorkspace hostId={hostId} hostName={hostName} api={api} footerTarget={footerTarget} />;
  return <p className="host-editor__locked-note" role="status">{saved ? '当前环境无法配置监控，请在 FlowHub 中打开。' : '请先保存机器，才能配置监控与流量。'}</p>;
}

export function HostEditor({
  open,
  value,
  activeTab,
  actions,
  groups = [],
  countryOptions = DEFAULT_COUNTRIES,
  errors = {},
  loadState = { status: 'idle' },
  testState = { status: 'idle' },
  operationState = { status: 'idle' },
  saving = false,
  dirty = false,
  saved = Boolean(value.id),
  monitoringApi,
  title = value.id ? '编辑机器' : '添加机器',
  description = '显示名称用于机器列表和监控卡片。普通 SSH 填写主机地址与登录用户即可；堡垒机模式还需填写目标标识，用于指定连接脚本要访问的机器。',
  className,
}: HostEditorProps) {
  const initialFocusRef = useRef<HTMLInputElement | null>(null);
  const [monitoringFooterTarget, setMonitoringFooterTarget] = useState<HTMLElement | null>(null);
  const change: HostEditorActions['onChange'] = (field, next) => actions.onChange(field, next);

  const [usesJumpHost, setUsesJumpHost] = useState(Boolean(value.sshJump));
  const [jumpError, setJumpError] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width:524px)').matches);
  const testable = activeTab === 'connection' && value.connectionType === 'ssh';
  const status = operationState.status !== 'idle' ? operationState :
    testable && ['loading', 'error'].includes(loadState.status) ? loadState : testable ? testState : undefined;
  const icons = { basic: 'info', connection: 'connect', monitoring: 'monitor' } as const;

  useEffect(() => {
    const media = window.matchMedia('(max-width:524px)');
    const resize = () => setNarrow(media.matches);
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);
  useEffect(() => {
    setUsesJumpHost(Boolean(value.sshJump.trim()));
    setConfirmClose(false);
    setJumpError(false);
  }, [open, value.id]);
  useEffect(() => {
    if (value.sshJump.trim()) setUsesJumpHost(true);
  }, [value.sshJump]);

  function withValidRoute(action: () => void | Promise<void>) {
    if (value.connectionType === 'ssh' && usesJumpHost && !value.sshJump.trim()) {
      setJumpError(true);
      actions.onTabChange('connection');
      return;
    }
    void action();
  }

  function requestClose() {
    if (saving) return;
    if (dirty) setConfirmClose(true);
    else actions.onClose();
  }

  return (
    <DialogShell
      open={open}
      onOpenChange={next => { if (!next) requestClose(); }}
      onCancel={event => {
        if (dirty || saving) {
          event.preventDefault();
          requestClose();
        }
      }}
      title={<span className="host-editor__title">
        <span>{title}</span><EditorIcon name="right" />
        <strong>{narrow ? value.name || '未命名机器' : TAB_LABELS[activeTab]}</strong>
        {activeTab === 'monitoring' ? <HelpPopover className="host-editor__tab-help" label="监控与流量说明">每台机器配置一个 Netdata Agent，历史保留在 Agent 上。旧版未归属节点可手动关联；云流量配置独立保存在当前机器下。</HelpPopover>
          : description ? <HelpPopover label="机器字段说明">{description}</HelpPopover> : null}
      </span>}
      initialFocusRef={initialFocusRef}
      initialFocusSelection="end"
      className={cx('host-editor', className)}
      contentClassName="host-editor__shell"
      aria-label="机器编辑器"
      footer={
        activeTab === 'monitoring' ? <><div ref={setMonitoringFooterTarget} className="host-editor__monitoring-actions" /><Button size="xs" variant="primary" onClick={requestClose}>完成</Button></> : <>
          {testable && <Button size="xs" variant="secondary" className="host-editor__probe" disabled={testState.status === 'loading' || loadState.status === 'loading' || saving} onClick={() => withValidRoute(actions.onProbeSsh)}>
            <EditorIcon name="test" />{testState.status === 'loading' ? '测试中…' : '测试连接'}
          </Button>}
          <div className="host-editor__feedback">
            {status && status.status !== 'idle' ? <StatusLine state={status} label={status === testState ? '测试' : status === loadState ? '配置' : '保存'} /> :
              dirty && <span>有未保存的修改</span>}
            {testable && loadState.status === 'error' && actions.onRetrySsh &&
              <Button size="xs" variant="ghost" onClick={() => void actions.onRetrySsh?.()}>重试加载</Button>}
          </div>
          <Button size="xs" variant="ghost" disabled={saving} onClick={requestClose}>取消</Button>
          <Button size="xs" variant="primary" disabled={saving || loadState.status === 'loading'} onClick={() => withValidRoute(actions.onSave)}>
            {saving ? '保存中…' : '保存'}
          </Button>
        </>
      }
    >
      <div className="host-editor__body">
        <Tabs value={activeTab} orientation={narrow ? 'horizontal' : 'vertical'} onValueChange={(next) => actions.onTabChange(next as HostEditorTab)}>
          <Sidebar value={value} jump={usesJumpHost}>
            <Tabs.List aria-label="机器编辑器分区" className="host-editor__tabs-list">
              {(Object.keys(TAB_LABELS) as HostEditorTab[]).map((tab) =>
                <Tabs.Trigger key={tab} value={tab} className="host-editor__tab-trigger">
                  <EditorIcon name={icons[tab]} />{TAB_LABELS[tab]}
                </Tabs.Trigger>
              )}
            </Tabs.List>
          </Sidebar>
          <Tabs.Panel value="basic" className="host-editor__tab-panel">
            <BasicPanel value={value} groups={groups} countryOptions={countryOptions} errors={errors} change={change} nameRef={initialFocusRef} />
          </Tabs.Panel>
          <Tabs.Panel value="connection" className="host-editor__tab-panel">
            <ConnectionPanel value={value} errors={jumpError && usesJumpHost && !value.sshJump.trim() ? { ...errors, sshJump: '请填写跳板机别名' } : errors}
              actions={actions} usesJumpHost={usesJumpHost}
              setUsesJumpHost={enabled => { setJumpError(false); setUsesJumpHost(enabled); }} change={change} />
            {value.connectionType === 'ssh' ? <NetworkSettings alias={value.alias} api={monitoringApi} saved={saved} /> : null}
          </Tabs.Panel>
          <Tabs.Panel value="monitoring" className="host-editor__tab-panel">
            <MonitoringPanel saved={saved} hostId={value.id ?? ''} hostName={value.name || value.alias} api={monitoringApi} footerTarget={monitoringFooterTarget} />
          </Tabs.Panel>
        </Tabs>
        {confirmClose && <DialogShell open onOpenChange={setConfirmClose} title="放弃这次修改？"
          description="基础信息和连接配置中尚未保存的修改将丢失。" className="host-editor-confirm"
          footer={<>
            <Button size="xs" onClick={() => setConfirmClose(false)}>继续编辑</Button>
            <Button size="xs" variant="danger" onClick={() => { setConfirmClose(false); actions.onClose(); }}>放弃修改</Button>
          </>}>{null}</DialogShell>}
      </div>
    </DialogShell>
  );
}
