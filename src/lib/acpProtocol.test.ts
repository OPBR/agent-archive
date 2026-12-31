import { expect, it } from 'vitest'
import { AcpProtocol } from './acpProtocol'
import type { ChatEvent } from './chatProtocol'
import { chatAgent, chatResumeId, chatSessionArgs } from './workspace'

function setup(resume?: string, loadSession = true) {
  const writes: Record<string, unknown>[] = []
  const events: ChatEvent[] = []
  const client = new AcpProtocol(
    '/demo',
    resume,
    (data) => writes.push(data),
    (e) => events.push(e),
  )
  const receive = (data: unknown) => client.receive(JSON.stringify(data))
  client.send('hello')
  expect(writes[0]).toMatchObject({ method: 'initialize', params: { protocolVersion: 1, clientCapabilities: {} } })
  receive({ id: 1, result: { protocolVersion: 1, agentCapabilities: { loadSession } } })
  const update = (payload: unknown, sessionId = 's') =>
    receive({ method: 'session/update', params: { sessionId, update: payload } })
  return { client, writes, events, receive, update }
}

it('loads only the requested session, ignores replay, streams and reuses the connection', () => {
  const { client, writes, events, receive, update } = setup('s')
  expect(writes[1]).toMatchObject({ method: 'session/load', params: { sessionId: 's', cwd: '/demo', mcpServers: [] } })
  const chunk = { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'ok' } }
  update(chunk)
  receive({ id: 2, result: {} })
  expect(writes[2]).toMatchObject({
    method: 'session/prompt',
    params: { sessionId: 's', prompt: [{ type: 'text', text: 'hello' }] },
  })
  update(chunk, 'elsewhere')
  client.receive('malformed')
  update(chunk)
  update(chunk)
  receive({ id: 3, result: { stopReason: 'end_turn' } })
  expect(events.map((e) => e.kind)).toEqual(['session', 'entry', 'entry', 'entry', 'done'])
  expect(events[1]).toMatchObject({ append: true, entry: { key: '1', text: 'ok' } })
  expect(events[3]).toMatchObject({ entry: { key: '1', status: 'done', text: 'okok' } })
  client.send('more')
  expect(writes[3]?.method).toBe('session/prompt')
})
it('never silently starts another session if loading is unsupported', () => {
  const { writes, events } = setup('s', false)
  expect(writes).toHaveLength(1)
  expect(events[0]).toMatchObject({ kind: 'error', reason: 'resume' })
})
it('maps tool lifecycle and declines requests without a one-time grant', () => {
  const { writes, events, receive, update } = setup()
  expect(writes[1]?.method).toBe('session/new')
  receive({ id: 2, result: { sessionId: 's' } })
  update({ sessionUpdate: 'tool_call', toolCallId: 'a', title: 'Run tests', kind: 'execute', status: 'pending' })
  const request = {
    method: 'session/request_permission',
    id: 'p',
    params: {
      sessionId: 's',
      toolCall: { title: 'Run tests' },
      options: [{ kind: 'allow_always', optionId: 'always' }],
    },
  }
  receive(request)
  expect(writes.at(-1)).toMatchObject({ id: 'p', result: { outcome: { outcome: 'cancelled' } } })
  request.params.options.push({ kind: 'allow_once', optionId: 'yes' })
  receive({ ...request, id: 42 })
  const approval = events.at(-1)
  if (approval?.kind !== 'approval') throw new Error('expected approval')
  approval.request.respond(true)
  approval.request.respond(true)
  expect(writes.filter((w) => w.id === 42)).toEqual([
    { id: 42, jsonrpc: '2.0', result: { outcome: { outcome: 'selected', optionId: 'yes' } } },
  ])
  update({ sessionUpdate: 'tool_call_update', toolCallId: 'a', status: 'failed' })
  expect(events.at(-1)).toMatchObject({ entry: { key: '1', status: 'failed', text: 'Run tests' } })
  receive({ id: 44, method: 'fs/read_text_file', params: { sessionId: 's' } })
  expect(writes.at(-1)).toMatchObject({ id: 44, error: { code: -32601 } })
})
it('keeps each CLI resume format and explicit terminal mode', () => {
  for (const agent of ['gemini', 'opencode', 'kimi', 'copilot', 'grok-build'] as const) {
    expect(chatAgent(agent, false)).toBe(agent)
    expect(chatAgent(agent, true)).toBeUndefined()
    expect(chatResumeId(agent, chatSessionArgs(agent, 'abc'))).toBe('abc')
  }
  expect(chatSessionArgs('copilot', 'abc')).toEqual(['--resume=abc'])
  expect(chatSessionArgs('kimi', 'abc')).toEqual(['--session', 'abc'])
  expect(chatSessionArgs('opencode', 'abc')).toEqual(['--session', 'abc'])
  expect(chatResumeId('copilot', [])).toBeUndefined()
  expect(chatResumeId('gemini', [])).toBeUndefined()
})

it('keeps replayed commands for a resumed session', () => {
  const { events, receive } = setup('s')
  receive({
    method: 'session/update',
    params: {
      sessionId: 's',
      update: {
        sessionUpdate: 'available_commands_update',
        availableCommands: [{ name: 'compact', description: 'Compact' }],
      },
    },
  })
  expect(events.at(-1)).toEqual({ kind: 'commands', commands: [{ name: 'compact', description: 'Compact' }] })
})

it('shows stored tool details when a permission request omits title and input', () => {
  const { events, receive, update, writes } = setup()
  receive({ id: 2, result: { sessionId: 's' } })
  update({ sessionUpdate: 'tool_call', toolCallId: 't1', title: 'Run tests', kind: 'execute', status: 'pending' })
  receive({
    id: 'p',
    method: 'session/request_permission',
    params: {
      sessionId: 's',
      toolCall: { toolCallId: 't1' },
      options: [{ kind: 'allow_once', optionId: 'yes' }],
    },
  })
  const approval = events.at(-1)
  if (approval?.kind !== 'approval') throw new Error('expected approval')
  expect(approval.request.title).toBe('execute')
  expect(approval.request.detail).toContain('Run tests')
  approval.request.respond(true)
  expect(writes.at(-1)).toMatchObject({ id: 'p', result: { outcome: { outcome: 'selected', optionId: 'yes' } } })
})

it('accepts structured permission subjects and keeps the session on non-error stop reasons', () => {
  const subject = setup()
  subject.receive({ id: 2, result: { sessionId: 's' } })
  subject.receive({
    id: 'p',
    method: 'session/request_permission',
    params: {
      sessionId: 's',
      title: 'Run tests?',
      subject: { type: 'tool_call', toolCall: { toolCallId: 't1', title: 'Run tests' } },
      options: [{ kind: 'allow_once', optionId: 'once' }],
    },
  })
  const approval = subject.events.at(-1)
  if (approval?.kind !== 'approval') throw new Error('expected approval')
  expect(approval.request.detail).toContain('Run tests?')
  expect(approval.request.title).toBe('tool_call')
  for (const stopReason of ['end_turn', 'max_tokens', 'max_turn_requests', 'refusal', 'cancelled']) {
    const { client, events, receive, writes } = setup()
    receive({ id: 2, result: { sessionId: 's' } })
    receive({ id: 3, result: { stopReason } })
    expect(events.at(-1)).toEqual({ kind: 'done' })
    client.send('again')
    expect(writes.at(-1)).toMatchObject({ method: 'session/prompt', params: { sessionId: 's' } })
  }
  const failed = setup()
  failed.receive({ id: 2, result: { sessionId: 's' } })
  failed.receive({ id: 3, result: { stopReason: 'unexpected' } })
  expect(failed.events.at(-1)).toMatchObject({ kind: 'error', reason: 'incomplete' })
})

it('does not forward images to an agent without image support', () => {
  const { client, writes, events, receive } = setup()
  receive({ id: 2, result: { sessionId: 's' } })
  receive({ id: 3, result: { stopReason: 'end_turn' } })
  client.send('[image]', [
    {
      id: 'mock',
      number: 1,
      marker: '[image]',
      status: 'embedded',
      mime: 'image/png',
      dataUrl: 'data:image/png;base64,AAAA',
      byteLength: 3,
    },
  ])
  expect(events.at(-1)).toMatchObject({ kind: 'error', reason: 'images' })
  expect(writes).toHaveLength(3)
})
it('ignores a stale grant after the prompt ends and refuses mismatched sessions', () => {
  const { events, receive, writes } = setup()
  receive({ id: 2, result: { sessionId: 's' } })
  receive({
    id: 'p',
    method: 'session/request_permission',
    params: { sessionId: 's', toolCall: { title: 'read' }, options: [{ kind: 'allow_once', optionId: 'once' }] },
  })
  const approval = events.at(-1)
  if (approval?.kind !== 'approval') throw new Error('expected approval')
  receive({ id: 3, result: { stopReason: 'end_turn' } })
  approval.request.respond(true)
  expect(writes).toHaveLength(3)
  const resumed = setup('s')
  resumed.receive({ id: 2, result: { sessionId: 'not-s' } })
  expect(resumed.events.at(-1)).toMatchObject({ kind: 'error', reason: 'resume' })
  expect(resumed.writes).toHaveLength(2)
})
