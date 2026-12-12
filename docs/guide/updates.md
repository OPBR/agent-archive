---
title: Updating Agent Archive
description: How update checks work, which platforms support in-app updates, and what the app sends to GitHub.
---

# Updating Agent Archive

Agent Archive can check GitHub Releases for a newer version and install it
without leaving the app. Update checks are **manual and explicit**: the app
does not check in the background, and it does not send telemetry.

## Version status

| Version | Update behavior |
|---|---|
| v0.1.0 | No built-in updater. Download the latest installer and install it over your current version. |
| v0.1.1 and later | Choose **Check for updates** in the sidebar. The app checks GitHub Releases, verifies the update signature, installs it, and restarts. |

If you are on v0.1.0, install v0.1.1 once manually. After that, later versions
can be installed from inside the app.

## How an update check works

1. Choose **Check for updates** in the sidebar.
2. The app requests `latest.json` from GitHub Releases over HTTPS.
3. If a newer version exists, the app shows its version, date and release
   notes.
4. Choose **Download and install**. The app downloads the package for your
   platform and verifies the Tauri update signature.
5. When installation finishes, the app restarts into the new version.

The update package is separate from the operating-system installer. A valid
update signature proves the package came from this project; it does not remove
Windows SmartScreen or macOS Gatekeeper warnings for unsigned builds.

## What is sent

- The request fetches `latest.json`; it does **not** include sessions, logs,
  prompts, project names, machine identifiers, account data or usage data.
- GitHub, as the host, may see your IP address and standard HTTP metadata,
  just as it would for any download.
- There is no telemetry, analytics or background polling.
- The browser demo (`pnpm dev`) and the CLI never check for updates.

See [Privacy and data](/guide/privacy) for the full model.

## Platform support

| Platform | In-app update | Notes |
|---|---|---|
| Windows x64 | Yes | The NSIS installer is preferred; MSI builds are also published. |
| macOS Apple Silicon | Yes | Uses the `.app.tar.gz` update package. |
| macOS Intel | Yes | Uses the `.app.tar.gz` update package. |
| Linux x64 / arm64 (AppImage) | Yes | The AppImage is updated in place. |
| Linux x64 / arm64 (deb/rpm) | No | Update with your package manager or download the new package manually. |

## Manual update

If an update check fails, or you use a package type without in-app updates:

1. Open [GitHub Releases](https://github.com/OPBR/agent-archive/releases).
2. Download the installer for your platform and architecture.
3. Install it over the current version. The local database in the app data
   directory is kept.
4. Start Agent Archive and run a scan if needed.

## Troubleshooting

### "No update available"

The latest published release may be the same version you are running, or a
new release may still be a draft. Try again after the release is published.

### The check fails

Check your network, proxy or firewall. GitHub Releases must be reachable over
HTTPS. You can always update manually from the Releases page.

### The install fails

The update signature may not match, the download may be incomplete, or the
package type may not support in-app updates. Download the installer manually
and install it over the current version.

### I use a `.deb` or `.rpm`

Those package types are not updated by the built-in updater. Use your package
manager or download the new package from GitHub Releases.

## Related

- [Getting started](/guide/getting-started)
- [Privacy and data](/guide/privacy)
- [FAQ](/guide/faq)
- [Release notes](/releases/v0.1.1)
