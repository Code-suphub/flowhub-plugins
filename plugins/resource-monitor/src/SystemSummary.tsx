import type {ReactNode} from 'react';
import {resourceHelp} from './helpProps';
import {HelpPopover} from '@flowhub/plugin-common/react';
import { ListAction, formatGiB, FormSection,SegmentedControl} from '@flowhub/plugin-common/react';
import {summaryLayouts} from './card-preferences';
import {systemHistoryViews,type SystemHistoryView} from './history-model';
import {bytes,cpu,startupDiskDisplay} from './model';
import type {SummaryLayout,SystemInfo} from './types';

export function SummaryLayoutPicker({value,disabled=false,onChange}:{value:SummaryLayout;disabled?:boolean;onChange:(value:SummaryLayout)=>void}) {
  return <FormSection appearance="plain" legend="整机摘要布局">
    <div className="widget-layout-picker">
      <SegmentedControl className="widget-setting-options" label="整机摘要布局"
        options={summaryLayouts} value={value} disabled={disabled} onChange={onChange}/>
      <div>
        <HelpPopover {...resourceHelp} maxWidth={300} label="整机摘要布局说明">
          <div className="resource-help-list">
            <div><strong>自适应规则</strong> 同一桌面有本机概览时隐藏摘要。单独显示时，宽度达到 400px 后分栏，较窄时显示两行。手动选择可始终显示摘要。</div>
            <div><strong>内存与 Swap</strong> 物理内存为已用／总容量，Swap 单独显示；足迹含压缩与换出，不可相加作整机内存。</div>
            <div><strong>CPU 口径</strong> 整机 CPU 上限 100%；列表 CPU 仍按单核 100% 计。</div>
            <div><strong>启动盘</strong> 已用按总容量减去当前可用空间计算，包含 APFS 容器中其他共享卷的占用。</div>
          </div>
        </HelpPopover>
      </div>
    </div>
  </FormSection>;
}

type OpenHistory=(view:SystemHistoryView)=>void;
function HistoryLabel({view,onOpenHistory,className,title,children}:{view:SystemHistoryView;onOpenHistory?:OpenHistory;className?:string;title?:string;children:ReactNode}) {
  if(!onOpenHistory)return <span className={className} title={title}>{children}</span>;
  const label=`查看${systemHistoryViews[view].label}历史曲线`;
  return <ListAction appearance="row" className={className?`widget-history-trigger ${className}`:'widget-history-trigger'} aria-label={label}
    title={title?`${title} · ${label}`:label} onClick={()=>onOpenHistory(view)}>{children}</ListAction>;
}

export function SystemSummary({system,layout,onOpenHistory}:{system?:SystemInfo;layout:SummaryLayout;onOpenHistory?:OpenHistory}) {
  const gib=1024**3;
  const valid=(value:number|null|undefined):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=0;
  const total=system?.totalMemory,used=system?.usedMemory;
  const usedText=formatGiB(used,'B');
  const totalText=valid(total)&&total>0?formatGiB(total,'B',total%gib===0?0:1):'—';
  const cpuText=valid(system?.cpuUsage)?cpu(system.cpuUsage):'—';
  const swapText=bytes(system?.swapUsed);
  const disk=startupDiskDisplay(system?.startupDisk);
  return <section className="widget-system-summary" data-layout={layout} aria-label="整机资源摘要">
    <dl className="widget-summary-columns grid-cols-4 gap-2">
      <div className="min-w-0"><dt><HistoryLabel view="cpu" onOpenHistory={onOpenHistory}>整机 CPU</HistoryLabel></dt><dd>{cpuText}</dd><small>整机上限 100%</small></div>
      <div className="min-w-0"><dt><HistoryLabel view="memory" onOpenHistory={onOpenHistory}>物理内存</HistoryLabel></dt><dd><span>{usedText}</span><span className="widget-summary-capacity"> / {totalText} GiB</span></dd><small>已用 / 总容量</small></div>
      <div className="min-w-0"><dt><HistoryLabel view="swap" onOpenHistory={onOpenHistory}>Swap 已用</HistoryLabel></dt><dd>{swapText}</dd></div>
      <div className="min-w-0"><dt><HistoryLabel view="disk" onOpenHistory={onOpenHistory}>启动盘</HistoryLabel></dt><dd title={disk?`可用 ${disk.available}`:undefined}>{disk?<>{disk.used}<span className="widget-summary-capacity"> / {disk.total} {disk.unit}</span></>:'—'}</dd><small>已用 / 总容量</small></div>
    </dl>
    <div className="widget-summary-compact grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2">
      <div className="flex min-w-0 flex-col gap-1">
        <strong><HistoryLabel view="cpu" onOpenHistory={onOpenHistory}>整机 CPU {cpuText}</HistoryLabel></strong>
        <HistoryLabel view="disk" onOpenHistory={onOpenHistory} className="widget-summary-disk" title={disk?`启动盘已用 / 总容量，当前可用 ${disk.available}`:undefined}>
          磁盘 {disk?`${disk.used} / ${disk.total} ${disk.unit}`:'—'}
        </HistoryLabel>
      </div>
      <div className="widget-summary-memory flex flex-col items-end gap-1 whitespace-nowrap">
        <span><HistoryLabel view="memory" onOpenHistory={onOpenHistory}>物理已用 {valid(used)?bytes(used):'—'}</HistoryLabel></span>
        <span><HistoryLabel view="swap" onOpenHistory={onOpenHistory}>Swap 已用 {swapText}</HistoryLabel></span>
      </div>
    </div>
  </section>;
}
