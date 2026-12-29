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
  expect(screen.getByText('Answer')).toBeTruthy()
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
