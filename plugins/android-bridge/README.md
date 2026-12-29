# 安卓桥接 · Android Bridge

FlowHub macOS schema 2 原生插件，从外设中心（`device-center`）拆分出来，专门负责 Android 设备发现、状态与电量/性能历史、scrcpy 投屏、Phone Bridge 加密远控、自动恢复与 K80 图案解锁。

物理 USB 连接与设备拓扑仍保留在「外设中心」的 USB 分类中。

## 页面与入口

- 管理页入口：`ui/index.html`
- 组件详情入口：`ui/widget-detail.html`
- 桌面卡片入口：`ui/widget-card.html`
- 组件编辑器入口：`ui/widget-editor.html`

独立浏览器预览仅返回明确标注的示例数据，不访问真实设备或执行写操作（支持 `?view=events` 与 `?scenario=empty|stale|error`）。

## 开发、测试与构建

前置环境：macOS + Xcode Command Line Tools（Swift）+ Node.js 22+ + pnpm 10.15.1 + Rust stable。K80 图案解锁构建另外需要 JDK 17、Android SDK Platform 35 和 Build Tools 35.0.0。

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm build
```

构建产物输出到 `build/`，包含：

- `bin/flowhub-android-bridge`
- `bin/flowhub-pattern-unlock`
- `bin/pattern-gesture.jar` 与 `bin/pattern-gesture.py`（安装 Android SDK 35 时生成）
- `ui/` 及 `ui/react/` 前端资源

在 FlowHub 的「插件市场 → 安装开发目录」中选择 `plugins/android-bridge/build/` 完成安装。

## 运行中插件 CLI

数据目录默认为 `~/Library/Application Support/FlowHub/android-bridge/`（可通过 `FLOWHUB_PLUGIN_DATA` 覆盖），私有 Unix socket 位于 `<数据目录>/cli/control.sock`。

```sh
./bin/flowhub-android-bridge --cli status
./bin/flowhub-android-bridge --cli refresh
./bin/flowhub-android-bridge --cli adb performance <device-id> [--refresh]
./bin/flowhub-android-bridge --cli adb history <device-id>
./bin/flowhub-android-bridge --cli adb mirror start|status|stop <device-id>
./bin/flowhub-android-bridge --cli adb unlock <alias>
./bin/flowhub-android-bridge --cli phone list
./bin/flowhub-android-bridge --cli phone connect|disconnect|frame|wake|recover|recovery_status <paired-id>
./bin/flowhub-android-bridge --cli phone auto on|off <paired-id>
```

所有命令仅接受固定动作与合法标识，成功返回单行 JSON，失败返回 JSON 错误与非零退出码。

## 数据与安全边界

- 配对密钥（`phone-bridge.json`）、自动恢复退避状态（`phone-recovery-state.json`）、图案文件（`k80-pattern-*.json`）、性能历史（`adb-performance-history.json`）、电量历史（`battery-history.json`）、连接事件（`connection-events.json`）与组件排序（`widget-order.json`）均保存在本机私有目录，权限为 `0600`。
- 列表与 CLI 响应不返回配对密钥、中转凭据或私密图案内容。
- 只读查询 `adb devices -l` 与 `dumpsys battery` 均设有超时与输出大小上限；不执行任意 shell 命令。
