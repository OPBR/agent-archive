import { describe, it, expect } from 'vitest'
import { indexActivity, isoDay, periodWindow, summarize } from './insights'
import type { SessionSummary } from './types'

const at = (d: number, h = 12) => new Date(2024, 2, d, h).getTime()
const summary: SessionSummary = {
  agent: 'codex',
  cwd: 'C:/demo',
  filePath: 's1',
  id: 'one',
  title: 'test',
  project: 'demo',
  messageCount: 4,
  userMessageCount: 4,
  startedAt: '',
  updatedAt: '',
  codeBlockCount: 0,
  sourceStamp: 'a',
}
const data = indexActivity(
  [
    summary,
    { ...summary, filePath: 's2', id: 'two', agent: 'kimi', cwd: 'c:/Demo/' },
    { ...summary, filePath: 's3', id: 'three', cwd: '/demo' },
  ],
  [
    ['s1', 'a', JSON.stringify([at(-80), at(0, 23), at(1, 0), at(10, 22), at(10, 1), null])],
    ['s2', 'a', JSON.stringify([at(1), at(11)])],
    ['s3', 'a', JSON.stringify([at(10)])],
  ],
  at(11, 23),
)
const all = { from: data.first, to: data.today }
describe('insights', () => {
  it('uses inclusive local dates even across a leap day and DST', () => {
    for (const [p, s] of [
      ['insWeek', '2024-03-05'],
      ['insMonth', '2024-02-11'],
      ['insCurrent', '2024-03-01'],
      ['insYear', '2024-01-01'],
      ['insAll', '2023-12-11'],
    ] as const) {
      expect(isoDay(periodWindow(p, data, all).from)).toBe(s)
    }
    expect(data.missing).toBe(1)
  })
  it('drills into the same sessions and messages plotted for each interval', () => {
    for (const start of [1, 30, 90, 365, 1800]) {
      const stats = summarize(data, { from: data.today - start + 1, to: data.today })
      expect(stats.bins.reduce((n, b) => n + b.messages, 0)).toBe(stats.messages)
      for (const bin of stats.bins) {
        const subset = summarize(data, bin)
        expect(subset.results.length).toBe(bin.sessions)
        expect(subset.messages).toBe(bin.messages)
      }
    }
  })
  it('deduplicates sessions, ranks alternative filters and finds the latest matching event', () => {
    const month = periodWindow('insCurrent', data, all)
    const stats = summarize(data, month)
    expect(stats).toMatchObject({ days: 3, folders: 2, messages: 6 })
    expect(stats.results).toHaveLength(3)
    const filtered = summarize(data, month, 'codex', 'c:/demo')
    expect(filtered.results).toEqual([{ summary, count: 3, last: at(10, 22) }])
    expect(filtered.projects).toHaveLength(2)
    expect(filtered.agents).toHaveLength(2)
    expect(summarize(data, { from: data.today, to: data.today }, 'codex').results).toEqual([])
  })
})
