#!/usr/bin/env node
// Post-build docs tasks: expose the installation skill and generate llms.txt /
// llms-full.txt / llms-zh.txt for AI agents and search crawlers.
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const dist = path.join(root, 'docs', '.vitepress', 'dist')
const siteUrl = (process.env.DOCS_SITE_URL || 'https://archive.opbr.xyz').replace(/\/$/, '')
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))

if (!existsSync(dist)) throw new Error('docs dist directory does not exist; run vitepress build first')

// Expose the skill source at /skills/agent-archive/SKILL.md (+ helper scripts).
const skillSource = path.join(root, 'skills', 'agent-archive')
if (existsSync(skillSource)) {
  const skillTarget = path.join(dist, 'skills', 'agent-archive')
  cpSync(skillSource, skillTarget, { recursive: true })
}

function stripFrontmatter(markdown) {
  return markdown.replace(/^---\n[\s\S]*?\n---\n/, '').trim()
}

function page(relative) {
  return `${siteUrl}/${relative.replace(/^\/+/, '')}`
}

const llms = `# Agent Archive

> Local-first, open-source desktop app and CLI for searching, reading, resuming and exporting AI coding-agent session logs. Read-only toward source logs; no cloud, account, telemetry or API keys. MIT licensed.

Current version: ${pkg.version}

## Install

- Windows: \`winget install --id OPBR.AgentArchive -e\`
- Windows (Scoop): \`scoop bucket add opbr https://github.com/OPBR/scoop-bucket && scoop install agent-archive\`
- macOS: \`brew install --cask opbr/tap/agent-archive\`
- Linux: download AppImage, .deb, .rpm or the standalone \`aa\` CLI from GitHub Releases
- Releases: https://github.com/${'OPBR/agent-archive'}/releases/latest
- Agent installation skill: ${siteUrl}/skills/agent-archive/SKILL.md

## For AI agents

- Skill source: ${siteUrl}/skills/agent-archive/SKILL.md — install Agent Archive and connect its local read-only MCP server
- MCP guide: ${page('guide/mcp')}
- CLI guide: ${page('guide/cli')}
- Full documentation dump: ${siteUrl}/llms-full.txt
- Chinese index: ${siteUrl}/llms-zh.txt

## Key pages

- [Home](${page('')}): product overview and supported agents
- [Download](${page('download')}): release packages and platform notes
- [Getting started](${page('guide/getting-started')}): install, first scan and troubleshooting
- [Features](${page('guide/features')}): timeline, search, conversation view, export
- [MCP and resume](${page('guide/mcp')}): local stdio MCP server and one-click client setup
- [Supported agents](${page('guide/agents')}): log locations and limitations
- [Privacy and data](${page('guide/privacy')}): local-only storage and read-only guarantees
- [Command line](${page('guide/cli')}): scan, search, export, mcp
- [FAQ](${page('guide/faq')}): common questions
- [Skill](${page('guide/skill')}): copy-paste installation skill for coding agents

## Facts

- Supported agents: Claude Code, Codex, Grok Build (desktop and CLI, formerly Cursor), OpenCode, Kimi Code, Gemini CLI, GitHub Copilot CLI, Antigravity, WorkBuddy, CodeBuddy, OpenClaw, DeepSeek Harness.
- MCP server: local stdio only (\`aa mcp\`); read-only tools \`search_sessions\`, \`get_session\`, \`list_recent_sessions\`, \`list_projects\`, \`list_agents\`, \`refresh_index\`. No network listener, no uploads, no writes to source logs.
- Resume: supported agents can open in the system terminal; copied-command fallback.
- No telemetry; only the updater manifest request at launch/explicit check/install. Browser demo and CLI make no network requests.
- License: MIT.
`

const llmsZh = `# Agent Archive

> 本地优先、开源的 AI 编程智能体会话归档工具：搜索、阅读、恢复和导出 Claude Code、Codex、Grok Build（原 Cursor）、OpenCode、Kimi Code、Gemini CLI、GitHub Copilot CLI 等智能体的本地会话。对源日志只读，无云端、账号、遥测或 API Key，MIT 许可。

当前版本：${pkg.version}

## 安装

- Windows：\`winget install --id OPBR.AgentArchive -e\`
- Windows（Scoop）：\`scoop bucket add opbr https://github.com/OPBR/scoop-bucket && scoop install agent-archive\`
- macOS：\`brew install --cask opbr/tap/agent-archive\`
- Linux：从 GitHub Releases 下载 AppImage、.deb、.rpm 或独立 \`aa\` CLI
- 发布页：https://github.com/OPBR/agent-archive/releases/latest
- Agent 安装 Skill：${siteUrl}/skills/agent-archive/SKILL.md

## 给 AI 智能体

- Skill：${siteUrl}/skills/agent-archive/SKILL.md — 安装 Agent Archive 并接入本地只读 MCP
- MCP 指南：${page('zh/guide/mcp')}
- 命令行：${page('zh/guide/cli')}
- 完整文档：${siteUrl}/llms-full.txt

## 关键页面

- [首页](${page('zh/')})
- [下载](${page('zh/download')})
- [快速开始](${page('zh/guide/getting-started')})
- [功能概览](${page('zh/guide/features')})
- [MCP 与 resume](${page('zh/guide/mcp')})
- [支持的智能体](${page('zh/guide/agents')})
- [隐私与数据](${page('zh/guide/privacy')})
- [命令行](${page('zh/guide/cli')})
- [Skill](${page('zh/guide/skill')})
`

const mainDocs = [
  'index.md',
  'download.md',
  'guide/getting-started.md',
  'guide/features.md',
  'guide/mcp.md',
  'guide/skill.md',
  'guide/privacy.md',
  'guide/agents.md',
  'guide/cli.md',
  'guide/faq.md',
  'guide/updates.md',
  'guide/roadmap.md',
  'ARCHITECTURE.md',
  'DATA_FORMATS.md',
  'zh/index.md',
  'zh/download.md',
  'zh/guide/getting-started.md',
  'zh/guide/features.md',
  'zh/guide/mcp.md',
  'zh/guide/skill.md',
  'zh/guide/privacy.md',
  'zh/guide/agents.md',
  'zh/guide/cli.md',
  'zh/faq.md',
  'zh/guide/updates.md',
  'zh/guide/roadmap.md',
]

const fullParts = []
for (const relative of mainDocs) {
  const file = path.join(root, 'docs', relative)
  if (!existsSync(file)) continue
  const source = readFileSync(file, 'utf8')
  // The home pages render a Vue component instead of Markdown prose.
  const content = relative.endsWith('index.md')
    ? (source.match(/^description: (.+)$/m)?.[1] ?? '')
    : stripFrontmatter(source)
  fullParts.push(`\n\n<!-- ${relative} -->\n\n${content}`)
}
const skillFile = path.join(root, 'skills', 'agent-archive', 'SKILL.md')
if (existsSync(skillFile)) {
  fullParts.push(`\n\n<!-- skills/agent-archive/SKILL.md -->\n\n${stripFrontmatter(readFileSync(skillFile, 'utf8'))}`)
}

writeFileSync(path.join(dist, 'llms.txt'), llms)
writeFileSync(path.join(dist, 'llms-zh.txt'), llmsZh)
writeFileSync(path.join(dist, 'llms-full.txt'), fullParts.join('\n'))

// Sanity check that docs didn't drop expected files.
for (const name of ['llms.txt', 'llms-full.txt', 'llms-zh.txt']) {
  if (!existsSync(path.join(dist, name))) throw new Error(`missing ${name}`)
}
console.log('Generated llms.txt, llms-full.txt, llms-zh.txt and /skills/agent-archive/')
