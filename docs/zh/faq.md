---
title: 常见问题
description: 关于空状态、找不到会话、文件大小限制、未签名安装包、更新和数据删除的常见问题。
---

# 常见问题

## 为什么首次启动时应用是空的？

Agent Archive 不内置示例会话。桌面版首次启动会自动扫描本机智能体日志；如果
暂时没有找到，空状态会提示先在受支持的智能体里开始对话，然后点击 **重新扫描**。
浏览器演示无法读取本地文件，因此始终显示空状态。

## 应用没有找到会话

- 确认对应的助手确实在本机使用过，并且日志目录存在。路径见
  [支持的智能体](/zh/guide/agents)。
- 只读取 `.jsonl` 文件。Cursor 的 `state.vscdb` 等 SQLite 数据库在 v0.1 中
  不会打开。
- 超过 50 MB 的文件会被跳过。
- 浏览器演示（`pnpm dev`）无法访问本地文件，请使用桌面版
  （`pnpm tauri:dev` 或安装包）。
- 可以运行 `pnpm cli scan --json`，通过 `filesSeen` 和 `errors` 字段排查发现
  问题。

## 数据保存在哪里？

索引是应用数据目录下的 `agent-archive.db`。各平台路径和删除方法见
[隐私与数据](/zh/guide/privacy#索引保存位置)。

## 会上传任何数据吗？

不会。Agent Archive 不会上传会话、日志、提问或使用数据，也没有遥测或账号
系统。v0.1.0 不发起网络请求。从 v0.1.1 起，应用只会为了检查或安装更新而访问
更新源：v0.1.1 从 GitHub 读取清单，之后的构建优先访问 Cloudflare 镜像、失败时
回退到 GitHub。从 v0.2.0 开始，桌面应用每次启动会静默
请求一次清单，点击 **检查更新** 或安装时也会请求；请求不包含会话或持久安装 ID。
详见[隐私与数据](/zh/guide/privacy)和[更新 Agent Archive](/zh/guide/updates)。

## 如何更新 Agent Archive？

如果你还在 v0.1.0，它没有内置更新器：从[下载页](/zh/download)或
[GitHub Releases](https://github.com/OPBR/agent-archive/releases) 下载最新
安装包，覆盖安装当前版本。

从 v0.1.1 起，在侧边栏点击 **检查更新**，查看版本说明后下载并重启即可。
v0.2.0 及之后的版本还会在每次启动时静默检查一次，发现新版本时在侧边栏显示提示，
但仍需你确认才会下载安装。应用不会定时轮询，也不会自动下载。可用时优先使用
Cloudflare 镜像，GitHub 作为后备。Linux `.deb`/`.rpm` 用户请使用包管理器，
或手动下载新安装包。详见[更新 Agent Archive](/zh/guide/updates)。

## 关闭窗口后应用去哪了？

如果系统托盘可用，关闭主窗口会把窗口隐藏到托盘，应用继续运行。左键点击托盘
图标可以恢复窗口，也可以通过托盘菜单显示窗口或退出应用。再次启动 Agent
Archive 会聚焦已有窗口，而不是打开第二份。如果托盘无法创建（例如缺少
AppIndicator 的 Linux 桌面），关闭窗口仍会退出应用。详见
[功能概览](/zh/guide/features#托盘与窗口行为)。

## Windows 顶部标题栏为什么和以前不一样？

Windows 上应用使用自绘标题栏，让它跟随应用的浅色/深色主题，而不是系统标题栏。
它仍然支持拖动窗口、双击最大化、最大化/还原以及关闭到托盘。macOS 和 Linux
保留原生标题栏。

## 导出文件保存在哪里？

桌面端选择导出后，在系统文件夹选择器中选定目标目录，应用会把每个会话的
Markdown 文件和 `index.md` 写入该目录；取消选择不会写入任何文件。批量导出时
同名会话会自动加数字后缀避免互相覆盖，索引中的链接与真实文件名一致。

## 会修改我的日志吗？

不会。扫描和解析全程只读，不会删除、重写或“修复”源文件。

## 为什么很多会话标题是英文？

标题来自智能体本身，而不是 Agent Archive。多数工具会在日志中写入 AI 生成的
会话标题；没有标题时，应用会退回到第一条用户提问。项目分组名是工作目录的
basename。应用刻意不翻译会话标题：搜索、复制和导出都应与原始记录一致；界面
文字仍然完整双语。缺少项目名时，界面会显示已翻译的“未知项目”，而不是直接
露出英文占位符。

## 为什么安装包会被 Windows/macOS 拦截？

当前安装包尚未签名，因此 SmartScreen 和 Gatekeeper 还不认识发布者。这是预期
行为。签名与公证已在计划中，见
[发布流程](https://github.com/OPBR/agent-archive/blob/main/docs/RELEASING.md)。

macOS 上，从互联网下载的未签名应用还会带有隔离属性，因此 Gatekeeper 可能
直接提示 **“Agent Archive”已损坏，无法打开**，而不是显示“仍要打开”。这是
隔离与签名提示，不代表安装包损坏。请把应用移到 `/Applications`，执行下面的
命令后再次打开：

```bash
xattr -dr com.apple.quarantine "/Applications/Agent Archive.app"
```

请只清除从官方发布链接下载的应用的隔离属性。

## 支持 Cursor 的 state.vscdb 吗？

v0.1 不支持。安全读取那个正在使用的数据库需要“先复制再读取”的方案和稳定
的结构，已在[路线图](/zh/guide/roadmap)中。

## 如何反馈问题？

- Bug 与功能建议：[GitHub Issues](https://github.com/OPBR/agent-archive/issues)
- 安全问题：[私密漏洞报告](https://github.com/OPBR/agent-archive/security/advisories/new)

请使用合成数据，不要附上真实会话、Token 或个人路径。
