---
title: MCP 与 resume
description: 接入本地只读 stdio MCP 服务，让 Claude Code、Codex、Grok Build、OpenCode、Kimi Code、Gemini CLI 和 GitHub Copilot CLI 查询本地历史会话，并在系统终端继续会话。
---

# 本地只读 MCP 服务

Agent Archive 可以通过本地只读的 [Model Context Protocol](https://modelcontextprotocol.io)
（stdio）服务，把本地归档提供给编程智能体查询。该功能需要显式启用，不监听任何网络
端口，不上传会话数据，也不会写入源日志。

## 从 CLI 启动

```bash
aa mcp
```

桌面应用内置自包含的 `aa` 可执行文件（sidecar），侧栏的 **连接 Agent** 会显示准确
路径。也可以通过 `pnpm cli:build` 从源码构建独立版本。

## 工具

| 工具 | 说明 |
|---|---|
| `search_sessions` | 搜索提示、回复、工具名/输入和思考内容，可按 agent、项目、日期、角色过滤 |
| `get_session` | 按 id 读取会话，输出受 `max_chars` 限制；工具消息可选 |
| `list_recent_sessions` | 最近会话，可按 agent 或项目过滤 |
| `list_projects` | 项目列表、会话数和最后更新时间 |
| `list_agents` | 已支持的智能体及本地会话数量 |
| `refresh_index` | 重新扫描本地日志并重建进程内索引 |

所有工具都是只读的。JSON 输出有长度上限，不包含 base64 图片或网络地址。

## 连接客户端

在桌面应用打开 **连接 Agent**。检测到的客户端提供「一键连接」：会先展示目标文件，
确认后写入 `.bak` 备份，并只更新 `agent-archive` 条目；「断开连接」会移除该条目。
复制的命令和配置片段仍保留，作为手动回退。

应用会把内置 `aa` 可执行文件复制到用户目录下的稳定路径，配置均指向该路径，应用
升级后不会失效。OpenCode 的 JSONC 配置会在保留注释的前提下编辑，并自动识别
v1（`mcp.<name>`）和 v2（`mcp.servers.<name>`）结构。其他不支持的结构会回退为手动
复制，不会被强行改写。连接后请重启或重新加载客户端。

| 客户端 | 配置位置 |
|---|---|
| Claude Code | `~/.claude.json` 或项目 `.mcp.json`（`claude mcp add`） |
| Codex | `~/.codex/config.toml`（`codex mcp add`） |
| Grok Build 桌面端（原 Cursor） | `~/.cursor/mcp.json` |
| Grok Build CLI | `~/.grok/config.toml`（`grok mcp add`） |
| OpenCode | `~/.config/opencode/opencode.json`（OpenCode 2 使用 `mcp.servers`） |
| Kimi Code | `~/.kimi-code/mcp.json` |
| Gemini CLI | `~/.gemini/settings.json` |
| GitHub Copilot CLI | `~/.copilot/mcp-config.json`（`copilot mcp add`） |

Kimi Code 支持 `KIMI_CODE_HOME`；Grok Build 支持 `GROK_HOME`。其他 stdio MCP 客户端
可以使用通用片段：

```json
{
  "mcpServers": {
    "agent-archive": {
      "command": "/absolute/path/to/aa",
      "args": ["mcp"]
    }
  }
}
```

## 隐私与边界

- 服务只通过 stdin/stdout 通信，不开放任何端口。
- 读取范围与应用和 CLI 相同，并额外读取本机 `snapshots.db` 中的仅快照会话；源文件
  永远不会被修改，快照也不会被上传。
- 不会向外发送会话内容。连接后的智能体可能像读取普通文件一样把工具结果发送给它
  自己的模型提供商。
- 工具输出会被截断，避免不可控的上下文占用。不要把工具输出粘贴到公开 issue。

设计决策见 [ADR 0005](https://github.com/OPBR/agent-archive/blob/main/docs/DECISIONS/0005-local-read-only-mcp.md)。
