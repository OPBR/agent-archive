# AGENTS.md

Instructions for AI coding assistants and maintainers working on Agent
Archive. Read this before changing the repository.

## What this project is

A Tauri 2 desktop app plus CLI that reads AI coding-agent session logs from
the local machine, parses them in TypeScript, and makes them searchable. It
is local-first, read-only toward source logs, and MIT licensed.

## Non-negotiable invariants

1. **No telemetry or uploads; updates and explicit remote-branch refresh are
   the only network paths.** The app
   and CLI never upload session data, logs, prompts, accounts or API keys, and
   never call a model. The desktop updater requests `latest.json` once at
   launch (silently) and again only on an explicit check or install, as
   recorded in ADR 0004, and it never
   sends session data or a persistent ID. Desktop chat runs `git fetch` for
   configured remotes only after an explicit click on **Refresh remote
   branches**, as recorded in ADR 0007; it never fetches on open, focus,
   search or branch switch. Do not add analytics, other
   background requests, periodic polling, or cloud dependencies without an
   explicit product decision recorded as an ADR. The browser demo and the CLI
   make zero network requests. Maintainer-only scripts (`mirror-release`,
   download statistics) may use the network from a shell or manual CI; they
   are not shipped in the app or CLI and must never be imported by `src/`.
2. **Read-only source logs.** Never write to, move, or delete files under
   `~/.claude`, `~/.codex`, `~/.cursor`, `~/.gemini`, `~/.grok`, or the other
   agent data directories the app reads.
3. **TypeScript parsers are the single source of truth.** Rust owns file
   access and SQLite only. A format fix belongs in `src/lib/parsers/`.
4. **Parsers never crash.** Malformed lines are skipped and counted; a bad
   file yields zero sessions, not an exception.
5. **Full i18n.** Every user-visible string exists in English and Chinese.
   Add keys to `DictKey` and both dictionaries in `src/lib/i18n.ts`.
6. **Privacy in the repository.** Never add real logs, secrets, personal
   paths, or screenshots of real sessions. See CONTRIBUTING.md.

## Commands

```bash
pnpm install        # installs hooks too
pnpm dev            # offline browser demo (empty state, no local files)
pnpm tauri:dev      # desktop app
pnpm check          # lint + format check + types + tests + version sync
pnpm lint:fix       # autofix lint
pnpm fmt            # format
pnpm test           # vitest
pnpm build          # production web build
pnpm docs:dev       # VitePress docs preview
pnpm docs:build     # docs build; fails on dead links
```

Rust: `cargo fmt --all -- --check`, `cargo clippy --all-targets -- -D warnings`,
`cargo check`, all from `src-tauri/`.

## Where things live

- `src/App.tsx` — UI state, timeline, search, conversation, export
- `src/lib/updateFlow.ts` + `src/lib/updater.ts` — update state machine and
  Tauri updater wrapper; `src/lib/tray.ts` and `src/lib/window.ts` — tray
  locale and platform detection; `src/components/TitleBar.tsx` — custom
  Windows title bar
- `src/lib/parsers/` — one file per agent; `generic.ts` is the fallback
- `src/lib/discover.ts` — CLI-side discovery and parsing pipeline
- `src/lib/cache.ts` — parser version, reconcile, searchable-text extraction
- `src/lib/backend.ts` — typed wrappers for the Tauri cache/search commands
- `src/lib/parsePool.ts` — parser worker pool with a synchronous fallback
- `src/lib/search.ts` — in-memory ranked search (CLI)
- `src/lib/export.ts` — Markdown export, including unique batch filenames and
  safe index links
- `src-tauri/src/main.rs` — Tauri commands: list/read logs, FTS cache,
  export writing, tray lifecycle and single instance
- `docs/` — VitePress site (English guide + Chinese entry), architecture,
  data formats, decisions and release process

## Docs deployment and releases

- The documentation site (`archive.opbr.xyz`) is hosted on Vercel from `main`.
- `vercel.json` sets `git.deploymentEnabled.main = false`, so pushes to `main`
  do not deploy production docs automatically. Pull-request preview deployments
  still work. Do not re-enable automatic production deploys on `main` without
  an explicit decision: feature docs used to go live before a matching app
  release.
- `.github/workflows/docs-release.yml` POSTs to the Vercel Deploy Hook stored in
  the GitHub secret `VERCEL_DEPLOY_HOOK_URL` when a GitHub Release is published,
  and can be dispatched manually with
  `gh workflow run docs-release.yml` after post-release docs fixes.
- The Deploy Hook is named `release-docs`, targets the `main` branch, and is
  configured in Vercel under project **Settings → Git → Deploy Hooks**.
- Release checklist: `docs/RELEASING.md`. Version-specific files
  (`CHANGELOG.md`, release notes, download links, roadmap status) belong in the
  `chore(release): prepare vX.Y.Z` commit. The `vX.Y.Z` tag triggers installer
  drafts; publishing the GitHub Release triggers both R2 manifest promotion
  (`mirror-release.yml`) and the docs deployment (`docs-release.yml`).

## Change discipline

- Before starting a major feature, check the working tree and create a
  descriptive branch from `main` (for example, `feat/agent-workspace`).
  Reuse the matching branch when continuing that feature. Keep unrelated
  work separate and preserve existing local changes. See CONTRIBUTING.md.
- Match the surrounding style. TypeScript: no semicolons, single quotes,
  120 columns.
- Keep the Rust layer thin; do not move parsing into Rust.
- New parser behavior needs a synthetic test in `src/lib/parsers.test.ts`.
- Bump `PARSER_VERSION` in `src/lib/cache.ts` whenever parser output, message
  ids/order, title derivation, truncation or searchable-text extraction
  changes. The bump triggers a background rebuild; old summaries stay visible.
- The SQLite cache schema is disposable. Change `DB_SCHEMA_VERSION` in
  `src-tauri/src/main.rs` to drop and rebuild it; never write a data migration.
- Download statistics are maintainer tooling. Apart from the updater manifest
  request at launch and explicit check/install (ADR 0004), the app and CLI
  must remain network-free.
- Commit with Conventional Commits (`type(scope): subject`); scopes are
  listed in `commitlint.config.mjs` and CONTRIBUTING.md.
- Run `pnpm check` before claiming a change is complete.
- Do not touch `dist/`, `node_modules/`, `src-tauri/target/`, or
  `src-tauri/gen/`; they are generated.
- Do not edit `src-tauri/icons/*` by hand. Regenerate with
  `node scripts/make-icon.mjs && pnpm exec tauri icon src-tauri/app-icon.png`.

## Useful context

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/DATA_FORMATS.md](docs/DATA_FORMATS.md)
- [docs/DECISIONS/0000-template.md](docs/DECISIONS/0000-template.md) for
  architectural decisions
- `PRODUCT.md` for the product rationale
