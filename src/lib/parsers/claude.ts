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
 * Claude Code — ~/.claude/projects/<encoded-project>/*.jsonl
 * Format is undocumented and changes. Known shapes handled here:
 *  - { type: 'user' | 'assistant', message: { role, content }, timestamp }
 *    where content is either a string (plain user prompt) or an array of blocks
 *  - content blocks: { type: 'text', text }, { type: 'tool_use', id, name, input },
 *    { type: 'tool_result', tool_use_id, content }, { type: 'thinking', thinking }
 *  - { type: 'summary', summary } — kept as a system note, not a message.
 *  - { type: 'ai-title', aiTitle } — Claude's own session title; preferred when
 *    present, since it is far better than guessing from the first prompt.
 * Everything else (attachments, hooks, queue bookkeeping) is skipped.
 */
export function parseClaudeCode(text: string, filePath: string, options: ParseOptions = {}): ParseResult {
  const messages: AgentMessage[] = []
  const warnings: ParseResult['warnings'] = []
  const media = new MediaCollector(options.media)
  const toolNameById = new Map<string, string>()
  let aiTitle = ''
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
    if (obj.type === 'ai-title' && typeof obj.aiTitle === 'string' && obj.aiTitle.trim()) {
      aiTitle = obj.aiTitle.trim()
      return
    }
    if (obj.type === 'summary' && typeof obj.summary === 'string') {
      messages.push({
        id: `claude-summary-${msgIndex++}`,
        role: 'system',
        text: obj.summary,
        timestamp: ts,
        codeBlocks: [],
      })
      return
    }
    const msg = obj.message
    if (!msg || typeof msg !== 'object') {
      const g = genericMessageFrom(value, msgIndex, media, `claude-${msgIndex}`)
      if (g) {
        g.id = `claude-${msgIndex++}`
        messages.push(g)
      }
      return
    }
    const m = msg as Record<string, unknown>
    const role = m.role === 'user' ? 'user' : m.role === 'assistant' ? 'assistant' : null
    if (!role) return
    // Prompts are stored as a plain string in some versions, and as an array
    // of content blocks in others. Accept both.
    const content: unknown[] =
      typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : Array.isArray(m.content) ? m.content : []
    const textParts: string[] = []
    let thinking: string | undefined
    for (const block of content) {
      if (!block || typeof block !== 'object') continue
      const b = block as Record<string, unknown>
      if (b.type === 'text' && typeof b.text === 'string') {
        textParts.push(b.text)
      } else if (b.type === 'thinking' && typeof b.thinking === 'string') {
        thinking = b.thinking
      } else if (b.type === 'tool_use') {
        const id = typeof b.id === 'string' ? b.id : undefined
        const name = typeof b.name === 'string' ? b.name : 'tool'
        if (id) toolNameById.set(id, name)
        messages.push({
          id: `claude-${msgIndex++}`,
          role: 'tool',
          text: '',
          timestamp: ts,
          toolName: name,
          toolInput: JSON.stringify(b.input ?? '').slice(0, 2000),
          codeBlocks: [],
        })
      } else if (b.type === 'tool_result') {
        const toolId = typeof b.tool_use_id === 'string' ? b.tool_use_id : undefined
        const id = `claude-${msgIndex++}`
        const extracted = media.collectContent(b.content, id)
        messages.push({
          id,
          role: 'tool',
          text: contentToText(b.content),
          timestamp: ts,
          toolName: toolId ? (toolNameById.get(toolId) ?? 'tool result') : 'tool result',
          ...imagesField(extracted.images),
          codeBlocks: [],
        })
      }
    }
    const body = textParts.join('\n')
    const nextId = `claude-${msgIndex}`
    const extracted = media.collectContent(content, nextId)
    if (body || thinking || extracted.found > 0) {
      messages.push({
        id: `claude-${msgIndex++}`,
        role,
        text: body,
        timestamp: ts,
        thinking,
        ...imagesField(extracted.images),
        codeBlocks: extractCodeBlocks(body),
      })
    }
  })

  if (messages.length === 0) return { session: null, warnings, skippedLines }
  const project = projectFromCwd(cwd) || 'Unknown project'
  return {
    session: {
      id: `claude-code:${filePath}`,
      agent: 'claude-code',
      title: aiTitle || deriveTitle(messages, 'Claude Code session'),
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
