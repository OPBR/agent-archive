import { statSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import * as nodeZlib from 'node:zlib'
import { parseCopilot } from './parsers/copilot'
import { parseDsh } from './parsers/dsh'
import { parseOpenCode } from './parsers/opencode'
import type { AgentSession } from './types'

const MAX_FILE_BYTES = 50 * 1024 * 1024

interface SqliteStatement {
  all(...params: unknown[]): Record<string, unknown>[]
  get(...params: unknown[]): Record<string, unknown> | undefined
}

interface SqliteDatabase {
  prepare(sql: string): SqliteStatement
  close(): void
}

interface SqliteModule {
  DatabaseSync: new (path: string, options?: { readOnly?: boolean; timeout?: number }) => SqliteDatabase
}

function loadSqlite(): SqliteModule | null {
  const proc = process as NodeJS.Process & { getBuiltinModule?: (id: string) => unknown }
  if (typeof proc.getBuiltinModule !== 'function') return null
  try {
    const mod = proc.getBuiltinModule('node:sqlite') as SqliteModule | undefined
    return mod && typeof mod.DatabaseSync === 'function' ? mod : null
  } catch {
    return null
  }
}

function num(value: unknown): number {
  if (typeof value === 'number') return value
  if (typeof value === 'bigint') return Number(value)
  return 0
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function parseJson(value: unknown): unknown {
  if (typeof value !== 'string') return null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function opencodeDbPath(home: string): string | undefined {
  const candidates: string[] = []
  if (home === homedir() && process.env.XDG_DATA_HOME) {
    candidates.push(join(process.env.XDG_DATA_HOME, 'opencode', 'opencode.db'))
  }
  candidates.push(
    join(home, '.local', 'share', 'opencode', 'opencode.db'),
    join(home, 'AppData', 'Local', 'opencode', 'opencode.db'),
    join(home, 'Library', 'Application Support', 'opencode', 'opencode.db'),
  )
  return candidates.find((path) => existsFile(path))
}

function existsFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

function copilotDbPath(home: string): string | undefined {
  const base = home === homedir() && process.env.COPILOT_HOME ? process.env.COPILOT_HOME : join(home, '.copilot')
  const path = join(base, 'session-store.db')
  return existsFile(path) ? path : undefined
}

export interface ExtraDiscoveryResult {
  sessions: AgentSession[]
  filesSeen: number
  filesParsed: number
  skippedLines: number
  errors: string[]
  sourceKeys: string[]
}

function discoverOpenCode(home: string): ExtraDiscoveryResult {
  const result: ExtraDiscoveryResult = {
    sessions: [],
    filesSeen: 0,
    filesParsed: 0,
    skippedLines: 0,
    errors: [],
    sourceKeys: [],
  }
  const path = opencodeDbPath(home)
  if (!path) return result
  const sqlite = loadSqlite()
  if (!sqlite) {
    result.errors.push('Node runtime does not provide node:sqlite; OpenCode sessions were skipped by the CLI.')
    return result
  }
  let db: SqliteDatabase
  try {
    db = new sqlite.DatabaseSync(path, { readOnly: true, timeout: 5000 })
  } catch (error) {
    result.errors.push(`Could not open OpenCode database: ${error instanceof Error ? error.message : String(error)}`)
    return result
  }
  try {
    let ids: Record<string, unknown>[]
    try {
      ids = db.prepare('SELECT id FROM session WHERE time_archived IS NULL ORDER BY time_updated DESC').all()
    } catch {
      ids = db.prepare('SELECT id FROM session ORDER BY time_updated DESC').all()
    }
    const sessionStmt = db.prepare('SELECT id, title, directory, time_created, time_updated FROM session WHERE id = ?1')
    const messagesStmt = db.prepare(
      `WITH msgs AS (
         SELECT id, time_created, data FROM message
         WHERE session_id = ?1 ORDER BY time_created, id LIMIT 2000
       )
       SELECT m.id, m.time_created, m.data, p.data AS part
       FROM msgs m
       LEFT JOIN (
         SELECT message_id, data, time_created, id,
                ROW_NUMBER() OVER (PARTITION BY message_id ORDER BY time_created, id) AS rn
         FROM part
         WHERE message_id IN (SELECT id FROM msgs)
       ) p ON p.message_id = m.id AND p.rn <= 200
       ORDER BY m.time_created, m.id, p.rn`,
    )
    for (const row of ids) {
      const id = str(row.id)
      if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) continue
      result.filesSeen++
      result.sourceKeys.push(`opencode://${id}`)
      try {
        const sessionRow = sessionStmt.get(id)
        if (!sessionRow) continue
        const rows = messagesStmt.all(id)
        const byId: { id: string; time_created: number; data: unknown; parts: unknown[] }[] = []
        const index = new Map<string, number>()
        for (const item of rows) {
          const mid = str(item.id)
          let slot = index.get(mid)
          if (slot === undefined) {
            slot = byId.length
            index.set(mid, slot)
            byId.push({
              id: mid,
              time_created: num(item.time_created),
              data: parseJson(item.data),
              parts: [],
            })
          }
          if (item.part !== null && item.part !== undefined) {
            byId[slot]!.parts.push(parseJson(item.part))
          }
        }
        const payload = {
          session: {
            id: str(sessionRow.id),
            title: str(sessionRow.title),
            directory: str(sessionRow.directory),
            time_created: num(sessionRow.time_created),
            time_updated: num(sessionRow.time_updated),
          },
          messages: byId,
        }
        const parsed = parseOpenCode(JSON.stringify(payload), `opencode://${id}`)
        result.skippedLines += parsed.skippedLines
        if (parsed.session) result.sessions.push(parsed.session)
        result.filesParsed++
      } catch (error) {
        result.errors.push(`OpenCode session ${id} skipped: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  } finally {
    try {
      db.close()
    } catch {
      /* ignore */
    }
  }
  return result
}

function discoverCopilot(home: string): ExtraDiscoveryResult {
  const result: ExtraDiscoveryResult = {
    sessions: [],
    filesSeen: 0,
    filesParsed: 0,
    skippedLines: 0,
    errors: [],
    sourceKeys: [],
  }
  const path = copilotDbPath(home)
  if (!path) return result
  const sqlite = loadSqlite()
  if (!sqlite) {
    result.errors.push('Node runtime does not provide node:sqlite; Copilot sessions were skipped by the CLI.')
    return result
  }
  let db: SqliteDatabase
  try {
    db = new sqlite.DatabaseSync(path, { readOnly: true, timeout: 5000 })
  } catch (error) {
    result.errors.push(`Could not open Copilot database: ${error instanceof Error ? error.message : String(error)}`)
    return result
  }
  try {
    const sessions = db
      .prepare('SELECT id, cwd, branch, summary, created_at, updated_at FROM sessions ORDER BY updated_at DESC')
      .all()
    const turnsStmt = db.prepare(
      `SELECT user_message, assistant_response, timestamp, turn_index
       FROM turns WHERE session_id = ?1 ORDER BY turn_index LIMIT 5000`,
    )
    for (const session of sessions) {
      const id = str(session.id)
      if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) continue
      result.filesSeen++
      result.sourceKeys.push(`copilot://${id}`)
      try {
        const turns = turnsStmt.all(id).map((turn) => ({
          user_message: str(turn.user_message),
          assistant_response: str(turn.assistant_response),
          timestamp: str(turn.timestamp),
          turn_index: num(turn.turn_index),
        }))
        const payload = {
          session: {
            id,
            cwd: str(session.cwd),
            branch: str(session.branch),
            summary: str(session.summary),
            created_at: str(session.created_at),
            updated_at: str(session.updated_at),
          },
          turns,
        }
        const parsed = parseCopilot(JSON.stringify(payload), `copilot://${id}`)
        result.skippedLines += parsed.skippedLines
        if (parsed.session) result.sessions.push(parsed.session)
        result.filesParsed++
      } catch (error) {
        result.errors.push(`Copilot session ${id} skipped: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  } finally {
    try {
      db.close()
    } catch {
      /* ignore */
    }
  }
  return result
}

async function walkFiles(dir: string, out: string[] = []): Promise<string[]> {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue
      await walkFiles(full, out)
    } else if (entry.isFile()) {
      out.push(full)
    }
  }
  return out
}

function dshGeneration(path: string): number {
  const name = path.split(/[\\/]/).pop() ?? ''
  const base = name.replace(/\.zstd$/, '').replace(/\.jsonl$/, '')
  const match = base.match(/^session\.v(\d+)$/)
  return match ? Number(match[1]) : 0
}

async function discoverDsh(home: string): Promise<ExtraDiscoveryResult> {
  const result: ExtraDiscoveryResult = {
    sessions: [],
    filesSeen: 0,
    filesParsed: 0,
    skippedLines: 0,
    errors: [],
    sourceKeys: [],
  }
  const root = join(home, '.dsh', 'sessions')
  const files = (await walkFiles(root)).filter((path) => {
    const name = path.split(/[\\/]/).pop() ?? ''
    return (
      name.startsWith('session') && name !== 'session.lock' && (name.endsWith('.jsonl') || name.endsWith('.jsonl.zstd'))
    )
  })
  const byDir = new Map<string, string[]>()
  for (const file of files) {
    const dir = dirname(file)
    const list = byDir.get(dir) ?? []
    list.push(file)
    byDir.set(dir, list)
  }
  for (const group of byDir.values()) {
    let best: string | undefined
    let bestKey: [number, number, number] = [-1, -1, -1]
    for (const file of group) {
      let mtime = 0
      try {
        mtime = (await stat(file)).mtimeMs
      } catch {
        /* ignore */
      }
      const key: [number, number, number] = [dshGeneration(file), mtime, file.endsWith('.zstd') ? 1 : 0]
      if (
        key[0] > bestKey[0] ||
        (key[0] === bestKey[0] && key[1] > bestKey[1]) ||
        (key[0] === bestKey[0] && key[1] === bestKey[1] && key[2] > bestKey[2])
      ) {
        best = file
        bestKey = key
      }
    }
    if (!best) continue
    result.filesSeen++
    result.sourceKeys.push(best)
    try {
      let text: string
      if (best.endsWith('.jsonl.zstd')) {
        const buf = await readFile(best)
        const decompress = (nodeZlib as unknown as { zstdDecompressSync?: (input: Buffer) => Buffer })
          .zstdDecompressSync
        if (!decompress) throw new Error('zstd decompression is not supported by this Node runtime')
        const decoded = decompress(buf)
        if (decoded.length > MAX_FILE_BYTES) throw new Error('decompressed file over 50 MB')
        text = decoded.toString('utf8')
      } else {
        const info = await stat(best)
        if (info.size > MAX_FILE_BYTES) throw new Error('file over 50 MB')
        text = await readFile(best, 'utf8')
      }
      const parsed = parseDsh(text, best)
      result.skippedLines += parsed.skippedLines
      if (parsed.session) result.sessions.push(parsed.session)
      result.filesParsed++
    } catch (error) {
      result.errors.push(
        `DeepSeek Harness file skipped ${best}: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }
  return result
}

/** Extra CLI/MCP sources that the desktop app reads through Tauri commands. */
export async function discoverExtraSources(home: string): Promise<ExtraDiscoveryResult> {
  const parts = [discoverOpenCode(home), discoverCopilot(home), await discoverDsh(home)]
  const merged: ExtraDiscoveryResult = {
    sessions: [],
    filesSeen: 0,
    filesParsed: 0,
    skippedLines: 0,
    errors: [],
    sourceKeys: [],
  }
  for (const part of parts) {
    merged.sessions.push(...part.sessions)
    merged.filesSeen += part.filesSeen
    merged.filesParsed += part.filesParsed
    merged.skippedLines += part.skippedLines
    merged.errors.push(...part.errors)
    merged.sourceKeys.push(...part.sourceKeys)
  }
  return merged
}
