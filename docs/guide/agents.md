---
title: Supported agents
description: Log locations, parser coverage and known limitations for Claude Code, Codex, Cursor and Antigravity.
---

# Supported agents

Agent log formats are undocumented and version-dependent. The parsers are
defensive: unknown lines are skipped, never repaired and never fatal.

## Coverage

| Agent | Source in v0.1 | Parsed | Limitations |
|---|---|---|---|
| Claude Code | `~/.claude/projects/**/*.jsonl` | Text, tool use/results, thinking, AI titles | Subagent transcripts under `<session>/subagents/` are filtered out |
| Codex | `~/.codex/sessions/**/rollout-*.jsonl` | Session metadata, messages, function calls, reasoning | Only `rollout-*` files are read |
| Cursor | `~/.cursor/projects/*/agent-transcripts/**/*.jsonl` | Generic `{role, content}` JSONL shapes | `state.vscdb` is not supported in v0.1 |
| Antigravity / Gemini CLI | `~/.gemini/**/*.jsonl` | `{role, parts}` and simple content shapes | Shared directory; best effort, unknown files skipped |

## Discovery limits

- Only `.jsonl` files under the four roots are considered.
- One file is capped at 50 MB.
- The backend checks the path against an allow-list before reading.
- A file that produces no messages is ignored; it is not reported as an error.

## Why Cursor's state.vscdb is not read

`globalStorage/state.vscdb` is a live, WAL-mode SQLite database owned by
Cursor. Opening it incorrectly can interfere with the editor, and its schema
changes frequently. v0.1 only reads the JSONL transcripts. A read-only,
copy-on-read implementation is planned for v0.2.

## Unsupported tools

Windsurf, Cline, Roo Code and Aider are not supported in v0.1. The parser layer
is designed to accept new agents without changing the UI; see
[Contributing](/contributing) and the
[data formats](/DATA_FORMATS) reference.

## Help improve a parser

If a format changed, reduce a log to its smallest structural skeleton, replace
every value, and open an issue or PR with the synthetic fixture. Never attach a
real session.
