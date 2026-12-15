# FlowHub Plugins

FlowHub 官方插件集中在本仓库维护。每个插件保留独立的清单、版本、依赖、构建命令和安装包；宿主在 [flowhub](https://github.com/Code-suphub/flowhub) 仓库维护。

## 插件目录

| 插件 | ID | 目录 | 文档 |
| --- | --- | --- | --- |
| 机器管理 | `machines` | `plugins/machines` | [说明](plugins/machines/README.md) |
| Docker 管理 | `docker` | `plugins/docker` | [说明](plugins/docker/README.md) |
| 社交聚合 | `social-hub` | `plugins/social-hub` | [说明](plugins/social-hub/README.md) |
| 2FA 验证码 | `twofa` | `plugins/twofa` | [说明](plugins/twofa/README.md) |
| 应用资源监控 | `resource-monitor` | `plugins/resource-monitor` | [说明](plugins/resource-monitor/README.md) |
| 外设中心 | `device-center` | `plugins/device-center` | [说明](plugins/device-center/README.md) |

每个插件使用同一套目录布局：

```text
flowhub-plugins/
  plugins/
    <插件 ID>/
      flowhub-plugin.json     # 清单：ID、版本、入口页、可执行文件与权限
      backend/                # Rust 后端源码（独立 Cargo 工程）
      ui/                     # 插件页面
      scripts/build.mjs       # cargo build --release 后复制到 bin/
      dev/                    # 本地预览（可选）：vite.config.mjs 或独立静态服务
      tests/                  # 自动化测试与手工冒烟脚本
      docs/                   # 插件自身的说明（可选，简单插件只用 README.md）
      bin/                    # 本地构建产物，不提交
```

约定：`scripts/` 只放构建脚本，预览放 `dev/`，测试与冒烟放 `tests/`，其余说明优先写进 `README.md`。`node scripts/check-plugins.mjs` 会逐项校验下列要求，并拦下 schema 1 清单、`.codex-plugin/` 脚手架等历史残留：

- 清单 `schema` 为 2，`id` 与目录名一致，`version` 为 `x.y.z`，且与 `package.json`、`backend/Cargo.toml` 三处一致；
- `ui` 指向存在的 HTML 页面，`widget.card/editor/detail` 若声明也必须是存在的 HTML 页面；
- `executable` 是插件目录内的相对路径（禁止绝对路径与 `..`）；
- 存在 `README.md`、`pnpm-lock.yaml`（兼容保留 `package-lock.json` 的插件）、`backend/Cargo.toml`，以及 `build`、`test` 两个包管理器脚本。

## 在仓库根目录开发

```sh
pnpm run install:machines      # 等价于 pnpm --dir plugins/machines install --frozen-lockfile
pnpm run dev:machines          # 仅 machines、docker 提供 dev 预览
pnpm run build                 # 依次构建全部插件
pnpm run check                 # 校验插件目录约定
pnpm test                      # 先校验约定，再依次测试全部插件
```

`build`、`test` 由 `scripts/run-all.mjs` 遍历 `plugins/*/flowhub-plugin.json` 执行，并跳过没有对应脚本的插件；也可以进入单个插件目录直接运行 `pnpm run build`、`pnpm test`。每个插件独立维护依赖锁文件。CI 在 `plan` 阶段就会跑 `check-plugins` 和 `check-shared-ui`，缺文件或版本不一致不会拖到打标签发布时才暴露。

FlowHub 从本地目录安装时，先在插件目录运行 `pnpm run build`，再选择 **`plugins/<插件 ID>/build`**，不是仓库根目录或源码目录。构建目录包含自包含的 `flowhub-plugin.json`、`ui/` 和 `bin/`；公共 UI 会在构建阶段内联，不依赖仓库外路径。

### 宿主与插件联合验收

设置 `FLOWHUB_HOST_ROOT` 后，根目录的 `pnpm run build` 会在全部插件构建完成后自动执行联合验收。可用 `FLOWHUB_PYTHON` 指定装有 Playwright 的解释器。单插件独立发布不依赖宿主仓库，CI 仍检查共享控件规范。

也可先构建全部插件，在装有 Playwright 的 Python 环境中运行下列命令。未指定 `CHROME_PATH` 时使用 Playwright 自带的 Chromium。

```sh
FLOWHUB_HOST_ROOT=/path/to/flowhub python3 scripts/check-rendered-ui.py
```

脚本在隔离的 iframe 里加载构建产物与宿主的实际样式，拦截网络并模拟消息。它检查浅色、深色、普通和玻璃状态的控件尺寸及背景，比较外设中心切换材质前后的截图，比较 390px 与 820px 下的主导航和开关，验证 Compose 拖动与键盘排序、保存重置和 Docker 确认框的焦点。还会验证排行表格与固定列的玻璃切换、窄窗横滚、历史分段键盘操作和菜单焦点。宿主已执行 `pnpm run build:ui` 时，还会对照桌面工具栏菜单的实际按键行为。原生窗口毛玻璃仍需在 macOS 上验收。

组件通过清单的 `widget.presentation` 声明编辑方式。由宿主提供只读预览时使用 `preview: "host"`，内部已包含预览时使用 `preview: "embedded"`。`standardSize` 可提供标准宽高，`foldViews` 可指定允许折叠的视图。声明展示方式不会开放额外接口。

## 添加新插件

在 `plugins/<插件名>/` 下创建独立插件，使用唯一的插件 ID，并在上表登记。插件版本由各自的 `flowhub-plugin.json` 管理，无需与宿主或其他插件一起升级。发布标签使用各插件前缀，例如 `machines-v0.2.1`。已配置按变更验证、按标签发布的工作流，详见 [自动发布说明](docs/releases.md)。当前构建约定为每个插件提供 build/test 脚本和 Rust backend，按锁文件选择 pnpm 或兼容 npm；其他技术栈需扩展发布工作流。此次迁移的验证和待验项见[验收清单](docs/pnpm-migration.md)。

## 从旧仓库迁移

本仓库由 `Code-suphub/flowhub-machines-plugin` 重命名而来，保留完整 Git 历史。已有克隆可更新远程后拉取：

```sh
git remote set-url origin https://github.com/Code-suphub/flowhub-plugins.git
git pull --ff-only
```

迁移后需要在 FlowHub 中重新选择 `plugins/machines` 安装。插件 ID 仍为 `machines`，原运行数据目录不变，机器配置、加密凭据、备份和历史无需搬进源码仓库。
