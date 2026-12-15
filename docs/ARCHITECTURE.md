---
title: Architecture
description: Components, data flow and the local-first security model of Agent Archive.
---

# Architecture

Agent Archive is a Tauri 2 application with a React frontend and a thin Rust
backend. The same TypeScript parsers, search and export code power both the
desktop app and the standalone CLI.

## Components

```text
┌──────────────────────────── Browser / WebView ────────────────────────────┐
│  React 19 UI (src/App.tsx)                                                │
│    timeline · search · conversation · export · theme · i18n               │
│                                                                           │
│  TypeScript core (src/lib)                                                │
│    types.ts        Session / Message / summary contract                   │
│    parsers/        claude · codex · cursor · antigravity · generic …      │
│    cache.ts        parser version, reconcile, searchable text             │
│    backend.ts      typed wrappers around Tauri commands                   │
│    parsePool.ts    worker pool with synchronous fallback                  │
│    search.ts       in-memory ranked search (sample / CLI)                 │
│    export.ts       Markdown export + index                                │
│    markdown.ts     sanitized Markdown rendering + highlighting            │
└───────────────┬───────────────────────────────────────────────┬───────────┘
                │ Tauri invoke (desktop)                        │ Node APIs
                ▼                                               ▼
┌──────────────────────────── Rust backend ────────────┐  ┌───────────────┐
│ src-tauri/src/main.rs                                │  │ CLI (cli/)     │
│   list_log_files      walk allow-listed sources      │  │ discover.ts    │
│   read_log_file       read one source, 50 MB cap     │  │ scan/search/   │
│   load_cache_snapshot summaries + source state       │  │ export         │
│   cache_sessions      batched writes in a transaction│  └───────────────┘
│   prune_cache         drop vanished sources          │
│   search_messages     message-level FTS5 + snippets  │
│   write_export        write Markdown into chosen folder│
└───────────────────────────┬──────────────────────────┘
                            ▼
                 app_data_dir()/agent-archive.db
       source_state · session_cache · messages + messages_fts
```

## Data flow (desktop)

1. On startup, the UI calls `list_log_files` and `load_cache_snapshot` in
   parallel. Cached summaries render the sidebar immediately; the full file
   list determines which sources changed.
2. A source is fresh when its change stamp and `PARSER_VERSION` match
   `source_state`. File stamps are `mtime_ms:size`; OpenCode uses
   `time_updated` and Copilot uses `updated_at`, so writing any session does
   not invalidate every pseudo-source.
3. Only dirty sources are read with `read_log_file` (allow-listed, read-only,
   50 MB cap) and parsed off the main thread by the worker pool, with a
   synchronous fallback.
4. Results are written to SQLite in batches (`cache_sessions`) and merged into
   the sidebar as summaries. Vanished sources are removed with `prune_cache`
   after a successful file listing.
5. Selecting a session loads its full messages on demand (LRU of eight
   conversations); the cache holds summaries plus searchable text, not the
   complete parsed JSON.
6. Search calls `search_messages`, which queries message-level FTS5 and
   returns a safe snippet. Sample mode and the CLI keep the in-memory search.
7. Export is generated in TypeScript and written by `write_export` into a
   directory the user chooses.

The CLI skips Tauri entirely: `discoverSessions()` walks the file-based source
roots under `$HOME` with Node APIs, parses, searches and writes Markdown
directly. Agents that require SQLite or Zstandard decoding are desktop-only.

## Search semantics

The desktop index is FTS5 with `unicode61 remove_diacritics 2`. Query terms are
quoted, escaped and prefix-matched, then OR-joined; `bm25` ranks matches and a
small boost prefers user messages. Tokenization does not do arbitrary substring
matching: `auth` matches `authentication` but not the inside of `oauth`.
Adjacent CJK characters and camelCase/acronym boundaries receive a U+200B
separator before indexing (`我的会话` → one token per character, `openCode` →
`open` + `Code`), so one- and two-character Chinese queries and identifier
prefixes work without a trigram index. Separators are stripped from snippets.
Searchable text combines body, thinking, tool name and tool input, strips
control characters, and caps bodies at 16,000 characters and tool text at
4,000. A synthetic `message_index = -1` row indexes the title. Snippets are
rendered in Rust: HTML is escaped first, then sentinels become `<mark>`.

## Change stamps and versions

- File sources: `f:<mtime_ms>:<size>`.
- OpenCode: `v:<time_updated>` from its SQLite metadata.
- Copilot: `v:<updated_at>` from `session-store.db`.
- `witness` (`mtime:size` of the source DB) is diagnostic only and does not
  drive invalidation.
- Rust `DB_SCHEMA_VERSION` (stored in `PRAGMA user_version`) changes destroy
  and rebuild the disposable cache.
- TypeScript `PARSER_VERSION` changes mark every source stale and rebuild in
  the background while cached summaries remain visible.

## Contracts

- `AgentSession` and `AgentMessage` in `src/lib/types.ts` are the boundary
  between parsers, UI, search, export and the FTS row shape.
- `ParseResult` carries `session | null`, warnings and a skipped-line count.
  No parser is allowed to throw on malformed input.
- Timestamps are ISO-8601 strings when parseable; unparseable values are
  preserved as-is rather than invented.

## Security model

- **File access allow-list.** `read_log_file` refuses paths outside the
  allow-listed agent directories (after resolving `.` and `..` lexically).
  Accepted formats are JSONL transcripts, Gemini `session-*.json[l]` chat
  files, DeepSeek Harness `.jsonl[.zstd]` generations and the read-only
  OpenCode/Copilot SQLite databases.
- **No path traversal in export.** `write_export` rejects filenames
  containing `/`, `\` or `..`.
- **Markdown is sanitized.** DOMPurify runs before rendering; raw HTML from
  logs is not trusted.
- **No outbound network by default.** v0.1.0 has no HTTP client. Starting
  with v0.1.1, the Tauri updater plugin makes an explicit HTTPS request only
  when the user checks for updates; it is not a general network client. v0.1.1
  reads `latest.json` from GitHub Releases. Builds after it try the Cloudflare
  mirror at `dl.opbr.xyz` first and keep GitHub as fallback; Tauri falls back
  only on a non-2XX response, not on a network timeout. No session data is
  included in either request.
- **Signed updates.** Update packages are verified with the Tauri public key
  before installation.
- **CSP.** The webview uses `default-src 'self'`, with inline styles allowed
  for theme variables. The theme bootstrap is an external same-origin script.

## Storage

The SQLite database lives in the Tauri app data directory, named
`agent-archive.db`. It uses WAL, `synchronous=NORMAL`, `busy_timeout=5000`
and `PRAGMA user_version = 1` (Rust `DB_SCHEMA_VERSION`). Tables:

- `source_state` — change stamp, parser version, parse status and skipped-line
  count per source, including sources that parsed to zero sessions.
- `session_cache` — lightweight summaries for the sidebar (`title`, `project`,
  counts, timestamps, source key and stamp).
- `messages` — truncated searchable text per message, plus one title row.
- `messages_fts` — external-content FTS5 over `messages.text`.
- AFTER INSERT/DELETE/UPDATE triggers keep the FTS index consistent.
- `idx_session_cache_updated`, `idx_session_cache_agent`,
  `idx_messages_source`, `idx_messages_session` support the common queries.

The cache contains only the user's own session text and derived metadata. It is
disposable: deleting the file is safe and the next scan rebuilds it. Full
parsed conversations are loaded on demand and are never persisted.

## Extension points

- **New agent:** add an `AgentId`, an entry in `AGENTS`, a parser in
  `src/lib/parsers/`, a `SourceDef` in `discover.ts`, and the source root in
  `main.rs` (`source_roots` and the filter rules).
- **New command:** add a `#[tauri::command]`, register it in
  `generate_handler!`, and expose it through a typed wrapper in the frontend.
- **Search changes:** keep FTS query construction parameterized and quote
  user terms so input cannot alter the query grammar.

## Architectural decisions

Significant decisions are recorded as ADRs under `docs/DECISIONS/`. Start
from `0000-template.md`. Decisions worth an ADR include changing the parser
location, adding any network capability, changing the license, or introducing
a paid surface.
