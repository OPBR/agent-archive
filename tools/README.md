# Maintainer tools

Run these commands from the repository root. The desktop app and CLI do not import these tools.
For credentials, release order and recovery steps, see [Releasing](../docs/RELEASING.md).

## Download reports

```sh
node tools/stats/downloads.mjs --help
node tools/stats/downloads.mjs --json --markdown --out .local-ops/analytics/download-stats
```

The second command writes JSON and Markdown under the ignored local workspace.
GitHub asset counts measure downloads, not unique installations. Cloudflare mirror
data is optional. Keep credentials in the environment and reports out of Git.
The **Download stats** workflow remains available for manual runs.

## Mirror

```sh
node tools/mirror/mirror-release.mjs --mode dry-run --tag vX.Y.Z
node tools/mirror/prune-mirror.mjs --keep 4
```

Replace the example tag with an existing release. These commands preview changes.
Pruning with `--execute` deletes objects. Use the documented workflow for production.

## Release

The release workflows call these entry points under `tools/release/` directly.

| File | Purpose |
| --- | --- |
| `release-extras.mjs` | Standalone CLI and Windows portable archives |
| `updater-manifest.mjs` | Signed asset metadata for the desktop updater |
| `release-checksums.mjs` | Release checksums |
| `release-packages.mjs` | Package manager manifests |

Use `pnpm exec vitest run tools` for local tests without publishing.
