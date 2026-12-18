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

As of v0.2.5:

- A desktop app, a CLI and shared TypeScript parsers cover twelve coding
  agents, including JSONL transcripts, Gemini chat files, DeepSeek Harness
  generations and read-only SQLite sources.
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

## Next feature: local read-only MCP server

- Provide an explicitly enabled local stdio MCP server (`aa mcp`) so a running
  coding agent can query past sessions through read-only tools. There is no
  network listener and no write access to source logs; an ADR will define the
  tool surface and privacy boundary before implementation.

## Considered, not scheduled

- Read-only Cursor `state.vscdb` support. Cursor JSONL transcripts are already
  read; the live database needs a copy-on-read approach and a stable schema.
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
