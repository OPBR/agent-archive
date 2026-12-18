---
name: agent-archive
description: Install Agent Archive and connect its local read-only MCP server so coding agents can search past Claude Code, Codex, Grok Build (Cursor), OpenCode, Kimi Code, Gemini CLI and GitHub Copilot CLI sessions. Use when the user asks to install Agent Archive, search or resume old coding-agent history, or add agent history to an MCP client.
---

# Agent Archive installation and MCP setup

Agent Archive is a local-first, open-source desktop app and CLI for searching,
reading, resuming and exporting AI coding-agent sessions. Source logs are
read-only; the app and CLI never upload them, require no account and have no
telemetry.

Use this skill when the user wants to:

- install Agent Archive on this machine;
- search or resume old Claude Code, Codex, Grok Build (Cursor), OpenCode, Kimi
  Code, Gemini CLI or GitHub Copilot CLI sessions;
- connect Agent Archive's local read-only MCP server to the current agent.

## Safety rules

- Do not upload, paste or log session contents or secrets.
- Ask for confirmation before installing software, running `sudo`, editing
  another tool's configuration, or downloading files.
- Only download from the official repository:
  `https://github.com/OPBR/agent-archive/releases`
- Agent Archive's official domains are `archive.opbr.xyz` and
  `dl.opbr.xyz`. Never use an unofficial mirror.
- Builds are currently unsigned: explain the Windows SmartScreen and macOS
  Gatekeeper warnings before installing.
- Never modify source log directories (`~/.claude`, `~/.codex`, `~/.cursor`,
  `~/.grok`, `~/.gemini`, etc.).

## 1. Detect the environment

Determine:

- operating system and CPU architecture;
- whether Agent Archive is already installed (package managers, `aa --version`,
  app paths);
- which package managers and agent clients are available.

## 2. Install Agent Archive

Choose the first available option for the platform:

### Windows

```powershell
winget install --id OPBR.AgentArchive -e --accept-source-agreements --accept-package-agreements
```

If winget is unavailable and Scoop is installed:

```powershell
scoop bucket add opbr https://github.com/OPBR/scoop-bucket
scoop install agent-archive
```

Otherwise download the latest release from
`https://github.com/OPBR/agent-archive/releases/latest`:

- installer: `Agent.Archive_<version>_x64-setup.exe`
- portable zip: `agent-archive-<version>-windows-x64-portable.zip`
- verify against `SHA256SUMS.txt` when present
- the helper `scripts/install.ps1` automates these choices.

### macOS

```bash
brew install --cask opbr/tap/agent-archive
```

Without Homebrew, download the matching `.dmg` from the latest GitHub Release
(`aarch64` for Apple Silicon, `x64` for Intel). On first launch, if Gatekeeper
blocks the unsigned app, right-click → Open or allow it in System Settings →
Privacy & Security. If macOS says the app is damaged:

```bash
xattr -dr com.apple.quarantine "/Applications/Agent Archive.app"
```

### Linux

Download the latest release from
`https://github.com/OPBR/agent-archive/releases/latest`:

- `*.AppImage` (x64/arm64) — `chmod +x` and run;
- `*.deb` or `*.rpm` for distro package managers;
- standalone `aa-linux-x64` / `aa-linux-arm64` for CLI/MCP-only use.

The helper `scripts/install.sh` can install the standalone CLI and AppImage.

### Minimum install: standalone CLI

If the user only wants the MCP server and CLI (no desktop window), download
the standalone `aa` binary for their platform from the latest release, place it
on `PATH` (or use its absolute path), and verify:

```bash
aa --version
```

## 3. Prepare the MCP command

The desktop app includes a bundled `aa` sidecar. Open **Connect agents** in the
app sidebar and use **Connect** for detected clients; it copies `aa` to a
stable path, asks for confirmation, writes a `.bak` backup and updates only the
`agent-archive` entry.

Stable executable paths used by one-click setup:

- Windows: `%LOCALAPPDATA%\dev.agentarchive.app\bin\aa.exe`
- macOS: `~/Library/Application Support/dev.agentarchive.app/bin/aa`
- Linux: `~/.local/share/dev.agentarchive.app/bin/aa`

If the app is unavailable, use an installed `aa` path.

## 4. Configure the current agent

MCP uses local stdio (`aa mcp`), never HTTP and never a network port.

- **Claude Code**: `claude mcp add --scope user agent-archive -- <aa> mcp`
  or merge `mcpServers.agent-archive` in `~/.claude.json`.
- **Codex**: `codex mcp add agent-archive -- <aa> mcp`
  or `[mcp_servers.agent-archive]` in `~/.codex/config.toml`.
- **Grok Build desktop (formerly Cursor)**: `~/.cursor/mcp.json` (`mcpServers`).
- **Grok Build CLI**: `grok mcp add agent-archive -- <aa> mcp` or `~/.grok/config.toml`.
- **OpenCode**: `~/.config/opencode/opencode.json` or `opencode.jsonc`;
  OpenCode 2 uses `mcp.servers.agent-archive`, OpenCode 1 uses `mcp.agent-archive`.
- **Kimi Code**: `~/.kimi-code/mcp.json` (`mcpServers`).
- **Gemini CLI**: `~/.gemini/settings.json` (`mcpServers`).
- **GitHub Copilot CLI**: `copilot mcp add agent-archive -- <aa> mcp` or
  `~/.copilot/mcp-config.json`.

Generic stdio snippet:

```json
{
  "mcpServers": {
    "agent-archive": {
      "command": "/absolute/path/to/aa",
      "args": ["mcp"]
    }
  }
}
```

Back up any file before editing it; preserve existing servers and JSONC
comments. Restart or reload the client after changing its configuration.

## 5. Verify

In the client, check the MCP server list and call:

- `list_agents` — confirm supported agents and session counts;
- `search_sessions` — search for a recent prompt or project.

If indexing is stale, call `refresh_index`. Use `get_session` to read a hit.

## 6. Update, disconnect, uninstall

- Update the desktop app through its in-app updater or package manager:
  `winget upgrade OPBR.AgentArchive`, `scoop update agent-archive`,
  `brew upgrade --cask agent-archive`.
- Disconnect MCP with the app's **Disconnect** button or remove the
  `agent-archive` entry from the client config.
- Uninstall:
  - Windows: `winget uninstall --id OPBR.AgentArchive` or
    `scoop uninstall agent-archive`
  - macOS: `brew uninstall --cask agent-archive` (add `--zap` to remove app
    data, `brew untap opbr/tap` to remove the tap)
  - Linux: remove the package/AppImage and `~/.local/bin/aa` if installed
- Source agent logs are never touched. App data lives under
  `dev.agentarchive.app` in the platform app-data directory.

## Privacy

Agent Archive reads local source logs read-only, stores an index in its own
data directory and never uploads sessions. A connected agent may send MCP tool
results to its own model provider, like any file it reads; warn the user about
this before connecting.
