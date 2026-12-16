import {
  extractCodeBlocks,
  safeTimestamp,
  deriveTitle,
  projectFromCwd,
  stripEnvelopes,
  type AgentMessage,
  type MessageImage,
  type ParseOptions,
  type ParseResult,
} from '../types'
import { contentToText, parseJsonlLines } from './generic'
import { imagesField, MediaCollector } from './media'

/**
 * WorkBuddy — ~/.workbuddy/projects/<project>/<session>.jsonl
 *
 * WorkBuddy (Tencent CodeBuddy's desktop agent) writes a Claude-Code-shaped
 * transcript, with a few extra event types:
 *  - { type: 'message', role: 'user'|'assistant', content: [{ type: 'input_text'|'output_text'|'text', text }] }
 *  - { type: 'reasoning', rawContent: [{ type: 'reasoning_text', text }] }
 *  - { type: 'function_call', name, arguments, callId }
 *  - { type: 'function_call_result', name, callId, output: { type: 'text', text } }
 *  - { type: 'ai-title', aiTitle, sessionId }
 *  - bookkeeping events (file-history-snapshot, resend-fork-notice) are skipped.
 *
 * The first user message embeds a large <system-reminder data-role="..."> block
 * with identity/context files; it is stripped so the transcript stays readable.
 */
export function parseWorkBuddy(text: string, filePath: string, options: ParseOptions = {}): ParseResult {
  return parseWorkBuddyLike(text, filePath, 'workbuddy', 'WorkBuddy session', options)
}

/** Tencent CodeBuddy Code CLI writes the same transcript format as WorkBuddy. */
export function parseCodeBuddy(text: string, filePath: string, options: ParseOptions = {}): ParseResult {
  return parseWorkBuddyLike(text, filePath, 'codebuddy', 'CodeBuddy session', options)
}

function parseWorkBuddyLike(
  text: string,
  filePath: string,
  agent: 'workbuddy' | 'codebuddy',
  fallbackTitle: string,
  options: ParseOptions = {},
): ParseResult {
  const prefix = agent
  const messages: AgentMessage[] = []
  const warnings: ParseResult['warnings'] = []
  const media = new MediaCollector(options.media)
  let aiTitle = ''
  let cwd = ''
  let startedAt = ''
  let updatedAt = ''
  let msgIndex = 0
  let pendingThinking = ''

  const pushTool = (
    ts: string | undefined,
    name: string,
    input: string,
    output: string,
    images: MessageImage[] = [],
  ) => {
    messages.push({
      id: `${prefix}-${msgIndex++}`,
      role: 'tool',
      text: output.slice(0, 20_000),
      timestamp: ts,
      toolName: name,
      toolInput: input.slice(0, 2_000) || undefined,
      ...imagesField(images),
      codeBlocks: [],
    })
  }

  const flushThinking = (ts: string | undefined) => {
    if (!pendingThinking.trim()) return
    messages.push({
      id: `${prefix}-${msgIndex++}`,
      role: 'assistant',
      text: '',
      timestamp: ts,
      thinking: pendingThinking.slice(0, 20_000),
      codeBlocks: [],
    })
    pendingThinking = ''
  }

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

    if (obj.type === 'reasoning') {
      const raw = Array.isArray(obj.rawContent) ? obj.rawContent : []
      const parts = raw
        .map((p) =>
          p && typeof p === 'object' && typeof (p as Record<string, unknown>).text === 'string'
            ? ((p as Record<string, unknown>).text as string)
            : '',
        )
        .filter(Boolean)
      if (parts.length) pendingThinking += (pendingThinking ? '\n\n' : '') + parts.join('\n\n')
      return
    }

    if (obj.type === 'function_call') {
      // Reasoning that led to this tool call is shown before the call.
      flushThinking(ts)
      const input = typeof obj.arguments === 'string' ? obj.arguments : JSON.stringify(obj.arguments ?? '')
      pushTool(ts, typeof obj.name === 'string' ? obj.name : 'tool', input, '')
      return
    }

    if (obj.type === 'function_call_result') {
      const output = contentToText(obj.output) || (typeof obj.output === 'string' ? obj.output : '')
      const extracted = media.collectContent(obj.output, `${prefix}-${msgIndex}`)
      pushTool(ts, typeof obj.name === 'string' ? obj.name : 'tool', '', output, extracted.images)
      return
    }

    if (obj.type !== 'message') return
    const role = obj.role === 'user' ? 'user' : obj.role === 'assistant' ? 'assistant' : null
    if (!role) return
    const content = obj.content ?? obj.text
    const raw = contentToText(content)
    const body = role === 'user' ? stripEnvelopes(raw) : raw.trim()
    const extracted = media.collectContent(content, `${prefix}-${msgIndex}`)
    if (role === 'assistant') {
      if (body || pendingThinking || extracted.found > 0) {
        messages.push({
          id: `${prefix}-${msgIndex++}`,
          role,
          text: body,
          timestamp: ts,
          thinking: pendingThinking ? pendingThinking.slice(0, 20_000) : undefined,
          ...imagesField(extracted.images),
          codeBlocks: extractCodeBlocks(body),
        })
        pendingThinking = ''
      }
    } else if (body || extracted.found > 0) {
      pendingThinking = ''
      messages.push({
        id: `${prefix}-${msgIndex++}`,
        role,
        text: body,
        timestamp: ts,
        ...imagesField(extracted.images),
        codeBlocks: extractCodeBlocks(body),
      })
    }
  })

  if (messages.length === 0) return { session: null, warnings, skippedLines }
  const project = projectFromCwd(cwd) || 'Unknown project'
  return {
    session: {
      id: `${agent}:${filePath}`,
      agent,
      title: aiTitle || deriveTitle(messages, fallbackTitle),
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
