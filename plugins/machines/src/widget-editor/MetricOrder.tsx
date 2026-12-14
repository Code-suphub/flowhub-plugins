import { Button, IconButton, SortableSettingsList } from '@flowhub/plugin-common/react';
import { details, gauges, moveMetric, type OrderedKey } from '../widget/order';
import { optionLabels } from './options';
import type { DisplayOptionKey } from './types';

interface Props {
  order: OrderedKey[];
  sample(key: OrderedKey): string;
  selected: DisplayOptionKey[];
  onMove: (order: OrderedKey[]) => void;
  onToggle: (key: DisplayOptionKey, checked: boolean) => void;
}

export function MetricOrder({ order, selected, onMove, onToggle, sample }: Props) {
  function group(label: string, keys: readonly OrderedKey[]) {
    const visible = order.filter(key => keys.includes(key) && selected.includes(key));
    const hidden = keys.filter(key => !selected.includes(key));
    return <fieldset className="order-group">
      <legend>{label}<small>{keys === gauges ? '上下排列' : '从左到右排列'}</small></legend>
      <SortableSettingsList rowClassName="order-row"
        onMove={(from, to) => onMove(moveMetric(order, from, to))}
        items={visible.map(key => ({
          key, label: optionLabels[key],
          actions: <IconButton label={'隐藏' + optionLabels[key]} onClick={() => onToggle(key, false)}>−</IconButton>,
          content: <><span className="mr-auto">{optionLabels[key]}</span><small>{sample(key)}</small></>,
        }))}/>
      {hidden.length > 0 && <div className="order-hidden flex flex-wrap gap-1">
        {hidden.map(key => <Button key={key} variant="ghost" size="xs"
          onClick={() => onToggle(key, true)}>＋ {optionLabels[key]}</Button>)}
      </div>}
    </fieldset>;
  }

  return <div className="grid gap-2">
    {group('趋势区', gauges)}
    {group('信息区', details)}
  </div>;
}
