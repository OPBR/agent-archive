import { extractCodeBlocks, safeTimestamp, type AgentMessage, type MessageImage } from '../types'
import { imagesField, type MediaCollector } from './media'

/**
 * Generic fallback: many agent logs, across vendors and versions, eventually
 * contain an object shaped like { role, content } or
 * { message: { role, content } }. This parser is intentionally permissive —
 * it is the last resort before a line is counted as skipped, never a crash.
 */
export function genericMessageFrom(
  value: unknown,
  index: number,
  media?: MediaCollector,
  ownerId?: string,
): AgentMessage | null {
  if (!value || typeof value !== 'object') return null
  const obj = value as Record<string, unknown>
  const inner = (
    obj.message && typeof obj.message === 'object' ? (obj.message as Record<string, unknown>) : obj
  ) as Record<string, unknown>

  const rawRole = typeof inner.role === 'string' ? inner.role.toLowerCase() : ''
  if (!['user', 'assistant', 'tool', 'system', 'human', 'ai', 'model'].includes(rawRole)) return null
  const role =
    rawRole === 'human'
      ? 'user'
      : rawRole === 'ai' || rawRole === 'model'
        ? 'assistant'
        : (rawRole as AgentMessage['role'])

  const content = inner.content ?? inner.text ?? obj.text
  const text = contentToText(content)
  let found = 0
  let images: MessageImage[] = []
  if (media) {
    const extracted = media.collectContent(content, ownerId ?? `generic-${index}`)
    found = extracted.found
    images = extracted.images
  }
  if (!text && !inner.tool_calls && !inner.toolCall && found === 0) return null
  return {
    id: `generic-${index}`,
    role,
    text,
    timestamp: safeTimestamp(inner.timestamp ?? inner.created_at ?? obj.timestamp),
    ...imagesField(images),
    codeBlocks: extractCodeBlocks(text),
  }
}

export function contentToText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    const parts: string[] = []
    for (const block of content) {
      if (typeof block === 'string') parts.push(block)
      else if (block && typeof block === 'object') {
        const b = block as Record<string, unknown>
        if (typeof b.text === 'string') parts.push(b.text)
        else if (typeof b.content === 'string') parts.push(b.content)
        else if (typeof b.input === 'string') parts.push(b.input)
      }
    }
    return parts.join('\n')
  }
  if (content && typeof content === 'object') {
    const c = content as Record<string, unknown>
    if (typeof c.text === 'string') return c.text
  }
  return ''
}

/** Parse a JSONL document defensively: one bad line never kills the file. */
export function parseJsonlLines(
  text: string,
  onLine: (value: unknown, lineNo: number) => void,
): { skippedLines: number } {
  let skippedLines = 0
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]?.trim()
    if (!line) continue
    let value: unknown
    try {
      value = JSON.parse(line)
    } catch {
      skippedLines++
      continue
    }
    try {
      onLine(value, i + 1)
    } catch {
      skippedLines++
    }
  }
  return { skippedLines }
}
