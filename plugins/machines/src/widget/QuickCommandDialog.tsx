import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Button,
  CopyButton,
  DialogShell,
  InlineNotice,
  StatusLabel,
  Textarea,
  formatTimestamp,
  isComposingKey,
} from '@flowhub/plugin-common/react';
import type { FlowHubWidgetApi } from './types';

type QuickCommandHost = {
  id: string;
  name: string;
  alias: string;
  readOnly?: boolean;
  isBastion?: boolean;
};

type QuickTemplate = {
  name: string;
  command: string;
};

type QuickCommandState = {
  enabled: boolean;
  canExecute: boolean;
  sharedConfig?: boolean;
  targetRevision: string;
  host: QuickCommandHost;
  templates: QuickTemplate[];
};

type QuickJob = {
  id: string;
  command: string;
  status: 'running' | 'success' | 'failed' | 'timeout' | 'cancelled' | 'interrupted';
  startedAt: number;
  finishedAt?: number | null;
  exitCode?: number | null;
  stdout?: string;
  stderr?: string;
};

const READONLY_QUERIES: readonly QuickTemplate[] = [
  { name: '负载', command: 'uptime' },
  { name: '磁盘', command: 'df -h /' },
  { name: '内存', command: 'free -m' },
  { name: '系统', command: 'uname -a' },
];

const STATUS_LABELS: Record<QuickJob['status'], { label: string; tone: 'positive' | 'danger' | 'warning' | 'neutral' }> = {
  running: { label: '执行中', tone: 'neutral' },
  success: { label: '成功', tone: 'positive' },
  failed: { label: '失败', tone: 'danger' },
  timeout: { label: '超时', tone: 'warning' },
  cancelled: { label: '已取消', tone: 'neutral' },
  interrupted: { label: '已中断', tone: 'warning' },
};

function errorText(error: unknown): string {
  return String(error instanceof Error ? error.message : error).replace(/^(?:Error:\s*)+/, '');
}

function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

/** 机器详情窗口内嵌的快捷命令弹窗：复用现有 SSH / 模板 / 只读白名单后端能力。 */
export function QuickCommandDialog({
  open,
  onOpenChange,
  row,
  machineName,
  bridge,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: string;
  machineName: string;
  bridge: FlowHubWidgetApi;
}) {
  const [state, setState] = useState<QuickCommandState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [command, setCommand] = useState('');
  const [running, setRunning] = useState(false);
  const [jobs, setJobs] = useState<QuickJob[]>([]);
  const loadSeq = useRef(0);
  const activeRef = useRef(false);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setError('');
    try {
      const next = (await bridge.invoke({ action: 'commandState', row })) as QuickCommandState;
      if (seq === loadSeq.current) setState(next);
    } catch (reason) {
      if (seq === loadSeq.current) setError(`读取命令状态失败：${errorText(reason)}`);
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [bridge, row]);

  useEffect(() => {
    if (!open) return;
    void load();
    return () => {
      loadSeq.current++;
    };
  }, [open, load]);

  useEffect(() => {
    setState(null);
    setJobs([]);
    setCommand('');
    setError('');
  }, [row]);

  const readonlyQueries = new Set(READONLY_QUERIES.map(item => item.command));
  const templates = state?.host.readOnly
    ? READONLY_QUERIES
    : (state?.templates?.length ? state.templates : READONLY_QUERIES);
  const blockedReason = !state
    ? ''
    : !state.enabled
      ? '机器插件当前未启用，请在「机器管理」中启用后再执行命令。'
      : !state.canExecute
        ? '当前配置未授予 SSH 命令执行权限（ssh:execute）。'
        : '';

  async function execute(raw?: string) {
    const text = (raw ?? command).trim();
    if (!state || blockedReason || activeRef.current) return;
    if (!text) {
      setError('请输入要执行的命令。');
      return;
    }
    if (byteLength(text) > 8192) {
      setError('命令长度不能超过 8192 字节。');
      return;
    }
    if (state.host.readOnly && !readonlyQueries.has(text)) {
      setError('该机器已设为只读，仅允许执行内置查询命令。');
      return;
    }
    activeRef.current = true;
    setRunning(true);
    setError('');
    const jobId = crypto.randomUUID();
    const pending: QuickJob = {
      id: jobId,
      command: text,
      status: 'running',
      startedAt: Date.now(),
    };
    setJobs(current => [pending, ...current].slice(0, 20));
    try {
      const result = (await bridge.invoke({
        action: 'runCommand',
        hostId: state.host.id,
        expectedAlias: state.host.alias,
        expectedRevision: state.targetRevision || undefined,
        id: jobId,
        command: text,
      })) as Partial<QuickJob>;
      setJobs(current =>
        current.map(item =>
          item.id === jobId
            ? {
                ...item,
                ...result,
                status: result.status ?? 'success',
                finishedAt: result.finishedAt ?? Date.now(),
              }
            : item,
        ),
      );
      if (raw === undefined) setCommand('');
    } catch (reason) {
      const message = errorText(reason);
      setError(message);
      setJobs(current =>
        current.map(item =>
          item.id === jobId
            ? { ...item, status: 'failed', stderr: message, finishedAt: Date.now() }
            : item,
        ),
      );
    } finally {
      activeRef.current = false;
      setRunning(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (isComposingKey(event.nativeEvent)) return;
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!event.repeat) void execute();
    }
  }

  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={`${machineName} · 执行命令`}
      className="quick-cmd-dialog"
      contentClassName="quick-cmd-content"
      footer={
        <>
          <span className="quick-cmd-hint">
            {state?.host.alias ? `目标：${state.host.alias}` : loading ? '正在读取目标…' : ''}
            {state?.host.readOnly ? ' · 只读查询模式' : ''}
          </span>
          {jobs.length > 0 && (
            <Button variant="ghost" size="xs" disabled={running} onClick={() => setJobs([])}>
              清空记录
            </Button>
          )}
          <Button
            variant="primary"
            size="xs"
            disabled={loading || running || !state || Boolean(blockedReason) || !command.trim()}
            onClick={() => void execute()}
          >
            {running ? '执行中…' : '执行'}
          </Button>
        </>
      }
    >
      <div className="quick-cmd-body">
        {state?.host.isBastion ? (
          <InlineNotice tone="info">
            该机器走堡垒机连接，可执行单条命令；如需交互式会话请前往「机器管理」命令工作台。
          </InlineNotice>
        ) : null}
        {blockedReason ? <InlineNotice tone="warning">{blockedReason}</InlineNotice> : null}
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}

        <div className="quick-cmd-templates" aria-label="快捷命令">
          <span className="quick-cmd-section-label">
            {state?.host.readOnly ? '只读查询' : state?.templates?.length ? '常用模板' : '快捷查询'}
          </span>
          <div className="quick-cmd-chips">
            {templates.map(item => (
              <Button
                key={`${item.name}:${item.command}`}
                size="xs"
                variant="secondary"
                disabled={loading || running || !state || Boolean(blockedReason)}
                title={item.command}
                onClick={() => setCommand(item.command)}
              >
                {item.name}
              </Button>
            ))}
          </div>
        </div>

        <Textarea
          aria-label="要执行的 SSH 命令"
          placeholder="输入命令，Enter 执行，Shift+Enter 换行（例如 uptime）"
          rows={3}
          spellCheck={false}
          disabled={loading || running || !state || Boolean(blockedReason)}
          value={command}
          onChange={event => setCommand(event.currentTarget.value)}
          onKeyDown={handleKeyDown}
        />

        <div className="quick-cmd-history" aria-label="执行结果">
          {jobs.length === 0 ? (
            <p className="quick-cmd-empty">执行后的输出会显示在这里，同时自动记录到机器管理执行历史。</p>
          ) : (
            jobs.map(job => {
              const meta = STATUS_LABELS[job.status];
              const combined = [job.stdout, job.stderr].filter(Boolean).join('\n');
              return (
                <article className="quick-cmd-job" key={job.id}>
                  <header className="quick-cmd-job-head">
                    <StatusLabel tone={meta.tone}>{meta.label}</StatusLabel>
                    <code title={job.command}>{job.command}</code>
                    {job.exitCode != null ? <span className="quick-cmd-meta">退出码 {job.exitCode}</span> : null}
                    <time>{formatTimestamp(job.startedAt, 'clock')}</time>
                    {combined ? <CopyButton text={combined} label="复制" size="xs" /> : null}
                  </header>
                  {job.stdout ? <pre className="quick-cmd-output">{job.stdout}</pre> : null}
                  {job.stderr ? <pre className="quick-cmd-output is-error">{job.stderr}</pre> : null}
                  {!job.stdout && !job.stderr && job.status === 'success' ? (
                    <p className="quick-cmd-empty">命令已完成，无标准输出。</p>
                  ) : null}
                </article>
              );
            })
          )}
        </div>
      </div>
    </DialogShell>
  );
}
