import { forwardRef, type ReactNode, type Ref } from "react";
import { SearchToolbar, type SearchToolbarProps } from "./SearchToolbar";
import { Select, type SelectProps } from "./Select";
import { RefreshButton, type RefreshButtonProps } from "./RefreshButton";
import { cx } from "./cx";
import "./filter-bar.css";

export interface FilterBarProps extends SearchToolbarProps {
  filter?: SelectProps;
  refresh?: RefreshButtonProps & { ref?: Ref<HTMLButtonElement> };
  actions?: ReactNode;
}

/** Search, scope/category controls, optional select, refresh and trailing actions. */
export const FilterBar = /* @__PURE__ */ forwardRef<HTMLInputElement, FilterBarProps>(function FilterBar(
  { className, search, children, filter, refresh, actions, ...props }, ref,
) {
  const field = search?.wrapperClassName ? search : search && { ...search, containerClassName: cx("fh-filter-search", search.containerClassName) };
  return <SearchToolbar {...props} ref={ref} search={field}
    className={cx("fh-filter-bar", filter && "fh-filter-bar--select", !!actions && "fh-filter-bar--actions", className)}>
    {children}
    {filter && <Select {...filter} className={cx("fh-filter-select", filter.className)} />}
    {refresh && <RefreshButton {...refresh} />}
    {actions}
  </SearchToolbar>;
});
