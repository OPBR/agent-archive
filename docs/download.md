---
pageClass: downloads
title: Download
description: Download Agent Archive for Windows, macOS and Linux, with Cloudflare mirror and GitHub fallback links.
---

# Download Agent Archive

Agent Archive runs on Windows, macOS and Linux. The files served from the
Cloudflare mirror are byte-for-byte copies of the GitHub release assets. The
mirror is provided for faster and more reliable access; GitHub Releases remains
the fallback.

The current release is **v0.7.3**. Builds are unsigned, so Windows SmartScreen
and macOS Gatekeeper will warn on first launch. If macOS reports that Agent
Archive is damaged, move the app to `/Applications` and clear its quarantine
flag with `xattr -dr com.apple.quarantine "/Applications/Agent Archive.app"`;
see [Getting started](/guide/getting-started#install-a-release) for details.

## Installers

| Platform | Cloudflare mirror | GitHub fallback |
|---|---|---|
| Windows x64 | [Setup `.exe`](https://dl.opbr.xyz/agent-archive/latest/windows-x64-setup.exe?v=0.7.3) · [`.msi`](https://dl.opbr.xyz/agent-archive/latest/windows-x64.msi?v=0.7.3) | [v0.7.3 release](https://github.com/OPBR/agent-archive/releases/tag/v0.7.3) |
| macOS Apple Silicon | [`.dmg`](https://dl.opbr.xyz/agent-archive/latest/macos-apple-silicon.dmg?v=0.7.3) | [v0.7.3 release](https://github.com/OPBR/agent-archive/releases/tag/v0.7.3) |
| macOS Intel | [`.dmg`](https://dl.opbr.xyz/agent-archive/latest/macos-intel.dmg?v=0.7.3) | [v0.7.3 release](https://github.com/OPBR/agent-archive/releases/tag/v0.7.3) |
| Linux x64 | [AppImage](https://dl.opbr.xyz/agent-archive/latest/linux-x64.AppImage?v=0.7.3) · [`.deb`](https://dl.opbr.xyz/agent-archive/latest/linux-x64.deb?v=0.7.3) · [`.rpm`](https://dl.opbr.xyz/agent-archive/latest/linux-x64.rpm?v=0.7.3) | [v0.7.3 release](https://github.com/OPBR/agent-archive/releases/tag/v0.7.3) |
| Linux arm64 | [AppImage](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.AppImage?v=0.7.3) · [`.deb`](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.deb?v=0.7.3) · [`.rpm`](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.rpm?v=0.7.3) | [v0.7.3 release](https://github.com/OPBR/agent-archive/releases/tag/v0.7.3) |

## Package managers

```powershell
# Windows
winget install --id OPBR.AgentArchive -e

# Windows (Scoop)
scoop bucket add opbr https://github.com/OPBR/scoop-bucket
scoop install agent-archive
```

```bash
# macOS
brew install --cask opbr/tap/agent-archive
```

You can also let a coding agent install and connect Agent Archive with the
[Agent installation skill](/guide/skill).

Release assets also include `agent-archive-<version>-windows-x64-portable.zip`,
standalone `aa` CLI binaries for Windows, macOS and Linux, and
`SHA256SUMS.txt` for verification. Find them on the
[GitHub release page](https://github.com/OPBR/agent-archive/releases).

The `/agent-archive/latest/` links always point to the newest published
release. The `?v=` suffix is a cache-buster, so your browser downloads the new
file instead of reusing an installer cached before the release. To install an
older version, use the GitHub release page for that tag.

## Which file should I choose?

- **Windows:** use the NSIS `.exe` installer for a normal install. The `.msi`
  is available for managed environments.
- **macOS:** choose Apple Silicon for M1/M2/M3/M4 Macs and Intel for older
  Macs.
- **Linux:** the AppImage is portable. The `.deb` and `.rpm` packages integrate
  with the system package manager.

Linux `.deb` and `.rpm` packages are not replaced by the in-app updater. Update
them through your package manager or download the new package manually.

## Updates

In-app updates check the manifest once silently at launch (v0.2.0 and later),
and whenever you choose **Check for updates**. Installing always
requires your confirmation; the app does not poll on a timer or download
automatically. v0.1.2 and later try the Cloudflare mirror first and fall back
to GitHub. v0.1.1 reads its manifest from GitHub. In every case, the update
package itself may be downloaded from the mirror. See
[Updating](/guide/updates) for details.

## If the mirror is unavailable

Use the GitHub release links above. The mirror and GitHub serve the same files;
you can compare the SHA-256 checksum of a downloaded file with the corresponding
GitHub asset if you want to verify the copy.

The mirror is hosted at `dl.opbr.xyz`. It is shared by several OPBR projects, so
Agent Archive lives under the `/agent-archive/` path. Other paths on that host
are not part of this project.
