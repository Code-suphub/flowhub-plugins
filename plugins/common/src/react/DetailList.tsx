import type { ComponentPropsWithoutRef } from "react";
import { cx } from "./cx";
import "./detail-list.css";

export interface DetailListProps extends ComponentPropsWithoutRef<"dl"> {
  /** rows takes dt/dd pairs. In columns, wrap each pair in a div. */
  layout?: "rows" | "columns";
}

export function DetailList({ layout = "rows", className, ...props }: DetailListProps) {
  return <dl {...props} className={cx("fh-detail-list", className)} data-layout={layout} />;
}
