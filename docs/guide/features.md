---
title: Features
description: Timeline, full-text search, conversation view, Markdown export, in-app updates, bilingual UI and the local SQLite FTS5 cache.
---

# Features

## One timeline for every agent

Every session from every supported agent appears in one
list, grouped by project working directory and sorted by recency. Each session
carries an agent badge, so a mixed history stays readable.

![Session history with a project list, agent filters and a conversation](../assets/screenshot.png)

Sessions that do not expose a working directory are grouped under a neutral
"unknown project" heading rather than being dropped.

The sidebar can be collapsed with the panel button at the start of the session
toolbar and expanded again from the same button. The choice is saved locally
(`aa.sidebarCollapsed`).

## Full-text search

Search runs across:

- user prompts and assistant replies,
- thinking blocks,
- tool names and tool inputs,
- and the session title.

Select a highlighted result to jump to the matching message.

![Checkout search results across Claude Code, Codex and Gemini CLI](../assets/search.png)

::: details Watch the demo · From Insights to split view
The demo uses sample data and unsent drafts.

![Open a session from Insights, search for checkout and open Claude Code and Codex side by side](../assets/demo.gif)
:::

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
while the full detail remains one click away. Markdown tables keep comfortable
column widths: long cells wrap at a reasonable width, short columns are not
compressed, and wide tables scroll horizontally inside the message instead of
squeezing every column.

The **Conversation only** toggle in the session toolbar hides tool calls and
tool results so only user prompts, assistant replies, thinking blocks and
system notes remain. Assistant messages that mix text with a tool call keep
their text but omit the tool label and tool card. The setting is saved in the
local browser storage (`aa.hideToolCalls`). It is a view-only filter: it does
not change search results, sidebar counts, exports or the `includeTools`
option. If a search jump targets a tool message hidden by the filter, the
filter turns off automatically and scrolls to the match.

The **Hide thinking** toggle sits next to it and is saved separately in local
storage (`aa.hideThinking`). It hides AI thinking blocks from messages and
removes thinking-only messages entirely instead of leaving an empty bubble;
messages that also have text, images or a visible tool card keep that content.
Both toggles can be combined. The status line reports hidden tool records and
thinking records separately; when the active filters hide every message, the
empty state offers **Show all messages**, which turns both filters off.
Searching still indexes thinking text and tool content, and jumping to a
hidden target turns off the filters that hide it.

### Images in logs

Images embedded directly in a log (PNG, JPEG, GIF or WebP base64 data in
common Anthropic, OpenAI, Gemini, OpenCode, WorkBuddy and generic content
blocks) render as thumbnails inside the message or tool card. Click a thumbnail
to open a larger preview; close it with the button, the backdrop or `Esc`.
Images are limited to 4 MiB each, 8 per message and 16 MiB per session;
anything over a limit shows a placeholder instead.

Only embedded image data is displayed. Remote URLs, local paths, SVG, unknown
formats, oversized images and images beyond the budgets show an inert
"not loaded" placeholder. The app does not read local image files and does not
fetch remote images. Markdown image syntax in message bodies is shown as an
inert alt-text placeholder, not loaded. Coverage depends on the log format and
version, so not every agent can recover historical images. Exports stay
plain text and never embed image data.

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
that empty state. The scan status notice at the top of the session area has a
close button; dismissing it hides the current scan status until the next scan
starts.

## Session backups

Session backups keep a complete copy of selected sessions inside the app's data
directory so they stay available after an agent cleans up its source logs.
Source logs remain read-only.

- **Manual:** open **•••** in the history viewer to back up a session, update its backup or delete it.
  To back up existing history, open **Settings → Session backups** in the lower left and choose **Back up all sessions**.
- **Automatic (off by default):** when enabled, sessions created or updated
  after enabling are copied during scan. Existing history is only copied when
  you choose **Back up all sessions**.
- **Limit:** automatic backups pause at the configured limit (default 2 GB;
  choose 512 MB–10 GB or No limit). Manual saves may exceed it after
  confirmation. The dialog shows backup count, source text size and actual
  stored size; files over 50 MB or with no conversation are not included.
- **Backup-only sessions:** when a source log disappears, its backup source
  stays in the timeline and search. Terminal resume is disabled because the
  source is gone; viewing, searching and Markdown export still work. When a
  DSH session moves to a newer generation or Grok Build switches transcript
  files, an old backup is hidden while the new live source exists.
- **Storage:** backups live in `snapshots.db` next to the cache in the app
  data directory. They are unencrypted local copies of your logs and can be
  deleted individually or all at once. They are never uploaded. Source size
  counts only saved session text, not full SQLite databases or files with no
  conversation. The CLI and local MCP server also read backup-only sessions;
  creating backups stays in the desktop app.

## Source files

After a scan, **View sources** opens a local list of discovered source files.
The summary separates keepable log files, files that were not included and
physical SQLite database files. Files that were not included are shown first
with their path, size and a plain-language reason: **No conversation found**,
**Over 50 MB**, **Could not read** or **Parse failed**. Database entries show
their path, session count and physical size; backups keep each session's
content, not the whole database file. Indexed file sources are grouped by agent
and collapsed by default. Copying a path uses only the local clipboard; no
conversation text is shown, and paths and file metadata are never uploaded.

## In-app terminal

Sessions with a terminal resume command can be continued without leaving the
desktop app. **Continue in app** opens a docked terminal panel at the session's
working directory and runs the same resume command used by the system-terminal
action. The panel can be resized, maximized, minimized while the agent keeps
running, or opened in a system terminal as a fallback.

The panel launches only allow-listed agent resume commands; it is not a general
shell. Enter a running agent to keep using the terminal, and close the panel
with confirmation if the agent is still running. Terminal output is shown
in memory only and is not stored in the cache, backups or exports. The
terminal font defaults to 14px; `Ctrl/Cmd` with `+`, `-`, or `0` adjusts or
resets it. Chinese, Japanese and Korean IME preedit/candidate placement follows
the visible input caret in Ink-style TUIs. Text paste uses bracketed paste;
when the clipboard contains an image, the panel shows a local thumbnail
preview and sends the agent's image-paste shortcut (for Claude Code on Windows,
`Alt+V` is also supported). For backup-only sessions, terminal resume remains
disabled because the source log is gone.

## In-app updates (v0.1.1+)

Starting with v0.1.1, the desktop app can check for a newer version. v0.1.1
reads its manifest from GitHub Releases; builds after it use a Cloudflare mirror
first and GitHub as fallback. v0.2.0 and later check the
manifest once, silently, at every launch and keep the manual **Check for
updates** action. A dot on **Settings** indicates an available update. Open
**Settings** to see both versions and the **Update** button. The dialog shows both versions, version-specific release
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
