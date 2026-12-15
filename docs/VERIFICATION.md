---
title: Verification
description: Dated checks for the desktop app, CLI, tooling, docs site and release pipeline.
---

# Verification log

This file records what was actually run and observed, so claims in the README
stay honest. Dates are local to the maintainer's machine.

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

- Visual checks of the language switcher at desktop, tablet and mobile widths.
  The built HTML was checked; a browser run is still pending.
- End-to-end in-app update: v0.1.0 has no updater, so the first real update
  path is v0.1.1 to a later release. The download/install flow still needs a
  v0.1.2 release or a dedicated test build.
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
