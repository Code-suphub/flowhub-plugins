import {useCallback, useRef, useState, type FormEvent} from "react";
import { PageHeader, useExclusiveAction, RefreshButton, useNotice, NoticeBanner, NoMatches, useQueryRead, useInputGuard, LoadFeedback, ListAction, InlineNotice, Button, DialogActions, DialogShell, EmptyState, Field, HelpPopover, Input, SearchInput, Textarea} from "@flowhub/plugin-common/react";
import type {AuthorizeParams, Connector, Conversation, Message, SocialHubApi} from "./api";

const errorMessage = (error: unknown) => error instanceof Error ? error.message : "操作失败，请重试";


function ConnectorStatus({connectors, onAuthorize}: {connectors: Connector[]; onAuthorize(): void}) {
  return <section className="social-hub__connector-strip fh-glass-panel" aria-labelledby="connector-heading">
    <div className="social-hub__section-heading">
      <h2 id="connector-heading">平台状态</h2>
      <HelpPopover label="连接器说明">闲鱼支持通知与跳转。抖音可在此生成官方 OAuth 链接。</HelpPopover>
    </div>
    <div className="social-hub__connector-grid">
      {connectors.map(connector => <div className="social-hub__connector fh-glass-inset" key={connector.id}>
        <div className="social-hub__connector-mark" aria-hidden="true">{connector.name.slice(0, 1)}</div>
        <strong>{connector.name}</strong>
        {connector.id === "douyin" ? <Button size="sm" className="ml-auto" onClick={onAuthorize}>配置</Button> : null}
      </div>)}
    </div>
  </section>;
}

function ConversationList({items, selectedId, onSelect}: {items: Conversation[]; selectedId: string | null; onSelect(id: string): void}) {
  return <div className="social-hub__conversation-list" aria-label="会话列表">
    {items.length ? items.map(conversation => <ListAction appearance="row"
      className="social-hub__conversation"
      key={conversation.id}
      aria-pressed={selectedId === conversation.id}
      onClick={() => onSelect(conversation.id)}
    >
      <span className="social-hub__conversation-topline">
        <strong>{conversation.contact}</strong>
        {conversation.unread ? <span className="social-hub__unread" aria-label={`${conversation.unread} 条未读`}>{conversation.unread}</span> : null}
      </span>
      <span className="social-hub__conversation-title">{conversation.platformName} · {conversation.title}</span>
      <span className="social-hub__conversation-preview">{conversation.preview}</span>
    </ListAction>) : <EmptyState size="compact" title="暂无匹配会话" description="可以换一个联系人或内容关键词。"/>}
  </div>;
}

function MessageThread({messages}: {messages: Message[]}) {
  if (!messages.length) return <p className="social-hub__muted social-hub__thread-empty">暂无消息</p>;
  return <div className="social-hub__thread" aria-live="polite">
    {messages.map(message => <article className={`social-hub__message ${message.direction === "out" ? "is-out" : ""}`} key={message.id}>
      <span className="social-hub__message-author">{message.author}</span>
      <p>{message.text}</p>
    </article>)}
  </div>;
}

function AuthorizeDialog({api, open, onClose, onNotice}: {api: SocialHubApi; open: boolean; onClose(): void; onNotice(text: string): void}) {
  const [clientKey, setClientKey] = useState("");
  const [redirectUri, setRedirectUri] = useState("");
  const [resultUrl, setResultUrl] = useState("");
  const {busy,run:authorize} = useExclusiveAction();
  const [error, setError] = useState("");
  const clientKeyRef = useRef<HTMLInputElement>(null);

  function close(): void {
    if (busy) return;
    setError("");
    setResultUrl("");
    onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const params: AuthorizeParams = {platform: "douyin", clientKey: clientKey.trim(), redirectUri: redirectUri.trim()};
    if (!params.clientKey || !params.redirectUri) {
      setError("请填写 Client Key 和回调地址");
      return;
    }
    await authorize(async () => {
      setError("");
      setResultUrl("");
      try {
        const result = await api.authorize(params);
        if (!result.ok || !result.url) {
          setError(result.reason || "未生成授权链接；连接器仍未授权");
          return;
        }
        setResultUrl(result.url);
        onNotice("已生成官方授权链接");
      } catch (error) {
        setError(errorMessage(error));
      }
    });
  }

  return <DialogShell closeDisabled={busy} open={open} onOpenChange={nextOpen => {if (!nextOpen) close();}}
    title="抖音官方 OAuth" description="只生成链接，不自动打开、不保存凭证，也不会在此页面完成授权。" initialFocusRef={clientKeyRef} className="social-hub__dialog" contentClassName="social-hub__dialog-shell"
    footer={<DialogActions busy={busy} form="social-oauth-form" onCancel={close} confirmLabel="生成官方链接" busyLabel="生成中…"/>}>
    <form id="social-oauth-form" className="grid gap-4" onSubmit={submit}>
      <Field label="Client Key" required helpLabel="Client Key 说明" help="仅作为授权请求参数传给本机后端，不写入浏览器存储。" htmlFor="social-client-key">
        <Input id="social-client-key" ref={clientKeyRef} autoComplete="off" value={clientKey} onChange={event => setClientKey(event.target.value)} disabled={busy}/>
      </Field>
      <Field label="回调地址" required helpLabel="回调地址说明" help="请填写你已在抖音开发者平台登记的 HTTPS 地址。" htmlFor="social-redirect-uri">
        <Input id="social-redirect-uri" type="url" inputMode="url" placeholder="https://example.com/callback" value={redirectUri} onChange={event => setRedirectUri(event.target.value)} disabled={busy}/>
      </Field>
      {resultUrl ? <div className="social-hub__oauth-result" role="status">
        <strong>官方链接已生成</strong>
        <span>请由你主动打开；生成链接不代表已授权。</span>
        <a href={resultUrl} target="_blank" rel="noopener noreferrer">在浏览器中打开 open.douyin.com</a>
      </div> : null}
      {api.preview ? <p className="social-hub__muted m-0 text-xs">浏览器预览为只读模拟，不会生成真实链接。</p> : null}
      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
    </form>
  </DialogShell>;
}

export function App({api}: {api: SocialHubApi}) {
  const composer = useInputGuard();
  const [selection, setSelectedId] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const feedback = useNotice("success");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sendErrors, setSendErrors] = useState<Record<string, string>>({});
  const {busy:sending,run:post} = useExclusiveAction();
  const [refreshKey, setRefreshKey] = useState(0);
  const [authorizeOpen, setAuthorizeOpen] = useState(false);
  const search = query.trim();
  const {data: connectors = [], loading: connectorsLoading, error: connectorError} = useQueryRead({
    read: useCallback(async () => (await api.listConnectors()).items, [api]),
    key: "connectors", revision: refreshKey,
  });
  const list = useQueryRead({
    read: useCallback(() => api.listConversations(search), [api, search]),
    query: search, key: search, keepPrevious: true, revision: refreshKey,
  });
  const {data: conversations = [], loading: conversationsLoading, error: loadError} = list;
  const selected = conversations.find(item => item.id === selection) ?? conversations[0];
  const selectedId = selected?.id;
  const draft = selectedId ? drafts[selectedId] ?? "" : "";
  const sendError = selectedId ? sendErrors[selectedId] ?? "" : "";
  const thread = useQueryRead({
    read: useCallback(async () => {
      const response = await api.listMessages(selectedId!);
      if (response.conversationId !== selectedId) throw Error("消息与当前会话不匹配");
      return response.items;
    }, [api, selectedId]),
    key: selectedId ?? "", enabled: !!selectedId, revision: refreshKey,
  });

  async function send(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!selected || sending) return;
    const conversationId = selected.id;
    const text = draft.trim();
    if (!text) {
      setSendErrors(current => ({...current, [conversationId]: "请输入回复内容"}));
      return;
    }
    await post(async () => {
      setSendErrors(current => ({...current, [conversationId]: ""}));
      try {
        const result = await api.send(conversationId, text);
        if (result.ok) {
          setDrafts(current => ({...current, [conversationId]: ""}));
          feedback.notify("消息已发送");
        } else {
          setSendErrors(current => ({...current, [conversationId]: result.reason || "连接器未授权，消息未发送；草稿已保留"}));
        }
      } catch (error) {
        setSendErrors(current => ({...current, [conversationId]: `${errorMessage(error)}；草稿已保留`}));
      }
    });
  }

  return <main className="social-hub fh-workspace">
    <PageHeader className="social-hub__header">
      <div className="min-w-0">
        <h1>社交聚合</h1>
      </div>
      <div className="social-hub__header-actions">
        <span className="social-hub__demo-pill"><span aria-hidden="true">●</span> 演示数据 · 未授权</span>
        <HelpPopover label="页面安全边界">页面不保存账号、Client Key、Token 或密钥。发送失败会保留回复草稿。</HelpPopover>
        <RefreshButton size="xs" onRefresh={() => setRefreshKey(value => value + 1)} loading={connectorsLoading}/>
      </div>
    </PageHeader>

    <NoticeBanner {...feedback} className="social-hub__notice"/>
    {connectorError ? <InlineNotice className="social-hub__error-banner" tone="error" action={<Button size="xs" onClick={() => setRefreshKey(value => value + 1)}>重试</Button>}>{connectorError}</InlineNotice> : null}
    <ConnectorStatus connectors={connectors} onAuthorize={() => setAuthorizeOpen(true)}/>

    <section className="social-hub__workspace" aria-label="社交会话工作台">
      <section className="social-hub__panel fh-glass-panel social-hub__inbox" aria-labelledby="conversation-heading">
        <div className="social-hub__section-heading">
          <h2 id="conversation-heading">会话 <span className="social-hub__count">{conversations.length}</span></h2>
          <HelpPopover label="会话列表说明">按联系人、平台和消息摘要过滤会话。</HelpPopover>
        </div>
        <SearchInput searchShortcut ref={searchRef} type="search" aria-label="搜索会话" placeholder="搜索联系人或内容" value={query}
          onChange={event => setQuery(event.target.value)} onClear={() => setQuery("")}/>
        <LoadFeedback loading={conversationsLoading} hasData={conversations.length>0} error={loadError}
          initialLabel="正在读取会话…" retryLabel="重试读取会话" retry={list.retry}/>
        {conversations.length > 0 || (!conversationsLoading && !loadError)
          ? !conversations.length && search ? <NoMatches title="暂无匹配会话" label="清空搜索" reset={()=>{setQuery("");searchRef.current?.focus();}}/>
          : <ConversationList items={conversations} selectedId={selectedId ?? null} onSelect={id => {setSelectedId(id); setSendErrors(current => ({...current, [id]: ""}));}}/>
          : null}
      </section>

      <section className="social-hub__panel fh-glass-panel social-hub__conversation-panel" aria-labelledby="thread-heading">
        {selected ? <>
          <div className="social-hub__thread-header">
            <div className="min-w-0"><h2 id="thread-heading">{selected.title}</h2><p className="social-hub__muted">{selected.platformName} · {selected.contact}</p></div>
          </div>
          <div className="social-hub__thread-body">
            <LoadFeedback loading={thread.loading} hasData={!!thread.data} error={thread.error}
              initialLabel="正在读取消息…" retryLabel="重试读取消息" retry={thread.retry}/>
            {thread.data && <MessageThread messages={thread.data}/>}
          </div>
          <form {...composer.bindings} className="social-hub__composer" onSubmit={send}>
            <Field label="回复草稿" htmlFor="social-reply">
              <Textarea id="social-reply" rows={3} value={draft} onChange={event => {
                const text = event.target.value;
                if (selectedId) setDrafts(current => ({...current, [selectedId]: text}));
                if (sendError && selectedId) setSendErrors(current => ({...current, [selectedId]: ""}));
              }} placeholder="输入回复" disabled={sending}/>
            </Field>
            <div className="social-hub__composer-actions"><Button variant="primary" type="submit" disabled={sending || !draft.trim()}>{sending ? "发送中…" : "发送"}</Button></div>
            {sendError ? <InlineNotice tone="error">{sendError}</InlineNotice> : null}
          </form>
        </> : <EmptyState id="thread-heading" title="选择一个会话"/>}
      </section>
    </section>
    <AuthorizeDialog api={api} open={authorizeOpen} onClose={() => setAuthorizeOpen(false)}
      onNotice={feedback.notify}/>
  </main>;
}
