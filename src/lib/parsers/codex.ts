import {
  extractCodeBlocks,
  safeTimestamp,
  deriveTitle,
  projectFromCwd,
  type AgentMessage,
  type ParseOptions,
  type ParseResult,
} from '../types'
import { contentToText, genericMessageFrom, parseJsonlLines } from './generic'
import { imagesField, MediaCollector } from './media'

/**
 * Codex — ~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl
 * Known shapes (undocumented, changes between releases):
 *  - { type: 'session_meta', payload: { cwd, ... } } / { type: 'session_meta', cwd }
 *  - { type: 'response_item', payload: { type: 'message', role, content: [{ type: 'output_text'|'input_text', text }] } }
 *  - { type: 'response_item', payload: { type: 'function_call', name, arguments } }
 *  - { type: 'response_item', payload: { type: 'reasoning', summary: [...] } }
 *  - { type: 'event_msg', payload: { type: 'agent_message', message } }
 * Unknown payload types are skipped, never fatal.
 */
export function parseCodex(text: string, filePath: string, options: ParseOptions = {}): ParseResult {
  const messages: AgentMessage[] = []
  const warnings: ParseResult['warnings'] = []
  const media = new MediaCollector(options.media)
  let cwd = ''
  let startedAt = ''
  let updatedAt = ''
  let msgIndex = 0

  const push = (m: AgentMessage) => {
    m.id = `codex-${msgIndex++}`
    messages.push(m)
  }

  const { skippedLines } = parseJsonlLines(text, (value) => {
    if (!value || typeof value !== 'object') return
    const obj = value as Record<string, unknown>
    const ts = safeTimestamp(obj.timestamp ?? obj.ts)
    if (ts) {
      if (!startedAt) startedAt = ts
      updatedAt = ts
    }
    const payload = (
      obj.payload && typeof obj.payload === 'object' ? (obj.payload as Record<string, unknown>) : obj
    ) as Record<string, unknown>

    if (obj.type === 'session_meta' || payload.type === 'session_meta') {
      const metaCwd = payload.cwd ?? payload.working_directory ?? obj.cwd
      if (typeof metaCwd === 'string') cwd = metaCwd
      return
    }
    if (payload.type === 'message' || payload.type === 'agent_message') {
      const role = payload.role === 'user' ? 'user' : 'assistant'
      const body = contentToText(payload.content) || (typeof payload.message === 'string' ? payload.message : '')
      const extracted = media.collectContent(payload.content, `codex-${msgIndex}`)
      if (!body && extracted.found === 0) return
      push({
        id: '',
        role,
        text: body,
        timestamp: ts,
        ...imagesField(extracted.images),
        codeBlocks: extractCodeBlocks(body),
      })
      return
    }
    if (payload.type === 'function_call') {
      push({
        id: '',
        role: 'tool',
        text: '',
        timestamp: ts,
        toolName: typeof payload.name === 'string' ? payload.name : 'function_call',
        toolInput:
          typeof payload.arguments === 'string'
            ? payload.arguments.slice(0, 2000)
            : JSON.stringify(payload.arguments ?? '').slice(0, 2000),
        codeBlocks: [],
      })
      return
    }
    if (payload.type === 'reasoning') {
      const summary = Array.isArray(payload.summary)
        ? payload.summary
            .map((s) =>
              s && typeof s === 'object' && typeof (s as Record<string, unknown>).text === 'string'
                ? ((s as Record<string, unknown>).text as string)
                : '',
            )
            .join('\n')
        : ''
      if (summary) push({ id: '', role: 'assistant', text: '', thinking: summary, timestamp: ts, codeBlocks: [] })
      return
    }
    // response_item wrapping a plain message object
    if (obj.type === 'response_item' && payload.type === 'message') return
    const g = genericMessageFrom(value, msgIndex, media, `codex-${msgIndex}`)
    if (g) {
      g.id = `codex-${msgIndex++}`
      messages.push(g)
    }
  })

  if (messages.length === 0) return { session: null, warnings, skippedLines }
  const project = projectFromCwd(cwd) || 'Unknown project'
  return {
    session: {
      id: `codex:${filePath}`,
      agent: 'codex',
      title: deriveTitle(messages, 'Codex session'),
      project,
      cwd,
      startedAt: startedAt || updatedAt || new Date(0).toISOString(),
      updatedAt: updatedAt || startedAt || new Date(0).toISOString(),
      messageCount: messages.length,
      userMessageCount: messages.filter((m) => m.role === 'user').length,
      filePath,
      messages,
    },
    warnings,
    skippedLines,
  }
}
