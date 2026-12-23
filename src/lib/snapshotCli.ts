import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import * as nodeZlib from 'node:zlib'
import { PARSERS } from './parsers'
import type { AgentId, AgentSession, ParseResult } from './types'

const MAX_FILE_BYTES = 50 * 1024 * 1024

interface SqliteStatement {
  all(...params: unknown[]): Record<string, unknown>[]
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

type ZstdDecompress = (input: Buffer, options?: { maxOutputLength?: number }) => Buffer

function loadZstd(): ZstdDecompress | null {
  const fn = (nodeZlib as unknown as { zstdDecompressSync?: ZstdDecompress }).zstdDecompressSync
  return typeof fn === 'function' ? fn : null
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function isBlob(value: unknown): value is Uint8Array {
  return value instanceof Uint8Array
}

/** Locate the desktop app's snapshot database; AGENT_ARCHIVE_SNAPSHOTS overrides it. */
export function snapshotDbPath(): string {
  const override = process.env.AGENT_ARCHIVE_SNAPSHOTS?.trim()
  if (override) return override
  const home = homedir()
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || join(home, 'AppData', 'Roaming')
    return join(appData, 'dev.agentarchive.app', 'snapshots.db')
  }
  if (process.platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'dev.agentarchive.app', 'snapshots.db')
  }
  const dataHome = process.env.XDG_DATA_HOME || join(home, '.local', 'share')
  return join(dataHome, 'dev.agentarchive.app', 'snapshots.db')
}

export interface SnapshotDiscoveryResult {
  sessions: AgentSession[]
  filesSeen: number
  filesParsed: number
  skippedLines: number
  errors: string[]
}

function decodeSnapshotBlob(blob: Uint8Array, decompress: ZstdDecompress): string {
  const decoded = decompress(Buffer.from(blob), { maxOutputLength: MAX_FILE_BYTES + 1 })
  if (decoded.length > MAX_FILE_BYTES) throw new Error('snapshot content over 50 MB')
  return decoded.toString('utf8')
}

/**
 * Logical family for sources whose filename changes as a session evolves:
 * DSH generations and Grok Build CLI transcript fallbacks share a directory.
 */
export function snapshotFamilyKey(agent: string, path: string): string | undefined {
  const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  if (slash < 0) return undefined
  const name = path.slice(slash + 1)
  const isFamily =
    agent === 'dsh'
      ? name.startsWith('session') && (name.endsWith('.jsonl') || name.endsWith('.jsonl.zstd'))
      : agent === 'grok-build' && (name === 'updates.jsonl' || name === 'chat_history.jsonl')
  return isFamily ? path.slice(0, slash) : undefined
}

/**
 * Add snapshot-only sessions for CLI/MCP discovery. Snapshots are created by
 * the desktop app; source keys that still exist live are skipped so a source
 * is never listed twice.
 */
export function discoverSnapshotSessions(
  home: string,
  liveSourceKeys: Set<string>,
  liveFamilies: Set<string> = new Set(),
): SnapshotDiscoveryResult {
  const result: SnapshotDiscoveryResult = {
    sessions: [],
    filesSeen: 0,
    filesParsed: 0,
    skippedLines: 0,
    errors: [],
  }
  const override = process.env.AGENT_ARCHIVE_SNAPSHOTS?.trim()
  if (home !== homedir() && !override) return result
  const path = snapshotDbPath()
  if (!existsSync(path)) return result

  const sqlite = loadSqlite()
  if (!sqlite) {
    result.errors.push('Node runtime does not provide node:sqlite; snapshot sessions were skipped by the CLI.')
    return result
  }
  const decompress = loadZstd()
  if (!decompress) {
    result.errors.push('Node runtime does not provide zstd decompression; snapshot sessions were skipped by the CLI.')
    return result
  }

  let db: SqliteDatabase
  try {
    db = new sqlite.DatabaseSync(path, { readOnly: true, timeout: 5000 })
  } catch (error) {
    result.errors.push(`Could not open snapshot database: ${error instanceof Error ? error.message : String(error)}`)
    return result
  }
  try {
    let rows: Record<string, unknown>[]
    try {
      rows = db.prepare('SELECT source_key, agent, content, sidecar FROM snapshots ORDER BY source_key').all()
    } catch (error) {
      result.errors.push(`Could not read snapshot database: ${error instanceof Error ? error.message : String(error)}`)
      return result
    }
    for (const row of rows) {
      const sourceKey = str(row.source_key)
      const agent = str(row.agent) as AgentId
      if (!sourceKey || liveSourceKeys.has(sourceKey)) continue
      const family = snapshotFamilyKey(agent, sourceKey)
      if (family !== undefined && liveFamilies.has(family)) continue
      if (!Object.hasOwn(PARSERS, agent)) continue
      result.filesSeen++
      try {
        if (!isBlob(row.content)) throw new Error('snapshot content is missing')
        const text = decodeSnapshotBlob(row.content, decompress)
        const sidecar = isBlob(row.sidecar) ? decodeSnapshotBlob(row.sidecar, decompress) : undefined
        const parsed: ParseResult = PARSERS[agent](
          text,
          sourceKey,
          sidecar === undefined ? undefined : { sidecarText: sidecar },
        )
        result.skippedLines += parsed.skippedLines
        if (parsed.session) {
          result.sessions.push(parsed.session)
          result.filesParsed++
        }
      } catch (error) {
        result.errors.push(`Snapshot ${sourceKey} skipped: ${error instanceof Error ? error.message : String(error)}`)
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
