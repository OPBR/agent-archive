import { describe, expect, it } from 'vitest'
import { inspectMcpServersConfig, updateMcpServersConfig } from './mcpJsonConfig'
import { mcpClients } from './mcpClients'
import { filterSessions, getArchiveSession, listArchiveProjects, listRecentSessions, searchArchive } from './mcpTools'
import type { AgentSession } from './types'

function session(overrides: Partial<AgentSession> = {}): AgentSession {
  return {
    id: 's1',
    agent: 'grok-build',
    title: 'Fix launch screen',
    project: 'launch',
    cwd: '/work/launch',
    startedAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    messageCount: 3,
    userMessageCount: 1,
    filePath: '/tmp/.grok/sessions/a/s1/updates.jsonl',
    messages: [
      { id: 'm1', role: 'user', text: 'Fix the launch screen', codeBlocks: [] },
      { id: 'm2', role: 'assistant', text: 'I will inspect it.', codeBlocks: [] },
      {
        id: 'm3',
        role: 'tool',
        text: 'file contents',
        toolName: 'Read',
        toolInput: '{"path":"src/App.tsx"}',
        codeBlocks: [],
      },
    ],
    ...overrides,
  }
}

describe('MCP client snippets', () => {
  it('builds copy-only snippets for major clients with the sidecar path', () => {
    const entries = mcpClients('/Applications/Agent Archive.app/Contents/MacOS/aa', 'posix')
    expect(entries.map((e) => e.id)).toContain('codex')
    expect(entries.map((e) => e.id)).toContain('opencode')
    expect(entries.map((e) => e.id)).toContain('kimi')
    const codex = entries.find((e) => e.id === 'codex')!
    expect(codex.snippet).toContain('[mcp_servers.agent-archive]')
    expect(codex.snippet).toContain('/Applications/Agent Archive.app/Contents/MacOS/aa')
    expect(codex.command).toContain('codex mcp add')
    const opencode = entries.find((e) => e.id === 'opencode')!
    expect(opencode.snippet).toContain('"servers"')
    expect(JSON.parse(opencode.snippet).mcp.servers['agent-archive'].command).toEqual([
      '/Applications/Agent Archive.app/Contents/MacOS/aa',
      'mcp',
    ])
    const opencodeV1 = mcpClients('/bin/aa', 'posix', {
      openCodeVariant: 'v1',
      openCodeConfigPath: '/x/opencode.jsonc',
    })
    const v1Entry = opencodeV1.find((e) => e.id === 'opencode')!
    expect(v1Entry.configPath).toBe('/x/opencode.jsonc')
    expect(JSON.parse(v1Entry.snippet).mcp['agent-archive'].command).toEqual(['/bin/aa', 'mcp'])
    expect(JSON.parse(v1Entry.snippet).mcp.servers).toBeUndefined()
    const kimi = entries.find((e) => e.id === 'kimi')!
    expect(kimi.configPath).toContain('.kimi-code/mcp.json')
    expect(JSON.parse(kimi.snippet).mcpServers['agent-archive'].args).toEqual(['mcp'])
  })
})

describe('standard MCP JSON config editing', () => {
  it('preserves comments, unrelated servers and formatting', () => {
    const original = `{\n  // keep\n  "mcpServers": {\n    "other": { "command": "other" },\n  },\n}\n`
    expect(inspectMcpServersConfig(original)).toEqual({ connected: false, valid: true })
    const added = updateMcpServersConfig(original, 'C:\\Users\\Admin\\aa.exe', 'connect')
    expect(added.changed).toBe(true)
    expect(added.text).toContain('// keep')
    expect(added.text).toContain('"other"')
    expect(inspectMcpServersConfig(added.text)).toEqual({ connected: true, valid: true })
    const removed = updateMcpServersConfig(added.text, '', 'disconnect')
    expect(removed.changed).toBe(true)
    expect(removed.text).toContain('// keep')
    expect(removed.text).toContain('"other"')
    expect(inspectMcpServersConfig(removed.text).connected).toBe(false)
    expect(updateMcpServersConfig(removed.text, '', 'disconnect').changed).toBe(false)
  })

  it('creates a config when empty and rejects invalid JSON', () => {
    const created = updateMcpServersConfig('', '/bin/aa', 'connect')
    expect(created.changed).toBe(true)
    expect(JSON.parse(created.text).mcpServers['agent-archive'].command).toBe('/bin/aa')
    expect(inspectMcpServersConfig('{ bad').valid).toBe(false)
    expect(() => updateMcpServersConfig('{ bad', '/bin/aa', 'connect')).toThrow(/invalid JSON/)
  })
})

describe('MCP tools', () => {
  it('filters and searches sessions with plain-text snippets', () => {
    const sessions = [
      session(),
      session({
        id: 's2',
        agent: 'claude-code',
        project: 'other',
        cwd: '/work/other',
        updatedAt: '2026-11-01T10:00:00.000Z',
        messages: [{ id: 'x', role: 'user', text: 'deploy pipeline', codeBlocks: [] }],
      }),
    ]
    expect(filterSessions(sessions, { agent: 'grok-build' })).toHaveLength(1)
    const result = searchArchive(sessions, { query: 'launch', role: 'user' })
    expect(result.results[0]?.sessionId).toBe('s1')
    expect(result.results[0]?.snippet).toContain('launch')
    expect(result.results[0]?.snippet).not.toContain('<mark>')
    expect(searchArchive(sessions, { query: 'deploy', project: 'other' }).results[0]?.sessionId).toBe('s2')
    expect(searchArchive(sessions, { query: 'zzz-nothing' }).results).toEqual([])
  })

  it('folds Vietnamese diacritics in MCP search results', () => {
    const sessions = [
      session({
        id: 'vi',
        messages: [
          {
            id: 'v1',
            role: 'user',
            text: 'Quyết định về bảo mật và đồng tiền ở Đà Nẵng, rồi kiểm tra checkout endpoint.',
            codeBlocks: [],
          },
        ],
      }),
    ]
    const result = searchArchive(sessions, { query: 'dinh bao mat dong tien da nang' })
    expect(result.results).toHaveLength(1)
    expect(result.results[0]?.snippet).toContain('định')
    expect(result.results[0]?.snippet).toContain('bảo mật')
    expect(result.results[0]?.snippet).not.toContain('<mark>')
    expect(searchArchive(sessions, { query: 'checkout' }).results).toHaveLength(1)
  })

  it('reads a session with bounded, optional tool content', () => {
    const s = session()
    const plain = getArchiveSession([s], { session_id: 's1' })
    if ('error' in plain) throw new Error(plain.error)
    expect(plain.messages.map((m) => m.role)).toEqual(['user', 'assistant'])
    expect(plain.truncated).toBe(false)
    const withTools = getArchiveSession([s], { session_id: 's1', include_tools: true, max_chars: 500 })
    if ('error' in withTools) throw new Error(withTools.error)
    expect(withTools.messages.some((m) => m.role === 'tool')).toBe(true)
    expect('error' in getArchiveSession([s], { session_id: 'missing' })).toBe(true)
  })

  it('applies the role filter before the search cap', () => {
    const manyTools = [
      ...Array.from({ length: 510 }, (_, i) => ({
        id: `t${i}`,
        role: 'tool' as const,
        text: 'needle tool output',
        codeBlocks: [],
      })),
      { id: 'a1', role: 'assistant' as const, text: 'needle assistant answer', codeBlocks: [] },
    ]
    const result = searchArchive([session({ id: 'big', messages: manyTools })], {
      query: 'needle',
      role: 'assistant',
    })
    expect(result.results).toHaveLength(1)
    expect(result.results[0]?.messageId).toBe('a1')
  })

  it('lists recent sessions and projects', () => {
    const sessions = [
      session(),
      session({
        id: 's2',
        project: 'other',
        cwd: '/work/other',
        updatedAt: '2026-12-03T10:00:00.000Z',
        messages: [],
      }),
    ]
    expect(listRecentSessions(sessions, { limit: 1 }).sessions[0]?.id).toBe('s2')
    expect(listArchiveProjects(sessions).projects.map((p) => p.project)).toEqual(['other', 'launch'])
  })
})
