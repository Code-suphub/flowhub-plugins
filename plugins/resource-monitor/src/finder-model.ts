import type {FinderExtension} from './types';

/** 应用入口仅按精确路径限定范围，全量入口可按名称、应用路径或 ID 搜索。 */
export function filterFinderExtensions(rows:FinderExtension[],query:string,appPath?:string) {
  if(appPath)return rows.filter(row=>row.appPath===appPath);
  const needle=query.trim().toLocaleLowerCase();
  return rows.filter(row=>[row.name,row.appPath,row.id].some(value=>value.toLocaleLowerCase().includes(needle)));
}
