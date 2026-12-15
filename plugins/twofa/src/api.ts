import {createTransport as connect} from '@flowhub/plugin-common/transport';
export interface OtpParameters {algorithm:'SHA1'|'SHA256'|'SHA512';digits:number;period:number}
export interface Account extends Partial<OtpParameters> { name: string; issuer?: string | null }
export interface ImportPreview extends OtpParameters {name:string;issuer:string|null}
export interface CodeResult { name: string; code: string; remaining: number;period?:number }
export interface SaveAccount extends Account { secret: string; previous?: string }
export type MailProvider = 'netease' | 'qq';
export interface MailAccount {provider:MailProvider;address:string;status:'connecting'|'live'|'polling'|'offline'|'authorization';credentialsMissing?:boolean}
export interface MailCode {id:string;title:string;issuer:string;receivedAt:number;expiresAt:number}
export interface MailStatus {accounts:MailAccount[];codes:MailCode[];credentialStorage?:'local-file'}
export interface TwofaApi {
  preview: boolean;
  list(): Promise<Account[]>;
  code(name: string): Promise<CodeResult>;
  save(account: SaveAccount): Promise<void>;
  previewImport(uri:string):Promise<ImportPreview>;
  captureScreen?():Promise<{image?:string;cancelled?:boolean}>;
  importAccount(uri:string,name:string):Promise<void>;
  remove(name: string): Promise<void>;
  mailStatus():Promise<MailStatus>;
  addMail(account:{provider:MailProvider;address:string;authorizationCode:string}):Promise<void>;
  removeMail(account:Pick<MailAccount,'provider'|'address'>):Promise<void>;
  copyMail(id:string):Promise<void>;
  dispose(): void;
}
export const demoImportUri='otpauth://totp/Example:demo%40example.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Example&algorithm=SHA256&digits=8&period=60';


export function createTransport(host: Window, timeoutMs = 125_000) {
  return connect(host, {timeout: timeoutMs});
}

export function createApi(host: Window): TwofaApi {
  if (host.parent === host) {
    const readonly = async () => { throw new Error('浏览器预览不保存或删除真实账户'); };
    return {
      preview: true,
      list: async () => [{name: '示例账户', issuer: '模拟数据'}],
      code: async name => ({name, code: '123456', remaining: 30 - Math.floor(Date.now() / 1000) % 30}),
      previewImport:async uri=>{if(uri!==demoImportUri)throw Error('浏览器预览仅解析示例链接，请在 FlowHub 中导入真实账户');return {name:'demo@example.com',issuer:'Example',algorithm:'SHA256',digits:8,period:60};},
      importAccount:readonly,save:readonly,remove:readonly,
      mailStatus:async()=>({accounts:[],codes:[]}),addMail:readonly,removeMail:readonly,copyMail:readonly,dispose() {}
    };
  }
  const transport = createTransport(host);
  return {
    preview: false,
    list: async () => (await transport.invoke<{accounts: Account[]}>('list')).accounts,
    code: name => transport.invoke('code', {name}),
    save: async payload => { await transport.invoke('save', payload); },
    previewImport:uri=>transport.invoke('preview_import',{uri}),
    captureScreen:()=>transport.invoke('capture_screen',{confirmed:true}),
    importAccount:async(uri,name)=>{await transport.invoke('import',{uri,name});},
    remove: async name => { await transport.invoke('remove', {name}); },
    mailStatus:()=>transport.invoke('mail_status'),
    addMail:async account=>{await transport.invoke('mail_add',account);},
    removeMail:async({provider,address})=>{await transport.invoke('mail_remove',{provider,address});},
    copyMail:async id=>{await transport.invoke('mail_copy',{id});},
    dispose: transport.dispose
  };
}
