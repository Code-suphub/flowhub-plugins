# 资源监控「进程详情」页面重构设计方案（P0–P2 一步到位）

## 1. 背景与改造目标

当前 [App.tsx](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/src/App.tsx) 中的进程详情弹窗（`process-detail-modal`）存在以下核心问题：

- **首屏焦点偏移**：顶部配置按钮、指标区、历史曲线、折叠口径与多处提示语占据过高纵向空间，主列表（进程/实例）被挤出首屏；整块容器一起滚动导致切换和定位丧失上下文。
- **操作位置割裂**：环境配置（`自启动`、`后台服务`、`访达扩展`）与实时控制（`打开应用 ↗`、`正常退出应用`）样式混排在顶部，而破坏性操作（`结束此实例`）被拆分在页面中部。
- **找进程效率低**：进程表缺乏列排序、单行堆叠 4~5 行信息过胖、缺乏快捷角色筛选；查看单进程详情会再弹出 `进程来源 Modal`（与关联进程 Modal、确认结束 Modal 构成 3~4 层弹窗嵌套）。
- **视觉噪音高**：常驻辅助文案过多，`HistoryChart` 被 `max-width: 460px` 限制未能铺满右栏。

本次方案将 P0（排序/行瘦身/图表自适应/文案降噪）、P1（固定头部与 Tabs/独立滚动/操作区重组）、P2（消除多层弹窗、可折叠概览、快捷筛选胶囊）合并为一版完整重构。

---

## 2. 整体布局结构

保留 `antd` + Tailwind CSS 技术栈，遵循窄窗表格保留列结构（内部横滚）规范：

```text
+-------------------------------------------------------------------------+
| [Icon] Ardia   [1 实例 · 12 进程]      [打开应用 ↗] [正常退出] [结束实例▾] [×] | <- 固定 Header（实时生命周期操作收口）
| 配置与扩展： [自启动]  [后台服务 (2)]  [访达扩展]                             | <- 弱化次级条（仅在适用时显示）
+-------------------------------------------------------------------------+
| 概览区（可一键收起/展开，记忆折叠状态）                     [收起趋势 ⌃]  |
| +--------------------+  +---------------------------------------------+ |
| | 活跃进程足迹        |  | 历史曲线 (?)   [CPU|活跃足迹|RSS]  [48 小时▾] | |
| | 6.42 GiB           |  | ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~ | |
| | RSS 1.88 GiB       |  | (铺满右栏宽度，高度 ~96px，仅 hover 显示读数) | |
| | CPU 0.8%   [? 口径] |  |                                             | |
| +--------------------+  +---------------------------------------------+ |
+-------------------------------------------------------------------------+
| [进程]  [运行实例 (1)]  [标签页 / 对话与任务]   | 已选 N 项 / 批量结束（条件） | <- 固定 Tabs 栏
+-------------------------------------------------------------------------+
| [🔍 筛选进程名、PID、路径]  [全部▾ / 未关联 / 后台服务 / 含已退出]  [🔒 锁定顺序] | <- 固定筛选工具栏
+-------------------------------------------------------------------------+
| 进程 / 来源                     | 内存足迹 ↕ |   RSS ↕ | CPU ↕ | 操作     | <- 仅表格区独立纵向滚动
| Chromium Helper (Aperitif)     |   657 MiB  |  57 MiB |  0.8% | 详情 结束 |
| PID 33416 · 渲染进程 · 关联标签   |            |         |       |          |
| ...                            |            |         |       |          |
+-------------------------------------------------------------------------+
```

### 关键结构变化

1. **Flex 分层滚动**：`.process-detail-modal .ant-modal-body` 改为 `display: flex; flex-direction: column; overflow: hidden; height: min(720px, calc(100dvh - 100px))`，仅让下方数据面板（`Table` 容器）内部滚动，保证应用名称、操作按钮、Tabs 和搜索栏始终可达。
2. **Header 动作重组**：
   - 实时控制统一收口在 Header 右侧：`打开应用 ↗`、`正常退出`、`结束实例`（危险操作统一归位，不再放在 Tabs 右侧；多实例下在「运行实例」Tab 内提供勾选批量操作）。
   - 环境配置（`自启动`、`后台服务`、`访达扩展`）降级为 Header 下方的轻量次级链接/幽灵按钮栏。
3. **口径说明合并**：删除独立的 `<details className="detail-accounting">` 折叠行，将系统归属记账与归组依据并入指标卡右上角的 `HelpPopover`（`? 口径与归组`）。

---

## 3. P2 核心交互升级

### 3.1 进程表排序与「锁定列表顺序」
- 为 `processColumns` 增加 `内存足迹`、`RSS`、`CPU` 三列的点击排序（默认按**内存足迹降序**，让高占用进程第一时间排在首屏）。
- 工具栏右侧增加 **`锁定列表顺序`** 切换按钮（`aria-pressed`）：
  - 默认关闭：列表跟随用户选择的指标实时排序，便于排查问题。
  - 开启后：保持当前行顺序不变、仅刷新数值并将新进程追加到末尾（保留现有 `updateDetail` 逻辑），方便用户在连续点击“结束”时防止列表跳动。

### 3.2 进程行瘦身（每行最多 2 行）
- **第 1 行**：进程显示名（可点击查看来源详情） + 角色短标签（如 `渲染进程`、`后台服务`、`已退出`） + 已关联页面/对话的精简链接或徽标。
- **第 2 行**：`PID xxx` + 简短关键线索（如项目目录名 / 可执行文件名末尾）。
- 删除表格内常驻的 `父进程 ← ppid`、`attribution` 字段、“未关联到页面或对话”占位文字，以及 `横向滚动查看指标和操作` 等冗余提示。

### 3.3 快捷筛选胶囊与智能默认 Tab
- **智能默认 Tab**：仅 1 个运行实例且无搜索词命中过滤时，默认打开 **`进程`** Tab（并把 `进程` 放在第一位，`运行实例 (1)` 放在第二位）；多实例（`instances.length > 1`）时，将 `运行实例 (N)` 置前并默认选中，便于先切实例或批量操作。
- **快捷筛选**：在搜索框旁增加轻量筛选维度（如 `全部` / `仅看高占用` / `后台服务` / `未关联页面` / `隐藏已退出`），减少手动输入条件。

### 3.4 消除 `进程来源 Modal` 叠罗汉
- 原有点击进程名弹出的 `580px` 独立 Modal 改为**不离开当前视图的轻量展示**（二选一，见第 5 节确认项）：
  - **方案 A（推荐）：Antd Table 行内展开（`expandable`）**：点击行或 `详情` 按钮直接在当前行下方展开详情卡片，展示 `可执行文件`、`启动路径`、`工作目录`、`父进程链`、`启动时间`、`系统归属应用` 及快捷按钮（`关联页面/对话`、`结束`）。不遮挡前后进程对比，也不需要额外管理弹窗焦点栈。
  - **方案 B：弹窗内右侧固定边栏（Inline Inspector）**：点击进程后表格左侧收缩、右侧滑出 320px 详情栏，适合连续点击多个进程快速比对路径。

### 3.5 概览区折叠与图表铺满
- 移除 [styles.css](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/src/styles.css#L83) 中 `.fh-history-chart` 的 `max-width: 460px; margin-inline: auto` 限制，使 SVG 自适应右栏全宽。
- [ResourceHistory.tsx](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/src/ResourceHistory.tsx) 顶部工具栏合并为一行：`历史曲线 ?` | `CPU / 活跃足迹 / RSS` | `保留 48 小时▾`；默认隐藏提示文字，仅在 Hover/聚焦采样点时通过 `output` 展示时间与数值。
- 增加「收起趋势图」开关（存入 `localStorage`），满足高频排查列表用户的极简视图需求。

---

## 4. 代码改动范围与测试计划

1. **主要修改文件**：
   - [App.tsx](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/src/App.tsx)：重构详情弹层结构、Header 操作分流、进程表排序/行内详情/快捷筛选、实例 Tab 排序策略。
   - [ResourceHistory.tsx](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/src/ResourceHistory.tsx)：紧凑工具栏与折叠支持。
   - [model.ts](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/src/model.ts)：新增纯函数 `sortProcesses` 与 `filterProcesses`（支持按指标排序、顺序锁定基准、角色/关联状态筛选）。
   - [styles.css](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/src/styles.css)：flex 固定头尾与列表内滚布局、图表全宽适配、行内详情/侧栏响应式样式。
2. **测试保障**：
   - 保持现有 [cache-app.test.mjs](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/tests/cache-app.test.mjs) 与 [client.test.mjs](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/tests/client.test.mjs) 的核心交互契约（如多实例勾选与 `结束全部实例` / `结束所选实例` 动作）。
   - 在 [client.test.mjs](file:///Users/bilibili/data/projects/flowhub/plugins/plugins/resource-monitor/tests/client.test.mjs) 中为新增的进程排序（缺值置底、升降序）、顺序锁定及快捷筛选逻辑补充单元测试。
   - 运行完整校验：`pnpm run test`（包含 Rust 测试、TypeScript 类型检查、Node 单元测试）及 `pnpm run build:ui`。

---

## 5. 待评审拍板点

1. **进程详情（原 `进程来源`）呈现方式**：偏向 **方案 A（表格行内展开 `expandable`）** 还是 **方案 B（弹窗内右侧详情栏）**？（默认推荐方案 A，视野完整且窄屏兼容好）
2. **主容器形态**：保持当前的 **1040px 居中大弹窗（做内部固定头尾+列表内滚重构）**，还是改为从窗口右侧滑出的 **大号 Drawer 抽屉**？
3. **截图右下角 `关闭详情`**：需确认该按钮来自外层宿主容器还是旧版构建产物（当前代码 `App.tsx` 中并无该按钮），后续是否仅保留弹窗右上角 `×` 即可。
