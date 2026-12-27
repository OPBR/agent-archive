# Agent Archive product rationale

These notes capture the original v0.1 design choices. See the [README](README.md) for current features and the [decision records](docs/DECISIONS/) for changes since the first release.

## Problem

A developer who uses Claude Code, Codex, Cursor and Antigravity in the same
week has four separate histories, in four undocumented formats, in four
folders — and no way to find the conversation where they solved a bug three
weeks ago. Each tool keeps its own log, prunes it when it likes, and offers
no export, no cross-tool search, and no way to hand a finished session to
another agent. The work exists, but it is unfindable, so it gets redone.

## Who it is for

Solo developers and small teams who use **two or more local coding agents
daily** and already pay for those agents. They are technical, they care about
privacy, and they have been burned by tools that upload their code to a
cloud. They will not pay for another chat client — they will pay (later, in
v0.2+) for a daily tool that makes their past work findable in under a second.

## UX principles

1. **Fast or it is useless.** Search must feel instant on 10,000 sessions.
   Hence SQLite FTS5 + an in-memory index, and incremental re-parsing.
2. **Local is a feature, not a limitation.** Say it on every screen: nothing
   leaves the machine. Privacy is the reason to choose this over a cloud
   tool, so it must be visible, not buried in a privacy policy.
3. **Read-only is a promise.** The app never writes to a log file. If a
   format is unknown, skip it and say so — never guess, never repair, never
   crash.
4. **Beautiful is the differentiator.** The free viewers/exporters are CLIs
   and rough webviews. This wins by being the tool you actually enjoy
   opening: typography, code highlighting, keyboard-first, dark mode that
   is not an afterthought.
5. **One job per screen.** Timeline, search, conversation, export. No
   settings maze in v0.1.

## 3 differentiators vs free viewers / exporters

1. **Unified, not per-agent.** Exporters solve one tool; Agent Archive is
   the timeline across all four, grouped by project — the thing no single
   agent will ever build for its competitors.
2. **Search + knowledge, not just a viewer.** Full-text search with
   jump-to-message, a code-block library in the data model, and clean
   Markdown export that turns a session into a reusable note. (Code-block
   library UI lands in v0.2; the parser already extracts code blocks.)
3. **Polished desktop UX as the product.** Tauri desktop app, local SQLite
   cache, keyboard navigation, dark/light, collapsible tool calls — designed
   to be opened daily, not run once and forgotten.

## Decisions taken (defaults, noted honestly)

- **Form:** Tauri desktop app, TypeScript frontend. Chrome extension was
  rejected for this product: an extension cannot read `~/.claude` or
  `~/.codex`. VS Code extension was rejected as the primary form: it only
  helps people already inside VS Code, and Cursor/Antigravity users are not.
- **Parsing in TypeScript, not Rust.** The Rust backend is thin — file
  discovery, allow-listed reads, SQLite FTS — and the TS parsers are the
  single source of truth. A format change is fixed in one place.
- **Pricing:** v0.1 is free and open source (MIT). Any commercial surface
  would live outside this repository and must preserve the local-first core;
  see `docs/BUSINESS.md`.
- **Sample data by default, real scan opt-in.** A new user should see a
  beautiful app in 5 seconds, not an empty state or a scary permission
  prompt.

See the [verification log](docs/VERIFICATION.md) for dated test results.
