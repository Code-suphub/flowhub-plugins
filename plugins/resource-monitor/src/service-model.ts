import type {Api,BackgroundService,GroupDetail,Identity,Process,ServicePlan} from './types';
import {errorText} from './errors';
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

const homebrewServices = [
  {formula:/^mysql(?:@8\.[04])?$/, executable:/^bin\/mysqld(?:_safe)?$/},
  {formula:/^postgresql(?:@[1-9]\d?)?$/, executable:/^bin\/postgres$/},
  {formula:/^redis$/, executable:/^bin\/redis-server$/},
  {formula:/^memcached$/, executable:/^bin\/memcached$/},
  {formula:/^nginx$/, executable:/^bin\/nginx$/},
  {formula:/^rabbitmq$/, executable:/^sbin\/rabbitmq-server$/},
  {formula:/^meilisearch$/, executable:/^bin\/meilisearch$/},
  {formula:/^ollama$/, executable:/^(?:bin|libexec)\/ollama$/},
];

function isHomebrewService(service:BackgroundService) {
  if (service.appPath!==null) return false;
  const program=service.program.match(/^\/(?:opt\/homebrew|usr\/local)\/(?:(?:opt\/([^/]+))|(?:Cellar\/([^/]+)\/[0-9][\w.+-]*))\/(.+)$/);
  if (!program) return false;
  const formula=program[1]??program[2];
  return service.label===`homebrew.mxcl.${formula}` &&
    homebrewServices.some(entry=>entry.formula.test(formula)&&entry.executable.test(program[3]));
}

const applicationServices = [
  {label:'com.mailspring.mailspring', appPath:'/Applications/Mailspring.app', executable:'Contents/MacOS/Mailspring'},
  {label:'netdisk_service', appPath:'/Applications/BaiduNetdisk_mac.app', executable:'Contents/Frameworks/netdisk_service'},
];

function isApplicationService(service:BackgroundService) {
  if (service.identity && service.identity.executable!==service.program) return false;
  if (service.label==='com.valvesoftware.steamclean' && service.appPath===null) {
    const home=service.plistPath.match(/^(\/Users\/[^/]+)\/Library\/LaunchAgents\/com\.valvesoftware\.steamclean\.plist$/)?.[1];
    return !!home&&service.program===`${home}/Library/Application Support/Steam/SteamApps/steamclean`;
  }
  return applicationServices.some(entry=>service.label===entry.label&&service.appPath===entry.appPath&&
    service.program===`${entry.appPath}/${entry.executable}`);
}

function isStoppableUserService(service:BackgroundService) {
  return service.userOwned===true && /^gui\/\d+$/.test(service.domain) &&
    service.loaded && !service.paused && service.canStop &&
    (!service.identity || service.domain===`gui/${service.identity.uid}`);
}

// Standard app and infrastructure launches cannot qualify as local projects merely by using Node.
const securityPurpose=/(?:auth|cert|credential|endpoint|firewall|guard|monitor|network|policy|protect|proxy|remote|security|tunnel|trust|vpn|watermark)/i;

function localProjectHome(service:BackgroundService) {
  if (!isStoppableUserService(service) || service.appPath!==null ||
      !/^(?:com\.)?local\.[a-z0-9._-]+$/i.test(service.label) || securityPurpose.test(service.label) ||
      !service.identity || service.program!==service.identity.executable ||
      !/^\/(?:opt\/homebrew|usr\/local)\/(?:Cellar\/node(?:@\d+)?\/[0-9][\w.+-]*|opt\/node(?:@\d+)?)\/bin\/node$/.test(service.program)) return undefined;
  const home=service.plistPath.match(/^(\/Users\/[^/]+)\/Library\/LaunchAgents\/([^/]+)\.plist$/);
  return home?.[2]===service.label?home[1]:undefined;
}

function isLocalProjectService(service:BackgroundService,process?:Process) {
  const home=localProjectHome(service);
  if (!home || !process || process.protected || !sameServiceProcess(service,process)) return false;
  const project=process.runtimeProject;
  const entry=project?.entry;
  return !!project && !!entry && project.root.startsWith(`${home}/`) && entry.startsWith(`${project.root}/`) &&
    !securityPurpose.test(`${project.name}/${entry.slice(home.length+1)}`);
}

/** 只读取自管本地项目候选 PID 的运行来源，登记身份仍须在确认时复核。 */
export async function readLocalServiceProjects(api:Api,services:BackgroundService[]) {
  const contextPids=services.flatMap(service=>localProjectHome(service)&&service.identity?[service.identity.pid]:[]);
  if (!contextPids.length) return new Map<number,Process>();
  const detail=await api.invoke<GroupDetail>('group_detail',{groupId:'background-service-projects',includeGroup:false,contextPids});
  return new Map(detail.contextProcesses.map(process=>[process.pid,process]));
}

/** 普通服务可以通过已有类别或当前用户项目的入口证据进入一键暂停。 */
export function canBatchPause(service:BackgroundService,project?:Process) {
  return isStoppableUserService(service) &&
    (isHomebrewService(service)||isApplicationService(service)||isLocalProjectService(service,project));
}

export type BatchPauseResult={paused:number;failures:string[];unchecked:number};

/** 确认后逐项取得一次性令牌，沿用单服务操作的原生校验。 */
export async function pauseReviewedServices(api:Api,services:BackgroundService[]):Promise<BatchPauseResult> {
  const result:BatchPauseResult={paused:0,failures:[],unchecked:0};
  const projects=await readLocalServiceProjects(api,services).catch(()=>new Map<number,Process>());
  for (const [index,service] of services.entries()) {
    let plan:ServicePlan;
    try {
      const project=service.identity?projects.get(service.identity.pid):undefined;
      if (!canBatchPause(service,project)) throw new Error('服务用途或运行身份无法核对，请刷新。');
      plan=await api.invoke<ServicePlan>('service_preview',{id:service.id,action:'stop'});
      const current=plan.service;
      if (plan.action!=='stop' || !canBatchPause(current,project) ||
          (['id','label','domain','plistPath','program'] as const).some(key=>service[key]!==current[key]) ||
          (service.identity ? !sameServiceProcess(current,service.identity) : current.identity!==null)) {
        throw new Error('登记或运行实例已变化，请刷新后重新确认。');
      }
    } catch (reason) {
      result.failures.push(`${service.name} · ${errorText(reason)}`);
      continue;
    }
    try {
      const response=await api.invoke<{ok:boolean}>('service_confirm',{token:plan.token,confirmed:true});
      if (response.ok!==true) throw new Error('暂停结果尚未确认。');
      result.paused++;
    } catch (reason) {
      result.failures.push(`${service.name} · ${errorText(reason)}`);
      result.unchecked=services.length-index-1;
      break;
    }
  }
  return result;
}
