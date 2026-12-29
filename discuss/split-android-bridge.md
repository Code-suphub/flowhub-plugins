# 外设中心拆分「安卓桥接（android-bridge）」设计方案

## 1. 背景与目标

`plugins/device-center` 当前共 8,233 行代码，同时承载两类定位、依赖链与安全边界截然不同的能力：

1. **macOS 外设与整机供电**（只读为主）：蓝牙、USB 拓扑与 HID 名称、显示器规格、K75 键盘诊断、整机功耗与 SMC 读数、连接事件与桌面组件。
2. **Android 设备与远控**（高权限、重依赖）：ADB 设备发现与状态/电量/性能历史、scrcpy 投屏、Phone Bridge 加密中转远控、自动恢复、K80 图案解锁。

拆分目标：

- 新增独立 schema 2 原生插件 **`android-bridge`**（显示名：**安卓桥接**，二进制：`bin/flowhub-android-bridge`）。
- **`device-center`** 移除 ADB / Phone Bridge / 图案解锁代码、`ring` / `zeroize` 等加密依赖以及 JDK / Android SDK 构建步骤，回归轻量的 macOS 外设与供电监控。
- **保留全部现有能力、本机配对密钥、自动恢复状态与历史数据**，并保持可随时回退的渐进切换流程。

## 2. 边界与模块归属

| 模块 | `device-center`（保留） | `android-bridge`（新增） |
| --- | --- | --- |
| 后端 Rust | `main.rs`（瘦身）、`power_source.rs`、`power_telemetry.rs`、`smc_power.rs`、`usb_hid.rs`、`usb_topology.rs`、`keyboard_mode.rs`、`keyboard_presets.rs`、`device_catalog.rs`、`device_icons.rs`、`widget_order.rs`、`event_history.rs`、`battery_history.rs`、`local_preferences.rs`、`cli.rs`（仅 `status`/`refresh`/`k75 status`） | `main.rs`（精简宿主入口 + Socket CLI）、`adb.rs`、`adb_mirror.rs`、`adb_performance.rs`、`adb_preferences.rs`、`performance_history.rs`、`toolkit_adb.rs`、`phone_bridge.rs`、`phone_bridge/{automatic,pattern,recovery}.rs`、`battery_history.rs`（仅 ADB）、`event_history.rs`（仅 ADB）、`widget_order.rs`（仅 ADB）、`local_preferences.rs`、`cli.rs`（`status`/`refresh`/`adb *`/`phone *`） |
| 原生辅助 | `native/system-icons.swift`、`native/k75.swift` | `native/pattern-unlock.swift`、`native/pattern-gesture.py`、`native/Gesture.java` |
| 前端 React | `App.tsx`（去 ADB）、`UsbConnections.tsx`、`KeyboardMode.tsx`、`BatteryHistory.tsx`、`WidgetEditor.tsx`、`card-main.tsx` | `App.tsx`、`AdbDetail.tsx`、`AdbMirror.tsx`、`AdbPerformance.tsx`、`AdbPerformanceHistory.tsx`、`AdbPreferenceEditor.tsx`、`PhoneBridge.tsx`、`PhoneRecovery.tsx`、`BatteryHistory.tsx`、`phone-detail.css`、`card-main.tsx`、`WidgetEditor.tsx` |
| 桌面组件 | 保留蓝牙 / USB / 显示器分类与整机供电 | 独立「安卓桥接」桌面组件，展示 ADB 与已配对手机列表、电量、连接状态与快速详情/远控入口 |
| 构建依赖 | Swift + Rust + pnpm（移除 `ring`、`zeroize`、`base64`；`reqwest` 仅当 `device_icons.rs` 仍需下载缩略图时保留） | Swift + Rust + pnpm + JDK 17 + Android SDK 35 + `ring`/`zeroize`/`reqwest`/`rustls`/`base64` |

> USB 物理连接与设备拓扑继续留在 `device-center` 的 USB 分类，手机插线时仍作为物理 USB 设备显示。

## 3. CLI 契约与跨仓库兼容

### 3.1 `android-bridge` CLI

二进制：`bin/flowhub-android-bridge`（私有 Unix Socket，沿用单行 JSON 协议）：

- `status` / `refresh`
- `adb performance <id> [--refresh]`
- `adb history <id>`
- `adb mirror start|status|stop <id>`
- `adb unlock <alias>`
- `phone list`
- `phone connect|disconnect|frame|wake|recover|recovery_status <id>`
- `phone auto on|off <id>`

### 3.2 `toolkit` 切换

- 更新 `toolkit/toolkit/mobile/adb.py` 优先使用 `~/Library/Application Support/FlowHub/local-plugins/android-bridge/bin/flowhub-android-bridge`，保留向旧 `device-center` 的过渡回退或明确提示（待确认切换稳定后移除旧路径）。
- 同步更新 `toolkit/tests/test_adb_cli.py`。

### 3.3 宿主与插件仓库同步

- `flowhub/plugins/package.json`：增加 `dev:android-bridge`、`build:android-bridge`、`test:android-bridge`。
- `flowhub/plugins/.github/workflows/plugins.yml`：将 Android SDK 35 / JDK 构建环境迁到 `android-bridge`。
- `flowhub/plugins/scripts/check-rendered-ui.py`、`check-shared-ui.mjs`：加入 `android-bridge`。
- `flowhub/app/src/shared/FeatureIcon.tsx`、`flowhub/app/src/market/PluginItems.tsx`：登记 `android-bridge` 图标与配色。

## 4. 本机数据迁移策略

本机私有数据从 `device-center` 数据目录迁移到 `android-bridge` 数据目录，**严禁在日志、终端或文档中打印私钥/配对密钥/图案内容**：

- 文件级保留 `0600` 权限复制并校验 SHA-256：
  - `phone-bridge.json`（配对密钥与路由配置）
  - `phone-recovery-state.json`（自动恢复次数与退避时间）
  - `adb-preferences.json`（别名与低电量阈值）
  - `performance-history.json`（性能曲线历史）
  - 图案解锁保存文件（若存在）
- 按子集拆分复制：
  - `battery-history.json` 中 `adb: true` 的序列
  - `connection-events.json` 中 `category === 'adb'` 的事件
  - `widget-order.json` 中 `adb-*` 的排序 ID
- **迁移后不立即删除旧文件**，待新插件实机验收通过并完成 `device-center` 瘦身后再决定清理。

## 5. 分阶段执行与回滚

1. **阶段 1**：新建 `plugins/android-bridge`，完整迁入后端、原生辅助、前端、桌面组件与测试，独立通过 `pnpm test` 和 `pnpm build`。此时不动 `device-center`。
2. **阶段 2**：本机安装 `android-bridge` 并执行数据迁移核对；更新 `toolkit`、插件 CI 脚本与宿主图标注册。
3. **阶段 3**：瘦身 `device-center`（删除 ADB / Phone Bridge 代码、依赖与 JDK/SDK 步骤），更新版本与测试，回归 `pnpm test` 和 `pnpm build`。

任意阶段异常时，均可继续使用原 `device-center`（或从 Git 历史回滚对应提交），不影响日常设备监控与远控。

## 6. 验收清单

- `android-bridge`：`cargo test`、`tsc --noEmit`、`node --test`、`python3 tests/pattern-gesture.test.py`、`pnpm build` 全通过。
- `device-center`：无 ADB/Phone Bridge 残留引用，无多余加密依赖与 Android SDK 构建要求，`pnpm test` 与 `pnpm build` 全通过。
- `toolkit`：`pytest tests/test_adb_cli.py` 通过。
- 本机安装读回：两个插件均成功注册/加载，数据文件权限为 `0600` 且内容指纹一致，`--cli phone list` 与 `--cli status` 返回合法 JSON 且不泄露密钥。
