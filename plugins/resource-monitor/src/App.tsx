import {useCallback,useDeferredValue,useEffect,useMemo,useRef,useState} from 'react';
import {Alert,ConfigProvider,Descriptions,Drawer,Modal,Table,Tabs,Tag,theme} from 'antd';
import type {TableColumnsType,TableProps,TabsProps} from 'antd';
import {StyleProvider} from '@ant-design/cssinjs';
import {createCommonAntdTheme} from '@local/common-components/react/antd';
import { scheduleSearch, pollWhileVisible, NoMatches, Icon, DetailActions, ListAction, formatTimestamp, Button,RefreshButton,DropdownMenu,Select,PageHeader,Toolbar,StatusDot,ItemCount} from '@flowhub/plugin-common/react';
import type {DropdownMenuItem} from '@flowhub/plugin-common/react';
import {accountingDisplay,bytes,contextRows,cpu,defaultRankingOrder,detailControls,detailFrom,filterProcesses,filterRanking,instanceStopReason,matchesProcess,newerSnapshot,rankingFrom,processKey,processName,sortProcesses,updateDetail} from './model';
import {AppMark,applicationIdentity,useApplications} from './applications';
import {readGroupDetail} from './api';
import {ScriptDrawer} from './ScriptDrawer';
import {resourceHelp} from './helpProps';
import {Switch,HelpPopover,SearchInput} from '@flowhub/plugin-common/react';
import {PathValue} from './PathValue';
import {StartupSettings} from './StartupSettings';
import {FinderExtensions} from './FinderExtensions';
import {BackgroundServices,restartLabel,sameServiceProcess,useBackgroundServices} from './BackgroundServices';
import {ResourceHistory} from './ResourceHistory';
import {CodexContexts,defaultCodexQuery} from './CodexContexts';
import {codexOwnerFootprintLabel,codexOwnerThreadCounts} from './codex-context-model';
import {RequestDetails} from './RequestDetails';
import {resourceDrawerProps} from './ResourceDrawer';
import {confirmationProps} from './confirmationLayout';
import {displayError,errorText,RequestError} from './errors';
import type {DisplayError} from './errors';
import type {ContextRow,ProcessFilter,ProcessSort} from './model';
import type {Api,ApplicationState,CodexContextQuery,Context,ContextEntry,Group,GroupDetail,GroupSummary,Identity,Instance,PageContexts,Plan,Process,QuitPlan,QuitResult,RankingSnapshot,RankingSort,Snapshot,SortOrder,TerminateResult,ViewPreferences} from './types';

type DetailTransition={
  generation:number;notBefore:number;targets:Identity[];
}&(
  | {kind:'restart';restartTarget:Identity}
  | {kind:'quit';mainExecutables:Set<string>}
  | {kind:'stop';members:Set<string>}
);
const sameInstanceRoot=(left:Identity,right:Identity)=>left.pid===right.pid&&left.started===right.started&&left.uid===right.uid;

/** 将宿主语义色同步到 Ant Design 组件。 */
export function Theme({children}:{children:React.ReactNode}) {
  const [dark,setDark]=useState(document.documentElement.dataset.theme!=='light');
  useEffect(()=>{const update=()=>setDark(document.documentElement.dataset.theme!=='light');window.addEventListener('flowhub-theme-change',update);return()=>window.removeEventListener('flowhub-theme-change',update);},[]);
  const color=(name:string)=>getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const shared=createCommonAntdTheme({token:{colorPrimary:color('--fh-accent'),colorText:color('--fh-text'),colorTextSecondary:color('--fh-muted'),colorBorder:color('--fh-border'),colorBgContainer:color('--fh-surface'),colorBgLayout:color('--fh-canvas'),colorError:color('--fh-danger'),colorSuccess:color('--fh-positive'),colorWarning:color('--fh-warning'),fontFamily:'-apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif',controlHeight:28}});
  return <StyleProvider layer><ConfigProvider componentSize="small"
    drawer={{classNames:{section:'resource-panel fh-panel fh-panel--drawer',close:'resource-panel-close fh-panel-close',mask:'resource-panel-mask fh-panel-mask'}}}
    modal={{classNames:{container:'resource-panel fh-panel',close:'resource-panel-close fh-panel-close',mask:'resource-panel-mask fh-panel-mask'}}}
    theme={{...shared,token:{...shared.token,fontSize:12},algorithm:dark?theme.darkAlgorithm:theme.defaultAlgorithm,
      components:{
        Tabs:{titleFontSizeSM:13,horizontalItemPaddingSM:'6px 0',horizontalItemGutter:18,
          itemSelectedColor:color('--fh-accent'),inkBarColor:color('--fh-accent')},
        Table:{fontSize:12,cellPaddingBlockSM:7,cellPaddingInlineSM:10,headerBg:color('--fh-surface-soft'),
          headerSortActiveBg:color('--fh-surface-soft'),bodySortBg:'transparent'},
        Modal:{titleFontSize:14,contentBg:color('--fh-surface'),headerBg:'transparent'},
        Drawer:{colorBgElevated:color('--fh-surface'),fontSizeLG:14},
      }}}>{children}</ConfigProvider></StyleProvider>;
}

const trendStorageKey='flowhub.resource-monitor.trend-collapsed';
const processFilters:{value:ProcessFilter;label:string}[]=[
  {value:'all',label:'全部'},{value:'high',label:'仅看高占用'},{value:'service',label:'后台服务'},
  {value:'unmapped',label:'未关联页面'},{value:'live',label:'隐藏已退出'},
];
const defaultProcessSort:{key:ProcessSort;order:SortOrder}={key:'footprint',order:'descend'};
const processSortDirections:SortOrder[]=['descend','ascend','descend'];
const shortStartTime=new Intl.DateTimeFormat(undefined,{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
const identity=(p:Process)=>({pid:p.pid,started:p.started,executable:p.executable,uid:p.uid});
const permissionLimited=(p:Process)=>p.protection.startsWith('当前用户权限不足');
function databaseStartupId(process:Process){
  if(process.exited||process.moved)return;
  const match=/^(?:\/opt\/homebrew|\/usr\/local)\/(opt|Cellar)\/([^/]+)\/(.+)$/.exec(process.executable);
  if(!match)return;
  const [,location,formula,path]=match;
  const executable=location==='Cellar'?path.replace(/^[0-9][a-z\d._-]*\//i,''):path;
  if((/^mysql(?:@8\.[04])?$/.test(formula)&&/^bin\/mysqld(?:_safe)?$/.test(executable))
    ||(/^postgresql(?:@[1-9]\d?)?$/.test(formula)&&executable==='bin/postgres')){
    return `homebrew.mxcl.${formula}`;
  }
}
type PrivilegedStatus={ok:boolean;status:string;message:string;rootControl?:boolean;serviceControl?:boolean;vivoStartupSupported?:boolean;vivoStartupControl?:boolean;checking?:boolean;warning?:string;stale?:boolean};
const privilegedStatusLabels:Record<string,string>={
  enabled:'已启用',notRegistered:'未安装',needsUpdate:'待更新',needsRepair:'待修复',unreachable:'连接异常',
  missingHelper:'缺少服务组件',unsupported:'当前系统不支持',checking:'检查中…',
};
const privilegedEnableLabels:Record<string,string>={
  notRegistered:'管理员授权安装',needsUpdate:'授权更新',needsRepair:'授权修复',unreachable:'授权修复',
};
type RowDetailTarget =
  | {kind:'instance';instance:Instance}
  | {kind:'process';process:Process;related:boolean};
const rowDrawerId='resource-row-detail';
const settledPrivilege=(value:PrivilegedStatus,action:'enable'|'disable')=>!value.checking&&!value.stale&&!value.warning&&value.status===(action==='enable'?'enabled':'notRegistered');

/** 资源排名与进程详情共用当前采样和操作确认状态。 */
export function App({api,context,initialPanel}:{api:Api;context:Context;initialPanel?:'services'|'startup'|'finder'|'scripts'}) {
  const [data,setData]=useState<RankingSnapshot>();
  const dataRef=useRef<RankingSnapshot|undefined>(undefined);
  const [error,setError]=useState<DisplayError>('');const [notice,setNotice]=useState('');
  const rankingSearch=useRef<HTMLInputElement>(null);
  const processSearch=useRef<HTMLInputElement>(null);
  const [query,setQuery]=useState('');const deferredQuery=useDeferredValue(query);
  const {key:savedSortKey,order:sortOrder}=data?.sorting??defaultRankingOrder;
  const sortKey=savedSortKey==='accounting'?'footprint':savedSortKey;
  const [viewSaving,setViewSaving]=useState(false);
  const viewWriting=useRef(false);
  const system=data?.includeSystem??false;
  const [detail,setDetail]=useState<Group>();const [detailId,setDetailId]=useState<string>();const [processQuery,setProcessQuery]=useState('');
  const [contextProcesses,setContextProcesses]=useState<Process[]>([]);
  const detailRef=useRef<Group|undefined>(undefined);const detailSelection=useRef<{id:string;generation:number;sample?:Pick<GroupDetail,'at'|'revision'>;request:number;initialSearch:string}>({id:'',generation:0,request:0,initialSearch:''});
  const pendingTransition=useRef<DetailTransition|undefined>(undefined);
  const transitionTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const [followingRestart,setFollowingRestart]=useState(false);
  const contextsRef=useRef<PageContexts|undefined>(undefined);
  const [tab,setTab]=useState('processes');
  const [processFilter,setProcessFilter]=useState<ProcessFilter>('all');
  const [processSort,setProcessSort]=useState(defaultProcessSort);
  const [lockedProcessKeys,setLockedProcessKeys]=useState<string[]>();
  const [rowDrawer,setRowDrawer]=useState<{target:RowDetailTarget;open:boolean}>();
  const rowTrigger=useRef<HTMLElement|null>(null);
  const rowDrawerOpen=!!rowDrawer?.open;
  function openRowDetail(target:RowDetailTarget,trigger:HTMLElement){
    rowTrigger.current=trigger;
    setRowDrawer({target,open:true});
  }
  function closeRowDetail(){
    setRowDrawer(current=>current?.open?{...current,open:false}:current);
  }
  function resetRowDetail(){
    rowTrigger.current=null;
    setRowDrawer(undefined);
  }
  const [trendCollapsed,setTrendCollapsed]=useState(false);
  const [trendPreferenceError,setTrendPreferenceError]=useState('');
  const trendToggleRef=useRef<HTMLButtonElement>(null);
  const restoreTrendFocus=useRef(false);
  const isOpaqueSandbox=()=>typeof window!=='undefined'&&window.location?.origin==='null';
  const isStorageSecurityError=(error:unknown)=>error instanceof Error&&(error.name==='SecurityError'||/insecure/i.test(error.message));
  useEffect(()=>{
    if(typeof window==='undefined'||isOpaqueSandbox())return;
    try{setTrendCollapsed(window.localStorage.getItem(trendStorageKey)==='true');}
    catch(error){if(!isStorageSecurityError(error))setTrendPreferenceError(`无法读取趋势图偏好：${errorText(displayError(error))}`);}
  },[]);
  useEffect(()=>{
    if(restoreTrendFocus.current){
      restoreTrendFocus.current=false;
      trendToggleRef.current?.focus();
    }
  },[trendCollapsed]);
  function toggleTrend(){
    const collapsed=!trendCollapsed;
    restoreTrendFocus.current=trendToggleRef.current===document.activeElement;
    setTrendCollapsed(collapsed);
    if(isOpaqueSandbox())return;
    try{window.localStorage.setItem(trendStorageKey,String(collapsed));setTrendPreferenceError('');}
    catch(error){if(!isStorageSecurityError(error))setTrendPreferenceError(`无法保存趋势图偏好：${errorText(displayError(error))}`);}
  }
  const [selectedInstance,setSelectedInstance]=useState<string>();
  const [checkedInstances,setCheckedInstances]=useState<string[]>([]);
  const [scriptsOpen,setScriptsOpen]=useState(initialPanel==='scripts');
  const scriptEventId=typeof context.config?.scriptEventId==='string'?context.config.scriptEventId:undefined;
  const openedScriptEvent=useRef('');
  useEffect(()=>{if(context.config?.sourceView==='scripts'&&scriptEventId&&openedScriptEvent.current!==scriptEventId){openedScriptEvent.current=scriptEventId;setScriptsOpen(true);}},[scriptEventId,context.config?.sourceView]);
  const [servicesScope,setServicesScope]=useState<{appPath?:string;ids?:string[];name?:string}>();const [servicesOpen,setServicesOpen]=useState(initialPanel==='services');
  const [startupScope,setStartupScope]=useState<string|string[]|undefined>(initialPanel==='startup'?'all':undefined);
  const [finderScope,setFinderScope]=useState<{appPath?:string}|undefined>(initialPanel==='finder'?{}:undefined);
  const background=useBackgroundServices(api,!!detailId||servicesOpen);
  const serviceFor=(process:Process)=>background.data?.services.find(service=>!process.exited&&!process.moved&&sameServiceProcess(service,process));
  function openServices(scope?:{appPath?:string;ids?:string[];name?:string}){setServicesScope(scope);setServicesOpen(true);}
  const [contexts,setContexts]=useState<PageContexts>();const [contextError,setContextError]=useState<DisplayError>('');
  contextsRef.current=contexts;
  const [contextQuery,setContextQuery]=useState('');const [linkedOnly,setLinkedOnly]=useState(false);
  const [contextDetail,setContextDetail]=useState<ContextEntry>();
  const [linksBusy,setLinksBusy]=useState(false);const contextGeneration=useRef(0);
  const contextRequest=useRef<'silent'|'codex'|'explicit'|undefined>(undefined);
  const codexQueryRef=useRef(defaultCodexQuery);
  const [plan,setPlan]=useState<Plan>();const [force,setForce]=useState(false);
  const [quitPlan,setQuitPlan]=useState<QuitPlan&{restart:boolean;force:boolean}>();const [applicationState,setApplicationState]=useState<ApplicationState>();
  const multipleGuiInstances=(applicationState?.quitInstances?.length??0)>1;
  const [expires,setExpires]=useState(0);const [remaining,setRemaining]=useState(0);
  const [busy,setBusy]=useState(false);const [refreshing,setRefreshing]=useState(false);
  const [privilegedWarning,setPrivilegedWarning]=useState<DisplayError>('');const privilegedReading=useRef(false);
  const [privilegedStatus,setPrivilegedStatus]=useState<PrivilegedStatus>();const [privilegedBusy,setPrivilegedBusy]=useState(false);
  const [privilegedFailure,setPrivilegedFailure]=useState<{action:'enable'|'disable';error:DisplayError}>();
  const [privilegedChecking,setPrivilegedChecking]=useState(false);const privilegedCheck=useRef<()=>Promise<void>>(async()=>{});
  const privilegedOperating=useRef(false);
  const alive=useRef(true);const operation=useRef(false);const reading=useRef(false);const readAgain=useRef(false);
  const queryRef=useRef(deferredQuery);queryRef.current=deferredQuery;
  const searchSelection=useRef(deferredQuery);
  const openedSelection=useRef('');const selected=context.config?.selection?.groupId;
  const hasOtherUserProcesses=!!data?.hasRestrictedProcesses;
  const helperStatus=privilegedStatus?.status??'checking';
  const helperInstalled=['enabled','needsRepair','needsUpdate','unreachable'].includes(helperStatus);
  const privilegedEnableLabel=privilegedEnableLabels[helperStatus];
  const canRetryPrivilege=!!privilegedFailure&&!!privilegedStatus&&!privilegedStatus.checking&&!privilegedStatus.stale&&!privilegedStatus.warning&&(privilegedFailure.action==='enable'?!!privilegedEnableLabel:helperInstalled);
  const actionNotice=notice===privilegedStatus?.message?'':notice;
  const applications=useApplications(api,data?.groups??[]);
  function clearTransition(){
    clearTimeout(transitionTimer.current);transitionTimer.current=undefined;
    pendingTransition.current=undefined;setFollowingRestart(false);
  }
  function watchTransition(watched:DetailTransition){
    clearTransition();
    pendingTransition.current=watched;
    setFollowingRestart(watched.kind==='restart');
    transitionTimer.current=setTimeout(()=>{
      if(!alive.current||pendingTransition.current!==watched)return;
      clearTransition();
      if(watched.kind==='restart')setNotice('新实例已启动，监控暂未采集到对应进程。可刷新详情。');
      else if(watched.kind==='quit')setNotice('暂未确认退出，请检查应用是否仍在等待保存。');
      else setNotice('暂未确认实例已结束，可刷新详情查看进程状态。');
    },watched.kind==='restart'?18_000:90_000);
  }
  function openDetail(group:Group|GroupSummary,search=''){
    clearTransition();
    detailSelection.current={id:group.id,generation:detailSelection.current.generation+1,request:0,initialSearch:search};
    const full='processes' in group?{...group,processes:[...group.processes]}:undefined;
    detailRef.current=full;setDetail(full);setDetailId(group.id);setContextProcesses([]);
    resetContextRequest();codexQueryRef.current=defaultCodexQuery;
    setProcessQuery(search);setContexts(undefined);setContextError('');setTab('processes');setSelectedInstance(undefined);setCheckedInstances([]);setApplicationState(undefined);
    setContextQuery('');setLinkedOnly(false);setContextDetail(undefined);setProcessFilter('all');setProcessSort(defaultProcessSort);
    setLockedProcessKeys(undefined);resetRowDetail();
  }
  function resetContextRequest(){
    contextGeneration.current++;
    contextRequest.current=undefined;
    setLinksBusy(false);
  }
  function closeDetail(){
    clearTransition();
    resetRowDetail();detailSelection.current={id:'',generation:detailSelection.current.generation+1,request:0,initialSearch:''};
    detailRef.current=undefined;resetContextRequest();setDetailId(undefined);setDetail(undefined);setContextProcesses([]);setContextDetail(undefined);
    api.closeDetail?.();
  }
  function followTransition(next:GroupDetail,generation:number){
    const watched=pendingTransition.current;
    if(!watched||watched.generation!==generation)return;
    if(next.at>=watched.notBefore&&!next.error&&!next.stale){
      if(watched.kind==='restart'){
        const target=watched.restartTarget;
        const opened=next.group?.instances?.find(instance=>sameInstanceRoot(instance.root,target));
        if(opened){
          clearTransition();detailRef.current=undefined;resetRowDetail();resetContextRequest();setContextDetail(undefined);setContexts(undefined);
          setApplicationState(undefined);setCheckedInstances([]);setLockedProcessKeys(undefined);setProcessQuery('');setProcessFilter('all');
          setSelectedInstance(opened.id);setTab('processes');setNotice(`已打开新实例详情 · PID ${opened.root.pid}`);
          return 'replaced';
        }
      }else{
        const instances=next.group?.instances??[];
        const live=[...(next.group?.processes??[]),...next.elsewhere,...instances.map(item=>item.root)];
        if(!watched.targets.some(target=>live.some(process=>sameInstanceRoot(process,target)))){
          // A helper can acquire its own instance after its parent exits.
          const remaining=instances.filter(instance=>watched.kind==='quit'
            ?watched.mainExecutables.has(instance.root.executable)
            :!watched.members.has(processKey(instance.root)));
          clearTransition();setNotice(watched.kind==='quit'?'已确认退出。':'已确认结束实例。');
          if(!remaining.length){closeDetail();return 'closed';}
          if(watched.kind==='stop')return;
          resetRowDetail();resetContextRequest();setContextDetail(undefined);setCheckedInstances([]);setSelectedInstance(undefined);
          detailRef.current=undefined;setTab(remaining.length>1?'instances':'processes');
          return 'replaced';
        }
      }
    }
  }
  // 仅首个有效采样决定默认页签，后续轮询保留用户选择。
  function acceptDetail(next:GroupDetail,generation:number,request=detailSelection.current.request){
    const selection=detailSelection.current;
    if(!alive.current||selection.id!==next.groupId||selection.generation!==generation||selection.request!==request||!newerSnapshot(next,selection.sample))return;
    const first=!selection.sample;selection.sample={at:next.at,revision:next.revision};
    const transition=followTransition(next,generation);
    if(transition==='closed')return;
    const previous=detailRef.current;
    const updated=previous?.id===next.groupId?updateDetail(previous,next.group??undefined,next.elsewhere):next.group??undefined;
    detailRef.current=updated;setDetail(updated);setContextProcesses(next.contextProcesses);
    if(first&&!transition){const search=selection.initialSearch.trim().toLocaleLowerCase();const matches=!!search&&!!next.group?.processes.some(p=>matchesProcess(p,search));setProcessQuery(matches?selection.initialSearch:'');setTab(matches?'processes':(next.group?.instances?.length??0)>1?'instances':'processes');}
  }
  async function readDetail(){
    const selection=detailSelection.current;const {id,generation}=selection;if(!id)return;const request=++selection.request;
    const trackedPids=[...new Set([...(pendingTransition.current?.targets??[]).map(target=>target.pid),...(detailRef.current?.processes??[]).filter(p=>!p.exited).map(p=>p.pid)])];
    const contextPids=[...new Set((contextsRef.current?.entries??[])
      .flatMap(entry=>[...entry.processes,...(entry.owners??[])].map(p=>p.pid)))];
    try{const next=await readGroupDetail(api,id,trackedPids,contextPids);acceptDetail(next,generation,request);if(alive.current&&generation===detailSelection.current.generation)setError(previous=>previous instanceof RequestError&&previous.method==='group_detail'?'':previous);}
    catch(reason){if(alive.current&&generation===detailSelection.current.generation)setError(displayError(reason));}
  }
  useEffect(()=>{if(selected&&selected!==openedSelection.current&&data){openedSelection.current=selected;const group=data.groups.find(g=>g.id===selected);if(group)openDetail(group);else{detailSelection.current={id:selected,generation:detailSelection.current.generation+1,request:0,initialSearch:''};setDetailId(selected);}}},[selected,data]);
  useEffect(()=>{if(detailId)void readDetail();},[api,detailId,contexts]);
  useEffect(()=>{
    const groupId=detail?.id;if(!groupId)return;
    let current=true;
    void api.invoke<ApplicationState>('application_state',{groupId}).then(value=>{if(current)setApplicationState(value);})
      .catch(reason=>{if(current)setApplicationState({canQuit:false,message:errorText(reason)});});
    return()=>{current=false;};
  },[api,detail?.id,data?.at]);
  useEffect(()=>{
    if(api.preview||!hasOtherUserProcesses&&!system&&!privilegedFailure&&!startupScope)return;
    let current=true,timer:ReturnType<typeof setTimeout>|undefined;
    async function check(){
      clearTimeout(timer);
      if(document.hidden||privilegedBusy||privilegedReading.current){if(current)timer=setTimeout(check,5000);return;}
      privilegedReading.current=true;if(current)setPrivilegedChecking(true);
      try {
        const value=await api.invoke<PrivilegedStatus>('privileged_status');
        if(current){setPrivilegedStatus(value);setPrivilegedWarning(value.warning??'');setPrivilegedFailure(previous=>previous&&settledPrivilege(value,previous.action)?undefined:previous);}
      } catch(reason){
        if(current){setPrivilegedWarning(displayError(reason));setPrivilegedStatus(previous=>previous??{ok:false,status:'checking',message:'正在重新检查进程服务，尚未取得授权状态。'});}
      } finally{privilegedReading.current=false;if(current){setPrivilegedChecking(false);timer=setTimeout(check,5000);}}
    }
    const visible=()=>{if(!document.hidden)void check();};
    privilegedCheck.current=check;void check();document.addEventListener('visibilitychange',visible);
    return()=>{current=false;clearTimeout(timer);document.removeEventListener('visibilitychange',visible);privilegedCheck.current=async()=>{};};
  },[api,hasOtherUserProcesses,system,privilegedBusy,!!privilegedFailure,!!startupScope]);

  function rankingError(next:DisplayError){setError(previous=>previous instanceof RequestError&&previous.method!=='ranking_snapshot'&&previous.method!=='refresh_summary'?previous:next);}
  function accept(next:RankingSnapshot){
    if(next.query!==queryRef.current.trim().toLocaleLowerCase()||!newerSnapshot(next,dataRef.current))return false;
    dataRef.current=next;setData(next);return true;
  }
  function acceptFull(next:Snapshot){
    accept(rankingFrom(next,queryRef.current,next.includeSystem??dataRef.current?.includeSystem??false));
    const selection=detailSelection.current;
    if(selection.id){selection.request++;acceptDetail(detailFrom(next,selection.id,[...(detailRef.current?.processes??[]),...(pendingTransition.current?.targets??[])].map(p=>p.pid),(contextsRef.current?.entries??[]).flatMap(entry=>entry.processes.map(p=>p.pid))),selection.generation);}
  }
  async function changeView(patch:Partial<ViewPreferences>){
    if(viewWriting.current)return;
    viewWriting.current=true;
    setViewSaving(true);
    setError(previous=>previous instanceof RequestError&&previous.method==='set_view_preferences'?'':previous);
    try{
      const next=await api.invoke<RankingSnapshot>('set_view_preferences',{...patch,query:queryRef.current});
      if(alive.current&&!accept(next))void refresh();
    }catch(error){if(alive.current)setError(displayError(error));}
    finally{viewWriting.current=false;if(alive.current)setViewSaving(false);}
  }
  async function managePrivileged(action:'enable'|'disable'){
    if(privilegedOperating.current)return;privilegedOperating.current=true;
    setPrivilegedBusy(true);setPrivilegedChecking(false);setPrivilegedFailure(undefined);setError('');setNotice('');
    try{
      const value=await api.invoke<PrivilegedStatus>(`privileged_${action}`);
      if(!alive.current)return;
      setPrivilegedStatus(value);setPrivilegedWarning('');
      if(action==='enable'&&value.status==='enabled')await refresh(true);
      if(action==='disable')await refresh(true);
    }catch(error){if(alive.current)setPrivilegedFailure({action,error:displayError(error)});}
    finally{privilegedOperating.current=false;if(alive.current)setPrivilegedBusy(false);}
  }
  const [privilegedAction,confirmPrivileged]=useState<'enable'|'disable'>();
  const privilegeReview=privilegedAction && <Modal {...confirmationProps(privilegedBusy)} open
    className="privileged-confirmation" zIndex={2000}
    title={privilegedAction==='enable'?'授权系统监控服务？':'卸载系统监控服务？'}
    okText={privilegedAction==='enable'?'继续授权':'卸载'}
    onCancel={()=>{if(!privilegedOperating.current)confirmPrivileged(undefined);}}
    onOk={async()=>{
      if(privilegedOperating.current)return;
      await managePrivileged(privilegedAction);
      if(alive.current)confirmPrivileged(undefined);
    }}>
    {privilegedAction==='enable'?'安装或更新需管理员授权。服务随系统启动，可读取系统进程资源、结束选定的第三方 root 进程，以及管理后台服务和受支持的自启动项。':'卸载需要管理员授权。之后仅采集当前用户可读取的数据。如需恢复已暂停的服务，请先在「后台服务」中恢复。'}
  </Modal>;
  async function refresh(manual=false){
    if(manual){
      setRefreshing(true);setError('');
      void privilegedCheck.current();
      try{const next=await api.invoke<RankingSnapshot>('refresh_summary',{query:queryRef.current});if(alive.current){if(accept(next))rankingError(next.error??'');await Promise.all([refresh(),readDetail()]);}}
      catch(e){if(alive.current)setError(displayError(e));}
      finally{if(alive.current)setRefreshing(false);}
      return;
    }
    if(reading.current){readAgain.current=true;return;}reading.current=true;
    try{const next=await api.invoke<RankingSnapshot>('ranking_snapshot',{query:queryRef.current});if(alive.current&&accept(next))rankingError(next.error??'');}
    catch(e){if(alive.current)setError(displayError(e));}
    finally{reading.current=false;if(alive.current&&readAgain.current){readAgain.current=false;void refresh();}}
  }
  useEffect(()=>{
    if(searchSelection.current===deferredQuery)return;
    searchSelection.current=deferredQuery;
    return scheduleSearch(deferredQuery,()=>{if(!document.hidden)void refresh();});
  },[api,deferredQuery]);
  useEffect(()=>{
    alive.current=true;
    const stop=pollWhileVisible(5000,async()=>{await Promise.all([refresh(),readDetail()]);},{afterRead:true});
    return()=>{alive.current=false;contextGeneration.current++;stop();clearTimeout(transitionTimer.current);pendingTransition.current=undefined;};
  },[api]);
  useEffect(()=>{if(!plan&&!quitPlan)return;const update=()=>setRemaining(Math.max(0,Math.ceil((expires-Date.now())/1000)));update();const timer=setInterval(update,500);return()=>clearInterval(timer);},[plan,quitPlan,expires]);

  async function prepareQuit(instanceId?:string,restart=false,force=false){
    if(!detail||api.preview||operation.current||pendingTransition.current||plan||quitPlan)return;
    if(!instanceId&&multipleGuiInstances){setTab('instances');return;}
    operation.current=true;setBusy(true);setError('');setNotice('');
    try{
      const next=await api.invoke<QuitPlan>(restart?'restart_preview':'quit_preview',{groupId:detail.id,...(instanceId?{instanceId}:{}),...(force?{force:true}:{})});
      if(alive.current){setQuitPlan({...next,restart,force});setExpires(Date.now()+next.expiresIn*1000);}
    }
    catch(reason){if(alive.current)setError(displayError(reason));}
    finally{operation.current=false;if(alive.current)setBusy(false);}
  }
  async function executeQuit(){
    if(!quitPlan||remaining<=0||api.preview||operation.current)return;
    const generation=detailSelection.current.generation,notBefore=Date.now();
    operation.current=true;setBusy(true);setError('');
    try{
      const result=await api.invoke<QuitResult>(
        quitPlan.restart?'restart_confirm':'quit_confirm',{token:quitPlan.token,confirmed:true,...(quitPlan.force?{force:true}:{})});
      if(alive.current){
        setQuitPlan(undefined);
        if(generation===detailSelection.current.generation){
          if(result.requested&&quitPlan.targets.length&&(!quitPlan.restart||result.restartTarget)){
            const transition={generation,notBefore,targets:quitPlan.targets};
            if(quitPlan.restart&&result.restartTarget){
              watchTransition({...transition,kind:'restart',restartTarget:result.restartTarget});
            }else{
              const otherMains=detailRef.current?.instances?.filter(instance=>applicationState?.quitInstances?.includes(instance.id))??[];
              const mainExecutables=new Set([...quitPlan.targets,...otherMains.map(instance=>instance.root)].map(p=>p.executable));
              watchTransition({...transition,kind:'quit',mainExecutables});
            }
            setNotice(quitPlan.restart?'原实例已退出，正在等待新实例采样。':quitPlan.force?'已发送强制退出请求，正在核实主进程是否退出。':'已发送正常退出请求。请在应用中处理可能出现的保存提示。');
          }else if(result.reopened){
            setNotice('应用已重新打开，暂未确认新实例。');
          }
          const rejected=result.results.filter(item=>!item.requested);
          setError([rejected.length?`以下实例未接受退出请求（PID ${rejected.map(item=>item.pid).join('、')}），请从应用菜单退出或处理保存提示。`:'',result.restartError,result.refreshError].filter(Boolean).join(' '));
        }
        acceptFull(result.snapshot);
      }
    }catch(reason){if(alive.current){setQuitPlan(undefined);setError(displayError(reason));}}
    finally{operation.current=false;if(alive.current)setBusy(false);}
  }

  async function prepare(target:Group|GroupSummary|Process,instanceId?:string,instanceIds?:string[]){
    if(api.preview||operation.current||plan)return;
    if('id' in target&&!instanceId&&!instanceIds&&('processes' in target?(target.instances?.length??0):target.instanceCount)>1){openDetail(target);setTab('instances');return;}
    operation.current=true;setBusy(true);setError('');setNotice('');
    try{
      const params='id' in target?{groupId:target.id,...(instanceIds?{instanceIds}:{instanceId:instanceId??('processes' in target?target.instances?.[0]?.id:target.onlyInstanceId)}),force:false}:{identity:identity(target),force:false};
      const next=await api.invoke<Plan>('terminate_preview',params);
      if(alive.current){setPlan(next);setForce(false);setExpires(Date.now()+next.expiresIn*1000);}
    }catch(e){if(alive.current)setError(displayError(e));}
    finally{operation.current=false;if(alive.current)setBusy(false);}
  }
  async function execute(){
    if(!plan||remaining<=0||api.preview||operation.current)return;
    const {id,generation}=detailSelection.current,notBefore=Date.now();
    const group=detailRef.current;
    const instances=group?.instances?.filter(instance=>plan.targets.some(target=>sameInstanceRoot(instance.root,target)))??[];
    operation.current=true;setBusy(true);
    try{
      const result=await api.invoke<TerminateResult>('terminate_confirm',{token:plan.token,confirmed:true,force});
      if(!alive.current)return;
      setPlan(undefined);
      const exited=result.results.filter(r=>r.exited).length;
      const waiting=result.results.filter(r=>r.sent&&!r.exited).length;
      setNotice(`${exited} 个进程已退出${waiting?`，${waiting} 个已发送信号、等待退出`:''}。`);
      setError([...result.results.filter(r=>r.error).map(r=>`PID ${r.pid}：${r.error}`),result.refreshError].filter(Boolean).join('；'));
      if(id&&generation===detailSelection.current.generation&&instances.length
        &&plan.targets.every(target=>result.results.some(row=>row.pid===target.pid&&!row.error&&(row.sent||row.exited)))){
        const instanceIds=new Set(instances.map(instance=>instance.id));
        const members=new Set(group?.processes.filter(process=>process.instanceId&&instanceIds.has(process.instanceId)).map(processKey));
        watchTransition({kind:'stop',generation,notBefore,targets:plan.targets,members});
      }
      acceptFull(result.snapshot);
    }catch(e){if(alive.current){setError(displayError(e));setPlan(undefined);}}
    finally{operation.current=false;if(alive.current)setBusy(false);}
  }
  const loadContexts=useCallback(async(groupId:string,{arcTasks=false,query,automatic=false}:{
    arcTasks?:boolean;query?:CodexContextQuery;automatic?:boolean;
  }={})=>{
    const selection=detailSelection.current;
    if(selection.id!==groupId||(query&&document.hidden))return;
    const pending=contextRequest.current;
    if(pending&&(automatic||pending!=='silent'))return;

    const silent=automatic&&!!contextsRef.current;
    const generation=++contextGeneration.current;
    contextRequest.current=silent?'silent':query?'codex':'explicit';
    if(query)codexQueryRef.current={scope:query.scope,offset:query.offset,search:query.search};
    if(!silent){setLinksBusy(true);setContextError('');}
    const isCurrent=()=>alive.current&&generation===contextGeneration.current
      &&selection.generation===detailSelection.current.generation;
    try{
      const next=await api.invoke<PageContexts>(arcTasks?'arc_tasks':'contexts',{
        groupId,...(query?codexQueryRef.current:{}),...(arcTasks?{open:true}:{}),
      });
      if(!isCurrent()||(query&&document.hidden))return;
      setContexts(next);
      if(next.kind==='codex'){
        setContextDetail(entry=>entry?next.entries.find(row=>row.id===entry.id)??entry:entry);
        if(silent)setContextError(error=>error instanceof RequestError&&error.method==='contexts'?'':error);
      }
    }catch(error){
      if(!silent&&isCurrent()&&(!query||!document.hidden))setContextError(displayError(error));
    }finally{
      if(isCurrent()){
        contextRequest.current=undefined;
        if(!silent)setLinksBusy(false);
      }
    }
  },[api]);
  async function openApp(group:Group,token?:string){
    if(api.preview||busy||plan||(contextRequest.current&&contextRequest.current!=='silent'))return;
    const generation=++contextGeneration.current;contextRequest.current='explicit';setLinksBusy(true);setContextError('');
    try{
      await api.invoke(token?'open_context':'focus_app',{groupId:group.id,...(token?{token}:{})});
      if(!token&&alive.current&&generation===contextGeneration.current)await Promise.all([refresh(),readDetail()]);
    }
    catch(e){if(alive.current&&generation===contextGeneration.current)setContextError(displayError(e));}
    finally{if(alive.current&&generation===contextGeneration.current){contextRequest.current=undefined;setLinksBusy(false);}}
  }

  const groups=useMemo(()=>filterRanking((data?.groups??[]).map(group=>{
    const identity=applicationIdentity(group,applications);
    return {...group,name:identity.name,source:identity.description};
  }),deferredQuery,data?.query===deferredQuery.trim().toLocaleLowerCase()?data.matchedGroupIds:[],system,sortKey,sortOrder),[data,applications,deferredQuery,system,sortKey,sortOrder]);
  const changeSort:TableProps<GroupSummary>['onChange']=(_pagination,_filters,sorter,extra)=>{
    if(extra.action!=='sort')return;
    const active=Array.isArray(sorter)?sorter[0]:sorter;
    const key=active?.columnKey;
    if(key==='footprint'||key==='memory'||key==='cpu'||key==='processCount')void changeView({sorting:{key,order:active.order==='ascend'?'ascend':'descend'}});
  };
  const sortable=(key:RankingSort)=>({sorter:true,sortOrder:sortKey===key?sortOrder:null});
  const linkedRows=useMemo(()=>contexts?contextRows(contexts,{groups:[{processes:[...(detail?.processes??[]).filter(p=>!p.exited&&!p.moved),...contextProcesses]}]}):[],[contexts,detail,contextProcesses]);
  const rowDetail=useMemo(()=>{
    if(!contextDetail||!contexts)return;
    const row=linkedRows.find(row=>row.id===contextDetail.id);
    // An open dialog can outlive a conversation's place in the refreshed page.
    return row??(contexts.kind==='codex'?contextRows({
      ...contexts,entries:[{...contextDetail,processes:[],owners:[]}],
    },undefined)[0]:undefined);
  },[contextDetail,contexts,linkedRows]);
  const processLabels=useMemo(()=>{
    const labels=new Map<string,string[]>();
    for(const row of linkedRows)for(const p of row.liveProcesses){const key=processKey(p);labels.set(key,[...(labels.get(key)??[]),row.title]);}
    return labels;
  },[linkedRows]);
  const contextSearch=contextQuery.trim().toLocaleLowerCase();
  const visibleContexts=linkedRows.filter(row=>(!linkedOnly||row.processes.length>0)&&(!contextSearch||[row.title,row.detail,...row.processes.map(p=>String(p.pid))].some(text=>text.toLocaleLowerCase().includes(contextSearch))));
  const controls=detailControls(detail,applicationState,selectedInstance,checkedInstances);
  const detailIdentity=detail?applicationIdentity(detail,applications):undefined;
  const registeredServices=[...new Map((detail?.presentation?.services??[]).map(service=>[service.label,service])).values()];
  const groupingBasis=[
    detail?(data?.groups.find(group=>group.id===detail.id)?.source??detail.source):'',
    detailIdentity?.sourceText?`来源线索：${detailIdentity.sourceText}`:'',
    registeredServices.length?`服务登记：${registeredServices.length} 项`:'',
    detailIdentity?.related?`关联应用：${detailIdentity.related.name}（独立辅助应用）`:'',
  ].filter(Boolean).join(' · ');
  const activeTab=tab==='pages'&&!controls.contextKind?'processes':tab;
  const activeCodexGroup=activeTab==='pages'&&controls.contextKind==='codex'&&detailId===detail?.id?detailId:undefined;
  useEffect(()=>{
    if(!activeCodexGroup)return;
    let timer:ReturnType<typeof setTimeout>|undefined;
    function pause(){
      clearTimeout(timer);
      const pending=contextRequest.current;
      if(pending==='silent'||pending==='codex'){
        contextGeneration.current++;
        contextRequest.current=undefined;
        if(pending==='codex'&&alive.current)setLinksBusy(false);
      }
    }
    const tick=()=>{
      if(document.hidden)return;
      void loadContexts(activeCodexGroup,{query:codexQueryRef.current,automatic:true});
      timer=setTimeout(tick,5000);
    };
    function visibilityChanged(){
      pause();
      tick();
    }
    tick();
    document.addEventListener('visibilitychange',visibilityChanged);
    return()=>{
      pause();
      document.removeEventListener('visibilitychange',visibilityChanged);
    };
  },[activeCodexGroup,loadContexts]);
  const activeInstance=detail?.instances?.find(instance=>instance.id===selectedInstance);
  const shownStats=selectedInstance?activeInstance:detail;
  const detailAppPath=detail?.appPath??undefined;
  const detailServices=detail?(background.data?.services??[]).filter(service=>
    (!!detailAppPath&&service.appPath===detailAppPath)||detail.processes.some(process=>!process.exited&&!process.moved&&sameServiceProcess(service,process))):[];
  const userStartupLabels=detailServices.filter(service=>service.userOwned).map(service=>service.label);
  const detailStartup=detailAppPath==='/Applications/pcsuite.app'?'vivo':detailAppPath&&(detailAppPath.endsWith('/OneDrive.app')||applications[detailAppPath]?.bundleId==='com.microsoft.OneDrive')
    ?'com.microsoft.OneDriveLauncher'
    :userStartupLabels.length?userStartupLabels:detail?.processes.map(databaseStartupId).find(Boolean);
  const detailAccounting=detail?accountingDisplay(detail):undefined;
  const detailHint=(!controls.canStop?controls.stopHint:'')||(detail?.appPath&&!controls.canQuit&&selectedInstance&&(applicationState?.quitInstances?.length??0)>0?'当前选择的是后台或辅助实例，可按此实例单独结束。':'');
  const columns:TableColumnsType<GroupSummary>=[
    {
      title:'应用 / 工具',key:'name',fixed:'left',width:138,
      render:(_,group)=>{
        const name=applicationIdentity(group,applications).name;
        return <div className="app-identity">
          <AppMark name={name} iconKey={group.iconKey} application={group.appPath?applications[group.appPath]:undefined}/>
          <ListAction className="name-link" aria-label={`查看 ${name} 进程`} onClick={()=>openDetail(group,query)}>{name}</ListAction>
        </div>;
      }
    },
    {title:'进程数',key:'processCount',...sortable('processCount'),width:64,align:'right',render:(_,group)=><span className="numeric">{group.processCount}</span>},
    {title:'活跃足迹',key:'footprint',...sortable('footprint'),width:86,align:'right',render:(_,group)=><span className="numeric" title={group.footprintIncomplete?'部分不可读取':undefined}>{bytes(group.footprint)}{group.footprintIncomplete?' *':''}</span>},
    {title:'RSS',key:'memory',...sortable('memory'),width:78,align:'right',render:(_,group)=><span className="numeric" title={group.incomplete?'部分不可读取':undefined}>{bytes(group.memory)}{group.incomplete?' *':''}</span>},
    {title:'CPU',key:'cpu',...sortable('cpu'),width:63,align:'right',render:(_,group)=><span className="numeric">{group.permissionLimited?'—':cpu(group.cpu)}</span>},
  ];
  const operationsDisabled=api.preview||busy||!!plan||!!quitPlan||!!pendingTransition.current;
  const instanceStopDisabled=operationsDisabled||!controls.canStop;
  const previewInstanceStop=()=>{
    if(detail&&!instanceStopDisabled)void prepare(detail,undefined,controls.stopIds);
  };
  const quitVerb=quitPlan?.restart?'重启':quitPlan?.force?'强制退出':'退出';
  const processStopDisabled=(process:Process)=>operationsDisabled||process.protected||process.exited||process.moved;

  const instanceRootProcess=(instance:Instance)=>detail?.processes.find(process=>processKey(process)===processKey(instance.root));
  const instanceName=(instance:Instance,root=instanceRootProcess(instance))=>
    instance.presentation?.name||(root?processName(root):'根进程');

  const rowTarget=rowDrawer?.target;
  const selectedDrawerInstance=rowTarget?.kind==='instance'?rowTarget.instance:undefined;
  const currentDrawerInstance=detail?.instances?.find(instance=>instance.id===selectedDrawerInstance?.id);
  const instanceInDrawer=currentDrawerInstance??selectedDrawerInstance;
  const drawerProcessKey=rowTarget?.kind==='process'?processKey(rowTarget.process):undefined;
  const currentDrawerProcess=drawerProcessKey?detail?.processes.find(process=>processKey(process)===drawerProcessKey):undefined;
  const relatedDrawerProcess=drawerProcessKey&&rowTarget?.kind==='process'&&rowTarget.related
    ?rowDetail?.liveOwners.find(process=>processKey(process)===drawerProcessKey)
      ??contextProcesses.find(process=>processKey(process)===drawerProcessKey):undefined;
  let processInDrawer:Process|undefined;
  if(rowTarget?.kind==='process'){
    const source=rowTarget.process;
    const latest=relatedDrawerProcess??currentDrawerProcess;
    processInDrawer=latest??{...source,exited:true,memory:null,footprint:null,cpu:null};
    if(latest&&rowTarget.related&&latest.groupId!==source.groupId){
      processInDrawer={...latest,moved:true,memory:null,footprint:null,cpu:null,
        protection:'已移到其他分组，请重新打开对应条目'};
    }
  }
  const drawerInstanceRoot=instanceInDrawer?instanceRootProcess(instanceInDrawer):undefined;
  const drawerStatus=processInDrawer?.moved||(!currentDrawerInstance&&drawerInstanceRoot?.moved)?'已移到其他分组':
    processInDrawer?.exited||(!currentDrawerInstance&&drawerInstanceRoot?.exited)?'已退出':
    instanceInDrawer&&!currentDrawerInstance?'已不在当前实例列表':'运行中';
  const instanceDetailsSelected=(instance:Instance)=>rowDrawerOpen&&selectedDrawerInstance?.id===instance.id;
  const processDetailsSelected=(process:Process,related:boolean)=>rowDrawerOpen&&
    rowTarget?.kind==='process'&&rowTarget.related===related&&drawerProcessKey===processKey(process);
  function rowDrawerVisibilityChanged(open:boolean){
    if(open){
      const dialog=document.getElementById(rowDrawerId);
      if(dialog&&!dialog.contains(document.activeElement)){
        dialog.querySelector<HTMLElement>('.ant-drawer-close')?.focus({preventScroll:true});
      }
      return;
    }
    if(rowDrawerOpen)return;
    const trigger=rowTrigger.current;
    resetRowDetail();
    if(!detailId||!trigger)return;
    const contextClose=rowTarget?.kind==='process'&&rowTarget.related&&rowDetail
      ?document.querySelector<HTMLElement>('.context-detail-modal .ant-modal-close'):null;
    const fallback=contextClose??document.getElementById('process-detail-tabs-tab-'+activeTab);
    (trigger.isConnected&&trigger.getClientRects().length?trigger:fallback)?.focus({preventScroll:true});
  }
  function viewInstanceProcesses(instance:Instance){
    closeRowDetail();
    setSelectedInstance(instance.id);setCheckedInstances([]);setTab('processes');
  }
  function renderInstanceDrawerActions(instance:Instance,available:boolean){
    const reason=available&&detail?instanceStopReason(detail,instance):available?'':drawerStatus;
    return <>
      <Button size="sm" className="compact-button" disabled={!available} title={!available?reason:undefined}
        onClick={()=>viewInstanceProcesses(instance)}>查看进程</Button>
      {available&&applicationState?.quitInstances?.includes(instance.id)?<>
        <Button size="sm" className="compact-button" disabled={operationsDisabled} onClick={()=>void prepareQuit(instance.id)}>退出</Button>
        <Button size="sm" className="compact-button" disabled={operationsDisabled} onClick={()=>void prepareQuit(instance.id,true)}>重启</Button>
      </>:null}
      <Button size="sm" className="compact-button" disabled={operationsDisabled||!available||!instance.canTerminate}
        title={reason||undefined} onClick={()=>detail&&void prepare(detail,instance.id)}>结束实例</Button>
    </>;
  }

  function renderInstanceRowActions(instance:Instance){
    const canQuit=applicationState?.quitInstances?.includes(instance.id);
    const stop=()=>{if(detail)void prepare(detail,instance.id);};
    const stopDisabled=operationsDisabled||!instance.canTerminate;
    const reason=detail?instanceStopReason(detail,instance):'';
    return <div className="instance-row-actions">
      {instance.count>1?<Button size="sm" className="compact-button" onClick={()=>viewInstanceProcesses(instance)}>查看进程</Button>:null}
      {canQuit?<DropdownMenu showChevron label="更多" ariaLabel={`更多操作 · PID ${instance.root.pid}`} className="compact-button" items={[
        {id:'quit',label:'退出',disabled:operationsDisabled,onSelect:()=>void prepareQuit(instance.id)},
        {id:'restart',label:'重启',disabled:operationsDisabled,onSelect:()=>void prepareQuit(instance.id,true)},
        {id:'forceQuit',label:'强制退出',danger:true,disabled:operationsDisabled,onSelect:()=>void prepareQuit(instance.id,false,true)},
        {id:'stop',label:'结束实例',danger:true,disabled:stopDisabled,onSelect:stop},
      ]}/>:<Button size="sm" className="compact-button" disabled={stopDisabled} title={reason||undefined} onClick={stop}>结束</Button>}
    </div>;
  }

  function renderInstanceDetail(instance:Instance){
    const root=instance.root;
    const process=instanceRootProcess(instance);
    const service=process?serviceFor(process):undefined;
    const presentation=instance.presentation;
    const registrations=presentation?.services?.map(item=>[item.name,item.label,item.evidence].filter(Boolean).join(' · '))??[];
    if(service&&!presentation?.services?.some(item=>item.label===service.label))registrations.push(service.label);
    const {sources}=applicationIdentity({name:process?.name??detail?.name??'',appPath:detail?.appPath,presentation},applications);
    const sourceClues=sources.map(source=>[
      (source.appPath?applications[source.appPath]?.name:undefined)||source.name,source.evidence,source.appPath,
    ].filter(Boolean).join(' · ')).join('；');
    const project=process?.runtimeProject;
    const reason=currentDrawerInstance&&detail?instanceStopReason(detail,instance):'';
    return <Descriptions column={1} size="small" items={[
        {key:'root',label:'实例根进程',children:[process?.name,`PID ${root.pid}`,`UID ${root.uid}`].filter(Boolean).join(' · ')},
        {key:'path',label:'可执行文件',children:<PathValue>{root.executable}</PathValue>},
        {key:'start',label:'启动时间',children:root.started?formatTimestamp(root.started/1000, 'full'):'不可读取'},
        ...(currentDrawerInstance?[{key:'usage',label:'本次占用',
          children:`${instance.count} 个进程 · 足迹 ${bytes(instance.footprint)} · RSS ${bytes(instance.memory)} · CPU ${cpu(instance.cpu)}`}]:[]),
        ...(project?[
          {key:'project',label:'项目 / 工具',children:`${project.name} · ${project.evidence}`},
          {key:'project-root',label:'项目目录',children:<PathValue>{project.root}</PathValue>},
          {key:'entry',label:'入口文件',children:<PathValue>{project.entry}</PathValue>},
        ]:[]),
        ...(sourceClues?[{key:'sources',label:'来源线索',children:sourceClues}]:[]),
        ...(presentation?.name||service?[{key:'service',label:'服务名称',children:presentation?.name||service?.name}]:[]),
        ...(registrations.length?[{key:'registrations',label:'服务登记',children:registrations.join('；')}]:[]),
        ...(service?[{key:'service-policy',label:'服务策略',children:service.restartHint||restartLabel(service)}]:[]),
        ...(reason?[{key:'stop-reason',label:'结束限制',children:<span className="warning">{reason}</span>}]:[]),
    ]}/>;
  }

  const instanceColumns:TableColumnsType<Instance>=[
    {title:'运行实例',key:'root',render:(_,instance)=>{
      const process=instanceRootProcess(instance);
      const service=process?serviceFor(process):undefined;
      const name=instanceName(instance,process);
      const project=process?.runtimeProject;
      const clue=project?.entry?.split('/').at(-1)||project?.name||instance.root.executable.split('/').at(-1);
      const started=instance.root.started?`${shortStartTime.format(instance.root.started/1000)} 启动`:'启动时间不可读取';
      return <div>
        <div className="process-row-heading">
          <ListAction className="name-link" title={`${name} · 查看详情`} aria-haspopup="dialog" aria-expanded={instanceDetailsSelected(instance)}
            aria-controls={instanceDetailsSelected(instance)?rowDrawerId:undefined}
            onClick={event=>openRowDetail({kind:'instance',instance},event.currentTarget)}>{name}</ListAction>
          <span className="process-tag">PID {instance.root.pid}</span>
          {service?<ListAction className="process-tag" title={service.restartHint}
            onClick={()=>openServices({ids:[service.id]})}>后台服务</ListAction>:null}
          {!instance.canTerminate?<span className="process-tag warning">受保护</span>:null}
        </div>
        <div className="process-row-clue muted">{started}{clue?` · ${clue}`:''}</div>
      </div>;
    }},
    {title:'进程',dataIndex:'count',width:60,align:'right',render:(count)=><span className="numeric">{count}</span>},
    {title:'内存足迹',key:'footprint',width:100,align:'right',render:(_,instance)=><span className="numeric">{bytes(instance.footprint)}</span>},
    {title:'CPU',key:'cpu',width:65,align:'right',render:(_,instance)=><span className="numeric">{cpu(instance.cpu)}</span>},
    {title:'操作',key:'actions',width:152,render:(_,instance)=>renderInstanceRowActions(instance)},
  ];

  function renderProcessDetail(source:Process){
    const instance=detail?.instances?.find(item=>item.id===source.instanceId);
    const sourcePresentation=instance?.presentation;
    const service=serviceFor(source);
    const serviceName=sourcePresentation?.name||service?.name;
    const sourceClues=sourcePresentation?applicationIdentity({
      name:detail?.name??source.name,appPath:detail?.appPath,origin:detail?.origin,presentation:sourcePresentation,
    },applications).sourceText:'';
    const key=processKey(source);
    const labels=processLabels.get(key);
    const ownedTitles=linkedRows.filter(row=>row.liveOwners.some(owner=>processKey(owner)===key)).map(row=>row.title);
    const association=ownedTitles.length?`后台持有 ${ownedTitles.join('、')}`:
      labels?.join('、')||(!contexts?'尚未读取页面或对话映射':'当前采样未匹配页面或对话');
    return <>
      <Descriptions column={1} size="small" items={[
        ...(source.displayName?[{key:'binaryName',label:'可执行文件名',children:source.name}]:[]),
        {key:'role',label:'类型 / 归属',children:`${source.role} · ${source.attribution}`},
        ...(serviceName?[{key:'service-name',label:'服务名称',children:serviceName}]:[]),
        ...(sourcePresentation?.services?.length?[{key:'service-registration',label:'服务登记',children:sourcePresentation.services.map(service=>`${service.label} · ${service.evidence}`).join('；')}]
          :service?[{key:'service-registration',label:'服务登记',children:service.label}]:[]),
        ...(sourceClues?[{key:'source-hints',label:'来源线索',children:sourceClues}]:[]),
        {key:'path',label:'可执行文件',children:<PathValue>{source.executable}</PathValue>},
        {key:'launch-path',label:'启动路径',children:<PathValue fallback="—">{source.launchExecutable}</PathValue>},
        ...(source.terminalOwner?[{key:'terminal-owner',label:'终端来源线索',children:<PathValue suffix={` · PID ${source.terminalOwner.pid}`}>{source.terminalOwner.executable}</PathValue>}]:[]),
        {key:'cwd',label:'工作目录',children:<PathValue>{source.cwd}</PathValue>},
        ...(source.runtimeProject?[
          {key:'project',label:'项目 / 工具',children:`${source.runtimeProject.name} · ${source.runtimeProject.evidence}`},
          {key:'project-root',label:'项目目录',children:<PathValue>{source.runtimeProject.root}</PathValue>},
          {key:'project-entry',label:'Node 入口脚本',children:<PathValue fallback="未取得；按工作目录推断">{source.runtimeProject.entry}</PathValue>}
        ]:[]),
        {key:'parent',label:'当前父进程',children:source.ppid>0?`${source.parentName} · PID ${source.ppid}`:'不可读取'},
        {key:'instance-root',label:'实例根进程',children:instance?`PID ${instance.root.pid}`:'—'},
        {key:'responsible',label:'系统归属应用',children:source.responsible?<PathValue suffix={` · PID ${source.responsible.pid}`}>{source.responsible.executable}</PathValue>:'—'},
        {key:'avd',label:'虚拟设备',children:source.avd||'—'},
        {key:'start',label:'启动时间',children:source.started?formatTimestamp(source.started/1000, 'full'):'不可读取'},
        {key:'usage',label:'本次占用',children:`足迹 ${bytes(source.footprint)} · RSS ${bytes(source.memory)} · CPU ${source.exited||source.moved||permissionLimited(source)?'—':cpu(source.cpu)}`},
        ...(controls.contextKind?[{key:'contexts',label:'关联线索',children:association}]:[]),
      ]}/>
      {!source.exited&&source.protection?<p className="warning text-xs mt-2">{source.protection}</p>:null}
    </>;
  }

  const rowDrawerFooter=instanceInDrawer||processInDrawer?<DetailActions label="实例或进程操作" className="row-detail-actions">
    {processInDrawer&&controls.contextLabel?<Button size="sm" className="compact-button" onClick={()=>{
      closeRowDetail();setContextDetail(undefined);setSelectedInstance(undefined);setTab('pages');
    }}>{controls.contextLabel}</Button>:null}
    {detail&&controls.canOpen?<Button size="sm" className="compact-button" disabled={operationsDisabled||linksBusy}
      onClick={()=>void openApp(detail)}>打开</Button>:null}
    {instanceInDrawer?renderInstanceDrawerActions(instanceInDrawer,!!currentDrawerInstance):null}
    {processInDrawer?<Button size="sm" className="compact-button" disabled={processStopDisabled(processInDrawer)}
      title={drawerStatus==='运行中'?processInDrawer.protection||undefined:drawerStatus}
      onClick={()=>void prepare(processInDrawer)}>结束</Button>:null}
  </DetailActions>:null;

  function processTableOptions(related=false){
    const sortable=(key:ProcessSort)=>{
      if(related||lockedProcessKeys)return {};
      return {sorter:true,sortOrder:processSort.key===key?processSort.order:null};
    };
    const processColumns:TableColumnsType<Process>=[
      {title:'进程 / 来源',key:'name',render:(_,process)=>{
        const key=processKey(process);
        const service=serviceFor(process);
        const labels=processLabels.get(key);
        const path=process.runtimeProject?.entry??process.launchExecutable??process.executable;
        const clue=process.runtimeProject?.name||path.split('/').at(-1)||'';
        return <div className={process.exited?'exited':undefined}>
          <div className="process-row-heading">
            <ListAction className="name-link" title={`${processName(process)} · 查看详情`} aria-haspopup="dialog"
              aria-expanded={processDetailsSelected(process,related)}
              aria-controls={processDetailsSelected(process,related)?rowDrawerId:undefined}
              onClick={event=>openRowDetail({kind:'process',process,related},event.currentTarget)}>{processName(process)}</ListAction>
            {process.role&&process.role!=='进程'&&process.role!=='权限受限'&&(!service||process.role!=='后台服务')?<span className="process-tag">{process.role}</span>:null}
            {service?<ListAction className="text-link process-tag" title={service.restartHint}
              onClick={()=>openServices({ids:[service.id]})}>后台服务</ListAction>:null}
            {process.moved||process.exited?<span className="process-tag">{process.moved?'已移组':'已退出'}</span>:null}
            {permissionLimited(process)?<span className="process-tag warning" title="资源指标不可读取">权限受限</span>:null}
            {labels?.length?<span className="process-tag context-label" title={labels.join('、')}>关联 {labels.length}</span>:null}
          </div>
          <div className="process-row-clue muted" title={path||undefined}>PID {process.pid}{clue?` · ${clue}`:''}</div>
        </div>;
      }},
      {title:'内存足迹',key:'footprint',...sortable('footprint'),width:94,align:'right',render:(_,process)=><span className="numeric">{bytes(process.footprint)}</span>},
      {title:'RSS',key:'memory',...sortable('memory'),width:84,align:'right',render:(_,process)=><span className="numeric">{bytes(process.memory)}</span>},
      {title:'CPU',key:'cpu',...sortable('cpu'),width:71,align:'right',render:(_,process)=><span className="numeric">{process.exited||process.moved||permissionLimited(process)?'—':cpu(process.cpu)}</span>},
      {title:'操作',key:'action',width:64,render:(_,process)=>
        <Button size="sm" className="compact-button" aria-label={`结束 PID ${process.pid}`}
          disabled={processStopDisabled(process)} title={process.protection||undefined} onClick={()=>void prepare(process)}>结束</Button>},
    ];
    return {columns:processColumns,rowKey:processKey,
      rowClassName:(process:Process)=>processDetailsSelected(process,related)?'row-detail-selected':''};
  }
  const changeProcessSort:TableProps<Process>['onChange']=(_pagination,_filters,sorter,extra)=>{
    if(extra.action!=='sort'||lockedProcessKeys)return;
    const active=Array.isArray(sorter)?sorter[0]:sorter;
    const key=active?.columnKey;
    if(key==='footprint'||key==='memory'||key==='cpu')setProcessSort({key,order:active.order==='ascend'?'ascend':'descend'});
  };

  const contextColumns:TableColumnsType<ContextRow>=[
    {title:contexts?.kind==='codex'?'对话 / 工作进程':'标签 / 任务',key:'title',render:(_,row)=><div><ListAction className="name-link context-title" onClick={()=>inspectContext(row.id)}>{row.title}</ListAction><div className="muted text-xs mt-1 path context-path">{row.detail}</div><div className="muted text-xs mt-1">{row.processes.length?`${row.source} · PID ${row.processes.map(p=>p.pid).join('、')}`:'未发现可靠 PID 映射'}</div></div>},
    {title:contexts?.kind==='codex'?'子进程足迹':'进程足迹',key:'footprint',width:105,align:'right',render:(_,row)=><span className="numeric">{bytes(row.footprint)}{row.incomplete&&row.footprint!=null?' *':''}</span>},
    {title:'RSS',key:'rss',width:90,align:'right',render:(_,row)=><span className="numeric">{bytes(row.memory)}</span>},
    {title:'状态',key:'state',width:100,render:(_,row)=><Tag color={row.shared||row.ambiguous?'orange':row.liveProcesses.length?'blue':undefined}>{row.state}</Tag>},
    {title:'操作',key:'action',width:120,render:(_,row)=><div className="flex flex-wrap gap-1"><Button size="sm" className="compact-button" disabled={!row.processes.length} onClick={()=>inspectContext(row.id)}>进程</Button><Button size="sm" className="compact-button" disabled={api.preview||row.expired||!row.token||linksBusy||busy||!!plan} onClick={()=>detail&&row.token&&void openApp(detail,row.token)}>打开</Button></div>}
  ];
  // 锁定完整列表的顺序，搜索、快捷筛选或切换实例只改变可见行。
  const orderedProcesses=useMemo(()=>sortProcesses(detail?.processes??[],processSort.key,processSort.order,lockedProcessKeys),
    [detail?.processes,processSort,lockedProcessKeys]);
  const serviceKeys=processFilter==='service'?new Set(orderedProcesses.filter(process=>serviceFor(process)).map(processKey)):undefined;
  const visibleProcesses=filterProcesses(orderedProcesses,{query:processQuery,instanceId:selectedInstance,filter:processFilter,linked:contexts?processLabels:undefined,services:serviceKeys});
  const processCount=selectedInstance?orderedProcesses.filter(process=>process.instanceId===selectedInstance).length:orderedProcesses.length;
  const filteringProcesses=!!processQuery.trim()||processFilter!=='all';
  function showUnassigned(){
    setProcessFilter('unmapped');setProcessQuery('');setSelectedInstance(undefined);setTab('processes');
  }
  function inspectContext(id:string){
    setContextDetail(linkedRows.find(row=>row.id===id));
  }
  const processTab={
    key:'processes',label:<>进程 <ItemCount parentheses value={filteringProcesses?visibleProcesses.length:processCount} total={filteringProcesses?processCount:undefined}/></>,
    children:<>
      {selectedInstance?<div className="detail-toolbar flex flex-wrap items-center gap-1">
        <Tag>{activeInstance?`实例 PID ${activeInstance.root.pid}`:'实例已退出'}</Tag>
        <Button size="sm" variant="ghost" className="compact-button" onClick={()=>{setTab('instances');setSelectedInstance(undefined);}}>选择其他实例</Button>
        <Button size="sm" variant="ghost" className="compact-button" onClick={()=>setSelectedInstance(undefined)}>查看全部进程</Button>
      </div>:null}
      <Table<Process> className="detail-list-table" size="small" dataSource={visibleProcesses} {...processTableOptions()}
        onChange={changeProcessSort} sortDirections={processSortDirections} showSorterTooltip={{target:'sorter-icon'}}
        pagination={{pageSize:12,hideOnSinglePage:true,showSizeChanger:false,size:'small'}} scroll={{x:520,y:'100%'}}
        locale={{emptyText:filteringProcesses?<NoMatches title="没有匹配的进程" reset={()=>{setProcessQuery('');setProcessFilter('all');processSearch.current?.focus();}}/>:'没有匹配的进程',triggerDesc:'点击降序',triggerAsc:'点击升序'}}/>
    </>,
  };
  const instanceCount=detail?.instances?.length??0;
  const instanceTab={
    key:'instances',label:<>运行实例 <ItemCount parentheses value={instanceCount}/></>,
    children:<Table<Instance> className="detail-list-table instance-list-table" size="small" rowKey="id" columns={instanceColumns} dataSource={detail?.instances??[]}
      rowClassName={instance=>instanceDetailsSelected(instance)?'row-detail-selected':''}
      rowSelection={{selectedRowKeys:checkedInstances,preserveSelectedRowKeys:true,onChange:keys=>setCheckedInstances(keys.map(String)),
        getCheckboxProps:instance=>({disabled:!instance.canTerminate||operationsDisabled,'aria-label':`选择实例 PID ${instance.root.pid}`})}}
      pagination={{pageSize:8,hideOnSinglePage:true,showSizeChanger:false,size:'small'}} scroll={{x:560,y:'100%'}} locale={{emptyText:'暂无运行实例'}}/>,
  };
  const tabExtra=activeTab==='processes'?<div className="process-filters">
    <SearchInput ref={processSearch} containerClassName="search-field search-input" aria-label="搜索详情进程" placeholder="筛选进程名、PID、路径"
      value={processQuery} onChange={event=>setProcessQuery(event.target.value)} onClear={()=>setProcessQuery('')}/>
    <Select className="process-filter-select" aria-label="进程快捷筛选"
      options={processFilters.map(option=>({...option,disabled:option.value==='unmapped'&&!contexts}))}
      value={processFilter} onChange={value=>setProcessFilter(value as ProcessFilter)}/>
    {processFilter==='high'?<HelpPopover {...resourceHelp} label="高占用筛选口径" zIndex={1500}>足迹或 RSS 至少 512 MiB，或 CPU 至少占单核 25%。</HelpPopover>:null}
    <Button size="sm" variant="ghost" className="compact-button lock-process-order" aria-pressed={!!lockedProcessKeys}
      onClick={()=>setLockedProcessKeys(lockedProcessKeys?undefined:orderedProcesses.map(processKey))}>锁定顺序</Button>
  </div>:activeTab==='instances'&&checkedInstances.length?<div className="instance-selection-tools flex flex-wrap items-center gap-2">
    <span className="muted text-xs">已选 {checkedInstances.length} 个</span>
    <Button size="sm" variant="ghost" className="compact-button" onClick={()=>setCheckedInstances([])}>清除</Button>
    <Button size="sm" variant="danger" className="compact-button instance-selection-stop" disabled={instanceStopDisabled}
      title={controls.stopHint||undefined} onClick={previewInstanceStop}>结束所选</Button>
  </div>:undefined;
  const trendToggle=<Button ref={trendToggleRef} size="sm" variant="ghost" className="compact-button trend-toggle"
    aria-expanded={!trendCollapsed} aria-controls="process-detail-trend" onClick={toggleTrend}>
    {trendCollapsed?'展开趋势图':'收起趋势图'}
  </Button>;
  const detailTabs:NonNullable<TabsProps['items']>=instanceCount>1?[instanceTab,processTab]:[processTab,instanceTab];
  const detailActions:DropdownMenuItem[]=[
    ...(controls.canQuit?[
      {id:'restart',label:multipleGuiInstances&&!selectedInstance?'选择重启实例':selectedInstance?'重启此实例':'重启应用',disabled:operationsDisabled,onSelect:()=>void prepareQuit(selectedInstance,true)},
      {id:'forceQuit',label:multipleGuiInstances&&!selectedInstance?'选择强制退出实例':'强制退出',danger:true,disabled:operationsDisabled,onSelect:()=>void prepareQuit(selectedInstance,false,true)},
    ]:[]),
    {id:'stop',label:controls.canQuit&&controls.stopIds.length===1?'结束进程树':controls.stopLabel,danger:true,disabled:instanceStopDisabled,onSelect:previewInstanceStop},
    ...(detailStartup||detailAppPath?[{id:'startup',label:typeof detailStartup==='string'&&detailStartup.startsWith('homebrew.mxcl.')&&!detailServices.length?'自启动 / 后台服务':'自启动',onSelect:()=>setStartupScope(detailStartup??detailAppPath)}]:[]),
    ...(detailAppPath||detailServices.length?[{id:'services',label:detailServices.length?`后台服务 (${detailServices.length})`:'后台服务',onSelect:()=>openServices({appPath:detailAppPath,ids:detailServices.map(service=>service.id),name:detailIdentity?.name})}]:[]),
    ...(detailAppPath?[{id:'finder',label:'访达扩展',onSelect:()=>setFinderScope({appPath:detailAppPath})}]:[]),
  ];
  if(detail&&controls.contextLabel){
    const unassigned=filterProcesses(detail.processes,{filter:'unmapped',linked:processLabels});
    const contextTab=controls.contextKind==='codex'
      ?<CodexContexts contexts={contexts} rows={linkedRows}
        unassigned={unassigned}
        busy={linksBusy} canOpen={!operationsDisabled&&!linksBusy} read={query=>void loadContexts(detail.id,{query})}
        inspect={inspectContext} open={token=>void openApp(detail,token)} showUnassigned={showUnassigned}/>
      :<>
        <div className="detail-toolbar flex flex-wrap items-center gap-2">
          <Button size="sm" className="compact-button" disabled={linksBusy||!detail.appPath||!!plan} onClick={()=>void loadContexts(detail.id)}>
            {linksBusy?'读取中…':contexts?'重新读取关联':'读取标签'}
          </Button>
          <Button size="sm" className="compact-button" disabled={api.preview||linksBusy||!!plan}
            onClick={()=>void loadContexts(detail.id,{arcTasks:true})}>读取 Arc 任务管理器</Button>
          <div className="ml-auto">
            <HelpPopover {...resourceHelp} label="标签页统计范围" zIndex={1500}>
              <div className="resource-help-list">
                <div><strong>数据来源</strong> 从 Arc 原生任务管理器读取标题与 PID，需要 FlowHub 辅助功能权限。</div>
                <div><strong>范围限制</strong> 未匹配的隐私窗口、子框架和扩展不绑定到普通标签；映射五分钟失效，PID 变化不沿用。</div>
                {contexts?.hint?<div><strong>补充说明</strong> {contexts.hint}</div>:null}
              </div>
            </HelpPopover>
          </div>
        </div>
        {contexts?.diagnostics&&contexts.diagnostics.state!=='ready'?<Alert type="warning" showIcon title={contexts.diagnostics.hint}
          className="detail-toolbar" action={contexts.diagnostics.state==='permission-required'
            ?<Button size="sm" className="compact-button" disabled={api.preview}
              onClick={()=>void api.invoke('accessibility_settings').catch(error=>setContextError(displayError(error)))}>打开辅助功能设置</Button>
            :undefined}/>:null}
        {contexts?.diagnostics?.state==='ready'&&contexts.diagnostics.partial?<p className="detail-toolbar muted text-xs">
          已读取 {contexts.diagnostics.readTasks??0} 条当前可访问任务。需要时在 Arc 任务管理器中滚动后重新读取。
        </p>:null}
        {contexts?<>
          <div className="detail-toolbar flex flex-wrap items-center gap-2">
            <SearchInput containerClassName="search-field search-input" aria-label="搜索页面与对话" placeholder="搜索标题、项目目录或 PID"
              value={contextQuery} onChange={event=>setContextQuery(event.target.value)} onClear={()=>setContextQuery('')}/>
            <label className="flex items-center gap-2 text-xs">
              <Switch aria-label="只看已关联" checked={linkedOnly} onChange={setLinkedOnly}/>只看已关联
            </label>
          </div>
          <div className="detail-toolbar flex flex-wrap items-center gap-2 muted text-xs">
            <span>{linkedRows.filter(row=>row.liveProcesses.length).length} 项已关联 · {unassigned.length} 个应用进程未关联</span>
            <span>采集于 {formatTimestamp(contexts.diagnostics?.at??contexts.at)}</span>
            <Button size="sm" variant="ghost" className="compact-button" onClick={showUnassigned}>查看未关联进程</Button>
          </div>
          {contexts.diagnostics?.unreadable?<p className="detail-toolbar warning text-xs">{contexts.diagnostics.unreadable} 个工作进程的标记不可读取。</p>:null}
          {contexts.diagnostics?.unmatchedTasks?<p className="detail-toolbar muted text-xs">{contexts.diagnostics.unmatchedTasks} 条任务未绑定到普通标签。</p>:null}
          <Table<ContextRow> className="detail-list-table" size="small" rowKey="id" columns={contextColumns} dataSource={visibleContexts}
            pagination={{pageSize:10,hideOnSinglePage:true,showSizeChanger:false,size:'small'}} scroll={{x:720,y:'100%'}}
            locale={{emptyText:linkedOnly?'暂无已关联的工作进程':'暂无匹配的页面或对话'}}/>
        </>:<p className="muted text-xs">先读取标签，或读取任务管理器以关联标签进程。</p>}
      </>;
    detailTabs.push({key:'pages',label:controls.contextLabel,children:contextTab});
  }

  const pausedServiceCount=background.data?.services.filter(service=>service.paused).length??0;
  const scriptRunningCount=data?.scriptRunningCount??0;
  const managementCount=pausedServiceCount+scriptRunningCount;
  const helperNeedsAttention=!!privilegedEnableLabel&&(helperStatus!=='notRegistered'||system);
  const managementLabel=managementCount?`系统管理 (${managementCount})`:'系统管理';
  const helperLabel=`系统监控服务（${privilegedBusy?'处理中…':privilegedStatusLabels[helperStatus]??'状态未知'}）`;
  const privilegedMenuDisabled=api.preview||privilegedBusy||!!privilegedFailure;
  const privilegedMenuItems:DropdownMenuItem[]=[];
  if(privilegedStatus||hasOtherUserProcesses||system){
    if(privilegedEnableLabel)privilegedMenuItems.push({id:'privileged-enable',label:`${helperLabel} · ${privilegedEnableLabel}`,
      disabled:privilegedMenuDisabled||!!privilegedStatus?.checking||!!privilegedStatus?.stale,onSelect:()=>confirmPrivileged('enable')});
    if(helperInstalled)privilegedMenuItems.push({id:'privileged-disable',label:`${privilegedEnableLabel?'系统监控服务':helperLabel} · 停用并卸载`,
      disabled:privilegedMenuDisabled,danger:true,onSelect:()=>confirmPrivileged('disable')});
    if(!privilegedEnableLabel&&!helperInstalled)privilegedMenuItems.push({id:'privileged-status',label:helperLabel,disabled:true,onSelect:()=>{}});
  }
  const relatedProcessTable=rowDetail?{
    ...processTableOptions(true),size:'small' as const,scroll:{x:680},
    pagination:{pageSize:8,hideOnSinglePage:true,showSizeChanger:false,size:'small' as const},
  }:undefined;
  const ownerThreadCounts=rowDetail?.liveOwners.length?codexOwnerThreadCounts(linkedRows):undefined;
  const stale=!!data&&(data.stale||!!data.at&&Date.now()-data.at>20000);
  return <main className="monitor fh-workspace p-3 md:p-4">
    <PageHeader className="monitor-toolbar">
      {api.widget?<h1 className="monitor-heading">资源监控</h1>:null}
      <div className="monitor-sample">
        {!api.preview&&<StatusDot className="live-dot" tone={stale?'warning':!data?.at?'neutral':'positive'}/>}
        <span className="muted text-xs">{api.preview?'只读模拟数据，结束与应用跳转已禁用。':data?.at?`本机 · ${formatTimestamp(data.at)} 更新 · ${stale?'采样已过期':data.sampling?'采样中':`每 ${data.interval||5} 秒采样`}`:'正在等待首次采样'}</span>
        <RefreshButton className="compact-button" loading={refreshing} onRefresh={()=>refresh(true)}/>
      </div>
      <div className="monitor-actions">
        <DropdownMenu showChevron label={managementLabel} ariaLabel={helperNeedsAttention?`系统管理 · ${helperLabel}`:'系统管理'}
          className={`compact-button monitor-management-menu${helperNeedsAttention?' monitor-management-attention':''}`} items={[
            {id:'services',label:`后台服务${pausedServiceCount?` (${pausedServiceCount} 已暂停)`:''}`,onSelect:()=>openServices()},
            {id:'startup',label:'自启动',onSelect:()=>setStartupScope('all')},
            {id:'finder',label:'访达扩展',onSelect:()=>setFinderScope({})},
            {id:'scripts',label:`脚本来源${scriptRunningCount?` (${scriptRunningCount})`:''}`,onSelect:()=>setScriptsOpen(true)},
            ...privilegedMenuItems,
          ]}/>
        {!api.widget?<Button size="sm" className="compact-button monitor-desktop-action" disabled={api.preview} onClick={()=>void api.invoke('flowhub_status').catch(e=>setError(displayError(e)))}>本机概览</Button>:null}
      </div>
    </PageHeader>
    {privilegedFailure?<div className="privileged-notice">
      <div className="min-w-0 flex-1">
        <p role="status"><strong>{privilegedFailure.action==='enable'?'安装或升级结果尚未确认':'卸载结果尚未确认'}</strong>
          {' · '}{errorText(privilegedFailure.error)}{' 若认证窗口仍打开，请先完成或取消认证。'}</p>
        <RequestDetails error={privilegedFailure.error}/>
      </div>
      <div className="flex flex-wrap gap-1">
        <Button size="sm" className="compact-button" disabled={privilegedBusy||privilegedChecking} onClick={()=>void privilegedCheck.current()}>{privilegedChecking?'核实中…':'核实状态'}</Button>
        {canRetryPrivilege?<Button size="sm" className="compact-button" disabled={api.preview||privilegedBusy||privilegedChecking}
          onClick={()=>confirmPrivileged(privilegedFailure.action)}>{privilegedFailure.action==='enable'?'重新授权安装':'重试卸载'}</Button>:null}
      </div>
    </div>:null}
    {privilegedWarning?<div className="privileged-notice"><div className="min-w-0">
      <p role="status">{privilegedWarning instanceof Error?'授权状态暂未更新，稍后会自动重试。':''}{errorText(privilegedWarning)}</p>
      <RequestDetails error={privilegedWarning}/>
    </div></div>:null}
    {error?<Alert type="error" showIcon title={errorText(error)} description={error instanceof RequestError?<RequestDetails error={error}/>:undefined} className="mb-3"/>:null}
    {actionNotice?<Alert type="success" showIcon title={actionNotice} className="mb-3"/>:null}
    {stale?<Alert type="warning" showIcon title="数据已过期，请刷新后再操作。" className="mb-3"/>:null}
    <Toolbar appearance="plain" label="应用筛选" className="mb-3">
      <SearchInput searchShortcut ref={rankingSearch} containerClassName="search-field search-input" aria-label="搜索应用、进程、PID 或路径" maxLength={4096} placeholder="搜索应用、进程、PID 或路径"
        value={query} onChange={event=>setQuery(event.target.value)} onClear={()=>setQuery('')}/>
      <label className="flex items-center gap-2 muted text-xs" title="同步应用到桌面卡片"><Switch aria-label="包含系统进程" checked={system} loading={viewSaving} disabled={!data} onChange={includeSystem=>void changeView({includeSystem})}/>包含系统进程</label>
      <div className="flex items-center gap-1.5 muted text-xs ml-auto">
        <span>{groups.length} 个应用与工具</span>
        <HelpPopover {...resourceHelp} label="统计口径与监控范围">
          <span className="resource-help-list">
            <span><strong>采样</strong>默认每 5 秒采样；* 表示部分可读。</span>
            <span><strong>内存</strong>活跃足迹接近活动监视器占用；RSS 为当前常驻；系统记账作应用级参考，三者不可相加，也不等于结束后的释放量。</span>
            <span><strong>CPU</strong>排行按单核 100% 计（多核可超 100%），整机 CPU 上限为 100%。</span>
            <span><strong>关联</strong>页面与对话可能共享进程，结束时以确认框为准。</span>
          </span>
        </HelpPopover>
      </div>
    </Toolbar>
    <Table<GroupSummary> className="ranking-table" size="small" rowKey="id" columns={columns} dataSource={groups} onChange={changeSort} sortDirections={['descend','ascend','descend']} showSorterTooltip={{target:'sorter-icon'}} loading={!data&&!error} scroll={{x:430}} pagination={{pageSize:20,hideOnSinglePage:true,showSizeChanger:false,size:'small'}} locale={{emptyText:query?<NoMatches title="没有匹配的应用或进程" label="清空搜索" reset={()=>{setQuery('');rankingSearch.current?.focus();}}/>:'暂无应用数据',triggerDesc:'点击降序',triggerAsc:'点击升序'}}/>

    <Modal title={<span className="sr-only">{detailIdentity?.name??detail?.name??'进程详情'}</span>}
      open={!!detailId} mask={{closable:false}} onCancel={closeDetail} closable={false} keyboard={!rowDrawer&&!rowDetail}
      focusable={{trap:!rowDrawer&&!rowDetail}}
      footer={null} width={1040} centered className="detail-modal process-detail-modal">
      <header className="detail-header">
        <div className="detail-header-content">
          {detail?<>
            <div className="app-identity detail-title">
              <AppMark name={detailIdentity?.name??detail.name} iconKey={detail.iconKey}
                application={detail.appPath?applications[detail.appPath]:undefined}/>
              <div className="min-w-0">
                <div className="detail-title-name fh-page-title" title={detailIdentity?.name??detail.name}>{detailIdentity?.name??detail.name}</div>
                <div className="muted text-xs font-normal leading-[14px]">{detail.instances?.length??0} 实例 · {detail.processes.filter(p=>!p.exited&&!p.moved).length} 进程</div>
              </div>
            </div>
            <div className="detail-lifecycle flex flex-wrap items-center gap-[4px]" role="group" aria-label="应用生命周期">
              {controls.canOpen?<Button size="sm" className="compact-button detail-open" disabled={operationsDisabled||linksBusy}
                onClick={()=>void openApp(detail)}>打开应用</Button>:null}
              {controls.canQuit&&instanceCount>0?<Button size="sm" className="compact-button" disabled={operationsDisabled}
                onClick={()=>void prepareQuit(selectedInstance)}>{!selectedInstance&&multipleGuiInstances?'选择退出实例':selectedInstance?'退出此实例':'退出应用'}</Button>:null}
              {detailActions.length===1
                ? <Button size="sm" variant={detailActions[0].danger?'danger':'ghost'} className="compact-button detail-stop"
                    disabled={detailActions[0].disabled} onClick={detailActions[0].onSelect}>{detailActions[0].label}</Button>
                : <DropdownMenu showChevron label="更多" ariaLabel="更多应用操作" className="compact-button detail-more" items={detailActions}/>}
            </div>
          </>:detailId?<p role="status" className="muted">{error?`详情读取失败：${errorText(error)}`:detailSelection.current.sample?'应用已退出。':'正在读取进程详情…'}</p>:null}
        </div>
        <div className="detail-header-close">
          <Button size="sm" variant="ghost" aria-label="关闭详情" title="关闭详情" className="detail-close-button" onClick={closeDetail}>
            <Icon name="close" size={14}/>
          </Button>
        </div>
      </header>
      {followingRestart?<div className="detail-restart-wait" role="status"><strong>正在等待新实例</strong><p className="muted">旧实例已退出。采集到新进程后会显示它的详情。</p></div>:detail?<>
        <div className={`detail-overview${trendCollapsed?' detail-overview--collapsed':''}`}>
          <div className="detail-summary">
            <div className="detail-summary-tools flex flex-wrap items-center justify-between gap-2">
              <span className="muted text-xs">{selectedInstance?'当前实例':'资源概览'}</span>
              <div className="flex items-center gap-1 ml-auto">
                <HelpPopover {...resourceHelp} label="口径与归组" zIndex={1500}>
                  <div className="resource-help-list">
                    <div><strong>系统归属记账</strong> <span className="numeric font-medium text-[var(--fh-text)]">{detailAccounting?.text}</span>。{detailAccounting?.hint}{detail.systemAccounting?.shared?'此资源组由多条记录共享。':''}</div>
                    <div><strong>归组依据</strong> {groupingBasis}</div>
                    <div><strong>统计与退出</strong> 活跃足迹按当前分组进程统计。正常退出走应用自身流程（可能提示保存）；结束范围以确认框为准。</div>
                    {registeredServices.length?<div><strong>服务登记</strong> {registeredServices.map(service=>service.label===service.name?service.name:`${service.name}（${service.label}）`).join('、')}</div>:null}
                  </div>
                </HelpPopover>
                {trendCollapsed?trendToggle:null}
              </div>
            </div>
            <dl className="detail-metrics" aria-label={selectedInstance?'实例资源用量':'应用资源用量'}>
              <div><dt>{selectedInstance?'实例活跃足迹':'活跃进程足迹'}</dt><dd className="numeric">{bytes(shownStats?.footprint)}{shownStats?.footprintIncomplete?' *':''}</dd></div>
              <div><dt>RSS</dt><dd className="numeric">{bytes(shownStats?.memory)}{shownStats?.incomplete?' *':''}</dd></div>
              <div><dt>CPU</dt><dd className="numeric">{detail.processes.length>0&&detail.processes.every(permissionLimited)?'—':cpu(shownStats?.cpu)}</dd></div>
            </dl>
          </div>
          <div id="process-detail-trend" className="min-w-0" hidden={trendCollapsed}>
            <ResourceHistory key={detail.id} api={api} groupId={detail.id} headerAction={trendCollapsed?undefined:trendToggle}/>
          </div>
        </div>
        <div className="detail-notices">
          {detailHint?<p className="muted text-xs">{detailHint}</p>:null}
          {trendPreferenceError?<p role="status" className="warning text-xs">{trendPreferenceError}</p>:null}
          {detail.processes.some(p=>!p.exited&&!p.moved&&(permissionLimited(p)||(p.memory==null&&p.footprint==null)))?<p role="status" className="warning text-xs">部分进程指标无法读取。</p>:null}
          {contextError?<Alert type="error" title={errorText(contextError)} description={contextError instanceof RequestError?<RequestDetails error={contextError}/>:undefined}/>:null}
          {error?<Alert type="error" title={errorText(error)} description={error instanceof RequestError?<RequestDetails error={error}/>:undefined}/>:null}
          {actionNotice?<Alert type="success" title={actionNotice}/>:null}
        </div>
        <Tabs className="detail-tabs" classNames={{body:'detail-tab-body',content:'detail-tab-panel'}}
          id="process-detail-tabs" activeKey={activeTab} destroyOnHidden tabBarExtraContent={tabExtra}
          onChange={key=>{setTab(key);if(key!=='processes')setSelectedInstance(undefined);}} items={detailTabs}/>
      </>:null}
    </Modal>

    <Modal title={rowDetail?.title??'关联进程'} open={!!rowDetail} mask={{closable:false}} onCancel={()=>setContextDetail(undefined)}
      keyboard={!rowDrawer} focusable={{trap:!rowDrawer}} footer={null} width={950} className="detail-modal context-detail-modal" zIndex={1100}
      styles={{body:{height:'min(550px,calc(100dvh - 170px))',overflow:'auto'}}}>
      {rowDetail?<>
        {contexts?.kind==='codex'&&rowDetail.detail?<div className="context-detail-directory text-xs mb-2">
          <span className="muted">对话目录</span><PathValue>{rowDetail.detail}</PathValue>
        </div>:null}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <Tag>{rowDetail.source}</Tag>
          <span className="numeric">{contexts?.kind==='codex'?'工作进程足迹':'足迹'} {bytes(rowDetail.footprint)} · RSS {bytes(rowDetail.memory)} · CPU {cpu(rowDetail.cpu)}</span>
        </div>
        {rowDetail.shared||rowDetail.ambiguous?<Alert type="warning" showIcon title={rowDetail.shared?'同一进程承载多个标签，结束可能影响它们；各标签显示的进程占用不能相加。':'存在同名标签，无法确定唯一跳转目标。此处只展示任务管理器报告的进程。'} className="mb-3"/>:null}
        {contexts?.kind==='codex'?<h3 className="context-detail-heading">工作进程</h3>:null}
        <p className="muted text-xs mb-2">{contexts?.kind==='codex'?'按对话 ID 统计工作进程。':'按任务管理器 PID 关联；没有把整个应用占用分摊给标签。'} 新进程需重新读取关联。</p>
        <Table<Process> {...relatedProcessTable} dataSource={rowDetail.liveProcesses}
          locale={{emptyText:rowDetail.expired?'映射已过期，请重新读取':'没有仍在运行的关联进程'}}/>
        {ownerThreadCounts?<section className="mt-3" aria-label="后台持有服务进程">
          <div className="flex items-center gap-1">
            <h3 className="context-detail-heading">后台持有服务进程</h3>
            <HelpPopover {...resourceHelp} label="后台持有服务进程统计口径" zIndex={1500}>
              足迹按服务 PID 统计。同一 PID 持有多条对话时，这些对话共享该进程的内存，无法按条平分。
            </HelpPopover>
          </div>
          <ul className="muted text-xs mb-2">
            {rowDetail.liveOwners.map(owner=>{
              const key=processKey(owner);
              const {label}=codexOwnerFootprintLabel(owner,ownerThreadCounts.get(key)??1);
              return <li key={key} className="numeric">PID {owner.pid} · {label}</li>;
            })}
          </ul>
          <Table<Process> {...relatedProcessTable} dataSource={rowDetail.liveOwners}/>
        </section>:null}
        {error?<Alert type="error" title={errorText(error)} description={error instanceof RequestError?<RequestDetails error={error}/>:undefined} className="mt-3"/>:null}
        {actionNotice?<Alert type="success" title={actionNotice} className="mt-3"/>:null}
      </>:null}
    </Modal>

    <Drawer id={rowDrawerId} className="row-detail-drawer" {...resourceDrawerProps({compact:true,restoreFocus:false})} zIndex={1200}
      open={rowDrawerOpen} onClose={closeRowDetail} afterOpenChange={rowDrawerVisibilityChanged}
      title={instanceInDrawer?`${instanceName(instanceInDrawer,drawerInstanceRoot)} · PID ${instanceInDrawer.root.pid}`:
        processInDrawer?`${processName(processInDrawer)} · PID ${processInDrawer.pid}`:'详情'}
      footer={rowDrawerFooter}>
      <div className="resource-drawer-list row-detail-scroll" role="region" aria-label="详情属性" tabIndex={0}>
        <div className="row-detail-status" role="status">
          <Tag className={drawerStatus==='运行中'?'row-status-running':'row-status-ended'}>{drawerStatus}</Tag>
          {drawerStatus==='运行中'&&(instanceInDrawer&&!instanceInDrawer.canTerminate||processInDrawer?.protected)
            ?<Tag className="row-status-ended">{processInDrawer&&permissionLimited(processInDrawer)?'权限受限':'受保护'}</Tag>:null}
        </div>
        {instanceInDrawer?renderInstanceDetail(instanceInDrawer):processInDrawer?renderProcessDetail(processInDrawer):null}
        {contextError?<Alert type="error" className="mt-2" title={errorText(contextError)} description={contextError instanceof RequestError?<RequestDetails error={contextError}/>:undefined}/>:null}
        {error?<Alert type="error" className="mt-2" title={errorText(error)} description={error instanceof RequestError?<RequestDetails error={error}/>:undefined}/>:null}
        {actionNotice?<Alert type="success" className="mt-2" title={actionNotice}/>:null}
      </div>
    </Drawer>

    <Modal {...confirmationProps(busy)} title={quitPlan?`${quitVerb} ${applicationIdentity({name:quitPlan.name,appPath:quitPlan.appPath},applications).name}${quitPlan.root?` · PID ${quitPlan.root.pid}`:''}？`:`${quitVerb}此实例？`} open={!!quitPlan} onCancel={()=>{if(!busy)setQuitPlan(undefined);}} onOk={()=>void executeQuit()} okText={busy&&quitPlan?.restart?'等待应用退出…':remaining>0?`确认${quitVerb}此实例`:'确认已过期'} okButtonProps={{danger:true,disabled:api.preview||remaining<=0}} zIndex={1300}>
      {quitPlan?.force?<Alert type="warning" showIcon title="强制退出只针对主进程。未保存内容可能丢失，后台任务可能继续运行。" className="mb-3"/>:
        <p className="mb-3">应用可能提示保存内容，也可能关闭其管理的连接或任务。</p>}
      {quitPlan?.restart?<p className="mb-3">所选实例正常退出后会重新打开应用，后台服务可能继续运行。</p>:null}
      <p className="muted text-xs">主进程 {quitPlan?.targets.map(target=>`PID ${target.pid}`).join('、')} · 剩余 {remaining} 秒</p>
    </Modal>

    <Modal {...confirmationProps(busy)} title={plan?.scope?.kind==='instances'?`结束这 ${plan.scope.instances?.length} 个运行实例？`:plan?.scope?.kind==='instance'?(force?'强制结束此运行实例？':'结束此运行实例？'):(force?'强制结束此进程？':'结束此进程？')}
      open={!!plan} className="terminate-review"
      onCancel={()=>{if(!busy)setPlan(undefined);}} onOk={()=>void execute()} okText={remaining>0?force?'确认强制结束':'确认结束':'确认已过期'} okButtonProps={{danger:true,disabled:api.preview||remaining<=0}} zIndex={1300}>
      <div className="shrink-0">
        {plan?.scope?.kind==='instance'?<p className="mb-3"><strong>{plan.scope.name} · 根进程 PID {plan.scope.root?.pid}</strong></p>:plan?.scope?.kind==='instances'?<p className="mb-3"><strong>{plan.scope.name} · {plan.scope.instances?.length} 个运行实例</strong><br/>根进程 {plan.scope.instances?.map(i=>`PID ${i.root.pid}`).join('、')}</p>:null}
        <Alert type="warning" showIcon title={force?'立即终止进程，未保存内容可能丢失。':'结束下列进程可能关闭关联页面、连接或任务。'} className="mb-3"/>
        {plan?.scope?.webkitMainOnly?<p className="muted text-xs mb-3">含受保护 WebKit 辅助进程的实例只结束应用主进程。</p>:null}
        <label className="flex items-center gap-2 mb-3"><Switch aria-label="强制结束" checked={force} onChange={setForce} disabled={busy}/>强制结束<span className="muted text-xs">无响应时使用</span></label>
        <p className="muted text-xs mb-3">{plan?.targets.length??0} 个进程 · 剩余 {remaining} 秒</p>
      </div>
      <div className="confirm-targets" role="region" aria-label="将结束的进程" tabIndex={0}>{plan?.targets.map(p=><div key={`${p.pid}:${p.started}`} className="confirm-target"><strong>{processName(p)}</strong><span className="muted text-xs">PID {p.pid} · 足迹 {bytes(p.footprint)} · RSS {bytes(p.memory)}</span><span className="path muted text-xs">{p.executable}</span></div>)}</div>
    </Modal>
    {privilegeReview}
    {servicesOpen?<BackgroundServices api={api} data={background.data} error={background.error} scope={servicesScope} onClose={()=>setServicesOpen(false)} onRefresh={background.refresh} withOperation={background.withOperation} onChanged={()=>void refresh(true)} onAuthorize={()=>{setServicesOpen(false);confirmPrivileged('enable');}}/>:null}
    {startupScope?<StartupSettings api={api} scope={startupScope==='all'?undefined:startupScope}
      rootAccess={privilegedBusy||!privilegedStatus||privilegedStatus.stale||privilegedStatus.warning||privilegedWarning||privilegedStatus.status==='unreachable'?'checking':privilegedStatus.vivoStartupControl?'ready':privilegedStatus.checking?'checking':privilegedStatus.vivoStartupSupported?'authorize':'upgrade'}
      onAuthorize={()=>{setStartupScope(undefined);confirmPrivileged('enable');}} onStopped={()=>void refresh(true)}
      onClose={()=>setStartupScope(undefined)}/>:null}
    {finderScope?<FinderExtensions api={api} appPath={finderScope.appPath} onClose={()=>setFinderScope(undefined)} onChanged={()=>void refresh(true)}/>:null}
    {scriptsOpen?<ScriptDrawer api={api} selectedEventId={scriptEventId} onClose={()=>setScriptsOpen(false)}/>:null}
  </main>;
}
