import {
  extractCodeBlocks,
  safeTimestamp,
  deriveTitle,
  projectFromCwd,
  stripEnvelopes,
  type AgentMessage,
  type ParseOptions,
  type ParseResult,
} from '../types'
import { contentToText, parseJsonlLines } from './generic'
import { imagesField, MediaCollector } from './media'

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

/**
 * Kimi Code — ~/.kimi-code/sessions/<workspace>/<session>/agents/main/wire.jsonl
 *
 * The wire log is an event stream:
 *  - `config.update`            cwd and profile settings
 *  - `turn.prompt` / `turn.steer`  user input
 *  - `agent.message.appended`   finished assistant message
 *  - `context.append_loop_event` streaming events: `content.part`, `tool.call`,
 *                               `tool.result`
 *  - `context.apply_compaction` summarized context (skipped)
 *
 * `context.append_message` duplicates messages already seen in the loop events,
 * so only the loop event stream is used. Subagent sessions live under
 * `agents/<name>/wire.jsonl`; only `agents/main` is listed.
 */
export function parseKimi(text: string, filePath: string, options: ParseOptions = {}): ParseResult {
  const messages: AgentMessage[] = []
  const warnings: ParseResult['warnings'] = []
  const media = new MediaCollector(options.media)
  let cwd = ''
  let startedAt = ''
  let updatedAt = ''
  let msgIndex = 0
  let pendingText = ''
  let pendingThinking = ''

  const pushAsst = (ts: string | undefined) => {
    if (!pendingText.trim() && !pendingThinking.trim()) return
    messages.push({
      id: `kimi-${msgIndex++}`,
      role: 'assistant',
      text: pendingText.trim(),
      timestamp: ts,
      thinking: pendingThinking ? pendingThinking.slice(0, 20_000) : undefined,
      codeBlocks: extractCodeBlocks(pendingText),
    })
    pendingText = ''
    pendingThinking = ''
  }

  const pushTool = (ts: string | undefined, name: string, input: string, output: string) => {
    messages.push({
      id: `kimi-${msgIndex++}`,
      role: 'tool',
      text: output.slice(0, 20_000),
      timestamp: ts,
      toolName: name,
      toolInput: input.slice(0, 2_000) || undefined,
      codeBlocks: [],
    })
  }

  const { skippedLines } = parseJsonlLines(text, (value) => {
    const obj = asRecord(value)
    if (!obj) return
    const ts = safeTimestamp(obj.time) ?? safeTimestamp(obj.timestamp)
    if (ts) {
      if (!startedAt) startedAt = ts
      updatedAt = ts
    }

    if (obj.type === 'config.update') {
      if (typeof obj.cwd === 'string' && !cwd) cwd = obj.cwd
      return
    }

    if (obj.type === 'turn.prompt' || obj.type === 'turn.steer') {
      pushAsst(ts)
      const content = obj.input ?? obj.content
      const body = stripEnvelopes(contentToText(content))
      const extracted = media.collectContent(content, `kimi-${msgIndex}`)
      if (body || extracted.found > 0) {
        messages.push({
          id: `kimi-${msgIndex++}`,
          role: 'user',
          text: body,
          timestamp: ts,
          ...imagesField(extracted.images),
          codeBlocks: extractCodeBlocks(body),
        })
      }
      return
    }

    if (obj.type === 'agent.message.appended') {
      const message = asRecord(obj.message) ?? obj
      const role = typeof message.role === 'string' ? message.role : 'assistant'
      if (role === 'user') return // already captured from turn.prompt
      const textPart = contentToText(message.content ?? message.text)
      if (textPart.trim()) pendingText += (pendingText ? '\n\n' : '') + textPart
      const thinking = message.reasoning ?? message.thinking
      if (thinking) {
        const t = contentToText(thinking)
        if (t) pendingThinking += (pendingThinking ? '\n\n' : '') + t
      }
      return
    }

    if (obj.type !== 'context.append_loop_event') return
    const event = asRecord(obj.event)
    if (!event) return

    if (event.type === 'content.part') {
      const part = asRecord(event.part) ?? event
      const chunk = contentToText(part.text ?? part.content)
      if (!chunk) return
      if (part.type === 'thinking' || part.type === 'reasoning') {
        pendingThinking += (pendingThinking ? '\n\n' : '') + chunk
      } else {
        pendingText += chunk
      }
      return
    }

    if (event.type === 'tool.call') {
      pushAsst(ts)
      const args = event.args ?? event.arguments ?? event.input
      pushTool(
        ts,
        typeof event.name === 'string' ? event.name : 'tool',
        typeof args === 'string' ? args : JSON.stringify(args ?? ''),
        '',
      )
      return
    }

    if (event.type === 'tool.result') {
      const result = asRecord(event.result) ?? event
      pushTool(
        ts,
        typeof event.name === 'string' ? event.name : 'tool',
        '',
        contentToText(result.output ?? result.content ?? event.result),
      )
    }
  })

  pushAsst(updatedAt || undefined)
  if (messages.length === 0) return { session: null, warnings, skippedLines }
  const project = projectFromCwd(cwd) || 'Unknown project'
  return {
    session: {
      id: `kimi:${filePath}`,
      agent: 'kimi',
      title: deriveTitle(messages, 'Kimi Code session'),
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
