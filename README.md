# Agent Archive

**12 AI coding agents. One search.**

Was that fix for duplicate charges in Claude Code or Codex? Search for `checkout` once to find the conversation and the code across both. If you only remember the project and the day, start there instead.

[Download the desktop app](https://archive.opbr.xyz/download) · [Documentation](https://archive.opbr.xyz/) · [Releases](https://github.com/OPBR/agent-archive/releases) · [中文说明](README.zh-CN.md)

[![CI](https://github.com/OPBR/agent-archive/actions/workflows/ci.yml/badge.svg)](https://github.com/OPBR/agent-archive/actions/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/docs-live-5B5BD6)](https://archive.opbr.xyz)
[![Release](https://img.shields.io/github/v/release/OPBR/agent-archive?include_prereleases&label=release)](https://github.com/OPBR/agent-archive/releases)
[![License](https://img.shields.io/github/license/OPBR/agent-archive)](LICENSE)
![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)

Your sessions stay on your machine. No account, API key or telemetry. Original logs are read-only.

![Search for checkout, pick a day in Insights, reopen the conversation and explore Rewind](docs/assets/demo.gif)

*Demo with synthetic sessions. Still images of [search results](docs/assets/search.png) and [Insights](docs/assets/insights.png) are also available.*

## Your year in AI coding

Which agent did you message most? When did you usually code? Open **Insights → Year in review** to explore active days, streaks, projects and agent rankings.

![Three sample Rewind cards showing a year summary, a coding persona and an agent ranking](docs/assets/rewind.jpg)

Save a card as a PNG. It leaves out conversations, project names and paths. You decide whether to include the daily activity grid.

> Insights and Rewind count timestamped user text from local logs and snapshots. Other devices, deleted logs and missing timestamps can leave gaps. The cards above use sample data.

## From a busy day to the code you wrote

1. Open **Insights** in the sidebar. Pick the last 7 days, the last 30 days or a custom range.
2. Filter by agent or project, then select a bar to see sessions from that day.
3. Open a session at the last matching user message in that period. Go back to the same filtered results.

![Daily activity, agent usage and active projects in Insights](docs/assets/insights.png)

The **User guide** opens on first launch. Reopen it from the sidebar for a refresher on search, export and resuming sessions.

## Features

- **Resume a fix.** Open a supported session in the built-in terminal or your system terminal.
- **Keep a copy.** Export Markdown or opt into local snapshots before old logs disappear.
- **Search from your agent.** Connect a local read-only MCP server over stdio.

<details>
<summary>Explore all desktop features</summary>

- **Auto-discovery, read-only.** Finds the logs of every supported agent on
  your machine. Source files are only ever read.
- **Unified timeline.** All agents in one list, grouped by project, with a
  badge on every session.
- **Full-text search.** Prompts, replies, tool names and tool inputs, with
  highlighted snippets and jump-to-message.
- **A conversation view worth opening.** Markdown, syntax-highlighted code,
  collapsible tool calls and thinking, dark/light themes, keyboard-first
  navigation (`/` search, `j`/`k` navigate, `e` export, `Esc` clear).
- **Markdown export.** One session or the whole archive into a folder you
  choose on desktop, with an option to include or exclude tool calls.
- **Resume in an in-app terminal.** Continue a supported session in a docked
  terminal panel inside the app, or open it in your system terminal at its
  working directory. Copying a safe resume command remains available as a
  fallback.
- **Local read-only MCP server.** Connect Claude Code, Codex, Grok Build,
  OpenCode, Kimi Code, Gemini CLI, Copilot CLI and other MCP clients to search
  your archive over stdio — no port, no upload, no config writes.
- **Bilingual UI.** Complete English and Simplified Chinese interfaces.
- **Local SQLite FTS5 cache.** Large histories stay fast; unchanged files
  are not re-parsed.
- **Local snapshots.** Opt-in complete copies in the app data directory keep
  sessions usable after an agent cleans up its logs. Automatic snapshots are
  off by default and pause at a configurable limit (2 GB default); snapshot-only
  sessions remain searchable and exportable.
- **No built-in sample data.** The app starts from an empty state and shows
  only sessions found in your local agent logs.
- **Tray residency and single instance.** Closing the window hides to the
  system tray; launching again focuses the existing window. On Windows, the
  custom title bar follows the app's light and dark themes.
- **In-app updates (v0.1.1+).** Signed packages served through a Cloudflare
  mirror with GitHub fallback. v0.2.0 and later check once at launch
  (silently) and support manual checks, with a sidebar hint showing current
  and latest versions; no periodic polling or telemetry.

</details>

## Supported agents

Claude Code · Codex · Grok Build (Cursor) · Antigravity · WorkBuddy · CodeBuddy · OpenCode · OpenClaw · DeepSeek Harness · Kimi Code · Gemini CLI · GitHub Copilot CLI

<details>
<summary>View log locations and coverage for all 12 agents</summary>

| Agent | Source | Notes |
|---|---|---|
| Claude Code | `~/.claude/projects/**/*.jsonl` | Text, tool use/results, thinking, AI titles |
| Codex | `~/.codex/sessions/**/rollout-*.jsonl` | Session metadata, messages, function calls, reasoning |
| Grok Build (formerly Cursor) | `~/.cursor/projects/*/agent-transcripts/**/*.jsonl` (desktop) and `~/.grok/sessions/*/*/updates.jsonl` (CLI) | Desktop JSONL transcripts and CLI ACP updates; `GROK_HOME` supported |
| Antigravity | `~/.gemini/**/*.jsonl` | Best effort; Gemini chat files are handled separately |
| WorkBuddy | `~/.workbuddy/projects/**/*.jsonl` | Shared with `~/.workbuddy-*` installs |
| CodeBuddy | `~/.codebuddy/projects/**/*.jsonl` | Same transcript format as WorkBuddy |
| OpenCode | `~/.local/share/opencode/opencode.db` | Read-only SQLite, one entry per session |
| OpenClaw | `~/.openclaw/agents/*/sessions/*.jsonl` | Subagent and channel logs are skipped |
| DeepSeek Harness | `~/.dsh/sessions/**/session.v*.jsonl[.zstd]` | Newest generation per session; zstd decoded in the app |
| Kimi Code | `~/.kimi-code/sessions/*/*/agents/main/wire.jsonl` | Main agent only; subagent wires are skipped |
| Gemini CLI | `~/.gemini/tmp/*/chats/session-*.json[l]` | JSON and JSONL chat files |
| GitHub Copilot CLI | `~/.copilot/session-store.db` | Read-only SQLite, one entry per session |

Not yet supported: Grok Build desktop `state.vscdb`, Windsurf, Cline, Roo Code,
Aider. See the roadmap below.

</details>

## Install

```powershell
# Windows
winget install --id OPBR.AgentArchive -e

# Windows (Scoop)
scoop bucket add opbr https://github.com/OPBR/scoop-bucket
scoop install agent-archive
```

```bash
# macOS
brew install --cask opbr/tap/agent-archive
```

You can also let a coding agent install Agent Archive and connect its local
read-only MCP server with the
[installation skill](https://archive.opbr.xyz/guide/skill):

```text
Install Agent Archive on this machine and connect its local read-only MCP
server to this agent. Read and follow:
https://archive.opbr.xyz/skills/agent-archive/SKILL.md
```

Or download the latest installer from the
[download page](https://archive.opbr.xyz/download) or
[GitHub Releases](https://github.com/OPBR/agent-archive/releases). The
Cloudflare mirror serves the same files:

| Platform | Installer |
|---|---|
| Windows x64 | [Setup `.exe`](https://dl.opbr.xyz/agent-archive/latest/windows-x64-setup.exe?v=0.6.0) · [`.msi`](https://dl.opbr.xyz/agent-archive/latest/windows-x64.msi?v=0.6.0) |
| macOS Apple Silicon | [`.dmg`](https://dl.opbr.xyz/agent-archive/latest/macos-apple-silicon.dmg?v=0.6.0) |
| macOS Intel | [`.dmg`](https://dl.opbr.xyz/agent-archive/latest/macos-intel.dmg?v=0.6.0) |
| Linux x64 | [AppImage](https://dl.opbr.xyz/agent-archive/latest/linux-x64.AppImage?v=0.6.0) · [`.deb`](https://dl.opbr.xyz/agent-archive/latest/linux-x64.deb?v=0.6.0) · [`.rpm`](https://dl.opbr.xyz/agent-archive/latest/linux-x64.rpm?v=0.6.0) |
| Linux arm64 | [AppImage](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.AppImage?v=0.6.0) · [`.deb`](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.deb?v=0.6.0) · [`.rpm`](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.rpm?v=0.6.0) |

Each release also includes a Windows portable zip (`agent-archive-<version>-windows-x64-portable.zip`),
standalone `aa` CLI binaries for every platform and `SHA256SUMS.txt`.

`dl.opbr.xyz` is shared by several OPBR projects; Agent Archive lives under
`/agent-archive/`. GitHub Releases remains the fallback.

Current builds are unsigned, so Windows SmartScreen and macOS Gatekeeper
will warn on first launch. Use **More info → Run anyway** on Windows, or
right-click **Open** on macOS. If macOS says the app is damaged, clear the
quarantine flag with `xattr -dr com.apple.quarantine "/Applications/Agent Archive.app"`;
see the [install guide](https://archive.opbr.xyz/guide/getting-started). Signing
and notarization are planned.

## Updating

v0.1.0 has no built-in updater. If you are on v0.1.0, install v0.1.1 once
manually from the [download page](https://archive.opbr.xyz/download) or
[GitHub Releases](https://github.com/OPBR/agent-archive/releases). From v0.1.1
onward, use **Check for updates** in the sidebar. v0.2.0 and later also check once silently at launch and show a sidebar hint when a
newer version exists; installing still requires **Download and install**.
The app never polls on a timer or downloads automatically. v0.1.1 reads its
manifest from GitHub; later builds try the Cloudflare mirror first and fall
back to GitHub. In both cases the package itself may come from the mirror.
Linux `.deb`/`.rpm` users should update through their package manager or
download the new package manually. See the
[updating guide](https://archive.opbr.xyz/guide/updates).

## Privacy

- **Local only.** Sessions are read from your disk and indexed in a SQLite
  database in the app's local data directory. Nothing is uploaded. Optional
  local snapshots live in `snapshots.db` in the same directory; they are
  unencrypted local copies that you can delete in the app.
- **Read-only.** The app never writes to, deletes, or modifies a source log.
- **No telemetry, accounts, or API keys.** Session data is never uploaded.
  v0.1.0 makes no network requests; from v0.1.1, the app contacts an update
  host to check for or install updates: GitHub in v0.1.1, the Cloudflare
  mirror with GitHub fallback in later builds. v0.2.0 and later also make
  one silent manifest request at launch. No session data or persistent ID is
  sent; the browser demo and CLI make no network requests.
- **Exports are yours to check.** Logs and exports can contain secrets or
  private code. Review files before sharing them.

## Connect your agent (MCP)

Open **Connect agents** in the desktop sidebar to add Agent Archive to Claude
Code, Codex, Grok Build, OpenCode, Kimi Code, Gemini CLI, GitHub Copilot CLI
and other MCP clients. The app writes a `.bak` backup first and updates only
the `agent-archive` entry; you can also copy the command or config manually.
The server runs locally over stdio — no port, no upload, no source-log writes:

```bash
aa mcp
```

See the [MCP and resume guide](https://archive.opbr.xyz/guide/mcp).

## CLI

The CLI uses the same parsers as the app and is read-only toward source logs.
It also reads OpenCode and GitHub Copilot CLI SQLite databases, plus DeepSeek
Harness JSONL/Zstandard session files.

```bash
pnpm cli scan
pnpm cli scan --home /path/to/home --json
pnpm cli search "health check"
pnpm cli export --out ./exports --include-tools
pnpm cli mcp
```

`pnpm cli:build` produces a self-contained `aa` executable; `aa mcp` runs the
local read-only MCP server over stdio. See the [MCP guide](https://archive.opbr.xyz/guide/mcp).

## Build from source

Requirements:

- Node.js 22.12+ and pnpm 12+
- Rust stable and the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/)
  for the desktop app

```bash
pnpm install

# Browser demo (offline UI preview; no local files are read)
pnpm dev                 # http://localhost:1420

# Desktop app (reads your real local logs)
pnpm tauri:dev
```

Build installers with `pnpm tauri:build`; release builds are automated on
version tags (see [docs/RELEASING.md](docs/RELEASING.md)).

## Quality and contributing

```bash
pnpm check   # oxlint, oxfmt --check, tsc, vitest, version sync
```

Commits follow [Conventional Commits](https://www.conventionalcommits.org/).
Hooks (lefthook + commitlint) are installed by `pnpm install`.

- [Documentation](https://archive.opbr.xyz) — install, updates, features,
  privacy, FAQ and the Chinese entry point
- [LLM-friendly docs](https://archive.opbr.xyz/llms.txt) — concise index and
  full Markdown dump for AI agents (`llms.txt`, `llms-full.txt`)
- [Architecture](https://archive.opbr.xyz/ARCHITECTURE) — how the pieces fit
- [Data formats](https://archive.opbr.xyz/DATA_FORMATS) — log shapes and safe
  fixtures
- [Business and sustainability](https://archive.opbr.xyz/BUSINESS) — licensing
  and the open-core boundary
- [CONTRIBUTING.md](CONTRIBUTING.md) — workflow, code style, parser rules,
  privacy red lines, and what must never be committed
- [AGENTS.md](AGENTS.md) — notes for AI coding assistants working on the repo
- [SECURITY.md](SECURITY.md) — reporting vulnerabilities
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) — community expectations

## Roadmap

**Next: stability and scale**

- Real-device desktop verification on Windows, macOS and Linux.
- Synthetic performance benchmarks and scale improvements for long lists,
  syntax highlighting, large files and scan progress.
- Search filters by agent, project and date range, plus in-session search.
- OS code signing: Windows installer signing, and macOS signing plus
  notarization.
- One-click **Connect agents** wiring and MCP coverage for more clients; the
  local read-only `aa mcp` server is already available.

**Later**

- Token and cost analytics per project and per agent.
- Team sharing via export bundles — no cloud account required.
- Optional paid/open-core services in a separate repository, without
  weakening the local-first core. See
  [Business and sustainability](https://archive.opbr.xyz/BUSINESS).

See the [full roadmap](https://archive.opbr.xyz/guide/roadmap) for current
status and items that are considered but not scheduled.

## Support the project

If Agent Archive saves you time, a [GitHub Star](https://github.com/OPBR/agent-archive)
helps other developers find it. Feedback, parser fixtures and pull requests
are welcome in [Issues](https://github.com/OPBR/agent-archive/issues).

## License

MIT — see [LICENSE](LICENSE). The license does not grant rights to the
project name or logo; see [TRADEMARK.md](TRADEMARK.md). Bundled agent icons
are third-party trademarks; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
