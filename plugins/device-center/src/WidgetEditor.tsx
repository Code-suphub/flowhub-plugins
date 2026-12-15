import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {Checkbox, IconButton, SegmentedControl, Select, SortableSettingsList} from '@flowhub/plugin-common/react';
import './widget-editor.css';

type Card = {id: string; visible: boolean};
type Draft = {cards: Card[]; deviceLayout: string; powerIntervalSeconds: number};
type EditorProps = {
  config: Draft;
  definitions: Record<string, {label: string; description: string}>;
  layouts: Record<string, string>;
  intervals: number[];
  change: (patch: Partial<Draft>) => void;
  move: (from: string, to: string) => void;
};

function DeviceWidgetEditor({config, definitions, layouts, intervals, change, move}: EditorProps) {
  const count = config.cards.filter(card => card.visible).length;
  return <main className="fh-widget-editor dc-widget-editor">
    <section aria-labelledby="widget-cards-heading">
      <h2 id="widget-cards-heading">展示内容 <small>已选 {count} 项</small></h2>
      <p>拖动或点击箭头调整顺序，至少保留一项。</p>
      <div className="editor-cards">
        <SortableSettingsList onMove={move}
          items={config.cards.map(({id, visible}) => {
            const {label, description} = definitions[id];
            return {key: id, label, content:
              <Checkbox aria-label={'显示' + label} checked={visible} disabled={visible && count === 1}
                label={<span>{label}<small>{description}</small></span>}
                onChange={checked => change({cards: config.cards.map(card =>
                  card.id === id ? {...card, visible: checked} : card)})} />};
          })}
          renderHandle={(id, label, grip) =>
            <IconButton className="device-order-handle" data-order-handle={id}
              label={'调整' + label + '的顺序'} aria-description="拖动排序，也可使用上下方向键移动，Home 和 End 移到首尾"
              title="拖动排序，或用上下方向键移动">{grip}</IconButton>} />
      </div>
    </section>
    <section aria-labelledby="layout-title">
      <h2 id="layout-title">设备排列</h2>
      <SegmentedControl radioName="deviceLayout" label="设备排列" value={config.deviceLayout}
        options={Object.entries(layouts).map(([value, label]) => ({value, label}))}
        onChange={deviceLayout => change({deviceLayout})} />
      <p>自动模式下，宽卡片横排，窄卡片纵排。</p>
    </section>
    <section>
      <h2><label htmlFor="widget-interval">功率采样间隔</label></h2>
      <Select id="widget-interval" ariaLabel="功率采样间隔" value={String(config.powerIntervalSeconds)}
        options={intervals.map(n => ({value: String(n), label: n + ' 秒'}))}
        onChange={value => change({powerIntervalSeconds: Number(value)})} />
    </section>
  </main>;
}

// The existing widget controller owns draft normalization, pointer gestures and host messages.
declare global {
  interface Window {renderDeviceEditor: (props: EditorProps) => void}
}
export function mountEditor(node: HTMLElement) {
  const root = createRoot(node);
  window.renderDeviceEditor = props => flushSync(() => root.render(<DeviceWidgetEditor {...props}/>));
  window.addEventListener('pagehide', () => root.unmount(), {once: true});
}
