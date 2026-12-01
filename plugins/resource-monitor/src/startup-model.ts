import type {StartupRow} from './types';

/** 自启动状态筛选，尚未核实的状态只在「全部」中显示。 */
export type StartupFilter='all'|'enabled'|'disabled';

/** 按名称、登记 ID 和启用状态筛选已限定范围的自启动项。 */
export function filterStartupRows(rows:StartupRow[],query:string,status:StartupFilter) {
  const needle=query.trim().toLocaleLowerCase();
  return rows.filter(row=>(status==='all'||row.state===status)&&
    [row.name,row.id].some(value=>value.toLocaleLowerCase().includes(needle)));
}
