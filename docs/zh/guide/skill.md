---
title: 通过 AI Agent 安装
description: 使用 Agent Archive Skill，让 Claude Code、Codex、Grok Build、OpenCode 等编程智能体自动安装 Agent Archive 并接入本地只读 MCP 服务。
---

# 通过 AI Agent 安装

Agent Archive 提供通用的 [Agent Skill](https://agentskills.io)，让任何编程智能体
都可以帮助用户安装应用、接入本地 MCP 服务并验证连接。Skill 内容就是本页步骤的
可执行版本。

## 复制给 Agent 的提示词

```text
Install Agent Archive on this machine and connect its local read-only MCP
server to this agent. Ask me before installing or editing any configuration.
Read and follow:
https://archive.opbr.xyz/skills/agent-archive/SKILL.md
```

Skill 文件地址：

```text
https://archive.opbr.xyz/skills/agent-archive/SKILL.md
```

仓库源文件：
[`skills/agent-archive/SKILL.md`](https://github.com/OPBR/agent-archive/blob/main/skills/agent-archive/SKILL.md)。

## Skill 会做什么

1. 检测操作系统、架构、包管理器和已安装的智能体客户端。
2. 通过 winget、Scoop、Homebrew 或官方 GitHub Release 安装 Agent Archive，
   安装前请求用户确认。
3. 说明 Windows SmartScreen 和 macOS Gatekeeper 对未签名构建的提示。
4. 为当前智能体接入本地只读 MCP 服务，或引导打开桌面端「连接 Agent」一键配置。
5. 用 `list_agents` 和 `search_sessions` 验证连接。
6. 不修改源日志，不上传会话内容。

## 手动安装

```powershell
# Windows
winget install --id OPBR.AgentArchive -e
```

```powershell
# Windows（Scoop）
scoop bucket add opbr https://github.com/OPBR/scoop-bucket
scoop install agent-archive
```

```bash
# macOS
brew install --cask opbr/tap/agent-archive
```

Linux 和直接下载见[下载页](/zh/download)。

启动桌面应用后，在左下角打开「设置 → 连接 Agent」，对检测到的客户端点击「一键连接」。
客户端配置路径和 MCP 工具列表见 [MCP 与 resume](/zh/guide/mcp)。

## 辅助脚本

Skill 目录内还包含 `scripts/install.ps1`（Windows）和 `scripts/install.sh`
（macOS/Linux），用于从 GitHub Releases 安装独立 `aa` CLI 或桌面应用。

## 隐私与边界

Skill 只负责本机软件安装和本地 MCP 配置，不会上传日志或提问。连接后的智能体
可能像读取普通文件一样把 MCP 工具结果发送给它自己的模型提供商；Agent Archive
本身不上传任何内容。
