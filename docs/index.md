---
layout: home
title: Local-first AI coding session archive
description: Local-first, open-source archive for Claude Code, Codex, Grok Build (Cursor), OpenCode, Kimi, Gemini CLI and Copilot session logs. Search, resume, export and connect a read-only MCP server, with no cloud or telemetry.

hero:
  name: Agent Archive
  text: Every AI coding session, searchable — without leaving your machine.
  tagline: One local timeline for every AI coding agent. Read-only discovery, instant full-text search and clean Markdown export. No cloud, no account, no telemetry.
  image:
    src: /icon.svg
    alt: Agent Archive
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: Download
      link: /download
    - theme: alt
      text: GitHub
      link: https://github.com/OPBR/agent-archive

features:
  - icon: 🗂️
    title: Twelve agents, one timeline
    details: Sessions from Claude Code, Codex, Grok Build (formerly Cursor), WorkBuddy, OpenCode, Gemini CLI, GitHub Copilot CLI and five more supported agents, grouped by project with a badge on every conversation.
  - icon: 🔍
    title: Search that keeps up
    details: Full-text search across prompts, replies, tool names and tool inputs, with highlighted snippets and jump-to-message.
  - icon: 🔒
    title: Local by design
    details: Read-only discovery, a local SQLite FTS5 cache, no accounts or telemetry. Desktop builds request a small update manifest once at launch and when you choose Check for updates; the browser demo and CLI never check for updates.
  - icon: 📖
    title: A view worth reading
    details: Sanitized Markdown, syntax highlighting, collapsible tool calls and thinking, dark and light themes, keyboard-first navigation.
  - icon: 📤
    title: Portable Markdown
    details: Export one session or the whole archive, with optional tool calls, into files you can keep, diff and grep.
  - icon: 🌏
    title: English and 简体中文
    details: A complete bilingual interface with a persisted language choice.
---

## Install

```powershell
# Windows
winget install --id OPBR.AgentArchive -e

# Windows (Scoop)
scoop bucket add opbr https://github.com/OPBR/scoop-bucket
scoop install agent-archive
```

```bash
# macOS
brew install --cask opbr/tap/agent-archive
```

Linux packages and direct downloads are on the [download page](/download).
You can also let your coding agent install and connect everything with the
[Agent installation skill](/guide/skill), or connect a local read-only
[MCP server](/guide/mcp).

## See it in action

![Agent Archive demo: search by keyword or date, reopen a session and explore the year in review](./assets/demo.gif)

## Built for local-first work

- **Read-only, always.** Source logs are never written to, deleted or "repaired".
- **No cloud, no telemetry.** There is no server that receives your sessions.
  Desktop builds request a small update manifest once at launch and when you
  check for updates, preferring a Cloudflare mirror with GitHub as fallback.
  The browser demo and CLI never make network requests.
- **Yours to remove.** The cache is a single SQLite file; delete it and the app rebuilds it on the next scan.
- **Installers for every desktop platform.** Windows, macOS (Apple Silicon and Intel) and Linux (x64 and arm64).

[Read the privacy notes →](/guide/privacy) · [Download →](/download)

## Supported agents

| Agent | Source | Notes |
|---|---|---|
| Claude Code | `~/.claude/projects/**/*.jsonl` | Text, tool use/results, thinking and AI titles |
| Codex | `~/.codex/sessions/**/rollout-*.jsonl` | Session metadata, messages, function calls and reasoning |
| Grok Build (formerly Cursor) | `~/.cursor/projects/*/agent-transcripts/**/*.jsonl` (desktop) and `~/.grok/sessions/*/*/updates.jsonl` (CLI) | Desktop JSONL transcripts; `state.vscdb` is not read |
| Antigravity | `~/.gemini/**/*.jsonl` | Best effort; Gemini chat files are handled separately |
| WorkBuddy | `~/.workbuddy/projects/**/*.jsonl` | Shared with `~/.workbuddy-*` installs |
| CodeBuddy | `~/.codebuddy/projects/**/*.jsonl` | Same transcript format as WorkBuddy |
| OpenCode | `~/.local/share/opencode/opencode.db` | Read-only SQLite, one entry per session |
| OpenClaw | `~/.openclaw/agents/*/sessions/*.jsonl` | Subagent and channel logs are skipped |
| DeepSeek Harness | `~/.dsh/sessions/**/session.v*.jsonl[.zstd]` | Newest generation per session; zstd decoded in the app |
| Kimi Code | `~/.kimi-code/sessions/*/*/agents/main/wire.jsonl` | Main agent only; subagent wires are skipped |
| Gemini CLI | `~/.gemini/tmp/*/chats/session-*.json[l]` | JSON and JSONL chat files |
| GitHub Copilot CLI | `~/.copilot/session-store.db` | Read-only SQLite, one entry per session |

[How discovery works →](/guide/agents)
