import type {BackgroundService,Identity} from './types';
/** 应用路径或已核实服务 ID 限定的管理范围。 */
export type ServiceScope={appPath?:string;ids?:string[];name?:string};
/** 核对登记服务与当前进程是否为同一个运行实例。 */
export const sameServiceProcess=(service:BackgroundService,process:Identity)=>!!service.loaded&&!!service.identity&&(['pid','uid','started','executable'] as const).every(key=>service.identity![key]===process[key]);
/** 将后端的启动条件转换为操作提示。 */
export const restartLabel=(service:BackgroundService)=>({always:'会自动重启','abnormal-exit':'强制结束后重启','successful-exit':'正常退出后重启',conditional:'按条件重启',demand:'可能按需启动',login:'登录或开机启动'} as Record<string,string>)[service.restart]??'启动条件未确认';
/** 仅以应用路径或已登记的服务 ID 匹配范围。 */
export const serviceInScope=(service:BackgroundService,scope?:ServiceScope)=>!scope||!!scope.appPath&&service.appPath===scope.appPath||!!scope.ids?.includes(service.id);

/** 后台服务状态筛选，已暂停优先于进程是否仍可见。 */
export type ServiceFilter='all'|'running'|'paused'|'idle';

/** 统一卡片与筛选器的服务状态判定。 */
export function serviceStatus(service:BackgroundService):Exclude<ServiceFilter,'all'> {
  return service.paused?'paused':service.identity?'running':'idle';
}

/** 在已限定的服务范围内，按状态和名称、PID、路径等登记信息筛选。 */
export function filterServices(services:BackgroundService[],query:string,status:ServiceFilter) {
  const needle=query.trim().toLocaleLowerCase();
  return services.filter(service=>
    (status==='all'||serviceStatus(service)===status)&&
    (!needle||[service.name,service.label,service.program,service.domain,service.identity?.pid?.toString()]
      .some(value=>value?.toLocaleLowerCase().includes(needle))));
}
