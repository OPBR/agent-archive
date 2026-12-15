---
title: Features
description: Timeline, full-text search, conversation view, Markdown export, in-app updates, bilingual UI and the local SQLite FTS5 cache.
---

# Features

## One timeline for every agent

Every session from every supported agent appears in one
list, grouped by project working directory and sorted by recency. Each session
carries an agent badge, so a mixed history stays readable.

Sessions that do not expose a working directory are grouped under a neutral
"unknown project" heading rather than being dropped.

## Full-text search

Search runs across:

- user prompts and assistant replies,
- thinking blocks,
- tool names and tool inputs,
- and the session title.

Results highlight matching terms and jump directly to the message. The same
ranking code powers the CLI and the desktop app.

On the desktop, a message-level FTS5 index lives in a local, disposable SQLite
cache. Startup renders cached summaries immediately and re-parses only sources
whose change stamp or parser version changed. Full conversations load when you
select them, and long conversations render progressively. Searches are
debounced and run in the backend using token/prefix matching (see
[Architecture](/ARCHITECTURE#search-semantics)). While a background index is
still building, results can be incomplete and the app says so.

## Conversation view

Sessions render as sanitized Markdown with syntax-highlighted code. Tool calls
and thinking blocks collapse by default, so the conversation stays readable
while the full detail remains one click away.

Keyboard shortcuts:

| Key | Action |
|---|---|
| `/` | Focus search |
| `j` / `k` | Move down / up the session list |
| `e` | Export the selected session |
| `Esc` | Clear search or close the current view |

## Markdown export

Export a single session or the whole archive from the app. On desktop, choose
a destination folder in the system picker and the app writes the files there
through the Rust backend; cancelling the picker writes nothing. Export is
available in the desktop app; the browser demo has no local sessions to
export. Every export produces one Markdown file per session plus an
`index.md`, with an option to include or omit tool
calls. Sessions that share a title and date get unique numeric suffixes so
files are never overwritten, and `index.md` links always point at the matching
filename.

```bash
pnpm cli export --out ./exports --include-tools
```

Exports are plain files: review them before sharing, because agent logs can
contain secrets or private code.

## Bilingual interface

The app ships with complete English and Simplified Chinese interfaces. The
choice is persisted, and the TypeScript dictionary type fails the build if a
key is missing from either language.

## Local scans and empty state

Agent Archive ships no sample conversations. Desktop scans run automatically
at launch and on **Rescan**, showing only sessions found in local agent logs.
When no logs exist yet, the app shows an empty state with guidance instead of
placeholder data. The browser demo cannot read local files and always shows
that empty state.

## In-app updates (v0.1.1+)

Starting with v0.1.1, the desktop app can check for a newer version. v0.1.1
reads its manifest from GitHub Releases; builds after it use a Cloudflare mirror
first and GitHub as fallback. v0.2.0 and later check the
manifest once, silently, at every launch and keep the manual **Check for
updates** action. The sidebar always shows the current version; when a newer
version exists, it shows a card with the current and latest versions and an
**Update** button. The dialog shows both versions, version-specific release
notes in the active UI language and progress, and installing still requires
**Download and install**. Update
packages are signed and verified before installation. The app does not poll
on a timer, never downloads without consent, and the browser demo and CLI
never check for updates. Linux `deb`/`rpm` packages are updated through the
package manager or manually.

See [Updating Agent Archive](/guide/updates).

## Tray and window behavior

On desktop, closing the main window hides it to the system tray when the tray
is available. The tray icon restores the window on left click; its menu offers
**Show window** and **Quit** in the app language, and **Quit** exits the
process. Launching the app again focuses the existing window instead of
opening a second copy. On macOS, reopening the app restores the hidden window.
If the tray cannot be created (for example a Linux desktop without an
AppIndicator host), closing the window exits as before.

On Windows, the app draws its own title bar so the window controls match the
light and dark themes. It supports dragging, double-click maximize, maximize
and restore, and close-to-tray. macOS and Linux keep their native title bars
and controls.

## Command line

The CLI shares the parsers, search and export code with the app and never
needs Tauri or a browser. See [Command line](/guide/cli).
