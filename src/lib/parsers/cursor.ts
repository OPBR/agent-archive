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
 * Cursor agent transcripts — ~/.cursor/projects/<slug>/agent-transcripts/*.jsonl
 * v0.1 scope: JSONL transcripts only. The SQLite store
 * (globalStorage/state.vscdb) is explicitly NOT parsed in v0.1 — it is a
 * live, WAL-mode database that must be opened read-only with sqlite3, and
 * its schema changes often. See PRODUCT.md / README.md roadmap.
 *
 * Transcript lines are JSON events; shapes vary by Cursor version, so this
 * parser is deliberately generic: it looks for role/content, message
 * objects, and tool-call fields, and falls back to the generic parser.
 */
export function parseCursor(text: string, filePath: string, options: ParseOptions = {}): ParseResult {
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
    const ts = safeTimestamp(obj.timestamp ?? obj.createdAt ?? obj.created_at)
    if (ts) {
      if (!startedAt) startedAt = ts
      updatedAt = ts
    }
    if (typeof obj.cwd === 'string' && !cwd) cwd = obj.cwd
    if (typeof obj.workspacePath === 'string' && !cwd) cwd = obj.workspacePath

    const inner = (
      obj.message && typeof obj.message === 'object' ? (obj.message as Record<string, unknown>) : obj
    ) as Record<string, unknown>
    const roleRaw = typeof inner.role === 'string' ? inner.role.toLowerCase() : ''
    const content = inner.content ?? inner.text ?? inner.message
    const body = contentToText(content)
    const toolName =
      typeof inner.toolName === 'string' ? inner.toolName : typeof inner.tool === 'string' ? inner.tool : undefined
    const validRole = ['user', 'assistant', 'tool', 'system'].includes(roleRaw)
    const extracted = validRole ? media.collectContent(content, `cursor-${msgIndex}`) : null
    if (validRole && (body || toolName || (extracted?.found ?? 0) > 0)) {
      messages.push({
        id: `cursor-${msgIndex++}`,
        role: roleRaw as AgentMessage['role'],
        text: body,
        timestamp: ts,
        toolName,
        toolInput: inner.toolInput ? JSON.stringify(inner.toolInput).slice(0, 2000) : undefined,
        ...imagesField(extracted?.images ?? []),
        codeBlocks: extractCodeBlocks(body),
      })
      return
    }
    const g = genericMessageFrom(value, msgIndex, media, `cursor-${msgIndex}`)
    if (g) {
      g.id = `cursor-${msgIndex++}`
      messages.push(g)
    }
  })

  if (messages.length === 0) return { session: null, warnings, skippedLines }
  const project = projectFromCwd(cwd) || 'Unknown project'
  return {
    session: {
      id: `cursor:${filePath}`,
      agent: 'cursor',
      title: deriveTitle(messages, 'Cursor session'),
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
