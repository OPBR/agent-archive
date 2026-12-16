import {
  extractCodeBlocks,
  safeTimestamp,
  deriveTitle,
  projectFromCwd,
  type AgentMessage,
  type ParseOptions,
  type ParseResult,
} from '../types'
import { contentToText, parseJsonlLines } from './generic'
import { imagesField, MediaCollector } from './media'

/**
 * OpenClaw — ~/.openclaw/agents/<agent>/sessions/<id>.jsonl
 *
 * The transcript opens with { type: 'session', id, timestamp, cwd }, followed
 * by events such as { type: 'message', message: { role, content: [{ type: 'text', text }] } }.
 * Other event types (model_change, thinking_level_change, custom snapshots)
 * carry no conversation text and are skipped.
 */
export function parseOpenClaw(text: string, filePath: string, options: ParseOptions = {}): ParseResult {
  const messages: AgentMessage[] = []
  const warnings: ParseResult['warnings'] = []
  const media = new MediaCollector(options.media)
  let cwd = ''
  let startedAt = ''
  let updatedAt = ''
  let msgIndex = 0

  const { skippedLines } = parseJsonlLines(text, (value) => {
    if (!value || typeof value !== 'object') return
    const obj = value as Record<string, unknown>
    if (typeof obj.cwd === 'string' && !cwd) cwd = obj.cwd
    const ts = safeTimestamp(obj.timestamp)
    if (ts) {
      if (!startedAt) startedAt = ts
      updatedAt = ts
    }
    if (obj.type !== 'message') return

    const inner = (
      obj.message && typeof obj.message === 'object' ? (obj.message as Record<string, unknown>) : obj
    ) as Record<string, unknown>
    const roleRaw = typeof inner.role === 'string' ? inner.role.toLowerCase() : ''
    const role =
      roleRaw === 'user' || roleRaw === 'human'
        ? 'user'
        : roleRaw === 'assistant' || roleRaw === 'ai' || roleRaw === 'model'
          ? 'assistant'
          : roleRaw === 'tool' || roleRaw === 'toolresult'
            ? 'tool'
            : roleRaw === 'system'
              ? 'system'
              : null
    if (!role) return
    const content = inner.content ?? inner.text
    const body = contentToText(content)
    const extracted = media.collectContent(content, `openclaw-${msgIndex}`)
    if (!body && extracted.found === 0) return
    messages.push({
      id: `openclaw-${msgIndex++}`,
      role,
      text: body,
      timestamp: ts,
      ...imagesField(extracted.images),
      codeBlocks: extractCodeBlocks(body),
    })
  })

  if (messages.length === 0) return { session: null, warnings, skippedLines }
  const project = projectFromCwd(cwd) || 'Unknown project'
  return {
    session: {
      id: `openclaw:${filePath}`,
      agent: 'openclaw',
      title: deriveTitle(messages, 'OpenClaw session'),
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
