---
title: 更新 Agent Archive
description: 应用内更新如何工作、哪些平台支持，以及检查更新时会向 GitHub 发送什么。
---

# 更新 Agent Archive

Agent Archive 可以检查 GitHub Releases 上的新版本，并在应用内完成安装。
更新检查是**手动、显式**的：应用不会在后台检查，也不会上报遥测。

## 版本状态

| 版本 | 更新方式 |
|---|---|
| v0.1.0 | 没有内置更新器。下载最新安装包，覆盖安装当前版本。 |
| v0.1.1 及以后 | 在侧边栏点击 **检查更新**。应用会访问 GitHub Releases、校验更新签名、安装并重启。 |

如果你还在 v0.1.0，请先手动安装一次 v0.1.1；之后的版本可以在应用内更新。

## 检查更新的流程

1. 在侧边栏点击 **检查更新**。
2. 应用通过 HTTPS 读取 GitHub Releases 上的 `latest.json`。
3. 如果有新版本，应用显示版本号、日期和更新说明。
4. 点击 **下载并安装**。应用下载对应平台的更新包，并校验 Tauri 更新签名。
5. 安装完成后，应用重启进入新版本。

更新包与操作系统安装包是两件事。有效的更新签名证明更新包来自本项目，但
不会消除未签名构建触发的 Windows SmartScreen 或 macOS Gatekeeper 提示。

## 会发送什么

- 请求只读取 `latest.json`，**不包含**会话、日志、提问、项目名、机器标识、
  账号信息或使用数据。
- GitHub 作为托管方，会像任何下载一样看到你的 IP 地址和常规 HTTP 信息。
- 没有遥测、统计分析或后台轮询。
- 浏览器演示（`pnpm dev`）和 CLI 不会检查更新。

完整说明见[隐私与数据](/zh/guide/privacy)。

## 平台支持

| 平台 | 应用内更新 | 说明 |
|---|---|---|
| Windows x64 | 支持 | 优先使用 NSIS 安装器，同时发布 MSI。 |
| macOS Apple Silicon | 支持 | 使用 `.app.tar.gz` 更新包。 |
| macOS Intel | 支持 | 使用 `.app.tar.gz` 更新包。 |
| Linux x64 / arm64（AppImage） | 支持 | 直接更新 AppImage。 |
| Linux x64 / arm64（deb/rpm） | 不支持 | 使用包管理器或手动下载新安装包。 |

## 手动更新

如果检查更新失败，或者你使用的包类型不支持应用内更新：

1. 打开 [GitHub Releases](https://github.com/OPBR/agent-archive/releases)。
2. 下载对应平台和架构的安装包。
3. 覆盖安装当前版本。应用数据目录中的本地数据库会保留。
4. 启动 Agent Archive，必要时重新扫描。

## 常见问题

### 提示“已是最新版本”

当前已发布的最新版本可能就是你正在使用的版本，或者新版本仍是草稿。
等 Release 正式发布后再试。

### 检查更新失败

检查网络、代理或防火墙，确认可以访问 GitHub Releases 的 HTTPS 地址。也可以
随时从 Releases 页面手动更新。

### 安装失败

可能是更新签名不匹配、下载不完整，或当前包类型不支持应用内更新。请手动
下载安装包并覆盖安装。

### 我使用的是 `.deb` 或 `.rpm`

这两种包不由内置更新器更新。请使用包管理器，或从 GitHub Releases 下载新的
安装包。

## 相关链接

- [快速开始](/zh/guide/getting-started)
- [隐私与数据](/zh/guide/privacy)
- [常见问题](/zh/faq)
- [v0.1.1 发布说明](/zh/releases/v0.1.1)
