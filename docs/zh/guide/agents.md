---
title: 支持的智能体
description: 所有已支持 AI 编程智能体的日志位置、解析覆盖范围和已知限制。
---

# 支持的智能体

助手日志格式没有公开文档，并且随版本变化。解析器是防御性的：未知行会被跳过，
不会“修复”，也不会导致致命错误。

## 覆盖范围

| 智能体 | 数据来源 | 解析内容 | 限制 |
|---|---|---|---|
| Claude Code | `~/.claude/projects/**/*.jsonl` | 文本、工具调用/结果、思考、AI 标题 | 会过滤掉 `<session>/subagents/` 下的子代理记录 |
| Codex | `~/.codex/sessions/**/rollout-*.jsonl` | 会话元数据、消息、函数调用、推理 | 只读取 `rollout-*` 文件 |
| Grok Build（原 Cursor） | `~/.cursor/projects/*/agent-transcripts/**/*.jsonl`（桌面端）和 `~/.grok/sessions/*/*/updates.jsonl`（CLI） | 桌面端 JSONL 记录；CLI 的 ACP 更新流与 `summary.json` 元数据 | 不支持 `state.vscdb`；桌面端记录没有终端 resume 命令 |
| Antigravity | `~/.gemini/**/*.jsonl` | `{role, parts}` 和简单内容结构 | 尽力解析；Gemini 聊天文件单独处理 |
| WorkBuddy | `~/.workbuddy/projects/**/*.jsonl` | 消息、推理、函数调用、AI 标题 | 也会扫描 `~/.workbuddy-*` 变体目录 |
| CodeBuddy | `~/.codebuddy/projects/**/*.jsonl` | 与 WorkBuddy 相同 | — |
| OpenCode | 平台数据目录下的 `opencode.db`（`~/.local/share`、`%APPDATA%`、`~/Library/Application Support`） | 消息、片段、推理、工具状态 | 只读 SQLite；结构对应 OpenCode v1 |
| OpenClaw | `~/.openclaw/agents/*/sessions/*.jsonl` | 消息与会话元数据 | 跳过定时任务和频道文件 |
| DeepSeek Harness | `~/.dsh/sessions/**/session.v*.jsonl[.zstd]` | 用户/助手消息、推理、工具调用/结果、标题 | 每个会话取最新一代；跳过子代理会话 |
| Kimi Code | `~/.kimi-code/sessions/*/*/agents/main/wire.jsonl` | 提示、流式内容、工具调用/结果 | 仅主智能体 |
| Gemini CLI | `~/.gemini/tmp/*/chats/session-*.json[l]` | 消息与工具调用 | 项目名取自会话目录 slug |
| GitHub Copilot CLI | `~/.copilot/session-store.db` | 把每轮对话还原为用户/助手消息 | 只读 SQLite；用会话摘要作为标题 |

## 发现限制

- 只扫描已知日志目录：上表中的 JSONL 目录、OpenCode 的只读 SQLite 数据库、
  Gemini 聊天文件和 DeepSeek Harness 的各代会话文件。
- 单个文件上限 50 MB（zstd 日志解压后同样限制为 50 MB）。
- 后端在读取前会用白名单校验路径。
- 没有解析出消息的文件会被忽略，不会作为错误报告。

## 为什么不读取 Cursor 的 state.vscdb

`globalStorage/state.vscdb` 是 Cursor（现 Grok Build）拥有的、运行中的 WAL 模式
SQLite 数据库。以不正确的方式打开可能干扰编辑器，而且它的结构经常变化。
Agent Archive 读取 JSONL 记录和 Grok Build CLI 会话更新，不会打开 `state.vscdb`。
只读的“先复制再读取”实现已考虑但尚未排期，见[路线图](/zh/guide/roadmap)。

## Grok Build（原 Cursor）

2026 年 11 月 30 日 Cursor 更名为 Grok Build。桌面端数据仍位于 `~/.cursor`，
而 Grok Build CLI（`grok`）把会话保存在 `$GROK_HOME/sessions`（默认
`~/.grok/sessions`）。Agent Archive 在界面中把两者合并为一个 **Grok Build**
筛选器。CLI 会话支持 `grok --resume <id>`；桌面端记录没有终端 resume 命令。

## 尚未支持的工具

Windsurf、Cline、Roo Code 和 Aider 目前尚不支持。解析层设计为可以在不修改
界面的情况下接入新智能体；见[参与贡献（英文）](/contributing)和
[数据格式（英文）](/DATA_FORMATS)。

## 图标

每个智能体显示其单色品牌标志，并按品牌色着色。路径数据取自 MIT 许可的
[LobeHub 图标集](https://github.com/lobehub/lobe-icons)
（`@lobehub/icons-static-svg` 1.107.0），以 `fill="currentColor"` 渲染，
在浅色和深色主题下都保持清晰。这些标志仅用于标识会话来自哪个工具，商标归各
厂商所有，不代表任何背书。许可证全文见
[THIRD_PARTY_NOTICES.md](https://github.com/OPBR/agent-archive/blob/main/THIRD_PARTY_NOTICES.md)。

## 帮助改进解析器

如果格式发生变化，请把日志缩减到最小的结构骨架，替换所有值，然后用合成样本
提交 issue 或 PR。不要附加真实会话。
