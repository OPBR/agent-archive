import {
  extractCodeBlocks,
  safeTimestamp,
  deriveTitle,
  projectFromCwd,
  type AgentMessage,
  type ParseResult,
} from '../types'
import { contentToText, genericMessageFrom, parseJsonlLines } from './generic'

/**
 * Antigravity / Gemini CLI — ~/.gemini/**\/*.jsonl (shared directory)
 * This is the least-documented source in v0.1: Antigravity CLI and Gemini
 * CLI share ~/.gemini, and their log shapes have changed repeatedly.
 * Strategy: scan *.jsonl under ~/.gemini, accept Gemini-style
 * { role, parts: [{ text }] } and { message: { role, content } } shapes,
 * fall back to the generic parser, skip everything else. A file that
 * yields no messages is not an error — it is simply not a session.
 */
export function parseAntigravity(text: string, filePath: string): ParseResult {
  const messages: AgentMessage[] = []
  const warnings: ParseResult['warnings'] = []
  let cwd = ''
  let startedAt = ''
  let updatedAt = ''
  let msgIndex = 0

  const { skippedLines } = parseJsonlLines(text, (value) => {
    if (!value || typeof value !== 'object') return
    const obj = value as Record<string, unknown>
    const ts = safeTimestamp(obj.timestamp ?? obj.createdAt)
    if (ts) {
      if (!startedAt) startedAt = ts
      updatedAt = ts
    }
    if (typeof obj.cwd === 'string' && !cwd) cwd = obj.cwd

    // Gemini-style: { role: 'user'|'model', parts: [{ text }] }
    const parts = obj.parts
    if (typeof obj.role === 'string' && Array.isArray(parts)) {
      const textParts = parts
        .map((p) =>
          p && typeof p === 'object' && typeof (p as Record<string, unknown>).text === 'string'
            ? ((p as Record<string, unknown>).text as string)
            : '',
        )
        .filter(Boolean)
      const body = textParts.join('\n')
      const role = obj.role === 'user' ? 'user' : 'assistant'
      if (body) {
        messages.push({
          id: `antigravity-${msgIndex++}`,
          role,
          text: body,
          timestamp: ts,
          codeBlocks: extractCodeBlocks(body),
        })
        return
      }
    }
    // Tool calls in Gemini shape: parts[].functionCall
    if (Array.isArray(parts)) {
      for (const p of parts) {
        if (p && typeof p === 'object' && (p as Record<string, unknown>).functionCall) {
          const fc = (p as Record<string, unknown>).functionCall as Record<string, unknown>
          messages.push({
            id: `antigravity-${msgIndex++}`,
            role: 'tool',
            text: '',
            timestamp: ts,
            toolName: typeof fc.name === 'string' ? fc.name : 'function_call',
            toolInput: JSON.stringify(fc.args ?? '').slice(0, 2000),
            codeBlocks: [],
          })
        }
      }
    }
    const plainText = contentToText((obj.message as Record<string, unknown> | undefined)?.content ?? obj.content)
    const roleRaw = typeof obj.role === 'string' ? obj.role.toLowerCase() : ''
    if ((roleRaw === 'user' || roleRaw === 'assistant') && plainText) {
      messages.push({
        id: `antigravity-${msgIndex++}`,
        role: roleRaw as AgentMessage['role'],
        text: plainText,
        timestamp: ts,
        codeBlocks: extractCodeBlocks(plainText),
      })
      return
    }
    const g = genericMessageFrom(value, msgIndex)
    if (g) {
      g.id = `antigravity-${msgIndex++}`
      messages.push(g)
    }
  })

  if (messages.length === 0) return { session: null, warnings, skippedLines }
  const project = projectFromCwd(cwd) || 'Unknown project'
  return {
    session: {
      id: `antigravity:${filePath}`,
      agent: 'antigravity',
      title: deriveTitle(messages, 'Antigravity session'),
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
