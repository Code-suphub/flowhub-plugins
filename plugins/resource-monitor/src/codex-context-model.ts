import {bytes,processKey} from './model';
import type {ContextRow} from './model';
import type {Process} from './types';

function summarizeSharedProcesses(processes:Process[]) {
  const measured=processes.flatMap(process=>process.footprint==null?[]:[process.footprint]);
  return {
    processes,
    footprint:measured.length||!processes.length?measured.reduce((total,value)=>total+value,0):null,
    incomplete:measured.length>0&&measured.length<processes.length,
  };
}

export function splitCodexUnassignedProcesses(unassigned:readonly Process[],rows:readonly ContextRow[]) {
  const liveRows=rows.filter(row=>!row.expired);
  const owners=new Set(liveRows.flatMap(row=>row.liveOwners.map(processKey)));
  // A linked worker can still be an intermediate parent of an unassigned process.
  const current=new Map([...unassigned,...liveRows.flatMap(row=>row.liveProcesses),...liveRows.flatMap(row=>row.liveOwners)]
    .map(process=>[process.pid,process]));
  const servicePids=new Set([...current.values()].filter(process=>owners.has(processKey(process))||
    (process.executable.includes('/codex-cli/')&&process.executable.endsWith('/codex'))).map(process=>process.pid));

  function belongsToService(process:Process) {
    const visited=new Set<number>();
    let ancestor:Process|undefined=process;
    while(ancestor&&!visited.has(ancestor.pid)){
      if(servicePids.has(ancestor.pid))return true;
      visited.add(ancestor.pid);
      ancestor=current.get(ancestor.ppid);
    }
    return false;
  }

  const groups={rendering:[] as Process[],services:[] as Process[],application:[] as Process[]};
  for(const process of unassigned){
    if(process.role==='渲染进程'||process.role==='GPU')groups.rendering.push(process);
    else if(belongsToService(process))groups.services.push(process);
    else groups.application.push(process);
  }
  return {
    rendering:summarizeSharedProcesses(groups.rendering),
    services:summarizeSharedProcesses(groups.services),
    application:summarizeSharedProcesses(groups.application),
  };
}

export function codexOwnerThreadCounts(rows:readonly ContextRow[]) {
  const threadsByOwner=new Map<string,Set<string>>();
  for(const row of rows){
    if(row.expired)continue;
    for(const owner of row.liveOwners){
      const key=processKey(owner);
      const threads=threadsByOwner.get(key)??new Set<string>();
      threads.add(row.id);
      threadsByOwner.set(key,threads);
    }
  }
  return new Map([...threadsByOwner].map(([key,threads])=>[key,threads.size]));
}

export function codexOwnerFootprintLabel(owner:Process,ownerThreadCount:number) {
  const footprint=bytes(owner.footprint);
  const service=`PID ${owner.pid} 的服务进程足迹${owner.footprint==null?'暂不可读':`为 ${footprint}`}。`;
  return ownerThreadCount>1?{
    label:`共享 ${ownerThreadCount} 条 · ${footprint}`,
    description:`${service}这 ${ownerThreadCount} 条对话共享该进程内存，无法按条平分。`,
  }:{
    label:`1 条 · ${footprint}`,
    description:`${service}当前持有 1 条对话。`,
  };
}
