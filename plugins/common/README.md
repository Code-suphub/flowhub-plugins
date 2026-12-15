# FlowHub plugin common

插件公共 UI 基础层。源码只维护一份，插件构建时由
`scripts/package-plugin.mjs` 内联到独立构建目录的 HTML 中，最终 `.fhplugin`
不依赖仓库外路径，也不在各插件源码中维护副本。

## 组件边界

- `flowhub-common.css`：无主题的按钮、帮助气泡、数字输入、字段、表单网格、表格和分页基础样式。
- `flowhub-common.js`：帮助气泡和数字输入的行为，以及表单、表格、分页的轻量 DOM API。
- `src/react/`：React 版 Button、Checkbox、Combobox、DataTable、Field、HelpPopover、Pagination 和 Select；由使用方的 Vite 构建直接打进插件产物。
- 颜色、字体、面板背景和页面布局由具体插件覆盖；公共层不读取业务状态，也不包含插件桥接逻辑。

## 状态、选择与显示格式

- 持续状态使用 `StatusLabel`。业务侧把状态转换为 `neutral / positive / warning / danger`，保留可读文字。加载、重试、保存结果使用 `InlineNotice`。例如 `<InlineNotice tone="progress" appearance="plain">正在采集…</InlineNotice>`。交互按钮放在 `action` 中，避免与通知一起朗读。
- 互斥表单项用 `SegmentedControl` 的 `radioName`，由原生单选组处理方向键。切换同一区域的按钮用 `controls` 关联目标区域的 ID，并在每个 option 上指定唯一的 `id`，让区域的 `aria-labelledby` 指向当前按钮。使用示例见机器插件的 HostEditor 和 MonitoringWorkspace。
- `formatTimestamp(at, style, fallback)` 接收毫秒时间戳，按本地时区显示 24 小时时间。默认 `clock` 精确到秒，`sample` 显示月日和时分，`precise` 增加秒，`full` 再增加年份。原始秒、微秒和字符串由调用方先转换。
- `formatRate(1250)` 显示 1.3 MB/s，入参是十进制 KB/s。`formatGiB(1048576, 'KiB')` 返回不含单位的 1.0，可用于已用量和总量共用单位的场合。`formatUptime(seconds, 'compact')` 在满一天后显示一位小数的天数。缺测值用「—」表示，零值保留。

在 `plugins/resource-monitor` 执行 `pnpm run gallery` 后，使用安装了 Playwright 的 Python 运行 `python3 scripts/check-gallery.py`。使用已安装的 Chromium 可设置 `CHROME_PATH`。脚本仅打开本地模拟预览，检查深浅主题、宽窄窗口、普通和玻璃材质、减少透明度、键盘交互与图表刻度边界，无需连接正式插件。

## 使用方式

源码页面使用构建标记：

```html
<link data-flowhub-common rel="stylesheet">
<script data-flowhub-common></script>
```

`pnpm run build` 会将标记替换为内联 CSS/JS；机器管理和 Docker 的本地预览服务器也会即时完成同样的处理。

脚本暴露 `window.FlowHubCommon`。主要 API 包括：

- `bindHelp()`、`mountNumberFields()`：说明气泡和数字输入行为。
- `selects.mount()`：把原生 `select` 接入统一键盘、搜索和选项同步行为；页面仍可通过兼容类名保留自己的皮肤。
- `field()`、`checkbox()`、`table()`、`pagination()`：用于新页面或逐步迁移的轻量 DOM 组件。

组件逐步迁移，不要求一次性重写所有页面。

React 页面从本地包导入组件，不在浏览器里加载 common 路径：

```tsx
import { Button, Combobox, CopyButton, Field, SearchInput, Select } from '@flowhub/plugin-common/react';
```

Tailwind 入口需使用 `@source` 扫描 `plugins/common/src/react`。公共组件只提供结构、交互和基础视觉，具体页面继续负责业务状态与桥接协议。

## 公共组件验证

```sh
pnpm --dir plugins/common install --frozen-lockfile
pnpm --filter @flowhub/plugin-common run test
```

测试先构建 `plugins/common/dist`，再用 JSDOM 验证组件行为。React 开发依赖及 `csstype` 与现有插件的锁文件版本对齐，确保插件可直接对公共源码进行类型检查。

## 页面控件与交互预览

插件从 `@flowhub/plugin-common/react` 引用以下组件。仅在需要时使用 Ant Design。
资源监控桌面卡片的体积测试禁止引入管理页依赖，Docker 也没有 Ant Design 运行依赖。
这两个入口复用原生按钮组成的受控设置组。管理页继续用 Ant Design 的 Segmented、Table、Modal 和 Drawer。
页面导航使用 Tabs。

```tsx
<PageHeader title="应用">
  <Toolbar appearance="plain" label="显示范围">
    <SegmentedControl label="应用范围" value={scope} onChange={setScope}
      options={[{value:'all',label:'全部'},{value:'top',label:'前五'}]}/>
  </Toolbar>
</PageHeader>
```

- PageHeader 直接排列标题、children 和 actions。Toolbar 的 plain 模式不增加一层背景，允许搜索与筛选在窄窗换行。
- SegmentedControl 的选项值支持字符串或数字。使用 Tab、空格和回车操作，当前值以 aria-pressed 标识，组和单项均可禁用。
- 时间范围等互斥选择可为 SegmentedControl 指定唯一的 radioName，沿用原生单选和方向键操作。选项只放文字或非交互标记。
- ItemCount 使用等宽数字，0 会显示为 0，只有缺失值显示为长横线。StatusDot 支持 neutral、positive、warning、danger。状态含义由调用页的相邻文本提供，圆点只用作装饰。
- 保留 DataTable 或 Ant Design Table 的表头和全部列，在表格内部横向滚动。宿主通过 hosted.css 统一表格、标题、工具栏、弹层和关闭按钮的视觉样式。
- 原生对话框使用 DialogShell。使用 Ant Design 的入口通过 ConfigProvider 的 classNames 将容器、遮罩和关闭按钮分别映射至 fh-panel、fh-panel-mask 和 fh-panel-close，保留原控件的焦点管理。

在插件仓根目录执行 `FLOWHUB_HOST_ROOT=/path/to/flowhub pnpm --dir plugins/resource-monitor run gallery`，
然后打开 `plugins/resource-monitor/dist/gallery.html`。主程序仓库与插件仓库同级且名为 flowhub 或 host 时可省略环境变量。
展示页使用正式组件、管理页主题与宿主 CSS，数据来自内存，禁止联网，输出不进入插件包。
检查明暗、普通和玻璃背景、宽窄窗口、搜索清空、排序、悬停、键盘焦点和弹层关闭。

### 状态反馈、详情和紧凑设置

桌面卡片和未依赖 Ant Design 的插件需要体积较小、能独立打包的控件。插件内使用以下组件，已采用 Ant Design 的管理页面继续使用 Alert 和 Descriptions，数据加载与重试由页面负责。

- InlineNotice 支持 info、warning、error、success 和 progress。错误默认用 alert，普通状态用 status，静态说明可用 role="none"。操作按钮放入 action，避免与提示文字一起被读屏反复播报。
- EmptyState 在首次加载时使用 loading，读取完成后分别显示空结果或内容。已有数据刷新时保留内容，在旁边显示反馈。appearance="plain" 可去掉外框。
- DetailList 使用原生 dl。逐行布局直接传入 dt 和 dd，分栏布局用 div 包住每对字段，在空间不足时自动收为一列。表格仍使用 DataTable 或 Table。
- FormSection 设置 appearance="plain" 即可用于桌面组件设置。保留原生 fieldset 和 legend，子控件通过自己的 label 标注。

```tsx
<InlineNotice tone="error" action={<Button onClick={retry}>重新读取</Button>}>
  {errorMessage}
</InlineNotice>
<DetailList layout="columns">
  <div><dt>设备名称</dt><dd>{name}</dd></div>
  <div><dt>连接方式</dt><dd>{connection}</dd></div>
</DetailList>
```

交互示例位于公共组件预览页的「反馈与详情」。

### 弹窗操作、字段与帮助

在插件的原生 `DialogShell` 中使用 `DialogActions`，由外层 footer 负责间距与换行。选择 `form` 保留浏览器校验和回车提交，或传 `onConfirm` 处理非表单操作。请求和关闭逻辑由调用方持有。提交时同步设置 `busy` 和 `closeDisabled`，仅允许中途取消的任务可单独指定 `cancelDisabled`。额外按钮放在 children。已有 Ant Design Modal 的页面继续沿用原有 footer。

`Field` 从直接子控件读取 required，也可显式声明。提示和错误继续关联输入框。短说明用 help，默认名称为“字段名说明”，可用 helpLabel 自定义。帮助按钮独立于 label。不要把风险提示或校验错误藏在说明里。

`HelpPopover` 可悬停、聚焦预览，点击固定，Esc 收起并回焦。placement 指定优先方向，maxWidth 限制宽度。原生弹窗和轻量卡片共享这套交互，在支持的浏览器中使用原生 popover 顶层来避免被父容器裁剪。旧环境退回固定定位。

```tsx
<DialogShell title="编辑" open={open} onOpenChange={setOpen} closeDisabled={saving}
  footer={<DialogActions form="edit-name" busy={saving} confirmLabel="保存" busyLabel="保存中…" onCancel={close}/>}>
  <form id="edit-name" onSubmit={submit}>
    <Field label="名称" htmlFor="item-name" help="只在当前列表中显示。" error={nameError}>
      <Input id="item-name" required />
    </Field>
  </form>
</DialogShell>
```

公共组件预览页「表格与弹层 → 对话框」提供模拟保存和取消的交互示例。

### 历史曲线

玻璃模式下，公共表单控件和次级按钮使用宿主的卡片交互色，组合框菜单与曲线读数使用宿主面板材质。普通模式和系统「减少透明度」保留实色。业务样式只需指定控件尺寸和排版，避免给这些控件另铺背景。可在资源监控的 `pnpm run gallery` 中打开「表格与弹层 → 显示设置 → 快速筛选应用」，使用方向键查看高亮，Enter 应用筛选，Esc 关闭选项。

`HistoryChart` 统一时间轴、悬浮读数和键盘定位。时间使用毫秒，传入 from、to 和 fixedRange 可让多张图表共享同一时间范围。外层用 SegmentedControl 或 Select 选择范围，保留时长由调用方独立管理。聚焦后可用左右方向键逐点查看，用 Home 和 End 跳到首尾。

- 单条曲线传 `{at,value}`，电量等按变化记录的数据用 `interpolation="step"`。设置 showPoints 显示全部读数。缺测用 null，超过 gapMs 断线，零值有效。
- 多条曲线传 `{at,values}`，按 series 中的名称和颜色逐列绘制。独立处理每条线的缺测，悬停时显示同一时刻的各项数值。
- 百分比默认使用 0–100 轴。自动刻度用 `historyAxis(values)`，非负指标需突出小幅波动时传 `historyAxis(values,true)`。emptyText 自定义空态。
- 「公共组件预览 → 采样曲线」可切换时间范围、清空或恢复模拟数据，不调用真实接口。

```tsx
<HistoryChart label="外设电量" from={from} to={to} fixedRange points={points}
  gapMs={30*60_000} interpolation="step" showPoints />
```

### 搜索、排序与确认操作

这些组合用于 FlowHub 插件内。管理页已有的 Ant Design 表格、抽屉和 Modal 继续使用原组件。独立插件与桌面卡片没有统一的 Ant Design 运行环境，以下组合复用已打包的 Button、SearchInput、Toolbar 和原生 DialogShell。Ant Design 的列表排序示例还需额外的拖放库，插件这里仅需组内拖动和键盘移动。

- `IconButton` 必填 `label`，同时提供无障碍名称和默认悬停提示。使用装饰性的 `Icon` 绘制通用操作，默认 16px，可通过 size 调整。专用设备图和业务指标保留在相应插件。
- `SearchToolbar` 的 ref 指向输入框，清空只更新 query。筛选和操作通过 children 传入，固定范围可传 `search={null}`。
- `FilterBar` 在 SearchToolbar 上组合 `filter`（Select）、`refresh`（RefreshButton）和 `actions`。分类按钮可放在 children。窄窗按容器宽度换行，搜索与刷新分别用 ref 和 refresh.ref。
- `RefreshButton` 的 onRefresh 返回实际请求的 Promise，等待期间禁用重复点击。自动读取通过 loading 传入。未捕获的失败会在按钮旁提示，已有业务错误面板时由调用方处理失败。仅图标模式传 iconOnly、icon 和 label。
- `CopyButton` 默认尝试 Clipboard API 和弹窗内临时文本框。已有可选文本时用 onManualCopy 在 API 不可用时直接选中原文。自定义按钮可用 `useCopyAction`，绑定 buttonRef 并调用 run(event.currentTarget)。返回 false 取消成功提示，keepFailure 保留手动复制入口。验证码有效期、内容和授权仍由插件处理。
- 公共组件预览页的「应用与进程」可试用模拟刷新、筛选和复制列表。

- `SortableSettingsList` 每组使用独立实例和稳定唯一的字符串 key。固定项传 `fixed`，仍可操作其 content。移动时回调源和目标 key，由调用方更新数据并保留隐藏项。上下移按钮允许连续键盘操作，边界不移动。
- `ConfirmDialog` 初始聚焦安全操作。用 cancelLabel、confirmLabel 和 busyLabel 指明具体操作，危险操作传 danger。业务层负责异步操作、校验与关闭。传 `busy` 可在执行期间锁定确认、取消、关闭、Esc 和遮罩。

```tsx
<SearchToolbar query={query} onQueryChange={setQuery} label="设备筛选" search={{label:"搜索设备"}}>
  {filters}
</SearchToolbar>
<FilterBar label="服务筛选" query={query} onQueryChange={setQuery} search={{label:"搜索服务"}}
  filter={{"aria-label":"状态", options, value:status, onChange:setStatus}}
  refresh={{loading, onRefresh:loadServices}} />
<CopyButton text={path} />
<SortableSettingsList items={columns} onMove={moveColumn} />
<IconButton label="恢复列顺序" onClick={()=>setOpen(true)}><Icon name="refresh" /></IconButton>
<ConfirmDialog open={open} title="恢复列顺序？" confirmLabel="恢复顺序"
  onDismiss={()=>setOpen(false)} onConfirm={()=>{resetColumns();setOpen(false);}}>
  保留当前筛选条件。
</ConfirmDialog>
```

在 `plugins/resource-monitor` 执行 `pnpm run gallery` 后打开 `dist/gallery.html`，用「显示设置」调整两种表格的列顺序，再用「恢复列顺序」验证确认和取消。

### 整机与应用详情、趋势和卡片编辑器

`DetailLayout` 复用 PageHeader，按页头、摘要、正文和页脚组织详情。传入带标题的 header 和可访问名称，滚动区域仍由页面控制。`TrendToolbar` 复用 Toolbar，heading 可传文字或指标页签，children 传时间范围与操作。保留消费页原有的 Ant Design Segmented 或公共 SegmentedControl。

`MetricSummary` 以 dl、dt、dd 紧凑排列两到三个相关读数，保留 0 和单位，缺失值显示破折号。适用于并排读数和辅助时间，普通统计列表继续用 StatStrip。独立插件缺少统一的 Ant Design 运行时，这些布局只使用语义标记和插件主题变量。

`WidgetEditorLayout` 的 preview 和 children 分别接收实时卡片和编辑表单。窄窗按预览、表单的顺序堆叠，保持同一组件实例。用 `--fh-preview-column` 设置宽窗预览列宽。草稿、保存和只读策略由编辑器负责。

```tsx
<DetailLayout aria-label="使用历史" header={<h1>整机 CPU</h1>}
  summary={<MetricSummary label="区间摘要" items={statistics}/>}>
  <TrendToolbar label="趋势范围" heading="使用率趋势">{rangePicker}</TrendToolbar>
  {chart}
</DetailLayout>
<WidgetEditorLayout preview={<WidgetPreviewCard><Card config={draft}/></WidgetPreviewCard>}>{form}</WidgetEditorLayout>
```

运行资源监控的 `pnpm run gallery`，切换「整机趋势」或「组件设置」可在正式页面中使用模拟数据，检查明暗主题和宽窄布局。

### 桌面卡片与显示设置

桌面卡片独立打包，不引入管理页的 Ant Design 运行时。卡片外框使用语义化容器，设置行沿用已有的 Checkbox。机器状态的判断、单位和采样窗口由插件提供。

```tsx
<WidgetCard heading={<strong>机器监控</strong>} actions={<StatusLabel tone="positive">在线</StatusLabel>}>
  <WidgetCardBody>
    <span>CPU 18%</span>
    <Sparkline points={[[0, 11], [60, 18]]} windowSize={3600} maxGap={95}/>
  </WidgetCardBody>
  <footer>最近 1 小时</footer>
</WidgetCard>
<SettingRow label="显示采样状态" checked={visible} onChange={setVisible} sample="采样正常"/>
```

- 给父容器设置高度，让 `WidgetCardBody` 单独滚动。标题、操作和页脚放在滚动区外。
- `Sparkline` 按时间升序接收采样点。时间戳、`windowSize` 和 `maxGap` 使用相同单位。空值或超出间隔会断线，`minSpan` 控制纵轴最小跨度。曲线是装饰元素，旁边应提供指标名称与读数。
- `StatusLabel` 使用文字表达状态，色点只作辅助。`SettingRow` 的 `sample` 仅做视觉示例，`compact` 适合紧凑的设置面板。
- 在资源监控预览的「显示设置」里切换「显示采样状态」，关闭面板即可检查状态标签。模拟数据只影响预览。

### 组件设置预览材质

`WidgetPreviewCard` 提供卡片裁切、圆角与底色。插件指定尺寸，预览内容默认不可交互。需要折叠或定位表单的预览可显式传入 `interactive`，同时保持实际卡片的业务操作禁用。此容器不创建额外的弹窗或表单。

宿主通过隔离帧传递玻璃开关和透明度，公共调色板为预览区和卡片提供材质，独立使用时回退为普通底色。资源监控的 `pnpm run gallery` 可在「组件设置」内切换材质，保留当前未保存的标题和排序。

### 折叠区 Disclosure

用在诊断、配置说明和历史记录等可独立开合的内容区。管理页可以使用 Ant Design Collapse 处理手风琴。此处保留原生 `details` / `summary`，以复用现有 `open`、`onToggle`、滚动定位与键盘行为，并让轻量桌面卡片继续独立打包。

```tsx
<Disclosure label="电量历史" hint="保留 7 天"
  onToggle={event => setExpanded(event.currentTarget.open)}>
  {expanded && <History />}
</Disclosure>
```

默认收起，可传 `open` 指定初始展开。标题和提示放在同一行，长内容可以换行。请将按钮、链接和表单放在正文。展开状态由浏览器维护，默认保留正文节点，需要延迟加载时由调用方决定。资源监控预览的「表格与弹层 → 反馈与详情 → 失败」使用正式的排查信息组件，可用 Enter 和空格键开合。

### 列表、侧栏和详情操作

插件的轻量列表入口使用原生按钮语义。管理页的 Ant Design Table 继续负责列、滚动和排序。下例组合适用于插件的局部分区，不接管路由或引入第二套菜单键盘逻辑。

```tsx
<SideNavigation mode="pages" label="资源类型" items={sections} value={section} onChange={setSection} />
<DisclosureButton expanded={open} aria-controls="resources" onClick={() => setOpen(!open)}>资源</DisclosureButton>
<div id="resources" hidden={!open}>
  <ListAction appearance="row" aria-pressed={selected} onClick={inspect}>查看资源</ListAction>
</div>
<DetailActions label="资源操作"><Button onClick={edit}>编辑</Button></DetailActions>
```

- `SideNavigation` 的条目包含 value、label，可传 icon、disabled 和 count。count 省略时隐藏，null 显示待加载，0 正常显示。在现有 `Tabs` 内使用 `mode="tabs"`，由父级控制选中值、方向和面板关联。
- `ListAction` 默认是名称入口，整行用 `appearance="row"`。允许透传 ref 以便详情关闭后回焦，行内避免嵌套交互控件。
- 常规展开用 `Disclosure`。独占展开、延迟加载或与拖动手柄并列时用受控的 `DisclosureButton`，仅图标入口需提供 aria-label。
- `DetailActions` 提供带名称的操作组，保持 DOM 顺序并允许换行，权限、二次确认与请求由页面处理。对话框底部继续用 `DialogActions`。

可运行示例见资源监控公共组件预览的「列表与详情」。

### 图标、开关和浮层

插件管理页通过 Ant Design ConfigProvider 为小号 Switch 配置 `fh-switch` 与 32 × 18 的轨道。轻量编辑器用 `<Checkbox role="switch" label="显示图标" checked={shown} onChange={setShown}/>`。两者使用同一份开关样式和主题色，分别保留组件库及原生表单的键盘、标签与禁用语义。普通复选框保持方形。

`Icon` 包含 cpu、memory、disk、load、swap、rx、tx 等监控图标，默认 16px。请为外层图标按钮提供可访问名称。

`Select` 和 `Combobox` 使用共同的列表定位逻辑。优先在滚动容器中展示，空间不足时借助原生 popover 保持弹窗内部的焦点与主题。操作菜单和帮助提示共享视口边界计算。四者都使用 `fh-floating-surface` 读取宿主面板材质，在资源监控的「控件与浮层」预览里可以切换明暗主题、材质和窗口宽度。

### 自动刷新、读取状态与弹窗

- 在 effect 里 `return pollWhileVisible(3000, read)`。隐藏时停止定时器，重新显示立即读取，慢请求期间跳过定时触发，恢复可见时最多补读一次。传 `{immediate:false}` 可跳过首次读取。业务层负责捕获读取错误、忽略过期响应、协调手动刷新。倒计时与有副作用的操作不使用它。
- `<LoadFeedback loading={pending} initialLabel="正在读取…" hasData={!!result} error={error} retry={reload}/>` 只展示提示，数据视图由调用方保持挂载。刷新同一对象失败时保留旧数据并明确标注。切换对象时先核对标识，避免串用前一条结果。
- 纯数据模块从 `@flowhub/plugin-common/format` 引入 `formatPercent`、`formatBytes` 等。百分比传实际百分数，保留零和多核 CPU 超过 100% 的读数。内存使用二进制 MiB/GiB，镜像大小使用十进制 MB/GB。
- `DialogShell` 的 Escape 只向父级请求关闭。保存中传 `closeDisabled`，有未保存内容时可先确认再更新 `open`。关闭后回到原入口，避免重新打开时被上一次的回焦打断。

可在资源监控公共组件预览的「表格与弹层 → 反馈与详情」切换加载、过期和失败状态，并点击「重新读取」。

### 中文输入和分层关闭

- `DialogShell` 在捕获阶段保护内部表单。输入法选字期间以及结束后的 80 毫秒内，拦截误提交和原生取消。长按回车不能重复确认，文本域仍可连续换行。独立表单可用 `const guard = useInputGuard()` 和 `<form {...guard.bindings} onSubmit={submit}>`。业务仍负责保存中禁用与校验。
- 自定义快捷键先判断 `isComposingKey(event.nativeEvent)`，单次操作再排除 `event.repeat`。WebKit 可能只报告键码 229。
- `SearchInput` 有内容时 Esc 清空并保持焦点，空值向外传递。已展开的弹窗菜单先收起并回焦，下一次 Esc 才关闭弹窗。公共组件预览的「表格与弹层 → 对话框 → 标题预设」可验证。

### 通知、设置、筛选和草稿

以下行为由插件包统一管理，插件自行处理权限、校验、数据接口和业务文案。通知用已有的 InlineNotice，放弃确认用已有的 ConfirmDialog，不引入全局消息层。

- `const feedback = useNotice("success")` 配合 `<NoticeBanner {...feedback}/>`。调用 `feedback.notify(text, tone)` 替换当前通知。成功和普通信息显示 4 秒，告警、进度、错误保留到手动关闭或操作更新。
- `const settings = useSettingsSave(write)` 配合 `<SettingsFeedback state={settings.state} retry={settings.retry}/>`。保存和恢复默认调用同一个写入函数。自动保存必须传完整的最新偏好快照，等待上一次写入结束后再写最新版本。不要用来提交互相独立的命令。重试不重复已经成功的写入。
- `useQueryRead({read, key, query, enabled, revision})` 只用于查询。用 useCallback 固定 read，key 包含目标、筛选和分页。搜索停顿 250 毫秒再请求，清空、切换筛选和重试立即生效。相同在途请求复用，变更目标或卸载后忽略过期回复。写入后增加 revision 强制获取新数据。仅在同一个列表搜索时启用 keepPrevious，详情必须按对象隔离。已有自己的采样逻辑时可单用 `scheduleSearch(query, run)`。
- `<NoMatches title="没有匹配的记录" reset={resetFilters}/>` 保留表头与滚动容器。重置只清理当前筛选并回焦搜索框，不改排序。无数据、加载中和读取失败继续使用各自状态。
- `const draft = useDraftClose({dirty, busy, close, identity})`。取消和 DialogShell 关闭请求都调用 draft.requestClose，在原弹窗内渲染 draft.confirmation。保存成功直接关闭。此钩子只保存确认状态，不保存表单值或凭据。
- 请求结束后需间隔一段时间再采样时使用 `pollWhileVisible(ms, read, {afterRead:true})`。倒计时、执行操作、特定连接重试保留原有业务节奏。

资源监控组件预览的「表格与弹层」提供无结果重置、对话框修改与放弃、保存失败重试示例。构建后运行 `python3 scripts/check-gallery.py` 验证普通、玻璃、减少透明度、明暗和窄窗布局。设置 `FLOWHUB_GALLERY_SHOTS` 为本地目录可同时导出模拟数据截图。

### 插件通用交互

- 管理页从 `@flowhub/plugin-common/transport` 导入 `createTransport(window, options)`，调用 `invoke(method, params)`，卸载调用 `dispose()`。页面只接受父窗口回应，组件另核对 token。外设保留 44 秒超时，普通管理页默认 125 秒。资源监控使用同一模块的 `requestQueue`，单独处理跟踪号、迟到响应和不同操作的超时。写操作不自动重试。凭据和表单内容不要写进队列元数据。
- `const {busy,run} = useExclusiveAction()` 用于一次性提交。传入 `run(async () => { ... })` 的工作同步加锁，完成后释放，重复点击不排队。按钮同时设置 disabled。调用方负责业务错误与成功后的刷新。需要合并快照的设置继续使用 `useSettingsSave`。
- 仅当前可见页面的主搜索框设置 `<SearchInput searchShortcut />`。⌘ K 或 Ctrl K 聚焦，Esc 先清空输入。需要切换页面才出现的搜索框用 `useSearchShortcut(ref, enabled, reveal)`，reveal 使用稳定回调。输入法组合、菜单、对话框和终端优先处理键盘事件。
- 详情页调用 `useListReturn(root, 'data-item-id', '#filter')`，打开前 `remember(id)`，返回时 `restore(true)` 在下一帧根据当前行标识回焦并恢复页面纵向滚动；行已不存在则聚焦筛选框。多层导航由业务保留栈，使用 `restoreListFocus`。在当前详情区按需接入 `detailEscape`，无需接管原生弹窗的 Tab 与 Esc。
- JS 断点用 `useNarrow(width)` 或事件中调用 `isNarrow(width)`，与业务布局断点保持一致。工具栏允许换行，表格继续在内部横向滚动。使用 `formatElapsed(ms)` 和 `formatNumber(value, digits)` 展示耗时和带分组的读数。
- 玻璃面板和内嵌区按需增加 `fh-glass-panel` 与 `fh-glass-inset`。普通材质和减少透明度使用页面实色样式。控件和浮层的动画时长由 `--fh-motion-control`、`--fh-motion-surface` 与 `--fh-motion-spin` 统一，系统开启减少动态效果时禁用。

### 六插件预览和回归

在插件仓库根目录运行 `pnpm run gallery`，打开 `plugins/resource-monitor/dist/gallery.html`。需安装六个插件的前端依赖，主仓不在相邻目录时设置 `FLOWHUB_HOST_ROOT`。保留资源监控目录中的轻量单插件 gallery 命令。预览通过各自正式的 Vite 配置加载页面组件，机器页使用 FleetPage 与模拟快照，其他页面使用既有只读数据源，独立文档隔离样式。模拟适配器只参与预览构建，不打进插件发布包。

安装 Python Playwright 并配置 Chromium 后，在仓库根目录执行：

```sh
python3 plugins/resource-monitor/scripts/check-gallery.py
python3 plugins/common/gallery/check-panels.py
```

可用 `CHROME_PATH` 指定浏览器，设置 `FLOWHUB_GALLERY_SHOTS` 保存截图到仓库外。检查覆盖宽窄窗、明暗和两种材质、表格结构、搜索与返回焦点，基于布局和实际计算颜色断言，截图供人工核对。WebView 原生权限与真实业务请求另行验收。

`pnpm run check` 和根目录测试会扫描插件 src，报告跨插件同名组件、常见硬编码主题色和重复原生控件。该静态检查按名称和常见写法提示，无法判断全部语义重复。原生文件选取、拖动手柄等特殊用途按元素在检查脚本中说明。

## 宿主和插件的材质约定

宿主提供原生背景、主题变量和材质开关。插件负责布局、内容和交互。主程序只识别公开的 `fh-` 类名，插件内部选择器放在插件自己的样式表里。

- 工作区最外层用 `fh-workspace`。标题使用 `PageHeader` 或带标题的 `DetailLayout`，详情分块用 `fh-detail-tile`。图表、菜单和会滚动的表格保留自己的层次。
- 卡片标题和滚动区用 `WidgetCard`、`WidgetCardBody`，工具按钮用 `WidgetCardAction`，分段选择用 `SegmentedControl`。外设中心和 Docker 的卡片都有独立构建入口，原有数据控制器只负责业务内容和宿主通信。
- 编辑字段放入 `WidgetEditorFields`。宿主提供预览时给它添加 `fh-widget-editor`，插件自带预览时使用 `WidgetEditorLayout` 和 `WidgetPreviewToolbar`。只有提供修改前快照的编辑器才展示对比开关。
- 排序用 `SortableSettingsList`。外设中心的动态设备行通过 `bindPointerOrder` 复用相同的拖动和键盘逻辑。列表项和手柄分别用 `data-order-item`、`data-order-handle` 指向同一个稳定标识，横排列表标记 `data-axis="x"`，卸载或重绘前调用 `dispose()`。
- 弹窗使用 `DialogShell`、`ConfirmDialog`。资源监控的复杂内容通过 `ResourceDrawer`、`confirmationProps` 适配 Ant Design，统一处理忙碌状态、取消和焦点返回。浮动菜单统一标记 `fh-floating-surface`。
- 普通表格用 `DataTable`，需要自定义列组时用 `TableFrame` 包住 `colgroup`、`thead`、`tbody`，在表格上设置最小宽度。参考资源监控的 `CodexContexts`。窄窗保留表头和各列，表格内部横向滚动。

构建后运行 `node scripts/check-built-ui.mjs plugins/<id>/build` 校验入口资源和组件标记。切换玻璃时应保留草稿、滚动位置及焦点。
