import {
  extractCodeBlocks,
  safeTimestamp,
  deriveTitle,
  projectFromCwd,
  type AgentMessage,
  type ParseOptions,
  type ParseResult,
} from '../types'
import { imagesField, MediaCollector } from './media'

interface OpenCodePart {
  type?: string
  text?: string
  tool?: string
  state?: Record<string, unknown>
}

interface OpenCodeMessage {
  id?: string
  time_created?: number
  data?: Record<string, unknown>
  parts?: OpenCodePart[]
}

interface OpenCodePayload {
  session?: Record<string, unknown>
  messages?: OpenCodeMessage[]
}

function toolOutput(value: unknown): string {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>
    if (typeof o.output === 'string') return o.output
    if (typeof o.text === 'string') return o.text
    return JSON.stringify(value)
  }
  if (value == null) return ''
  return String(value)
}

/**
 * OpenCode — ~/.local/share/opencode/opencode.db (SQLite).
 *
 * The desktop backend opens the database read-only and hands the frontend a
 * JSON document for one session ({ session, messages: [{ data, parts }] }),
 * because a raw .db file cannot be parsed line-by-line. Session/message/part
 * rows are OpenCode's own schema; text, reasoning and tool parts map directly
 * onto Agent Archive's message model.
 */
export function parseOpenCode(text: string, filePath: string, options: ParseOptions = {}): ParseResult {
  let payload: OpenCodePayload
  try {
    payload = JSON.parse(text) as OpenCodePayload
  } catch {
    return {
      session: null,
      warnings: [{ filePath, line: 1, reason: 'OpenCode session payload is not valid JSON' }],
      skippedLines: 1,
    }
  }

  const session = payload.session
  if (!session || typeof session.id !== 'string') {
    return { session: null, warnings: [], skippedLines: 1 }
  }

  const messages: AgentMessage[] = []
  const media = new MediaCollector(options.media)
  let msgIndex = 0
  const rawMessages = Array.isArray(payload.messages) ? payload.messages : []

  for (const m of rawMessages) {
    if (!m || typeof m !== 'object') continue
    const data = (m.data ?? {}) as Record<string, unknown>
    const role = data.role === 'user' ? 'user' : data.role === 'assistant' ? 'assistant' : null
    if (!role) continue
    const ts = safeTimestamp(m.time_created)
    const textParts: string[] = []
    const reasoningParts: string[] = []
    const tools: OpenCodePart[] = []

    for (const p of Array.isArray(m.parts) ? m.parts : []) {
      if (!p || typeof p !== 'object') continue
      if (p.type === 'text' && typeof p.text === 'string') textParts.push(p.text)
      else if (p.type === 'reasoning' && typeof p.text === 'string') reasoningParts.push(p.text)
      else if (p.type === 'tool') tools.push(p)
    }

    const body = textParts.join('\n')
    const thinking = reasoningParts.join('\n\n')
    const parts = Array.isArray(m.parts) ? m.parts : []
    const extracted = media.collectContent(parts, `opencode-${m.id ?? msgIndex}`)
    if (body || thinking || extracted.found > 0) {
      messages.push({
        id: `opencode-${m.id ?? msgIndex++}`,
        role,
        text: body,
        timestamp: ts,
        thinking: thinking || undefined,
        ...imagesField(extracted.images),
        codeBlocks: extractCodeBlocks(body),
      })
    }

    for (const t of tools) {
      const state = (t.state ?? {}) as Record<string, unknown>
      const input = state.input == null ? '' : JSON.stringify(state.input)
      messages.push({
        id: `opencode-${m.id ?? msgIndex++}-tool-${msgIndex++}`,
        role: 'tool',
        text: toolOutput(state.output).slice(0, 20_000),
        timestamp: ts,
        toolName: typeof t.tool === 'string' ? t.tool : 'tool',
        toolInput: input.slice(0, 2_000) || undefined,
        codeBlocks: [],
      })
    }
  }

  if (messages.length === 0) return { session: null, warnings: [], skippedLines: 0 }

  const cwd = typeof session.directory === 'string' ? session.directory : ''
  const title = typeof session.title === 'string' ? session.title.trim() : ''
  const startedAt = safeTimestamp(session.time_created)
  const updatedAt = safeTimestamp(session.time_updated)
  return {
    session: {
      id: `opencode:${session.id}`,
      agent: 'opencode',
      title: title && !/^new session/i.test(title) ? title : deriveTitle(messages, 'OpenCode session'),
      project: projectFromCwd(cwd) || 'Unknown project',
      cwd,
      startedAt: startedAt || updatedAt || new Date(0).toISOString(),
      updatedAt: updatedAt || startedAt || new Date(0).toISOString(),
      messageCount: messages.length,
      userMessageCount: messages.filter((m) => m.role === 'user').length,
      filePath,
      messages,
    },
    warnings: [],
    skippedLines: 0,
  }
}
