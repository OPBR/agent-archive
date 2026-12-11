# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-12-11

### Added

- Local discovery and parsing for Claude Code, Codex, Cursor and Antigravity
  session logs, always read-only.
- Unified timeline grouped by project, with per-agent badges.
- Full-text search across prompts, replies, tool calls and tool inputs, with
  highlighted snippets and jump-to-message.
- Conversation view with sanitized Markdown, syntax highlighting, collapsible
  tool calls and thinking blocks, and keyboard navigation.
- Markdown export for one session or the whole archive, with an optional
  tool-call section.
- Complete English and Simplified Chinese UI with persisted language choice.
- Tauri desktop backend with allow-listed reads and a local SQLite FTS5 cache.
- CLI (`scan`, `search`, `export`) sharing the app's parsers.
- Built-in sample data so the app is usable without real logs.
- Brand icon pipeline, dark/light themes with custom scrollbars, and a
  no-flash theme bootstrap.
- Engineering baseline: oxlint, oxfmt, commitlint, lefthook, version-sync
  check, CI/release workflows, and project governance documents.
- VitePress documentation site with an English guide and a Simplified Chinese
  entry point.

[Unreleased]: https://github.com/OPBR/agent-archive/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/OPBR/agent-archive/releases/tag/v0.1.0
