---
title: 路线图
description: Agent Archive 在 v0.1.1 之后的计划工作。
---

# 路线图

这是意图，不是承诺。当真实使用情况和贡献者的兴趣指向别处时，优先级会调整。

## v0.1.1

- 在 Windows、macOS 和 Linux AppImage 上手动检查应用内更新，使用签名的更新包，
  不进行后台轮询。（已发布；检查策略在 v0.2.0 中由 ADR 0004 扩展。）

## v0.2

- 系统托盘常驻、单实例启动、启动时静默检查更新并通过侧边栏提示，以及 Windows
  自绘标题栏（ADR 0004）。（已在 v0.2.0 发布。）
- 只读支持 Cursor `state.vscdb`，采用“先复制再读取”策略。
- 覆盖所有智能体和项目的代码块库。
- 一个 MCP 服务器，让运行中的智能体可以查询自己过去的会话。
- 语法高亮按需加载，长列表虚拟化。
- 更好的大文件处理和扫描进度显示。

## 更远的计划

- 按项目和按智能体的 Token 与成本分析。
- 通过导出包进行团队分享，不需要云账号。
- 在独立仓库中提供可选的付费或开放核心服务，同时不削弱本地优先的核心。见
  [商业模式（英文）](/BUSINESS)。

## 核心功能不考虑

- 必需账号或云同步。
- 默认上传会话。
- 遥测或分析 SDK。
- 把现有本地功能放进付费墙。

欢迎在 [GitHub Discussions](https://github.com/OPBR/agent-archive/discussions)
或 [Issues](https://github.com/OPBR/agent-archive/issues) 中提出想法和使用场景。
