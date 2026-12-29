import type { ChatImage } from './chatImages'
import { Channel, invoke } from '@tauri-apps/api/core'
import { ChatProtocol, type ChatAgent, type ChatEvent } from './chatProtocol'

// Serialize stdin writes (initialize/initialized/thread/start must arrive in order).
// Starting is lazy so opening an empty pane never contacts an agent.
export function connectChat(
  agent: ChatAgent,
  cwd: string,
  session: string | undefined,
  emit: (event: ChatEvent) => void,
) {
  const events = new Channel<string | null>(receive)
  let closed = false
  let busy = false
  let queue = Promise.resolve()
  const processId = invoke<string>('chat_start', {
    tool: agent === 'codex' ? 'codex' : 'claude',
    cwd,
    resume: agent === 'claude-code' ? session : null,
    events,
  })
  function close() {
    if (closed) return
    closed = true
    void processId.then((id) => invoke('chat_stop', { id })).catch(() => {})
  }
  function fail(error: unknown) {
    if (closed) return
    close()
    emit({ kind: 'error', message: '', reason: String(error) })
  }
  const protocol = new ChatProtocol(
    agent,
    cwd,
    session,
    (frame) => {
      queue = queue
        .then(async () => {
          const id = await processId
          if (!closed) return invoke<void>('chat_write', { id, line: JSON.stringify(frame) })
          return undefined
        })
        .catch(fail)
    },
    (event) => {
      if (closed) return
      if (event.kind === 'error') close()
      if (event.kind === 'done') busy = false
      emit(event)
    },
  )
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
