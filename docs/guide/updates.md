---
title: Updating Agent Archive
description: How update checks work, which platforms support in-app updates, and what the app sends to GitHub.
---

# Updating Agent Archive

Agent Archive can check for a newer version and install it without leaving the
app. Update checks are **manual and explicit**: the app does not check in the
background, and it does not send telemetry. Starting with the next builds
after v0.1.1, the app checks a Cloudflare mirror first and uses GitHub Releases
as a fallback.

## Version status

| Version | Update behavior |
|---|---|
| v0.1.0 | No built-in updater. Download the latest installer and install it over your current version. |
| v0.1.1 | Choose **Check for updates** in the sidebar. The app reads `latest.json` from GitHub, verifies the update signature, installs it, and restarts. Update packages may already come from the Cloudflare mirror. |
| v0.1.2 and later | The app checks the Cloudflare mirror first, then GitHub Releases, verifies the update signature, installs it, and restarts. |

If you are on v0.1.0, install v0.1.1 once manually. After that, later versions
can be installed from inside the app.

## How an update check works

1. Choose **Check for updates** in the sidebar.
2. The app requests `latest.json` over HTTPS. v0.1.1 reads it from GitHub
   Releases; later builds try the Cloudflare mirror first and then GitHub.
3. If a newer version exists, the app shows its version, date and release
   notes.
4. Choose **Download and install**. The app downloads the package for your
   platform and verifies the Tauri update signature. The package URL comes from
   `latest.json`, so mirrored manifests download from the mirror.
5. When installation finishes, the app restarts into the new version.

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

- The request fetches `latest.json`; it does **not** include sessions, logs,
  prompts, project names, machine identifiers, account data or usage data.
- Cloudflare or GitHub, as the host, may see your IP address and standard HTTP
  metadata, just as it would for any download.
- v0.1.1 fetches the manifest from GitHub; later builds fetch it from the
  Cloudflare mirror first. Update packages may come from either host.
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
links on the [download page](/download) if the check keeps failing.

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
