---
title: Privacy and data
description: What Agent Archive reads, where the local cache lives, how to delete it, and what is never sent anywhere.
---

# Privacy and data

Local-first is a product requirement, not a marketing line. This page states
exactly what the app does with your data.

## What is read

Agent Archive reads only allow-listed files under your home directory
(OpenCode's data directory may follow `XDG_DATA_HOME`):

| Agent | Read |
|---|---|
| Claude Code | `~/.claude/projects/**/*.jsonl` |
| Codex | `~/.codex/sessions/**/rollout-*.jsonl` |
| Cursor | `~/.cursor/projects/*/agent-transcripts/**/*.jsonl` |
| Antigravity | `~/.gemini/**/*.jsonl` (Gemini chat files excluded) |
| WorkBuddy / CodeBuddy | `~/.workbuddy*/projects/**/*.jsonl`, `~/.codebuddy*/projects/**/*.jsonl` |
| OpenClaw | `~/.openclaw*/agents/*/sessions/*.jsonl` |
| Kimi Code | `~/.kimi-code/sessions/*/*/agents/main/wire.jsonl` |
| Gemini CLI | `~/.gemini/tmp/*/chats/session-*.json[l]` |
| DeepSeek Harness | `~/.dsh/sessions/**/session.v*.jsonl[.zstd]` |
| OpenCode | `~/.local/share/opencode/opencode.db` (read-only SQLite) |
| GitHub Copilot CLI | `~/.copilot/session-store.db` (read-only SQLite) |

The Rust backend normalises `.` and `..` path segments, refuses paths outside
these directories, and accepts only the formats above. Files larger than 50 MB
are skipped; Zstandard logs are capped at 50 MB after decompression. SQLite
databases are opened read-only.

## What is stored

- Parsed sessions are indexed in **one local SQLite database**. The Tauri app
  data directory contains it:

  | Platform | Typical path |
  |---|---|
  | Windows | `%APPDATA%\dev.agentarchive.app\agent-archive.db` |
  | macOS | `~/Library/Application Support/dev.agentarchive.app/agent-archive.db` |
  | Linux | `~/.local/share/dev.agentarchive.app/agent-archive.db` |

- The database holds your session text and metadata so search is fast. It
  contains no telemetry, account identifiers or machine fingerprints.

Deleting the database is safe. It is rebuilt on the next scan.

### Session backups

If you choose to keep session backups, complete session text (and an optional
sidebar metadata file for agents that use one) is stored in a second SQLite
database, `snapshots.db`, next to `agent-archive.db` in the same app data
directory. Backups survive cache rebuilds and are not removed when you delete
the cache.

Backups are unencrypted copies of your logs and can contain the same API
keys, private code, customer names or personal paths as the source. Delete a single backup
from the **•••** menu in session history or clear all backups in **Settings → Session backups**.
Clearing all backups compacts the database. They are never uploaded, and deleting or
changing a backup never touches the source logs. The CLI and local MCP server
read the same local `snapshots.db` for backup-only sessions.

### Source diagnostics

The desktop **Source files** dialog shows discovered source paths, file sizes,
why a file was not included (no conversation found, over the 50 MB limit,
unreadable or parse failed), and the physical size of SQLite databases whose
sessions are read. Database sizes are shown separately from keepable log files
because backups store per-session content, not the database files. This
information is held in memory for the current session, never uploaded and never
written to logs. It contains paths and file metadata only, not conversation
text. **Copy path** writes to the system clipboard only when you click it.

### In-app terminal

The in-app terminal launches only allow-listed local agent resume commands in a
PTY and displays their output in the current app session. Terminal output is
not stored in the cache, backups, exports or application logs, and Agent
Archive does not upload it. The launched agent CLI runs with your normal local
environment and may make its own network requests under its own settings; that
activity belongs to the agent, not to Agent Archive. Source logs remain written
only by the agent itself. Clipboard text is sent only to the local agent
process when you paste. When the clipboard contains an image, Agent Archive
forwards the agent's image-paste shortcut without storing or reading the image
into the archive; the agent handles its own clipboard access under your paste
action. Nothing is uploaded by Agent Archive.

## What is never done

- **No writes to source logs.** The app does not edit, truncate, delete or
  "repair" a log file.
- **No telemetry.** Nothing is counted, sampled or reported. There are no
  accounts or API keys.
- **Manual Git refresh.** In desktop chat, clicking **Refresh remote branches**
  runs Git fetch for the configured remotes. Git uses your credentials and
  exchanges repository metadata with those hosts. No chat data is supplied.
  Opening the menu only reads local records.
- **Updates.** v0.1.0 makes no network
  requests. Starting with v0.1.1, the app contacts an update host when you
  choose **Check for updates**; v0.1.1 reads its manifest from GitHub, and
  later builds use the Cloudflare mirror first and GitHub as fallback. Starting
  with v0.2.0, the desktop app also requests
  the manifest once, silently, at every launch. Each request fetches
  `latest.json`; it does not include sessions, logs, prompts, machine
  identifiers, a persistent install ID, account data or query-string
  fingerprints. Cloudflare or GitHub may see your IP address and standard HTTP
  metadata, as with any download. The browser demo and CLI never check for
  updates.
- **No cloud sync.** Exports are written to a folder you choose.
- **Images stay local and passive.** Only image data embedded directly in a
  log is parsed and displayed. The app never opens local image paths found in a
  log, never fetches remote image URLs, and never uploads image data. Remote,
  local-path, SVG, oversized and over-budget images render as inert
  placeholders. Markdown image syntax in message bodies is rendered as an
  inert text placeholder and creates no image request. Image data is excluded
  from the SQLite cache, search index, summaries and Markdown exports.

## Download statistics

Maintainers may manually aggregate server-side download data: GitHub's public
per-asset download counters and Cloudflare's aggregate request analytics for
the `dl.opbr.xyz` mirror. A maintainer-only script fetches those aggregates
outside the app; the app itself still reports nothing. The project does not
collect session text, prompt content, IP-level logs or per-user identifiers
for this purpose. Both signals are counts of downloads or requests, not unique
users. Requests for `latest.json` are reported separately as update manifest
checks rather than package downloads. See
[ADR 0003](https://github.com/OPBR/agent-archive/blob/main/docs/DECISIONS/0003-server-side-download-stats.md)
and [ADR 0004](https://github.com/OPBR/agent-archive/blob/main/docs/DECISIONS/0004-startup-update-check-and-tray.md)
for the exact methodology.

## Update checks

The desktop app requests a small JSON manifest from the configured update
host at every launch (silently) and when you choose **Check for updates** or
install an update. It does not poll on a timer and does not download or
install anything without your action. v0.1.0 makes no request; v0.1.1 uses
GitHub; later builds use the Cloudflare mirror with GitHub as fallback. If a
newer version exists, the app downloads and verifies the signed package for
your platform only after you confirm. No session data is included in the
request.

See [Updating Agent Archive](/guide/updates) for platform support and
troubleshooting.

## Browser demo

`pnpm dev` runs the UI without Tauri. In that mode local file access is
unavailable and no sample data is bundled, so the app shows an empty state. It
does not touch your real logs.

## Exports are still sensitive

An export is a copy of your conversation. Logs and exports can contain API
keys, private code, customer names or personal paths. Review a file before
sharing it in a bug report or PR. The
[data format guide](/DATA_FORMATS#redaction-checklist) includes a redaction
checklist.

## Reporting a security issue

Do not open a public issue for a vulnerability. Use
[GitHub private vulnerability reporting](https://github.com/OPBR/agent-archive/security/advisories/new)
and include the version, platform and reproduction steps. Never attach real
logs or secrets; reduce the report to synthetic data.
