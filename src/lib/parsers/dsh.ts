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

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

/**
 * DeepSeek Harness (dsh) — ~/.dsh/sessions/--<cwd>--/<id>/session.vN.jsonl[.zstd]
 *
 * Each line is an event `{ type, data, timestamp }`:
 *  - `session`               header: id, cwd, createdAt, delegationDepth
 *  - `user/message`          data.content
 *  - `assistant/message`     data.message.content: text / reasoning / tool-call blocks
 *  - `tool/result`           data.message.{toolCallId,content,isError}
 *  - `session/title`         data.title
 *  - `compaction/summary`    data.summary (context compaction, skipped)
 *
 * Bookkeeping events carrying `ignorable: true` or a `surfaceOp.op === 'replace'`
 * rewrite are skipped. Subagent sessions (delegationDepth > 0) are internals of
 * a parent session, so they are not listed as sessions of their own.
 */
export function parseDsh(text: string, filePath: string, options: ParseOptions = {}): ParseResult {
  const messages: AgentMessage[] = []
  const warnings: ParseResult['warnings'] = []
  const media = new MediaCollector(options.media)
  let cwd = ''
  let explicitTitle = ''
  let startedAt = ''
  let updatedAt = ''
  let msgIndex = 0
  let pendingThinking = ''
  let subagent = false

  const pushTool = (
    ts: string | undefined,
    name: string,
    input: string,
    output: string,
    images: MessageImage[] = [],
  ) => {
    messages.push({
      id: `dsh-${msgIndex++}`,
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
      id: `dsh-${msgIndex++}`,
      role: 'assistant',
      text: '',
      timestamp: ts,
      thinking: pendingThinking.slice(0, 20_000),
      codeBlocks: [],
    })
    pendingThinking = ''
  }

  const { skippedLines } = parseJsonlLines(text, (value) => {
    const obj = asRecord(value)
    if (!obj) return
    const data = asRecord(obj.data) ?? obj
    const ts =
      safeTimestamp(obj.timestamp) ??
      safeTimestamp(data.timestamp) ??
      safeTimestamp(data.createdAt) ??
      safeTimestamp(obj.createdAt)
    if (ts) {
      if (!startedAt) startedAt = ts
      updatedAt = ts
    }

    if (obj.ignorable === true) return
    const surfaceOp = asRecord(obj.surfaceOp)
    if (surfaceOp && surfaceOp.op === 'replace') return

    if (obj.type === 'session') {
      if (typeof data.cwd === 'string' && !cwd) cwd = data.cwd
      if (typeof data.delegationDepth === 'number' && data.delegationDepth > 0) subagent = true
      return
    }
    if (subagent) return

    if (obj.type === 'session/title') {
      const title = data.title
      if (typeof title === 'string' && title.trim()) explicitTitle = title.trim()
      return
    }

    if (obj.type === 'user/message' || obj.type === 'user_message') {
      const content = data.content ?? data.text
      const body = stripEnvelopes(contentToText(content))
      const extracted = media.collectContent(content, `dsh-${msgIndex}`)
      if (body || extracted.found > 0) {
        pendingThinking = ''
        messages.push({
          id: `dsh-${msgIndex++}`,
          role: 'user',
          text: body,
          timestamp: ts,
          ...imagesField(extracted.images),
          codeBlocks: extractCodeBlocks(body),
        })
      }
      return
    }

    if (obj.type === 'assistant/message' || obj.type === 'assistant_message') {
      const message = asRecord(data.message) ?? data
      const blocks = Array.isArray(message.content) ? message.content : []
      const content = blocks.length ? blocks : message.content
      const extracted = media.collectContent(content, `dsh-${msgIndex}`)
      let body = ''
      for (const raw of blocks) {
        const block = asRecord(raw)
        if (!block) continue
        if (block.type === 'reasoning' || block.type === 'thinking') {
          const reasoning = contentToText(block.text ?? block.content)
          if (reasoning) pendingThinking += (pendingThinking ? '\n\n' : '') + reasoning
        } else if (block.type === 'tool-call') {
          flushThinking(ts)
          const input = block.input ?? block.args ?? block.arguments
          pushTool(
            ts,
            typeof block.toolName === 'string' ? block.toolName : typeof block.name === 'string' ? block.name : 'tool',
            typeof input === 'string' ? input : JSON.stringify(input ?? ''),
            '',
          )
        } else {
          body += (body ? '\n' : '') + contentToText(block.text ?? block.content ?? block)
        }
      }
      if (!blocks.length) body = contentToText(message.content)
      if (body.trim() || pendingThinking || extracted.found > 0) {
        messages.push({
          id: `dsh-${msgIndex++}`,
          role: 'assistant',
          text: body.trim(),
          timestamp: ts,
          thinking: pendingThinking ? pendingThinking.slice(0, 20_000) : undefined,
          ...imagesField(extracted.images),
          codeBlocks: extractCodeBlocks(body),
        })
        pendingThinking = ''
      }
      return
    }

    if (obj.type === 'tool/result' || obj.type === 'tool_result') {
      flushThinking(ts)
      const message = asRecord(data.message) ?? data
      const content = message.content ?? data.content
      let output = contentToText(content)
      if (!output && typeof message.output === 'string') output = message.output
      const extracted = media.collectContent(content, `dsh-${msgIndex}`)
      pushTool(
        ts,
        typeof message.toolName === 'string'
          ? message.toolName
          : typeof data.toolName === 'string'
            ? data.toolName
            : 'tool',
        '',
        output,
        extracted.images,
      )
    }
  })

  if (subagent || messages.length === 0) return { session: null, warnings, skippedLines }
  const project = projectFromCwd(cwd) || 'Unknown project'
  return {
    session: {
      id: `dsh:${filePath}`,
      agent: 'dsh',
      title: explicitTitle || deriveTitle(messages, 'DeepSeek Harness session'),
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
