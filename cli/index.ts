#!/usr/bin/env node
/**
 * agent-archive CLI — the same parsers / search / export as the app,
 * runnable without Tauri. Read-only toward source logs.
 *
 *   pnpm cli scan [--home <dir>] [--json]
 *   pnpm cli search <query> [--home <dir>]
 *   pnpm cli export [--out <dir>] [--include-tools] [--home <dir>]
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { discoverSessions } from '../src/lib/discover'
import { searchSessions } from '../src/lib/search'
import { exportFileName, indexMarkdown, sessionToMarkdown } from '../src/lib/export'
import { AGENTS } from '../src/lib/types'
import { startMcpServer } from './mcp'
import { APP_VERSION } from '../src/lib/version'

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}

async function main() {
  const args = process.argv.slice(2)
  const cmd = args[0] ?? 'scan'
  if (cmd === 'mcp') {
    await startMcpServer(flag(args, '--home'))
    return
  }
  if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
    console.log(
      'Agent Archive CLI (read-only)\n\nUsage:\n  aa scan [--home <dir>] [--json]\n  aa search <query> [--home <dir>]\n  aa export [--out <dir>] [--include-tools] [--home <dir>]\n  aa mcp [--home <dir>]',
    )
    return
  }
  if (cmd === '--version' || cmd === '-V') {
    console.log(APP_VERSION)
    return
  }
  const home = flag(args, '--home')
  const { sessions, filesSeen, filesParsed, skippedLines, errors } = await discoverSessions(home)

  if (cmd === 'scan') {
    if (args.includes('--json')) {
      console.log(JSON.stringify({ sessions, filesSeen, filesParsed, skippedLines, errors }, null, 2))
    } else {
      console.log(`Agent Archive — scan (read-only)`)
      console.log(`Files seen: ${filesSeen}, parsed: ${filesParsed}, malformed lines skipped: ${skippedLines}`)
      for (const s of sessions) {
        console.log(
          `- [${AGENTS[s.agent].short}] ${s.title} — ${s.project}, ${s.messageCount} msgs, ${s.updatedAt.slice(0, 10)}`,
        )
      }
      if (sessions.length === 0)
        console.log(
          'No sessions found. The CLI reads Claude Code, Codex, Grok Build desktop/CLI, WorkBuddy, CodeBuddy, OpenClaw, Kimi, Gemini CLI, OpenCode, DeepSeek Harness and GitHub Copilot CLI logs.',
        )
      for (const e of errors) console.error(`warn: ${e}`)
    }
    return
  }

  if (cmd === 'search') {
    const q = args[1] ?? ''
    const hits = searchSessions(sessions, q)
    for (const h of hits) {
      const s = sessions.find((x) => x.id === h.sessionId)
      console.log(`[${AGENTS[s?.agent ?? 'claude-code'].short}] ${s?.title} — ${h.snippet.replace(/<[^>]+>/g, '')}`)
    }
    if (hits.length === 0) console.log('No matches.')
    return
  }

  if (cmd === 'export') {
    const out = flag(args, '--out') ?? join(process.cwd(), 'exports')
    const includeTools = args.includes('--include-tools')
    await mkdir(out, { recursive: true })
    await writeFile(join(out, 'index.md'), indexMarkdown(sessions))
    for (const s of sessions) {
      await writeFile(
        join(out, exportFileName(s)),
        sessionToMarkdown(s, { includeToolCalls: includeTools, includeThinking: false }),
      )
    }
    console.log(`Exported ${sessions.length} session(s) to ${out} (+ index.md). Source files were not modified.`)
    return
  }

  console.error(`Unknown command: ${cmd}\nUsage: scan | search <query> | export [--out <dir>] [--include-tools] | mcp`)
  process.exitCode = 1
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e))
  process.exitCode = 1
})
