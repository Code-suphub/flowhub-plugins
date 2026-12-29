import { createTransport } from '@flowhub/plugin-common/transport';
import { demo } from './fixtures';
import type { Context } from './model';

export function createApi(host: Window, timeout = 44_000) {
  const preview = host.parent === host;
  const surface = host.document.body.dataset.surface || 'main';
  const widget = surface === 'detail' || surface === 'card' || surface === 'editor';
  const token = new URLSearchParams(host.location.hash.slice(1)).get('flowhubWidgetToken');
  const subscribers = new Set<(context: Context) => void>();
  let context: Context = {};
  let ready = preview || !widget;
  let closed = false;
  let sequence = 0;
  const scenario = preview ? new URLSearchParams(host.location.search).get('scenario') || '' : '';

  const transport = createTransport(host, {
    timeout,
    closed: '页面已关闭',
    timeoutMessage: '手机响应超时，请重试',
    id: () => 'ab-' + Date.now() + '-' + ++sequence,
    widget: widget
      ? {
          token,
          init(value) {
            context = (value || {}) as Context;
            ready = true;
            subscribers.forEach(fn => fn(context));
          },
        }
      : undefined,
  });

  function request<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    if (closed) return Promise.reject(Error('页面已关闭'));
    if (preview) {
      if (method === 'snapshot' || method === 'refresh' || method === 'adb_refresh') {
        return Promise.resolve(demo(scenario) as T);
      }
      if (method === 'phone_list') {
        return Promise.resolve({ phones: [] } as T);
      }
      return Promise.reject(Error('只读预览不执行设备操作'));
    }
    if (!ready) return Promise.reject(Error('等待组件初始化'));
    return transport.invoke<T>(method, params);
  }

  return {
    preview,
    widget,
    token,
    request,
    getContext: () => context,
    onReady(fn: (context: Context) => void) {
      subscribers.add(fn);
      if (ready) fn(context);
      return () => {
        subscribers.delete(fn);
      };
    },
    start() {
      if (widget && !preview && token) {
        host.parent.postMessage({ type: 'flowhub:widget-ready', token }, '*');
      }
    },
    navigate(action: 'detail' | 'editor', selection?: Record<string, unknown>) {
      if (!preview && token) {
        host.parent.postMessage({ type: 'flowhub:widget-navigate', token, action, selection }, '*');
      }
    },
    dispose() {
      closed = true;
      transport.dispose();
      subscribers.clear();
    },
  };
}

export type Api = ReturnType<typeof createApi>;
