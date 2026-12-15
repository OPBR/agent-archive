---
title: 常见问题
description: 关于示例数据、找不到会话、文件大小限制、未签名安装包、更新和数据删除的常见问题。
---

# 常见问题

## 为什么每次都看到同样的演示会话？

那是内置的示例数据。它让应用在真实扫描前就能使用，也是浏览器演示唯一的数据
来源。在桌面应用中点击 **扫描本机** 即可替换为自己的会话；顶栏始终会标明当前
是哪种模式。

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
系统。v0.1.0 不发起网络请求。从 v0.1.1 起，只有当你点击 **检查更新** 时，
应用才会访问更新源：v0.1.1 从 GitHub 读取清单，之后的构建优先访问
Cloudflare 镜像、失败时回退到 GitHub。详见[隐私与数据](/zh/guide/privacy)和
[更新 Agent Archive](/zh/guide/updates)。

## 如何更新 Agent Archive？

如果你还在 v0.1.0，它没有内置更新器：从[下载页](/zh/download)或
[GitHub Releases](https://github.com/OPBR/agent-archive/releases) 下载最新
安装包，覆盖安装当前版本。

从 v0.1.1 起，在侧边栏点击 **检查更新**，查看版本说明后下载并重启即可。
检查是手动的，应用不会在后台检查。可用时优先使用 Cloudflare 镜像，GitHub
作为后备。Linux `.deb`/`.rpm` 用户请使用包管理器，或手动下载新安装包。详见
[更新 Agent Archive](/zh/guide/updates)。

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

## 支持 Cursor 的 state.vscdb 吗？

v0.1 不支持。安全读取那个正在使用的数据库需要“先复制再读取”的方案和稳定
的结构，已在[路线图](/zh/guide/roadmap)中。

## 如何反馈问题？

- Bug 与功能建议：[GitHub Issues](https://github.com/OPBR/agent-archive/issues)
- 安全问题：[私密漏洞报告](https://github.com/OPBR/agent-archive/security/advisories/new)

请使用合成数据，不要附上真实会话、Token 或个人路径。
