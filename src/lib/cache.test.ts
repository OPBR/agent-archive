import { describe, expect, it } from 'vitest'
import {
  PARSER_VERSION,
  mergeSummaries,
  reconcile,
  searchableText,
  sessionToSummary,
  type SourceStateRow,
} from './cache'
import type { AgentMessage, AgentSession, SessionSummary, SourceFile } from './types'

function message(overrides: Partial<AgentMessage> = {}): AgentMessage {
  return { id: 'm1', role: 'user', text: '', codeBlocks: [], ...overrides }
}

function session(overrides: Partial<AgentSession> = {}): AgentSession {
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
    filePath: '/home/u/.claude/projects/demo/s1.jsonl',
    messages: [],
    ...overrides,
  }
}

function file(path: string, stamp = 'f:1:1', agent: SessionSummary['agent'] = 'claude-code'): SourceFile {
  return { agent, path, stamp }
}

function state(path: string, stamp: string, parserVersion = PARSER_VERSION): SourceStateRow {
  return {
    sourceKey: path,
    sourceStamp: stamp,
    parserVersion,
    ok: true,
    skippedLines: 0,
    updatedAt: '2026-01-02T00:00:00.000Z',
  }
}

describe('searchableText', () => {
  it('combines body, thinking, tool name and input', () => {
    const text = searchableText(
      message({
        text: 'hello',
        thinking: 'why',
        toolName: 'Read',
        toolInput: '{"path":"x"}',
      }),
    )
    expect(text).toContain('hello')
    expect(text).toContain('why')
    expect(text).toContain('Read')
    expect(text).toContain('"path":"x"')
  })

  it('drops control characters but keeps newlines and tabs', () => {
    const text = searchableText(message({ text: 'a\u0000b\u0007c\n\td' }))
    expect(text).toBe('abc\n\td')
  })

  it('caps bodies at 16k and tool payloads at 4k', () => {
    const body = 'x'.repeat(20_000)
    const tool = 'y'.repeat(10_000)
    const text = searchableText(message({ text: body, toolName: 'Bash', toolInput: tool }))
    expect(text.startsWith('x'.repeat(16_000))).toBe(true)
    expect(text).not.toContain('x'.repeat(16_001))
    expect(text).not.toContain('y'.repeat(4_001))
  })
})

describe('sessionToSummary', () => {
  it('counts code blocks and carries cache metadata', () => {
    const s = session({
      messages: [
        message({ codeBlocks: [{ lang: 'ts', code: 'a' }] }),
        message({
          id: 'm2',
          codeBlocks: [
            { lang: 'ts', code: 'b' },
            { lang: 'sh', code: 'c' },
          ],
        }),
      ],
    })
    const summary = sessionToSummary(s, { sourceStamp: 'f:2:3' })
    expect(summary.codeBlockCount).toBe(3)
    expect(summary.sourceKey).toBe(s.filePath)
    expect(summary.sourceStamp).toBe('f:2:3')
    expect(summary.parserVersion).toBe(PARSER_VERSION)
    expect('messages' in summary).toBe(false)
  })
})

describe('reconcile', () => {
  it('marks changed stamps, new files and old parser versions dirty', () => {
    const freshFile = file('/a')
    const changedFile = file('/b', 'f:9:9')
    const newFile = file('/c')
    const oldParserFile = file('/d')
    const summaries: SessionSummary[] = [
      sessionToSummary(session({ id: 'a', filePath: '/a' }), { sourceStamp: 'f:1:1' }),
      sessionToSummary(session({ id: 'b', filePath: '/b' }), { sourceStamp: 'f:1:1' }),
      sessionToSummary(session({ id: 'd', filePath: '/d' }), { sourceStamp: 'f:1:1' }),
    ]
    const result = reconcile([freshFile, changedFile, newFile, oldParserFile], summaries, [
      state('/a', 'f:1:1'),
      state('/b', 'f:1:1'),
      state('/d', 'f:1:1', PARSER_VERSION - 1),
    ])
    expect(result.dirty.map((f) => f.path)).toEqual(['/b', '/c', '/d'])
    expect(result.fresh.map((s) => s.id)).toEqual(['a'])
    expect(result.keepSourceKeys).toEqual(['/a', '/b', '/c', '/d'])
  })

  it('treats a successfully parsed zero-session source as fresh', () => {
    const result = reconcile([file('/empty')], [], [state('/empty', 'f:1:1')])
    expect(result.dirty).toEqual([])
    expect(result.fresh).toEqual([])
  })

  it('keeps a summary whose source state is fresh even without a stamp', () => {
    const summary = sessionToSummary(session({ filePath: '/a' }))
    delete summary.sourceStamp
    const result = reconcile([file('/a')], [summary], [state('/a', 'f:1:1')])
    expect(result.fresh.map((s) => s.id)).toEqual(['s1'])
  })
})

describe('mergeSummaries', () => {
  it('replaces by id and sorts by updatedAt', () => {
    const old = sessionToSummary(session({ id: 'a', updatedAt: '2026-01-01T00:00:00.000Z' }))
    const newer = sessionToSummary(session({ id: 'b', updatedAt: '2026-01-03T00:00:00.000Z' }))
    const replacement = sessionToSummary(session({ id: 'a', title: 'new', updatedAt: '2026-01-04T00:00:00.000Z' }))
    const merged = mergeSummaries([old, newer], [replacement])
    expect(merged.map((s) => s.id)).toEqual(['a', 'b'])
    expect(merged[0]?.title).toBe('new')
  })
})
