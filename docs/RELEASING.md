# Releasing

This is a maintainer document. It is excluded from the public documentation
site.

## Version sources

The version must match in three files:

- `package.json` → `version`
- `src-tauri/tauri.conf.json` → `version`
- `src-tauri/Cargo.toml` → `[package] version`

`pnpm versions:check` fails if they diverge; `pnpm check` includes it.
`src-tauri/Cargo.lock` updates automatically on the next cargo build.

## Checklist

1. Update `CHANGELOG.md` under `## [Unreleased]`; move entries into a new
   `## [x.y.z] - YYYY-MM-DD` section and add the compare/release links.
2. Write `docs/releases/vX.Y.Z.md`. This file is both the public release-notes
   page and the body used for the GitHub Release, so keep it free of
   VitePress-only containers and use absolute links.
3. Bump the three version sources. For a pre-release, keep the `-alpha.N`
   suffix consistent across all three.
4. Run the full gate:
   ```bash
   pnpm install --frozen-lockfile
   pnpm check
   pnpm build
   pnpm docs:build
   cd src-tauri && cargo clippy --all-targets -- -D warnings && cargo test
   ```
5. Commit: `chore(release): prepare vX.Y.Z`.
6. Tag: `git tag -a vX.Y.Z -m "Agent Archive vX.Y.Z"`.
7. Push the commit and tag. `.github/workflows/release.yml` builds the
   installers, uploads them to a **draft** GitHub Release, and uses the app
   version for the release name. It also signs and uploads the updater
   packages, their `.sig` files and `latest.json`. The job fails early if the
   signing secrets are missing.
8. Download and inspect the assets, including `latest.json` and every
   signature. Apply the final notes:
   ```bash
   gh release edit vX.Y.Z --notes-file docs/releases/vX.Y.Z.md
   ```
9. Only after the notes and assets are correct:
   ```bash
   gh release edit vX.Y.Z --draft=false
   ```

## Installer matrix

`release.yml` builds:

| Runner | Target | Assets |
|---|---|---|
| `macos-latest` | `aarch64-apple-darwin` | macOS DMG for Apple Silicon |
| `macos-latest` | `x86_64-apple-darwin` | macOS DMG for Intel |
| `ubuntu-22.04` | x64 | AppImage, deb, rpm |
| `ubuntu-22.04-arm` | arm64 | AppImage, deb, rpm |
| `windows-latest` | x64 | NSIS installer and MSI |

`tauri-action` creates the draft release once and appends each job's assets.
If one platform fails, keep the release as a draft, fix the failure and ship a
new patch tag. Do not move or retag a published release.

## Updater artifacts and signing

The Tauri updater requires `bundle.createUpdaterArtifacts: true` and a
signing key. The public key lives in `src-tauri/tauri.conf.json`; the private
key and its password are GitHub Actions secrets:

- `TAURI_SIGNING_PRIVATE_KEY`
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`

`release.yml` passes both to `tauri-action` and enables
`uploadUpdaterJson: true` with `updaterJsonPreferNsis: true`. The action
uploads the platform update packages, their `.sig` files, and `latest.json`.

Before publishing a release:

1. Confirm `latest.json` exists in the draft release assets.
2. Confirm every supported platform has an entry and a non-empty signature.
3. Confirm each `url` downloads successfully.
4. Do not publish a release with a missing platform entry; `latest.json`
   validation can fail for every user.

v0.1.0 has no updater. v0.1.1 is the first version that can update itself;
v0.1.0 users must install it once manually. Keep the signing key stable:
changing the public key breaks updates for existing installations. If a key
must be rotated, sign a bridge release with the old key that embeds the new
public key, then switch.

Back up the encrypted private key and its password outside the repository
(for example, in a password manager). GitHub Actions secrets are not a
backup, and losing the key prevents existing installations from verifying
future updates.

## Documentation deployment

The VitePress site is deployed from this repository by Vercel:

- Build command: `pnpm docs:build`
- Output: `docs/.vitepress/dist`
- Config: `vercel.json`
- Every push to `main` produces a production deployment; pull requests get
  preview URLs.

Release notes should link to the production docs URL once it is known.

## OS code signing (not yet configured)

This is separate from the Tauri updater signing key. Unsigned builds trigger
SmartScreen on Windows and Gatekeeper on macOS. That is expected for v0.1.x
and must be stated in every release note. Planned approach:

- **Windows:** code signing certificate (EV or Azure Trusted Signing),
  configured through CI secrets and the Tauri Windows bundle settings.
- **macOS:** Developer ID Application certificate plus notarization
  (`APPLE_CERTIFICATE`, `APPLE_ID`, `APPLE_TEAM_ID`).
- **Linux:** sign repository metadata if a package repository is added.

## Hotfixes

- Branch from the release tag, fix, bump the patch version, and release
  normally.
- Do not move or re-tag a published release. Ship a new patch instead.
- If an artifact is broken, mark the release as pre-release or remove the
  broken asset, then publish a fixed patch.

## Rollback

- Unpublished drafts can simply be deleted.
- Published tags stay in place for reproducibility; a rollback is a new patch
  release that reverts the change.
