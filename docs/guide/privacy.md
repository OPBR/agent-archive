---
title: Privacy and data
description: What Agent Archive reads, where the local cache lives, how to delete it, and what is never sent anywhere.
---

# Privacy and data

Local-first is a product requirement, not a marketing line. This page states
exactly what the app does with your data.

## What is read

Agent Archive reads `.jsonl` files under four allow-listed source roots:

- Claude Code: `~/.claude/projects/**`
- Codex: `~/.codex/sessions/**`
- Cursor: `~/.cursor/projects/*/agent-transcripts/**`
- Antigravity / Gemini CLI: `~/.gemini/**`

The Rust backend refuses paths outside these roots and requires a `.jsonl`
extension. Files larger than 50 MB are skipped rather than loaded.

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

## What is never done

- **No writes to source logs.** The app does not edit, truncate, delete or
  "repair" a log file.
- **No network.** There is no HTTP client in the app, CLI or Rust backend. No
  accounts, API keys or update pings.
- **No telemetry.** Nothing is counted, sampled or reported.
- **No cloud sync.** Exports are written to a folder you choose.

## Browser demo

`pnpm dev` runs the UI without Tauri. In that mode local file access is
unavailable, so only the built-in sample data is displayed. It does not touch
your real logs.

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
