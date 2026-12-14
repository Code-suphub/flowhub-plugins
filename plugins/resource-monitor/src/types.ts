export interface Identity {pid:number;started:number;executable:string;uid:number}
export interface BackgroundService {id:string;label:string;name:string;domain:string;plistPath:string;program:string;appPath:string|null;restart:string;restartHint:string;loaded:boolean;paused:boolean;identity:Identity|null;userOwned?:boolean;canStop:boolean;canResume:boolean;blockedReason:string}
export interface ServiceSnapshot {at:number;supported:boolean;services:BackgroundService[]}
export interface ServicePlan {token:string;expiresIn:number;action:'stop'|'resume';service:BackgroundService}
export type ToolIconKey = 'python'|'postgresql'|'mysql'|'tmux'|'redis'|'android';
export interface SystemAccounting {footprint:number|null;coalitionCount:number;shared:boolean}
export interface Process extends Identity {
  displayName?:string|null;
  launchExecutable?:string|null;
  terminalOwner?:Identity|null;
  instanceId?:string;
  responsible?:Identity|null;
  runtimeProject?:{name:string;root:string;entry:string|null;evidence:string}|null;
  ppid:number;name:string;memory:number|null;footprint:number|null;cpu:number|null;cwd:string;role:string;avd:string;exited?:boolean;moved?:boolean;
  protected:boolean;protection:string;parentName:string;groupId:string;attribution:string;
}
export interface Group {
  systemAccounting?:SystemAccounting|null;
  presentation?:Presentation|null;
  origin?:SourceOrigin|null;
  iconKey?:ToolIconKey|null;
  id:string;name:string;source:string;memory:number|null;footprint:number|null;footprintIncomplete:boolean;appPath:string|null;cpu:number|null;incomplete:boolean;
  system:boolean;processes:Process[];canTerminate:boolean;
  instances?:Instance[];
}
export interface SourceOrigin {name:string;appPath:string|null;evidence:string}
export interface Presentation {name:string|null;sources:SourceOrigin[];services?:Array<{name:string;label:string;evidence:string}>}
export interface Instance {id:string;root:Identity;count:number;memory:number|null;footprint:number|null;cpu:number|null;incomplete:boolean;footprintIncomplete:boolean;canTerminate:boolean;presentation?:Presentation|null}
export interface SystemInfo {totalMemory?:number|null;usedMemory?:number|null;cpuUsage?:number|null;swapUsed?:number|null;pressure?:string|null;startupDisk?:{totalBytes:number;availableBytes:number}|null}
export interface SnapshotState {at:number;revision?:number;sampling?:boolean;stale?:boolean;scriptRunningCount?:number;system:SystemInfo;error?:string|null;memoryMetric:'footprint';interval:number}
export interface ScriptNode extends Identity {name:string;appPath:string|null}
export interface ScriptRecord {id:string;process:ScriptNode;chain:ScriptNode[];responsible:ScriptNode|null;source:SourceOrigin|null;chainNote:string;firstSeen:number;lastSeen:number;running:boolean}
export interface ScriptActivity extends SnapshotState {records:ScriptRecord[]}
export interface AdministratorAuthorization {
  name:string;
  pid:number;
  path:string;
  at:number;
  status:'granted'|'canceled'|'failed';
}
export interface ScriptObservation {
  id:string;
  windowId:number;
  owner:Identity;
  firstSeen:number;
  lastSeen:number;
  visible:boolean;
  candidateCount:number;
  requestApp?:string|null;
  administratorName?:string|null;
  administratorAt?:number|null;
  administrator?:AdministratorAuthorization|null;
  launcherName?:string|null;
  verifiedLaunch?:{recordId:string;launcherName:string;chain:ScriptNode[]}|null;
  candidates?:ScriptRecord[];
  canReplay?:boolean;
}
export interface ScriptObserver {supported:boolean;enabled:boolean;keychainNames?:boolean;available:boolean;at:number;revision?:number;interval:number;records:ScriptRecord[];observations:ScriptObservation[];error?:string|null}
export type StartupKind='mysql'|'postgresql'|'onedrive'|'vivo'|'launch-agent';
export interface StartupRow {id:string;name:string;kind:StartupKind;state:'enabled'|'disabled'|'unknown';revision?:string|null;loaded?:boolean;keepAlive?:boolean;pid?:number;stopRevision?:string;system?:boolean;blockedReason?:string}
export interface StartupSnapshot {rows:StartupRow[]}
export interface FinderExtension {
  id:string;
  name:string;
  appPath:string;
  bundlePath:string;
  state:'enabled'|'disabled'|'default'|'unknown';
  runningCount:number|null;
  revision:string|null;
}
export interface Snapshot extends SnapshotState {groups:Group[];includeSystem?:boolean;sorting?:RankingOrder}
export interface GroupSummary extends Omit<Group,'processes'|'instances'> {processCount:number;instanceCount:number;onlyInstanceId?:string|null;permissionLimited:boolean;hasRestrictedProcesses:boolean}
export interface RankingSnapshot extends SnapshotState {groups:GroupSummary[];includeSystem:boolean;sorting?:RankingOrder;hasRestrictedProcesses:boolean;query:string;matchedGroupIds:string[]}
export interface GroupDetail extends SnapshotState {groupId:string;group:Group|null;elsewhere:Identity[];contextProcesses:Process[]}
export interface StatusRow {id:string;name:string;systemAccounting?:SystemAccounting|null;appPath?:string|null;origin?:SourceOrigin|null;presentation?:Presentation|null;iconKey?:ToolIconKey|null;at:number;status:string;summary:string;values:{memory:number|null;footprint:number|null;rss:number|null;cpu:number|null};count:number;instanceCount?:number;incomplete:boolean}
export interface StatusSnapshot {at:number;revision?:number;sorting?:RankingOrder;rows:StatusRow[];system:SystemInfo;error?:string|null}
export type Sort = 'footprint'|'memory'|'cpu'|'accounting';
export type RankingSort = Sort|'processCount';
export type SortOrder = 'ascend'|'descend';
export interface RankingOrder {key:RankingSort;order:SortOrder}
export interface ViewPreferences {includeSystem:boolean;sorting:RankingOrder}
export type SummaryLayout = 'auto'|'columns'|'compact';
export interface Config {title?:string;metricOrder?:Sort[];summaryLayout?:SummaryLayout;sort?:Sort;display?:'all'|'top';limit?:number;showFootprint?:boolean;showRss?:boolean;showAccounting?:boolean;groupId?:string;selection?:{groupId?:string};sourceView?:string;scriptEventId?:string}
export interface ApplicationState {canQuit:boolean;message:string;instances?:number;quitInstances?:string[];contextKind?:'arc'|'codex'|null}
export interface QuitPlan {token:string;expiresIn:number;name:string;appPath:string;targets:Identity[];instanceId?:string;root?:Identity}
export interface QuitResult {requested:boolean;results:Array<{pid:number;requested:boolean}>;snapshot:Snapshot;refreshError?:string|null;reopened?:boolean;restartError?:string|null;restartTarget?:Identity}
export type CodexScope = 'desktop'|'local'|'archived'|'workers'|'owners';
export interface CodexContextQuery {scope:CodexScope;offset:number;search:string}
export interface CodexContextPage extends CodexContextQuery {nextOffset:number|null;previousOffset:number|null}
export interface ContextEntry {id:string;token:string|null;title:string;detail:string;processes:Identity[];source:string;shared:boolean;ambiguous:boolean;archived?:boolean;outsidePage?:boolean;owners?:Identity[]}
export interface PageContexts {
  kind:'arc'|'codex'|'unsupported';hint:string;mapping:'application-only'|'process-linked';at:number;entries:ContextEntry[];unmappedProcesses:number;
  codexPage?:CodexContextPage|null;
  diagnostics?:{state:string;hint:string;at:number;unreadable?:number;writerServers?:number;unmatchedTasks?:number;readTasks?:number;partial?:boolean}|null;
}
export interface Context {overviewVisible?:boolean;preview?:boolean;title?:string;config?:Config;snapshot?:StatusSnapshot;canSaveConfig?:boolean;canCloseDetail?:boolean}
export interface Plan {token:string;force:boolean;expiresIn:number;targets:Process[];scope?:{kind:'instance'|'instances'|'process';name?:string;instanceId?:string;root?:Identity;instances?:Array<{id:string;root:Identity;count:number}>;webkitMainOnly?:boolean}}
export interface TerminateResult {results:Array<{pid:number;sent:boolean;exited:boolean;error?:string|null}>;refreshError?:string|null;snapshot:Snapshot}
export interface Api {
  readonly preview:boolean;readonly widget:boolean;
  invoke<T>(method:string,params?:Record<string,unknown>):Promise<T>;
  status():Promise<StatusSnapshot>;
  subscribe(handler:(context:Context)=>void):()=>void;
  editor(handler:()=>Config):void;
  ready():void;
  navigate(groupId?:string):void;
  closeDetail?():void;
  saveCardConfig(patch:Partial<Config>):Promise<void>;
  dispose():void;
}
