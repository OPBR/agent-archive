import type { connectChat as connect } from '../src/lib/chatConnection'
import type { ChatEntry } from '../src/lib/chatProtocol'
import { projectFor } from './projects'
import { files, response, testResult } from './simulation'

export const connectChat: typeof connect = (_agent, cwd, _session, emit) => {
  const p = projectFor(cwd)
  let turn = 0
  const timers = new Set<number>()
  const schedule = (ms: number, action: () => void) => {
    const timer = window.setTimeout(() => {
      timers.delete(timer)
      action()
    }, ms)
    timers.add(timer)
  }
  return {
    send(text) {
      const plan = response(p, text)
      const id = String(++turn)
      const entry = (part: ChatEntry) => emit({ kind: 'entry', entry: { ...part, key: id + part.key } })
      if (plan.known) {
        const read = { key: 'read', role: 'tool', text: plan.file, tool: 'Read' } as const
        entry({ ...read, status: 'running' })
        schedule(280, () => entry({ ...read, status: 'done', output: files(p).current[plan.file] }))
      }
      if (plan.edit) {
        const edit = { key: 'edit', role: 'tool', tool: 'Edit', text: plan.file } as const
        schedule(340, () => entry({ ...edit, status: 'running' }))
        schedule(740, () => entry({ ...edit, status: 'done', output: plan.commit() }))
      }
      if (plan.testing) {
        const run = { key: 'run', role: 'tool', tool: 'Bash', text: 'pnpm test' } as const
        schedule(800, () => entry({ ...run, status: 'running' }))
        schedule(1100, () => entry({ ...run, status: 'done', output: testResult(p) }))
      }
      schedule(plan.testing ? 1150 : 350, () => {
        const message = Array.from(plan.message())
        for (let i = 1; i <= 16; i++)
          schedule(i * 60, () => {
            entry({
              key: 'reply',
              role: 'assistant',
              status: i === 16 ? 'done' : 'running',
              text: message.slice(0, Math.ceil((message.length * i) / 16)).join(''),
            })
            if (i === 16) emit({ kind: 'done' })
          })
      })
    },
    async close() {
      for (const timer of timers) clearTimeout(timer)
      timers.clear()
    },
  }
}
