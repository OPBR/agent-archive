# <img src="public/logo.png" width="36" height="36" align="absmiddle" alt="" /> Agent Archive

**上周那个 bug 是怎么修的？搜到那段对话，打开项目，接着做。**

Agent Archive 把 12 种编程助手的本机历史放进同一个搜索框。你可以在工作台里用 Claude Code 和 Codex 对话，旁边再开一个终端跑测试。

[下载桌面版](https://archive.opbr.xyz/zh/download) · [使用文档](https://archive.opbr.xyz/zh/) · [版本记录](https://github.com/OPBR/agent-archive/releases) · [English](README.md)

[![CI](https://github.com/OPBR/agent-archive/actions/workflows/ci.yml/badge.svg)](https://github.com/OPBR/agent-archive/actions/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/docs-live-555960)](https://archive.opbr.xyz/zh/)
[![Release](https://img.shields.io/github/v/release/OPBR/agent-archive?include_prereleases&label=release)](https://github.com/OPBR/agent-archive/releases)
[![License](https://img.shields.io/github/license/OPBR/agent-archive)](LICENSE)
![平台](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)

![从数据洞察回到对话，再分屏使用 Claude Code 和 Codex](docs/assets/demo.zh-CN.gif)

*[分屏静态图](docs/assets/workspace.zh-CN.png) · 演示使用模拟项目和未发送的草稿。支持 Windows、macOS 和 Linux。*

## 从旧对话回到代码

假设结账接口又出现了重复扣款。你记得讨论过重试逻辑，却忘了当时用的是哪个助手。

1. **找线索。** 在历史会话里按 `/`，搜接口名、报错或 `checkout`。点开匹配的消息，查看当时的代码和工具输出。
2. **接着做。** 打开 **新建任务 → 继续历史会话**，从当前项目最近的会话里选择支持续接的记录。已经打开的会话会直接切换到原标签。
3. **分屏验证。** 从 **新建任务** 打开普通终端，拖动标签到窗格边缘分屏。切到历史会话或数据洞察再回来，草稿和分屏仍在。

只想搜索历史？安装桌面版即可。使用图形对话前，请在本机安装并登录 Claude Code、Codex，或支持 ACP 的 Gemini CLI、OpenCode、Kimi Code、GitHub Copilot CLI、Grok Build CLI。输入 `@` 可提及项目文件。图片输入和会话恢复取决于 CLI 支持情况，版本不兼容时可选择终端模式。

## 只记得大概是哪一天？

在 **数据洞察** 选时间范围，按助手或项目筛选，再点柱形查看当天的会话。[查看示例](docs/assets/insights.zh-CN.png)

**年度报告** 可以导出总览、编程人格和助手排行三种 [分享卡片](docs/assets/rewind.zh-CN.jpg)。卡片省略项目名、路径和对话正文。统计只覆盖本机日志和备份里带时间戳的用户文本，换过设备、清理过日志或缺少时间戳都会造成遗漏。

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
| Windows x64 | [安装器 `.exe`](https://dl.opbr.xyz/agent-archive/latest/windows-x64-setup.exe?v=0.7.2) · [`.msi`](https://dl.opbr.xyz/agent-archive/latest/windows-x64.msi?v=0.7.2) |
| macOS Apple Silicon | [`.dmg`](https://dl.opbr.xyz/agent-archive/latest/macos-apple-silicon.dmg?v=0.7.2) |
| macOS Intel | [`.dmg`](https://dl.opbr.xyz/agent-archive/latest/macos-intel.dmg?v=0.7.2) |
| Linux x64 | [AppImage](https://dl.opbr.xyz/agent-archive/latest/linux-x64.AppImage?v=0.7.2) · [`.deb`](https://dl.opbr.xyz/agent-archive/latest/linux-x64.deb?v=0.7.2) · [`.rpm`](https://dl.opbr.xyz/agent-archive/latest/linux-x64.rpm?v=0.7.2) |
| Linux arm64 | [AppImage](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.AppImage?v=0.7.2) · [`.deb`](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.deb?v=0.7.2) · [`.rpm`](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.rpm?v=0.7.2) |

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
一次 v0.1.1；从 v0.1.1 起，可以在左下角使用 **设置 → 检查更新**。v0.2.0 及之后的版本每次启动还会静默检查一次，发现新版本时在侧边栏显示提示，但仍需
点击 **下载并安装** 才会安装；应用不会定时轮询，也不会自动下载。v0.1.1 从
GitHub 读取更新清单；之后的构建优先访问 Cloudflare 镜像，失败时回退到 GitHub。
无论哪种情况，更新包本身都可能从镜像下载。Linux `.deb`/`.rpm` 用户请使用包
管理器，或手动下载新安装包。详见
[更新指南](https://archive.opbr.xyz/zh/guide/updates)。

## 隐私与权限

- **查看历史** 无需注册。应用只读源日志，搜索索引保存在本机。可在 **设置 → 会话备份** 开启本机备份，默认关闭。备份未加密，分享 Markdown 导出文件前请检查敏感内容。
- **发送对话** 会把提示词和附件交给所选 CLI。它可能联系服务商、使用额度并按自身权限修改项目。续接时会传递会话标识。关闭窗口隐藏到托盘后，任务仍可继续运行。
- **刷新远端分支** 仅在桌面聊天中手动点击时执行 Git fetch，访问仓库配置的远端，更新远端跟踪记录，保留工作区文件。
- **更新** 和 **刷新远端分支** 是应用仅有的网络请求。无遥测，更新请求不携带会话数据或持久标识。浏览器演示和 Agent Archive 自带的 CLI 不联网。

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

## 连接 Agent（MCP）

在桌面端左下角点击 **设置 → 连接 Agent**，可一键把 Agent Archive 接入 Claude Code、Codex、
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

[路线图](https://archive.opbr.xyz/zh/guide/roadmap)

## 支持项目

如果 Agent Archive 帮你省下了时间，欢迎在 GitHub 上点一个
[Star](https://github.com/OPBR/agent-archive)，让更多开发者发现它。反馈、解析器
夹具和 PR 都欢迎提交到 [Issues](https://github.com/OPBR/agent-archive/issues)。

## 许可证

MIT，见 [LICENSE](LICENSE)。该许可证不授予项目名称或 Logo 的使用权，见
[TRADEMARK.md](TRADEMARK.md)。内置的 agent 图标是各厂商商标，见
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
