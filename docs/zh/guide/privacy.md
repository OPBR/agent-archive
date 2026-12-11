---
title: 隐私与数据
description: Agent Archive 读取什么、索引保存在哪里、如何删除，以及哪些数据永远不会离开本机。
---

# 隐私与数据

本地优先是产品要求，不是宣传语。本页说明应用对数据做了和没做什么。

## 读取范围

Agent Archive 只读取以下四个白名单目录中的 `.jsonl` 文件：

- Claude Code：`~/.claude/projects/**`
- Codex：`~/.codex/sessions/**`
- Cursor：`~/.cursor/projects/*/agent-transcripts/**`
- Antigravity / Gemini CLI：`~/.gemini/**`

Rust 后端会拒绝白名单之外的路径，并要求文件扩展名为 `.jsonl`。超过 50 MB
的单个文件会被跳过。

## 索引保存位置

解析后的会话保存在**一个本地 SQLite 数据库**中，位于 Tauri 应用数据目录：

| 平台 | 常见路径 |
|---|---|
| Windows | `%APPDATA%\dev.agentarchive.app\agent-archive.db` |
| macOS | `~/Library/Application Support/dev.agentarchive.app/agent-archive.db` |
| Linux | `~/.local/share/dev.agentarchive.app/agent-archive.db` |

数据库中只有你自己的会话文本和元数据，用于加速搜索。删除它是安全的，下次
扫描会重新生成。

## 不会做的事情

- **不写入源日志。** 不会编辑、删除或“修复”任何日志文件。
- **不联网。** 应用、CLI 和 Rust 后端都没有 HTTP 客户端，不需要账号或 API Key。
- **不上报遥测。** 没有统计、采样或使用数据上报。
- **不同步云端。** 导出文件只会写入你选择的本地目录。

## 浏览器演示

`pnpm dev` 运行的是没有 Tauri 的浏览器界面，无法访问本地文件，因此只显示
内置示例数据，不会读取你的真实日志。

## 导出文件仍需谨慎

导出内容是会话的副本，可能包含 API Key、私有代码、客户名称或个人路径。
分享到 issue 或 PR 之前请先审阅。脱敏清单见
[数据格式指南](/DATA_FORMATS#redaction-checklist)。

## 报告安全问题

发现漏洞时不要开公开 issue，请使用
[GitHub 私密漏洞报告](https://github.com/OPBR/agent-archive/security/advisories/new)。
报告中请使用合成数据，不要附上真实日志或密钥。
