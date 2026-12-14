---
title: 支持的智能体
description: Claude Code、Codex、Cursor 和 Antigravity 的日志位置、解析覆盖范围和已知限制。
---

# 支持的智能体

助手日志格式没有公开文档，并且随版本变化。解析器是防御性的：未知行会被跳过，
不会“修复”，也不会导致致命错误。

## 覆盖范围

| 智能体 | v0.1 的数据来源 | 解析内容 | 限制 |
|---|---|---|---|
| Claude Code | `~/.claude/projects/**/*.jsonl` | 文本、工具调用/结果、思考、AI 标题 | 会过滤掉 `<session>/subagents/` 下的子代理记录 |
| Codex | `~/.codex/sessions/**/rollout-*.jsonl` | 会话元数据、消息、函数调用、推理 | 只读取 `rollout-*` 文件 |
| Cursor | `~/.cursor/projects/*/agent-transcripts/**/*.jsonl` | 通用的 `{role, content}` JSONL 结构 | v0.1 不支持 `state.vscdb` |
| Antigravity / Gemini CLI | `~/.gemini/**/*.jsonl` | `{role, parts}` 和简单内容结构 | 共用目录；尽力解析，未知文件跳过 |

## 发现限制

- 只考虑四个根目录下的 `.jsonl` 文件。
- 单个文件上限 50 MB。
- 后端在读取前会用白名单校验路径。
- 没有解析出消息的文件会被忽略，不会作为错误报告。

## 为什么不读取 Cursor 的 state.vscdb

`globalStorage/state.vscdb` 是 Cursor 拥有的、运行中的 WAL 模式 SQLite 数据库。
以不正确的方式打开可能干扰编辑器，而且它的结构经常变化。v0.1 只读取 JSONL
记录。只读的“先复制再读取”实现计划在 v0.2 提供。

## 尚未支持的工具

v0.1 不支持 Windsurf、Cline、Roo Code 和 Aider。解析层设计为可以在不修改界面的
情况下接入新智能体；见[参与贡献（英文）](/contributing)和
[数据格式（英文）](/DATA_FORMATS)。

## 帮助改进解析器

如果格式发生变化，请把日志缩减到最小的结构骨架，替换所有值，然后用合成样本
提交 issue 或 PR。不要附加真实会话。
