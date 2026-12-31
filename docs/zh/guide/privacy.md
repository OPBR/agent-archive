---
title: 隐私与数据
description: Agent Archive 读取什么、索引保存在哪里、如何删除，以及哪些数据永远不会离开本机。
---

# 隐私与数据

本地优先是产品要求，不是宣传语。本页说明应用对数据做了和没做什么。

## 读取范围

Agent Archive 只读取用户主目录下白名单内的文件（OpenCode 的数据目录可能跟随
`XDG_DATA_HOME`）：

| 智能体 | 读取位置 |
|---|---|
| Claude Code | `~/.claude/projects/**/*.jsonl` |
| Codex | `~/.codex/sessions/**/rollout-*.jsonl` |
| Cursor | `~/.cursor/projects/*/agent-transcripts/**/*.jsonl` |
| Antigravity | `~/.gemini/**/*.jsonl`（不含 Gemini 聊天文件） |
| WorkBuddy / CodeBuddy | `~/.workbuddy*/projects/**/*.jsonl`、`~/.codebuddy*/projects/**/*.jsonl` |
| OpenClaw | `~/.openclaw*/agents/*/sessions/*.jsonl` |
| Kimi Code | `~/.kimi-code/sessions/*/*/agents/main/wire.jsonl` |
| Gemini CLI | `~/.gemini/tmp/*/chats/session-*.json[l]` |
| DeepSeek Harness | `~/.dsh/sessions/**/session.v*.jsonl[.zstd]` |
| OpenCode | `~/.local/share/opencode/opencode.db`（只读 SQLite） |
| GitHub Copilot CLI | `~/.copilot/session-store.db`（只读 SQLite） |

Rust 后端会先词法解析 `.` 和 `..` 路径段，拒绝这些目录之外的路径，并且只接受
上述格式。超过 50 MB 的单个文件会被跳过；Zstandard 日志按解压后 50 MB 截断。
SQLite 数据库以只读方式打开。

## 索引保存位置

解析后的会话保存在**一个本地 SQLite 数据库**中，位于 Tauri 应用数据目录：

| 平台 | 常见路径 |
|---|---|
| Windows | `%APPDATA%\dev.agentarchive.app\agent-archive.db` |
| macOS | `~/Library/Application Support/dev.agentarchive.app/agent-archive.db` |
| Linux | `~/.local/share/dev.agentarchive.app/agent-archive.db` |

数据库中只有你自己的会话文本和元数据，用于加速搜索。删除它是安全的，下次
扫描会重新生成。

### 会话备份

如果你选择保留会话备份，完整会话文本（以及部分智能体使用的可选 sidecar 元数据
文件）会保存在同一应用数据目录下的第二个 SQLite 数据库 `snapshots.db` 中，与
`agent-archive.db` 同级。备份在缓存重建后仍然保留，删除缓存不会删除备份。

备份是未加密的日志副本，可能包含与源日志相同的 API Key、私有代码、客户名称或
个人路径。可通过历史会话的 **•••** 菜单删除单条备份，或在 **设置 → 会话备份** 中删除全部备份。全部清空会压缩数据库。
备份永远不会上传，删除或修改备份也不会触碰源日志。CLI 和本地 MCP 服务会读取同一个
本机 `snapshots.db` 以包含仅备份会话。

### 来源诊断

桌面端的 **来源文件** 对话框会显示发现的源文件路径、大小、未纳入的原因（未找到
对话、超过 50 MB 上限、无法读取或解析失败），以及被读取会话的 SQLite 数据库物理
大小。数据库大小与可保存日志文件分开显示，因为备份只保存每个会话的内容，不复制
数据库文件。这些信息只保存在当前运行内存中，不会上传，也不会写入日志；只包含路径
和文件元数据，不包含会话正文。只有在你点击 **复制路径** 时才会写入系统剪贴板。

### 应用内终端

应用内终端只通过本地 PTY 启动白名单中的 Agent resume 命令，并在当前应用会话中显示
输出。终端输出不会写入缓存、备份、导出或应用日志，Agent Archive 也不会上传这些
内容。被启动的 Agent CLI 会使用你的本地环境运行，并可能按它自己的设置发起网络
请求；那属于该 Agent 的行为，不是 Agent Archive 发起的。源日志仍然只由 Agent
自己写入。剪贴板文本只在你执行粘贴时发送给本地 Agent 进程；剪贴板为图片时，
Agent Archive 会把图片粘贴快捷键转发给 Agent，自身不会读取图片内容、写入归档或
上传；图片由 Agent 在你的粘贴操作下自行访问剪贴板。

## 不会做的事情

- **不写入源日志。** 不会编辑、删除或“修复”任何日志文件。
- **不上报遥测。** 没有统计、采样或使用数据上报；不需要账号或 API Key。
- **手动刷新远端分支。** 桌面聊天中，点击「刷新远端分支」会调用 Git fetch。Git 使用本机认证配置与仓库的远端交换版本信息，应用不会传入聊天内容。打开菜单只读取本地记录。
- **更新。** v0.1.0 不发起网络请求。从 v0.1.1
  起，只有当你点击 **检查更新** 时，应用才会访问更新源；v0.1.1 从 GitHub
  读取清单，之后的构建优先访问 Cloudflare 镜像，失败时回退到 GitHub。从
  v0.2.0 开始，桌面应用每次启动还会静默请求一次更新清单。每次请求只读取 `latest.json`，不包含会话、日志、提问、机器标识、
  持久安装 ID、账号信息，也不会添加查询参数指纹。Cloudflare 或 GitHub 会像
  普通下载一样看到你的 IP 地址和常规 HTTP 信息。浏览器演示和 CLI 不会检查
  更新。
- **不同步云端。** 导出文件只会写入你选择的本地目录。
- **图片只在本地被动显示。** 应用只解析并显示日志中直接内嵌的图片数据，不会
  打开日志里记录的本地图片路径，不会请求远程图片链接，也不会上传图片数据。
  远程链接、本地路径、SVG、过大或超预算的图片只显示惰性占位。消息正文中的
  Markdown 图片语法会渲染为惰性文本占位，不会产生任何图片请求。图片数据不会
  进入 SQLite 缓存、搜索索引、摘要或 Markdown 导出。

## 下载统计

维护者可能手动聚合服务端下载数据：GitHub 公开的资产下载计数，以及
Cloudflare 对 `dl.opbr.xyz` 镜像的聚合请求分析。这些聚合由应用之外的
维护者脚本读取；应用本身仍然不上报任何数据。项目不会为此收集会话文本、
提问内容、IP 级日志或个人标识。两路数据都是下载或请求次数，不是独立用户数。
`latest.json` 的请求会单列为更新清单检查，而不是安装包下载。具体口径见
[ADR 0003（英文）](https://github.com/OPBR/agent-archive/blob/main/docs/DECISIONS/0003-server-side-download-stats.md)
与 [ADR 0004（英文）](https://github.com/OPBR/agent-archive/blob/main/docs/DECISIONS/0004-startup-update-check-and-tray.md)。

## 更新检查

桌面应用每次启动时会静默请求一次配置更新源的 JSON 清单，在你点击
**检查更新** 或安装更新时也会再次请求。应用不会定时轮询，也不会在你没有操作
的情况下下载或安装任何东西。v0.1.0 不发起请求；v0.1.1 使用 GitHub；之后的
构建优先使用 Cloudflare 镜像并以 GitHub 为后备。只有在你确认后，应用才会下载
对应平台的签名更新包并在安装前校验签名。请求不包含任何会话数据。

平台支持与故障排查见[更新 Agent Archive](/zh/guide/updates)。

## 浏览器演示

`pnpm dev` 运行的是没有 Tauri 的浏览器界面，无法访问本地文件，也不内置示例
数据，因此显示空状态，不会读取你的真实日志。

## 导出文件仍需谨慎

导出内容是会话的副本，可能包含 API Key、私有代码、客户名称或个人路径。
分享到 issue 或 PR 之前请先审阅。脱敏清单见
[数据格式指南（英文）](/DATA_FORMATS#redaction-checklist)。

## 报告安全问题

发现漏洞时不要开公开 issue，请使用
[GitHub 私密漏洞报告](https://github.com/OPBR/agent-archive/security/advisories/new)。
报告中请使用合成数据，不要附上真实日志或密钥。
