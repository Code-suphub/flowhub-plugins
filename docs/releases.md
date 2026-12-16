# 插件自动构建与发布

`Plugin CI and Release` 工作流在 main 推送、PR 和 `<插件 ID>-v<版本>` 标签推送时运行。

- 普通改动：按 `plugins/<id>/` 选择受影响插件；`plugins/common/`、公共脚本或工作流改动验证并构建全部插件。构建目录中的 UI 会内联公共包，只测试和构建，不发布安装包。
- 标签：只构建该插件，要求清单、npm 包及 Cargo 版本一致。目前仅构建 Apple Silicon，Intel 暂停；所配置架构全部成功后发布完整 Release。
- 不缓存 Rust target；临时上传产物保留 3 天。正式 Release 独立按插件版本保留，不标记为仓库级 latest。

## 主程序与插件联合检查

两个仓库的 PR、main 推送和发布标签都会运行 `joint-ui`。标签只发布目标原生包，联合检查始终构建全部插件的界面。检查失败会阻止发布。插件仓库默认取主程序的 main，主程序仓库默认取插件的 main。跨仓库同步改动时可通过仓库变量 `FLOWHUB_HOST_REF` 和 `FLOWHUB_PLUGINS_REF` 指向对方已推送的配套提交，合入后清除变量。

联合检查在独立目录生成没有后端和签名的浏览器测试包。两个仓库复用插件项目的 `.github/actions/joint-ui`，由 `scripts/check-joint-ui.sh` 安装锁定依赖，构建主程序和插件，并运行 Chromium 测试。缺少主程序构建产物会直接失败。测试仅使用模拟数据。

### 联合检查覆盖范围

| 维度 | 自动检查入口 | 仍需单独验证的条件 |
| --- | --- | --- |
| 视觉、材质、控件 | 枚举宿主 HTML 和插件清单。检查明暗切换、玻璃开关、透明度、可见标题、搜索框、刷新按钮、配置字段和卡片工具的尺寸 | 在 macOS 原生窗口检查模糊、圆角和降低透明度 |
| 表格和复合控件 | 检查窄窗溢出、固定列、排序、趋势范围、菜单和帮助浮层 | 实际长名称和大数据量 |
| 弹窗、草稿 | 新建、改名、删除、紧凑状态条、插件来源、导入账户、切换组件来源和四种插件编辑器 | 真机配对、凭证导入及外部授权只在隔离环境验证 |
| 保存和恢复 | 浏览器模拟写入失败和重试。宿主内存测试模拟并发写入、队列回滚、失败后无关操作及置顶警告 | 真实系统磁盘故障不在用户数据目录注入 |
| 键盘和焦点 | 菜单方向键、Tab、Shift+Tab、Esc、输入法事件、嵌套弹窗和边界排序 | macOS 输入法候选、VoiceOver 和全键盘控制 |
| 窗口生命周期 | 画布暂停、恢复、跨窗口锁定、仅查看、详情返回和失效响应 | 多显示器、实际休眠及重启后的窗口位置 |
| 工程约束 | 构建产物检查、独立依赖、源文件约定检查和跨仓库组合测试 | 有意保留的业务行为需随代码说明 |

新增宿主页面或插件时，补齐可独立运行的模拟数据，保证新入口进入检查。涉及写入的功能需验证失败后的界面、下一次无关写入和重新打开三个状态。后台任务或远程会话的关闭方式要保留显式断开能力。一次性口令随关闭清除，不自动保存为草稿。

本地已有原生构建时，先在主程序 app 目录执行 `pnpm run build:ui`，再到插件根目录执行 `FLOWHUB_HOST_ROOT=/path/to/flowhub pnpm run build`。需安装 Python Playwright 和 Chromium。只复查界面可执行 `FLOWHUB_HOST_ROOT=/path/to/flowhub python3 scripts/check-rendered-ui.py`。

## 发布步骤

先更新插件的 `flowhub-plugin.json`、`package.json`、`package-lock.json`、`backend/Cargo.toml` 和 `backend/Cargo.lock` 版本，提交并推送，再执行：

```sh
git tag machines-v0.2.1
git push origin machines-v0.2.1
gh run list --workflow plugins.yml
```

第一次发布沿用现有未发布版本 `machines-v0.2.0`。标签版本不匹配时在构建前失败。禁止覆盖已发布标签；发布任务失败留下的 draft 可删除后重跑，已公开版本请发新标签。

## 产物与签名

每个架构生成 `.fhplugin`（schema 2 JSON，内含清单、UI 和可执行文件的 Base64）、`.minisig` 和 `.sha256`。所配置架构完成后重新验签，再生成 `catalog.json` 和 `release-key.pub`。恢复 Intel 时，在 `scripts/release.mjs` 的 `releaseTargets` 中添加 `{runner:'macos-15-intel',target:'macos-x86_64'}` 并更新对应测试；构建矩阵和完整性校验共用此配置。旧版 Intel 产物保留。

私钥从 Actions Secret `PLUGIN_SIGNING_KEY` 读取，只在签名步骤写入临时文件，用完删除。仓库仅保存 `release-key.pub` 公钥。不要随发布更换密钥；更换前需安排来源公钥迁移。

FlowHub 来源地址使用具体插件 Release 的 `catalog.json`，不能使用全仓库的 `releases/latest`。索引包含该次发布所配置架构的完整清单，尚未提供自动合并所有插件最新版的统一索引。

当前仓库公开，FlowHub 可直接使用 Release 的 HTTPS 索引。如果以后改为私有仓库，FlowHub 目前的 HTTPS 来源不支持 GitHub 私有仓库鉴权；届时需另行提供可访问的签名产物来源。

## 本机构建并手动发布

Actions 不可用时，可以在对应架构的 Mac 上完成相同的测试、打包和签名，再上传 Release；无需更换已有签名密钥。以下以外设中心为例：

```sh
npm --prefix plugins/device-center test
npm --prefix plugins/device-center run build
export PLUGIN_SIGNING_KEY_FILE=/path/to/existing-plugin-signing.key
export GITHUB_REPOSITORY=Code-suphub/flowhub-plugins
export GITHUB_REF_NAME=device-center-v0.2.7
node scripts/release.mjs bundle device-center macos-aarch64
node scripts/release.mjs catalog
```

按前述规则提交版本和推送新标签。手动发布的提交可加 `[skip ci]`，避免同时触发 Actions；本地测试和验签仍须通过。不要覆盖既有公开版本。

```sh
gh release create "$GITHUB_REF_NAME" --verify-tag --draft --latest=false \
  --title "$GITHUB_REF_NAME" --notes-file /path/to/release-notes.md release-output/*
# 核对草稿中的完整产物、校验值和签名后公开。
gh release edit "$GITHUB_REF_NAME" --draft=false --latest=false
```

外设中心 0.2.7 的来源索引为 `https://github.com/Code-suphub/flowhub-plugins/releases/download/device-center-v0.2.7/catalog.json`，来源公钥使用仓库的 `release-key.pub`。索引指向具体版本，后续发布需更新来源地址；目前没有插件自动升级机制。
