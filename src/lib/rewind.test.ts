import { describe, it, expect } from 'vitest'
import { collectYears, describe as report, userTimes } from './rewind'
import type { SessionSummary, AgentMessage } from './types'
import { parseWithAgent } from './parsers'
const s: SessionSummary = {
  id: 's',
  filePath: 'private-file',
  agent: 'codex',
  cwd: '/private/secret',
  project: 'secret',
  title: 'private-title',
  sourceStamp: 'ok',
  messageCount: 3,
  userMessageCount: 3,
  codeBlockCount: 0,
  startedAt: '',
  updatedAt: '',
}
const day = (y: number, d: number) => new Date(y, 0, d, 23).getTime()
const now = day(2027, 1)
describe('local rewind', () => {
  it('reads Codex and Claude user events without counting tool returns or injected context', () => {
    const timestamp = new Date(day(2025, 1)).toISOString()
    const codex = parseWithAgent(
      'codex',
      ['<environment_context>test</environment_context>', 'Inspect the test']
        .map((text) =>
          JSON.stringify({
            timestamp,
            payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] },
          }),
        )
        .join('\n'),
      'sample.jsonl',
    )
    const claude = parseWithAgent(
      'claude-code',
      [[{ type: 'text', text: 'Run the test' }], [{ type: 'tool_result', content: 'test complete' }]]
        .map((content) => JSON.stringify({ type: 'user', timestamp, message: { role: 'user', content } }))
        .join('\n'),
      'sample.jsonl',
    )
    for (const result of [codex, claude]) expect(userTimes(result.session!.messages)).toEqual([Date.parse(timestamp)])
  })
  it('counts user text only and flags unknown times', () => {
    const m: AgentMessage = { id: '1', text: 'hello', timestamp: 'invalid', role: 'user', codeBlocks: [] }
    expect(
      userTimes([
        m,
        { ...m, role: 'assistant' },
        { ...m, role: 'tool' },
        { ...m, text: '<environment_context>hidden</environment_context>' },
        { ...m, timestamp: new Date(now).toISOString() },
      ]),
    ).toEqual([null, now])
  })
  it('splits years by local day, excludes bad dates and stale stamps and counts a snapshot only once', () => {
    const r = collectYears(
      [s, s, { ...s, filePath: 'stale' }],
      [
        [
          s.filePath,
          'ok',
          JSON.stringify([day(2024, 366), day(2025, 1), day(2025, 1), day(2025, 2), null, 0, now + 1]),
        ],
        ['stale', 'old', '[]'],
      ],
      now,
    )
    expect(r.missing).toBe(3)
    expect(r.uncached).toBe(1)
    expect(r.years.get(2024)?.counts[365]).toBe(1)
    const result = report(r.years.get(2025)!, 2025)
    expect(result.card).toMatchObject({ messages: 3, days: 2, sessions: 1, streak: 2, projectCount: 1 })
    expect(result.peak).toBe(23)
    expect(JSON.stringify(result.card)).not.toMatch(/private|secret/)
  })
  it('counts multiple assistants on the same day without duplicating project days', () => {
    const times = JSON.stringify([day(2026, 1), day(2026, 3)])
    const r = collectYears(
      [s, { ...s, agent: 'claude-code', filePath: 'other' }],
      [
        [s.filePath, 'ok', times],
        ['other', 'ok', times],
      ],
      now,
    )
    const result = report(r.years.get(2026)!, 2026)
    expect(result.card).toMatchObject({ multi: 2, days: 2, streak: 1, projectCount: 1 })
    expect(result.projects[0].n).toBe(2)
    expect(result.card.agents.map((a) => a.percent)).toEqual([50, 50])
  })
})
