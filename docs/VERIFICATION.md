---
title: Verification
description: Dated checks for the desktop app, CLI, tooling, docs site and release pipeline.
---

# Verification log

This file records what was actually run and observed, so claims in the README
stay honest. Dates are local to the maintainer's machine.

Historical commands below use the paths active at the time. For current maintenance commands, see the [tool index](https://github.com/OPBR/agent-archive/blob/main/tools/README.md).

## 2026-12-16 — R2 mirror prune workflow

Environment: GitHub Actions `ubuntu-latest`, workflow runs `49709654902`
(dry run) and `49726999381` (execute) on commit `317047f`, both with
`keep=2`.

| Area | Check | Result |
|---|---|---|
| Unit tests | `scripts/prune-mirror.test.mjs` | 7/7 pass; ListObjectsV2 XML pagination/escaping, key parsing, semver sort, keep/current-tag protection, deletion guards |
| Quality gate | `pnpm check`, `pnpm build`, `pnpm docs:build` | pass; 190/190 Vitest tests in 21 files, versions `0.2.4` |
| Dry-run workflow | Actions run `49709654902` (`dry_run=true`) | pass in 32s; `latest.json` current tag `v0.2.4`; kept `v0.2.4, v0.2.3` |
| Deletion plan | Workflow log | delete `v0.2.2`, `v0.2.1`, `v0.2.0`, `v0.1.2`, `v0.1.1`; 110 objects, `1122010502` bytes (1.04 GiB); dry run deleted nothing |
| Execute workflow | Actions run `49726999381` (`dry_run=false`) | pass in 51s; deleted 110 objects, reclaimed 1.04 GiB; post-delete check verified `latest.json` still points to `v0.2.4` and old objects are gone |
| Workflow layout | `.github/workflows/prune-mirror.yml` | defaults to `dry_run=true`; only runs `--execute` when `dry_run=false`; checks R2 secrets before running |
| Public mirror after prune | Public HEAD checks | `latest.json` is still `0.2.4` with 15 platforms; current and previous version assets (`v0.2.4`, `v0.2.3`) return `200`; `v0.2.2` asset returns `404`; stable aliases return `200` |
| Automatic prune wiring | Actions run `49728238844` (`mirror-release.yml`, `mode=manifest`, tag `v0.2.4`) | pass; after the mirror step, **Prune old R2 release assets (keep 4)** ran with `--keep 4 --execute`, kept `v0.2.4, v0.2.3`, deleted 0 objects, and left public `latest.json` at `0.2.4` |

## 2026-12-16 — v0.2.5 release

Environment: Windows 11 Pro, Node 24, pnpm 12.5.1. Release assets were built
and signed in GitHub Actions; checks below used the public release and mirror.
No real logs, screenshots, personal paths or secrets are recorded here.

| Area | Check | Result |
|---|---|---|
| Release gate | `pnpm check`, `pnpm build`, `pnpm docs:build`, Rust fmt/clippy/test | pass; 198/198 Vitest tests in 22 files, versions `0.2.5`, Rust 12/12 |
| Release workflow | Actions run `49735851180` (tag `v0.2.5`) | all five platform build jobs and `mirror-assets` succeeded; draft release has 23 assets |
| Draft verification | Release body and `latest.json` | body is `docs/releases/v0.2.5.md`; manifest version `0.2.5` with 15 platform entries, 10 unique assets, every signature present, and `notes_i18n.en`/`notes_i18n.zh` match the English and Chinese release pages |
| Publish | `gh release edit v0.2.5 --draft=false` | published 2026-12-16 06:44 UTC |
| Mirror workflow | Actions run `49737509786` | pass; public `latest.json` is version `0.2.5`, all 10 unique URLs are under `https://dl.opbr.xyz/agent-archive/releases/v0.2.5/`, 15 platform entries, all signatures present |
| Automatic prune step | Same mirror workflow log | **Prune old R2 release assets (keep 4)** ran with `--keep 4 --execute`; current tag `v0.2.5`; kept `v0.2.5, v0.2.4, v0.2.3`; deleted 0 objects |
| Versioned assets | HEAD all 10 unique manifest URLs | all `200` with expected content lengths |
| Stable aliases | HEAD all 10 `latest/<file>` links with `?v=0.2.5` | all `200` |
| Cache headers | Public mirror | `latest.json` `no-cache, max-age=60`; versioned asset `public, max-age=31536000, immutable`; alias `public, max-age=300` |
| GitHub manifest | `releases/tag/v0.2.5` `latest.json` | version `0.2.5`, 15 platform entries, all 10 unique URLs rewritten to `dl.opbr.xyz` |
| CI | Actions run `49735846067` | pass on `chore(release): prepare v0.2.5` |
| Live docs | `/download`, `/guide/features`, `/zh/download`, `/releases/v0.2.5`, `/zh/releases/v0.2.5` | all `200`; download pages show `0.2.5`; release pages contain the Chinese and English notes |

Not yet verified for this release:

- Real desktop manual checks on the installed v0.2.5 build of the Windows
  title bar dragging fix, collapsible sidebar, dismissible scan status notice,
  `1040px` reading width and Markdown table visual layout/horizontal scrolling
  (covered by jsdom tests and build checks only).
- The other desktop image/filter checks listed as not yet verified in the
  2026-12-15 entry remain pending.

## 2026-12-16 — v0.2.4 release

Environment: Windows 11 Pro, Node 24, pnpm 12.5.1. Release assets were built
and signed in GitHub Actions; checks below used the public release and mirror.
No real logs, screenshots, personal paths or secrets are recorded here.

| Area | Command / check | Result |
|---|---|---|
| Release gate | `pnpm check`, `pnpm build`, `pnpm docs:build`, Rust fmt/clippy/test | pass; 183/183 Vitest tests in 20 files, versions `0.2.4`, Rust 12/12 |
| Release workflow | Actions run `49706588349` (tag `v0.2.4`) | all five platform build jobs and `mirror-assets` succeeded; draft release has 23 assets |
| Draft verification | Release body and `latest.json` | body is `docs/releases/v0.2.4.md`; manifest version `0.2.4` with 15 platform entries, 10 unique assets, every signature present, and `notes_i18n.en`/`notes_i18n.zh` match the English and Chinese release pages |
| Publish | `gh release edit v0.2.4 --draft=false` | published 2026-12-16 03:12 UTC |
| Mirror workflow | Actions run `49708027908` | pass; public `latest.json` is version `0.2.4`, all 10 unique URLs are under `https://dl.opbr.xyz/agent-archive/releases/v0.2.4/`, 15 platform entries, all signatures present |
| Versioned assets | HEAD all 10 unique manifest URLs | all `200` with expected content lengths |
| Stable aliases | HEAD all 10 `latest/<file>` links with `?v=0.2.4` | all `200` |
| Cache headers | Public mirror | `latest.json` `no-cache, max-age=60`; versioned asset `public, max-age=31536000, immutable`; alias `public, max-age=300` |
| GitHub manifest | `releases/tag/v0.2.4` `latest.json` | version `0.2.4`, 15 platform entries, all 10 unique URLs rewritten to `dl.opbr.xyz` |
| CI | Actions run `49706581184` | pass on `chore(release): prepare v0.2.4` |
| Live docs | `/download`, `/guide/features`, `/zh/download`, `/releases/v0.2.4`, `/zh/releases/v0.2.4` | all `200`; download pages show `0.2.4`; features and release pages contain the hide-thinking content |

Not yet verified for this release:

- Real desktop manual checks of the **Hide thinking** toggle, combined counts,
  generic empty state and restart persistence on a Tauri build (covered by
  jsdom component and App tests only). The other desktop image/filter checks
  listed as not yet verified in the 2026-12-15 entry also remain pending.

## 2026-12-16 — v0.2.3 release

Environment: Windows 11 Pro, Node 24, pnpm 12.5.1. Release assets were built
and signed in GitHub Actions; checks below used the public release and mirror.
No real logs, screenshots, personal paths or secrets are recorded here.

| Area | Command / check | Result |
|---|---|---|
| Release gate | `pnpm check`, `pnpm build`, `pnpm docs:build`, Rust fmt/clippy/test | pass; 171/171 Vitest tests in 20 files, versions `0.2.3`, Rust 12/12 |
| Release workflow | Actions run `49695639098` (tag `v0.2.3`) | all five platform build jobs and `mirror-assets` succeeded; draft release has 23 assets |
| Draft verification | Release body and `latest.json` | body is `docs/releases/v0.2.3.md`; manifest version `0.2.3` with 15 platform entries, 10 unique assets, every signature present, and `notes_i18n.en`/`notes_i18n.zh` match the English and Chinese release pages |
| Publish | `gh release edit v0.2.3 --draft=false` | published 2026-12-16 02:00 UTC |
| Mirror workflow | Actions run `49697629618` | pass; public `latest.json` is version `0.2.3`, all 10 unique URLs are under `https://dl.opbr.xyz/agent-archive/releases/v0.2.3/`, 15 platform entries, all signatures present |
| Versioned assets | HEAD all 10 unique manifest URLs | all `200` with expected content lengths |
| Stable aliases | HEAD all 10 `latest/<file>` links with `?v=0.2.3` | all `200` |
| Cache headers | Public mirror | `latest.json` `no-cache, max-age=60`; versioned asset `public, max-age=31536000, immutable`; alias `public, max-age=300` |
| GitHub manifest | `releases/tag/v0.2.3` `latest.json` | version `0.2.3`, 15 platform entries, all 10 unique URLs rewritten to `dl.opbr.xyz` |
| CI | Actions run `49695632784` | pass on `chore(release): prepare v0.2.3` |
| Live docs | `/download`, `/guide/features`, `/zh/download`, `/releases/v0.2.3`, `/zh/releases/v0.2.3` | all `200`; download pages show `0.2.3`; features and release pages contain the new image/filter content |

The desktop image/filter checks listed as not yet verified in the
2026-12-15 entry remain pending; this release verification covers automated
gates, CI builds, publication and mirror serving.

## 2026-12-15 — embedded log images and conversation-only viewer filter

Environment: Windows 11 Pro, Node 24, pnpm 12.5.1, Rust stable with MSVC Build
Tools, vitest 5.1.2. Only synthetic base64 fixtures were used; no real logs,
screenshots, personal paths or secrets are recorded here. No Rust, CSP or
SQLite schema changes were made.

| Area | Command / check | Result |
|---|---|---|
| Quality gate | `pnpm check` | pass; 171/171 Vitest tests in 20 files, lint, format, types and `versions:check` (`0.2.2`) |
| Web build | `pnpm build` | pass; main JS 511.82 KB (162.68 KB gzip), CSS 19.72 KB (4.95 KB gzip), parser worker 28.48 KB |
| Docs | `pnpm docs:build` | pass with dead-link checking; updated EN/ZH features, privacy, FAQ, architecture, data formats, changelog and this log build |
| Rust | `cargo fmt --all -- --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test` | pass; 12/12 tests |

Changed automated coverage:

- `src/lib/parsers/media.test.ts` covers Anthropic, OpenAI, Gemini, OpenCode
  and generic image shapes; identical message IDs/counts between
  `media: 'none'` and `'embedded'`; image-only messages; images nested in tool
  results; parser integration for Codex, Gemini and OpenCode; remote, local,
  SVG, malformed, oversized, per-message and per-session-budget placeholders
  retaining no URL/path/payload; malformed input never throwing; summaries,
  searchable text and export text excluding image data.
- `src/lib/markdown.test.ts` asserts Markdown image syntax and raw
  `img`/`picture` tags produce no image element and no URL leak while normal
  Markdown and code still render.
- `src/lib/viewerFilter.test.ts` covers hiding tool results and tool-only
  assistant turns, keeping prompts/replies/thinking/system notes/image-only
  messages, non-mutation and localStorage persistence.
- `src/components/MessageImages.test.tsx` covers embedded `<img>` rendering,
  inert placeholders with no `<img>`, load-error fallback, preview dialog
  open/close, focus restoration and backdrop close.
- `src/App.test.tsx` covers the filter hiding tool cards and tool-only turns
  while keeping replies, thinking, system notes and images; embedded parse
  mode for selected sessions; filter persistence; the dedicated filtered
  empty state; pagination over filtered messages; search jumps to hidden tool
  targets turning the filter off and scrolling; export-all parsing uncached
  sessions with `media: 'none'` without changing `includeTools`.

Not yet verified for this change:

- Real desktop manual checks on a Tauri build with synthetic embedded, remote,
  local-path and oversized logs: thumbnail rendering, preview dialog focus and
  Esc/backdrop close, CSP with no violations, and no image network requests in
  the webview network panel.
- Progressive rendering, scroll position and memory/IPC behavior for long
  image-heavy sessions in a real desktop build (only jsdom logic tests ran).
- Browser/desktop visual review of thumbnail grids, placeholders and the
  preview dialog in light and dark themes, plus the toolbar toggle at narrow
  widths (only jsdom component tests ran).
- Confirmation on a real machine that restarting after the `PARSER_VERSION`
  bump rescans once while cached summaries stay visible and search stays
  healthy.

## 2026-12-15 — localized per-release update notes and macOS quarantine docs

Environment: Windows 11 Pro, Node 24, pnpm 12.5.1, Rust stable with MSVC Build
Tools. No log content, personal paths or secrets are recorded here.

| Area | Command / check | Result |
|---|---|---|
| Quality gate | `pnpm check` | pass; 145/145 Vitest tests in 16 files, lint, format, types and `versions:check` (`0.2.2`) |
| Web build | `pnpm build` | pass; main JS 498.62 KB (158.44 KB gzip), CSS 17.84 KB (4.59 KB gzip), parser worker 21.73 KB |
| Docs | `pnpm docs:build` | pass with dead-link checking; updated EN/ZH update, getting-started, FAQ, download and release-process pages build |
| Rust | `cargo fmt --all -- --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test` | pass; 12/12 tests |
| Manifest dry run | `node scripts/updater-manifest.mjs --tag v0.2.2 --dry-run` | pass; version `0.2.2`, 15 platforms, 10 unique assets, `notes` equals `notes_i18n.en`, both notes fields start with the `docs/releases/v0.2.2.md` / `docs/zh/releases/v0.2.2.md` headings |

Changed automated coverage:

- `scripts/updater-manifest.test.mjs` asserts `notes_i18n` is emitted with both
  languages, rejects incomplete localized notes, and reads both versioned
  release-notes files while rejecting missing, mis-headed and invalid tags.
- `src/lib/updateNotes.test.ts` covers raw-manifest `notes_i18n` parsing,
  malformed/empty fields, active-language selection and English/body fallbacks.
- `src/lib/updater.test.ts` asserts `checkForUpdate` keeps `notes_i18n` from
  `rawJson`, closes the handle, and stays offline in the browser demo.
- `src/App.test.tsx` asserts the update dialog renders localized Markdown notes,
  switches notes immediately when the language toggle changes, and falls back
  to the manifest `notes` field when localized notes are absent.
- `scripts/mirror-release.test.mjs` asserts manifest rewriting preserves
  `notes_i18n`.

Not yet verified for this change:

- A real in-app update prompt from a published v0.2.3 manifest showing Chinese
  and English notes on the installed build; v0.2.2 is already published and its
  manifest was not rewritten in this change.
- Running the documented macOS `xattr` quarantine workaround on a physical Mac.
  The user reported the **damaged** dialog for the unsigned v0.2.2 DMG; the
  workaround and Apple Developer ID signing/notarization limitation are
  documented but not executed on the maintainer's Windows machine.

## 2026-12-15 — v0.2.2 sample data removal

Environment: Windows 11 Pro, Node 24, pnpm 12.5.1, Rust stable with MSVC Build
Tools. No log content, personal paths or secrets are recorded here.

| Area | Command / check | Result |
|---|---|---|
| Quality gate | `pnpm check` after the version bump | pass; 136/136 Vitest tests in 14 files, lint, format, types and `versions:check` (`0.2.2`) |
| Web build | `pnpm build` | pass; main JS 498.21 KB (158.25 KB gzip), CSS 17.08 KB (4.48 KB gzip), parser worker 21.73 KB |
| Docs | `pnpm docs:build` | pass with dead-link checking; EN/ZH v0.2.2 release pages and the redirect map build |
| Rust | `cargo fmt --all -- --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test` | pass; 12/12 tests |
| Release workflow | Actions run `49486913492` | all five platform builds and `mirror-assets` succeeded; 23 assets in the draft release |
| Manifest (draft) | `latest.json` validation | parallel build jobs raced while rewriting `latest.json` and left 5 of 15 platforms; regenerated once from all signed assets with `scripts/updater-manifest.mjs` → version `0.2.2`, 15 platform entries, 10 unique asset URLs, all signatures non-empty |
| Manifest race fix | `ci(release): build updater manifest after all builds` (`35f805e`) | build jobs no longer write `latest.json`; `mirror-assets` generates and verifies it once after all builds; `scripts/updater-manifest.test.mjs` covers complete, missing, duplicate and URL cases; main CI run `49489628696` passed |
| Publish | `gh release edit v0.2.2 --draft=false` | published 2026-12-15 07:39 UTC |
| Mirror | Actions run `49489911649` | pass; public `latest.json` is version `0.2.2`, 15 platform entries, every URL is under `releases/v0.2.2/` and all 10 unique assets returned 200 |
| Stable aliases | HEAD all ten `latest/<file>` links | all 200 |
| Cache headers | Public mirror | `latest.json` `no-cache, max-age=60`; versioned asset `public, max-age=31536000, immutable`; alias `public, max-age=300` |
| GitHub manifest | `releases/latest/download/latest.json` | version `0.2.2`; 15 platform entries; every URL rewritten to `dl.opbr.xyz`; 10 unique assets |
| Docs deployment | Live EN/ZH v0.2.2 release and download pages | all 200 and show `0.2.2`; `main` CI run `49489628696` passed |

Changed automated coverage:

- `src/sample/` and the built-in sample data export are deleted. `src/App.test.tsx`
  now uses test-only local session fixtures for real-scan, export, update,
  title-bar, search and progressive-rendering tests.
- Browser demo tests assert the empty state and notice, no sample titles, no
  **Load sample data** / **Back to real data** controls, disabled desktop-only
  actions and no update or log-file requests.
- A desktop test with zero discovered log files asserts the empty state,
  guidance notice, disabled **Export all** and enabled **Rescan**.
- `src/lib/parsers.test.ts` keeps search and export coverage with a local
  `TEST_SESSIONS` fixture instead of importing the removed sample module.
- `src/lib/agentFilters.test.ts` covers chip visibility from detection only,
  including keeping an active undetected filter pinned.
- `scripts/updater-manifest.test.mjs` covers assembling all 15 updater platform
  entries with matching artifact URLs and signatures, and rejecting missing,
  duplicate and non-API assets.

Not yet verified for v0.2.2:

- Manual Windows desktop launch with zero local logs to confirm the empty state
  and **Rescan** visually in the packaged app (covered by automated tests only).
- Manual desktop export (single session and export-all) after the sample
  removal, including the folder picker and written files.
- Actual v0.2.1 → v0.2.2 in-app update download, install and relaunch.

## 2026-12-15 — v0.2.1 export fixes and Gemini icon

Environment: Windows 11 Pro, Node 24, pnpm 12.5.1, Rust stable with MSVC Build
Tools. No log content, personal paths or secrets are recorded here.

| Area | Command / check | Result |
|---|---|---|
| Quality gate | `pnpm check` after the version bump | pass; 135/135 Vitest tests in 13 files, lint, format, types and `versions:check` (`0.2.1`) |
| Web build | `pnpm build` | pass; main JS 509.69 KB (162.38 KB gzip), CSS 17.11 KB, parser worker 21.73 KB |
| Docs | `pnpm docs:build` | pass with dead-link checking; EN/ZH v0.2.1 release pages and redirect pairs build |
| Rust | `cargo fmt --all -- --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test` | pass; 12/12 tests |
| Release workflow | Actions run `49481264471` | all five platform builds and `mirror-assets` succeeded; 23 assets in the draft release |
| Manifest (draft) | Download `latest.json` | version `0.2.1`; 15 platform entries; all signatures non-empty; all 10 unique asset URLs map to release assets |
| Publish | `gh release edit v0.2.1 --draft=false` | published 2026-12-15 06:58 UTC |
| Mirror | Actions run `49483794500` | pass; public `latest.json` is version `0.2.1`, every URL is under `releases/v0.2.1/` and all 10 unique assets returned 200 |
| Stable aliases | HEAD all ten `latest/<file>` links | all 200 |
| Cache headers | Public mirror | `latest.json` `no-cache, max-age=60`; versioned asset `max-age=31536000, immutable`; alias `max-age=300` |
| GitHub manifest | `releases/latest/download/latest.json` | version `0.2.1`; every URL rewritten to `dl.opbr.xyz` |
| Docs deployment | Live EN/ZH v0.2.1 release and download pages | all 200; `main` CI run `49481258976` passed |

New automated coverage:

- `src/App.test.tsx` asserts **Export all** still writes `index.md` and all four
  sample sessions while the Codex agent filter is active, and that the export
  success notice's close button removes it.
- Existing export tests confirm cancel, single-session, index-first failure,
  per-session failure and shortcut paths still pass after moving export
  progress out of top-level app state and stopping batch export from mutating
  the loaded-session cache.
- `src/lib/agentIcons.test.ts` continues to cover all agents with local,
  offline icon data; the Gemini path was replaced with the upstream
  `gemini.svg` sparkle mark.

## 2026-12-15 — v0.2.0 release

Environment: Windows 11 Pro, Node 24, pnpm 12.5.1, Rust stable with MSVC Build
Tools. The release workflow ran in GitHub Actions; no log content, personal
paths or secrets are recorded here.

| Area | Command / check | Result |
|---|---|---|
| Quality gate | `pnpm check` after the version bump | pass; 133/133 Vitest tests in 13 files, lint, format, types and `versions:check` (`0.2.0`) |
| Web build | `pnpm build` | pass; main JS 508.39 KB (161.90 KB gzip), CSS 16.56 KB, parser worker 21.73 KB |
| Docs | `pnpm docs:build` | pass with dead-link checking; EN/ZH v0.2.0 release pages and the redirect map build |
| Rust | `cargo fmt --all -- --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test` | pass; 12/12 tests |
| Release workflow | Actions run `49473745931` | all five platform builds and `mirror-assets` succeeded; 23 assets in the draft release |
| Manifest (draft) | Download `latest.json` | version `0.2.0`; 15 platform entries including AppImage/deb/rpm/NSIS/MSI variants; all signatures non-empty; all 10 unique asset URLs returned 200 |
| Publish | `gh release edit v0.2.0 --draft=false` | published as the latest release |
| Mirror | Actions run `49475447438` | pass; public `latest.json` is version `0.2.0`, every URL is under `releases/v0.2.0/` and all unique assets returned 200 |
| Stable aliases | HEAD all ten `latest/<file>` links | all 200; Windows setup aliases match the versioned asset size |
| Cache headers | Public mirror | `latest.json` `no-cache, max-age=60`; versioned asset `max-age=31536000, immutable`; alias `max-age=300` |
| GitHub manifest | `releases/latest/download/latest.json` | version `0.2.0`; every URL rewritten to `dl.opbr.xyz` |
| Docs deployment | Live EN/ZH download and release pages | all 200 and show v0.2.0; `main` CI run passed |

## 2026-12-15 — update prompt, export fix, tray, title bar and v0.2 checks

Environment: Windows 11 Pro, Node 24, pnpm 12.5.1, Rust stable with MSVC Build
Tools, WebView2. Real test histories were used only for manual checks; no log
content, personal paths or screenshots are recorded here.

| Area | Command / check | Result |
|---|---|---|
| Quality gate | `pnpm check` | pass; 133/133 Vitest tests in 13 files, plus oxlint, oxfmt, tsc and `versions:check` (`0.1.2`) |
| Web build | `pnpm build` | pass; main JS 508.39 KB (161.90 KB gzip), CSS 16.56 KB, parser worker 21.73 KB |
| Docs | `pnpm docs:build` | pass with dead-link checking; new ADR 0004 and updated EN/ZH pages build |
| Rust format | `cargo fmt --all -- --check` | pass |
| Rust lint | `cargo clippy --all-targets -- -D warnings` | pass |
| Rust tests | `cargo test` | 12/12 pass (existing 9 plus tray labels, cache snapshot JSON shape, export writing/traversal rejection) |
| Desktop compile | `pnpm exec tauri build --no-bundle` | pass; release executable produced. Full bundled build with updater signing was not run locally (private key is not on this machine; CI secrets hold it) |

New automated coverage:

- `src/App.test.tsx`: component tests for search/clear/Esc, sample and real
  mode switch, agent chips, conversation and tool-call toggles, language and
  theme switches, rescan states, desktop/browser export paths (success,
  cancel, failure, progress/notice), update sidebar/dialog states and actions
  including dismiss/Esc/install/error/version change, title bar buttons and
  non-Windows/non-desktop rendering, keyboard shortcuts, and progressive
  rendering sentinel.
- `src/lib/updateFlow.test.ts`: launch/manual results, silent failures, hint
  retention/clearing, stale request IDs, closed dialog behavior and install
  version changes.
- `src/lib/version.test.ts`: app version matches `package.json`.
- `scripts/platform-config.test.mjs`: Windows config mirrors base window
  geometry and disables decorations only on Windows.
- `scripts/download-stats.test.mjs`: `latest.json` manifest requests are
  classified separately, excluded from totals and `unclassified`, and shown in
  Markdown.
- `src/lib/parsers.test.ts`: batch filename collision suffixes and index links,
  punctuation-heavy titles and Markdown link escaping.
- Rust tests: tray label mapping/fallback, `write_export` file write and
  unsafe-name rejection, and cache snapshot JSON `id` shape.

Real release-build desktop checks (WebView2 remote debugging, Win32 window and
message inspection, and native folder-dialog automation; the machine's screen
was locked, so checks were state/DOM-based):

| Area | Check | Observed |
|---|---|---|
| Launch | Start release build, reload, inspect sidebar | zh/dark preferences restored; 376 cached sessions rendered from SQLite after the snapshot JSON fix; startup update check made its manifest request silently with no dialog/banner |
| Manual update | Sidebar **检查更新**, then Esc | Dialog showed `当前版本 v0.1.2 → 最新版本 v0.1.2`, “已是最新版本。” and 关闭; Esc closed it; sidebar showed version `v0.1.2` and the check button |
| Export cancel | Export current session, cancel folder picker | No file written and no notice; buttons re-enabled |
| Export single | Pick a temporary folder | Markdown file written and content verified; success notice showed file and folder |
| Export sample | One session with tools; export all sample | Tool content included when checked; export-all wrote `index.md` plus four files with resolving links |
| Export all real | 376 real sessions to a temporary folder | 377 files = 376 unique `.md` plus `index.md`; 376 index entries and 376 unique links, 0 missing; 64 sessions needed collision suffixes (the earlier overwrite bug is fixed); success notice; buttons re-enabled |
| UI controls | Mode switch, search `httpOnly`, hit click, agent chip, All agents, include tools, language, theme, rescan | Sample/real switch works; hit opens session and clears search; Claude chip sets `aria-pressed` and All agents resets; tool checkbox toggles tool display; language updates `lang` and tray labels; theme persists; rescan parses progressively to 376 sessions |
| Title bar | Minimize, restore, maximize/restore, close | Minimize set `IsIconic`; maximize set `IsZoomed` and label changed to Restore; second click restored it; close hid the window (`IsWindowVisible=false`) while the process stayed alive; second launch exited and focused the existing window from hidden and minimized states |
| Tray | Left click, right-click menu, language change, Quit | Left click restored the hidden window; right-click menu showed `Show window` / `Quit` (ids 1000/1001); after switching to 中文 the labels became `显示窗口` / `退出`; Show restored the hidden window; selecting Quit with keyboard in the real popup ended the process |

The cache debug also confirmed the pre-existing snapshot bug: read-only cache
inspection showed 376 cached sessions, but the frontend received 376 summaries
with a single unique `id`, collapsing them in the sidebar. The Rust struct now
serializes `session_id` as `id`, and a Rust test locks the contract.

Temp export folders created for these checks were deleted afterwards (they
contained real logs) and the app's language/theme preferences were restored.

## 2026-12-14 — v0.2 cache, search and UI

Environment: Windows 11 Pro, Node 24, pnpm 12.5.1, Rust stable with MSVC Build
Tools. Real test histories were used only for manual timing; no log content,
paths or screenshots are recorded here.

| Area | Command / check | Result |
|---|---|---|
| Quality gate | `pnpm check` | pass; 83/83 Vitest tests, lint, format, types, version sync |
| Web build | `pnpm build` | pass; main JS 483 KB (155 KB gzip) and parser worker 22 KB, down from the previous 1.34 MB chunk warning |
| Docs | `pnpm docs:build` | pass with dead-link checking, including new FAQ, architecture, privacy and releasing text |
| Rust format | `cargo fmt --all -- --check` | pass |
| Rust lint | `cargo clippy --all-targets -- -D warnings` | pass |
| Rust tests | `cargo test` | 9/9 pass (allow-list, traversal, CJK/camel normalization, prefix queries, FTS roundtrip, reindex, zero-session prune, snippet escaping) |
| Download stats | `node scripts/download-stats.mjs --help` | pass; usage printed, no secrets |
| Download stats | `node scripts/download-stats.mjs` | pass; 3 GitHub releases aggregated, mirror degraded with an explicit warning because Cloudflare env vars were absent |
| Download stats tests | `pnpm vitest run scripts/download-stats.test.mjs` | 15/15 pass (classification, GitHub totals, mirror filtering, window clamp, args, Markdown) |
| Icons | `src/lib/agentIcons.test.ts` | registry covers all 12 agents, paths are local and offline |
| Chips | `src/lib/agentFilters.test.ts` | sample shows all, real shows detected, active filter pinned |

Manual checks still required on a real archive:

- Cold start after deleting `agent-archive.db`, then a second launch with zero
  dirty sources.
- Search latency for one- and two-character Chinese terms and camelCase
  identifiers; jump-to-message on a long conversation.
- Light/dark icon legibility and the wrapped chip row at 320 px.
- Drag-selecting controls vs. message text, code and inputs.

## 2026-12-11 — Windows 11, desktop + tooling

Environment: Windows 11 Pro, Node 24, pnpm 12.5.1, Rust stable with MSVC
Build Tools, WebView2.

| Area | Command / check | Result |
|---|---|---|
| Types | `pnpm typecheck` | pass |
| Unit tests | `pnpm test` | 8/8 pass |
| Web build | `pnpm build` | pass |
| Quality gate | `pnpm check` | pass (lint, format, types, tests, versions) |
| Rust format | `cargo fmt --all -- --check` | pass |
| Rust lint | `cargo clippy --all-targets -- -D warnings` | pass |
| Versions | `pnpm versions:check` | `0.1.0` in all three sources |
| Desktop | `pnpm tauri:dev` | compiles, launches, scans local logs read-only |
| Real logs | in-app scan on the dev machine | 100+ sessions parsed, no parse failures; one oversize file skipped by the 50 MB cap |
| Icon | extracted exe icon vs `icons/32x32.png` | identical after a clean rebuild; `resource.lib` and exe newer than `icon.ico` |
| Dark theme | headless Edge, computed styles | `color-scheme: dark`, 10 px scrollbar, inset thumb `rgba(236,236,234,0.18)`, code scrollbar 8 px |
| Light theme | headless Edge, computed styles | `color-scheme: light`, thumb `rgba(26,26,24,0.22)` |
| Theme bootstrap | `public/theme-init.js` | sets `data-theme` before first paint; no white flash under `prefers-color-scheme: dark` |
| Hooks | commitlint / oxfmt pre-commit | invalid message rejected; correctly formatted commits accepted |

## 2026-12-10 — Linux VM, CLI + web

Environment: Linux VM, Node 24.

| Area | Check | Result |
|---|---|---|
| CLI scan | synthetic `$HOME` with all four agents | 4 sessions found, all agents represented |
| CLI robustness | one malformed line in a fixture | line skipped, no crash |
| CLI export | `pnpm cli export --out ...` | 4 Markdown files + `index.md`, source logs untouched |
| Preview | `vite preview` | HTTP 200 |

## 2026-12-11 — public repository and docs

| Area | Check | Result |
|---|---|---|
| GitHub Actions | CI on `main` and pull requests | web and rust jobs pass on the public repository |
| Documentation | `pnpm docs:build` | VitePress build passes with dead-link checking |
| Vercel | production deployment | `https://archive.opbr.xyz` serves `/`, `/guide/getting-started`, `/zh/` and `/releases/v0.1.0` with HTTP 200 |
| Release | `v0.1.0` tag workflow | run `48744581588` built all five targets; 12 assets uploaded and `v0.1.0` published at `https://github.com/OPBR/agent-archive/releases/tag/v0.1.0` |

## 2026-12-12 — documentation for the v0.1.1 update model

| Area | Check | Result |
|---|---|---|
| Documentation | `pnpm docs:build` | pass; new `/guide/updates` and `/zh/guide/updates` pages build with dead-link checking |
| Lint | `pnpm lint` | pass |

## 2026-12-12 — updater implementation

| Area | Check | Result |
|---|---|---|
| Frontend | `pnpm typecheck` | pass |
| Frontend | `pnpm lint` | pass |
| Frontend | `pnpm test` | pass (8 tests) |
| Frontend | `pnpm build` | pass |
| Backend | `cargo check --manifest-path src-tauri/Cargo.toml` | pass with `tauri-plugin-updater` 2.14.1 and `tauri-plugin-process` 2.4.0 |
| Updater artifacts | `pnpm tauri:build` (Windows x64, local key) | pass; MSI and NSIS bundles plus non-empty `.sig` signatures produced |
| Lockfile | `pnpm install --frozen-lockfile` | pass |
| Versions | `pnpm versions:check` | pass (0.1.0) |
| Formatting | `oxfmt --check` and `cargo fmt --check` | pass on changed files |

## 2026-12-12 — v0.1.1 release preparation

| Area | Check | Result |
|---|---|---|
| Versions | `pnpm versions:check` | pass (`0.1.1` in all three sources) |
| Frontend | `pnpm check` | pass (lint, format, types, 8 tests, versions) |
| Web build | `pnpm build` | pass; the 1.34 MB chunk-size warning remains |
| Docs | `pnpm docs:build` | pass; English and Chinese v0.1.1 release notes build with dead-link checking |
| Backend | `cargo check --manifest-path src-tauri/Cargo.toml` | pass; `Cargo.lock` records `0.1.1` |
| Rust lint | `cargo clippy --all-targets -- -D warnings` | pass |
| Rust tests | `cargo test` | pass (no unit tests defined) |
| Actions secrets | `gh secret list --repo OPBR/agent-archive` | `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` present |

## 2026-12-12 — v0.1.1 release

| Area | Check | Result |
|---|---|---|
| Release workflow | run `48972792620` | success on all five platform targets |
| Release assets | `gh release view v0.1.1` | 23 assets, including `latest.json` and updater signatures |
| `latest.json` | downloaded from the draft and from `releases/latest` | version `0.1.1`; 15 platform entries; every signature non-empty |
| Signatures | compared `.sig` assets with `latest.json` | 10 unique signatures, all matched |
| Publication | `gh release edit v0.1.1 --draft=false` | published at `https://github.com/OPBR/agent-archive/releases/tag/v0.1.1` |
| Docs site | Vercel production | `/`, `/releases/v0.1.1` and `/zh/releases/v0.1.1` return HTTP 200 |
| Public endpoint | `releases/latest/download/latest.json` | returns version `0.1.1` |
| Download URL | `curl -I -H 'Accept: application/octet-stream'` on a `latest.json` asset URL | `200`, `application/octet-stream` |

## 2026-12-13 — R2 mirror tooling, Chinese guides and language switcher

Environment: Windows 11 Pro, Node 24, pnpm 12.5.1.

| Area | Command / check | Result |
|---|---|---|
| Unit tests | `pnpm test` | 25/25 pass (12 mirror, 5 route-map, 8 existing) |
| Quality gate | `pnpm check` | pass (lint, format, types, tests, versions at `0.1.1`) |
| Web build | `pnpm build` | pass; the 1.34 MB chunk-size warning remains |
| Docs | `pnpm docs:build` | pass with dead-link checking; new `/zh/guide/features`, `/agents`, `/cli`, `/roadmap` build |
| Route map | `i18n-routes` test | every listed English and Chinese source file exists; no duplicate route |
| Language switcher | built HTML for `/guide/features`, `/zh/guide/features`, `/guide/faq`, `/ARCHITECTURE` | correct `/zh/guide/features`, `/guide/features`, `/zh/faq` and fallback `/zh/` links; default translations menu hidden by CSS |
| Mirror dry-run | `node scripts/mirror-release.mjs --mode dry-run --tag v0.1.1` | version `0.1.1`; 15 platform entries; 10 unique assets; 22 release assets; 10 stable aliases; no R2 access |
| Backend | `cargo check --manifest-path src-tauri/Cargo.toml` | pass |

The dry-run confirms URL rewriting and alias selection only. It does not prove
that the bucket, custom domain, cache rules or GitHub secrets are configured.

## 2026-12-14 — R2 bucket, self-test and v0.1.1 backfill

Environment: GitHub Actions `ubuntu-latest`, run
[49203754682](https://github.com/OPBR/agent-archive/actions/runs/49203754682).

| Area | Check | Result |
|---|---|---|
| Secrets | `gh secret list` | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` present |
| DNS / TLS | `curl -I https://dl.opbr.xyz/...` | resolves through Cloudflare (`server: cloudflare`, NRT edge) |
| Self-test | `mirror-release.yml` `mode:self-test` | pass in 19s; object written, read back and deleted |
| Backfill | `mirror-release.yml` `mode:all tag:v0.1.1` | pass in 1m33s; 22 release assets, 10 aliases, manifest, GitHub rewrite |
| Public manifest | `https://dl.opbr.xyz/agent-archive/latest.json` | `0.1.1`, 15 platform keys, 10 unique URLs, all under `.../releases/v0.1.1/`, every signature present |
| Release assets | HEAD, 10 unique URLs | all `200` (later GETs `cf-cache-status: HIT`) |
| Stable aliases | HEAD, 10 aliases | all `200` |
| Checksum | R2 vs GitHub `Agent.Archive_0.1.1_x64-setup.exe` | identical SHA-256 `c657f385…b7f324f` |
| Cache headers | manifest / release / alias | `no-cache, max-age=60` + bypass; `max-age=31536000, immutable`; alias `max-age=14400` |
| Cache behaviour | repeat GET on a release asset | `age` increments with `cf-cache-status: HIT` |
| GitHub manifest | `gh api …/releases/assets/<id>` | v0.1.1 `latest.json` rewritten; all 15 entries use `dl.opbr.xyz` URLs |
| Chinese chrome | built and deployed `/zh/download` | fixed: locale theme config moved under `locales.zh.themeConfig`; nav, sidebar, outline and footer render in Chinese |

The alias `Cache-Control` resolves to 4 hours at the edge (the rule's edge
TTL), so a newly released “latest” download can lag by up to that long. The
versioned assets and the manifest are unaffected.

## 2026-12-14 — Docs language auto-selection

Browser-language detection is client-side: a blocking inline script in each
page's `<head>` reads the stored choice or `navigator.languages[0]` and
redirects only English pages that have a Chinese counterpart.

| Area | Check | Result |
|---|---|---|
| Unit tests | `pnpm test` | 37/37 pass (12 new locale-redirect cases covering every `ROUTE_PAIRS` entry and the redirect map) |
| Quality gate | `pnpm check` | pass (lint, format, types, tests, versions at `0.1.1`) |
| Builds | `pnpm build`, `pnpm docs:build` | pass |
| Built script | `docs/.vitepress/dist/index.html` | inline script with `id="aa-docs-locale"`, all 11 route pairs, before first paint |
| Script behaviour | executed the built script in `node:vm` with mocked globals | `/` and `/index.html` → `/zh/`, `/download` → `/zh/download`, `/guide/faq?x=1` → `/zh/faq?x=1`; `/ARCHITECTURE`, `/zh/faq`, English browsers and stored `en` do not redirect; stored `zh` and localhost cases behave as designed |
| Duplicate switcher | built CSS | the built-in translations menu, including its copy inside the “more” dropdown, is hidden |

| Live deployment | push `7bd5128`, Vercel production | inline script present on `/` and `/zh/download`; deployed map contains `/guide/faq` → `/zh/faq`; built-in translations menu hidden in the deployed CSS |
| Live redirect | headless Edge with `--lang=zh-CN` / `--lang=en-US` | `/`, `/download` and `/guide/faq` land on `zh-CN` pages; `/ARCHITECTURE` stays `en-US`; `/zh/faq` stays `zh-CN` with no loop; an English browser stays on English |

## 2026-12-14 — Chinese architecture page

| Area | Check | Result |
|---|---|---|
| Route map | `i18n-routes` test | `ARCHITECTURE` ↔ `zh/architecture` pair added; every listed source file exists; both directions resolve |
| Unit tests | `pnpm test` | 38/38 pass; `/ARCHITECTURE` moved from the English-only list into the paired-page redirect cases |
| Quality gate | `pnpm check` | pass (lint, format, types, tests, versions at `0.1.1`) |
| Docs | `pnpm docs:build` | pass with dead-link checking; `/zh/architecture` builds |
| Chinese page | built `zh/architecture.html` | Chinese nav, sidebar and footer; language switch links to `/ARCHITECTURE`; no “架构（英文）” label remains; content translated except identifiers, paths and the component diagram |
| English page | built `ARCHITECTURE.html` | language switch links to `/zh/architecture` |
| Redirect map | inline script in `dist/index.html` | contains `"/ARCHITECTURE":"/zh/architecture"` |
| Live deployment | push `c849c09`, Vercel production | `/zh/architecture` and `/ARCHITECTURE` return HTTP 200; deployed page contains the pair in the redirect map |
| Live redirect | headless Edge | `--lang=zh-CN` on `/ARCHITECTURE` lands on the `zh-CN` Chinese page; `--lang=en-US` stays `en-US`; `/zh/architecture` stays `zh-CN` with no loop |

## 2026-12-14 — twelve agents and review fixes

| Area | Check | Result |
|---|---|---|
| Parsers | `pnpm test` | 50/50 pass; new Gemini case keeps tool calls from text-less model turns |
| Rust allow-list | `cargo test` | 3/3 pass; known roots/formats accepted, `..` traversal, `.pictures`-style prefixes and unknown formats rejected |
| Rust lint | `cargo clippy --all-targets -- -D warnings` | pass |
| Quality gate | `pnpm check` | pass (lint, format, types, tests, versions at `0.1.1`) |
| CLI discovery | `pnpm cli scan --home <fixture> --json` | Gemini chat listed once as `gemini`; sibling Antigravity JSONL listed as `antigravity` |
| Docs | `pnpm docs:build` | pass with dead-link checking |

## 2026-12-14 — v0.1.2 release preparation

| Area | Check | Result |
|---|---|---|
| Versions | `pnpm versions:check` | pass (`0.1.2` in all three sources; `Cargo.lock` updated) |
| Frontend | `pnpm check` | pass (lint, format, types, 50 tests, versions) |
| Web build | `pnpm build` | pass; the 1.35 MB chunk-size warning remains |
| Docs | `pnpm docs:build` | pass with dead-link checking; English and Chinese v0.1.2 release notes build |
| Route map | `i18n-routes` test | `releases/v0.1.2` ↔ `zh/releases/v0.1.2` pair added; both source files exist |
| Built pages | `dist/releases/v0.1.2.html`, `dist/zh/releases/v0.1.2.html` | both generated; redirect map contains `"/releases/v0.1.2":"/zh/releases/v0.1.2"` |
| Rust lint | `cargo clippy --all-targets -- -D warnings` | pass |
| Rust tests | `cargo test` | 3/3 pass |

## Not yet verified

- Real update-available/download/install/relaunch from an installed older
  build to v0.2.0 or v0.2.1, including whether updater `relaunch()` conflicts
  with the single-instance plugin. The signed releases and assets are
  published and verified, but the update has not been installed from v0.1.2
  on this machine.
- A real desktop re-test of exporting a 376-session archive after installing
  v0.2.1 (final count, absence of flicker, notice auto-dismiss and close
  button on the installed build). The fix is covered by component tests and
  build checks; the v0.2.0 repro on a real archive was reported before this
  patch.
- Local full `pnpm tauri:build` bundle and updater signing; the release
  executable was built with `--no-bundle` and signing runs in CI with the
  configured secrets.
- Physical mouse drag, double-click maximize, Windows 11 snap layouts and a
  visual screenshot of the custom title bar in light/dark themes. The locked
  screen session checked window state and DOM labels instead.
- Browser demo (`pnpm dev`) zero-network behavior in a real browser; component
  tests assert the desktop guard suppresses update checks in browser mode.
- Linux tray, single-instance and close-to-tray behavior on physical Linux
  desktops, including the no-AppIndicator fallback.
- macOS `RunEvent::Reopen` restoring a hidden window on physical macOS.
- Visual checks of the language switcher at desktop, tablet and mobile widths.
  The built HTML was checked; a browser run is still pending.
- Signed Windows/macOS installers.
- macOS and Linux desktop builds on physical hardware (CI-built bundles are
  tested by installation only where hardware is available).
- Cursor `state.vscdb` support (not implemented in v0.1).

## Reproducing the core checks

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm build

cd src-tauri
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
```
