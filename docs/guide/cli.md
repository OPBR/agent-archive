---
title: Command line
description: Scan, search and export agent sessions with the same parsers the desktop app uses.
---

# Command line

The CLI shares the parsers, search and export code with the desktop app. It
does not need Tauri or a browser, and it is read-only toward source logs.

It scans JSONL sources as well as OpenCode and GitHub Copilot CLI SQLite
databases and DeepSeek Harness JSONL/Zstandard files. On Node versions without
`node:sqlite` or zstd support those extra sources are skipped with a warning;
file-based sources still work.

The CLI and local MCP server also read snapshot-only sessions from the desktop
app's `snapshots.db` (in the app data directory, or the path in
`AGENT_ARCHIVE_SNAPSHOTS`). Snapshots are created in the desktop app.

Run it from a source checkout:

```bash
pnpm cli scan
pnpm cli scan --home /path/to/home --json
pnpm cli search "health check"
pnpm cli export --out ./exports --include-tools
```

## Commands

### `scan`

Walks the file-based source roots, parses every `.jsonl` file and prints a
summary followed by one line per session.

```bash
pnpm cli scan
pnpm cli scan --json
```

`--json` prints a structured object with `sessions`, `filesSeen`,
`filesParsed`, `skippedLines` and `errors`. This is the stable shape for
scripting.

### `search <query>`

Runs the same ranked search as the app and prints the agent, title and a
snippet for each hit.

```bash
pnpm cli search "flaky test"
```

### `export`

Writes one Markdown file per session plus `index.md` to `--out` (default
`./exports`).

```bash
pnpm cli export --out ./exports
pnpm cli export --out ./exports --include-tools
```

Tool calls are omitted unless `--include-tools` is passed. Thinking blocks are
not included in exports.

### `mcp`

Starts the local read-only MCP server over stdio. See the
[MCP guide](/guide/mcp) for tools and client configuration.

```bash
pnpm cli mcp
```

`pnpm cli:build` produces a self-contained `aa` executable (`aa mcp`); the
desktop app bundles the same binary as a sidecar.

## Options

| Flag | Applies to | Meaning |
|---|---|---|
| `--home <dir>` | all commands | Read logs under an alternate home directory (useful for synthetic fixtures) |
| `--json` | `scan` | Print machine-readable output |
| `--out <dir>` | `export` | Output directory; created if missing |
| `--include-tools` | `export` | Include tool calls in the Markdown |

## Guarantees

- Source logs are never modified.
- No network access is made; the CLI never checks for updates.
- Malformed lines are skipped; the command does not crash on them.
- Export paths are validated; filenames cannot escape the output directory.
