import { describe, it, expect } from 'vitest'
import { ChatProtocol, type ChatAgent, type ChatEvent } from './chatProtocol'

function fixture(agent: ChatAgent, resume?: string) {
  const out: Record<string, unknown>[] = []
  const events: ChatEvent[] = []
  const chat = new ChatProtocol(
    agent,
    '/demo',
    resume,
    (v) => out.push(v),
    (v) => events.push(v),
  )
  const receive = (v: unknown) => chat.receive(JSON.stringify(v))
  const entries = () => events.filter((e) => e.kind === 'entry').map((e) => e.entry)
  const approve = (yes: boolean) => events.findLast((e) => e.kind === 'approval')?.request.respond(yes)
  chat.send('hello')
  return { chat, out, events, entries, approve, receive }
}
const init = { type: 'control_response', response: { request_id: 'init', subtype: 'success' } }
describe('Claude Code stream JSON', () => {
  it('waits for initialization and replaces partial content with the final message', () => {
    const { chat, out, events, entries, receive } = fixture('claude-code')
    expect(out).toHaveLength(1)
    receive(init)
    expect(out[1]).toMatchObject({ type: 'user', message: { content: 'hello' } })
    receive({ type: 'system', session_id: 'first' })
    chat.receive('warning: unexpected input')
    receive({
      type: 'stream_event',
      event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'hel' } },
    })
    receive({
      type: 'assistant',
      message: {
        content: [
          { type: 'text', text: 'hello' },
          { type: 'tool_use', id: 'tool', name: 'Edit', input: { path: 'demo' } },
        ],
      },
    })
    receive({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tool', content: 'ok' }] } })
    receive({ type: 'result', subtype: 'success', result: 'hello' })
    expect(entries().map((e) => e.key)).toEqual(['1', '1', '2', '2'])
    expect(entries().at(-1)?.output).toBe('ok')
    expect(events.at(-1)).toEqual({ kind: 'done' })
    chat.send('again')
    expect(out.at(-1)).toMatchObject({ session_id: 'first', message: { content: 'again' } })
  })
  it('waits for each permission and cannot reuse a stale approval', () => {
    const { out, receive, approve } = fixture('claude-code')
    receive(init)
    const ask = {
      type: 'control_request',
      request_id: 'q',
      request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'pwd' } },
    }
    receive(ask)
    expect(out).toHaveLength(2)
    approve(false)
    approve(true)
    expect(out).toHaveLength(3)
    expect(out.at(-1)).toMatchObject({ response: { request_id: 'q', response: { behavior: 'deny' } } })
    receive({ ...ask, request_id: 'r' })
    approve(true)
    expect(out.at(-1)).toMatchObject({
      response: { request_id: 'r', response: { behavior: 'allow', updatedInput: ask.request.input } },
    })
    receive({ ...ask, request_id: 's' })
    receive({ type: 'control_cancel_request', request_id: 's' })
    approve(true)
    expect(out).toHaveLength(4)
  })
})
describe('Codex app server', () => {
  it('resumes once, orders requests and isolates unrelated threads', () => {
    const { out, events, entries, receive, chat } = fixture('codex', 'saved')
    receive({ id: 1, result: {} })
    expect(out.map((o) => o.method)).toEqual(['initialize', 'initialized', 'thread/resume'])
    expect(out[2].params).toMatchObject({ threadId: 'saved' })
    receive({ id: 2, result: { thread: { id: 'saved' } } })
    expect(out[3]).toMatchObject({
      method: 'turn/start',
      params: { threadId: 'saved', input: [{ type: 'text', text: 'hello' }] },
    })
    receive({ id: 3, result: { turn: { id: 'turn' } } })
    const delta = { method: 'item/agentMessage/delta', params: { threadId: 'saved', turnId: 'turn', delta: 'a' } }
    receive({ ...delta, params: { ...delta.params, threadId: 'other' } })
    receive(delta)
    receive({ method: 'item/completed', params: { item: { type: 'agentMessage', text: 'abc' } } })
    receive({ method: 'turn/completed', params: { turn: { id: 'turn', status: 'completed' } } })
    expect(entries().map((e) => e.key)).toEqual(['1', '1'])
    expect(events.at(-1)).toEqual({ kind: 'done' })
    chat.send('again')
    expect(out.at(-1)).toMatchObject({ method: 'turn/start', params: { threadId: 'saved' } })
  })
  it('shows a file diff, approves once and grants no unsupported permissions', () => {
    const { out, receive, approve, events } = fixture('codex')
    receive({ id: 1, result: {} })
    expect(out[2].method).toBe('thread/start')
    receive({ id: 2, result: { thread: { id: 'new' } } })
    receive({
      method: 'item/started',
      params: { item: { id: 'e', type: 'fileChange', changes: [{ path: 'app.ts', diff: '+foo' }] } },
    })
    receive({ id: 12, method: 'item/fileChange/requestApproval', params: { itemId: 'e' } })
    expect(events.at(-1)).toMatchObject({ kind: 'approval', request: { detail: expect.stringContaining('+foo') } })
    approve(true)
    expect(out.at(-1)).toEqual({ id: 12, result: { decision: 'accept' } })
    receive({ id: 13, method: 'item/permissions/requestApproval', params: {} })
    expect(out.at(-1)).toEqual({ id: 13, result: { permissions: {}, scope: 'turn' } })
    receive({ method: 'turn/completed', params: { turn: { status: 'failed', error: { message: 'offline' } } } })
    expect(events.at(-1)).toMatchObject({ kind: 'error', message: 'offline' })
  })
})
