import { type ComponentPropsWithoutRef, type Key, type ReactNode } from "react";

import { cx } from "./cx";

export interface DataTableColumn<Row> {
  key: string;
  header: ReactNode;
  accessor?: keyof Row;
  render?: (row: Row, rowIndex: number) => ReactNode;
  className?: string;
  headerClassName?: string;
}

export interface DataTableProps<Row> {
  columns: DataTableColumn<Row>[];
  rows: Row[];
  getRowKey: (row: Row, rowIndex: number) => Key;
  emptyState?: ReactNode;
  caption?: ReactNode;
  className?: string;
  tableClassName?: string;
}

/** Native table for custom column groups and multi-line cells. Scroll only inside the frame. */
export function TableFrame({ className, wrapperClassName, ...props }:
  ComponentPropsWithoutRef<"table"> & { wrapperClassName?: string }) {
  return <div className={cx("fh-table-wrap min-w-0 max-w-full overflow-x-auto", wrapperClassName)}>
    <table {...props} className={cx("fh-table w-full border-collapse text-left", className)} />
  </div>;
}

function toReactNode(value: unknown): ReactNode {
  if (value === null || value === undefined || typeof value === "boolean") return null;
  if (typeof value === "string" || typeof value === "number") return value;
  return value as ReactNode;
}

/** 表格按内容决定最小宽度，也可通过 tableClassName 指定。 */
export function DataTable<Row>({
  columns,
  rows,
  getRowKey,
  emptyState = "暂无数据",
  caption,
  className,
  tableClassName,
}: DataTableProps<Row>) {
  return (
    <TableFrame
      wrapperClassName={cx(
        "rounded-[12px] border border-[var(--fh-border,#294336)] bg-[var(--fh-canvas,#0b1711)]",
        className,
      )}
      className={cx("text-sm text-[var(--fh-text,#c8d7ce)]", tableClassName)}
    >
      {caption ? <caption className="sr-only">{caption}</caption> : null}
      <thead className="border-b border-[var(--fh-border,#294336)] bg-[var(--fh-surface,#101f17)]">
        <tr>
          {columns.map((column) => (
            <th
              key={column.key}
              scope="col"
              className={cx(
                "px-4 py-3 text-xs font-semibold text-[var(--fh-muted,#89a092)]",
                column.headerClassName,
              )}
            >
              {column.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-[var(--fh-surface-soft,#22392d)]">
        {rows.length ? (
          rows.map((row, rowIndex) => (
            <tr
              key={getRowKey(row, rowIndex)}
              className="transition-colors hover:bg-[var(--fh-surface,#102118)] motion-reduce:transition-none"
            >
              {columns.map((column) => {
                const content = column.render
                  ? column.render(row, rowIndex)
                  : column.accessor
                    ? toReactNode(row[column.accessor])
                    : null;

                return (
                  <td
                    key={column.key}
                    className={cx("px-4 py-3 align-middle", column.className)}
                  >
                    {content}
                  </td>
                );
              })}
            </tr>
          ))
        ) : (
          <tr>
            <td
              colSpan={Math.max(1, columns.length)}
              className="fh-table__empty px-6 py-12 text-center text-sm text-[var(--fh-muted,#71877a)]"
            >
              {emptyState}
            </td>
          </tr>
        )}
      </tbody>
    </TableFrame>
  );
}
