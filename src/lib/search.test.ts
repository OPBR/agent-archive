import { describe, expect, it } from 'vitest'
import { searchSessions } from './search'
import type { AgentSession } from './types'

function sessionWith(text: string): AgentSession {
  return {
    id: 's1',
    agent: 'claude-code',
    title: 'Demo',
    project: 'demo',
    cwd: '/demo',
    startedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    messageCount: 1,
    userMessageCount: 1,
    filePath: '/demo/s1.jsonl',
    messages: [{ id: 'm1', role: 'user', text, codeBlocks: [] }],
  }
}

describe('searchSessions snippets', () => {
  it('escapes log text before adding highlight markers', () => {
    const hits = searchSessions([sessionWith('<img src=x onerror=alert(1)>')], 'img')
    expect(hits).toHaveLength(1)
    expect(hits[0]?.snippet).toContain('&lt;')
    expect(hits[0]?.snippet).toContain('&gt;')
    expect(hits[0]?.snippet).toContain('<mark>img</mark>')
    expect(hits[0]?.snippet).not.toContain('<img')
  })

  it('escapes quotes, ampersands and angle brackets', () => {
    const hits = searchSessions([sessionWith('a & b <c> "d" \'e\'')], 'd')
    const snippet = hits[0]?.snippet ?? ''
    expect(snippet).toContain('&amp;')
    expect(snippet).toContain('&lt;c&gt;')
    expect(snippet).toContain('&quot;<mark>d</mark>&quot;')
    expect(snippet).toContain('&#39;e&#39;')
  })

  it('matches CJK substrings and camelCase identifiers', () => {
    const hits = searchSessions([sessionWith('我的会话里提到 openCode 的配置')], 'opencode')
    expect(hits[0]?.snippet).toContain('<mark>openCode</mark>')
    expect(searchSessions([sessionWith('我的会话')], '会话')).toHaveLength(1)
  })

  it('folds Vietnamese diacritics and đ/Đ while keeping accents in snippets', () => {
    const session = sessionWith('Quyết định về bảo mật và đồng tiền ở Đà Nẵng, rồi kiểm tra checkout endpoint.')
    const hits = searchSessions([session], 'quyet dinh bao mat dong tien da nang')
    expect(hits).toHaveLength(1)
    const snippet = hits[0]?.snippet ?? ''
    expect(snippet).toContain('<mark>Quyết</mark>')
    expect(snippet).toContain('<mark>định</mark>')
    expect(snippet).toContain('<mark>Đà</mark>')
    expect(snippet).toContain('checkout endpoint')
    expect(snippet).not.toContain('<mark>Quyet</mark>')
    expect(searchSessions([session], 'Định')).toHaveLength(1)
    expect(searchSessions([session], 'checkout')).toHaveLength(1)
  })
})
