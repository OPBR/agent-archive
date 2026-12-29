---
title: Install with an AI agent
description: Use the Agent Archive skill to let Claude Code, Codex, Grok Build, OpenCode and other coding agents install Agent Archive and connect its local read-only MCP server.
---

# Install with an AI agent

Agent Archive ships a portable [Agent Skill](https://agentskills.io) that lets
any coding agent install the app, connect the local MCP server, and start
searching your past sessions. The skill contains the same installation and
verification steps documented here, written for an agent to follow.

## Copy this prompt into your agent

```text
Install Agent Archive on this machine and connect its local read-only MCP
server to this agent. Ask me before installing or editing any configuration.
Read and follow:
https://archive.opbr.xyz/skills/agent-archive/SKILL.md
```

The skill is a plain Markdown file:

```text
https://archive.opbr.xyz/skills/agent-archive/SKILL.md
```

It is also available in the repository at
[`skills/agent-archive/SKILL.md`](https://github.com/OPBR/agent-archive/blob/main/skills/agent-archive/SKILL.md).

## What the skill does

1. Detects your OS, architecture, package managers and installed agent clients.
2. Installs Agent Archive with winget, Scoop, Homebrew or the official GitHub
   Release, asking for confirmation before changing your system.
3. Explains the unsigned-build warnings on Windows and macOS.
4. Connects the local read-only MCP server to the current agent (or directs
   you to the app's **Connect agents** one-click setup).
5. Verifies the connection with `list_agents` and `search_sessions`.
6. Leaves source logs untouched and never uploads session contents.

## Manual installation

If you prefer not to use an agent:

```powershell
# Windows
winget install --id OPBR.AgentArchive -e
```

```powershell
# Windows (Scoop)
scoop bucket add opbr https://github.com/OPBR/scoop-bucket
scoop install agent-archive
```

```bash
# macOS
brew install --cask opbr/tap/agent-archive
```

Linux and direct downloads are listed on the [download page](/download).

After launching the desktop app, open **Settings → Connect agents** in the lower left and use
**Connect** for your client. See [MCP and resume](/guide/mcp) for config paths
and the MCP tool list.

## Optional helper scripts

The skill directory also includes `scripts/install.ps1` (Windows) and
`scripts/install.sh` (macOS/Linux) for installing the standalone `aa` CLI or
desktop app from GitHub Releases.

## Privacy and boundaries

The skill only prepares local software and local MCP configuration. It never
uploads logs or prompts. A connected agent may send MCP tool results to its own
model provider, like any file it reads; Agent Archive itself uploads nothing.
