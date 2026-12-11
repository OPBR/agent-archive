# Agent Archive — Product Spec (v0.1)

**Working name:** Agent Archive (`agent-archive`)
**Final name proposal:** keep **Agent Archive**. It says exactly what it is, it is
searchable, and it does not collide with any of the small free tools found in
research (ChatWizard, RelayHistory, Polylogue, ccxlog). A shorter CLI alias,
`aa`, is reserved for v0.2. Do not rename the folder or the binary in v0.1 —
renaming is churn with zero user value at this stage.

**Status:** v0.1 MVP, built 2026-12-10. Open source (MIT), free, local-only.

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

## What v0.1 does

1. **Auto-discovery, read-only.** On “Scan my machine” it walks the four
   known log locations and parses what it finds. Source files are never
   written to, never deleted, never uploaded.
   - Claude Code: `~/.claude/projects/**/*.jsonl`
   - Codex: `~/.codex/sessions/**/rollout-*.jsonl`
   - Cursor: `~/.cursor/projects/*/agent-transcripts/**/*.jsonl`
   - Antigravity / Gemini CLI: `~/.gemini/**/*.jsonl` (best effort — the
     least-documented source; unknown files are skipped, not errors)
2. **Unified timeline.** Sessions from all agents in one list, grouped by
   project / working directory, sorted by recency, with an agent badge on
   every session.
3. **Full-text search.** Across prompts, assistant replies, tool names and
   tool inputs, with keyword-highlighted snippets and jump-to-message.
   In-memory search in the app/CLI today; the Tauri backend also owns a
   SQLite FTS5 cache (`index_sessions` / `search_index`) that only re-parses
   changed files — the cache is populated on scan and is the fast path for
   large histories.
4. **Conversation view.** Markdown rendering with syntax-highlighted code,
   collapsible tool calls and thinking blocks, clean typography, dark/light
   themes, and keyboard navigation (`/` search, `j`/`k` move, `e` export,
   `Esc` clear).
5. **Export.** Single session or bulk export to clean Markdown — one file per
   session plus `index.md` — with an option to include/exclude tool calls.
6. **Sample data.** Four hand-written demo sessions ship with the app so it
   is demoable without real logs. Real discovery is opt-in and clearly
   labelled “Sample data” vs real scans.

## What v0.1 explicitly does NOT do

- No cloud, no sync, no account, no telemetry, no API keys, no AI
  summarisation (nothing is sent to any model).
- No editing, resuming, or continuing sessions inside the original agents.
- No Cursor `state.vscdb` SQLite parsing. That database is live, WAL-mode,
  and its schema changes often; opening it wrong risks locking Cursor.
  It is a v0.2 item, read-only via `sqlite3`, with a copy-on-read fallback.
- No team sharing, no multi-machine sync, no cost/token analytics dashboard.
- No “AI memory” that feeds history back into a running agent (MCP server
  is a v0.2 item — the parsers and search already support it).
- No signed installer is published yet. Release automation exists, but code
  signing and notarization are future work (see `docs/RELEASING.md`).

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

## Verification status

See `docs/VERIFICATION.md` for the dated matrix. Summary: on Windows 11,
`pnpm check` passes (`oxlint`, `oxfmt --check`, `tsc`, 8/8 tests, version
sync), the Rust backend passes `cargo fmt --check` and
`cargo clippy -D warnings`, and `pnpm tauri:dev` launches and scans real logs
read-only (100+ sessions, zero parse failures). The CLI was verified against
synthetic logs for all four agents, including malformed-line handling and
Markdown export. The browser build and preview were verified separately.

Sample data is shown only when no real logs are found (or in the browser
demo). The Tauri desktop build has not yet been verified on macOS or Linux
hardware, and no signed installers exist.
