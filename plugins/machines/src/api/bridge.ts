import {createTransport} from '@flowhub/plugin-common/transport';

// Settings and development previews install their own restricted adapter first.
export function installManagementBridge(window: Window) {
  if (window.parent !== window && !window.FlowHubPlugin) {
    const channel = createTransport(window, {timeoutMessage: '插件宿主响应超时', id: () => window.crypto.randomUUID().replaceAll('-', '')});
    window.FlowHubPlugin = channel;
    window.addEventListener('pagehide', event => { if (!event.persisted) channel.dispose(); });
  }
}
