---
title: Contributing
description: Development setup, quality gates, commit conventions and privacy rules for Agent Archive.
---

# Contributing

Thanks for helping. The full guide lives in
[CONTRIBUTING.md](https://github.com/OPBR/agent-archive/blob/main/CONTRIBUTING.md);
this page is the short version.

## Setup

```bash
pnpm install          # also installs the lefthook Git hooks
pnpm dev              # offline browser demo (empty state, no local files)
pnpm tauri:dev        # desktop app against real local logs
```

## Before opening a pull request

```bash
pnpm check            # oxlint, oxfmt --check, tsc, vitest, version sync
```

If you changed Rust, build the CLI sidecar first (Tauri's build script expects
`src-tauri/binaries/aa-<target-triple>` on a fresh checkout):

```bash
pnpm cli:build:sidecar
cd src-tauri
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
```

Documentation changes should also build:

```bash
pnpm docs:build
```

## Commits

[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) are
enforced by commitlint. Examples:

```text
feat(parsers): support Codex reasoning summaries
fix(ui): keep the scrollbar thumb visible in dark mode
docs: explain fixture redaction rules
```

Allowed scopes include `app`, `ui`, `i18n`, `parsers`, `cli`, `tauri`,
`build`, `deps`, `docs`, `test`, `ci` and `release`.

## Documentation language

English is the primary language. A Chinese entry point is maintained under
`docs/zh/`; user-facing app strings must exist in both languages.

## Privacy red lines

Never commit or attach:

- real agent logs or transcripts,
- API keys, tokens, cookies or `.env` files,
- screenshots with real prompts, project names or paths,
- local databases, exports, build output or IDE state.

Fixtures must be synthetic and structurally reduced. The
[redaction checklist](/DATA_FORMATS#redaction-checklist) lists exactly what to
replace.

## Community documents

- [Code of Conduct](https://github.com/OPBR/agent-archive/blob/main/CODE_OF_CONDUCT.md)
- [Security policy](https://github.com/OPBR/agent-archive/blob/main/SECURITY.md)
- [Architecture](/ARCHITECTURE)
- [Data formats](/DATA_FORMATS)
