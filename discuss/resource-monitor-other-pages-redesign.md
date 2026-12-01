# 资源监控其余页面与抽屉布局交互优化方案

## 1. 现状审视范围

针对 `plugins/resource-monitor` 除「进程详情弹窗」外的全部前端界面进行一致性梳理：

- 主页面（整机摘要 + 应用资源排行）：[App.tsx](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/src/App.tsx)
- 后台服务抽屉：[BackgroundServices.tsx](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/src/BackgroundServices.tsx)
- 自启动项抽屉：[StartupSettings.tsx](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/src/StartupSettings.tsx)
- 访达扩展抽屉：[FinderExtensions.tsx](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/src/FinderExtensions.tsx)
- 脚本来源与认证观察抽屉：[ScriptDrawer.tsx](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/src/ScriptDrawer.tsx)、[ScriptObservation.tsx](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/src/ScriptObservation.tsx)
- 桌面卡片与设置：[Card.tsx](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/src/Card.tsx)、[Widget.tsx](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/src/Widget.tsx)

---

## 2. 共性问题诊断

1. **抽屉规范割裂**：四个同级右滑抽屉的宽度（`720px` / `540px` / `min(520px,100vw)` / `min(620px,100vw)`）、头部工具条布局、搜索与筛选能力各自为政。
2. **主页面按钮平铺、整机信息反而不如小卡片全**：顶部 6 个同样式按钮排成一排；`.system-strip` 只展示物理内存总量、压力和交换空间，缺失桌面卡片上已经展示的「整机 CPU」和「物理内存已用/总量」。
3. **文字与开关堆叠挤压列表区**：尤其是 `ScriptDrawer` 顶部堆了两段大段说明 + 两个 Switch + 状态条，将 `Tabs` 和列表挤下 ~220px；底部还有一段 4 行常驻科普文字。
4. **缺少高价值的快捷状态筛选**：`BackgroundServices` 顶部入口能提示 `(N 已暂停)`，点进去却只能搜文本、不能一键筛选「已暂停」或「运行中」；`StartupSettings` 与 `FinderExtensions` 在全量查看模式下甚至没有搜索框。

---

## 3. 各页面具体改造方案

### 3.1 主页面（排行页）
- **顶部工具栏分组**：
  - 左侧：在线采样圆点 + 更新时间 + `? 口径与范围` + `刷新`（把刷新放在状态旁，减少鼠标跨度）。
  - 右侧：将 4 个功能抽屉入口（`后台服务`、`自启动`、`访达扩展`、`脚本来源`）做成轻量次级组，与 `桌面与菜单栏` 分隔开。
- **整机摘要条（`.system-strip`）补齐关键指标**：
  - 展示 `整机 CPU`、`物理内存（已用 / 总容量）`、`内存压力`、`已用交换空间` 4 项，与桌面小卡片指标保持对齐。
- **底部降噪**：
  - 移除底部常驻长句 `每 5 秒采样 · * 表示部分可读 · 系统归属记账与活跃足迹、RSS 分别统计`，将「每 5 秒采样」「`*` 部分可读」并入顶部状态文案与 `? 口径` 气泡中。

### 3.2 统一 4 个右滑抽屉的骨架与交互
- **统一尺寸与头部**：
  - 抽屉宽度统一采用 `min(620px, 100vw)`（窄屏自动铺满），`Drawer` 内采用「固定工具条（搜索 + 状态筛选 + 刷新）+ 可滚动列表」布局。
- **后台服务抽屉（`BackgroundServices.tsx`）**：
  - 工具栏增加状态筛选（`全部` / `运行中` / `已暂停` / `未运行`），方便有暂停服务时一键找回并恢复。
  - 按钮文案精简：`停止后台服务` → `暂停服务`，`恢复启动` → `恢复`（与 Tag `已暂停` 对齐）。
  - 卡片精简：`程序` 与 `配置` 路径折叠区保持收起，正常状态提示与 label/PID 合并紧凑排版。
- **自启动抽屉（`StartupSettings.tsx`）**：
  - 补齐搜索框（按名称、ID 筛选）与状态筛选（`全部` / `已开启` / `已关闭`），与后台服务抽屉对齐。
  - 修复 `blockedReason` 提示与按钮同处 `justify-end` 时文字右对齐的别扭排版：将限制提示放到卡片正文区左对齐展示，操作按钮独立靠右。
  - 按钮文案精简：`恢复自启动` / `关闭自启动` / `停止后台服务` → `开启` / `关闭` / `停止服务`。
- **访达扩展抽屉（`FinderExtensions.tsx`）**：
  - 统一宽度至 `min(620px, 100vw)`；全量查看（非单应用过滤）时增加搜索框，按扩展名、应用路径或 ID 筛选。
  - 按钮 `结束残留实例` 简写为 `结束残留`。
- **脚本来源与认证观察抽屉（`ScriptDrawer.tsx` & `ScriptObservation.tsx`）**：
  - **压缩顶部控制区**：去掉顶部大段背景说明和底部 4 行隐私科普，收口为一个 `? 观察范围与隐私` `HelpPopover` 放在头部时间/刷新旁。
  - 将 `自动观察与右上角提示` 与 `识别钥匙串请求应用` 两个 Switch 合并进一条紧凑的设置栏（`.script-settings-bar`），把 `Tabs`（`认证窗口 / 脚本记录 / 本次可见`）前移至第一视觉区。
  - 折叠入口 `启动链 ↓` 去掉箭头，改为 `详情` / `收起`（与进程表交互一致）。

### 3.3 桌面卡片（`Card.tsx`）
- 保持现有的自适应整机摘要和紧凑行列结构，仅去掉底部链接的箭头符号：`打开排行 →` → `完整排行`（与详情页去箭头风格统一）。

---

## 4. 验收与测试计划

- 确保不破坏既有后端 IPC 与权限边界契约。
- 同步校验 `tests/services.test.mjs`、`tests/cache-app.test.mjs` 与 `tests/fixtures/card-browser.js` 中对抽屉开关、状态筛选、按钮文案的断言，并为新增的后台服务/自启动筛选纯函数补充单元测试。
- 跑通 `pnpm run build:ui`、`check-built-ui.mjs` 及带真实 Chromium 的 `pnpm run test`。
