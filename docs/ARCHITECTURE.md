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
│    types.ts        Session / Message contract, shared helpers             │
│    parsers/        claude · codex · cursor · antigravity · generic        │
│    search.ts       in-memory ranked full-text search                      │
│    export.ts       Markdown export + index                                │
│    markdown.ts     sanitized Markdown rendering + highlighting            │
└───────────────┬───────────────────────────────────────────────┬───────────┘
                │ Tauri invoke (desktop)                        │ Node APIs
                ▼                                               ▼
┌──────────────────────────── Rust backend ────────────┐  ┌───────────────┐
│ src-tauri/src/main.rs                                │  │ CLI (cli/)     │
│   list_log_files   walk allow-listed source trees    │  │ discover.ts    │
│   read_log_file    read one .jsonl, 50 MB cap        │  │ scan/search/   │
│   index_sessions   upsert into SQLite                │  │ export         │
│   search_index     FTS5 query with safe quoting      │  └───────────────┘
│   write_export     write Markdown into chosen folder │
└───────────────────────────┬──────────────────────────┘
                            ▼
                 app_data_dir()/agent-archive.db
                 sessions + sessions_fts (FTS5 unicode61)
```

## Data flow (desktop)

1. On startup, the UI calls `list_log_files` to enumerate JSONL transcripts,
   Gemini chat files, DeepSeek Harness generations and read-only SQLite
   sessions under the known agent roots.
2. For each file, the UI calls `read_log_file` (allow-listed, read-only,
   50 MB cap) and parses it with the matching TypeScript parser.
3. Parsed sessions are rendered immediately and upserted into the local
   SQLite FTS5 cache via `index_sessions`.
4. `search_index` provides the fast path for large archives; the UI can also
   fall back to the in-memory search used by the CLI.
5. Export is generated in TypeScript and written by `write_export` into a
   directory the user chooses.

The CLI skips Tauri entirely: `discoverSessions()` walks the file-based source
roots under `$HOME` with Node APIs, parses, searches and writes Markdown
directly. Agents that require SQLite or Zstandard decoding are desktop-only.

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
`agent-archive.db`. Tables:

- `sessions(id, agent, title, project, cwd, started_at, updated_at,
  file_path, text)`
- `sessions_fts` — FTS5 over `id`, `title`, `text` with `unicode61`
- `idx_sessions_updated` — index for recency queries

The cache contains only the user's own session text. Deleting the file is
safe; it is rebuilt on the next scan.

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
