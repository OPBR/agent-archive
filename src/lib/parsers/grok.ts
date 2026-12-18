import {
  extractCodeBlocks,
  safeTimestamp,
  deriveTitle,
  projectFromCwd,
  titleFrom,
  type AgentMessage,
  type ParseOptions,
  type ParseResult,
} from '../types'
import { contentToText, genericMessageFrom, parseJsonlLines } from './generic'
import { parseCursor } from './cursor'

interface GrokSummary {
  id?: string
  cwd?: string
  title?: string
  startedAt?: string
  updatedAt?: string
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function readSummary(text: string | undefined): GrokSummary {
  if (!text) return {}
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return {}
  }
  const obj = asRecord(value)
  if (!obj) return {}
  const info = asRecord(obj.info)
  const id = typeof info?.id === 'string' ? info.id : typeof obj.id === 'string' ? obj.id : undefined
  const cwd =
    typeof info?.cwd === 'string'
      ? info.cwd
      : typeof obj.cwd === 'string'
        ? obj.cwd
        : typeof obj.source_workspace_dir === 'string'
          ? obj.source_workspace_dir
          : undefined
  const titleRaw = [obj.generated_title, obj.session_summary, obj.title].find(
    (candidate) => typeof candidate === 'string' && candidate.trim().length > 0,
  )
  const title = typeof titleRaw === 'string' ? titleFrom(titleRaw, titleRaw.trim()) : undefined
  return {
    id,
    cwd,
    title,
    startedAt: safeTimestamp(obj.created_at ?? obj.createdAt),
    updatedAt: safeTimestamp(obj.updated_at ?? obj.updatedAt ?? obj.last_active_at),
  }
}

function decodeGrokCwd(filePath: string): string {
  const sep = filePath.includes('\\') ? '\\' : '/'
  const parts = filePath.split(/[\\/]/).filter(Boolean)
  // .../<encoded-cwd>/<session-id>/updates.jsonl
  const encoded = parts[parts.length - 3]
  if (!encoded) return ''
  try {
    const decoded = decodeURIComponent(encoded)
    return decoded === encoded && !decoded.includes(sep) ? '' : decoded
  } catch {
    return ''
  }
}

function acpText(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    return value
      .map((item) => acpText(item))
      .filter(Boolean)
      .join('\n')
  }
  const obj = asRecord(value)
  if (!obj) return ''
  if (typeof obj.text === 'string') return obj.text
  if (obj.content !== undefined) return acpText(obj.content)
  return contentToText(value)
}

/**
 * Grok Build CLI (formerly Cursor CLI) sessions:
 *   $GROK_HOME/sessions/<encoded-cwd>/<session-id>/updates.jsonl
 *
 * updates.jsonl is the authoritative ACP session update stream. summary.json
 * provides title, cwd and timestamps when available; chat_history.jsonl is a
 * model-facing fallback only. Unknown update kinds are ignored, malformed
 * lines are counted and never crash the parser.
 */
export function parseGrokCli(text: string, filePath: string, options: ParseOptions = {}): ParseResult {
  const messages: AgentMessage[] = []
  const warnings: ParseResult['warnings'] = []
  const summary = readSummary(options.sidecarText)
  let cwd = summary.cwd ?? decodeGrokCwd(filePath)
  let startedAt = summary.startedAt ?? ''
  let updatedAt = summary.updatedAt ?? ''
  let msgIndex = 0

  const tokens: string[] = filePath.split(/[\\/]/).filter(Boolean)
  const fileDir = tokens[tokens.length - 2]
  const sessionKey = summary.id ?? fileDir ?? String(msgIndex)

  let pendingRole: 'user' | 'assistant' | null = null
  let pendingText = ''
  let pendingThinking = ''
  let pendingTs: string | undefined
  const toolIndex = new Map<string, number>()

  const resetPending = () => {
    pendingRole = null
    pendingText = ''
    pendingThinking = ''
    pendingTs = undefined
  }

  const flushPending = () => {
    if (!pendingRole) return
    if (pendingRole === 'user' && pendingText.trim()) {
      const body = pendingText.trim()
      messages.push({
        id: `grok-cli-${msgIndex++}`,
        role: 'user',
        text: body,
        timestamp: pendingTs,
        codeBlocks: extractCodeBlocks(body),
      })
    } else if (pendingRole === 'assistant' && (pendingText.trim() || pendingThinking.trim())) {
      const body = pendingText.trim()
      messages.push({
        id: `grok-cli-${msgIndex++}`,
        role: 'assistant',
        text: body,
        timestamp: pendingTs,
        thinking: pendingThinking.trim() ? pendingThinking.trim().slice(0, 20_000) : undefined,
        codeBlocks: extractCodeBlocks(body),
      })
    }
    resetPending()
  }

  const pushRoleChunk = (role: 'user' | 'assistant', chunk: string, ts: string | undefined, thinking = false) => {
    if (!chunk) return
    if (pendingRole !== role) {
      flushPending()
      pendingRole = role
    }
    if (!pendingTs) pendingTs = ts
    if (thinking) pendingThinking += chunk
    else pendingText += chunk
  }

  const { skippedLines } = parseJsonlLines(text, (value) => {
    const obj = asRecord(value)
    if (!obj) return
    const params = asRecord(obj.params)
    const update = asRecord(params?.update) ?? asRecord(obj.update) ?? params ?? obj
    if (!update) return

    const meta = asRecord(update['_meta']) ?? asRecord(params?.['_meta'])
    const ts =
      safeTimestamp(
        meta?.agentTimestampMs ?? meta?.agentTimestamp ?? update.timestamp ?? params?.timestamp ?? obj.timestamp,
      ) ?? safeTimestamp(obj.time)
    if (ts) {
      if (!startedAt) startedAt = ts
      updatedAt = ts
    }

    if (typeof update.cwd === 'string' && !cwd) cwd = update.cwd

    const method = typeof obj.method === 'string' ? obj.method : ''
    const kindRaw = update.sessionUpdate ?? update.type ?? params?.sessionUpdate ?? obj.type
    const kind = typeof kindRaw === 'string' ? kindRaw : method.includes('session/update') ? '' : ''

    if (kind === 'user_message_chunk' || kind === 'user_message') {
      pushRoleChunk('user', acpText(update.content ?? update.message ?? update.input), ts)
      return
    }
    if (kind === 'agent_message_chunk' || kind === 'agent_message') {
      pushRoleChunk('assistant', acpText(update.content ?? update.message ?? update.text), ts)
      return
    }
    if (kind === 'agent_thought_chunk' || kind === 'agent_thought') {
      pushRoleChunk('assistant', acpText(update.content ?? update.thinking ?? update.text), ts, true)
      return
    }
    if (kind === 'tool_call' || kind === 'tool_call_update') {
      flushPending()
      const toolId =
        (typeof update.toolCallId === 'string' ? update.toolCallId : undefined) ??
        (typeof update.tool_call_id === 'string' ? update.tool_call_id : undefined)
      const toolNameRaw =
        update.title ??
        update.name ??
        update.kind ??
        update.toolName ??
        update.tool_name ??
        (typeof update.tool === 'string' ? update.tool : undefined)
      const toolName = typeof toolNameRaw === 'string' && toolNameRaw ? toolNameRaw : 'tool'
      const inputValue = update.rawInput ?? update.input ?? update.raw_input ?? update.arguments
      const input =
        typeof inputValue === 'string'
          ? inputValue.slice(0, 2000)
          : inputValue !== undefined
            ? JSON.stringify(inputValue).slice(0, 2000)
            : undefined
      const output = acpText(update.content ?? update.output ?? update.result ?? update.diff)
      if (toolId && toolIndex.has(toolId)) {
        const idx = toolIndex.get(toolId)!
        const existing = messages[idx]!
        if (output && existing.text.length < 20_000) {
          existing.text = `${existing.text ? `${existing.text}\n` : ''}${output}`.slice(0, 20_000)
        }
        if (ts) existing.timestamp = ts
        return
      }
      const message: AgentMessage = {
        id: `grok-cli-${msgIndex++}`,
        role: 'tool',
        text: output.slice(0, 20_000),
        timestamp: ts,
        toolName,
        toolInput: input,
        codeBlocks: [],
      }
      messages.push(message)
      if (toolId) toolIndex.set(toolId, messages.length - 1)
      return
    }

    // Some versions emit plain role/content events alongside ACP updates.
    const g = genericMessageFrom(value, msgIndex, undefined, `grok-cli-${msgIndex}`)
    if (g) {
      flushPending()
      g.id = `grok-cli-${msgIndex++}`
      messages.push(g)
    }
  })

  flushPending()

  if (messages.length === 0) return { session: null, warnings, skippedLines }
  const project = projectFromCwd(cwd) || 'Unknown project'
  return {
    session: {
      id: `grok-cli:${sessionKey}`,
      agent: 'grok-build',
      title: summary.title ? titleFrom(summary.title, summary.title) : deriveTitle(messages, 'Grok Build session'),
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

/**
 * Unified Grok Build parser. The desktop app (formerly Cursor) and the CLI
 * share one user-facing agent brand but keep distinct local formats.
 */
export function parseGrokBuild(text: string, filePath: string, options: ParseOptions = {}): ParseResult {
  const name = filePath.split(/[\\/]/).pop()?.toLowerCase() ?? ''
  const isCli =
    name === 'updates.jsonl' ||
    name === 'chat_history.jsonl' ||
    /[\\/]\.grok[\\/]/.test(filePath) ||
    /[\\/]sessions[\\/][^\\/]+[\\/][^\\/]+[\\/](updates|chat_history)\.jsonl$/i.test(filePath)
  if (isCli) return parseGrokCli(text, filePath, options)
  return parseCursor(text, filePath, options)
}
