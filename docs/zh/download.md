---
pageClass: downloads
title: 下载
description: 下载适用于 Windows、macOS 和 Linux 的 Agent Archive，提供 Cloudflare 镜像与 GitHub 备用链接。
---

# 下载 Agent Archive

Agent Archive 支持 Windows、macOS 和 Linux。Cloudflare 镜像提供的文件与
GitHub Release 资产完全一致；镜像用于提升下载速度和稳定性，GitHub Releases
仍然是备用入口。

当前版本为 **v0.7.3**。安装包尚未签名，Windows SmartScreen 和 macOS
Gatekeeper 会在首次启动时提示。如果 macOS 提示 Agent Archive 已损坏，请把
应用移到 `/Applications`，并用
`xattr -dr com.apple.quarantine "/Applications/Agent Archive.app"` 清除隔离
属性；详见[快速开始](/zh/guide/getting-started#安装)。

## 安装包

| 平台 | Cloudflare 镜像 | GitHub 备用 |
|---|---|---|
| Windows x64 | [安装器 `.exe`](https://dl.opbr.xyz/agent-archive/latest/windows-x64-setup.exe?v=0.7.3) · [`.msi`](https://dl.opbr.xyz/agent-archive/latest/windows-x64.msi?v=0.7.3) | [v0.7.3 发布页](https://github.com/OPBR/agent-archive/releases/tag/v0.7.3) |
| macOS Apple Silicon | [`.dmg`](https://dl.opbr.xyz/agent-archive/latest/macos-apple-silicon.dmg?v=0.7.3) | [v0.7.3 发布页](https://github.com/OPBR/agent-archive/releases/tag/v0.7.3) |
| macOS Intel | [`.dmg`](https://dl.opbr.xyz/agent-archive/latest/macos-intel.dmg?v=0.7.3) | [v0.7.3 发布页](https://github.com/OPBR/agent-archive/releases/tag/v0.7.3) |
| Linux x64 | [AppImage](https://dl.opbr.xyz/agent-archive/latest/linux-x64.AppImage?v=0.7.3) · [`.deb`](https://dl.opbr.xyz/agent-archive/latest/linux-x64.deb?v=0.7.3) · [`.rpm`](https://dl.opbr.xyz/agent-archive/latest/linux-x64.rpm?v=0.7.3) | [v0.7.3 发布页](https://github.com/OPBR/agent-archive/releases/tag/v0.7.3) |
| Linux arm64 | [AppImage](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.AppImage?v=0.7.3) · [`.deb`](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.deb?v=0.7.3) · [`.rpm`](https://dl.opbr.xyz/agent-archive/latest/linux-arm64.rpm?v=0.7.3) | [v0.7.3 发布页](https://github.com/OPBR/agent-archive/releases/tag/v0.7.3) |

## 包管理器

```powershell
# Windows
winget install --id OPBR.AgentArchive -e

# Windows（Scoop）
scoop bucket add opbr https://github.com/OPBR/scoop-bucket
scoop install agent-archive
```

```bash
# macOS
brew install --cask opbr/tap/agent-archive
```

也可以让编程智能体通过[安装 Skill](/zh/guide/skill) 自动安装并接入 MCP。

发布资产还包括 `agent-archive-<version>-windows-x64-portable.zip`、Windows/macOS/Linux
独立 `aa` CLI 二进制和 `SHA256SUMS.txt`，可在
[GitHub 发布页](https://github.com/OPBR/agent-archive/releases)查看。

`/agent-archive/latest/` 链接始终指向最新正式版本。链接中的 `?v=` 后缀用于
绕过缓存，避免浏览器继续复用发布前缓存的旧安装包；如需安装旧版本，请使用
对应 tag 的 GitHub Release 页面。

## 应该选哪个文件？

- **Windows：** 普通安装请使用 NSIS `.exe` 安装器；托管环境可以选择 `.msi`。
- **macOS：** M1/M2/M3/M4 芯片选择 Apple Silicon；较旧的 Intel Mac 选择
  Intel。
- **Linux：** AppImage 便携易用；`.deb` 和 `.rpm` 可以接入系统包管理器。

Linux 的 `.deb` 和 `.rpm` 不会被应用内更新器替换，请使用包管理器更新，或
手动下载新安装包。

## 更新

v0.2.0 及之后的版本每次启动会静默检查一次更新清单，也可以随时点击
**检查更新**；安装始终需要你确认，应用不会定时轮询或自动下载。v0.1.2 及之后
的版本优先访问 Cloudflare 镜像，失败时回退到 GitHub；v0.1.1 从 GitHub 读取
清单。无论哪种情况，更新包本身都可能从镜像下载。详见
[更新应用](/zh/guide/updates)。

## 镜像不可用时

请使用上表中的 GitHub 发布页链接。镜像和 GitHub 提供的是同一批文件；如需
校验，可以比较下载文件的 SHA-256 与 GitHub 资产的校验值。

镜像域名为 `dl.opbr.xyz`，由多个 OPBR 项目共用，因此 Agent Archive 位于
`/agent-archive/` 路径下。该域名下的其他路径不属于本项目。
