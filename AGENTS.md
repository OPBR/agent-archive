# AGENTS.md

Instructions for AI coding assistants and maintainers working on Agent
Archive. Read this before changing the repository.

## What this project is

A Tauri 2 desktop app plus CLI that reads AI coding-agent session logs from
the local machine, parses them in TypeScript, and makes them searchable. It
is local-first, read-only toward source logs, and MIT licensed.

## Non-negotiable invariants

1. **No telemetry or uploads; updates are the only network path.** The app
   and CLI never upload session data, logs, prompts, accounts or API keys, and
   never call a model. The desktop updater is the one exception to "no
   network": it requests `latest.json` once at launch (silently) and again
   only on an explicit check or install, as recorded in ADR 0004, and it never
   sends session data or a persistent ID. Do not add analytics, other
   background requests, periodic polling, or cloud dependencies without an
   explicit product decision recorded as an ADR. The browser demo and the CLI
   make zero network requests. Maintainer-only scripts (`mirror-release`,
   download statistics) may use the network from a shell or manual CI; they
   are not shipped in the app or CLI and must never be imported by `src/`.
2. **Read-only source logs.** Never write to, move, or delete files under
   `~/.claude`, `~/.codex`, `~/.cursor`, or `~/.gemini`.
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
pnpm dev            # browser demo, sample data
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
- `src/lib/search.ts` — in-memory ranked search (sample mode and CLI)
- `src/lib/export.ts` — Markdown export, including unique batch filenames and
  safe index links
- `src/sample/` — synthetic demo sessions; safe to read and edit
- `src-tauri/src/main.rs` — Tauri commands: list/read logs, FTS cache,
  export writing, tray lifecycle and single instance
- `docs/` — VitePress site (English guide + Chinese entry), architecture,
  data formats, decisions and release process

## Change discipline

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
