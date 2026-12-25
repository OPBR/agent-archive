# Agent Archive

**12 种 AI 编程助手，一个搜索框。**

上周修复重复扣款时，用的是 Claude Code 还是 Codex？搜一次「结账」，就能跨助手找到当时的对话和代码。记不起关键词，也可以按项目和日期找回。

[下载桌面版](https://archive.opbr.xyz/zh/download) · [使用文档](https://archive.opbr.xyz/zh/) · [版本记录](https://github.com/OPBR/agent-archive/releases) · [English](README.md)

[![CI](https://github.com/OPBR/agent-archive/actions/workflows/ci.yml/badge.svg)](https://github.com/OPBR/agent-archive/actions/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/docs-live-5B5BD6)](https://archive.opbr.xyz/zh/)
[![Release](https://img.shields.io/github/v/release/OPBR/agent-archive?include_prereleases&label=release)](https://github.com/OPBR/agent-archive/releases)
[![License](https://img.shields.io/github/license/OPBR/agent-archive)](LICENSE)
![平台](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)

会话留在本机。无需登录或 API Key，无遥测，只读访问原始日志。

![搜索「结账」，在数据洞察中选择日期，回到原始会话并查看年度报告](docs/assets/demo.zh-CN.gif)

*演示使用模拟会话。也可直接查看[搜索结果](docs/assets/search.zh-CN.png)和[数据洞察](docs/assets/insights.zh-CN.png)。*

## 你的 AI 编程年度报告

今年哪位助手收到的消息最多？你最常在几点写代码？打开 **数据洞察 → 年度报告**，翻看活跃天数、连续记录、常用项目和助手排行。

![三种年度分享卡片示例，从左到右依次为年度成绩单、人格海报和搭档排行](docs/assets/rewind.zh-CN.jpg)

选择一张卡片保存为 PNG。卡片不含对话、项目名或路径，每日热力图由你选择是否展示。

> 统计只覆盖本机日志和快照中带有效时间的用户文本消息。换过设备、清理过日志或缺少时间戳，都可能让统计出现空缺。上图为模拟数据。

## 从活跃的一天回到那段代码

1. 在侧栏打开 **数据洞察**，选择最近 7 天、30 天或自定义日期。
2. 按助手或项目缩小范围，点击某一天的柱子，查看匹配的历史会话。
3. 打开会话，直接跳到这段时间内最后一条匹配的用户消息。返回时保留筛选条件。

![数据洞察中的每日活动、助手分布和活跃项目](docs/assets/insights.zh-CN.png)

首次打开应用会显示使用指南。随时可以从侧栏重新打开，了解搜索、导出和会话续接。

## 功能

- **继续上次的工作。** 在内置终端或系统终端中恢复受支持的会话。
- **保留重要记录。** 导出 Markdown，或在日志被清理前保存本地快照。
- **让助手查历史。** 通过本地只读 MCP 服务，让当前助手检索此前的会话。

<details>
<summary>展开完整功能清单</summary>

- **自动发现，只读访问。** 自动找到本机所有受支持智能体的日志，源文件只会被
  读取，不会被写入。
- **统一时间线。** 所有助手会话汇总在一处，按项目分组，并标注来源。
- **全文搜索。** 覆盖提问、回复、工具名称与工具入参，支持高亮片段和跳转到
  对应消息。
- **好用的会话视图。** Markdown 渲染、代码高亮、可折叠的工具调用与思考过程、
  明暗主题，以及键盘操作（`/` 搜索、`j`/`k` 切换、`e` 导出、`Esc` 清除）。
- **Markdown 导出。** 桌面端可选择目标文件夹导出单个会话或整个归档，并选择是否
  包含工具调用。
- **应用内终端继续。** 支持 resume 的会话可直接在应用底部终端面板中继续，也可以在
  对应工作目录打开系统终端；仍可复制安全的 resume 命令作为兜底。
- **本地只读 MCP 服务。** 通过 stdio 把本地归档提供给 Claude Code、Codex、Grok Build、
  OpenCode、Kimi Code、Gemini CLI、Copilot CLI 等客户端查询；不开放端口、不上传、
  不修改客户端配置。
- **中英双语界面。** 英文与简体中文均完整实现。
- **本地 SQLite FTS5 缓存。** 海量历史依然流畅，未变更的文件不会重复解析。
- **本地快照。** 可选地把完整会话副本保存在应用数据目录，源日志被智能体清理后
  仍可使用。自动快照默认关闭，达到可配置上限（默认 2 GB）后会暂停；仅快照会话
  仍可搜索和导出。
- **不内置示例数据。** 应用从空状态启动，只展示从本机智能体日志中找到的会话。
- **托盘常驻与单实例。** 关闭窗口会隐藏到系统托盘，再次启动会聚焦已有窗口；
  Windows 上自绘标题栏会跟随应用的浅色/深色主题。
- **应用内更新（v0.1.1+）。** 更新包经过签名校验，通过 Cloudflare 镜像提供，
  GitHub 作为后备；v0.2.0 及之后的版本每次启动静默检查一次并保留手动检查，
  发现新版本时在侧边栏显示当前版本与最新版本；没有定时轮询或遥测。

</details>

## 支持的智能体

Claude Code · Codex · Grok Build (Cursor) · Antigravity · WorkBuddy · CodeBuddy · OpenCode · OpenClaw · DeepSeek Harness · Kimi Code · Gemini CLI · GitHub Copilot CLI

<details>
<summary>查看 12 种助手的日志位置和支持范围</summary>

| 智能体 | 数据位置 | 说明 |
|---|---|---|
| Claude Code | `~/.claude/projects/**/*.jsonl` | 文本、工具调用/结果、思考过程、AI 标题 |
| Codex | `~/.codex/sessions/**/rollout-*.jsonl` | 会话元数据、消息、函数调用、推理 |
| Grok Build（原 Cursor） | `~/.cursor/projects/*/agent-transcripts/**/*.jsonl`（桌面端）和 `~/.grok/sessions/*/*/updates.jsonl`（CLI） | 桌面端 JSONL 与 CLI ACP 更新；支持 `GROK_HOME` |
| Antigravity | `~/.gemini/**/*.jsonl` | 尽力解析；Gemini 聊天文件单独处理 |
| WorkBuddy | `~/.workbuddy/projects/**/*.jsonl` | 兼容 `~/.workbuddy-*` 变体目录 |
| CodeBuddy | `~/.codebuddy/projects/**/*.jsonl` | 与 WorkBuddy 相同的记录格式 |
| OpenCode | `~/.local/share/opencode/opencode.db` | 只读 SQLite，每个会话一条记录 |
| OpenClaw | `~/.openclaw/agents/*/sessions/*.jsonl` | 跳过子智能体与频道日志 |
| DeepSeek Harness | `~/.dsh/sessions/**/session.v*.jsonl[.zstd]` | 每个会话取最新一代，应用内解压 zstd |
| Kimi Code | `~/.kimi-code/sessions/*/*/agents/main/wire.jsonl` | 仅主智能体，跳过子智能体 |
| Gemini CLI | `~/.gemini/tmp/*/chats/session-*.json[l]` | 支持 JSON 与 JSONL 会话文件 |
| GitHub Copilot CLI | `~/.copilot/session-store.db` | 只读 SQLite，每个会话一条记录 |

暂不支持：Grok Build 桌面端 `state.vscdb`、Windsurf、Cline、Roo Code、Aider。见下方路线图。

</details>

## 安装

```powershell
# Windows
winget install --id OPBR.AgentArchive -e

# Windows（Scoop）
scoop bucket add opbr https://github.com/OPBR/scoop-bucket
scoop install agent-archive
```

```bash
# macOS
brew install --cask opbr/tap/agent-archive
```

也可以让编程智能体通过[安装 Skill](https://archive.opbr.xyz/zh/guide/skill)
自动安装并接入本地只读 MCP：

```text
Install Agent Archive on this machine and connect its local read-only MCP
server to this agent. Read and follow:
https://archive.opbr.xyz/skills/agent-archive/SKILL.md
```

也可以从[下载页](https://archive.opbr.xyz/zh/download)或
[GitHub Releases](https://github.com/OPBR/agent-archive/releases)下载最新
安装包。Cloudflare 镜像提供的是同一批文件：

| 平台 | 安装包 |
|---|---|
| Windows x64 | [安装器 `.exe`](https://dl.opbr.xyz/agent-archive/latest/windows-x64-setup.exe?v=0.6.0) · [`.msi`](https://dl.opbr.xyz/agent-archive/latest/windows-x64.msi?v=0.6.0) |
| macOS Apple Silicon | [`.dmg`](https://dl.opbr.xyz/agent-archive/latest/macos-apple-silicon.dmg?v=0.6.0) |
| macOS Intel | [`.dmg`](https://dl.opbr.xyz/agent-archive/latest/macos-intel.dmg?v=0.6.0) |
| Linux x64 | [AppImage](https://dl.opbr.xyz/agent-archive/latest/linux-x64.AppImage?v=0.6.0) · [`.deb`](https://dl.opbr.xyz/agent-archive/latest/linux-x64.deb?v=0.6.0) · [`.rpm`](https://dl.opbr.xyz/agent-archive/latest/linux-x64.rpm?v=0.6.0) |
| Linux arm64 | [AppImage](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.AppImage?v=0.6.0) · [`.deb`](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.deb?v=0.6.0) · [`.rpm`](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.rpm?v=0.6.0) |

每个版本还提供 Windows 便携 zip（`agent-archive-<version>-windows-x64-portable.zip`）、
全平台独立 `aa` CLI 二进制和 `SHA256SUMS.txt`。

`dl.opbr.xyz` 由多个 OPBR 项目共用，Agent Archive 位于 `/agent-archive/`
路径下；GitHub Releases 仍然是备用入口。

当前安装包尚未签名，Windows SmartScreen 和 macOS Gatekeeper 会在首次启动时
提示。Windows 选择 **更多信息 → 仍要运行**；macOS 右键选择 **打开**。如果
macOS 提示应用已损坏，请执行
`xattr -dr com.apple.quarantine "/Applications/Agent Archive.app"` 清除隔离
属性；详见[安装指南](https://archive.opbr.xyz/zh/guide/getting-started)。代码
签名与公证已在计划中。

## 更新

v0.1.0 没有内置更新器。如果你还在 v0.1.0，请先从
[下载页](https://archive.opbr.xyz/zh/download)或
[GitHub Releases](https://github.com/OPBR/agent-archive/releases) 手动安装
一次 v0.1.1；从 v0.1.1 起，可以在侧边栏使用 **检查更新**。v0.2.0 及之后的版本每次启动还会静默检查一次，发现新版本时在侧边栏显示提示，但仍需
点击 **下载并安装** 才会安装；应用不会定时轮询，也不会自动下载。v0.1.1 从
GitHub 读取更新清单；之后的构建优先访问 Cloudflare 镜像，失败时回退到 GitHub。
无论哪种情况，更新包本身都可能从镜像下载。Linux `.deb`/`.rpm` 用户请使用包
管理器，或手动下载新安装包。详见
[更新指南](https://archive.opbr.xyz/zh/guide/updates)。

## 隐私

- **完全本地。** 会话从你的磁盘读取，索引保存在应用本地数据目录的 SQLite
  数据库中，不会上传到任何地方。可选的本地快照保存在同目录的 `snapshots.db`，
  是未加密的本机副本，可随时在应用内删除，不会上传。
- **只读。** 应用不会写入、删除或修改任何源日志。
- **无遥测、无账号、无 API Key。** 不会上传会话数据。v0.1.0 不发起网络
  请求；从 v0.1.1 起，应用只会为了检查或安装更新而访问更新源：v0.1.1 使用
  GitHub，之后的构建优先使用 Cloudflare 镜像、失败时回退到 GitHub。v0.2.0
  及之后的版本每次启动还会静默请求一次更新清单；请求不包含会话数据或持久安装
  ID，浏览器演示和 CLI 不发起任何网络请求。
- **导出文件请自行检查。** 日志和导出内容可能包含密钥或私有代码，分享前请
  先审阅。

## 连接 Agent（MCP）

在桌面端侧栏点击 **连接 Agent**，可一键把 Agent Archive 接入 Claude Code、Codex、
Grok Build、OpenCode、Kimi Code、Gemini CLI、GitHub Copilot CLI 以及其他 MCP
客户端。应用会先写入 `.bak` 备份，并且只更新 `agent-archive` 这一项；也可以手动
复制命令或配置。服务通过 stdio 在本地运行——不开放端口、不上传、不写入源日志：

```bash
aa mcp
```

详见 [MCP 与 resume 指南](https://archive.opbr.xyz/zh/guide/mcp)。

## 命令行工具

CLI 与桌面应用共用同一套解析器，对源日志保持只读，适合脚本化使用和检查
解析覆盖率。它同时读取 JSONL 日志、OpenCode 与 GitHub Copilot CLI 的 SQLite
数据库，以及 DeepSeek Harness 的 JSONL/Zstandard 会话文件。

```bash
pnpm cli scan
pnpm cli scan --home /path/to/home --json
pnpm cli search "health check"
pnpm cli export --out ./exports --include-tools
pnpm cli mcp
```

`pnpm cli:build` 会构建自包含的 `aa` 可执行文件；`aa mcp` 启动本地只读 MCP 服务。
详见 [MCP 指南](https://archive.opbr.xyz/zh/guide/mcp)。

## 从源码构建

环境要求：

- Node.js 22.12+ 与 pnpm 12+
- 桌面应用需要 Rust stable 以及 [Tauri 2 系统依赖](https://v2.tauri.app/start/prerequisites/)

```bash
pnpm install

# 浏览器演示（离线界面预览，不读取本地文件）
pnpm dev                 # http://localhost:1420

# 桌面应用（读取本机真实日志）
pnpm tauri:dev
```

使用 `pnpm tauri:build` 构建安装包；正式发布由版本 tag 自动触发，见
[docs/RELEASING.md](docs/RELEASING.md)。

## 质量与贡献

```bash
pnpm check   # oxlint、oxfmt --check、tsc、vitest、版本一致性
```

提交信息遵循 [Conventional Commits](https://www.conventionalcommits.org/)。
Git 钩子（lefthook + commitlint）会随 `pnpm install` 自动安装。

- [文档站](https://archive.opbr.xyz/zh/) — 中文快速开始、更新说明、隐私说明与常见问题
- [面向模型的文档](https://archive.opbr.xyz/llms.txt) — AI 智能体入口（`llms.txt`、`llms-full.txt`）
- [架构](https://archive.opbr.xyz/zh/architecture) — 组件与数据流
- [数据格式](https://archive.opbr.xyz/DATA_FORMATS) — 日志结构与安全夹具
- [许可证与可持续策略](https://archive.opbr.xyz/BUSINESS) — MIT 与 open-core 边界
- [CONTRIBUTING.md](CONTRIBUTING.md) — 开发流程、代码规范、解析器规则、隐私红线、可提交内容
- [AGENTS.md](AGENTS.md) — 供 AI 编程助手参考的仓库说明
- [SECURITY.md](SECURITY.md) — 漏洞报告方式
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) — 社区行为准则

## 路线图

**下一步：稳定与规模化**

- 在 Windows、macOS 和 Linux 真机上完成桌面端验证。
- 建立合成性能基准，并针对长列表、语法高亮、大文件和扫描进度做规模化优化。
- 增加按智能体、项目和日期范围的搜索过滤，以及会话内搜索。
- 操作系统代码签名：Windows 安装包签名，以及 macOS 签名与公证。
- 本地只读 stdio MCP 服务器（`aa mcp`）已上线，桌面端侧栏「连接 Agent」可复制
  Claude Code、Codex、Grok Build、OpenCode、Kimi Code 等客户端配置。

**更远期**

- 按项目和智能体统计 Token 与成本。
- 通过导出包实现团队共享，无需云端账号。
- 在独立仓库中选择性提供付费/开源核心服务，不削弱本地优先的核心承诺。
  见[许可证与可持续策略](https://archive.opbr.xyz/BUSINESS)。

完整状态和已考虑但未排期的项目见[路线图](https://archive.opbr.xyz/zh/guide/roadmap)。

## 支持项目

如果 Agent Archive 帮你省下了时间，欢迎在 GitHub 上点一个
[Star](https://github.com/OPBR/agent-archive)，让更多开发者发现它。反馈、解析器
夹具和 PR 都欢迎提交到 [Issues](https://github.com/OPBR/agent-archive/issues)。

## 许可证

MIT，见 [LICENSE](LICENSE)。该许可证不授予项目名称或 Logo 的使用权，见
[TRADEMARK.md](TRADEMARK.md)。内置的 agent 图标是各厂商商标，见
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
