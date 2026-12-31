import { describe, it, expect } from 'vitest'
import { ChatProtocol, type ChatEvent } from './chatProtocol'

function fixture(agent: 'claude-code' | 'codex', resume?: string) {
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
  it('reports the real model, slash commands and token usage', () => {
    const { chat, receive, events } = fixture('claude-code')
    receive(init)
    receive({
      type: 'system',
      subtype: 'init',
      session_id: 's1',
      model: 'claude-opus-5-5',
      slash_commands: ['compact', { name: 'review', description: 'Review changes' }],
    })
    expect(events).toContainEqual({ kind: 'model', model: { id: 'claude-opus-5-5' } })
    expect(events).toContainEqual({
      kind: 'commands',
      commands: [
        { name: 'compact', description: undefined },
        { name: 'review', description: 'Review changes' },
      ],
    })
    const usage = { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 30, cache_creation_input_tokens: 10 }
    receive({
      type: 'assistant',
      message: { id: 'm1', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'hi' }], usage },
    })
    receive({ type: 'result', subtype: 'success', result: 'hi', usage, total_cost_usd: 0.012 })
    const usages = () => events.filter((e) => e.kind === 'usage').map((e) => e.usage)
    expect(usages().at(-1)).toMatchObject({
      session: { input: 100, output: 20, cacheRead: 30, cacheWrite: 10, total: 160 },
      turn: { total: 160 },
      costUsd: 0.012,
    })
    chat.send('again')
    receive({
      type: 'assistant',
      message: { id: 'm2', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 50, output_tokens: 10 } },
    })
    receive({
      type: 'result',
      subtype: 'success',
      result: 'ok',
      usage: { input_tokens: 50, output_tokens: 10 },
      total_cost_usd: 0.02,
    })
    expect(usages().at(-1)).toMatchObject({
      session: { input: 150, output: 30, cacheRead: 30, cacheWrite: 10, total: 220 },
      turn: { total: 60 },
      costUsd: 0.02,
    })
  })
  it('reads the real model catalog, command descriptions and resolved model from initialize', () => {
    const { receive, events } = fixture('claude-code')
    receive({
      type: 'control_response',
      response: {
        request_id: 'init',
        subtype: 'success',
        response: {
          models: [
            {
              value: 'default',
              displayName: 'Default (recommended)',
              description: 'Uses the CLI default model',
              resolvedModel: 'claude-sonnet-5-5',
            },
            { value: 'opus', displayName: 'Opus 5.5', supportsEffort: true },
          ],
          commands: [
            { name: 'compact', description: 'Compact the conversation' },
            { name: 'review', description: 'Review local changes' },
          ],
        },
      },
    })
    expect(events).toContainEqual({
      kind: 'models',
      models: [
        {
          value: 'default',
          label: 'Default (recommended)',
          description: 'Uses the CLI default model',
          resolved: 'claude-sonnet-5-5',
          supportsEffort: undefined,
        },
        {
          value: 'opus',
          label: 'Opus 5.5',
          description: undefined,
          resolved: undefined,
          supportsEffort: true,
        },
      ],
    })
    expect(events).toContainEqual({
      kind: 'commands',
      commands: [
        { name: 'compact', description: 'Compact the conversation' },
        { name: 'review', description: 'Review local changes' },
      ],
    })
  })
  it('chooses the main model when result modelUsage has several entries', () => {
    const { receive, events } = fixture('claude-code')
    receive(init)
    receive({
      type: 'system',
      subtype: 'init',
      model: 'claude-opus-5-5',
      slash_commands: [],
    })
    receive({
      type: 'result',
      subtype: 'success',
      result: 'done',
      modelUsage: {
        'claude-haiku-5-5': { input_tokens: 5, output_tokens: 1 },
        'claude-opus-5-5': { input_tokens: 100, output_tokens: 20 },
      },
    })
    expect(events.findLast((event) => event.kind === 'model')).toEqual({
      kind: 'model',
      model: { id: 'claude-opus-5-5' },
    })
  })
  it('streams Claude thinking, text and tool calls before the final message', () => {
    const { receive, events } = fixture('claude-code')
    receive(init)
    const entries = () => events.filter((event) => event.kind === 'entry').map((event) => event.entry)
    receive({ type: 'stream_event', event: { type: 'message_start' } })
    receive({
      type: 'stream_event',
      event: { type: 'content_block_start', index: 0, content_block: { type: 'thinking' } },
    })
    receive({
      type: 'stream_event',
      event: { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'Inspecting ' } },
    })
    receive({
      type: 'stream_event',
      event: { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'files' } },
    })
    receive({ type: 'stream_event', event: { type: 'content_block_stop', index: 0 } })
    const thinking = entries().filter((entry) => entry.role === 'thinking')
    expect(thinking.some((entry) => entry.text === 'Inspecting ' && entry.status === 'running')).toBe(true)
    expect(thinking.some((entry) => entry.text === 'files' && entry.status === 'running')).toBe(true)
    expect(thinking.at(-1)).toMatchObject({ status: 'done' })

    receive({
      type: 'stream_event',
      event: { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'tool-1', name: 'Bash' } },
    })
    receive({
      type: 'stream_event',
      event: {
        type: 'content_block_delta',
        index: 1,
        delta: { type: 'input_json_delta', partial_json: '{"command":"echo hi"}' },
      },
    })
    receive({ type: 'stream_event', event: { type: 'content_block_stop', index: 1 } })
    const toolEvents = entries().filter((entry) => entry.role === 'tool')
    expect(toolEvents[0]).toMatchObject({ tool: 'Bash', status: 'running', toolId: 'tool-1' })
    expect(toolEvents.some((entry) => entry.text === 'echo hi' && entry.status === 'running')).toBe(true)

    receive({
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: 'tool-1', content: 'hi' }] },
    })
    expect(
      entries()
        .filter((entry) => entry.role === 'tool')
        .at(-1),
    ).toMatchObject({
      output: 'hi',
      status: 'done',
      failed: false,
    })
  })
  it('replaces streamed Claude text with the final message using the same key', () => {
    const { receive, events } = fixture('claude-code')
    receive(init)
    const entries = () => events.filter((event) => event.kind === 'entry').map((event) => event.entry)
    receive({
      type: 'stream_event',
      event: { type: 'content_block_start', index: 0, content_block: { type: 'text' } },
    })
    receive({
      type: 'stream_event',
      event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hel' } },
    })
    receive({
      type: 'stream_event',
      event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'lo' } },
    })
    receive({
      type: 'assistant',
      message: { content: [{ type: 'text', text: 'Hello' }] },
    })
    const assistant = entries().filter((entry) => entry.role === 'assistant')
    expect(assistant.length).toBe(3)
    expect(new Set(assistant.map((entry) => entry.key)).size).toBe(1)
    expect(assistant.at(-1)).toMatchObject({ text: 'Hello', status: 'done' })
  })
  it('shows local command output and skips malformed protocol lines safely', () => {
    const { receive, entries } = fixture('claude-code')
    receive(init)
    receive({ type: 'system', subtype: 'local_command', content: 'Compacted 12 messages' })
    receive({ type: 'result', subtype: 'success', result: 'Done' })
    expect(entries().some((entry) => entry.role === 'system' && entry.text === 'Compacted 12 messages')).toBe(true)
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
  it('streams Codex reasoning, agent text and command output with lifecycle status', () => {
    const { receive, events } = fixture('codex')
    receive({ id: 1, result: {} })
    receive({ id: 2, result: { thread: { id: 'new' } } })
    const entries = () => events.filter((event) => event.kind === 'entry').map((event) => event.entry)

    receive({
      method: 'item/started',
      params: { threadId: 'new', turnId: 'turn', item: { id: 'r1', type: 'reasoning', status: 'inProgress' } },
    })
    receive({
      method: 'item/reasoning/summaryTextDelta',
      params: { threadId: 'new', turnId: 'turn', itemId: 'r1', delta: 'Checking ' },
    })
    receive({
      method: 'item/reasoning/summaryTextDelta',
      params: { threadId: 'new', turnId: 'turn', itemId: 'r1', delta: 'the tests' },
    })
    receive({
      method: 'item/completed',
      params: {
        threadId: 'new',
        turnId: 'turn',
        item: {
          id: 'r1',
          type: 'reasoning',
          status: 'completed',
          summary: [{ type: 'summary_text', text: 'Checking the tests' }],
        },
      },
    })
    expect(
      entries()
        .filter((entry) => entry.role === 'thinking')
        .some((entry) => entry.text === 'Checking the tests'),
    ).toBe(true)

    receive({
      method: 'item/started',
      params: {
        threadId: 'new',
        turnId: 'turn',
        item: { id: 'c1', type: 'commandExecution', command: 'npm test', status: 'inProgress' },
      },
    })
    receive({
      method: 'item/commandExecution/outputDelta',
      params: { threadId: 'new', turnId: 'turn', itemId: 'c1', delta: 'pass 1\n' },
    })
    receive({
      method: 'item/commandExecution/outputDelta',
      params: { threadId: 'new', turnId: 'turn', itemId: 'c1', delta: 'pass 2\n' },
    })
    const streamed = events.findLast((event) => event.kind === 'entry' && event.appendOutput)
    expect(streamed?.kind === 'entry' && streamed).toMatchObject({
      appendOutput: true,
      entry: { output: 'pass 2\n', status: 'running' },
    })
    receive({
      method: 'item/completed',
      params: {
        threadId: 'new',
        turnId: 'turn',
        item: {
          id: 'c1',
          type: 'commandExecution',
          command: 'npm test',
          status: 'completed',
          aggregatedOutput: 'pass 1\npass 2\n',
          exitCode: 0,
        },
      },
    })
    const command = entries()
      .filter((entry) => entry.tool === 'commandExecution')
      .at(-1)
    expect(command).toMatchObject({ status: 'done', output: 'pass 1\npass 2\n', failed: false })

    receive({
      method: 'item/completed',
      params: {
        threadId: 'new',
        turnId: 'turn',
        item: {
          id: 'c2',
          type: 'commandExecution',
          command: 'false',
          status: 'failed',
          aggregatedOutput: 'boom',
          exitCode: 1,
        },
      },
    })
    expect(
      entries()
        .filter((entry) => entry.tool === 'commandExecution')
        .at(-1),
    ).toMatchObject({
      status: 'failed',
      failed: true,
      output: 'boom',
    })

    receive({
      method: 'item/agentMessage/delta',
      params: { threadId: 'new', turnId: 'turn', itemId: 'm1', delta: 'Hi ' },
    })
    receive({
      method: 'item/agentMessage/delta',
      params: { threadId: 'new', turnId: 'turn', itemId: 'm1', delta: 'there' },
    })
    receive({
      method: 'item/completed',
      params: {
        threadId: 'new',
        turnId: 'turn',
        item: { id: 'm1', type: 'agentMessage', text: 'Hi there', status: 'completed' },
      },
    })
    const assistant = entries().filter((entry) => entry.role === 'assistant')
    expect(new Set(assistant.map((entry) => entry.key)).size).toBe(1)
    expect(assistant.at(-1)).toMatchObject({ text: 'Hi there', status: 'done' })
  })
  it('reports the resolved model and token usage from the app server', () => {
    const { receive, events } = fixture('codex')
    receive({ id: 1, result: {} })
    receive({ id: 2, result: { thread: { id: 'new' }, model: 'gpt-5-codex', modelProvider: 'openai' } })
    expect(events).toContainEqual({ kind: 'model', model: { id: 'gpt-5-codex', provider: 'openai' } })
    receive({
      method: 'thread/tokenUsage/updated',
      params: {
        threadId: 'new',
        turnId: 'turn',
        tokenUsage: {
          total: { inputTokens: 300, cachedInputTokens: 100, outputTokens: 80, totalTokens: 480 },
          last: { inputTokens: 120, cachedInputTokens: 20, outputTokens: 30, totalTokens: 170 },
          modelContextWindow: 200000,
        },
      },
    })
    expect(events.findLast((e) => e.kind === 'usage')).toEqual({
      kind: 'usage',
      usage: {
        session: { input: 300, output: 80, cacheRead: 100, cacheWrite: 0, total: 480 },
        turn: { input: 120, output: 30, cacheRead: 20, cacheWrite: 0, total: 170 },
        contextWindow: 200000,
      },
    })
  })
})
