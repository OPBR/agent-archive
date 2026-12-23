import { existsSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, sep } from 'node:path'
import type { AgentId, AgentSession, ParseResult } from './types'
import { discoverExtraSources } from './cliExtraSources'
import { discoverSnapshotSessions, snapshotFamilyKey } from './snapshotCli'
import { parseClaudeCode } from './parsers/claude'
import { parseCodex } from './parsers/codex'
import { parseGrokBuild } from './parsers/grok'
import { parseAntigravity } from './parsers/antigravity'
import { parseWorkBuddy, parseCodeBuddy } from './parsers/workbuddy'
import { parseOpenClaw } from './parsers/openclaw'
import { parseKimi } from './parsers/kimi'
import { parseGemini } from './parsers/gemini'

export interface SourceDef {
  agent: AgentId
  /** Relative to $HOME, with ** globs expressed as a walk root + matcher. */
  root: string
  /** Optional absolute root override (for example GROK_HOME). */
  resolveRoot?: (home: string) => string
  match: (relPath: string) => boolean
  parse: (text: string, filePath: string, options?: { sidecarText?: string }) => ParseResult
  /** Optional sibling metadata file read next to a source log. */
  metaFile?: (filePath: string) => string | undefined
}

export const SOURCES: SourceDef[] = [
  {
    agent: 'claude-code',
    root: '.claude/projects',
    match: (p) => p.endsWith('.jsonl'),
    parse: parseClaudeCode,
  },
  {
    agent: 'codex',
    root: '.codex/sessions',
    match: (p) => p.includes(`rollout-`) && p.endsWith('.jsonl'),
    parse: parseCodex,
  },
  {
    agent: 'grok-build',
    root: '.cursor/projects',
    match: (p) => p.includes(`agent-transcripts${sep}`) && p.endsWith('.jsonl'),
    parse: parseGrokBuild,
  },
  {
    agent: 'grok-build',
    root: '.grok/sessions',
    resolveRoot: (home) => {
      const envHome = home === homedir() ? process.env.GROK_HOME : undefined
      return envHome ? join(envHome, 'sessions') : join(home, '.grok', 'sessions')
    },
    match: (p) =>
      p === 'updates.jsonl' ||
      p.endsWith(`${sep}updates.jsonl`) ||
      p === 'chat_history.jsonl' ||
      p.endsWith(`${sep}chat_history.jsonl`),
    parse: parseGrokBuild,
    metaFile: (filePath) => {
      const dir = filePath.replace(/[\\/][^\\/]+$/, '')
      return join(dir, 'summary.json')
    },
  },
  {
    agent: 'antigravity',
    root: '.gemini',
    // Gemini CLI keeps its own chats under .gemini/tmp/*/chats/; those are
    // listed by the gemini source below, so skip them here to avoid
    // duplicate or mislabelled sessions.
    match: (p) =>
      p.endsWith('.jsonl') &&
      !p.includes('node_modules') &&
      !p.split(/[\\/]/).some((segment) => segment.toLowerCase() === 'chats'),
    parse: parseAntigravity,
  },
  {
    agent: 'workbuddy',
    root: '.workbuddy/projects',
    match: (p) => p.endsWith('.jsonl') && !p.endsWith('.file-rollback.ndjson'),
    parse: parseWorkBuddy,
  },
  {
    agent: 'workbuddy',
    root: '.workbuddy-ai/projects',
    match: (p) => p.endsWith('.jsonl') && !p.endsWith('.file-rollback.ndjson'),
    parse: parseWorkBuddy,
  },
  {
    agent: 'openclaw',
    root: '.openclaw/agents',
    match: (p) => p.includes(`sessions${sep}`) && p.endsWith('.jsonl'),
    parse: parseOpenClaw,
  },
  {
    agent: 'openclaw',
    root: '.openclaw-autoclaw/agents',
    match: (p) => p.includes(`sessions${sep}`) && p.endsWith('.jsonl'),
    parse: parseOpenClaw,
  },
  {
    agent: 'codebuddy',
    root: '.codebuddy/projects',
    match: (p) => p.endsWith('.jsonl') && !p.endsWith('.file-rollback.ndjson'),
    parse: parseCodeBuddy,
  },
  {
    agent: 'kimi',
    root: '.kimi-code/sessions',
    match: (p) => p.endsWith(`agents${sep}main${sep}wire.jsonl`),
    parse: parseKimi,
  },
  {
    agent: 'gemini',
    root: '.gemini/tmp',
    match: (p) =>
      p.includes(`chats${sep}`) &&
      (p.split(/[\\/]/).pop() ?? '').startsWith('session-') &&
      (p.endsWith('.json') || p.endsWith('.jsonl')),
    parse: parseGemini,
  },
]

async function walk(dir: string, out: string[] = []): Promise<string[]> {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return out // Source directory does not exist — not an error.
  }
  for (const e of entries) {
    const full = join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) {
        // Still walk dot-dirs under .gemini/.claude roots (they are the root),
        // but never descend into node_modules.
        if (e.name === 'node_modules') continue
      }
      await walk(full, out)
    } else if (e.isFile()) {
      out.push(full)
    }
  }
  return out
}

/**
 * Discover + parse all local sessions. Read-only: files are only ever read.
 * A missing source directory, a malformed file, or an unknown format yields
 * zero sessions for that source — never a crash.
 */
export async function discoverSessions(home: string = homedir()): Promise<{
  sessions: AgentSession[]
  filesSeen: number
  filesParsed: number
  skippedLines: number
  errors: string[]
}> {
  const sessions: AgentSession[] = []
  const errors: string[] = []
  const liveSourceKeys = new Set<string>()
  const liveFamilies = new Set<string>()
  let filesSeen = 0
  let filesParsed = 0
  let skippedLines = 0

  for (const source of SOURCES) {
    const root = source.resolveRoot ? source.resolveRoot(home) : join(home, source.root)
    const files = (await walk(root))
      .filter((f) => source.match(f.slice(root.length + 1)))
      // Claude Code writes one transcript per subagent into
      // <project>/<session>/subagents/*.jsonl — those are internals of a
      // session, not sessions a user starts, so they are not listed.
      .filter((f) => !(source.agent === 'claude-code' && /[\\/]subagents[\\/]/.test(f)))
      .filter((f) => !(source.agent === 'grok-build' && /[\\/]subagents[\\/]/.test(f)))
      .filter((f) => {
        if (source.agent !== 'grok-build' || !f.endsWith('chat_history.jsonl')) return true
        return !existsSync(f.replace(/chat_history\.jsonl$/, 'updates.jsonl'))
      })
    for (const file of files) {
      filesSeen++
      liveSourceKeys.add(file)
      const family = snapshotFamilyKey(source.agent, file)
      if (family !== undefined) liveFamilies.add(family)
      let text: string
      let sidecarText: string | undefined
      try {
        const st = await stat(file)
        if (st.size > 50 * 1024 * 1024) {
          errors.push(`Skipped oversize file (>50MB): ${file}`)
          continue
        }
        text = await readFile(file, 'utf-8')
        const metaPath = source.metaFile?.(file)
        if (metaPath) {
          try {
            sidecarText = await readFile(metaPath, 'utf-8')
          } catch {
            sidecarText = undefined
          }
        }
      } catch (e) {
        errors.push(`Could not read ${file}: ${e instanceof Error ? e.message : String(e)}`)
        continue
      }
      filesParsed++
      try {
        const result = source.parse(text, file, sidecarText ? { sidecarText } : undefined)
        skippedLines += result.skippedLines
        if (result.session) sessions.push(result.session)
      } catch (e) {
        errors.push(`Parse failed (skipped) ${file}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
  }
  const extra = await discoverExtraSources(home)
  sessions.push(...extra.sessions)
  filesSeen += extra.filesSeen
  filesParsed += extra.filesParsed
  skippedLines += extra.skippedLines
  errors.push(...extra.errors)
  for (const key of extra.sourceKeys) {
    liveSourceKeys.add(key)
    if (key.startsWith('opencode://') || key.startsWith('copilot://')) continue
    const family = snapshotFamilyKey('dsh', key)
    if (family !== undefined) liveFamilies.add(family)
  }

  const snapshots = discoverSnapshotSessions(home, liveSourceKeys, liveFamilies)
  sessions.push(...snapshots.sessions)
  filesSeen += snapshots.filesSeen
  filesParsed += snapshots.filesParsed
  skippedLines += snapshots.skippedLines
  errors.push(...snapshots.errors)
  sessions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  return { sessions, filesSeen, filesParsed, skippedLines, errors }
}

export function groupByProject(sessions: AgentSession[]): Map<string, AgentSession[]> {
  const map = new Map<string, AgentSession[]>()
  for (const s of sessions) {
    const key = s.cwd || s.project || 'Unknown project'
    const list = map.get(key) ?? []
    list.push(s)
    map.set(key, list)
  }
  return map
}
