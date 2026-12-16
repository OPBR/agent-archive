import { parseWithAgent } from '../lib/parsers'
import type { AgentId, ParseOptions, ParseResult } from '../lib/types'

/**
 * Parser worker: keeps JSON parsing off the UI thread. The main thread
 * decides what to read and what to cache; this worker only transforms text
 * with the same TypeScript parsers used by the CLI and tests.
 */

export interface ParseRequest {
  id: number
  agent: AgentId
  text: string
  filePath: string
  options?: ParseOptions
}

export interface ParseResponse {
  id: number
  result?: ParseResult
  error?: string
}

const scope = globalThis as unknown as {
  addEventListener: (type: 'message', handler: (event: MessageEvent<ParseRequest>) => void) => void
  postMessage: (message: ParseResponse) => void
}

scope.addEventListener('message', (event) => {
  const { id, agent, text, filePath, options } = event.data
  let response: ParseResponse
  try {
    response = { id, result: parseWithAgent(agent, text, filePath, options) }
  } catch (error) {
    response = { id, error: error instanceof Error ? error.message : String(error) }
  }
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- worker scope has no target origin
  scope.postMessage(response)
})
