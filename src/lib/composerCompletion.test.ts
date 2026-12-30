import { describe, expect, it } from 'vitest'
import {
  applyCompletion,
  completionTarget,
  fileMention,
  filterCompletions,
  type CompletionItem,
} from './composerCompletion'

const commands: CompletionItem[] = [
  { value: 'compact', label: '/compact' },
  { value: 'context', label: '/context' },
  { value: 'cost', label: '/cost' },
]

describe('composer completion', () => {
  it('detects slash commands only at the start of the draft and stops at whitespace', () => {
    expect(completionTarget('/co', 3)).toEqual({ kind: 'slash', start: 0, end: 3, query: 'co' })
    expect(completionTarget('  /co', 5)).toEqual({ kind: 'slash', start: 2, end: 5, query: 'co' })
    expect(completionTarget('hello /co', 9)).toBeNull()
    expect(completionTarget('/compact now', 12)).toBeNull()
    expect(completionTarget('/compact', 4)).toEqual({ kind: 'slash', start: 0, end: 8, query: 'com' })
  })

  it('detects @ file mentions after whitespace and keeps the token end', () => {
    expect(completionTarget('@src/ap', 7)).toEqual({ kind: 'file', start: 0, end: 7, query: 'src/ap' })
    expect(completionTarget('check @src/ap please', 13)).toEqual({
      kind: 'file',
      start: 6,
      end: 13,
      query: 'src/ap',
    })
    expect(completionTarget('a@b', 3)).toBeNull()
    expect(completionTarget('@src/ap', 3)).toEqual({ kind: 'file', start: 0, end: 7, query: 'sr' })
  })

  it('ranks prefix matches and filters commands', () => {
    expect(filterCompletions(commands, 'co').map((item) => item.value)).toEqual(['compact', 'context', 'cost'])
    expect(filterCompletions(commands, 'cost').map((item) => item.value)).toEqual(['cost'])
    expect(filterCompletions(commands, '')).toEqual(commands)
  })

  it('replaces the token and quotes file paths with spaces', () => {
    const target = completionTarget('/co', 3)!
    expect(applyCompletion('/co', target, { value: 'compact', label: '/compact' })).toEqual({
      text: '/compact ',
      caret: 9,
    })
    const file = completionTarget('see @app', 8)!
    expect(applyCompletion('see @app now', file, { value: 'src/app.ts', label: 'src/app.ts' })).toEqual({
      text: 'see @src/app.ts now',
      caret: 15,
    })
    expect(fileMention('docs/my file.md')).toBe('"docs/my file.md"')
    expect(applyCompletion('@my', completionTarget('@my', 3)!, { value: 'my file.md', label: 'my file.md' }).text).toBe(
      '@"my file.md" ',
    )
  })
})
