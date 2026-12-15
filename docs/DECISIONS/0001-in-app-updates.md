# ADR 0001: In-app updates through the Tauri updater

- **Status:** Accepted (hosting surface extended by ADR 0002; manual-only check policy superseded by ADR 0004)
- **Date:** 2026-12-12
- **Deciders:** Agent Archive maintainers

> **Update (2026-12-15):** ADR 0004 adds one silent update-manifest check at
> desktop launch while keeping manual checks and explicit install. The updater
> plugin, signed packages, trust chain and hosting described here are unchanged.
> The "manual-only, no polling" policy below is superseded by ADR 0004.

## Context

v0.1.0 ships unsigned installers with no update mechanism. Every upgrade
requires visiting GitHub Releases, finding the right asset, downloading it and
installing it over the current version. This is slow and easy to get wrong,
especially for users who do not know their architecture.

Adding an updater is not only a convenience change. The project currently
promises "no network" in several documents. A Tauri updater makes an outbound
HTTPS request, so the privacy wording, the release process and the security
model must change together. The updater also needs its own signing key,
separate from Windows Authenticode and macOS Developer ID/notarization.

The relevant constraints are:

- Windows, macOS and Linux AppImage must be supported.
- `deb`/`rpm` packages cannot be updated by the built-in Tauri updater.
- Update checks must not upload sessions, logs, prompts or telemetry.
- The project has no server; GitHub Releases is the only hosting surface at the
  time of this decision (ADR 0002 later adds a Cloudflare R2 mirror).
- A lost signing key would strand existing installations.
- v0.1.0 has no updater and cannot bootstrap itself.

## Decision

Adopt `tauri-plugin-updater` and `tauri-plugin-process`, publish signed update
artifacts through GitHub Releases, and expose a **manual** "Check for updates"
action in the desktop app starting with v0.1.1. The app fetches
`latest.json`, verifies the update package signature with the embedded public
key, installs the update and relaunches. It does not poll in the background in
v0.1.1. ADR 0002 keeps this updater and adds a Cloudflare R2 mirror in front of
GitHub Releases; the signature and trust chain are unchanged.

## Consequences

- **Positive:** users can update without leaving the app; signed packages
  prevent tampering; the release process remains GitHub-only; the browser demo
  and CLI stay network-free.
- **Negative / costs:** the app now has an explicit network path and must
  document it; the signing key must be backed up; `deb`/`rpm` users still need
  manual updates; unsigned OS builds still trigger SmartScreen/Gatekeeper.
- **Follow-up work:** add an ADR-compliant update UI, GitHub Secrets, release
  verification, privacy wording, and a one-time manual bootstrap for v0.1.0
  users. Consider an opt-in background check in a later release.
- **What would make us revisit this:** GitHub Releases becoming unreliable for
  a large share of users; a need for staged rollouts; or a decision to host
  update metadata ourselves.

## Alternatives considered

| Option | Why not |
|---|---|
| Keep manual GitHub downloads | Simple and network-free, but error-prone for users and does not scale across five platform targets. |
| Background automatic updates in v0.1.1 | Conflicts with the current privacy positioning and adds failure modes before the update path is proven. |
| Self-hosted update server | Adds hosting, availability and privacy obligations; GitHub Releases already provides signed assets and `latest.json`. |
| Vercel mirror as the primary endpoint | Risks `latest.json` and binaries drifting out of sync; can be added later as a fallback if GitHub reachability is a real problem. |
| Only support AppImage on Linux | The updater already works there; `deb`/`rpm` remain documented manual paths rather than a blocker. |

## References

- [Tauri updater plugin](https://v2.tauri.app/plugin/updater/)
- [Tauri process plugin](https://v2.tauri.app/plugin/process/)
- [tauri-action](https://github.com/tauri-apps/tauri-action)
- [ADR 0002: Cloudflare R2 mirror](/DECISIONS/0002-r2-release-mirror)
- [Updating Agent Archive](/guide/updates)
- [Privacy and data](/guide/privacy)

## 中文摘要

采用 Tauri 官方 updater 与 process 插件，从 v0.1.1 起提供**手动**检查更新：
应用从 GitHub Releases 读取 `latest.json`，校验更新签名后安装并重启。v0.1.1
不做后台轮询；v0.1.0 用户需要手动安装一次 v0.1.1。更新签名私钥只放在本机
安全存储和 GitHub Secrets，不进入仓库。Linux 仅承诺 AppImage 应用内更新，
`deb`/`rpm` 继续通过包管理器或手动下载更新。浏览器演示和 CLI 不检查更新。
