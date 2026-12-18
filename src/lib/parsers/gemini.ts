import {
  extractCodeBlocks,
  safeTimestamp,
  deriveTitle,
  type AgentMessage,
  type ParseOptions,
  type ParseResult,
} from '../types'
import { contentToText, parseJsonlLines } from './generic'
import { imagesField, MediaCollector } from './media'

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

interface GeminiMessage {
  id?: unknown
  timestamp?: unknown
  type?: unknown
  content?: unknown
  parts?: unknown
  toolCalls?: unknown
}

/**
 * Gemini CLI — ~/.gemini/tmp/<slug>/chats/session-*.json[l]
 *
 * Older builds write a single JSON document `{ sessionId, startTime,
 * lastUpdated, messages: [...] }`; newer builds stream JSONL where
 * `{ type: '$set', key: 'messages', value: [...] }` replaces the message list.
 * Both are handled.
 *
 * Messages are `{ id, timestamp, type, content }`, where `type` is `user` for
 * prompts and gemini/model for replies. `info` entries are CLI housekeeping
 * (auth banners, retry notices) and are skipped.
 */
export function parseGemini(text: string, filePath: string, options: ParseOptions = {}): ParseResult {
  const collected = collectConversation(text)
  const raw = collected.messages
  const messages: AgentMessage[] = []
  const warnings: ParseResult['warnings'] = []
  const media = new MediaCollector(options.media)
  let startedAt = ''
  let updatedAt = ''
  let msgIndex = 0

  for (const m of raw) {
    const ts = safeTimestamp(m.timestamp)
    if (ts) {
      if (!startedAt) startedAt = ts
      updatedAt = ts
    }
    const type = typeof m.type === 'string' ? m.type.toLowerCase() : ''
    const role =
      type === 'user'
        ? 'user'
        : type === 'gemini' || type === 'model' || type === 'assistant'
          ? 'assistant'
          : type === 'system' || type === 'error'
            ? 'system'
            : null
    if (!role) continue

    const content = m.content ?? m.parts
    const body = contentToText(content).trim()
    const extracted = media.collectContent(content, `gemini-${msgIndex}`)
    if (body || extracted.found > 0) {
      messages.push({
        id: `gemini-${msgIndex++}`,
        role,
        text: body,
        timestamp: ts,
        ...imagesField(extracted.images),
        codeBlocks: extractCodeBlocks(body),
      })
    }

    // Model turns that only call tools have no text content, so this loop must
    // run even when `body` is empty.
    const calls = Array.isArray(m.toolCalls) ? m.toolCalls : []
    for (const rawCall of calls) {
      const call = asRecord(rawCall)
      if (!call) continue
      const args = call.args ?? call.input ?? call.arguments
      messages.push({
        id: `gemini-${msgIndex++}`,
        role: 'tool',
        text: '',
        timestamp: ts,
        toolName: typeof call.name === 'string' ? call.name : 'tool',
        toolInput: (typeof args === 'string' ? args : JSON.stringify(args ?? '')).slice(0, 2_000) || undefined,
        codeBlocks: [],
      })
    }
  }

  const hasConversation = messages.some((m) => m.role === 'user' || m.role === 'assistant')
  if (!hasConversation) return { session: null, warnings, skippedLines: 0 }

  const slug = filePath.split(/[\\/]/).filter(Boolean).slice(-3)[0] ?? 'Gemini CLI'
  const sessionKey = collected.sessionId?.trim() || filePath
  return {
    session: {
      id: `gemini:${sessionKey}`,
      agent: 'gemini',
      title: deriveTitle(messages, 'Gemini CLI session'),
      project: slug,
      cwd: collected.cwd ?? '',
      startedAt: startedAt || updatedAt || new Date(0).toISOString(),
      updatedAt: updatedAt || startedAt || new Date(0).toISOString(),
      messageCount: messages.length,
      userMessageCount: messages.filter((m) => m.role === 'user').length,
      filePath,
      messages,
    },
    warnings,
    skippedLines: 0,
  }
}

function geminiMetaFrom(obj: Record<string, unknown> | null): { sessionId?: string; cwd?: string } {
  if (!obj) return { sessionId: undefined, cwd: undefined }
  const sessionId =
    typeof obj.sessionId === 'string' ? obj.sessionId : typeof obj.session_id === 'string' ? obj.session_id : undefined
  const cwd =
    typeof obj.cwd === 'string'
      ? obj.cwd
      : typeof obj.projectRoot === 'string'
        ? obj.projectRoot
        : typeof obj.workspace === 'string'
          ? obj.workspace
          : typeof obj.workingDirectory === 'string'
            ? obj.workingDirectory
            : undefined
  return { sessionId, cwd }
}

function collectConversation(text: string): {
  messages: GeminiMessage[]
  sessionId?: string
  cwd?: string
} {
  const trimmed = text.trim()
  if (!trimmed) return { messages: [] }

  const pick = (m: GeminiMessage[]): GeminiMessage[] =>
    m.filter((item): item is GeminiMessage => Boolean(item) && typeof item === 'object')

  // Single JSON document (the common case).
  if (trimmed.startsWith('{') && !trimmed.includes('\n{')) {
    try {
      const doc = asRecord(JSON.parse(trimmed))
      if (doc?.type === '$set' && doc.key === 'messages' && Array.isArray(doc.value)) {
        return { messages: pick(doc.value as GeminiMessage[]), ...geminiMetaFrom(doc) }
      }
      const list = Array.isArray(doc?.messages) ? doc.messages : []
      return { messages: pick(list as GeminiMessage[]), ...geminiMetaFrom(doc) }
    } catch {
      /* fall through to JSONL */
    }
  }

  let messages: GeminiMessage[] = []
  let sessionId: string | undefined
  let cwd: string | undefined
  parseJsonlLines(text, (value) => {
    const obj = asRecord(value)
    if (!obj) return
    const meta = geminiMetaFrom(obj)
    if (!sessionId && meta.sessionId) sessionId = meta.sessionId
    if (!cwd && meta.cwd) cwd = meta.cwd
    if (obj.type === '$set' && obj.key === 'messages' && Array.isArray(obj.value)) {
      messages = pick(obj.value as GeminiMessage[])
      return
    }
    if (obj.type === '$set' && typeof obj.key === 'string' && typeof obj.value === 'string') {
      if (obj.key === 'sessionId') sessionId = obj.value
      if (obj.key === 'cwd' || obj.key === 'projectRoot' || obj.key === 'workspace') cwd = obj.value
      return
    }
    if (obj.type === '$push' && Array.isArray(obj.value)) {
      messages.push(...pick(obj.value as GeminiMessage[]))
      return
    }
    if (Array.isArray(obj.messages)) {
      messages = pick(obj.messages as GeminiMessage[])
      return
    }
    if (typeof obj.type === 'string' && ('content' in obj || 'timestamp' in obj)) {
      messages.push(obj as GeminiMessage)
    }
  })
  return { messages, sessionId, cwd }
}
