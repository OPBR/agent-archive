---
title: 路线图
description: Agent Archive 目前的状态与下一步计划。
---

# 路线图

这是意图，不是承诺。当真实使用情况和贡献者的兴趣指向别处时，优先级会调整。
已经发布的内容见
[变更日志](https://github.com/OPBR/agent-archive/blob/main/CHANGELOG.md)和
[发布版本](https://github.com/OPBR/agent-archive/releases)。

## 当前状态

截至 v0.7.3：

- 工作空间整合了 Claude Code、Codex 和 ACP 智能体（Gemini CLI、OpenCode、Kimi Code、GitHub Copilot CLI、Grok Build CLI）的图形对话、分屏终端、历史会话和数据洞察。

- 数据洞察支持从活动图表回到历史会话，年度报告可生成分享卡片，侧栏提供可随时重看的使用指南。
- 可选的会话备份可在源日志被清理后保留对话。支持恢复的原始会话可在内置终端继续。

- 桌面应用、CLI 和共用的 TypeScript 解析器覆盖十二种编程智能体，包括 Grok Build
  桌面端和 CLI 会话、JSONL 记录、Gemini 聊天文件、DeepSeek Harness 各代文件和
  只读 SQLite 来源。
- CLI 和本地只读 stdio MCP 服务器（`aa mcp`）可以索引全部这些来源；桌面应用可以
  在确认并生成 `.bak` 备份的前提下，一键配置支持 MCP 的客户端，并保留 JSONC
  注释。
- 支持的会话可以在工作目录打开系统终端继续，失败时可复制 resume 命令。
- 本地 SQLite FTS5 缓存会优先显示缓存摘要，只重新解析发生变化的源文件。完整
  会话在选中时加载，并采用渐进渲染。
- 应用内更新、托盘常驻、单实例启动、Windows 自绘标题栏、中英双语界面、
  Markdown 导出，以及不带示例数据的空状态首次运行体验均已提供。
- 会话视图支持日志内嵌图片、**只看对话** 与 **隐藏思考** 过滤、可收起的侧栏、
  更宽的阅读区域和可横向滚动的 Markdown 表格。
- R2 镜像发布流程会自动保留最新的四个发布标签和当前清单指向的版本。

## 下一步：稳定与规模化

- 在 Windows、macOS 和 Linux 真机上完成桌面端验证，包括目前只有自动化测试
  覆盖的功能。
- 建立合成性能基准语料，测量启动、扫描与建索引耗时、搜索延迟、打开会话耗时
  和内存占用；根据测量结果优化长列表、语法高亮加载、大文件处理和扫描进度。
- 增加按智能体、项目和日期范围的搜索过滤，以及当前会话内搜索。
- 增加操作系统代码签名：Windows 安装包签名，以及 macOS 签名与公证。

## 已考虑但未排期

- 只读支持 Grok Build 桌面端 `state.vscdb`。桌面端 JSONL 记录和 Grok Build CLI
  会话已经支持；读取正在使用的数据库需要“先复制再读取”的方案和稳定的结构。
- 跨智能体、跨项目的代码块库。
- 更多智能体：根据 issue 反馈决定，并配合成夹具加入。
- 长列表虚拟化：仅当基准测试表明渐进渲染不足时再引入。

## 更远的计划

- 按项目和按智能体的 Token 与成本分析。
- 通过导出包进行团队分享，不需要云账号。

## 核心功能不考虑

- 必需账号或云同步。
- 默认上传会话。
- 遥测或分析 SDK。

欢迎在 [Issues](https://github.com/OPBR/agent-archive/issues) 中提出想法和
使用场景。
