---
title: 快速开始
description: 安装或更新 Agent Archive，完成第一次本地扫描，并了解空状态的说明。
---

# 快速开始

Agent Archive 是一个桌面应用，用来检索和导出各种 AI 编程智能体保存在本机的
会话日志。

## 安装

最快的方式是使用包管理器：

```powershell
winget install --id OPBR.AgentArchive -e
```

```powershell
scoop bucket add opbr https://github.com/OPBR/scoop-bucket
scoop install agent-archive
```

```bash
brew install --cask opbr/tap/agent-archive
```

Homebrew cask 会在安装时自动清除本应用的隔离属性，因此通过 Homebrew 安装不会再
出现“已损坏，无法打开”的提示。直接下载 `.dmg` 安装仍需使用下方警告中的
`xattr` 命令。

也可以让编程智能体通过[安装 Skill](/zh/guide/skill) 自动安装并接入本地 MCP。
直接下载请使用[下载页](/zh/download)，页面同时提供 Cloudflare 镜像和
GitHub Releases 备用链接以及各平台文件列表。

| 平台 | 安装包 |
|---|---|
| Windows x64 | NSIS `.exe` 安装器、`.msi` |
| macOS Apple Silicon | `.dmg` |
| macOS Intel | `.dmg` |
| Linux x64 / arm64 | `.AppImage`、`.deb`、`.rpm` |

::: warning 安装包尚未签名
当前安装包没有代码签名，Windows SmartScreen 和 macOS Gatekeeper 会在首次启动时
提示风险。

- **Windows**：选择 **更多信息 → 仍要运行**。
- **macOS**：如果需要，右键点击应用并选择 **打开**，或在
  **系统设置 → 隐私与安全性** 中选择 **仍要打开**。如果系统提示
  **“Agent Archive”已损坏，无法打开**，请先把应用移到 `/Applications`，
  清除隔离属性后再打开：

  ```bash
  xattr -dr com.apple.quarantine "/Applications/Agent Archive.app"
  ```

  请只对从官方发布链接下载的安装包执行该命令。
:::

## 更新

v0.1.0 没有内置更新器。如果你还在 v0.1.0，请从[下载页](/zh/download)或
[GitHub Releases](https://github.com/OPBR/agent-archive/releases) 下载
v0.1.1，覆盖安装当前版本即可；本地数据库会保留。

从 v0.1.1 起，在侧边栏点击 **检查更新**，查看版本说明后下载并重启。
v0.2.0 及之后的版本每次启动还会静默检查一次，发现新版本时在侧边栏
显示提示；应用不会定时轮询，仍需你确认才会安装。平台支持与隐私说明见
[更新 Agent Archive](/zh/guide/updates)。

## 卸载

源智能体日志永远不会被触碰；卸载应用后本地索引/缓存可能仍保留在应用数据目录。

- **macOS（Homebrew）：**

  ```bash
  brew uninstall --cask agent-archive
  # 可选：同时删除应用数据和缓存
  brew uninstall --cask --zap agent-archive
  # 可选：移除 tap
  brew untap opbr/tap
  ```

- **Windows（winget）：** `winget uninstall --id OPBR.AgentArchive`
- **Windows（Scoop）：** `scoop uninstall agent-archive`；可选
  `scoop bucket rm opbr`
- **Windows 安装器：** 在“设置 → 应用”中卸载 **Agent Archive**
- **Linux：** 移除 `.deb`/`.rpm` 包或删除 AppImage；如果由 Skill 脚本安装，
  同时删除 `~/.local/bin/aa` / `~/.local/bin/agent-archive.AppImage`。

如需手动删除本地索引，应用数据位置：

- macOS：`~/Library/Application Support/dev.agentarchive.app`、
  `~/Library/Caches/dev.agentarchive.app`
- Windows：`%APPDATA%\dev.agentarchive.app`、`%LOCALAPPDATA%\dev.agentarchive.app`
- Linux：`~/.local/share/dev.agentarchive.app`

## 首次启动

首次使用桌面版时，应用会在扫描本机记录的同时打开「使用指南」。可以跳过引导，
也可以选择感兴趣的章节直接体验功能。以后可从侧栏搜索框上方重新打开「使用指南」。
旁边的「数据洞察」支持按日期、助手和项目筛选本机活动、打开相关会话和查看年度报告。

1. 打开 Agent Archive。首次启动会自动扫描本机智能体日志（只读）。
2. 如果暂时没有日志，应用会显示空状态；在受支持的智能体里开始对话后点击
   **重新扫描**。状态栏会显示找到的会话数量。
3. 在时间线中选择项目或会话，按 `/` 搜索，或打开会话视图。
4. 关闭窗口时，如果系统托盘可用，应用会隐藏到托盘；可通过托盘菜单恢复窗口
   或退出。Windows 上的自绘标题栏会跟随应用的浅色/深色主题。

应用只读取白名单内的智能体日志：JSONL 记录、Gemini 聊天文件、DeepSeek
Harness 代际文件，以及只读的 OpenCode/Copilot SQLite 数据库。无法解析的日志
会被跳过，而不是让扫描失败。完整的数据说明见[隐私与数据](/zh/guide/privacy)。

## 从源码运行

环境要求：

- Node.js 22.12+ 与 pnpm 12+
- Rust stable，以及桌面应用所需的
  [Tauri 2 系统依赖](https://v2.tauri.app/start/prerequisites/)

```bash
pnpm install

# 浏览器演示：离线界面预览，不读取本地文件
pnpm dev

# 桌面应用：只读扫描本机真实日志
pnpm tauri:dev
```

本地构建安装包使用 `pnpm tauri:build`，产物位于
`src-tauri/target/release/bundle/`。

## 下一步

- [功能概览](/zh/guide/features)
- [支持的智能体](/zh/guide/agents)
- [隐私与数据](/zh/guide/privacy)
- [常见问题](/zh/faq)
