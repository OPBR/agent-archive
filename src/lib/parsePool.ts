import { parseWithAgent } from './parsers'
import type { AgentId, ParseOptions, ParseResult } from './types'
import type { ParseRequest, ParseResponse } from '../workers/parser.worker'

export interface ParseTask {
  agent: AgentId
  text: string
  filePath: string
  options?: ParseOptions
}

export interface ParsePool {
  parse(task: ParseTask): Promise<ParseResult>
  dispose(): void
  /** True when parsing runs off the main thread. */
  readonly threaded: boolean
}

interface Job {
  task: ParseTask
  resolve: (result: ParseResult) => void
  reject: (error: Error) => void
}

interface Slot {
  worker: Worker
  job: Job | null
  requestId: number
}

export function defaultPoolSize(): number {
  const cores =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : 2
  return Math.max(1, Math.min(4, cores - 1))
}

/**
 * A small worker pool with a synchronous fallback. Workers are optional: the
 * CLI, tests and browsers without module workers keep working, just on the
 * main thread. Parsers never throw on bad input, so worker errors are limited
 * to infrastructure failures; those jobs resolve to an empty result instead of
 * failing a scan.
 */
export function createParsePool(size: number = defaultPoolSize()): ParsePool {
  if (typeof Worker === 'undefined' || size <= 0) return syncPool()

  const slots: Slot[] = []
  const queue: Job[] = []
  let disposed = false
  let nextRequestId = 1

  const finish = (slot: Slot, job: Job, result: ParseResult) => {
    slot.job = null
    job.resolve(result)
    pump()
  }

  const fail = (slot: Slot, job: Job, error: Error) => {
    slot.job = null
    job.reject(error)
    pump()
  }

  const pump = () => {
    if (disposed) return
    for (const slot of slots) {
      if (slot.job || queue.length === 0) continue
      const job = queue.shift()
      if (!job) return
      slot.job = job
      slot.requestId = nextRequestId++
      const request: ParseRequest = {
        id: slot.requestId,
        agent: job.task.agent,
        text: job.task.text,
        filePath: job.task.filePath,
        options: job.task.options,
      }
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Worker.postMessage takes a transfer list, not a target origin
      slot.worker.postMessage(request)
    }
  }

  try {
    for (let i = 0; i < size; i++) {
      const worker = new Worker(new URL('../workers/parser.worker.ts', import.meta.url), {
        type: 'module',
      })
      const slot: Slot = { worker, job: null, requestId: 0 }
      worker.addEventListener('message', (event: MessageEvent<ParseResponse>) => {
        const job = slot.job
        if (!job || event.data.id !== slot.requestId) return
        if (event.data.error) {
          fail(slot, job, new Error(event.data.error))
          return
        }
        finish(slot, job, event.data.result ?? { session: null, warnings: [], skippedLines: 0 })
      })
      worker.addEventListener('error', (event) => {
        const job = slot.job
        if (job) fail(slot, job, new Error(event.message || 'parser worker failed'))
      })
      slots.push(slot)
    }
  } catch {
    for (const slot of slots) slot.worker.terminate()
    return syncPool()
  }

  return {
    threaded: true,
    parse(task) {
      if (disposed) return Promise.resolve(empty())
      return new Promise<ParseResult>((resolve, reject) => {
        queue.push({ task, resolve, reject })
        pump()
      })
    },
    dispose() {
      disposed = true
      for (const slot of slots) slot.worker.terminate()
      for (const job of queue.splice(0)) job.reject(new Error('parser pool disposed'))
    },
  }
}

function empty(): ParseResult {
  return { session: null, warnings: [], skippedLines: 0 }
}

function syncPool(): ParsePool {
  return {
    threaded: false,
    async parse(task) {
      return parseWithAgent(task.agent, task.text, task.filePath, task.options)
    },
    dispose() {
      /* nothing to release */
    },
  }
}
