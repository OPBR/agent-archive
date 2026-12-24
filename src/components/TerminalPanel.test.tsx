// @vitest-environment jsdom
import { act } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TerminalPanel } from './TerminalPanel'
import { createT } from '../lib/i18n'
import type { TerminalSessionState } from '../lib/terminal'

interface FakeTerm {
  rows: number
  cols: number
  options: Record<string, unknown>
  written: unknown[]
  pasted: string[]
  focused: boolean
  keyHandler?: (event: KeyboardEvent) => boolean
  loadAddon(): void
  open(): void
  onData(cb: (data: string) => void): { dispose(): void }
  attachCustomKeyEventHandler(cb: (event: KeyboardEvent) => boolean): void
  hasSelection(): boolean
  getSelection(): string
  paste(data: string): void
  write(data: unknown): void
  focus(): void
  dispose(): void
}

interface FakeObserver {
  cb: () => void
  observe(): void
  disconnect(): void
}

const mocks = vi.hoisted(() => ({
  terminalAttach: vi.fn<(id: string) => Promise<number[]>>(),
  terminalWrite: vi.fn<(id: string, data: string) => Promise<void>>(),
  terminalResize: vi.fn<(id: string, rows: number, cols: number) => Promise<void>>(),
  listen: vi.fn<(event: string, handler: (event: { payload: unknown }) => void) => Promise<() => void>>(),
  terms: [] as FakeTerm[],
  observers: [] as FakeObserver[],
}))

vi.mock('@tauri-apps/api/event', () => ({ listen: mocks.listen }))

vi.mock('../lib/backend', () => ({
  terminalAttach: mocks.terminalAttach,
  terminalWrite: mocks.terminalWrite,
  terminalResize: mocks.terminalResize,
}))

vi.mock('@xterm/xterm', () => ({
  Terminal: class implements FakeTerm {
    rows = 24
    cols = 80
    options: Record<string, unknown> = {}
    written: unknown[] = []
    pasted: string[] = []
    focused = false
    keyHandler?: (event: KeyboardEvent) => boolean

    constructor(options: Record<string, unknown>) {
      this.options = options
      mocks.terms.push(this)
    }
    loadAddon() {}
    open() {}
    onData() {
      return { dispose() {} }
    }
    attachCustomKeyEventHandler(cb: (event: KeyboardEvent) => boolean) {
      this.keyHandler = cb
    }
    hasSelection() {
      return false
    }
    getSelection() {
      return ''
    }
    paste(data: string) {
      this.pasted.push(data)
    }
    write(data: unknown) {
      this.written.push(data)
    }
    focus() {
      this.focused = true
    }
    dispose() {}
  },
}))

vi.mock('@xterm/addon-fit', () => ({
  FitAddon: class {
    fit() {}
  },
}))

class FakeResizeObserver implements FakeObserver {
  cb: () => void
  constructor(cb: () => void) {
    this.cb = cb
    mocks.observers.push(this)
  }
  observe() {}
  disconnect() {}
}

function makeSession(): TerminalSessionState {
  return {
    id: 'term-1',
    sessionKey: '/logs/claude-auth.jsonl',
    agent: 'claude-code',
    title: 'Refactor auth',
    spec: {
      tool: 'claude',
      args: ['--resume', 'claude-auth'],
      cwd: '/work/shop-api',
      command: "cd '/work/shop-api' && claude '--resume' 'claude-auth'",
    },
    status: 'running',
    minimized: false,
    maximized: false,
  }
}

function keyEvent(
  key: string,
  modifiers: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean } = {},
) {
  return {
    type: 'keydown',
    key,
    ctrlKey: modifiers.ctrlKey ?? false,
    metaKey: modifiers.metaKey ?? false,
    altKey: modifiers.altKey ?? false,
    shiftKey: modifiers.shiftKey ?? false,
    preventDefault: vi.fn<() => void>(),
  } as unknown as KeyboardEvent
}

function installClipboard(text = '') {
  const readText = vi.fn<() => Promise<string>>().mockResolvedValue(text)
  const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    value: { readText, writeText },
    configurable: true,
  })
  return { readText, writeText }
}

function renderPanel(session: TerminalSessionState = makeSession()) {
  const onHeightChange = vi.fn<(height: number) => void>()
  render(
    <TerminalPanel
      t={createT('en')}
      session={session}
      theme="light"
      height={320}
      onHeightChange={onHeightChange}
      onMinimize={vi.fn<() => void>()}
      onMaximize={vi.fn<() => void>()}
      onStop={vi.fn<() => void>()}
      onRestart={vi.fn<() => void>()}
      onClose={vi.fn<() => void>()}
      onCopyCommand={vi.fn<() => void>()}
      onOpenExternal={vi.fn<() => void>()}
    />,
  )
  return { onHeightChange }
}

beforeEach(() => {
  localStorage.clear()
  mocks.terms.length = 0
  mocks.observers.length = 0
  mocks.terminalAttach.mockResolvedValue([])
  mocks.terminalWrite.mockResolvedValue(undefined)
  mocks.terminalResize.mockResolvedValue(undefined)
  mocks.listen.mockResolvedValue(() => {})
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 800 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 300 })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
  Reflect.deleteProperty(navigator, 'clipboard')
})

describe('TerminalPanel', () => {
  it('uses a readable default font size and debounces PTY resizes', async () => {
    renderPanel()
    const term = mocks.terms[0]!
    await waitFor(() => expect(mocks.terminalResize).toHaveBeenCalledTimes(1))
    expect(term.options.fontSize).toBe(14)
    expect(mocks.terminalResize).toHaveBeenLastCalledWith('term-1', 24, 80)

    term.rows = 50
    term.cols = 150
    const observer = mocks.observers[0]!
    act(() => {
      observer.cb()
      observer.cb()
      observer.cb()
    })
    await waitFor(() => expect(mocks.terminalResize).toHaveBeenCalledTimes(2))
    expect(mocks.terminalResize).toHaveBeenLastCalledWith('term-1', 50, 150)
  })

  it('does not resize the PTY while dragging and commits once on pointer up', async () => {
    const { onHeightChange } = renderPanel()
    const term = mocks.terms[0]!
    await waitFor(() => expect(mocks.terminalResize).toHaveBeenCalledTimes(1))

    term.rows = 60
    term.cols = 150
    const handle = screen.getByRole('separator')
    fireEvent.pointerDown(handle, { clientY: 300 })
    act(() => {
      mocks.observers[0]!.cb()
    })
    fireEvent.pointerMove(window, { clientY: 260 })
    expect(onHeightChange).toHaveBeenCalledWith(360)
    expect(mocks.terminalResize).toHaveBeenCalledTimes(1)

    fireEvent.pointerUp(window)
    await waitFor(() => expect(mocks.terminalResize).toHaveBeenCalledTimes(2))
    expect(mocks.terminalResize).toHaveBeenLastCalledWith('term-1', 60, 150)
  })

  it('zooms the terminal font with the keyboard and remembers it', async () => {
    renderPanel()
    const term = mocks.terms[0]!
    await waitFor(() => expect(mocks.terminalResize).toHaveBeenCalledTimes(1))
    const handler = term.keyHandler!
    expect(
      handler({
        type: 'keydown',
        key: '=',
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        preventDefault: vi.fn<() => void>(),
      } as unknown as KeyboardEvent),
    ).toBe(false)
    await waitFor(() => expect(term.options.fontSize).toBe(15))
    expect(localStorage.getItem('aa.terminalFontSize')).toBe('15')
  })

  it('pastes clipboard text through xterm bracketed paste', async () => {
    installClipboard('hello\nworld')
    renderPanel()
    const term = mocks.terms[0]!
    await waitFor(() => expect(mocks.terminalResize).toHaveBeenCalledTimes(1))

    act(() => {
      term.keyHandler!(keyEvent('v', { ctrlKey: true }))
    })
    await waitFor(() => expect(term.pasted).toEqual(['hello\nworld']))
  })

  it('forwards clipboard images to the agent on non-Windows', async () => {
    installClipboard()
    renderPanel()
    const term = mocks.terms[0]!
    await waitFor(() => expect(mocks.terminalResize).toHaveBeenCalledTimes(1))

    act(() => {
      term.keyHandler!(keyEvent('v', { ctrlKey: true }))
    })
    await waitFor(() => expect(mocks.terminalWrite).toHaveBeenCalledWith('term-1', '\x16'))
    expect(term.pasted).toEqual([])
  })

  it('uses Alt+V for image paste when Claude runs on Windows', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      configurable: true,
    })
    installClipboard()
    renderPanel()
    const term = mocks.terms[0]!
    await waitFor(() => expect(mocks.terminalResize).toHaveBeenCalledTimes(1))

    act(() => {
      term.keyHandler!(keyEvent('v', { ctrlKey: true }))
    })
    await waitFor(() => expect(mocks.terminalWrite).toHaveBeenCalledWith('term-1', '\x1bv'))
  })
})
