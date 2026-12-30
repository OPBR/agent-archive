---
layout: home
title: 本地优先的 AI 编程会话归档
description: 本地优先、开源的多智能体会话归档：支持 Claude Code、Codex、Grok Build（原 Cursor）、OpenCode、Kimi Code、Gemini CLI、GitHub Copilot CLI 等，支持搜索、resume、导出和只读 MCP 服务，无云端和遥测。

hero:
  name: Agent Archive
  text: 找回上次的对话，接着写代码。
  tagline: 在本机搜索 12 种编程助手的历史会话。用 Claude Code 或 Codex 继续对话，在旁边开一个终端跑测试。
  image:
    src: /icon.svg?v=graphite
    alt: Agent Archive
  actions:
    - theme: brand
      text: 快速开始
      link: /zh/guide/getting-started
    - theme: alt
      text: 下载
      link: /zh/download
    - theme: alt
      text: GitHub
      link: https://github.com/OPBR/agent-archive

features:
  - icon: 🗂️
    title: 十二种智能体，一条时间线
    details: Claude Code、Codex、Grok Build（原 Cursor）、WorkBuddy、OpenCode、Gemini CLI、GitHub Copilot CLI 等十二种受支持智能体的会话按项目归组，每条都标注来源。
  - icon: 🔍
    title: 快速全文搜索
    details: 覆盖提问、回复、工具名称与工具入参，支持高亮片段和跳转到对应消息。
  - icon: 🔒
    title: 本地优先
    details: 只读扫描、本地 SQLite FTS5 缓存，没有账号或遥测。桌面版每次启动和手动检查更新时会请求一次小型更新清单；浏览器演示和 CLI 不检查更新。
  - icon: 📖
    title: 好读的会话视图
    details: 安全的 Markdown 渲染、代码高亮、可折叠的工具调用与思考过程、明暗主题和键盘操作。
  - icon: 📤
    title: Markdown 导出
    details: 导出单个会话或整个归档，可选择是否包含工具调用，方便长期保存和检索。
  - icon: 🌏
    title: 中文与英文
    details: 完整的简体中文和英文界面，语言选择会被记住。
---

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

Linux 安装包和直接下载见[下载页](/zh/download)。也可以让编程智能体通过
[安装 Skill](/zh/guide/skill) 自动完成安装和只读 [MCP](/zh/guide/mcp) 接入。

## 界面预览

![Agent Archive 中文界面预览](../assets/screenshot.zh-CN.png)

## 为本地工作流而设计

- **始终只读。** 不会写入、删除或“修复”任何源日志。
- **不上传、不遥测。** 没有服务器接收你的会话；桌面版每次启动和手动检查更新时
  会请求一次小型更新清单，并优先访问 Cloudflare 镜像，失败时回退到 GitHub
  Releases。浏览器演示和 CLI 不发起任何网络请求。
- **随时可清理。** 索引是一个本地 SQLite 文件，删除后下次扫描会重新生成。
- **全平台安装包。** 支持 Windows、macOS（Apple Silicon 与 Intel）和 Linux（x64 与 arm64）。

[了解隐私与数据 →](/zh/guide/privacy) · [下载 →](/zh/download)

## 快速入口

- [中文快速开始](/zh/guide/getting-started)
- [中文常见问题](/zh/faq)
- [功能概览](/zh/guide/features)
- [支持的智能体](/zh/guide/agents)
- [通过 Agent 安装](/zh/guide/skill)
- [MCP 与 resume](/zh/guide/mcp)
- [完整中文 README](https://github.com/OPBR/agent-archive/blob/main/README.zh-CN.md)
