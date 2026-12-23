---
title: MCP and resume
description: Connect a local read-only stdio MCP server so Claude Code, Codex, Grok Build, OpenCode, Kimi Code, Gemini CLI and GitHub Copilot CLI can search past local sessions, and resume sessions in your terminal.
---

# Local read-only MCP server

Agent Archive can serve your local archive to coding agents through a local,
read-only [Model Context Protocol](https://modelcontextprotocol.io) server over
stdio. It is opt-in, never listens on a network port, never uploads session
data and never writes to source logs.

## Start it from the CLI

```bash
aa mcp
```

The desktop app ships a self-contained `aa` executable (sidecar) and shows the
exact command path in **Connect agents** in the sidebar. Build a standalone
copy from source with `pnpm cli:build`.

## Tools

| Tool | Description |
|---|---|
| `search_sessions` | Search prompts, replies, tool names/inputs and thinking, with optional agent, project, date and role filters |
| `get_session` | Read one session by id, with output bounded by `max_chars`; tool messages are optional |
| `list_recent_sessions` | Recent sessions, optionally filtered by agent or project |
| `list_projects` | Projects with session counts and last update time |
| `list_agents` | Supported agents and local session counts |
| `refresh_index` | Rescan local logs and rebuild the in-process index |

All tools are read-only. JSON output is capped and never contains base64 image
payloads or network URLs.

## Connect a client

Open **Connect agents** in the desktop app. Each detected client has a
one-click **Connect** button; the app shows the target file, asks for
confirmation, writes a `.bak` backup first, and updates only the
`agent-archive` entry. **Disconnect** removes that entry. The copied command
and configuration snippet remain available as a manual fallback.

The app also copies the bundled `aa` executable to a stable per-user path and
points configurations there, so app updates do not break client wiring.
OpenCode JSONC configs are edited while preserving comments and both v1
(`mcp.<name>`) and v2 (`mcp.servers.<name>`) shapes are detected
automatically. Other unsupported shapes fall back to manual copying instead of
being rewritten. Restart or reload the client after connecting.

| Client | Config path |
|---|---|
| Claude Code | `~/.claude.json` or project `.mcp.json` (`claude mcp add`) |
| Codex | `~/.codex/config.toml` (`codex mcp add`) |
| Grok Build desktop (formerly Cursor) | `~/.cursor/mcp.json` |
| Grok Build CLI | `~/.grok/config.toml` (`grok mcp add`) |
| OpenCode | `~/.config/opencode/opencode.json` (`mcp.servers` in OpenCode 2) |
| Kimi Code | `~/.kimi-code/mcp.json` |
| Gemini CLI | `~/.gemini/settings.json` |
| GitHub Copilot CLI | `~/.copilot/mcp-config.json` (`copilot mcp add`) |

Kimi Code respects `KIMI_CODE_HOME`; Grok Build respects `GROK_HOME`. For other
stdio MCP clients use the generic snippet:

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

## Privacy and boundaries

- The server communicates only over stdin/stdout; no port is opened.
- It reads the same local source logs as the app and CLI plus snapshot-only
  sessions from the app's local `snapshots.db`; source files are never modified
  and snapshots are never uploaded.
- No session text is sent anywhere. An agent you connect may pass tool results
  to its own model provider, like any file it reads.
- Tool output is truncated to keep context use predictable. Do not paste tool
  output into public issue reports.

See [ADR 0005](https://github.com/OPBR/agent-archive/blob/main/docs/DECISIONS/0005-local-read-only-mcp.md)
for the design decision.
