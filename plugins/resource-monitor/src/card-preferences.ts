import type {Config} from './types';

export const cardSortOptions = [
  {value:'cpu',label:'CPU'},
  {value:'footprint',label:'活跃足迹'},
  {value:'memory',label:'RSS'},
  {value:'accounting',label:'系统归属记账'},
] as const;
export const cardLimits = [3,5,8,10] as const;
export const summaryLayouts = [{value:'auto',label:'自动'},{value:'columns',label:'分栏'},{value:'compact',label:'两行'}] as const;
export const cardMetricFields = {footprint:'showFootprint',memory:'showRss',accounting:'showAccounting'} as const;

export function cardPreferences(config: Config = {}) {
  const keys = cardSortOptions.map(item=>item.value);
  const saved = Array.isArray(config.metricOrder) ? config.metricOrder.filter(key=>keys.includes(key)) : [];
  const savedSort = cardSortOptions.find(option=>option.value===config.sort)?.value??'cpu';
  const sort = savedSort!=='cpu'&&config[cardMetricFields[savedSort]]===false?'cpu':savedSort;
  return {
    metricOrder: [...new Set([...saved,...keys])],
    summaryLayout: summaryLayouts.find(option=>option.value===config.summaryLayout)?.value??'auto',
    sort,
    showFootprint: config.showFootprint ?? (sort === 'footprint'),
    showRss: config.showRss ?? (sort === 'memory'),
    showAccounting: config.showAccounting ?? (sort === 'accounting'),
  };
}

export function visibleMetrics(preferences: ReturnType<typeof cardPreferences>) {
  return preferences.metricOrder.filter(key=>key==='cpu'||preferences[cardMetricFields[key]])
    .map(key=>cardSortOptions.find(option=>option.value===key)!);
}

export function cardRowLimit(limit: number | undefined) {
  return typeof limit==='number'&&Number.isFinite(limit)?Math.max(3,Math.min(10,Math.floor(limit))):5;
}

export function cardLimitOptions(limit: number) {
  return [...new Set([...cardLimits,limit])].sort((a,b)=>a-b);
}
