import {useRef} from 'react';
import {Button,Input,type InputProps} from '@flowhub/plugin-common/react';

/** className 控制外层布局，其余原生属性透传给输入框。 */
export type SearchInputProps=InputProps&{onClear:()=>void};

/** 为公共输入框添加清除操作，并在清除后将焦点还给输入框。 */
export function SearchInput({className,onClear,value,disabled,...props}:SearchInputProps){
  const input=useRef<HTMLInputElement>(null);
  const canClear=!disabled&&value!=null&&String(value).length>0;

  function clear(){
    // 由调用方更新受控值，按钮消失前把焦点移回输入框。
    onClear();
    input.current?.focus();
  }

  return <span className={className?`search-field ${className}`:'search-field'}>
    <Input {...props} ref={input} value={value} disabled={disabled}/>
    {canClear?<Button type="button" size="sm" variant="ghost" className="search-clear"
      aria-label="清除搜索" onClick={clear}>×</Button>:null}
  </span>;
}
