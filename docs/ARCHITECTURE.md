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
│    search.ts       in-memory ranked search (CLI)                          │
│    export.ts       Markdown export + unique batch names + index           │
│    markdown.ts     sanitized Markdown rendering + highlighting            │
│    updater.ts      update manifest check / install / relaunch             │
│    updateFlow.ts   pure update hint + dialog state machine                │
│    tray.ts / window.ts  tray locale + platform detection                  │
│  Components (src/components)                                              │
│    TitleBar.tsx    custom Windows title bar (frameless window)            │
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
│   set_tray_locale     update tray menu labels         │
│   tray / single-instance / close-to-tray lifecycle    │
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
   complete parsed JSON or image data. Display loads parse with
   `media: 'embedded'`; scans, CLI and exports parse with `media: 'none'`, so
   image payloads never enter summaries, search rows or the on-disk cache.
6. Search calls `search_messages`, which queries message-level FTS5 and
   returns a safe snippet. The CLI keeps the in-memory search.
7. Export is generated in TypeScript and written by `write_export` into a
   directory the user chooses. Batch export precomputes unique filenames (with
   case-insensitive numeric suffixes) so `index.md` links match the files
   written, then writes `index.md` and the session files with bounded
   concurrency. The browser demo cannot scan local files and shows an empty
   state.
8. On desktop launch, the updater requests `latest.json` once (silently) as
   well as on explicit check/install; the sidebar hint and dialog are driven
   by the pure reducer in `src/lib/updateFlow.ts`.
9. Closing the main window hides it to the tray when tray creation succeeded;
   the single-instance plugin focuses the existing window on a second launch.
   On Windows the window is frameless (`tauri.windows.conf.json`) and draws
   `TitleBar`; macOS and Linux keep native window chrome.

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
  between parsers, UI, search, export and the FTS row shape. `AgentMessage`
  may carry `images` attachments; `ParseOptions.media` defaults to `'none'`
  and only display loads request `'embedded'`. Both modes produce identical
  message IDs, order and counts, and image payloads are excluded from
  summaries, searchable text and exports.
- The cache snapshot JSON mirrors the frontend `SessionSummary` shape: Rust
  serializes the `session_id` column as `id` (covered by a Rust test).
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
  logs is not trusted. Markdown image syntax renders as an inert
  alt-text placeholder, and `img`/`image`/`picture` tags are stripped.
- **Images are passive and budgeted.** `src/lib/parsers/media.ts` accepts only
  embedded base64 PNG/JPEG/GIF/WebP data with magic-byte checks, capped at
  4 MiB per image, 8 images per message and 16 MiB per session parse. Remote
  URLs, local paths, SVG, malformed data and over-budget images become
  placeholders that keep no URL, path or payload. Only validated embedded data
  URLs reach `<img>`; placeholders are inert text. The viewer filters in
  `src/lib/viewerFilter.ts` (**Conversation only** / `aa.hideToolCalls` and
  **Hide thinking** / `aa.hideThinking`) are view-only, can be combined and
  are persisted in localStorage.
- **No outbound network by default.** v0.1.0 has no HTTP client. Starting
  with v0.1.1, the Tauri updater plugin makes HTTPS requests only for the
  update manifest: manually in v0.1.1/v0.1.2, and starting with v0.2.0 once silently at each launch plus manual check/install (ADR 0004).
  It is not a general network client and never polls on a timer. v0.1.1 reads
  `latest.json` from GitHub Releases. Builds after it try the Cloudflare mirror
  at `dl.opbr.xyz` first and keep GitHub as fallback; Tauri falls back only on
  a non-2XX response, not on a network timeout. No session data or persistent
  ID is included in any request. The browser demo and CLI make no network
  requests.
- **Signed updates.** Update packages are verified with the Tauri public key
  before installation.
- **CSP.** The webview uses `default-src 'self'`, with inline styles allowed
  for theme variables. The theme bootstrap is an external same-origin script.
- **Desktop lifecycle.** The single-instance plugin is registered first.
  Closing the main window prevents close and hides it only when the tray was
  created; otherwise it exits normally. Tray menu labels are fixed strings
  from `tray_labels(locale)` with an English fallback. The Windows-only
  frameless config is pinned to the base window geometry by a test.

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
