import {SearchInput as SharedSearchInput,type SearchInputProps as SharedSearchInputProps} from '@flowhub/plugin-common/react';

/** 资源面板将 className 用于布局，输入与清除交互由插件公共控件处理。 */
export type SearchInputProps=Omit<SharedSearchInputProps,'containerClassName'>&{ref?:{current:HTMLInputElement|null};onClear:()=>void};

export function SearchInput({className,...props}:SearchInputProps){
  return <SharedSearchInput {...props} containerClassName={className?`search-field ${className}`:'search-field'}/>;
}
