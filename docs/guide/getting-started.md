---
title: Getting started
description: Install or update Agent Archive, run your first local scan, and understand the empty state.
---

# Getting started

Agent Archive is a desktop app for searching and exporting the conversation
logs that your coding agents keep on your machine.

## Install a release

The fastest paths are package managers:

```powershell
winget install --id OPBR.AgentArchive -e
```

```powershell
scoop bucket add opbr https://github.com/OPBR/scoop-bucket
scoop install agent-archive
```

```bash
brew install --cask opbr/tap/agent-archive
```

The Homebrew cask clears the quarantine flag for this app on install, so the
"damaged and can't be opened" warning should not appear for Homebrew installs.
Direct `.dmg` downloads still need the `xattr` workaround in the warning below.

You can also let a coding agent handle installation and local MCP configuration
with the [Agent installation skill](/guide/skill). For direct downloads, use the
[download page](/download); it links to the Cloudflare mirror and GitHub
Releases and lists the exact files for each platform.

| Platform | Packages |
|---|---|
| Windows x64 | NSIS `.exe` installer, `.msi` |
| macOS Apple Silicon | `.dmg` |
| macOS Intel | `.dmg` |
| Linux x64 / arm64 | `.AppImage`, `.deb`, `.rpm` |

::: warning Unsigned builds
Current builds are not code-signed. Windows SmartScreen and macOS Gatekeeper
will warn on first launch. This is expected until signing is configured.

- **Windows:** choose **More info → Run anyway**.
- **macOS:** if prompted, right-click the app and choose **Open**, or use
  **System Settings → Privacy & Security → Open Anyway**. If macOS instead says
  **“Agent Archive” is damaged and can’t be opened**, move the app to
  `/Applications` and clear its quarantine flag, then open it again:

  ```bash
  xattr -dr com.apple.quarantine "/Applications/Agent Archive.app"
  ```

  Only run this for the app you downloaded from the official release links.
:::

## Updating

v0.1.0 has no built-in updater. If you are on v0.1.0, download v0.1.1 from the
[download page](/download) or
[GitHub Releases](https://github.com/OPBR/agent-archive/releases) and install
it over the current version. Your local database is kept.

From v0.1.1 onward, choose **Check for updates** in the sidebar, review the
release notes, then download and restart. v0.2.0 and later also check once silently at launch and show a sidebar hint when a newer
version exists; the app never polls on a timer and installing still requires
your confirmation. See [Updating Agent Archive](/guide/updates) for platform
support and privacy details.

## Uninstall

Source agent logs are never touched. Removing the app may leave the local
index/cache under the app data directory.

- **macOS (Homebrew):**

  ```bash
  brew uninstall --cask agent-archive
  # optional: remove app data/caches too
  brew uninstall --cask --zap agent-archive
  # optional: remove the tap
  brew untap opbr/tap
  ```

- **Windows (winget):** `winget uninstall --id OPBR.AgentArchive`
- **Windows (Scoop):** `scoop uninstall agent-archive`; optionally
  `scoop bucket rm opbr`
- **Windows installer:** uninstall **Agent Archive** from Settings → Apps
- **Linux:** remove the `.deb`/`.rpm` package or delete the AppImage; remove
  `~/.local/bin/aa` / `~/.local/bin/agent-archive.AppImage` if installed by the
  skill script.

App data locations if you want to delete the local index manually:

- macOS: `~/Library/Application Support/dev.agentarchive.app`,
  `~/Library/Caches/dev.agentarchive.app`
- Windows: `%APPDATA%\dev.agentarchive.app`,
  `%LOCALAPPDATA%\dev.agentarchive.app`
- Linux: `~/.local/share/dev.agentarchive.app`

## First launch

On a new desktop profile, the **User guide** opens while the local scan runs.
Skip it or choose a topic to try a feature. To revisit the guide, select
**User guide** above the sidebar search box. **Insights** beside it lets you
filter local activity by date, agent and project, open the matching sessions
and review a year of activity.

1. Open Agent Archive. The first launch scans your local agent logs
   automatically (read-only).
2. If no logs exist yet, the app shows an empty state; start a conversation in
   a supported agent and choose **Rescan**. The status line reports how many
   sessions were found.
3. Pick a project or session from the timeline, then search with `/` or open
   the conversation view.
4. Closing the window hides the app to the system tray when the tray is
   available; use the tray menu to restore or quit. On Windows, the custom
   title bar follows the app's light and dark themes.

The app only reads allow-listed agent logs: JSONL transcripts, Gemini chat
files, DeepSeek Harness generations and read-only OpenCode/Copilot SQLite
databases. If a log yields no messages, it is skipped instead of being treated
as an error. The full privacy model is in [Privacy and data](/guide/privacy).

## Run from source

Requirements:

- Node.js 22.12+ and pnpm 12+
- Rust stable and the
  [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) for the
  desktop app

```bash
pnpm install

# Browser demo: offline UI preview, no local files are read
pnpm dev

# Desktop app: reads your real local logs, read-only
pnpm tauri:dev
```

Build installers locally with `pnpm tauri:build`. The output lands under
`src-tauri/target/release/bundle/`.

## Next steps

- [Features](/guide/features) — what each screen does
- [Supported agents](/guide/agents) — supported paths and limitations
- [Privacy and data](/guide/privacy) — what is read, stored and never sent
- [FAQ](/guide/faq) — no sessions found, unsigned warnings, file limits
