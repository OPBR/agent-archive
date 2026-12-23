import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { zstdCompressSync } from 'node:zlib'
import { afterEach, describe, expect, it } from 'vitest'
import { discoverSessions } from './discover'
import { discoverSnapshotSessions, snapshotFamilyKey } from './snapshotCli'

const tempDirs: string[] = []
const previousSnapshotEnv = process.env.AGENT_ARCHIVE_SNAPSHOTS

function makeHome(): string {
  const dir = mkdtempSync(join(tmpdir(), 'aa-snapshot-cli-'))
  tempDirs.push(dir)
  return dir
}

function claudeLog(prompt: string): string {
  return [
    JSON.stringify({
      type: 'user',
      timestamp: '2026-12-22T08:00:00Z',
      cwd: '/tmp/snap-project',
      message: { role: 'user', content: [{ type: 'text', text: prompt }] },
    }),
    JSON.stringify({
      type: 'assistant',
      timestamp: '2026-12-22T08:01:00Z',
      message: { role: 'assistant', content: [{ type: 'text', text: 'Done.' }] },
    }),
  ].join('\n')
}

function writeSnapshotDb(
  home: string,
  rows: { key: string; text: string; sidecar?: string; agent?: string }[],
): string {
  const path = join(home, 'snapshots.db')
  const db = new DatabaseSync(path)
  db.exec(`
    CREATE TABLE snapshots (
      source_key TEXT PRIMARY KEY,
      agent TEXT NOT NULL,
      content BLOB NOT NULL,
      sidecar BLOB,
      sidecar_path TEXT,
      original_stamp TEXT NOT NULL,
      source_size INTEGER NOT NULL,
      stored_size INTEGER NOT NULL,
      captured_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `)
  const insert = db.prepare(
    `INSERT INTO snapshots (source_key, agent, content, sidecar, sidecar_path, original_stamp, source_size, stored_size, captured_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  for (const row of rows) {
    const content = zstdCompressSync(Buffer.from(row.text))
    const sidecar = row.sidecar ? zstdCompressSync(Buffer.from(row.sidecar)) : null
    insert.run(
      row.key,
      row.agent ?? 'claude-code',
      content,
      sidecar,
      row.sidecar ? '/tmp/summary.json' : null,
      'f:1:2',
      row.text.length,
      content.length + (sidecar?.length ?? 0),
      '2026-12-22T08:02:00Z',
      '2026-12-22T08:02:00Z',
    )
  }
  db.close()
  return path
}

afterEach(() => {
  if (previousSnapshotEnv === undefined) delete process.env.AGENT_ARCHIVE_SNAPSHOTS
  else process.env.AGENT_ARCHIVE_SNAPSHOTS = previousSnapshotEnv
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('CLI/MCP snapshot sources', () => {
  it('reads snapshot-only sessions and skips sources that still exist live', () => {
    const home = makeHome()
    const dbPath = writeSnapshotDb(home, [
      { key: '/snap/session-a.jsonl', text: claudeLog('Snapshot-only title') },
      { key: '/snap/live.jsonl', text: claudeLog('Snapshot duplicate title') },
    ])
    process.env.AGENT_ARCHIVE_SNAPSHOTS = dbPath

    const all = discoverSnapshotSessions(home, new Set())
    expect(all.errors).toEqual([])
    expect(all.sessions.map((s) => s.title).toSorted()).toEqual(['Snapshot duplicate title', 'Snapshot-only title'])
    expect(all.sessions[0]?.filePath).toMatch(/^\/snap\//)

    const filtered = discoverSnapshotSessions(home, new Set(['/snap/live.jsonl']))
    expect(filtered.sessions.map((s) => s.title)).toEqual(['Snapshot-only title'])
  })

  it('includes snapshot-only sessions in CLI discovery for a custom home with override', async () => {
    const home = makeHome()
    const dbPath = writeSnapshotDb(home, [{ key: '/snap/from-cli.jsonl', text: claudeLog('Snapshot via discovery') }])
    process.env.AGENT_ARCHIVE_SNAPSHOTS = dbPath

    const { sessions, errors } = await discoverSessions(home)
    expect(errors).toEqual([])
    expect(sessions.map((s) => s.title)).toContain('Snapshot via discovery')
    expect(sessions[0]?.agent).toBe('claude-code')
  })

  it('skips old snapshot generations when a live source family exists', { timeout: 15_000 }, () => {
    const home = makeHome()
    const dshDir = join(home, '.dsh', 'sessions', '--project--', 'session-1')
    const grokDir = '/grok/sessions/project/session-2'
    const dbPath = writeSnapshotDb(home, [
      { key: join(dshDir, 'session.v1.jsonl'), text: '{}', agent: 'dsh' },
      { key: `${grokDir}/chat_history.jsonl`, text: '{}', agent: 'grok-build' },
    ])
    process.env.AGENT_ARCHIVE_SNAPSHOTS = dbPath

    const result = discoverSnapshotSessions(home, new Set(), new Set([dshDir, grokDir]))
    expect(result.filesSeen).toBe(0)
    expect(result.errors).toEqual([])
    expect(snapshotFamilyKey('dsh', join(dshDir, 'session.v2.jsonl.zstd'))).toBe(dshDir)
    expect(snapshotFamilyKey('grok-build', `${grokDir}/updates.jsonl`)).toBe(grokDir)
    expect(snapshotFamilyKey('claude-code', `${grokDir}/updates.jsonl`)).toBeUndefined()
  })
})
