// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createT } from '../lib/i18n'
import ChatPane from './ChatPane'

type Frame = { id?: string; line?: string; events?: { receive: (data: string | null) => void } }
const invoke = vi.hoisted(() => vi.fn<(cmd: string, options: Frame) => Promise<unknown>>())
vi.mock('@tauri-apps/api/core', () => ({
  Channel: class {
    constructor(public receive: (data: string | null) => void) {}
  },
  invoke,
}))
afterEach(() => {
  cleanup()
  invoke.mockReset()
})
const opts = {
  active: true,
  cwd: '/demo',
  t: createT('en'),
  onState: vi.fn<() => void>(),
  onFinish: vi.fn<() => void>(),
}
const click = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }))
function submit(text: string) {
  const field = screen.getByRole('textbox')
  fireEvent.change(field, { target: { value: text } })
  fireEvent.keyDown(field, { key: 'Enter' })
}
it('opens lazily, streams a reply, gates approvals, and reconnects after stop', async () => {
  invoke.mockResolvedValue('p1')
  const view = render(<ChatPane {...opts} agent="claude-code" />)
  expect(invoke).not.toHaveBeenCalled()
  submit('hello')
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2))
  const receive = (msg: unknown) => act(() => invoke.mock.calls[0][1].events!.receive(JSON.stringify(msg)))
  receive({ type: 'control_response', response: { request_id: 'init', subtype: 'success' } })
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(3))
  receive({ type: 'system', session_id: 'session-1' })
  receive({
    type: 'stream_event',
    event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Answer' } },
  })
  await waitFor(() => expect(screen.getByText('Answer')).toBeTruthy())
  receive({ type: 'assistant', message: { content: [{ type: 'text', text: 'Answer' }] } })
  receive({
    type: 'control_request',
    request_id: 'q',
    request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'pwd' } },
  })
  expect(screen.getByText(/pwd/)).toBeTruthy()
  expect(invoke).toHaveBeenCalledTimes(3)
  fireEvent.click(screen.getByText('Allow once'))
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(4))
  expect(JSON.parse(invoke.mock.calls[3][1].line!)).toMatchObject({
    response: { request_id: 'q', response: { behavior: 'allow' } },
  })
  receive({ type: 'result', subtype: 'success', result: 'Answer' })
  expect(screen.getAllByText('Answer')).toHaveLength(1)
  submit('second')
  fireEvent.click(screen.getByText('Stop'))
  await waitFor(() => expect(invoke).toHaveBeenCalledWith('chat_stop', { id: 'p1' }))
  receive({ type: 'assistant', message: { content: [{ type: 'text', text: 'late' }] } })
  expect(screen.queryByText('late')).toBeNull()
  submit('continue')
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('chat_start', expect.objectContaining({ resume: 'session-1' })),
  )
  view.unmount()
})
it('shows missing CLI errors and lets the user recover input without resending', async () => {
  invoke.mockRejectedValue('missing')
  render(<ChatPane {...opts} agent="codex" />)
  submit('do not resend')
  expect((await screen.findByRole('alert')).textContent).toContain('PATH')
  fireEvent.click(screen.getByText('Restore last prompt'))
  expect(screen.getByDisplayValue('do not resend')).toBeTruthy()
  expect(invoke).toHaveBeenCalledTimes(1)
})

it('applies Claude settings only on send and resumes after the previous process stops', async () => {
  let stopped!: () => void
  const stopping = new Promise<void>((resolve) => {
    stopped = resolve
  })
  invoke.mockImplementation(async (cmd) => (cmd === 'chat_stop' ? stopping : 'p1'))
  render(<ChatPane {...opts} agent="claude-code" />)
  click(/^Permission mode/)
  click(/^Plan/)
  click(/^Model/)
  const custom = screen.getByLabelText('Custom model ID')
  fireEvent.change(custom, { target: { value: '--invalid' } })
  expect(screen.getByText('Apply').hasAttribute('disabled')).toBe(true)
  fireEvent.change(custom, { target: { value: 'vendor/model-v1' } })
  click(/^Apply$/)
  click(/^Model/)
  click(/^High$/)
  expect(invoke).not.toHaveBeenCalled()
  submit('plan this')
  expect(invoke).toHaveBeenCalledWith(
    'chat_start',
    expect.objectContaining({
      tool: 'claude',
      options: { mode: 'plan', model: 'vendor/model-v1', effort: 'high' },
    }),
  )
  expect(screen.getByRole('button', { name: /^Permission mode/ }).hasAttribute('disabled')).toBe(true)
  const receive = (msg: unknown) => act(() => invoke.mock.calls[0][1].events!.receive(JSON.stringify(msg)))
  receive({ type: 'control_response', response: { request_id: 'init', subtype: 'success' } })
  receive({ type: 'system', subtype: 'init', session_id: 'keep-me', model: 'actual-model' })
  expect(screen.getAllByText('actual-model').length).toBeGreaterThan(0)
  receive({ type: 'result', subtype: 'success', result: 'Done' })
  const field = screen.getByRole('textbox')
  fireEvent.change(field, { target: { value: 'next turn' } })
  click(/^Permission mode/)
  click(/^Manual/)
  expect(screen.getByDisplayValue('next turn')).toBe(field)
  click(/^Send$/)
  await waitFor(() => expect(invoke).toHaveBeenCalledWith('chat_stop', { id: 'p1' }))
  expect(invoke.mock.calls.filter(([cmd]) => cmd === 'chat_start')).toHaveLength(1)
  stopped()
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith(
      'chat_start',
      expect.objectContaining({
        resume: 'keep-me',
        options: { mode: 'manual', model: 'vendor/model-v1', effort: 'high' },
      }),
    ),
  )
})

it('keeps Claude settings local to the pane and does not add them to Codex', () => {
  const zh = createT('zh')
  render(
    <>
      <ChatPane {...opts} t={zh} agent="claude-code" />
      <ChatPane {...opts} agent="claude-code" />
      <ChatPane {...opts} agent="codex" />
    </>,
  )
  fireEvent.click(screen.getByRole('button', { name: /权限模式/ }))
  fireEvent.click(screen.getByText('自动接受编辑'))
  expect(screen.getByRole('button', { name: /权限模式 · 自动接受编辑/ })).toBeTruthy()
  expect(screen.getAllByRole('button', { name: /^Permission mode · CLI default/ })).toHaveLength(1)
  expect(invoke).not.toHaveBeenCalled()
})

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgQIAH8k5WQAAAABJRU5ErkJggg=='
function paste() {
  const file = new File([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], 'screen.png', { type: 'image/png' })
  fireEvent.paste(screen.getByRole('textbox'), { clipboardData: { files: [file] } })
}
it('previews and removes images locally, sends an image-only Claude turn, and clears attachments', async () => {
  invoke.mockResolvedValue('p')
  render(<ChatPane {...opts} agent="claude-code" />)
  paste()
  fireEvent.click(await screen.findByRole('button', { name: 'Remove image 1' }))
  expect(screen.queryByRole('img')).toBeNull()
  paste()
  await screen.findByRole('img')
  expect(invoke).not.toHaveBeenCalled()
  fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' })
  const receive = (message: unknown) => act(() => invoke.mock.calls[0][1].events!.receive(JSON.stringify(message)))
  receive({ type: 'control_response', response: { request_id: 'init', subtype: 'success' } })
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(3))
  expect(JSON.parse(invoke.mock.calls[2][1].line!).message.content).toEqual([
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: png } },
  ])
  receive({ type: 'result', subtype: 'success' })
  submit('text only')
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(4))
  expect(JSON.parse(invoke.mock.calls[3][1].line!).message.content).toBe('text only')
})
it('sends Codex inline image and text blocks, rejecting fake PNG data', async () => {
  invoke.mockResolvedValue('p')
  render(<ChatPane {...opts} agent="codex" />)
  const file = new File(['not a PNG'], 'fake.png', { type: 'image/png' })
  fireEvent.paste(screen.getByRole('textbox'), { clipboardData: { files: [file] } })
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(invoke).not.toHaveBeenCalled()
  paste()
  await screen.findByRole('img')
  submit('[Image 1]explain')
  const receive = (message: unknown) => act(() => invoke.mock.calls[0][1].events!.receive(JSON.stringify(message)))
  receive({ id: 1, result: {} })
  receive({ id: 2, result: { thread: { id: 'thread' } } })
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(5))
  expect(JSON.parse(invoke.mock.calls[4][1].line!).params.input).toEqual([
    { type: 'image', url: 'data:image/png;base64,' + png },
    { type: 'text', text: 'explain' },
  ])
})

it('inserts at the selection and removes whole markers with Backspace or thumbnail removal', async () => {
  render(<ChatPane {...opts} agent="codex" />)
  const field = screen.getByRole('textbox') as HTMLTextAreaElement
  fireEvent.change(field, { target: { value: 'before...after' } })
  field.setSelectionRange(6, 9)
  paste()
  await screen.findByDisplayValue('before[Image 1]after')
  expect(field.selectionStart).toBe(15)
  field.setSelectionRange(0, 0)
  paste()
  await screen.findByDisplayValue('[Image 2]before[Image 1]after')
  fireEvent.keyDown(field, { key: 'Backspace' })
  expect(field.value).toBe('before[Image 1]after')
  fireEvent.click(screen.getByRole('button', { name: 'Remove image 1' }))
  expect(field.value).toBe('beforeafter')
  expect(invoke).not.toHaveBeenCalled()
})

it('preserves interleaved Claude input and drops deleted attachments', async () => {
  invoke.mockResolvedValue('p')
  render(<ChatPane {...opts} agent="claude-code" />)
  paste()
  await screen.findByDisplayValue('[Image 1]')
  paste()
  await screen.findByDisplayValue('[Image 1][Image 2]')
  submit('before[Image 2]after')
  act(() =>
    invoke.mock.calls[0][1].events!.receive(
      JSON.stringify({ type: 'control_response', response: { request_id: 'init', subtype: 'success' } }),
    ),
  )
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(3))
  expect(JSON.parse(invoke.mock.calls[2][1].line!).message.content).toEqual([
    { type: 'text', text: 'before' },
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: png } },
    { type: 'text', text: 'after' },
  ])
})

it('completes slash commands, supports keyboard selection and sends the command text unchanged', async () => {
  invoke.mockResolvedValue('p1')
  render(<ChatPane {...opts} agent="claude-code" />)
  const field = screen.getByRole('textbox') as HTMLTextAreaElement
  fireEvent.change(field, { target: { value: '/co' } })
  field.setSelectionRange(3, 3)
  fireEvent.keyUp(field, { key: 'o' })
  const options = await screen.findAllByRole('option')
  expect(options.some((option) => option.textContent?.includes('Compact the conversation context'))).toBe(true)
  expect(options.some((option) => option.textContent?.includes('/compact'))).toBe(true)
  expect(field.getAttribute('aria-activedescendant')).toBe(options[0].id)
  fireEvent.keyDown(field, { key: 'ArrowDown' })
  expect(field.getAttribute('aria-activedescendant')).toBe(options[1].id)
  fireEvent.keyDown(field, { key: 'ArrowUp' })
  fireEvent.keyDown(field, { key: 'Enter' })
  expect(field.value).toBe('/compact ')
  expect(screen.queryByRole('listbox')).toBeNull()
  fireEvent.keyDown(field, { key: 'Enter' })
  await waitFor(() => expect(invoke).toHaveBeenCalledWith('chat_start', expect.anything()))
  const receive = (message: unknown) => act(() => invoke.mock.calls[0]![1].events!.receive(JSON.stringify(message)))
  receive({ type: 'control_response', response: { request_id: 'init', subtype: 'success' } })
  await waitFor(() => {
    const send = invoke.mock.calls.filter(([cmd]) => cmd === 'chat_write').at(-1)
    expect(send).toBeTruthy()
    expect(JSON.parse(send![1].line!).message.content).toBe('/compact')
  })
})

it('completes @ file mentions from the project listing and inserts a safe path', async () => {
  invoke.mockImplementation(async (cmd) => {
    if (cmd === 'list_project_files') return ['src/app.ts', 'src/auth.ts', 'docs/my file.md', 'README.md']
    return 'p1'
  })
  render(<ChatPane {...opts} agent="codex" />)
  const field = screen.getByRole('textbox') as HTMLTextAreaElement
  fireEvent.change(field, { target: { value: 'see @app' } })
  field.setSelectionRange(8, 8)
  fireEvent.keyUp(field, { key: 'p' })
  const option = await screen.findByRole('option', { name: /src\/app\.ts/ })
  fireEvent.keyDown(field, { key: 'Tab' })
  expect(field.value).toBe('see @src/app.ts ')
  expect(option).toBeTruthy()
  expect(screen.queryByRole('listbox')).toBeNull()
  fireEvent.change(field, { target: { value: '@my' } })
  field.setSelectionRange(3, 3)
  fireEvent.keyUp(field, { key: 'y' })
  const spaced = await screen.findByRole('option', { name: /my file\.md/ })
  fireEvent.click(spaced)
  expect(field.value).toBe('@"docs/my file.md" ')
})

it('shows the real model and token usage reported by Claude and Codex', async () => {
  invoke.mockResolvedValue('p1')
  const view = render(<ChatPane {...opts} agent="claude-code" />)
  expect(screen.getByRole('button', { name: /Model · Model pending from CLI/ })).toBeTruthy()
  expect(document.querySelector('.cc-meta .chat-model')).toBeNull()
  submit('hi')
  const receive = (message: unknown) => act(() => invoke.mock.calls[0][1].events!.receive(JSON.stringify(message)))
  receive({
    type: 'control_response',
    response: {
      request_id: 'init',
      subtype: 'success',
      response: {
        models: [
          { value: 'sonnet', displayName: 'Sonnet 5.5', resolvedModel: 'claude-sonnet-5-5' },
          { value: 'opus', displayName: 'Opus 5.5' },
        ],
      },
    },
  })
  receive({ type: 'system', subtype: 'init', session_id: 's', model: 'claude-sonnet-5-5', slash_commands: ['compact'] })
  receive({
    type: 'assistant',
    message: {
      id: 'm1',
      model: 'claude-sonnet-5-5',
      content: [{ type: 'text', text: 'hello' }],
      usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 30, cache_creation_input_tokens: 10 },
    },
  })
  receive({
    type: 'result',
    subtype: 'success',
    result: 'hello',
    usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 30, cache_creation_input_tokens: 10 },
    total_cost_usd: 0.012,
  })
  expect(screen.getByRole('button', { name: /Model · Sonnet 5\.5/ })).toBeTruthy()
  expect(document.querySelector('.cc-meta .chat-model')).toBeNull()
  expect(document.querySelector('.cc-meta [role=status]')).toBeNull()
  expect(screen.getByText(/160 tokens/)).toBeTruthy()
  expect(screen.getByText(/\$0\.0120/)).toBeTruthy()
  expect(screen.getByTitle(/Input tokens: 100/)).toBeTruthy()
  click(/Model · Sonnet 5\.5/)
  expect(screen.getByRole('dialog', { name: 'Model' }).textContent).toContain('Current model')
  expect(screen.getByRole('button', { name: 'Opus 5.5' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Follow CLI default' })).toBeTruthy()
  view.unmount()

  const second = render(<ChatPane {...opts} agent="codex" />)
  invoke.mockClear()
  fireEvent.change(second.getByRole('textbox'), { target: { value: 'hey' } })
  fireEvent.keyDown(second.getByRole('textbox'), { key: 'Enter' })
  await waitFor(() => expect(invoke).toHaveBeenCalledWith('chat_start', expect.anything()))
  const receiveCodex = (message: unknown) => act(() => invoke.mock.calls[0][1].events!.receive(JSON.stringify(message)))
  receiveCodex({ id: 1, result: {} })
  receiveCodex({
    id: 2,
    result: { thread: { id: 'new' }, model: 'gpt-5-codex', modelProvider: 'openai', reasoningEffort: 'high' },
  })
  receiveCodex({
    method: 'thread/tokenUsage/updated',
    params: {
      threadId: 'new',
      turnId: 'turn',
      tokenUsage: {
        total: { inputTokens: 300000, cachedInputTokens: 100000, outputTokens: 80000, totalTokens: 480000 },
        last: { inputTokens: 120000, cachedInputTokens: 20000, outputTokens: 1000, totalTokens: 141000 },
        modelContextWindow: 200000,
      },
    },
  })
  expect(second.getByText('gpt-5-codex')).toBeTruthy()
  expect(second.getByText('openai · high')).toBeTruthy()
  expect(second.getByText(/480k tokens/)).toBeTruthy()
  expect(second.getByText(/Context 140k\/200k · 70%/)).toBeTruthy()
})

it('shows immediate thinking feedback and renders markdown while streaming', async () => {
  invoke.mockResolvedValue('p1')
  const view = render(<ChatPane {...opts} agent="claude-code" />)
  submit('hello')
  expect(await screen.findByText(/Thinking for/)).toBeTruthy()
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2))
  const receive = (message: unknown) => act(() => invoke.mock.calls[0][1].events!.receive(JSON.stringify(message)))
  receive({ type: 'control_response', response: { request_id: 'init', subtype: 'success' } })
  receive({
    type: 'stream_event',
    event: { type: 'content_block_start', index: 0, content_block: { type: 'text' } },
  })
  receive({
    type: 'stream_event',
    event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '**bold** answer' } },
  })
  await waitFor(() =>
    expect(document.querySelector('.chat-message.assistant.streaming .msg-body strong')?.textContent).toBe('bold'),
  )
  expect(screen.queryByText(/Thinking for/)).toBeNull()
  receive({ type: 'assistant', message: { content: [{ type: 'text', text: '**bold** answer' }] } })
  receive({ type: 'result', subtype: 'success', result: '**bold** answer' })
  await waitFor(() => expect(document.querySelector('.chat-message.assistant.streaming')).toBeNull())
  expect(document.querySelector('.chat-message.assistant .msg-body strong')?.textContent).toBe('bold')
  view.unmount()
})

it('streams tool output, summarizes completed work and expands it on demand', async () => {
  invoke.mockResolvedValue('p1')
  const view = render(<ChatPane {...opts} agent="codex" />)
  submit('run tests')
  await waitFor(() => expect(invoke).toHaveBeenCalledWith('chat_start', expect.anything()))
  const receive = (message: unknown) => act(() => invoke.mock.calls[0][1].events!.receive(JSON.stringify(message)))
  receive({ id: 1, result: {} })
  receive({ id: 2, result: { thread: { id: 'new' } } })
  receive({
    method: 'item/started',
    params: {
      threadId: 'new',
      turnId: 'turn',
      item: { id: 'c1', type: 'commandExecution', command: 'npm test', status: 'inProgress' },
    },
  })
  expect(await screen.findByText('npm test')).toBeTruthy()
  expect(screen.getByText(/Working for/)).toBeTruthy()
  receive({
    method: 'item/commandExecution/outputDelta',
    params: { threadId: 'new', turnId: 'turn', itemId: 'c1', delta: 'pass 1\n' },
  })
  expect(await screen.findByText('pass 1')).toBeTruthy()
  receive({
    method: 'item/commandExecution/outputDelta',
    params: { threadId: 'new', turnId: 'turn', itemId: 'c1', delta: 'pass 2\n' },
  })
  expect(await screen.findByText('pass 2')).toBeTruthy()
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
  await waitFor(() => expect(screen.getByText('1 command')).toBeTruthy())
  expect(document.querySelector('.chat-work-rows')).toBeNull()
  fireEvent.click(document.querySelector('.chat-work-head')!)
  expect(await screen.findByText('npm test')).toBeTruthy()
  fireEvent.click(document.querySelector('.chat-tool-row')!)
  expect(await screen.findByText(/pass 1/)).toBeTruthy()
  expect(document.querySelectorAll('.chat-tool-details pre')[1]?.textContent).toContain('pass 2')
  view.unmount()
})

it('auto-expands failed tools and shows the failure in the work summary', async () => {
  invoke.mockResolvedValue('p1')
  render(<ChatPane {...opts} agent="codex" />)
  submit('fail')
  await waitFor(() => expect(invoke).toHaveBeenCalledWith('chat_start', expect.anything()))
  const receive = (message: unknown) => act(() => invoke.mock.calls[0][1].events!.receive(JSON.stringify(message)))
  receive({ id: 1, result: {} })
  receive({ id: 2, result: { thread: { id: 'new' } } })
  receive({
    method: 'item/started',
    params: {
      threadId: 'new',
      turnId: 'turn',
      item: { id: 'c1', type: 'commandExecution', command: 'false', status: 'inProgress' },
    },
  })
  receive({
    method: 'item/completed',
    params: {
      threadId: 'new',
      turnId: 'turn',
      item: {
        id: 'c1',
        type: 'commandExecution',
        command: 'false',
        status: 'failed',
        aggregatedOutput: 'boom',
        exitCode: 1,
      },
    },
  })
  expect(await screen.findByText('1 command · 1 failed')).toBeTruthy()
  expect(document.querySelector('.chat-tool.failed')).toBeTruthy()
  expect(await screen.findByText('boom')).toBeTruthy()
  expect(document.querySelector('.chat-tool-details')).toBeTruthy()
})

it('shows a thinking preview while working and collapses it to an expandable thought', async () => {
  invoke.mockResolvedValue('p1')
  const view = render(<ChatPane {...opts} agent="claude-code" />)
  submit('think')
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2))
  const receive = (message: unknown) => act(() => invoke.mock.calls[0][1].events!.receive(JSON.stringify(message)))
  receive({ type: 'control_response', response: { request_id: 'init', subtype: 'success' } })
  receive({ type: 'stream_event', event: { type: 'message_start' } })
  receive({
    type: 'stream_event',
    event: { type: 'content_block_start', index: 0, content_block: { type: 'thinking' } },
  })
  receive({
    type: 'stream_event',
    event: {
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'thinking_delta', thinking: 'Planning the change' },
    },
  })
  expect(await screen.findByText('Planning the change')).toBeTruthy()
  expect(screen.getByText('Thinking…')).toBeTruthy()
  receive({ type: 'stream_event', event: { type: 'content_block_stop', index: 0 } })
  receive({ type: 'result', subtype: 'success', result: 'ok' })
  await waitFor(() => expect(document.querySelector('.chat-work.active')).toBeNull())
  expect(document.querySelector('.chat-work-rows')).toBeNull()
  fireEvent.click(document.querySelector('.chat-work-head')!)
  expect(await screen.findByText(/Thought for/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Thought for/ }))
  expect(await screen.findByText('Planning the change')).toBeTruthy()
  view.unmount()
})

it('keeps consecutive approvals outside the timeline and preserves drafts', async () => {
  invoke.mockResolvedValue('p1')
  render(<ChatPane {...opts} agent="claude-code" />)
  submit('run it')
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2))
  const receive = (message: unknown) => act(() => invoke.mock.calls[0][1].events!.receive(JSON.stringify(message)))
  receive({ type: 'control_response', response: { request_id: 'init', subtype: 'success' } })
  receive({
    type: 'control_request',
    request_id: 'q',
    request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'pwd' } },
  })
  receive({
    type: 'control_request',
    request_id: 'q2',
    request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'ls' } },
  })
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'draft' } })
  expect(document.querySelector('.chat-flow .chat-approval')).toBeNull()
  const approval = document.querySelector('.chat-approval:has(+ .chat-compose)')
  expect(approval).toBeTruthy()
  expect(approval?.textContent).toContain('Waiting for approval')
  expect(approval?.textContent).toContain('pwd')
  expect(screen.queryByText(/Thinking for/)).toBeNull()
  fireEvent.click(screen.getByText('Allow once'))
  expect(document.querySelector('.chat-approval')?.textContent).toContain('ls')
  fireEvent.click(screen.getByText('Decline'))
  await waitFor(() => expect(document.querySelector('.chat-approval')).toBeNull())
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('draft')
})

it.each([
  ['gemini', 'gemini'],
  ['opencode', 'opencode'],
  ['kimi', 'kimi'],
  ['copilot', 'copilot'],
  ['grok-build', 'grok'],
] as const)('opens %s over ACP only after sending and keeps activity in the timeline', async (agent, tool) => {
  invoke.mockResolvedValue('p1')
  render(<ChatPane {...opts} agent={agent} />)
  expect(invoke).not.toHaveBeenCalled()
  expect(screen.getByRole('textbox').getAttribute('placeholder')).toContain('@ mention a file')
  submit('hello')
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2))
  expect(invoke.mock.calls[0]).toEqual(['chat_start', expect.objectContaining({ tool, resume: null })])
  const receive = (frame: unknown) => act(() => invoke.mock.calls[0][1].events!.receive(JSON.stringify(frame)))
  receive({ id: 1, result: { protocolVersion: 1, agentCapabilities: {} } })
  receive({ id: 2, result: { sessionId: 'local' } })
  receive({
    method: 'session/update',
    params: {
      sessionId: 'local',
      update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Hello back' } },
    },
  })
  receive({ id: 3, result: { stopReason: 'end_turn' } })
  expect(await screen.findByText('Hello back')).toBeTruthy()
  expect(document.querySelector('.cc-meta .cc-context')?.textContent).toContain('demo')
  expect(document.querySelector('.cc-meta [role=status]')).toBeNull()
})
it('copies unhighlighted code without the button label', async () => {
  const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined)
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  try {
    render(
      <ChatPane
        {...opts}
        agent="codex"
        history={[{ id: 'example', codeBlocks: [], role: 'assistant', text: '~~~ts\nconst x = 42\n~~~' }]}
      />,
    )
    click(/^Copy$/)
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('const x = 42'))
  } finally {
    if (original) Object.defineProperty(navigator, 'clipboard', original)
    else Reflect.deleteProperty(navigator, 'clipboard')
  }
})

it('distinguishes matching file names and inserts the selected full path', async () => {
  invoke.mockImplementation(async (cmd) =>
    cmd === 'list_project_files' ? ['src/ui/Button.tsx', 'tests/ui/Button.tsx'] : 'p1',
  )
  render(<ChatPane {...opts} agent="codex" />)
  const field = screen.getByRole('textbox') as HTMLTextAreaElement
  fireEvent.change(field, { target: { value: '@Button' } })
  fireEvent.keyUp(field, { key: 'n' })
  const row = await screen.findByRole('option', { name: 'tests/ui/Button.tsx' })
  expect(screen.getAllByText('Button.tsx')).toHaveLength(2)
  expect(row.textContent).toContain('tests/ui/')
  fireEvent.click(row)
  expect(field.value).toBe('@tests/ui/Button.tsx ')
  expect(field.hasAttribute('aria-activedescendant')).toBe(false)
})

const localBranch = (name: string) => ({ name, local: name, remote: false, create: false })

it('shows a searchable branch menu below the composer and keeps the draft on checkout', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {})
  try {
    let current = 'main'
    invoke.mockImplementation(async (cmd) => {
      if (cmd === 'chat_branch') return { root: '/demo', current }
      if (cmd === 'chat_branches') return ['main', 'feature/login', 'release'].map(localBranch)
      if (cmd === 'chat_switch_branch') current = 'feature/login'
      return null
    })
    render(<ChatPane {...opts} agent="codex" />)
    const field = screen.getByRole('textbox') as HTMLTextAreaElement
    fireEvent.change(field, { target: { value: 'draft' } })
    const trigger = await screen.findByRole('button', { name: 'Switch branch · main' })
    expect(trigger.closest('.chat-compose + .cc-meta')).toBeTruthy()
    fireEvent.click(trigger)
    await screen.findByText('release')
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'LOGIN' } })
    expect(screen.queryByText('release')).toBeNull()
    fireEvent.click(screen.getByText('feature/login'))
    await screen.findByRole('button', { name: 'Switch branch · feature/login' })
    expect(invoke).toHaveBeenCalledWith('chat_switch_branch', {
      cwd: '/demo',
      branch: localBranch('feature/login'),
      expected: 'main',
    })
    expect(field.value).toBe('draft')
    expect(screen.queryByRole('dialog')).toBeNull()
  } finally {
    vi.unstubAllGlobals()
  }
})
it('keeps the current branch and explains a blocked checkout', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {})
  try {
    invoke.mockImplementation(async (cmd) => {
      if (cmd === 'chat_branch') return { root: '/demo', current: 'main' }
      if (cmd === 'chat_branches') return ['main', 'feature'].map(localBranch)
      if (cmd === 'chat_switch_branch') return Promise.reject('dirty')
      return null
    })
    render(<ChatPane {...opts} agent="opencode" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Switch branch · main' }))
    fireEvent.click(await screen.findByText('feature'))
    expect((await screen.findByRole('alert')).textContent).toContain('overwritten')
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Switch branch · main' })).toBeTruthy()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('shows the planned tracking branch and switches the selected remote only', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {})
  try {
    const origin = { remote: true, create: false, name: 'origin/login', local: 'login' }
    const team = { remote: true, create: true, name: 'team/login', local: 'team-login' }
    invoke.mockImplementation(async (cmd) => {
      if (cmd === 'chat_branch') return { root: '/demo', current: 'login' }
      if (cmd === 'chat_branches') return [localBranch('login'), origin, team]
      return null
    })
    render(<ChatPane {...opts} agent="gemini" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Switch branch · login' }))
    expect((await screen.findByText('origin/login')).closest('button')?.disabled).toBe(true)
    expect(screen.getByText('Create and track as team-login')).toBeTruthy()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'TEAM/' } })
    expect(screen.queryByText('origin/login')).toBeNull()
    fireEvent.click(screen.getByText('team/login'))
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('chat_switch_branch', { cwd: '/demo', branch: team, expected: 'login' }),
    )
  } finally {
    vi.unstubAllGlobals()
  }
})

it('fetches only on request, keeps the filter and retains branches on failure', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {})
  try {
    const fresh = { remote: true, create: true, name: 'origin/fresh', local: 'fresh' }
    let fetched = false
    invoke.mockImplementation(async (cmd) => {
      if (cmd === 'chat_branch') return { root: '/demo', current: 'main' }
      if (cmd === 'chat_branches') return fetched ? [localBranch('main'), fresh] : [localBranch('main')]
      if (cmd === 'chat_fetch_branches') {
        if (fetched) throw new Error('sensitive remote URL')
        fetched = true
      }
      return null
    })
    render(<ChatPane {...opts} agent="gemini" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Switch branch · main' }))
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('chat_branches', { cwd: '/demo' }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'fresh' } })
    expect(fetched).toBe(false)
    const refresh = screen.getByRole('button', { name: 'Refresh remote branches' })
    fireEvent.click(refresh)
    expect(await screen.findByText('origin/fresh')).toBeTruthy()
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('fresh')
    expect(invoke).toHaveBeenCalledWith('chat_fetch_branches', { cwd: '/demo' })
    fireEvent.click(refresh)
    expect(await screen.findByText(/Could not refresh all remotes/)).toBeTruthy()
    expect(screen.getByText('origin/fresh')).toBeTruthy()
    expect(screen.queryByText(/sensitive remote URL/)).toBeNull()
    expect(invoke.mock.calls.some(([cmd]) => cmd === 'chat_switch_branch')).toBe(false)
  } finally {
    vi.unstubAllGlobals()
  }
})
