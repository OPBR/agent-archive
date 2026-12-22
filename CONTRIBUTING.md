# Contributing to Agent Archive

Thanks for helping. This project takes local-first privacy and long-term
maintainability seriously, so the rules below are stricter than a typical
side project — but every rule exists for a reason.

## Development setup

Requirements: Node.js 22.12+, pnpm 12+, and Rust stable for the desktop app.

```bash
pnpm install          # also installs the lefthook Git hooks
pnpm dev              # offline browser demo (empty state; no local files)
pnpm tauri:dev        # desktop app against real local logs
```

Before opening a pull request, run the full gate:

```bash
pnpm check            # oxlint + oxfmt --check + tsc + vitest + version sync
```

Documentation lives in `docs/` and is built with VitePress:

```bash
pnpm docs:dev         # local preview at http://localhost:5173
pnpm docs:build       # production build; fails on dead links
```

If you changed Rust, build the CLI sidecar first (Tauri's build script expects
`src-tauri/binaries/aa-<target-triple>` on a fresh checkout):

```bash
pnpm cli:build:sidecar
cd src-tauri
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
```

## Branch and pull request flow

- Branch from `main`; keep one logical change per branch.
- Prefer small, reviewable commits. Squash noise, not meaning.
- Fill in the PR template, including the privacy checklist.
- Link the issue the PR closes.
- UI screenshots and demo media must use synthetic fixture data only, never real sessions.

## Commit messages

We use [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/)
and enforce it with commitlint.

```text
type(scope): imperative subject
```

Allowed types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`,
`build`, `ci`, `chore`, `revert`.

Allowed scopes:

| Scope | Area |
|---|---|
| `app` | Application shell, state, routing |
| `ui` | Styling, themes, layout, accessibility |
| `i18n` | English/Chinese strings and types |
| `parsers` | Agent log parsers and fixtures |
| `cli` | `cli/index.ts` |
| `tauri` | Rust backend, capabilities, icons, bundling |
| `build` | Vite, TypeScript, pnpm, scripts |
| `deps` | Dependency updates |
| `docs` | Documentation |
| `test` | Test harness and coverage |
| `ci` | GitHub Actions and automation |
| `release` | Versioning and release notes |

Examples:

```text
feat(parsers): support Codex reasoning summaries
fix(ui): keep scrollbar thumb visible in dark mode
docs: explain fixture redaction rules
```

Header limit is 100 characters. The subject is imperative and has no
trailing period. Breaking changes need a `!` and a `BREAKING CHANGE:` footer.

Emergency bypass: `LEFTHOOK=0 git commit ...`. Use it only for a genuine
emergency and mention it in the PR.

## Code style

- TypeScript: no semicolons, single quotes, 120-column width, trailing commas.
  Enforced by oxfmt; linted by oxlint (`pnpm lint`).
- Rust: `cargo fmt` with `src-tauri/rustfmt.toml`; clippy warnings are errors
  in CI.
- Prefer early returns and small pure functions. Parsers must never throw on
  malformed input.
- Do not add a dependency for something the standard library or an existing
  dependency already does.

## Parser contributions

Agent log formats are undocumented and change without notice. When adding or
fixing a parser:

1. Put the logic in `src/lib/parsers/<agent>.ts`; keep the Rust layer thin.
2. Parse defensively: skip unknown lines, never crash, never "repair" data.
3. Add a test with **synthetic** JSONL that reproduces the shape you support.
4. Do not include real prompts, project names, usernames, paths, tokens or
   code. See [docs/DATA_FORMATS.md](docs/DATA_FORMATS.md) for the checklist.
5. Preserve `startedAt`/`updatedAt` semantics and the `AgentSession` contract
   in `src/lib/types.ts`.
6. Bump `PARSER_VERSION` in `src/lib/cache.ts` if the parser output, message
   ids/order, titles, truncation or searchable text changes. The cache is
   disposable and rebuilds in the background, so there is no data migration to
   write.

If a real log is needed to understand a format, reduce it to the smallest
structural skeleton and replace every value.

## UI and internationalization

- Every user-visible string must exist in both English and Chinese.
- Add new keys to the `DictKey` type in `src/lib/i18n.ts` and to both
  dictionaries; TypeScript will fail if one is missing.
- Keep layouts usable at 900 px width (the desktop minimum) and in both
  themes.
- Respect `prefers-reduced-motion` for new animations.
- New interactive controls need a visible `:focus-visible` state.

## Documentation

- English is the primary language. The Chinese entry point lives under
  `docs/zh/`; keep its links working when pages move.
- Put user-facing documentation in `docs/guide/`; maintainer notes such as
  `docs/RELEASING.md` stay out of the published site via `srcExclude`.
- Screenshots and demo media must use synthetic fixture data, never real sessions.
  The current assets are `docs/assets/screenshot.png`, `docs/assets/demo.gif`
  and the localized variants in `docs/assets/` and `docs/public/`.
- Run `pnpm docs:build` before pushing; VitePress fails on broken internal
  links.

## What must never be committed

The repository is public. Treat every commit as permanent.

**Never commit:**

- Real agent logs or transcripts from `~/.claude`, `~/.codex`, `~/.cursor`,
  `~/.gemini`, or anywhere else.
- API keys, tokens, cookies, SSH keys, `.env` files, or credentials of any kind.
- Screenshots containing real prompts, project names, usernames, or paths.
- Local databases (`agent-archive.db*`), `exports/`, `coverage/`,
  `node_modules/`, `dist/`, `src-tauri/target/`, `src-tauri/gen/`, or
  `*.tsbuildinfo`.
- Machine-specific IDE settings or OS metadata (`.idea/`, `.DS_Store`,
  `Thumbs.db`).

**Safe to commit:** source, tests, synthetic fixtures, documentation
(including the VitePress config under `docs/.vitepress/`), brand assets that
are build inputs (`src-tauri/icons/*`, `src-tauri/app-icon.png`,
`scripts/make-icon.mjs`), lockfiles (`pnpm-lock.yaml`, `src-tauri/Cargo.lock`),
CI configuration, and shared editor settings under `.vscode/`.

`git status --short` should never show a path from the "never commit" list.
If a secret was committed, rotate it first; rewriting history alone is not
enough.

## License of contributions

By contributing you agree that your contribution is licensed under the
project's MIT license. Do not paste code you cannot license this way.
