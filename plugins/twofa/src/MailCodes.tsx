import {useEffect,useRef,useState,type FormEvent} from 'react';
import { useDraftClose, pollWhileVisible, LoadFeedback, DetailActions, InlineNotice, formatTimestamp, Button, ConfirmDialog, DialogActions, DialogShell,EmptyState,Field,HelpPopover,Input,Select} from '@flowhub/plugin-common/react';
import type {MailAccount,MailProvider,MailStatus,TwofaApi} from './api';
import {CodeCopyButton} from './CodeCopyButton';

const providers=[{value:'netease',label:'163 邮箱'},{value:'qq',label:'QQ 邮箱'}] satisfies Array<{value:MailProvider;label:string}>;
const providerSuffix:Record<MailProvider,string>={netease:'@163.com',qq:'@qq.com'};
const statusLabels:Record<MailAccount['status'],string>={
  connecting:'连接中',live:'实时接收',polling:'定时检查',offline:'连接中断，正在重试',authorization:'需要更新授权码',
};
const message=(error:unknown)=>error instanceof Error?error.message:'操作失败，请重试';

function MailEditor({api,account,onClose,onSaved}:{api:TwofaApi;account?:MailAccount;onClose():void;onSaved():void}) {
  const [provider,setProvider]=useState<MailProvider>(account?.provider??'netease');
  const [address,setAddress]=useState(account?.address??'');
  const [authorizationCode,setAuthorizationCode]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const input=useRef<HTMLInputElement>(null);
  const suffix=providerSuffix[provider];
  const showSuffix=!address.includes('@');
  function changeProvider(value:string) {
    const current=address.trim();
    if(current.toLowerCase().endsWith(suffix))setAddress(current.slice(0,-suffix.length));
    setProvider(value==='qq'?'qq':'netease');
  }
  async function save(event:FormEvent) {
    event.preventDefault();
    if(busy)return;
    const entered=address.trim();
    if(!entered){setError('请输入邮箱用户名');input.current?.focus();return;}
    const fullAddress=entered.includes('@')?entered:entered+suffix;
    if(!fullAddress.toLowerCase().endsWith(suffix)){
      setError(`当前选择的邮箱需要使用 ${suffix} 地址`);
      input.current?.focus();
      return;
    }
    setBusy(true);setError('');
    try{
      await api.addMail({provider,address:fullAddress,authorizationCode});
      setAuthorizationCode('');onSaved();
    }catch(error){setError(message(error));}
    finally{setBusy(false);}
  }
  const draft=useDraftClose({busy,close:onClose,dirty:!!authorizationCode ||
    provider!==(account?.provider??'netease') || address!==(account?.address??'')});
  return <DialogShell closeDisabled={busy} open onOpenChange={open=>{if(!open)draft.requestClose();}}
    title={account?'更新邮箱授权':'连接邮箱'}
    initialFocusRef={input} className="twofa-dialog" contentClassName="twofa-dialog-content"
    footer={<DialogActions busy={busy} form="mail-form" onCancel={draft.requestClose} confirmLabel="连接" busyLabel="保存中…"/>}>
    {draft.confirmation}
    <form id="mail-form" onSubmit={save} className="grid gap-4">
      <Field label="邮箱服务" htmlFor="mail-provider"><Select id="mail-provider" options={providers}
        value={provider} onChange={changeProvider} disabled={busy||!!account}/></Field>
      <Field label="邮箱地址" htmlFor="mail-address">
        <div className="mail-address-field">
          <Input id="mail-address" ref={account?undefined:input} type="text" inputMode="email" autoComplete="username"
            spellCheck={false} required maxLength={254} value={address} onChange={event=>setAddress(event.target.value)}
            disabled={busy||!!account} placeholder="输入邮箱用户名"
            className={showSuffix?'mail-address-with-suffix':undefined} aria-describedby={showSuffix?'mail-address-suffix':undefined}/>
          {showSuffix?<span id="mail-address-suffix" className="mail-address-suffix">{suffix}</span>:null}
        </div>
      </Field>
      <Field label="客户端授权码" helpLabel="授权码说明" help="先在邮箱设置中开启 IMAP，再生成客户端授权码。授权码由 FlowHub 主程序保存在本机，不会传给插件进程。" htmlFor="mail-secret">
        <Input id="mail-secret" ref={account?input:undefined} type="password" autoComplete="new-password" spellCheck={false} required maxLength={128}
          value={authorizationCode} onChange={event=>setAuthorizationCode(event.target.value)} disabled={busy}/>
      </Field>
      {error?<p className="error text-sm" role="alert">{error}</p>:null}
    </form>
  </DialogShell>;
}

export function MailCodes({api}:{api:TwofaApi}) {
  const [data,setData]=useState<MailStatus>();
  const [editor,setEditor]=useState<{account?:MailAccount}>();
  const [remove,setRemove]=useState<MailAccount>();
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const [loadError,setLoadError]=useState('');
  const [reading,setReading]=useState(true);
  const [revision,refresh]=useState(0);
  useEffect(()=>{
    let alive=true;
    async function tick(){
      setReading(true);
      try{const next=await api.mailStatus();if(alive){setData(next);setLoadError('');}}
      catch(error){if(alive)setLoadError(message(error));}
      finally{if(alive)setReading(false);}
    }
    const stop=pollWhileVisible(2000,tick);
    return()=>{alive=false;stop();};
  },[api,revision]);

  async function disconnect() {
    if(!remove||busy)return;
    setBusy(true);setError('');
    try{await api.removeMail(remove);setRemove(undefined);refresh(value=>value+1);}
    catch(error){setError(message(error));}
    finally{setBusy(false);}
  }

  return <>
    <div className="twofa-toolbar">
      <span className="muted text-xs">{data?.accounts.length??0} 个邮箱</span>
      <HelpPopover label="邮件验证码说明">后台检查已连接的收件箱。近期验证码可在 FlowHub 启动器的验证码分类中按回车粘贴。{data?.credentialStorage==='local-file'?'授权码保存在仅当前系统用户可读写的独立凭据文件，更新或重启无需系统授权；其他拥有当前用户权限的软件仍可能读取。':''}</HelpPopover>
      <div className="twofa-toolbar-actions"><Button size="xs" variant="primary" disabled={api.preview} onClick={()=>setEditor({})}>＋ 连接邮箱</Button></div>
    </div>
    {api.preview?<p className="twofa-preview" role="status">只读预览 · 请在 FlowHub 中连接邮箱</p>:null}
    {data?.accounts.some(account=>account.credentialsMissing)?<InlineNotice tone="warning" className="mb-3">邮箱地址已保留。请点“更新授权”，补填一次客户端授权码；之后会自动收件。</InlineNotice>:null}
    <LoadFeedback initialLabel="正在读取邮箱连接…" hasData={!!data} className="mb-3"
      error={loadError} loading={reading} retryLabel="重试读取邮箱"
      retry={()=>refresh(value=>value+1)}/>
    {data?.accounts.length?<ul className="mail-list" aria-label="已连接邮箱">
      {data.accounts.map(account=><li className="mail-row" key={account.address}>
        <div className="mail-label"><strong>{account.address}</strong><span className="muted">{account.credentialsMissing?'请补填客户端授权码':statusLabels[account.status]}</span></div>
        <DetailActions label="邮箱操作" className="mail-actions"><Button size="xs" onClick={()=>setEditor({account})}>更新授权</Button><Button size="xs" variant="danger" onClick={()=>{setRemove(account);setError('');}}>断开</Button></DetailActions>
      </li>)}
    </ul>:null}
    {data?.codes.length?<ul className="mail-list mt-4" aria-label="最近收到的验证码">
      {data.codes.map(code=><li className="mail-row" key={code.id}>
        <div className="mail-label"><strong>{code.title}</strong><span className="muted">{code.issuer} · {formatTimestamp(code.receivedAt)}</span></div>
        <CodeCopyButton label={`复制 ${code.title} 的验证码`} caption="复制验证码"
          copy={()=>api.copyMail(code.id)} onFailure={()=>refresh(value=>value+1)}/>
      </li>)}
    </ul>:data?<EmptyState size="compact" className="twofa-empty" title={data.accounts.length?'暂无近期验证码':'连接邮箱后接收验证码'}/>:null}
    {editor?<MailEditor api={api} account={editor.account} onClose={()=>setEditor(undefined)} onSaved={()=>{setEditor(undefined);refresh(value=>value+1);}}/>:null}
    <ConfirmDialog open={!!remove} title="断开邮箱" className="twofa-dialog" busy={busy} danger
      confirmLabel="断开邮箱" busyLabel="断开中…" onDismiss={()=>setRemove(undefined)} onConfirm={()=>void disconnect()}>
      <p className="break-words text-sm">停止接收「{remove?.address}」的验证码，并删除本机保存的授权码。</p>
      {error?<p className="error mt-3 text-sm" role="alert">{error}</p>:null}
    </ConfirmDialog>
  </>;
}
