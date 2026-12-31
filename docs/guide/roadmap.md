---
title: Roadmap
description: Where Agent Archive is today and what is planned next.
---

# Roadmap

This is intent, not a commitment. Priorities can change when real usage and
contributor interest point elsewhere. See the
[changelog](https://github.com/OPBR/agent-archive/blob/main/CHANGELOG.md) and
[releases](https://github.com/OPBR/agent-archive/releases) for what has
already shipped.

## Current status

As of v0.7.3:

- The workspace combines Claude Code, Codex and ACP chat agents (Gemini CLI, OpenCode, Kimi Code, GitHub Copilot CLI and Grok Build CLI), split terminals, session history and Insights.

- Insights links local activity charts to sessions. Year in review exports
  shareable PNG cards. The sidebar also offers a reusable first-run guide.
- Optional local snapshots preserve conversations after source cleanup.
  Supported live sessions can resume in the in-app terminal.

- A desktop app, a CLI and shared TypeScript parsers cover twelve coding
  agents, including Grok Build desktop and CLI sessions, JSONL transcripts,
  Gemini chat files, DeepSeek Harness generations and read-only SQLite sources.
- The CLI and local read-only stdio MCP server (`aa mcp`) index all of these
  sources, and the desktop app can configure supported MCP clients in one
  click with backups and comment-preserving JSONC edits.
- Supported sessions can be resumed in the system terminal at their working
  directory, with a copied-command fallback.
- A local SQLite FTS5 cache loads cached summaries first and re-parses only
  changed source files. Full conversations load when selected and render
  progressively.
- The app includes in-app updates, tray residency, single-instance launch, a
  custom Windows title bar, English and Simplified Chinese interfaces,
  Markdown export and an empty first-run state without sample data.
- The conversation viewer shows embedded log images, offers **Conversation
  only** and **Hide thinking** filters, a collapsible sidebar, a wider reading
  area and horizontally scrollable Markdown tables.
- The R2 mirror release workflow automatically keeps the newest four release
  tags plus the live manifest version.

## Next: stability and scale

- Complete real-device desktop verification on Windows, macOS and Linux,
  including the features currently covered only by automated tests.
- Build a synthetic performance benchmark corpus and measure startup, scan and
  index time, search latency, session-open time and memory use. Optimise long
  lists, syntax-highlight loading, large-file handling and scan progress based
  on those measurements.
- Add search filters for agent, project and date range, plus search inside the
  current session.
- Add OS code signing: Windows installer signing, and macOS signing plus
  notarization.

## Considered, not scheduled

- Read-only Grok Build desktop `state.vscdb` support. Desktop JSONL transcripts
  and Grok Build CLI sessions are already read; the live database needs a
  copy-on-read approach and a stable schema.
- A code-block library across agents and projects.
- Additional agents, driven by issue reports and added with synthetic fixtures.
- Virtualised session lists, only if benchmarks show progressive rendering is
  insufficient.

## Later

- Token and cost analytics per project and per agent.
- Team sharing through export bundles, without a cloud account.
- Optional paid or open-core services in a separate repository, without
  weakening the local-first core. See
  [Business and sustainability](/BUSINESS).

## Not planned for the core

- A required account or cloud sync.
- Uploading sessions by default.
- Telemetry or analytics SDKs.
- Putting existing local features behind a paywall.

Ideas and use cases are welcome in
[Issues](https://github.com/OPBR/agent-archive/issues).
