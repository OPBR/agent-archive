# <img src="public/logo.png" width="36" height="36" align="absmiddle" alt="" /> Agent Archive

**Find the conversation behind a fix. Pick up where you left off.**

Agent Archive searches local sessions from 12 coding assistants. Open Claude Code and Codex side by side, with a terminal for running tests.

[Download the desktop app](https://archive.opbr.xyz/download) · [Documentation](https://archive.opbr.xyz/) · [Releases](https://github.com/OPBR/agent-archive/releases) · [中文说明](README.zh-CN.md)

[![CI](https://github.com/OPBR/agent-archive/actions/workflows/ci.yml/badge.svg)](https://github.com/OPBR/agent-archive/actions/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/docs-live-555960)](https://archive.opbr.xyz)
[![Release](https://img.shields.io/github/v/release/OPBR/agent-archive?include_prereleases&label=release)](https://github.com/OPBR/agent-archive/releases)
[![License](https://img.shields.io/github/license/OPBR/agent-archive)](LICENSE)
![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)

![Open a session from Insights, then split the workspace between Claude Code and Codex](docs/assets/demo.gif)

*[Still image](docs/assets/workspace.png) · Synthetic project and unsent drafts. Available for Windows, macOS and Linux.*

## From an old conversation to a regression test

A checkout retry charged a customer twice. You remember discussing the fix, but which assistant was it?

1. **Find the decision.** Press `/` in Session history. Search for an endpoint, an error or `checkout`. Open a matching message to see the code and tool output around it.
2. **Resume the work.** Choose **New task → Resume session** and pick a supported conversation from the current project. Already open? Its existing tab comes into focus.
3. **Test the fix.** Open a regular terminal from **New task** and drag its tab to a pane edge. Visit history or Insights and come back to the same drafts and layout.

For search alone, just install the desktop app. For graphical chat, install and sign in to Claude Code, Codex, or an ACP-compatible version of Gemini CLI, OpenCode, Kimi Code, GitHub Copilot CLI or Grok Build CLI. Type `@` to mention a project file. Image input and resuming sessions depend on the CLI. Choose terminal mode if your version lacks the required support.

## Remember the day but not the words?

In **Insights**, choose a date range, filter by project or assistant and click a bar to open matching sessions. [See an example](docs/assets/insights.png)

**Year in review** exports three [sample card styles](docs/assets/rewind.jpg) covering your year, coding persona and assistant ranking. Cards omit project names, paths and conversation text. Counts cover timestamped user text in available local logs and backups. Other devices, deleted files and missing timestamps can leave gaps.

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
| Windows x64 | [Setup `.exe`](https://dl.opbr.xyz/agent-archive/latest/windows-x64-setup.exe?v=0.7.2) · [`.msi`](https://dl.opbr.xyz/agent-archive/latest/windows-x64.msi?v=0.7.2) |
| macOS Apple Silicon | [`.dmg`](https://dl.opbr.xyz/agent-archive/latest/macos-apple-silicon.dmg?v=0.7.2) |
| macOS Intel | [`.dmg`](https://dl.opbr.xyz/agent-archive/latest/macos-intel.dmg?v=0.7.2) |
| Linux x64 | [AppImage](https://dl.opbr.xyz/agent-archive/latest/linux-x64.AppImage?v=0.7.2) · [`.deb`](https://dl.opbr.xyz/agent-archive/latest/linux-x64.deb?v=0.7.2) · [`.rpm`](https://dl.opbr.xyz/agent-archive/latest/linux-x64.rpm?v=0.7.2) |
| Linux arm64 | [AppImage](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.AppImage?v=0.7.2) · [`.deb`](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.deb?v=0.7.2) · [`.rpm`](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.rpm?v=0.7.2) |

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
onward, use **Settings → Check for updates**. v0.2.0 and later also check once silently at launch and show a sidebar hint when a
newer version exists; installing still requires **Download and install**.
The app never polls on a timer or downloads automatically. v0.1.1 reads its
manifest from GitHub; later builds try the Cloudflare mirror first and fall
back to GitHub. In both cases the package itself may come from the mirror.
Linux `.deb`/`.rpm` users should update through their package manager or
download the new package manually. See the
[updating guide](https://archive.opbr.xyz/guide/updates).

## Privacy and permissions

- **History** needs no account. Agent Archive reads source logs without modifying them and indexes them locally. Optional unencrypted copies are off by default under **Settings → Session backups**. Review Markdown exports before sharing.
- **Sending a message** passes the prompt and attachments to the selected CLI. It may contact its provider, use quota and change project files under its own permissions. Resuming passes a session identifier. Tasks can keep running when you hide the window in the tray.
- **Refresh remote branches** in desktop chat runs Git fetch against configured remotes only when clicked. It updates remote-tracking refs without changing your working files.
- **Updates** and **Refresh remote branches** are the app's only direct network requests. No telemetry, session data or persistent identifiers are sent. The browser demo and Agent Archive CLI make no network requests.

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

## Connect your agent (MCP)

Open **Settings → Connect agents** in the lower left to add Agent Archive to Claude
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

[Roadmap](https://archive.opbr.xyz/guide/roadmap)

## Support the project

If Agent Archive saves you time, a [GitHub Star](https://github.com/OPBR/agent-archive)
helps other developers find it. Feedback, parser fixtures and pull requests
are welcome in [Issues](https://github.com/OPBR/agent-archive/issues).

## License

MIT — see [LICENSE](LICENSE). The license does not grant rights to the
project name or logo; see [TRADEMARK.md](TRADEMARK.md). Bundled agent icons
are third-party trademarks; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
