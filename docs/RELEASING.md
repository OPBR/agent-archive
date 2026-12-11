# Releasing

## Version sources

The version must match in three files:

- `package.json` → `version`
- `src-tauri/tauri.conf.json` → `version`
- `src-tauri/Cargo.toml` → `[package] version`

`pnpm versions:check` fails if they diverge; `pnpm check` includes it.
`src-tauri/Cargo.lock` updates automatically on the next cargo build.

## Checklist

1. Update `CHANGELOG.md` under `## [Unreleased]`; move entries into a new
   `## [x.y.z] - YYYY-MM-DD` section.
2. Bump the three version sources. For a pre-release, keep the `-alpha.N`
   suffix consistent across all three.
3. Run the full gate:
   ```bash
   pnpm install --frozen-lockfile
   pnpm check
   pnpm build
   cd src-tauri && cargo clippy --all-targets -- -D warnings && cargo test
   ```
4. Commit: `chore(release): prepare vX.Y.Z`.
5. Tag: `git tag -a vX.Y.Z -m "Agent Archive vX.Y.Z"`.
6. Push the commit and tag. `.github/workflows/release.yml` builds macOS,
   Linux and Windows bundles and creates a **draft** GitHub Release.
7. Review the draft, verify the artifacts, then publish.

## Signing (not yet configured)

Unsigned builds trigger SmartScreen on Windows and Gatekeeper on macOS.
Planned approach:

- **Windows:** code signing certificate (EV or Azure Trusted Signing),
  configured through CI secrets and `bundle.windows.certificateThumbprint`.
- **macOS:** Developer ID Application certificate plus notarization
  (`APPLE_CERTIFICATE`, `APPLE_ID`, `APPLE_TEAM_ID`).
- **Linux:** sign repository metadata if a package repository is added.

Until signing exists, release notes must say the builds are unsigned.

## Hotfixes

- Branch from the release tag, fix, bump patch version, and release normally.
- Do not move or re-tag a published release. Ship a new patch instead.
- If an artifact is broken, mark the release as pre-release or remove the
  broken asset, then publish a fixed patch.

## Rollback

- Unpublished drafts can simply be deleted.
- Published tags stay in place for reproducibility; a rollback is a new
  patch release that reverts the change.
