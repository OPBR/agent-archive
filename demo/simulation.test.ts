// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { projects, sessions } from './projects'
import { command, files } from './simulation'
import { connectChat } from './reply'

it('provides searchable multi-turn examples across the supported agents', () => {
  expect(new Set(sessions.map((s) => s.id)).size).toBe(150)
  expect(new Set(sessions.map((s) => s.agent)).size).toBe(12)
  expect(new Set(sessions.map((s) => s.cwd)).size).toBe(6)
  expect(sessions.filter((s) => s.userMessageCount >= 3)).toHaveLength(20)
})

it('cancels pending edits and shares completed edits only within the selected project', async () => {
  vi.useFakeTimers()
  try {
    const [p, other] = projects
    const shell = { cwd: p.cwd, dir: '', line: '', log: '', tool: 'shell' }
    const run = (line: string) => command(p, shell, line)
    const emit = vi.fn<Parameters<typeof connectChat>[3]>()
    const first = connectChat('claude-code', p.cwd, undefined, emit)
    first.send('fix this')
    vi.advanceTimersByTime(400)
    await first.close()
    vi.runAllTimers()
    expect(run('pnpm test')).toContain('FAIL')
    const next = connectChat('codex', p.cwd, undefined, emit)
    next.send('修复重复提交')
    vi.runAllTimers()
    expect(emit).toHaveBeenLastCalledWith({ kind: 'done' })
    expect(run('git diff')).toContain(p.file)
    expect(run('cat ' + p.file)).toBe(p.after)
    expect(run('pnpm test')).toContain('PASS')
    expect(files(other).changes).toEqual({})
    expect(run('cat ../../.env')).toBe('No such example path')
    await next.close()
  } finally {
    vi.useRealTimers()
  }
})
