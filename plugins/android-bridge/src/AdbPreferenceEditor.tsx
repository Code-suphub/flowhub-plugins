import {useId,useRef,useState,type KeyboardEvent} from 'react';
import {isComposingKey,Button,Input,NumberInput} from '@flowhub/plugin-common/react';

type Props = {
  kind: 'alias' | 'threshold';
  saved: string;
  disabled?: boolean;
  sharedAlias?: string | null;
  save: (value: string) => Promise<void>;
  onCancel?: () => void;
  onSaved?: () => void;
};

export function AdbPreferenceEditor({kind,saved,disabled,sharedAlias,save,onCancel,onSaved}:Props) {
  const id=useId();
  const [draft,setDraft]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [failed,setFailed]=useState(false);
  const alias=kind==='alias';
  const value=draft??saved;

  async function submit() {
    const next=value.trim();
    if(disabled||busy||next===saved)return;
    if(!alias&&(!/^\d{1,3}$/.test(next)||Number(next)>100)){
      setFailed(true);
      setMessage('请输入 0 到 100 的整数');
      return;
    }
    setBusy(true);
    setFailed(false);
    setMessage('');
    try {
      await save(next);
      setDraft(null);
      setMessage('已保存');
      onSaved?.();
    } catch(error) {
      setFailed(true);
      setMessage(error instanceof Error?error.message:'保存失败，请重试');
    } finally {
      setBusy(false);
    }
  }

  function change(next:string) {
    setDraft(next);
    setMessage('');
  }
  function onInputKeyDown(event:KeyboardEvent<HTMLInputElement>) {
    if(event.key==='Enter'&&!isComposingKey(event.nativeEvent)&&!event.repeat){
      event.preventDefault();
      void submit();
    }
  }
  const inputProps={
    id,disabled:disabled||busy,value,'aria-describedby':id+'-help',
    onChange:(event:React.ChangeEvent<HTMLInputElement>)=>change(event.target.value),
    onKeyDown:onInputKeyDown
  };

  // The host's opaque iframe disallows native form submission.
  return <div className={onCancel?"dc-adb-preference dc-inline-alias-editor":"dc-adb-preference"}>
    <label htmlFor={id}>{alias?'设备别名':'低电量阈值（%）'}</label>
    <div className="dc-adb-preference-controls">
      {alias?<Input {...inputProps} className="dc-input" type="text" maxLength={40} autoFocus={Boolean(onCancel)}/>
        :<NumberInput {...inputProps} data-number-control="true" containerClassName="dc-adb-threshold"
          min={0} max={100} step={1} onValueChange={change}/>}
      <Button className="dc-button" disabled={disabled||busy||value.trim()===saved} onClick={()=>void submit()}>
        {busy?'保存中…':'保存'}
      </Button>
      {onCancel?<Button variant="ghost" className="dc-button" disabled={busy} onClick={onCancel}>取消</Button>:null}
    </div>
    <p id={id+'-help'}>{alias
      ?sharedAlias?`留空时使用 Toolkit 别名「${sharedAlias}」。`:'留空可恢复原名。'
      :'低于此值时标红，填 0 关闭提醒。'}</p>
    {message?<p className={failed?'dc-adb-save-error':''} role={failed?'alert':'status'}>{message}</p>:null}
  </div>;
}

export function AdbAliasRow({saved,disabled,sharedAlias,save}: Omit<Props,'kind'|'onCancel'|'onSaved'>) {
  const [editing,setEditing]=useState(false);
  const [notice,setNotice]=useState('');
  const editRef=useRef<HTMLButtonElement>(null);
  function closeEditor() {
    setEditing(false);
    requestAnimationFrame(()=>editRef.current?.focus());
  }
  return <>
    {editing?<AdbPreferenceEditor kind="alias" saved={saved} disabled={disabled} sharedAlias={sharedAlias}
      save={save} onCancel={closeEditor} onSaved={()=>{setNotice('设备别名已保存');closeEditor();}}/>
    :<div className="dc-alias-row">
      <span className="dc-alias-label">设备别名</span>
      <span className="dc-alias-value">{saved||sharedAlias||'未设置'}</span>
      {!saved&&sharedAlias?<small>Toolkit</small>:null}
      <Button ref={editRef} variant="ghost" className="dc-button" disabled={disabled} aria-label="编辑设备别名"
        onClick={()=>{setNotice('');setEditing(true);}}>编辑</Button>
    </div>}
    <span className="sr-only" role="status">{notice}</span>
  </>;
}
