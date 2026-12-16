import { forwardRef, type ReactNode } from "react";
import { SearchInput, type SearchInputProps } from "./SearchInput";
import { Toolbar } from "./Toolbar";

export interface SearchToolbarProps {
  label: string;
  className?: string;
  query: string;
  onQueryChange: (query: string) => void;
  search: (Pick<SearchInputProps, "containerClassName" | "className" | "placeholder" | "type" | "searchShortcut"> & {
    label: string;
    wrapperClassName?: string;
    icon?: ReactNode;
    shortcut?: string;
  }) | null;
  children?: ReactNode;
}

/** 清空搜索保留筛选条件。传 null 可在固定范围下只显示筛选和操作。 */
export const SearchToolbar = forwardRef<HTMLInputElement, SearchToolbarProps>(function SearchToolbar(
  { label, className, query, onQueryChange, search, children }, ref,
) {
  const field = search && <SearchInput searchShortcut={search.searchShortcut} ref={ref} aria-label={search.label} placeholder={search.placeholder}
    className={search.className} type={search.type} containerClassName={search.containerClassName}
    value={query} onChange={event => onQueryChange(event.currentTarget.value)} onClear={() => onQueryChange("")} />;
  return <Toolbar label={label} className={className} appearance="plain">
    {search && (search.wrapperClassName || search.icon || search.shortcut
      ? <div className={search.wrapperClassName}>{search.icon}{field}{!query && search.shortcut && <kbd>{search.shortcut}</kbd>}</div>
      : field)}
    {children}
  </Toolbar>;
});
