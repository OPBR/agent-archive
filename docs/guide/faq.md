---
title: FAQ
description: Common questions about empty state, missing sessions, file limits, unsigned installers, updates and data removal.
---

# FAQ

## Why is the app empty on first launch?

Agent Archive ships no sample conversations. On desktop, the first launch scans
your local agent logs automatically; if none are found yet, the empty state
explains how to start a conversation in a supported agent and click **Rescan**.
The browser demo cannot read local files, so it always shows the empty state.

## The app found no sessions

- Confirm the relevant agent has been used on this machine and that its log
  directory exists. Paths are listed in [Supported agents](/guide/agents).
- The app reads JSONL transcripts, Gemini chat JSON/JSONL files, DeepSeek
  Harness generations (including compressed zstd logs) and read-only SQLite
  databases for OpenCode and GitHub Copilot CLI. Cursor's `state.vscdb` is not
  opened.
- Files larger than 50 MB are skipped.
- In the browser demo (`pnpm dev`) local files are not accessible by design.
  Use the desktop build (`pnpm tauri:dev` or an installed release).
- Try the CLI with `pnpm cli scan --json`; its `filesSeen` and `errors` fields
  make discovery problems easier to see.

## Where is my data stored?

The index is a single SQLite file in the app data directory:
`agent-archive.db`. Per-platform paths and deletion instructions are in
[Privacy and data](/guide/privacy#what-is-stored).

## An agent cleaned up my old logs. Can I keep the history?

Yes, if you kept local copies first. Open **Local snapshots** in the sidebar and
choose **Keep a local copy** for a session or **Save all sessions** for existing
history. Automatic snapshots are off by default and copy sessions created or
updated after you enable them. Snapshot-only sessions remain in the timeline and
search and can still be exported, but terminal resume is disabled because the
source log is gone. Snapshots are stored locally in `snapshots.db`; automatic
snapshots stop at the configured limit (default 2 GB, adjustable or unlimited).

## Does Agent Archive upload anything?

No. Agent Archive does not upload sessions, logs, prompts or usage data, and
there is no telemetry or account system. v0.1.0 makes no network requests.
Starting with v0.1.1, the app contacts an update host only to check for or
install updates: v0.1.1 reads the manifest from GitHub; later builds use the
Cloudflare mirror with GitHub fallback. Starting with v0.2.0, the desktop app requests the manifest once, silently, at
every launch and when you choose **Check for updates** or install. The request
contains no session data or persistent ID. See [Privacy and data](/guide/privacy)
and [Updating Agent Archive](/guide/updates).

## How do I update Agent Archive?

If you are on v0.1.0, there is no built-in updater: download the latest
installer from the [download page](/download) or
[GitHub Releases](https://github.com/OPBR/agent-archive/releases) and install
it over your current version.

Starting with v0.1.1, choose **Check for updates** in the sidebar, review the
release notes, then download and restart. v0.2.0 and later also check once
silently at launch and show a sidebar hint when a newer version exists, but
installing still requires your confirmation. The app does not poll on a timer
and does not download automatically. The Cloudflare mirror is the preferred
download path where available, with GitHub as fallback. Linux `.deb`/`.rpm`
users should update with their package manager or download the new package
manually. See [Updating Agent Archive](/guide/updates).

## What happens when I close the window?

When the system tray is available, closing the main window hides it to the
tray and the app keeps running. Left-click the tray icon to restore the
window, or use the tray menu to show it or quit the app. Launching Agent
Archive again focuses the existing window instead of starting a second copy.
If the tray cannot be created (for example on a Linux desktop without an
AppIndicator host), closing the window exits as before. See
[Features](/guide/features#tray-and-window-behavior).

## Why does the Windows title bar look different?

On Windows the app draws its own title bar so it follows the app's light and
dark themes instead of the system title bar. It still supports dragging the
window, double-click to maximize, maximize/restore and close-to-tray. macOS
and Linux keep the native title bar.

## Where do exports go?

On desktop, choose **Export** and pick a destination folder in the system
folder picker. The app writes one Markdown file per session plus `index.md` to
that folder. Cancelling the picker writes nothing. Existing files with the
same name are never silently overwritten by a batch: colliding session names get a
numeric suffix and the index links to the actual filenames.

## Why do some images not display?

Only image data embedded directly in a log is displayed, and only for PNG,
JPEG, GIF and WebP. Remote links, local file paths, SVG, oversized images and
images beyond the per-image, per-message or per-session limits show an inert
"not loaded" placeholder. The app does not read local images or fetch remote
images, and not every agent log format or version stores image bytes. See
[Features](/guide/features#images-in-logs).

## What do the viewer filter toggles do?

**Conversation only** hides tool calls, tool results and tool-only turns in the
viewer so only prompts, replies, thinking blocks and system notes remain.
**Hide thinking** is a separate toggle that hides AI thinking blocks and
removes thinking-only messages entirely without leaving an empty bubble. Both
are saved locally, can be combined, and do not change search, sidebar counts or
exports. A search jump to a message hidden by active filters turns the
relevant filters off automatically.

## Does it modify my logs?

No. Discovery and parsing are read-only. The app does not delete, rewrite or
"repair" a source file.

## Why are many session titles in English?

Titles come from the agent, not from Agent Archive. Most tools store an
AI-generated session title in their log; when that is missing, the app falls
back to the first user prompt. The project group is the basename of the
working directory. Titles are deliberately not translated: search, copy and
export should match the original record. Interface labels stay fully bilingual.
A missing project name is displayed as a translated "Unknown project" rather
than leaving an English sentinel in the UI.

## Why does Windows/macOS warn about the installer?

Current builds are unsigned, so SmartScreen and Gatekeeper do not recognize the
publisher yet. The warning is expected. Signing and notarization are planned;
see [Releasing](https://github.com/OPBR/agent-archive/blob/main/docs/RELEASING.md).

On macOS, unsigned apps downloaded from the internet also carry a quarantine
flag, which can make Gatekeeper report **“Agent Archive” is damaged and can’t be
opened** instead of offering **Open Anyway**. This is a quarantine/signing
warning, not a corrupted download. Move the app to `/Applications`, run the
command below, and open it again:

```bash
xattr -dr com.apple.quarantine "/Applications/Agent Archive.app"
```

Only clear the flag for the app you downloaded from the official release links.

## Is Cursor's state.vscdb supported?

Not currently. Cursor's JSONL transcripts are read, but reading the live
database safely requires a copy-on-read approach and a stable schema. It is
considered but not scheduled; see the [roadmap](/guide/roadmap).

## Why is one log file missing?

It is probably larger than the 50 MB per-file cap, or it yielded no messages.
Both are handled as skips rather than errors.

## How do I report a bug or a security issue?

- Bugs and feature requests: [GitHub Issues](https://github.com/OPBR/agent-archive/issues)
- Security: [private vulnerability reporting](https://github.com/OPBR/agent-archive/security/advisories/new)

Use synthetic fixtures in reports. Never attach a real session, token or
personal path.
