# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.7.3] - 2026-12-31

### Added

- Chat with Gemini CLI, OpenCode, Kimi Code, GitHub Copilot CLI and Grok Build CLI through ACP v1, with an explicit CLI terminal mode when the installed CLI lacks chat support.
- A collapsible chat work log groups thinking and tool calls with elapsed time, inputs, outputs and diffs. Failed tools expand automatically and command output streams live.
- Chat panes show real model names, token usage, context usage and estimated cost, and include a branch picker for local and remote branches with manual remote refresh.
- The chat composer completes `@` project file mentions and slash commands, and replies provide copy buttons for code blocks.

### Changed

- Workspace tabs, pane creation and the in-app context menu are unified; the new-task menu offers Chat and CLI terminal modes for ACP agents.
- History moves **Resume in workspace** into the toolbar, shows **Read-only** beside the source path and moves **Compare in split** into the options menu. Clean scan summaries dismiss automatically while summaries with skipped source files remain until closed.

### Fixed

- Git branch switching and remote refresh refuse protected agent data directories and repository-local helper programs, and give remote branches with duplicate names distinct local names.
- ACP permission prompts fall back to recorded tool details when a request omits them, non-error stop reasons keep the session open, and resumed sessions retain available slash commands.
- The scan summary close button aligns with its row.

## [0.7.2] - 2026-12-30

### Added

- Choose a Claude Code permission mode, model and reasoning effort for each chat pane. The composer shows the project and current Git branch when available.

### Fixed

- Open Agent Archive through Explorer after Windows MSI installation and updates so the workspace terminal can follow user-created directory junctions used by pnpm.

## [0.7.1] - 2026-12-30

### Fixed

- The collapsed sidebar now shows only the theme icon. Expand it to see the theme label.

### Changed

- The empty workspace shows the Agent Archive logo and a GitHub Star link below the task buttons.
- Both READMEs show the demo GIF inline again. The documentation and social preview use the updated branding.

## [0.7.0] - 2026-12-29

### Added

- Chat with Claude Code and Codex using installed CLIs. Paste images inline and review supported approval requests.
- Mix chat and terminal panes. Drag tabs to reorder or split them, and resume recent project sessions without duplicate tabs.

### Changed

- Workspace, history and Insights share navigation and keep open panes and drafts when switching views.
- Settings now groups updates, agent connections, session backups and About.
- New graphite icon and softer light and dark themes.

## [0.6.0] - 2026-12-25

### Added

- **Insights** filters local activity by date, agent and project. Select a
  bar to open matching sessions at the last relevant user message.
- **Year in review** shows activity, streaks and coding assistants, with
  three PNG card designs generated locally without project names or chat text.
- A bilingual first-run guide is always available above sidebar search.

### Changed

- The disposable search cache rebuilds on first launch to index user message
  timestamps. Original logs and local snapshots are unchanged.

## [0.5.0] - 2026-12-24

### Added

- **In-app resume terminal.** Supported sessions can be continued in a docked
  terminal panel inside the desktop app. The panel runs the same structured
  resume command at the session's working directory, supports resize,
  maximize, minimize-while-running, restart, copy command and system-terminal
  fallback, and refreshes the archive after the agent exits. It is limited to
  allow-listed agent resume commands rather than a general shell, and terminal
  output is not stored in the archive or uploaded. Resize updates are
  debounced/deduplicated, the default font is 14px with persisted zoom
  shortcuts, and IME preedit/candidate placement follows the visible TUI caret
  in Ink-style TUIs. Clipboard images are forwarded through the agent's
  image-paste shortcut. Windows stops terminate the launched agent process
  tree, and the terminal panel is loaded on demand so the main bundle stays
  small.

## [0.4.0] - 2026-12-23

### Added

- **Local snapshots.** Opt-in complete local copies of sessions are stored in a
  separate `snapshots.db` in the app data directory, so sessions remain
  viewable, searchable and exportable after an agent removes its source logs.
  Automatic snapshots are off by default, apply to sessions created or updated
  after enabling, and pause at a configurable limit (default 2 GB; 512 MB–10 GB
  or no limit). The Local snapshots dialog shows snapshot count, source text
  size and actual stored size, supports manual keep/update/delete and save-all
  with confirmation above the limit, and shows a one-time first-scan prompt.
  Snapshot-only sessions disable terminal resume because the source log is
  gone. Source logs remain read-only. Live source reads never fall back to
  snapshots, oversized snapshot content is skipped without replacing an
  existing copy, and superseded DSH/Grok snapshot generations are hidden while
  a live source in the same family exists.
- **Source diagnostics.** The scan notice and Local snapshots dialog link to a
  local Source files dialog. It separates keepable log files, files that were
  not included (with path, size and reason: no conversation found, over 50 MB,
  unreadable or parse failed) and physical SQLite database files. Database
  entries show path, session count and size, with a note that snapshots keep
  session content rather than the whole database file. Indexed file sources are
  grouped by agent and collapsed. Only paths and metadata are shown; nothing is
  uploaded.
- **CLI and MCP snapshot reads.** The CLI and local MCP server read snapshot-only
  sessions from the same `snapshots.db` (or `AGENT_ARCHIVE_SNAPSHOTS`),
  preserving original source keys and session IDs when a live source is absent.

## [0.3.3] - 2026-12-22

### Fixed

- **Vietnamese and Latin diacritic search.** Desktop FTS5, CLI and MCP
  search now fold Latin diacritics and Vietnamese `đ/Đ` consistently, so
  queries such as `quyet dinh` match `quyết định` on every path.
- **Accents in search snippets.** Snippets are built from the original
  display text and keep `quyết`, `định`, `Đà` and other accented characters
  instead of showing folded text.

### Changed

- The local SQLite cache now stores a folded search column next to the
  display text. `DB_SCHEMA_VERSION` and `PARSER_VERSION` were bumped so the
  disposable cache rebuilds automatically; source logs and settings are
  untouched.

## [0.3.2] - 2026-12-19

### Added

- **About dialog and GitHub Star prompt.** A new **About** entry in the sidebar
  footer opens an About Agent Archive dialog with the current version,
  documentation and feedback links, plus a dismissible GitHub Star prompt.
  Dismissing the prompt is remembered locally (`aa.aboutStarDismissed`). The
  dialog is available in English and Simplified Chinese, closes with Escape or
  the backdrop, and makes no network requests unless the user opens a link.

## [0.3.1] - 2026-12-18

### Added

- **Package manager installation.** Windows builds can be installed with
  `winget install OPBR.AgentArchive` or Scoop, and macOS builds with
  `brew install --cask opbr/tap/agent-archive`. A dedicated workflow updates
  the Scoop bucket, Homebrew tap and winget manifest on each published release.
- **Extra release assets.** Windows portable zip
  (`agent-archive-<version>-windows-x64-portable.zip`), standalone `aa` CLI
  binaries for every supported platform and `SHA256SUMS.txt`.
- **Agent installation skill.** `skills/agent-archive/SKILL.md` and helper
  install scripts guide coding agents through installing Agent Archive and
  connecting the local read-only MCP server. The skill is served at
  `/skills/agent-archive/SKILL.md` and documented at `/guide/skill`.
- **LLM and search discovery.** Generated `/llms.txt`, `/llms-full.txt` and
  `/llms-zh.txt`, explicit `robots.txt`, JSON-LD structured data, per-page
  canonical URLs, hreflang links, Open Graph metadata and missing page
  descriptions.
- **Release-gated docs deployment.** Vercel production docs deploy from the
  release workflow via a Deploy Hook after a GitHub Release is published, while
  pull-request previews continue automatically.

### Changed

- Home, download and README pages now lead with package-manager commands and
  link to the agent skill and LLM-friendly documentation.

## [0.3.0] - 2026-12-18

### Added

- **Grok Build support.** Cursor sessions remain supported under the new
  unified **Grok Build** filter, and Grok Build CLI sessions under
  `~/.grok/sessions` (or `$GROK_HOME/sessions`) are now parsed, including
  `updates.jsonl`, `summary.json` metadata and `chat_history.jsonl` fallback.
- **Resume in the system terminal.** Supported sessions can be reopened in the
  system terminal at their working directory, with a safe copied-command
  fallback. Windows uses PowerShell-compatible commands, and macOS/Linux launch
  their native terminals.
- **Local read-only MCP server (`aa mcp`).** A stdio MCP server exposes
  `search_sessions`, `get_session`, `list_recent_sessions`, `list_projects`,
  `list_agents` and `refresh_index` over local logs, with bounded output and no
  network listener.
- **One-click MCP client setup.** The desktop app copies the bundled `aa`
  executable to a stable per-user path, then connects or disconnects
  `agent-archive` in Claude Code, Codex, Grok Build desktop/CLI, OpenCode, Kimi
  Code, Gemini CLI and GitHub Copilot CLI. Writes are confirmed, backed up to
  `.bak` and applied atomically; JSONC configs preserve comments and formatting.
  Manual snippets remain available as fallback.
- **Standalone `aa` executable.** The TypeScript CLI is bundled with Node SEA
  and shipped as a Tauri sidecar; CI builds it before Rust checks.
- **CLI and MCP source coverage.** The CLI/MCP discovery path now reads
  OpenCode and GitHub Copilot CLI SQLite databases and DeepSeek Harness
  JSONL/Zstandard sessions.
- **MCP guide and ADR 0005** covering tools, client configuration, privacy
  boundaries and the read-only design.

### Fixed

- Gemini CLI and GitHub Copilot CLI session metadata now preserve real session
  ids and available working directories so terminal resume uses the correct
  command.
- Long conversation titles in the toolbar are truncated with an ellipsis and
  show the full title on hover instead of wrapping and stretching the toolbar.
- MCP configuration snippets are readable in the light theme.
- Faster conversation search role filtering and accurate MCP result totals and
  truncation reporting.
- The stable `aa` sidecar and config writes are safer on Windows when a target
  file is in use.

### Changed

- `PARSER_VERSION` and the cache schema were bumped for the Grok Build,
  Gemini and Copilot parser updates; caches rebuild in the background.
- One-click MCP setup is only enabled for clients detected on the machine
  (CLI clients must be on `PATH`; Grok Build desktop uses its data directory).

## [0.2.5] - 2026-12-16

### Added

- Improved Markdown table layout: tables render in a focusable horizontal
  scroll container with readable cell widths, wrapped long cells, header
  styling, alignment classes and subtle row striping instead of squeezing all
  columns into the message width. Sanitization and inert image handling are
  unchanged.
- Widened the centered conversation and search-result area from `820px` to
  `1040px` for wider tables and code blocks.

- A toolbar button to collapse and expand the sidebar, with the preference
  saved locally under `aa.sidebarCollapsed`. A close button on the scan status
  notice dismisses the current scan progress/result until the next scan starts.
- The Windows title bar now starts dragging explicitly through
  `startDragging()` on primary mousedown, disables native drag on the logo and
  throttles maximize-state syncs while the window is resized.

- A **Prune old R2 mirror releases** workflow and
  `scripts/prune-mirror.mjs` maintenance script. The mirror release workflow
  now runs it automatically after each successful manifest update with
  `--keep 4 --execute`, retaining the newest four semver release tags plus the
  live `latest.json` version; the separate manual workflow remains
  dry-run-by-default for ad-hoc cleanup. Only old
  `agent-archive/releases/<old-tag>/` objects are deleted, leaving the
  manifest, stable aliases and other projects in the shared bucket untouched.

## [0.2.4] - 2026-12-16

### Added

- A persisted **Hide thinking** / **隐藏思考** viewer toggle
  (`aa.hideThinking`) independent of **Conversation only**. It hides AI
  thinking blocks and removes thinking-only messages entirely so no blank
  bubbles remain; messages with text, images or a visible tool card keep that
  content. The status line reports hidden tool and thinking records
  separately, the shared empty state clears both filters, and a search jump to
  a hidden target turns off the filters hiding it. Search, sidebar counts,
  exports and `includeTools` are unchanged.

## [0.2.3] - 2026-12-16

### Added

- Embedded images in agent logs (base64 PNG/JPEG/GIF/WebP in common
  Anthropic, OpenAI, Gemini, OpenCode, WorkBuddy and generic content blocks)
  now render as thumbnails in messages and tool cards, with a native preview
  dialog. Remote URLs, local paths, SVG, malformed and oversized images show
  inert localized placeholders; the app never reads local image paths or
  fetches remote images. Budgets are 4 MiB per image, 8 images per message and
  16 MiB per session. Markdown image syntax renders as an inert alt
  placeholder, and image data stays out of summaries, search, the SQLite
  cache and exports. Message parsing defaults to `media: 'none'`; only
  display loads embedded images, so startup scans stay lean.
- A persisted **Conversation only** / **只看对话** viewer filter
  (`aa.hideToolCalls`) that hides tool results and tool-only turns while
  keeping prompts, replies, thinking blocks, system notes and image-only
  messages. It is view-only: search, sidebar counts, exports and
  `includeTools` are unchanged. A search jump to a hidden tool hit turns the
  filter off automatically and scrolls to the target.

### Fixed

- Update checks now show version-specific release notes from the release's
  `docs/releases/vX.Y.Z.md` pages instead of shared generic workflow text.
  `latest.json` carries both languages in `notes_i18n`, and the update dialog
  renders the notes in the active UI language (English or Chinese) using
  sanitized Markdown; switching the language switches the notes immediately.
- Release automation now fills the GitHub Release body and the updater manifest
  from the versioned release-notes files, so each release has its own content.

### Changed

- macOS install, FAQ and update docs explain the **“Agent Archive” is damaged
  and can’t be opened** quarantine message and document
  `xattr -dr com.apple.quarantine "/Applications/Agent Archive.app"` as the
  workaround for unsigned builds.

## [0.2.2] - 2026-12-15

### Removed

- Built-in sample data (`src/sample/`), the sample/real mode switch, sample
  badges and notices, and the sidebar **Load sample data** / **Back to real
  data** links. The browser demo no longer bundles demo conversations.

### Changed

- The desktop app with no local agent logs, and the browser demo, now show the
  empty state and guidance instead of sample sessions. Only sessions
  discovered in local agent logs are listed.
- Export is desktop-only: the browser demo has no sessions to export, and the
  browser download fallback was removed.

## [0.2.1] - 2026-12-15

### Fixed

- **Export all** now exports every session in the active data set even when an
  agent filter chip is selected, and reports the number of sessions actually
  written. Unreadable sessions are counted as skipped instead of inflating the
  success total.
- Batch export no longer updates the loaded-session cache for every file or
  pushes progress through top-level app state, so exporting hundreds of
  sessions no longer re-renders the conversation list and flickers.
- Export success notices auto-dismiss after eight seconds and both success and
  error notices have a close button.

### Changed

- The Gemini filter chip uses the Gemini sparkle brand mark instead of the
  Gemini CLI terminal-window glyph, matching the symbol users recognise.

## [0.2.0] - 2026-12-15

### Added

- Summary-first SQLite cache (`source_state`, `session_cache`, `messages`,
  `messages_fts`) with change stamps, batched writes, pruning and a
  disposable schema version. Startup paints cached summaries before scanning.
- Message-level FTS5 search with token/prefix matching, CJK and camelCase
  splitting, title hits and Rust-rendered safe snippets.
- Background parser worker pool with a synchronous fallback, on-demand
  conversation loading with an eight-entry LRU, and batched cache writes.
- Brand agent icons vendored from the MIT-licensed LobeHub icon set, with
  `THIRD_PARTY_NOTICES.md` and licence/trademark notes in the agent guide.
- Maintainer-only download statistics (`pnpm stats:downloads` and the manual
  `download-stats` workflow) aggregating GitHub release assets and Cloudflare
  mirror analytics, plus ADR 0003.
- FAQ entries explaining where session titles come from and why they are not
  translated, and a translated display label for unknown projects.
- Desktop update checks once at launch (silently) plus the manual **Check for
  updates** action, with a sidebar hint showing the current and latest
  versions, a redesigned dialog showing both versions and release notes, and
  an explicit **Download and install** step. No periodic polling, no
  automatic download, no client telemetry. See ADR 0004.
- Desktop tray residency: closing the window hides it to the tray when
  available; the bilingual tray menu restores or quits the app. A second
  launch focuses the existing window (single instance).
- Custom Windows title bar with drag, minimize, maximize/restore and
  close-to-tray controls that follow the app's light and dark themes; macOS
  and Linux keep native window chrome.
- Desktop export now opens a system folder picker and writes Markdown files
  through the Rust `write_export` command (including `index.md` for batch
  export); the browser demo keeps browser downloads.
- Maintainer download statistics now report `latest.json` requests separately
  as update manifest checks instead of unclassified requests.

### Changed

- Search in desktop mode is debounced and served by the Rust index; hits jump
  to the matching message after the conversation loads. Sample mode and the
  CLI keep in-memory substring search.
- Filter chips wrap instead of hiding overflow, and real mode shows only the
  agents detected on this machine, so OpenCode is always reachable.
- Operation buttons, chips, session rows and other controls are no longer
  text-selectable; message text, code, paths and inputs remain selectable.
- Markdown highlighting uses `highlight.js/lib/core` with sixteen common
  languages instead of the full bundle.
- Documentation now describes the cache, search semantics, change stamps,
  icons and download statistics accurately.

### Fixed

- Cache snapshots now serialize `session_cache.session_id` as `id`, matching
  the frontend `SessionSummary` contract. Previously every cached summary had
  `id === undefined`, collapsing the sidebar to one session per agent until
  re-parsed.
- Batch export gives sessions with colliding title/date pairs unique,
  case-insensitive `-2`/`-3` filenames and uses the same names in `index.md`,
  and strips characters such as parentheses, `#`, `%` and brackets from
  filenames while escaping Markdown link text, so links never break and files
  are never overwritten.
- Search snippets escape log text before adding `<mark>`, preventing
  `<img onerror>` and similar log content from injecting HTML.
- OpenCode session reads use one query with window functions instead of an
  N+1 part lookup; Copilot and OpenCode use a single read-only connection with
  a busy timeout.
- Discovery skips `node_modules`, `.git`, `target`, `dist` and `build`, and
  OpenCode's macOS data directory is recognised.

### Performance

- Long conversations render 80 messages first and append 200 at a time;
  messages and session rows use `content-visibility: auto`, and message
  components are memoized.
- Re-scans parse only changed sources; unchanged and zero-session sources are
  not retried on every launch.

## [0.1.2] - 2026-12-14

### Added

- Cloudflare R2 release mirror under the shared `dl.opbr.xyz/agent-archive/`
  prefix, with byte-for-byte installer copies, stable download aliases and a
  mirrored `latest.json`.
- `scripts/mirror-release.mjs` with `assets`, `manifest`, `all`, `dry-run` and
  `self-test` modes, plus Vitest coverage for URL rewriting, aliases, content
  types and manifest validation.
- `mirror-assets` job in the release workflow and a `mirror-release` workflow
  that promotes the manifest and aliases after a release is published.
- Bilingual download pages and mirror links in README, release notes and the
  user guide. `dl.opbr.xyz` is shared across projects; Agent Archive uses the
  `/agent-archive/` path.
- The four remaining Chinese guide pages: features, supported agents, command
  line and roadmap.
- A custom language switcher that stays on the equivalent page and falls back
  to the locale home page for untranslated pages, backed by an explicit route
  map and test.
- ADR 0002 documenting the R2 mirror, object layout, two-phase publish and the
  Tauri non-2XX fallback limit.
- The docs site now opens the Chinese translation automatically when the
  browser's primary language is Chinese, covering every page that has a
  translation and leaving English-only pages untouched.
- Chinese translation of the architecture page (`/zh/architecture`), so the
  system design, data flow, security model and storage are readable in Chinese.
- Eight more agents — WorkBuddy, CodeBuddy, OpenCode, OpenClaw, DeepSeek
  Harness, Kimi Code, Gemini CLI and GitHub Copilot CLI — bringing the total to
  twelve. OpenCode and Copilot are read from their SQLite databases, DeepSeek
  Harness generations are Zstandard-compressed, and Gemini CLI chats live under
  `~/.gemini/tmp`.
- Original monogram icons for every agent. Agents with no local logs are dimmed
  in the filter row and the session list.

### Changed

- Updater endpoints now try the R2 mirror first and GitHub Releases second.
  v0.1.1 still reads its manifest from GitHub, but its package URL may point at
  R2 after the v0.1.1 backfill.
- Update, privacy, FAQ and architecture wording now distinguishes v0.1.1 from
  later builds and notes that Cloudflare or GitHub may see the client IP.
- The Chinese sidebar and home page link to Chinese guide pages instead of the
  English originals, and the Chinese navigation links to the translated
  architecture page.
- The language switcher remembers a manual choice in `localStorage`, so an
  explicit English selection is not overridden by the browser-language
  auto-redirect.
- The CLI documents its file-based scope: OpenCode, DeepSeek Harness and
  Copilot are desktop-only, and Gemini chat files are no longer matched as
  Antigravity sessions.

### Fixed

- Links in a conversation replaced the app webview in place, leaving no way
  back; they now open in the default browser, mail client or phone app.
- Gemini turns that contain only tool calls no longer lose those calls.

### Security

- The Rust read allow-list resolves `.` and `..` lexically and accepts only
  known agent directories, either exact or with a `-variant` suffix. This
  closes `..` traversal and over-broad prefixes such as `.pi` matching
  `.pictures`.

## [0.1.1] - 2026-12-12

### Added

- In-app update checks using the Tauri updater and process plugins, with signed
  artifacts and a GitHub Releases `latest.json` endpoint.
- Update dialog showing the available version, release notes, download
  progress and install/relaunch actions, localized in English and Chinese.
- Release workflow now signs updater artifacts and uploads `latest.json`.
- Bilingual "Updating Agent Archive" guide covering manual checks, platform
  support, signature verification and privacy.

### Changed

- Update checks are manual and desktop-only; the browser demo and CLI never
  check for updates.
- Privacy and FAQ wording now describes v0.1.0 as having no network requests
  and v0.1.1+ as making an explicit update check only when the user asks.
- Dependency and toolchain maintenance: `rusqlite` 0.43, `marked` 18,
  `vitest` 5 and `@vitejs/plugin-react` 5, plus Dependabot updates; Node.js
  22.12+ is now required.

## [0.1.0] - 2026-12-11

### Added

- Local discovery and parsing for Claude Code, Codex, Cursor and Antigravity
  session logs, always read-only.
- Unified timeline grouped by project, with per-agent badges.
- Full-text search across prompts, replies, tool calls and tool inputs, with
  highlighted snippets and jump-to-message.
- Conversation view with sanitized Markdown, syntax highlighting, collapsible
  tool calls and thinking blocks, and keyboard navigation.
- Markdown export for one session or the whole archive, with an optional
  tool-call section.
- Complete English and Simplified Chinese UI with persisted language choice.
- Tauri desktop backend with allow-listed reads and a local SQLite FTS5 cache.
- CLI (`scan`, `search`, `export`) sharing the app's parsers.
- Built-in sample data so the app is usable without real logs.
- Brand icon pipeline, dark/light themes with custom scrollbars, and a
  no-flash theme bootstrap.
- Engineering baseline: oxlint, oxfmt, commitlint, lefthook, version-sync
  check, CI/release workflows, and project governance documents.
- VitePress documentation site with an English guide and a Simplified Chinese
  entry point.

[Unreleased]: https://github.com/OPBR/agent-archive/compare/v0.7.3...HEAD
[0.7.3]: https://github.com/OPBR/agent-archive/compare/v0.7.2...v0.7.3
[0.7.2]: https://github.com/OPBR/agent-archive/compare/v0.7.1...v0.7.2
[0.7.1]: https://github.com/OPBR/agent-archive/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/OPBR/agent-archive/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/OPBR/agent-archive/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/OPBR/agent-archive/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/OPBR/agent-archive/compare/v0.3.3...v0.4.0
[0.3.3]: https://github.com/OPBR/agent-archive/compare/v0.3.2...v0.3.3
[0.3.2]: https://github.com/OPBR/agent-archive/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/OPBR/agent-archive/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/OPBR/agent-archive/compare/v0.2.5...v0.3.0
[0.2.5]: https://github.com/OPBR/agent-archive/compare/v0.2.4...v0.2.5
[0.2.4]: https://github.com/OPBR/agent-archive/compare/v0.2.3...v0.2.4
[0.2.3]: https://github.com/OPBR/agent-archive/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/OPBR/agent-archive/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/OPBR/agent-archive/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/OPBR/agent-archive/compare/v0.1.2...v0.2.0
[0.1.2]: https://github.com/OPBR/agent-archive/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/OPBR/agent-archive/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/OPBR/agent-archive/releases/tag/v0.1.0
