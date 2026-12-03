# Resource Monitor 页面 UI/UX 全量整理方案

## 背景与目标

在完成明细抽屉、Codex 对话实时关联与共享底座拆分后，`resource-monitor` 主页面、详情弹窗与管理抽屉仍存在顶栏拥挤、中英文数字字体混排割裂、搜索无一键清空、主表冗余技术列挤占宽度、硬直角焦点框，以及 Codex 仅后台持有对话不可点击/路径无法快捷复制等体验问题。本次全量整理统一梳理上述 6 项视觉与交互问题，并同步更新回归测试与桌面实机验证。

---

## 具体整理项

### 1. 顶部工具栏层级收拢
- **现状**：`App.tsx` 顶栏右侧并排摆放 4 个无边框 Ghost 按钮（`后台服务`、`自启动`、`访达扩展`、`脚本来源`）与带边框的 `桌面与菜单栏`，缺乏视觉锚点且在较窄视口换行杂乱。
- **方案**：
  - 复用 `@flowhub/plugin-common/react` 的 `DropdownMenu`，将 4 个低频全局管理入口收拢为一个「系统管理」菜单（若存在已暂停服务或运行中脚本，触发器标签附带状态计数提示，菜单项内保留完整状态计数与动态提示）。
  - 右侧保留高对比的 `桌面与菜单栏` 独立按钮，使顶栏回归「左采样状态 + 刷新 / 右系统管理 + 桌面联动」的清晰双区结构。
  - 更新 `tests/cache-app.test.mjs` 与 `tests/fixtures/card-browser.js` 中对顶栏按钮的定位路径，通过菜单展开并选择对应菜单项进行回归验证。

### 2. 数字字体协调与对齐统一
- **现状**：`.numeric` 全局指定 `ui-monospace, "SF Mono", Menlo, monospace`，与 `9 条`、`6.25 GiB`、`1 条 · 609 MiB` 等中文混排时视觉割裂；同时详情弹窗「运行实例」表的 `进程` / `内存足迹` / `CPU` 列及 `processColumns` 指标列未统一使用 `.numeric`。
- **方案**：
  - 修改 `styles.css` 中的 `.numeric`，去掉 `ui-monospace` 强制等宽字体，保留 `font-variant-numeric: tabular-nums`，保持列对齐的同时与系统 UI 字体（`-apple-system / PingFang SC`）融合；仅 `.path` 等真实代码/路径文本保留等宽字体。
  - 为 `instanceColumns` 的 `进程`、`内存足迹`、`CPU` 及 `processColumns` 的 `内存足迹`、`RSS`、`CPU` 统一补上 `numeric` 类名，确保主表、实例表、进程表与弹窗内数值排版一致。

### 3. 全页搜索框增加一键清空 `×`
- **现状**：`@flowhub/plugin-common/react` 的 `Input` 未内置清除按钮，主榜搜索、详情进程过滤、标签页搜索、Codex 对话搜索及 3 个管理抽屉搜索输入后只能手工退格；Codex 清空文本后还需再次点击「搜索」才能恢复全量。
- **方案**：
  - 新增轻量封装组件 `src/SearchInput.tsx`，基于 `Input` 在非空且未禁用时展示右侧 `×` 按钮（`aria-label="清除搜索"`），点击后清零并回焦输入框。
  - 替换 `App.tsx`、`CodexContexts.tsx`、`BackgroundServices.tsx`、`StartupSettings.tsx`、`FinderExtensions.tsx` 中的搜索输入框。
  - 在 `CodexContexts.tsx` 中，点击一键清空按钮时立即触发 `read({ ...query, offset: 0, search: '' })` 还原列表。

### 4. 主排行表移除冗余「系统归属记账」列
- **现状**：主表并列展示 `活跃足迹`、`RSS`、`系统归属记账` 三列内存指标，后者对大多数进程仅显示「不适用 / 未获取 / 暂不可读」，既让用户难以判断核心内存指标，又把横向滚动基准推宽到 `534px`。
- **方案**：
  - 从 `App.tsx` 主排行表 `columns` 中移除 `系统归属记账` 列（保留详情弹窗内「口径与归组」PopOver 说明，以及桌面小组件卡片自选该指标的能力）；若历史偏好缓存为 `accounting` 排序则保持兼容或安全回退。
  - 将主排行表 `scroll.x` 从 `534` 收紧至 `430`，普通视口下减少无意义的横向滚动条。

### 5. 圆角平滑焦点环替代直角 `outline`
- **现状**：`styles.css` 中 `button:focus-visible`、`row-detail-scroll:focus-visible` 与 `widget-list:focus-visible` 使用 `outline: 2px solid var(--fh-accent); outline-offset: 3px`，在圆角按钮与抽屉中会出现外扩直角方框。
- **方案**：
  - 替换为圆角兼容的柔和 `box-shadow` 焦点环（列表滚动容器使用内阴影 `inset 0 0 0 2px ...`），并在 `@media (forced-colors: active)` 下保留 `outline: 2px solid Highlight` 保障高对比无障碍体验。

### 6. Codex 后台持有对话交互与长路径快捷复制
- **现状**：Codex 对话行只有含工作子进程（`liveProcesses`）时才可点进详情，仅有「后台持有 PID」的对话无法点击标题查看服务进程详情；详情抽屉与对话目录中的长路径也缺乏快捷复制。
- **方案**：
  - 在 `CodexContexts.tsx` 中，只要对话存在 `liveProcesses.length > 0` 或 `liveOwners.length > 0`，即允许点击标题（`.name-link`）打开关联详情弹窗。
  - 在 `App.tsx` 的 `context-detail-modal` 中同步展示 `rowDetail.liveOwners`（后台持有服务进程、共享对话数、足迹及直接「详情」滑出右侧抽屉入口），使仅后台持有的对话也有完整的进程路径与管理上下文可查。
  - 新增轻量复制组件 `src/CopyAction.tsx`（含复制到剪贴板与短暂「已复制」状态提示，以及兼容降级），在详情抽屉的长路径字段（可执行文件、启动路径、工作目录、项目目录、入口脚本）及 Codex 对话目录旁增加一键复制入口，同时确保窄屏（`380px / 560px`）不溢出不折断布局。

---

## 拆分执行与验证计划
1. **Task 1**：基础组件与排版/焦点/主表精简（`SearchInput.tsx`、`CopyAction.tsx`、`styles.css`、主表移除 `系统归属记账`、`.numeric` 统一、各抽屉搜索统一替换、详情抽屉加路径复制）。
2. **Task 2**：顶栏下拉菜单整理与 Codex 对话交互/关联弹窗升级（`App.tsx` 顶栏 `<DropdownMenu>`、`context-detail-modal` 展示 `liveOwners`、`CodexContexts.tsx` 清空即复位 + 标题可点 + 目录快捷复制、同步更新单测与浏览器回归套件）。
3. **Task 3**：全量构建、Rust/Node/Common/约定检查、无头 Chromium 6 宽度深浅主题校验、CLI 安装重载到桌面 FlowHub 并做实机 Accessibility 抽检。

---

## 二期精简：交互冗余收拢、动词统一与授权提示治理

### 1. 生命周期按钮动词去冗余（`App.tsx`、`model.ts`）
- 弹窗已在具体应用上下文内，「打开应用」「退出应用」「退出实例」统一去掉冗余「应用/实例」后缀，改为 **`打开`**、**`退出`**（多 GUI 实例未选中时提示 `选择退出`），与 **`重启`** 对齐。
- 将顶栏危险操作 `全部结束` 改名为 **`终止全部`**（抽屉/单实例仍保留明确终止含义），强化与温和 `退出` 的区分。

### 2. 实例与进程操作列大幅瘦身（`App.tsx`、`styles.css`）
- 实例表 `instanceColumns` 与进程表 `processColumns` 的名称本身即可点击打开右侧详情抽屉，移除每行重复的 **`详情`** 按钮。
- 实例表仅当 `instance.count > 1` 时显示 **`查看进程`**；将 `退出`、`重启`、`结束` 收拢进 `<DropdownMenu label="更多" ...>`（当行仅存在唯一可执行动作时直接放单按钮，避免为 1 个动作嵌套菜单），操作列宽从 `296px` 收紧，避免左侧进程名与启动线索被挤压截断。详情抽屉底栏仍保持完整动作直达。

### 3. 系统监控服务授权提示收拢（`App.tsx`）
- 移除主页面在系统服务 `enabled` 状态下常驻于「整机资源摘要」下方的绿色大横幅 Alert，并去掉普通状态下横插在摘要与主搜索栏之间的黄色授权横幅。
- 将「系统监控服务（授权安装 / 授权更新 / 修复 / 停用并卸载）」统一纳入顶栏 **「系统管理」** 菜单；需要更新或授权时仅在触发器标签或轻量状态提示处呈现，并仅在操作失败未结算（`privilegedFailure`）时展示紧凑异常告警条。

### 4. FlowHub 宿主详情窗口顶栏精简（`flowhub/app/src/surfaces/PluginDetail.tsx`）
- 在原生桌面窗口（`available === true`）加载正常、无报错恢复需求时，隐藏多余的 `.fh-detail-toolbar`（`返回画布` / 重复标题 / `关闭详情`），直接由原生窗口左上角关闭按钮承担关闭，内容区铺满视口。
- 浏览器预览（`!available`）及原生加载出错（`notice` 存在）时仍保留返回画布与重试操作。
