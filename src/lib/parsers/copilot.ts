import {
  extractCodeBlocks,
  safeTimestamp,
  deriveTitle,
  projectFromCwd,
  type AgentMessage,
  type ParseResult,
} from '../types'

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

/**
 * GitHub Copilot CLI — ~/.copilot/session-store.db (read-only SQLite)
 *
 * The Rust backend serialises the `sessions` row and its `turns` as JSON:
 * `{ session: { id, cwd, branch, summary, created_at, updated_at },
 *    turns: [{ user_message, assistant_response, timestamp, turn_index }] }`
 *
 * One turn becomes a user message followed by an assistant message.
 */
export function parseCopilot(text: string, filePath: string): ParseResult {
  const warnings: ParseResult['warnings'] = []
  let payload: Record<string, unknown>
  try {
    const parsed = asRecord(JSON.parse(text))
    if (!parsed) return { session: null, warnings, skippedLines: 1 }
    payload = parsed
  } catch {
    return { session: null, warnings, skippedLines: 1 }
  }

  const session = asRecord(payload.session) ?? {}
  const turns = Array.isArray(payload.turns) ? payload.turns : []
  const messages: AgentMessage[] = []
  let msgIndex = 0
  let startedAt = safeTimestamp(session.created_at) ?? ''
  let updatedAt = safeTimestamp(session.updated_at) ?? ''

  for (const raw of turns) {
    const turn = asRecord(raw)
    if (!turn) continue
    const ts = safeTimestamp(turn.timestamp)
    if (ts) {
      if (!startedAt) startedAt = ts
      updatedAt = ts
    }
    const user = typeof turn.user_message === 'string' ? turn.user_message.trim() : ''
    const assistant = typeof turn.assistant_response === 'string' ? turn.assistant_response.trim() : ''
    if (user) {
      messages.push({
        id: `copilot-${msgIndex++}`,
        role: 'user',
        text: user,
        timestamp: ts,
        codeBlocks: extractCodeBlocks(user),
      })
    }
    if (assistant) {
      messages.push({
        id: `copilot-${msgIndex++}`,
        role: 'assistant',
        text: assistant,
        timestamp: ts,
        codeBlocks: extractCodeBlocks(assistant),
      })
    }
  }

  if (messages.length === 0) return { session: null, warnings, skippedLines: 0 }
  const cwd = typeof session.cwd === 'string' ? session.cwd : ''
  const summary = typeof session.summary === 'string' ? session.summary.trim() : ''
  const project = projectFromCwd(cwd) || 'Unknown project'
  const sessionId = typeof session.id === 'string' && session.id ? session.id : filePath.replace(/^copilot:\/\//, '')
  return {
    session: {
      id: `copilot:${sessionId}`,
      agent: 'copilot',
      title: summary || deriveTitle(messages, 'Copilot CLI session'),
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
    skippedLines: 0,
  }
}
