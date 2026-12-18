---
title: Supported agents
description: Log locations, parser coverage and known limitations for every supported AI coding agent.
---

# Supported agents

Agent log formats are undocumented and version-dependent. The parsers are
defensive: unknown lines are skipped, never repaired and never fatal.

## Coverage

| Agent | Source | Parsed | Limitations |
|---|---|---|---|
| Claude Code | `~/.claude/projects/**/*.jsonl` | Text, tool use/results, thinking, AI titles | Subagent transcripts under `<session>/subagents/` are filtered out |
| Codex | `~/.codex/sessions/**/rollout-*.jsonl` | Session metadata, messages, function calls, reasoning | Only `rollout-*` files are read |
| Grok Build (formerly Cursor) | `~/.cursor/projects/*/agent-transcripts/**/*.jsonl` (desktop) and `~/.grok/sessions/*/*/updates.jsonl` (CLI) | Desktop JSONL transcripts; CLI ACP updates with `summary.json` metadata | `state.vscdb` is not supported; desktop transcripts have no terminal resume command |
| Antigravity | `~/.gemini/**/*.jsonl` | `{role, parts}` and simple content shapes | Best effort; Gemini chat files are handled separately |
| WorkBuddy | `~/.workbuddy/projects/**/*.jsonl` | Messages, reasoning, function calls, AI titles | `~/.workbuddy-*` installs are also scanned |
| CodeBuddy | `~/.codebuddy/projects/**/*.jsonl` | Same format as WorkBuddy | — |
| OpenCode | `opencode.db` under the platform data dir (`~/.local/share`, `%APPDATA%`, `~/Library/Application Support`) | Messages, parts, reasoning, tool state | Read-only SQLite; schema follows OpenCode v1 |
| OpenClaw | `~/.openclaw/agents/*/sessions/*.jsonl` | Messages and session metadata | Cron/channel files are skipped |
| DeepSeek Harness | `~/.dsh/sessions/**/session.v*.jsonl[.zstd]` | User/assistant messages, reasoning, tool calls/results, titles | Newest generation per session; subagent sessions skipped |
| Kimi Code | `~/.kimi-code/sessions/*/*/agents/main/wire.jsonl` | Prompts, streamed content, tool calls/results | Main agent only |
| Gemini CLI | `~/.gemini/tmp/*/chats/session-*.json[l]` | Messages and tool calls | Project name comes from the chat folder slug |
| GitHub Copilot CLI | `~/.copilot/session-store.db` | Stored turns as user/assistant messages | Read-only SQLite; session summary used as title |

## Discovery limits

- Only known log directories are scanned: the JSONL trees above, OpenCode's
  read-only SQLite database, Gemini chat files, and DeepSeek Harness generations.
- One file is capped at 50 MB (50 MB after decompression for zstd logs).
- The backend checks the path against an allow-list before reading.
- A file that produces no messages is ignored; it is not reported as an error.

## Why Cursor's state.vscdb is not read

`globalStorage/state.vscdb` is a live, WAL-mode SQLite database owned by
Cursor (now Grok Build). Opening it incorrectly can interfere with the editor,
and its schema changes frequently. Agent Archive reads the JSONL transcripts
and the Grok Build CLI session updates, and does not open `state.vscdb`. A
read-only, copy-on-read implementation is considered but not scheduled; see
the [roadmap](/guide/roadmap).

## Grok Build renamed from Cursor

On 30 November 2026 Cursor was rebranded Grok Build. The desktop app still
stores its transcripts under `~/.cursor`, while the Grok Build CLI (`grok`)
stores sessions under `$GROK_HOME/sessions` (default `~/.grok/sessions`).
Agent Archive shows both under one **Grok Build** filter. CLI sessions can be
resumed with `grok --resume <id>`; desktop transcripts do not have a terminal
resume command.

## Unsupported tools

Windsurf, Cline, Roo Code and Aider are not supported yet. The parser layer is
designed to accept new agents without changing the UI; see
[Contributing](/contributing) and the [data formats](/DATA_FORMATS) reference.

## Icons

Each agent is shown with its monochrome brand mark, coloured to match the
agent. The path data is vendored from the MIT-licensed
[LobeHub icon set](https://github.com/lobehub/lobe-icons)
(`@lobehub/icons-static-svg` 1.107.0) and rendered with `fill="currentColor"`
so it stays legible in both themes. The marks identify the tool that produced a
session; they remain trademarks of their owners and do not imply endorsement.
See [THIRD_PARTY_NOTICES.md](https://github.com/OPBR/agent-archive/blob/main/THIRD_PARTY_NOTICES.md)
for the licence text.

## Help improve a parser

If a format changed, reduce a log to its smallest structural skeleton, replace
every value, and open an issue or PR with the synthetic fixture. Never attach a
real session.
