import { AcpProtocol } from './acpProtocol'
import { chatTools } from './workspace'
import type { ChatImage } from './chatImages'
import { Channel, invoke } from '@tauri-apps/api/core'
import { ChatProtocol, type ChatAgent, type ChatEvent } from './chatProtocol'

export interface ClaudeOptions {
  mode?: 'manual' | 'plan' | 'acceptEdits'
  model?: string
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max'
}

// Serialize stdin writes (initialize/initialized/thread/start must arrive in order).
// Starting is lazy so opening an empty pane never contacts an agent.
export function connectChat(
  agent: ChatAgent,
  cwd: string,
  session: string | undefined,
  emit: (event: ChatEvent) => void,
  options?: ClaudeOptions,
  closing?: Promise<void>,
) {
  const events = new Channel<string | null>(receive)
  let closed = false
  let busy = false
  let queue = Promise.resolve()
  const start = () =>
    invoke<string>('chat_start', {
      tool: chatTools[agent],
      cwd,
      resume: agent === 'claude-code' ? session : null,
      ...(agent === 'claude-code' && options ? { options } : {}),
      events,
    })
  const processId = closing ? closing.then(() => (closed ? null : start())) : start()
  let stopping: Promise<void> | undefined
  function close(): Promise<void> {
    if (stopping) return stopping
    closed = true
    stopping = processId.then((id) => (id ? invoke<void>('chat_stop', { id }) : undefined)).catch(() => {})
    return stopping
  }
  function fail(error: unknown) {
    if (closed) return
    close()
    emit({ kind: 'error', message: '', reason: String(error) })
  }
  function write(frame: Record<string, unknown>) {
    queue = queue
      .then(async () => {
        const id = await processId
        if (!closed) return invoke<void>('chat_write', { id, line: JSON.stringify(frame) })
        return undefined
      })
      .catch(fail)
  }
  function handle(event: ChatEvent) {
    if (closed) return
    if (event.kind === 'error') close()
    if (event.kind === 'done') busy = false
    emit(event)
  }
  const protocol =
    agent === 'claude-code' || agent === 'codex'
      ? new ChatProtocol(agent, cwd, session, write, handle)
      : new AcpProtocol(cwd, session, write, handle)
  function receive(line: string | null) {
    if (closed) return
    if (line === null) {
      closed = true
      emit(busy ? { kind: 'error', message: '', reason: 'closed' } : { kind: 'disconnect' })
    } else protocol.receive(line)
  }
  void processId.catch(fail)
  return {
    send(text: string, images?: ChatImage[]) {
      busy = true
      protocol.send(text, images)
    },
    close,
  }
}
