import { useRef, useState } from 'react';
import { Button, DisclosureChevron } from '@flowhub/plugin-common/react';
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
  const dragging = useRef<OrderedKey | null>(null);
  const [target, setTarget] = useState<OrderedKey | null>(null);
  const [notice, setNotice] = useState('');
  const move = (from: OrderedKey, to: OrderedKey) => {
    const next = moveMetric(order, from, to);
    onMove(next);
    const area = gauges.some(key => key === from) ? gauges : details;
    const index = next.filter(key => selected.includes(key) && area.some(item => item === key)).indexOf(from);
    setNotice(optionLabels[from] + '已移至第 ' + (index + 1) + ' 位');
  };

  function group(label: string, keys: readonly OrderedKey[]) {
    const visible = order.filter(key => keys.includes(key) && selected.includes(key));
    const hidden = keys.filter(key => !selected.includes(key));
    return <fieldset className="order-group">
      <legend>{label}<small>{keys === gauges ? '上下排列' : '从左到右排列'}</small></legend>
      {visible.map((key, i) => {
        const name = optionLabels[key];
        return <div key={key} className="order-row" draggable data-key={key} data-target={target === key}
          onDragStart={event => {
            dragging.current = key;
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', key);
          }}
          onDragOver={event => {
            if (!dragging.current || !keys.includes(dragging.current) || dragging.current === key) return;
            event.preventDefault();
            setTarget(key);
          }}
          onDragLeave={event => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setTarget(null);
          }}
          onDrop={event => {
            event.preventDefault();
            const from = dragging.current;
            if (from && keys.includes(from)) move(from, key);
            setTarget(null);
            dragging.current = null;
          }}
          onDragEnd={() => { dragging.current = null; setTarget(null); }}>
          <svg width="13" height="18" aria-hidden="true" fill="currentColor" className="grip">
            {[5, 9, 13].map(y => <g key={y}><circle cx="4" cy={y} r="1.1" /><circle cx="9" cy={y} r="1.1" /></g>)}
          </svg>
          <span className="mr-auto">{name}</span><small>{sample(key)}</small>
          {([-1, 1] as const).map(step => {
            const action = (step === -1 ? '上移' : '下移') + name;
            const to = visible[i + step];
            return <Button key={step} variant="ghost" size="xs" title={action} aria-label={action}
              aria-disabled={!to} className={step === -1 ? 'order-up' : ''}
              onClick={() => { if (to) move(key, to); }}><DisclosureChevron /></Button>;
          })}
          <Button variant="ghost" size="xs" aria-label={'隐藏' + name} title={'隐藏' + name}
            onClick={() => onToggle(key, false)}>−</Button>
        </div>;
      })}
      {hidden.length > 0 && <div className="order-hidden flex flex-wrap gap-1">
        {hidden.map(key => <Button key={key} variant="ghost" size="xs"
          onClick={() => onToggle(key, true)}>＋ {optionLabels[key]}</Button>)}
      </div>}
    </fieldset>;
  }

  return <div className="grid gap-2">
    {group('趋势区', gauges)}
    {group('信息区', details)}
    <span className="sr-only" role="status">{notice}</span>
  </div>;
}
