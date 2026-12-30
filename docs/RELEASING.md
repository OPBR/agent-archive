# Releasing

Run maintenance commands from the repository root. See the [tool index](../tools/README.md) for local checks and publishing commands.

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
2. Write `docs/releases/vX.Y.Z.md` and the matching
   `docs/zh/releases/vX.Y.Z.md`. Both pages start with
   `# Agent Archive vX.Y.Z`; the English page becomes the GitHub Release body
   and `latest.json` `notes` fallback, while both pages are embedded as
   `latest.json` `notes_i18n` for the in-app update dialog. Keep them free of
   VitePress-only containers and use absolute links. Add the Chinese page,
   both sidebars and a pair in `docs/.vitepress/i18n-routes.ts`; that map
   drives both the language switcher and the browser-language auto-redirect.
   The `i18n-routes` test fails if a listed source file is missing.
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
   packages and their `.sig` files, but leaves `latest.json` to the
   `mirror-assets` job so parallel builds cannot race. The job fails early if
   the signing secrets are missing.
8. Confirm the `mirror-assets` job succeeded. It runs
   `tools/release/updater-manifest.mjs --tag "$TAG"`, which replaces the draft
   release body with `docs/releases/vX.Y.Z.md`, builds one verified
   `latest.json` with `notes` and `notes_i18n` from both release-notes pages,
   uploads it, and checks the uploaded copy. It also uploads versioned assets
   to R2 and HEAD-verifies them, but does not publish the root manifest or the
   stable aliases while the release is a draft.
9. Download and inspect the assets, including `latest.json` and every
   signature. Confirm the draft release body contains the version-specific
   notes and that `latest.json` has `notes_i18n.en` and `notes_i18n.zh`; if
   the notes need a manual fix, update both docs pages and regenerate with:
   ```bash
   node tools/release/updater-manifest.mjs --tag vX.Y.Z
   ```
10. Only after the notes and assets are correct:
    ```bash
    gh release edit vX.Y.Z --draft=false
    ```
11. The `release: published` event runs `.github/workflows/mirror-release.yml`
    in `manifest` mode. It verifies versioned assets, publishes the stable
    aliases and `latest.json`, re-reads the public manifest, and then rewrites
    the GitHub `latest.json` to R2 URLs. Confirm the workflow passed and run
    the checks in "R2 mirror verification" below.
- The same event runs `.github/workflows/package-manifests.yml`, which updates
  `OPBR/scoop-bucket` (`bucket/agent-archive.json`), `OPBR/homebrew-tap`
  (`Casks/agent-archive.rb`) and opens an `OPBR.AgentArchive` PR against
  `microsoft/winget-pkgs` from `OPBR/winget-pkgs`. It requires secrets
  `RELEASE_BOT_TOKEN` and `WINGET_TOKEN`. The release must include the Windows
  portable zip, standalone `aa` platform binaries and `SHA256SUMS.txt`
  (produced by `tools/release/release-extras.mjs` and `tools/release/release-checksums.mjs`).
12. The same event runs `.github/workflows/docs-release.yml`, which POSTs to
    the Vercel Deploy Hook secret so the documentation site is rebuilt only
    after a release is public. `vercel.json` disables automatic production
    deployments for `main` (`git.deploymentEnabled.main = false`); pull-request
    preview deployments still work. One-time setup: in Vercel, open the docs
    project, go to **Settings → Git → Deploy Hooks**, create a hook named
    `release-docs` for branch `main`, and add its URL as the GitHub repository
    secret `VERCEL_DEPLOY_HOOK_URL`. To republish docs after a post-release
    documentation fix without cutting a new release, run the **Deploy docs**
    workflow manually (`gh workflow run docs-release.yml`).
13. Release notes must describe the current update-check behavior: v0.1.1 and
    v0.1.2 check only manually; v0.2.0 and later also make one silent
    manifest request at launch, show a sidebar hint, and still require
    **Download and install**. Mention that the browser demo and CLI stay
    network-free.

Mirror links use the form `.../agent-archive/latest/<file>?v=X.Y.Z`. The query
string is a cache-buster: without it, a browser that downloaded the previous
release from the same alias can keep serving the cached file for the alias
TTL. Bump `v=` on the mirror links in `docs/download.md`,
`docs/zh/download.md`, `README.md` and `README.zh-CN.md` when preparing a
release. Versioned R2 URLs and the updater manifest are unaffected.

## Installer matrix

`release.yml` builds:

| Runner | Target | Assets |
|---|---|---|
| `macos-latest` | `aarch64-apple-darwin` | macOS DMG for Apple Silicon |
| `macos-latest` | `x86_64-apple-darwin` | macOS DMG for Intel |
| `ubuntu-22.04` | x64 | AppImage, deb, rpm |
| `ubuntu-22.04-arm` | arm64 | AppImage, deb, rpm |
| `windows-latest` | x64 | NSIS installer and MSI |

Desktop platform notes:

- Windows builds use `src-tauri/tauri.windows.conf.json` to disable native
  decorations and render the custom title bar. That file must mirror the base
  window geometry; `scripts/platform-config.test.mjs` fails on drift.
- The Windows MSI uses `src-tauri/wix/main.wxs`, adapted from Tauri CLI
  2.13.1 under MIT. Review upstream template changes on CLI upgrades and
  retire the override once [Tauri #16642](https://github.com/tauri-apps/tauri/issues/16642)
  is fixed and verified. Both the Finish checkbox and updater use Explorer
  to open the installed app in the interactive desktop session. Direct
  launches from Windows Installer can propagate RedirectionGuard to the
  terminal and block user-created junctions with Windows error 448. The
  desktop app consumes no startup arguments, so the action deliberately
  passes only the installed executable to Explorer.
- On a Windows test machine, check a fresh MSI installation with Launch
  selected and an in-app MSI upgrade from the previous version. In each
  automatically opened window, start PowerShell in a test project with a
  pinned pnpm version and a user-created junction. Verify `pnpm --version`
  resolves the pinned version and `pnpm dev` reaches the test script before
  any manual restart. Confirm unchecking Launch leaves the app closed.
- The tray menu has English and Chinese labels from `set_tray_locale`; if tray
  creation fails (for example a Linux desktop without an AppIndicator host),
  closing the window exits normally instead of hiding.
- The single-instance plugin is registered first so relaunching focuses the
  existing window; check it does not conflict with updater `relaunch()` when a
  real update is installed.

`tauri-action` creates the draft release once and appends each job's assets.
If one platform fails, keep the release as a draft, fix the failure and ship a
new patch tag. Do not move or retag a published release.

## Updater artifacts and signing

The Tauri updater requires `bundle.createUpdaterArtifacts: true` and a
signing key. The public key lives in `src-tauri/tauri.conf.json`; the private
key and its password are GitHub Actions secrets:

- `TAURI_SIGNING_PRIVATE_KEY`
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`

`release.yml` passes both to `tauri-action` and sets
`uploadUpdaterJson: false` so parallel build jobs do not race while rewriting
`latest.json`. Each job uploads its signed update packages and `.sig` files;
the single `mirror-assets` job then runs
`node tools/release/updater-manifest.mjs --tag "$TAG"`. That script requires both
`docs/releases/vX.Y.Z.md` and `docs/zh/releases/vX.Y.Z.md`, updates the GitHub
Release body from the English page, builds `latest.json` with 15 platform
entries, `notes` (English fallback), and `notes_i18n` (`en` and `zh`), uploads
it, and verifies the uploaded manifest. The app reads `notes_i18n` from the raw
update metadata and displays the notes in the active UI language.

Before publishing a release:

1. Confirm the draft release body is the version's English release notes.
2. Confirm `latest.json` exists in the draft release assets.
3. Confirm every supported platform has an entry and a non-empty signature.
4. Confirm `notes_i18n.en`, `notes_i18n.zh`, and `notes` are version-specific
   and not empty.
5. Confirm each `url` downloads successfully.
6. Do not publish a release with a missing platform entry; `latest.json`
   validation can fail for every user.

v0.1.0 has no updater. v0.1.1 is the first version that can update itself;
v0.1.0 users must install it once manually. Keep the signing key stable:
changing the public key breaks updates for existing installations. If a key
must be rotated, sign a bridge release with the old key that embeds the new
public key, then switch.

v0.2.0 and later builds add a silent update-manifest request at desktop launch and
keep manual checks (ADR 0004). Before shipping a release with this behavior,
verify the Windows desktop build launches, shows the custom title bar in light
and dark themes, hides to the tray on close, restores from the tray, quits
cleanly, refuses a second instance, and exports both one session and all
sessions to a chosen folder. Export writes files through Rust `write_export`
into the folder picked in the system dialog; the browser demo cannot scan
local logs, so it shows an empty state.

Back up the encrypted private key and its password outside the repository
(for example, in a password manager). GitHub Actions secrets are not a
backup, and losing the key prevents existing installations from verifying
future updates.

## R2 mirror (downloads and updates)

Release assets are mirrored to Cloudflare R2 behind the shared host
`dl.opbr.xyz`. Agent Archive owns the `agent-archive/` object prefix in the
shared `opbr-downloads` bucket; other projects use their own prefixes. Do not
write outside `agent-archive/`.

Object layout:

```text
agent-archive/latest.json                  # updater manifest, bypass cache
agent-archive/releases/<tag>/<asset>       # immutable, 1 year cache
agent-archive/latest/<stable alias>        # download page, 5 min cache
```

Required GitHub Actions secrets: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
`R2_SECRET_ACCESS_KEY`, `R2_BUCKET` (`opbr-downloads`). The script reads them
from the environment and never prints them.

Two-phase publication:

1. `release.yml` → `mirror-assets` runs `node tools/mirror/mirror-release.mjs
   --mode assets --tag "$TAG"` while the release is a draft. It uploads only
   versioned assets and HEAD-verifies each object.
2. `mirror-release.yml` runs after `release: published` in `manifest` mode.
   It requires a non-draft release, verifies or uploads missing versioned
   assets, copies the stable aliases, uploads and re-reads `latest.json`, then
   rewrites the GitHub `latest.json` asset. GitHub is replaced only after R2
   verification passes.

Do not publish a root `latest.json` or stable alias while the release is still
a draft. Otherwise clients on the first-endpoint manifest can see a version
whose assets are incomplete.

Manual runs:

```bash
# Backfill or retry everything for a tag (after the release is public)
gh workflow run mirror-release.yml --repo OPBR/agent-archive \
  -f tag=vX.Y.Z -f mode=all

# Re-publish only the manifest and aliases
gh workflow run mirror-release.yml --repo OPBR/agent-archive \
  -f tag=vX.Y.Z -f mode=manifest

# Local plan without R2 credentials
node tools/mirror/mirror-release.mjs --mode dry-run --tag vX.Y.Z

# After bucket, domain and secrets exist: write, read back and delete a probe
gh workflow run mirror-release.yml --repo OPBR/agent-archive -f mode=self-test
```

The `release: published` trigger only works once this workflow exists on the
default branch. Use `workflow_dispatch` for the v0.1.1 backfill.

### v0.1.1 backfill exception

v0.1.1 embeds a GitHub-only manifest endpoint. Rewriting its published
`latest.json` to R2 URLs is allowed and is the only change to already-published
release assets. It means v0.1.1 still fetches the manifest from GitHub but
downloads the package from R2; if R2 is unreachable, the in-app update cannot
complete until it recovers, although GitHub assets remain available for manual
download. Run the backfill with `mode=all` and verify before relying on
`dl.opbr.xyz` links.

### Pruning old release assets

The in-app updater only reads the current `latest.json`, so versioned objects
under `agent-archive/releases/<old-tag>/` are not needed after the stable
aliases and manifest move on. After every successful mirror manifest update
(including a `release: published` run), `mirror-release.yml` automatically
runs `node tools/mirror/prune-mirror.mjs --keep 4 --execute`, retaining the newest
four semver release tags plus the tag referenced by the live
`agent-archive/latest.json`. Old GitHub Releases remain available as the
fallback. The manual workflow remains available for ad-hoc dry runs or
cleanup:

```bash
# Dry run: list old tags and releasable bytes, delete nothing
gh workflow run prune-mirror.yml --repo OPBR/agent-archive \
  -f keep=4 -f dry_run=true

# Execute only after reviewing a dry-run output
gh workflow run prune-mirror.yml --repo OPBR/agent-archive \
  -f keep=4 -f dry_run=false
```

The script protects non-semver tag prefixes and only deletes keys under
`agent-archive/releases/<old-tag>/`. It never touches
`agent-archive/latest.json`, `agent-archive/latest/*` aliases, or any other
prefix in the shared bucket. Locally, `node tools/mirror/prune-mirror.mjs --keep 4` prints the
same plan (dry run by default); add `--execute` to delete, with the four R2
environment variables set.

### R2 mirror verification

```bash
curl -fsS 'https://dl.opbr.xyz/agent-archive/latest.json?cb=0'
curl -fsSI -H 'Accept: application/octet-stream' \
  'https://dl.opbr.xyz/agent-archive/releases/vX.Y.Z/<asset>'
curl -fsSI 'https://dl.opbr.xyz/agent-archive/latest/windows-x64-setup.exe'
```

- The manifest version matches the tag, `notes_i18n.en` and `notes_i18n.zh`
  are the current release's notes, and every URL starts with
  `https://dl.opbr.xyz/agent-archive/releases/<tag>/`.
- Every unique manifest URL returns 200/206 with the expected size.
- All ten stable aliases exist; `.sig` files have non-empty signatures.
- `Cache-Control` matches the table: `latest.json` bypass/short, versioned
  assets immutable, aliases 5 minutes.
- `https://github.com/OPBR/agent-archive/releases/latest/download/latest.json`
  contains R2 URLs after the rewrite. Use `gh api` if the CDN is stale.

## Download statistics (maintainers)

After a release has been live for a while, generate a private report:

```bash
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ZONE_ID=... \
  node tools/stats/downloads.mjs
```

Or run **Download stats** in GitHub Actions (`workflow_dispatch`). The workflow
uploads JSON/Markdown artifacts and appends the report to the job summary.
Without Cloudflare secrets it reports GitHub only and prints a warning; missing
secrets never fail the job. Cloudflare requests for
`<prefix>/latest.json` are reported separately as **update manifest checks**
(launch-time plus manual checks; approximate active installs, not unique users)
and are excluded from asset download totals and unclassified requests. See
[ADR 0003](https://github.com/OPBR/agent-archive/blob/main/docs/DECISIONS/0003-server-side-download-stats.md)
and [ADR 0004](https://github.com/OPBR/agent-archive/blob/main/docs/DECISIONS/0004-startup-update-check-and-tray.md)
for the definitions.
Never paste tokens into a shell history you share; use environment variables or
the Actions secrets UI.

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
