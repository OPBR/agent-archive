import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it } from 'vitest'
import { discoverSessions } from './discover'

const tempDirs: string[] = []
function makeHome(): string {
  const dir = mkdtempSync(join(tmpdir(), 'aa-extra-sources-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

describe('CLI/MCP extra sources', () => {
  it('discovers OpenCode sessions from the read-only SQLite database', async () => {
    const home = makeHome()
    const dbPath = join(home, '.local', 'share', 'opencode', 'opencode.db')
    mkdirSync(dirname(dbPath), { recursive: true })
    const db = new DatabaseSync(dbPath)
    db.exec(`
      CREATE TABLE session (id TEXT PRIMARY KEY, title TEXT, directory TEXT, time_created INTEGER, time_updated INTEGER, time_archived INTEGER);
      CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, time_created INTEGER, data TEXT);
      CREATE TABLE part (id TEXT, message_id TEXT, time_created INTEGER, data TEXT);
    `)
    db.prepare('INSERT INTO session VALUES (?, ?, ?, ?, ?, NULL)').run(
      'ses_1',
      'OpenCode demo',
      '/tmp/oc-proj',
      1796000000,
      1796000100,
    )
    db.prepare('INSERT INTO message VALUES (?, ?, ?, ?)').run(
      'm1',
      'ses_1',
      1796000001,
      JSON.stringify({ role: 'user' }),
    )
    db.prepare('INSERT INTO message VALUES (?, ?, ?, ?)').run(
      'm2',
      'ses_1',
      1796000002,
      JSON.stringify({ role: 'assistant' }),
    )
    db.prepare('INSERT INTO part VALUES (?, ?, ?, ?)').run(
      'p1',
      'm1',
      1796000001,
      JSON.stringify({ type: 'text', text: 'Hello from OpenCode' }),
    )
    db.prepare('INSERT INTO part VALUES (?, ?, ?, ?)').run(
      'p2',
      'm2',
      1796000002,
      JSON.stringify({ type: 'text', text: 'Hello back' }),
    )
    db.close()

    const { sessions } = await discoverSessions(home)
    const session = sessions.find((s) => s.agent === 'opencode')
    expect(session?.id).toBe('opencode:ses_1')
    expect(session?.cwd).toBe('/tmp/oc-proj')
    expect(session?.messages.map((m) => m.role)).toEqual(['user', 'assistant'])
  })

  it('discovers GitHub Copilot CLI sessions from SQLite', async () => {
    const home = makeHome()
    const dbPath = join(home, '.copilot', 'session-store.db')
    mkdirSync(dirname(dbPath), { recursive: true })
    const db = new DatabaseSync(dbPath)
    db.exec(`
      CREATE TABLE sessions (id TEXT PRIMARY KEY, cwd TEXT, branch TEXT, summary TEXT, created_at TEXT, updated_at TEXT);
      CREATE TABLE turns (session_id TEXT, user_message TEXT, assistant_response TEXT, timestamp TEXT, turn_index INTEGER);
    `)
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?)').run(
      's1',
      '/tmp/copilot-proj',
      'main',
      'Copilot demo',
      '2026-12-01T10:00:00Z',
      '2026-12-01T10:05:00Z',
    )
    db.prepare('INSERT INTO turns VALUES (?, ?, ?, ?, ?)').run(
      's1',
      'Add health check',
      'Done',
      '2026-12-01T10:01:00Z',
      0,
    )
    db.close()

    const { sessions } = await discoverSessions(home)
    const session = sessions.find((s) => s.agent === 'copilot')
    expect(session?.id).toBe('copilot:s1')
    expect(session?.title).toBe('Copilot demo')
    expect(session?.messages).toHaveLength(2)
  })

  it('discovers the newest DeepSeek Harness generation and skips older ones', async () => {
    const home = makeHome()
    const base = join(home, '.dsh', 'sessions', '--tmp--', 's1')
    const v1 = [
      JSON.stringify({ type: 'session', data: { id: 's1', cwd: '/tmp/dsh-proj' } }),
      JSON.stringify({ type: 'user/message', data: { content: 'Hello' } }),
      JSON.stringify({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Old' }] } } }),
      JSON.stringify({ type: 'session/title', data: { title: 'Old title' } }),
    ].join('\n')
    const v2 = [
      JSON.stringify({ type: 'session', data: { id: 's1', cwd: '/tmp/dsh-proj' } }),
      JSON.stringify({ type: 'user/message', data: { content: 'Hello' } }),
      JSON.stringify({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'New' }] } } }),
      JSON.stringify({ type: 'session/title', data: { title: 'New title' } }),
    ].join('\n')
    write(join(base, 'session.v1.jsonl'), v1)
    write(join(base, 'session.v2.jsonl'), v2)

    const { sessions } = await discoverSessions(home)
    const dsh = sessions.filter((s) => s.agent === 'dsh')
    expect(dsh).toHaveLength(1)
    expect(dsh[0]?.title).toBe('New title')
    expect(dsh[0]?.cwd).toBe('/tmp/dsh-proj')
  })
})
