import { describe, expect, it } from 'vitest'
import {
  describeTool,
  patchStats,
  formatDuration,
  groupTimeline,
  latestOutputLine,
  summarizeWork,
  toolCategory,
} from './chatTimeline'
import { createT } from './i18n'
import type { ChatEntry } from './chatProtocol'

const tool = (key: string, name: string, text = '', extra: Partial<ChatEntry> = {}): ChatEntry => ({
  key,
  role: 'tool',
  tool: name,
  text,
  status: 'done',
  ...extra,
})

describe('chatTimeline', () => {
  it('groups consecutive thinking and tool entries while keeping messages ordered', () => {
    const entries: ChatEntry[] = [
      { key: 'u1', role: 'user', text: 'do it' },
      { key: 't1', role: 'thinking', text: 'plan', status: 'done' },
      tool('b1', 'Bash', 'npm test'),
      { key: 'a1', role: 'assistant', text: 'done', status: 'done' },
      tool('e1', 'Edit', 'src/app.ts\n+const a = 1'),
      { key: 's1', role: 'system', text: 'note' },
    ]
    const blocks = groupTimeline(entries)
    expect(blocks.map((block) => block.kind)).toEqual(['entry', 'work', 'entry', 'work', 'entry'])
    expect(blocks[1]).toMatchObject({ key: 'work-t1' })
    expect(blocks[1].kind === 'work' && blocks[1].entries.map((entry) => entry.key)).toEqual(['t1', 'b1'])
  })

  it('summarizes commands, edits, other tools and failures', () => {
    const summary = summarizeWork([
      tool('c1', 'Bash', 'npm test'),
      tool('c2', 'commandExecution', 'git status', { status: 'failed', failed: true }),
      tool('e1', 'Edit', 'src/app.ts'),
      tool('e2', 'fileChange', 'README.md'),
      tool('r1', 'Read', 'package.json'),
      { key: 't1', role: 'thinking', text: 'hmm', status: 'done' },
    ])
    expect(summary).toEqual({ commands: 2, edits: 2, tools: 0, reads: 1, searches: 0, failures: 1 })
  })

  it('classifies common tools and picks a readable first line', () => {
    expect(toolCategory('Bash')).toBe('shell')
    expect(toolCategory('commandExecution')).toBe('shell')
    expect(toolCategory('MultiEdit')).toBe('edit')
    expect(toolCategory('Read')).toBe('read')
    expect(toolCategory('Grep')).toBe('search')
    expect(toolCategory('webSearch')).toBe('web')
    expect(toolCategory('mcp__memory')).toBe('tool')
    expect(describeTool(tool('e1', 'Edit', 'src/app.ts\n- old\n+ new'))).toEqual({
      category: 'edit',
      name: 'Edit',
      detail: 'src/app.ts',
    })
    expect(describeTool(tool('j1', 'Bash', '{"command":"rm -rf"}'))).toMatchObject({ detail: '' })
  })

  it('keeps the latest non-empty output line', () => {
    expect(latestOutputLine('first\n\n  last line  \n')).toBe('last line')
    expect(latestOutputLine(undefined)).toBe('')
  })

  it('formats elapsed time in the active language', () => {
    expect(formatDuration(400, createT('en'))).toBe('0s')
    expect(formatDuration(12_400, createT('en'))).toBe('12s')
    expect(formatDuration(65_000, createT('zh'))).toBe('1 分 5 秒')
  })
})

it('isolates edits and failures from routine operations without duplicating rows', () => {
  const groups = groupTimeline([
    tool('1', 'Read'),
    tool('2', 'Grep'),
    tool('3', 'Edit'),
    tool('4', 'Bash', '', { status: 'failed' }),
    tool('5', 'Read'),
  ])
  expect(groups.map((b) => (b.kind === 'work' ? b.entries.map((e) => e.key) : []))).toEqual([
    ['1', '2'],
    ['3'],
    ['4'],
    ['5'],
  ])
})
it('counts complete unified diffs only', () => {
  const patch = 'file.ts\n@@ -1,2 +1,3 @@\n unchanged\n-old\n+new'
  expect(patchStats(patch)).toBeNull()
  expect(patchStats(patch + '\n+more')).toEqual({ added: 2, removed: 1 })
  expect(patchStats('file.ts\n- old\n+ new')).toBeNull()
})
