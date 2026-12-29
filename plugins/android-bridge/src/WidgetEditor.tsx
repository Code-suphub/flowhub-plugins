import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Field, FormSection, WidgetEditorFields } from '@flowhub/plugin-common/react';
import './widget-editor.css';

function BridgeWidgetEditor() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('flowhubWidgetToken');
  const [title, setTitle] = useState('安卓桥接');

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent) return;
      const data = event.data;
      if (!data || (token && data.token !== token)) return;
      if (data.type === 'flowhub:widget-init') {
        if (typeof data.context?.title === 'string') setTitle(data.context.title);
      }
      if (data.type === 'flowhub:widget-save' && token) {
        window.parent.postMessage(
          { type: 'flowhub:widget-saved', token, requestId: data.requestId, config: {} },
          '*',
        );
      }
    };
    window.addEventListener('message', onMessage);
    if (token) window.parent.postMessage({ type: 'flowhub:widget-ready', token }, '*');
    return () => window.removeEventListener('message', onMessage);
  }, [token]);

  return (
    <WidgetEditorFields className="fh-widget-editor dc-widget-editor">
      <FormSection appearance="plain" legend={title}>
        <Field htmlFor="ab-editor-note" label="说明">
          <p id="ab-editor-note">
            桌面卡片展示当前 ADB 设备列表、连接状态与电量；每 10 秒自动刷新。点击任意设备可打开详情、投屏或 Phone Bridge 远控。
          </p>
        </Field>
      </FormSection>
    </WidgetEditorFields>
  );
}

export function mountEditor(node: HTMLElement) {
  const root = createRoot(node);
  root.render(<BridgeWidgetEditor />);
  window.addEventListener('pagehide', () => root.unmount(), { once: true });
}
