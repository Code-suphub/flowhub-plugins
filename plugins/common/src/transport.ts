// One queue per embedded page. Requests are never replayed, even on timeout.
type Reply = { resolve(value: unknown): void; reject(error: Error): void };
export function requestQueue<Meta extends object>(closed = "插件连接已关闭") {
  type Entry = Meta & Reply & { timer: ReturnType<typeof setTimeout> };
  const pending = new Map<string, Entry>();
  let disposed = false;
  function take(id: string) {
    const entry = pending.get(id);
    if (entry) {
      pending.delete(id);
      clearTimeout(entry.timer);
    }
    return entry;
  }
  function run<T>(id: string, meta: Meta, timeout: number, send: () => void,
                  failure: (reason: "timeout" | "send_failed", entry: Entry) => Error) {
    return new Promise<T>((resolve, reject) => {
      if (disposed) return reject(new Error(closed));
      if (pending.has(id)) return reject(new Error("请求编号重复"));
      function fail(reason: "timeout" | "send_failed") {
        const entry = take(id);
        if (entry) reject(failure(reason, entry));
      }
      const timer = setTimeout(() => fail("timeout"), timeout);
      pending.set(id, { ...meta, timer, reject, resolve: value => resolve(value as T) });
      try { send(); } catch { fail("send_failed"); }
    });
  }
  function dispose() {
    disposed = true;
    for (const id of pending.keys()) take(id)?.reject(new Error(closed));
  }
  return { run, take, dispose };
}

export interface RpcHost {
  parent: Window;
  crypto?: { randomUUID?: () => string; getRandomValues?: (bytes: Uint8Array) => Uint8Array };
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  removeEventListener(type: "message", listener: (event: MessageEvent) => void): void;
}

export function requestId(host: RpcHost) {
  const crypto = host.crypto?.randomUUID || host.crypto?.getRandomValues ? host.crypto : globalThis.crypto;
  if (crypto?.randomUUID) return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (!crypto?.getRandomValues) throw new Error("无法生成请求编号");
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

interface Options {
  timeout?: number;
  timeoutMessage?: string;
  closed?: string;
  id?: () => string;
  widget?: { token: string | null; init(context: unknown): void };
}

export function createTransport(host: RpcHost, options: Options = {}) {
  const { timeout = 125_000, timeoutMessage = "宿主响应超时，请重载插件", widget } = options;
  const queue = requestQueue(options.closed);
  let disposed = false;
  function receive(event: MessageEvent) {
    const data = event.data;
    if (disposed || event.source !== host.parent || !data || typeof data !== "object") return;
    if (widget) {
      if (!widget.token || data.token !== widget.token) return;
      if (data.type === "flowhub:widget-init") return widget.init(data.context);
    }
    if (data.type !== (widget ? "flowhub:widget-result" : "flowhub:response") || typeof data.id !== "string") return;
    const entry = queue.take(data.id);
    if (!entry) return;
    if (data.error) entry.reject(new Error(String(data.error)));
    else entry.resolve(data.result);
  }
  host.addEventListener("message", receive);
  async function invoke<T>(method: string, params: object = {}): Promise<T> {
    if (disposed) throw new Error(options.closed ?? "插件连接已关闭");
    if (widget && !widget.token) throw new Error("等待组件初始化");
    const id = options.id?.() ?? requestId(host);
    return queue.run<T>(id, {}, timeout, () => host.parent.postMessage(widget
      ? { type: "flowhub:widget-rpc", token: widget.token, id, params: { action: "management", method, params } }
      : { type: "flowhub:request", id, method, params }, "*"),
      reason => new Error(reason === "timeout" ? timeoutMessage : "无法连接宿主"));
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    host.removeEventListener("message", receive);
    queue.dispose();
  }
  return { invoke, dispose };
}
