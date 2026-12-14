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
- **No telemetry.** Nothing is counted, sampled or reported. There are no
  accounts or API keys.
- **No background network.** v0.1.0 makes no network requests. Starting with
  v0.1.1, the app contacts an update host only when you choose **Check for
  updates**. v0.1.1 reads its manifest from GitHub; later builds use the
  Cloudflare mirror first and GitHub as fallback. The request fetches
  `latest.json`; it does not include sessions, logs, prompts, machine
  identifiers or account data. Cloudflare or GitHub may see your IP address
  and standard HTTP metadata, as with any download. The browser demo and CLI
  never check for updates.
- **No cloud sync.** Exports are written to a folder you choose.

## Update checks

Update checks are manual. The app does not poll in the background. When you
choose **Check for updates**, it requests a small JSON manifest from the
configured update host: GitHub in v0.1.1, the Cloudflare mirror with GitHub as
fallback in later builds. It then downloads the signed package for your
platform if a newer version exists. The package is verified before
installation. No session data is included in the request.

See [Updating Agent Archive](/guide/updates) for platform support and
troubleshooting.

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
