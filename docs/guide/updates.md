---
title: Updating Agent Archive
description: How update checks work, which platforms support in-app updates, and what the app sends to GitHub.
---

# Updating Agent Archive

Agent Archive can check for a newer version and install it without leaving the
app. Starting with v0.2.0, the desktop app
checks once, silently, at every launch and also lets you check manually. It
never downloads or installs an update without your action, and it does not
send telemetry. Builds after v0.1.1 check the Cloudflare mirror first and use
GitHub Releases as a fallback.

## Version status

| Version | Update behavior |
|---|---|
| v0.1.0 | No built-in updater. Download the latest installer and install it over your current version. |
| v0.1.1 | Choose **Check for updates** in the sidebar. The app reads `latest.json` from GitHub, verifies the update signature, installs it, and restarts. Update packages may already come from the Cloudflare mirror. |
| v0.1.2 | Manual check only. The app checks the Cloudflare mirror first, then GitHub Releases, verifies the update signature, installs it, and restarts. |
| v0.2.0 and later | The app checks the manifest once at launch, silently, and keeps the manual **Check for updates** action. A newer version shows a sidebar hint; installing still requires **Download and install**. The manifest comes from the Cloudflare mirror first, then GitHub Releases. |

If you are on v0.1.0, install v0.1.1 once manually. After that, later versions
can be installed from inside the app.

## How an update check works

1. The desktop app requests `latest.json` over HTTPS once after launch, or
   whenever you choose **Check for updates**.
2. The app compares the published version with your current version. The
   sidebar always shows the current version. If a newer version exists, the
   sidebar shows a **new version** card with the current and latest versions;
   choose **Update** to open the update dialog. The dialog shows the current
   version, latest version, release date and release notes. Release notes come
   from the manifest's per-version release notes and are shown in the app's
   active language (English or Chinese); switching the language in the app
   updates the notes immediately.
3. Choose **Download and install**. The app downloads the package for your
   platform and verifies the Tauri update signature. The package URL comes from
   `latest.json`, so mirrored manifests download from the mirror.
4. When installation finishes, the app restarts into the new version.

Closing the dialog does not install anything and keeps the sidebar hint until
a manual check confirms you are current or an install succeeds. If the launch
check fails or finds nothing new, nothing is shown;
errors are shown only for manual checks. The app does not poll on a timer and
never downloads in the background.

The update package is separate from the operating-system installer. A valid
update signature proves the package came from this project; it does not remove
Windows SmartScreen or macOS Gatekeeper warnings for unsigned builds.

::: info Fallback is limited to HTTP errors
Tauri only tries the next endpoint when the previous one returns a non-2XX
status. A DNS, TLS or timeout failure on the first endpoint does not
automatically fall back. If the mirror is unreachable, use the manual download
links on the [download page](/download).
:::

## What is sent

- Each check fetches `latest.json`; it does **not** include sessions, logs,
  prompts, project names, machine identifiers, account data or usage data.
  There is no persistent install ID and no query-string fingerprinting.
- Cloudflare or GitHub, as the host, may see your IP address and standard HTTP
  metadata, just as it would for any download.
- Desktop v0.2.0 and later make one manifest request per launch plus
  one per manual check or install attempt. v0.1.1 fetches the manifest from
  GitHub; later builds fetch it from the Cloudflare mirror first. Update
  packages may come from either host.
- There is no telemetry, analytics SDK or periodic polling.
- Maintainers may aggregate server-side request counts for `latest.json`
  separately from package downloads; these are request counts that
  approximate active installs, not unique users. See
  [Privacy and data](/guide/privacy#download-statistics).
- The browser demo (`pnpm dev`) and the CLI never check for updates.

See [Privacy and data](/guide/privacy) for the full model.

## Platform support

| Platform | In-app update | Notes |
|---|---|---|
| Windows x64 | Yes | The NSIS installer is preferred; MSI builds are also published. Closing the window hides to the tray; launching again focuses the existing window. |
| macOS Apple Silicon | Yes | Uses the `.app.tar.gz` update package. |
| macOS Intel | Yes | Uses the `.app.tar.gz` update package. |
| Linux x64 / arm64 (AppImage) | Yes | The AppImage is updated in place. |
| Linux x64 / arm64 (deb/rpm) | No | Update with your package manager or download the new package manually. |

## Manual update

If an update check fails, or you use a package type without in-app updates:

1. Open the [download page](/download) or
   [GitHub Releases](https://github.com/OPBR/agent-archive/releases).
2. Download the installer for your platform and architecture.
3. Install it over the current version. The local database in the app data
   directory is kept.
4. Start Agent Archive and run a scan if needed.

## Troubleshooting

### "No update available"

The latest published release may be the same version you are running, or a
new release may still be a draft. Try again after the release is published.

### The check fails

Check your network, proxy or firewall. The Cloudflare mirror (first choice in
later builds) and GitHub Releases must be reachable over HTTPS. A timeout on
the first endpoint may not fall back automatically; use the manual download
links on the [download page](/download) if the check keeps failing. A failed
launch check is silent by design; use **Check for updates** in the sidebar to
see the error.

### The install fails

The update signature may not match, the download may be incomplete, or the
package type may not support in-app updates. Download the installer manually
and install it over the current version.

### macOS says the app is damaged after manual installation

Unsigned macOS apps downloaded from the internet carry a quarantine flag, and
Gatekeeper may report **“Agent Archive” is damaged and can’t be opened** until
the flag is removed. Move the app to `/Applications` and run:

```bash
xattr -dr com.apple.quarantine "/Applications/Agent Archive.app"
```

Then open the app again. Only do this for the app downloaded from the official
release links. This is separate from the Tauri update signature; permanent
removal of Gatekeeper warnings requires Apple Developer ID signing and
notarization, which are planned.

### I use a `.deb` or `.rpm`

Those package types are not updated by the built-in updater. Use your package
manager or download the new package from GitHub Releases.

## Related

- [Getting started](/guide/getting-started)
- [Privacy and data](/guide/privacy)
- [FAQ](/guide/faq)
- [Release notes](/releases/v0.2.2)
