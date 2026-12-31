// @vitest-environment jsdom
import { act } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { APP_VERSION } from './lib/version'
import type { AgentMessage, AgentSession, ParseResult, SourceFile } from './lib/types'
import type { InstallOutcome, UpdateProgress, UpdateSummary } from './lib/updater'
import type { CacheSnapshot } from './lib/cache'
import type {
  LocalTools,
  MessageHit,
  SnapshotBatchResult,
  SnapshotSettings,
  SnapshotStats,
  TerminalInfo,
  TerminalLaunchRequest,
} from './lib/backend'
import type { TerminalExitPayload } from './lib/terminal'

const mocks = vi.hoisted(() => ({
  rewindTimes: vi.fn<() => Promise<[string, string, string][]>>(),
  isDesktop: vi.fn<() => boolean>(),
  isWindowsDesktop: vi.fn<() => boolean>(),
  checkForUpdate: vi.fn<() => Promise<UpdateSummary | null>>(),
  installUpdate: vi.fn<(expected: string, onProgress: (progress: UpdateProgress) => void) => Promise<InstallOutcome>>(),
  setTrayLocale: vi.fn<(lang: string) => Promise<void>>(),
  dialogOpen: vi.fn<(options: Record<string, unknown>) => Promise<string | null>>(),
  writeExport: vi.fn<(dir: string, filename: string, content: string) => Promise<string>>(),
  openInTerminal: vi.fn<(cwd: string, command: string) => Promise<void>>(),
  detectMcpClients: vi.fn<() => Promise<string[]>>(),
  detectLocalTools: vi.fn<() => Promise<LocalTools>>(),
  listProjectFiles: vi.fn<(cwd: string) => Promise<string[]>>(),
  mcpPrepareCli: vi.fn<() => Promise<string>>(),
  mcpConnectClient: vi.fn<(clientId: string) => Promise<unknown>>(),
  mcpDisconnectClient: vi.fn<(clientId: string) => Promise<unknown>>(),
  mcpConnectionState: vi.fn<(clientId: string) => Promise<boolean>>(),
  mcpReadClientConfig: vi.fn<(clientId: string) => Promise<unknown>>(),
  mcpWriteClientConfig: vi.fn<(clientId: string, content: string) => Promise<unknown>>(),
  listLogFiles: vi.fn<() => Promise<SourceFile[]>>(),
  readLogFile: vi.fn<(path: string, allowSnapshot?: boolean) => Promise<string>>(),
  loadCacheSnapshot: vi.fn<() => Promise<CacheSnapshot>>(),
  cacheSessions: vi.fn<(writes: unknown[]) => Promise<number>>(),
  pruneCache: vi.fn<(keepSourceKeys: string[]) => Promise<number>>(),
  searchMessages: vi.fn<(query: string, limit?: number) => Promise<MessageHit[]>>(),
  snapshotGetSettings: vi.fn<() => Promise<SnapshotSettings>>(),
  snapshotSetSettings: vi.fn<(settings: SnapshotSettings) => Promise<SnapshotSettings>>(),
  snapshotStats: vi.fn<() => Promise<SnapshotStats>>(),
  terminalStart: vi.fn<(request: TerminalLaunchRequest) => Promise<TerminalInfo>>(),
  terminalAttach: vi.fn<(id: string) => Promise<number[]>>(),
  terminalWrite: vi.fn<(id: string, data: string) => Promise<void>>(),
  terminalResize: vi.fn<(id: string, rows: number, cols: number) => Promise<void>>(),
  terminalStop: vi.fn<(id: string) => Promise<void>>(),
  listen: vi.fn<(event: string, handler: (event: { payload: unknown }) => void) => Promise<() => void>>(),
  listSnapshotKeys: vi.fn<() => Promise<string[]>>(),
  saveSnapshots: vi.fn<(inputs: unknown[], enforceLimit: boolean) => Promise<SnapshotBatchResult>>(),
  deleteSnapshot: vi.fn<(sourceKey: string) => Promise<SnapshotStats>>(),
  clearSnapshots: vi.fn<() => Promise<SnapshotStats>>(),
  parse: vi.fn<(task: unknown) => Promise<ParseResult>>(),
  dispose: vi.fn<() => void>(),
  openExternalHref: vi.fn<(href: string) => Promise<void>>(),
  minimize: vi.fn<() => Promise<void>>(),
  toggleMaximize: vi.fn<() => Promise<void>>(),
  startDragging: vi.fn<() => Promise<void>>(),
  close: vi.fn<() => Promise<void>>(),
  isMaximized: vi.fn<() => Promise<boolean>>(),
  onResized: vi.fn<(cb: () => void) => Promise<() => void>>(),
}))

// The annual report artwork uses a real browser canvas at module load.
vi.mock('./components/rewindArt', () => ({ art: {} }))

vi.mock('./lib/backend', () => ({
  rewindTimes: mocks.rewindTimes,
  listLogFiles: mocks.listLogFiles,
  readLogFile: mocks.readLogFile,
  loadCacheSnapshot: mocks.loadCacheSnapshot,
  cacheSessions: mocks.cacheSessions,
  pruneCache: mocks.pruneCache,
  searchMessages: mocks.searchMessages,
  snapshotGetSettings: mocks.snapshotGetSettings,
  snapshotSetSettings: mocks.snapshotSetSettings,
  snapshotStats: mocks.snapshotStats,
  terminalStart: mocks.terminalStart,
  terminalAttach: mocks.terminalAttach,
  terminalWrite: mocks.terminalWrite,
  terminalResize: mocks.terminalResize,
  terminalStop: mocks.terminalStop,
  listSnapshotKeys: mocks.listSnapshotKeys,
  saveSnapshots: mocks.saveSnapshots,
  deleteSnapshot: mocks.deleteSnapshot,
  clearSnapshots: mocks.clearSnapshots,
  writeExport: mocks.writeExport,
  openInTerminal: mocks.openInTerminal,
  detectMcpClients: mocks.detectMcpClients,
  detectLocalTools: mocks.detectLocalTools,
  listProjectFiles: mocks.listProjectFiles,
  mcpPrepareCli: mocks.mcpPrepareCli,
  mcpConnectClient: mocks.mcpConnectClient,
  mcpDisconnectClient: mocks.mcpDisconnectClient,
  mcpConnectionState: mocks.mcpConnectionState,
  mcpReadClientConfig: mocks.mcpReadClientConfig,
  mcpWriteClientConfig: mocks.mcpWriteClientConfig,
}))

vi.mock('@tauri-apps/api/event', () => ({ listen: mocks.listen }))

vi.mock('@xterm/xterm', () => ({
  Terminal: class {
    rows = 24
    cols = 80
    options: Record<string, unknown> = {}
    loadAddon() {}
    open() {}
    onData() {
      return { dispose() {} }
    }
    attachCustomKeyEventHandler() {}
    hasSelection() {
      return false
    }
    getSelection() {
      return ''
    }
    paste() {}
    write() {}
    focus() {}
    dispose() {}
  },
}))

vi.mock('@xterm/addon-fit', () => ({
  FitAddon: class {
    fit() {}
  },
}))

vi.mock('./lib/parsePool', () => ({
  createParsePool: () => ({ parse: mocks.parse, dispose: mocks.dispose, threaded: false }),
}))

vi.mock('./lib/updater', () => ({
  isDesktop: mocks.isDesktop,
  checkForUpdate: mocks.checkForUpdate,
  installUpdate: mocks.installUpdate,
}))

vi.mock('./lib/tray', () => ({ setTrayLocale: mocks.setTrayLocale }))

vi.mock('./lib/window', () => ({ isWindowsDesktop: mocks.isWindowsDesktop }))

vi.mock('./lib/open', () => ({
  isExternalHref: (href: string) => /^(https?:|mailto:|tel:)/i.test(href.trim()),
  openExternalHref: mocks.openExternalHref,
}))

vi.mock('@tauri-apps/plugin-dialog', () => ({ open: mocks.dialogOpen }))

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    minimize: mocks.minimize,
    toggleMaximize: mocks.toggleMaximize,
    startDragging: mocks.startDragging,
    close: mocks.close,
    isMaximized: mocks.isMaximized,
    onResized: mocks.onResized,
  }),
}))

const V1: UpdateSummary = {
  version: '9.9.9',
  date: '2026-01-02T00:00:00Z',
  body: 'Important fixes and improvements.',
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function makeSession(id = 'real-1', count = 4, title = 'Real session title'): AgentSession {
  const messages: AgentMessage[] = Array.from({ length: count }, (_, index) => ({
    id: `${id}-m${index + 1}`,
    role: index % 2 === 0 ? 'user' : 'assistant',
    text: `Message ${index + 1}`,
    codeBlocks: [],
  }))
  return {
    id,
    agent: 'codex',
    title,
    project: 'real-project',
    cwd: '/work/real-project',
    startedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    messageCount: count,
    userMessageCount: Math.ceil(count / 2),
    filePath: `/logs/${id}.jsonl`,
    messages,
  }
}

function mockParseSession(session: AgentSession) {
  mocks.parse.mockResolvedValue({ session, warnings: [], skippedLines: 0 })
}

function setupRealFile(session: AgentSession) {
  mocks.listLogFiles.mockResolvedValue([{ agent: session.agent, path: session.filePath, stamp: 'f:1:2' }])
  mocks.loadCacheSnapshot.mockResolvedValue({ summaries: [], sources: [] })
  mocks.readLogFile.mockResolvedValue('raw log text')
  mockParseSession(session)
}

function setupRealFiles(sessions: AgentSession[]) {
  mocks.listLogFiles.mockResolvedValue(
    sessions.map((session, index) => ({
      agent: session.agent,
      path: session.filePath,
      stamp: `f:${index + 1}:2`,
    })),
  )
  mocks.loadCacheSnapshot.mockResolvedValue({ summaries: [], sources: [] })
  mocks.readLogFile.mockImplementation(async (path: string) => path)
  mocks.parse.mockImplementation(async (task: unknown) => {
    const filePath = (task as { filePath?: string }).filePath
    const session = sessions.find((candidate) => candidate.filePath === filePath) ?? null
    return { session, warnings: [], skippedLines: 0 }
  })
}

function makeFixtureSession(
  id: string,
  agent: AgentSession['agent'],
  title: string,
  project: string,
  updatedAt: string,
): AgentSession {
  return {
    ...makeSession(id, 2, title),
    agent,
    project,
    cwd: `/work/${project}`,
    startedAt: updatedAt,
    updatedAt,
    filePath: `/logs/${id}.jsonl`,
  }
}

function makeFixtureSessions(): AgentSession[] {
  const claude = makeFixtureSession(
    'claude-auth',
    'claude-code',
    'Refactor auth middleware to use httpOnly cookies',
    'shop-api',
    '2026-12-08T10:41:00.000Z',
  )
  claude.messages = [
    { id: 'claude-auth-m1', role: 'user', text: 'Move the JWT into httpOnly cookies.', codeBlocks: [] },
    { id: 'claude-auth-m2', role: 'assistant', text: 'Updated the login handler.', codeBlocks: [] },
    {
      id: 'claude-auth-m3',
      role: 'tool',
      text: '',
      toolName: 'Read',
      toolInput: '{"file_path":"src/auth/login.ts"}',
      codeBlocks: [],
    },
  ]
  claude.messageCount = 3
  claude.userMessageCount = 1
  return [
    claude,
    makeFixtureSession(
      'codex-429',
      'codex',
      'Fix 429s from the payment API under load',
      'shop-api',
      '2026-12-07T15:20:00.000Z',
    ),
    makeFixtureSession(
      'cursor-pricing',
      'grok-build',
      'Build the pricing page for the new checkout flow',
      'shop-web',
      '2026-12-06T12:00:00.000Z',
    ),
    makeFixtureSession('antigravity-docs', 'antigravity', 'Generate API docs', 'docs', '2026-12-05T09:00:00.000Z'),
  ]
}

async function renderApp() {
  const utils = render(<App />)
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
  return utils
}

async function renderDesktop(initial: UpdateSummary | null = null) {
  mocks.isDesktop.mockReturnValue(true)
  mocks.checkForUpdate.mockResolvedValue(initial)
  const utils = await renderApp()
  await waitFor(() => expect(mocks.checkForUpdate).toHaveBeenCalledTimes(1))
  await waitFor(() => expect(mocks.listLogFiles).toHaveBeenCalled())
  return utils
}

async function renderDesktopWithSessions(sessions: AgentSession[]) {
  setupRealFiles(sessions)
  const utils = await renderDesktop(null)
  await waitFor(() => expect(document.querySelectorAll('.session-item').length).toBe(sessions.length))
  await waitFor(() =>
    expect((screen.getByRole('button', { name: 'Export this session' }) as HTMLButtonElement).disabled).toBe(false),
  )
  return utils
}

beforeEach(() => mockDialogs())

function openSettings() {
  const name = document.documentElement.lang.startsWith('zh') ? '设置' : 'Settings'
  fireEvent.click(screen.getByRole('button', { name }))
  return within(screen.getByRole('dialog', { name }))
}
function chooseSetting(name: string) {
  fireEvent.click(openSettings().getByRole('button', { name }))
}

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  localStorage.setItem('aa.lang', 'en')
  localStorage.setItem('aa.theme', 'light')
  // Most tests exercise the existing-profile workflow after onboarding.
  localStorage.setItem('aa.guideSeen', 'true')
  document.documentElement.lang = 'en'
  document.documentElement.dataset.theme = 'light'

  mocks.isDesktop.mockReturnValue(false)
  mocks.isWindowsDesktop.mockReturnValue(false)
  mocks.detectLocalTools.mockResolvedValue({
    agents: ['claude-code', 'codex', 'gemini', 'opencode', 'kimi', 'copilot', 'grok-build'],
    shells: ['bash', 'zsh', 'pwsh'],
    home: '/home/test',
  })
  mocks.listProjectFiles.mockResolvedValue([])
  mocks.checkForUpdate.mockResolvedValue(null)
  mocks.installUpdate.mockResolvedValue({ kind: 'installing' } satisfies InstallOutcome)
  mocks.setTrayLocale.mockResolvedValue(undefined)
  mocks.dialogOpen.mockResolvedValue(null)
  mocks.writeExport.mockImplementation(async (dir: string, filename: string) => `${dir}\\${filename}`)
  mocks.listLogFiles.mockResolvedValue([])
  mocks.loadCacheSnapshot.mockResolvedValue({ summaries: [], sources: [] })
  mocks.readLogFile.mockResolvedValue('')
  mocks.cacheSessions.mockResolvedValue(0)
  mocks.pruneCache.mockResolvedValue(0)
  mocks.searchMessages.mockResolvedValue([])
  mocks.snapshotGetSettings.mockResolvedValue({ autoEnabled: false, maxBytes: 2 * 1024 * 1024 * 1024 })
  mocks.snapshotSetSettings.mockImplementation(async (settings: SnapshotSettings) => settings)
  mocks.snapshotStats.mockResolvedValue({ count: 0, sourceBytes: 0, storedBytes: 0, updatedAt: null })
  mocks.terminalStart.mockResolvedValue({ id: 'term-1', pid: 123 })
  mocks.terminalAttach.mockResolvedValue([])
  mocks.terminalWrite.mockResolvedValue(undefined)
  mocks.terminalResize.mockResolvedValue(undefined)
  mocks.terminalStop.mockResolvedValue(undefined)
  mocks.listen.mockResolvedValue(() => {})
  mocks.listSnapshotKeys.mockResolvedValue([])
  mocks.rewindTimes.mockResolvedValue([])
  mocks.saveSnapshots.mockResolvedValue({
    savedKeys: [],
    skipped: 0,
    pausedByLimit: false,
    storedBytes: 0,
    maxBytes: 2 * 1024 * 1024 * 1024,
  })
  mocks.deleteSnapshot.mockResolvedValue({ count: 0, sourceBytes: 0, storedBytes: 0, updatedAt: null })
  mocks.clearSnapshots.mockResolvedValue({ count: 0, sourceBytes: 0, storedBytes: 0, updatedAt: null })
  mocks.parse.mockResolvedValue({ session: null, warnings: [], skippedLines: 0 })
  mocks.openExternalHref.mockResolvedValue(undefined)
  mocks.isMaximized.mockResolvedValue(false)
  mocks.onResized.mockResolvedValue(() => {})
  mocks.minimize.mockResolvedValue(undefined)
  mocks.toggleMaximize.mockResolvedValue(undefined)
  mocks.startDragging.mockResolvedValue(undefined)
  mocks.close.mockResolvedValue(undefined)

  URL.createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:mock')
  URL.revokeObjectURL = vi.fn<(url: string) => void>()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  Element.prototype.scrollIntoView = vi.fn<() => void>()
  if (typeof CSS === 'undefined') {
    vi.stubGlobal('CSS', { escape: (value: string) => value })
  } else {
    CSS.escape = (value: string) => value
  }
})

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(navigator, 'clipboard')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('opens the first-run guide, skips it, and lets a returning user reopen a topic', async () => {
  localStorage.removeItem('aa.guideSeen')
  const first = await renderDesktop()
  const guide = screen.getByRole('dialog', { name: 'User guide' })
  expect(within(guide).getByText(/No sessions found/)).toBeTruthy()
  fireEvent.click(within(guide).getByText('Skip guide'))
  expect(localStorage.getItem('aa.guideSeen')).toBe('true')
  first.unmount()
  await renderApp()
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'User guide' }))
  const reopened = within(screen.getByRole('dialog', { name: 'User guide' }))
  fireEvent.click(reopened.getByRole('button', { name: 'Insights' }))
  expect(reopened.getByText('From a trend to a conversation')).toBeTruthy()
})

describe('App in browser demo mode', () => {
  it('shows an empty state without sample data and disables desktop-only actions', async () => {
    await renderApp()
    expect(screen.getByText('Your agent history, in one place.')).toBeTruthy()
    expect(screen.getByText(/Web demo: browsers cannot read/)).toBeTruthy()
    expect(screen.getByText('No sessions yet.')).toBeTruthy()
    expect(screen.queryByText('Refactor auth middleware to use httpOnly cookies')).toBeNull()
    expect(screen.queryByText(/Load sample data|Back to real data/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Check for updates' })).toBeNull()
    const settings = openSettings()
    expect(settings.getByText(`v${APP_VERSION}`)).toBeTruthy()
    const updateButton = screen.getByRole('button', { name: 'Check for updates' })
    expect((updateButton as HTMLButtonElement).disabled).toBe(true)
    expect(updateButton.getAttribute('title')).toBe('Updates are available in the desktop app.')
    expect((screen.getByRole('button', { name: 'Scan my machine' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Export all (.md)' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Export this session' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: 'Minimize' })).toBeNull()
    expect(mocks.checkForUpdate).not.toHaveBeenCalled()
    expect(mocks.listLogFiles).not.toHaveBeenCalled()
    expect(mocks.setTrayLocale).toHaveBeenCalledWith('en')
  })

  it('reports no matches and clears search with Escape', async () => {
    await renderApp()
    const search = screen.getByRole('textbox', { name: 'Search sessions' })
    fireEvent.change(search, { target: { value: 'httpOnly cookies' } })
    expect(screen.getByText(/for “httpOnly cookies”/)).toBeTruthy()
    expect(screen.getByText(/No matches/)).toBeTruthy()
    fireEvent.keyDown(search, { key: 'Escape' })
    expect((search as HTMLInputElement).value).toBe('httpOnly cookies')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect((search as HTMLInputElement).value).toBe('')
  })

  it('toggles include-tools, language and theme controls', async () => {
    await renderApp()
    const tools = screen.getByRole('checkbox', { name: 'Include tool calls in export' }) as HTMLInputElement
    expect(tools.checked).toBe(false)
    fireEvent.click(tools)
    expect(tools.checked).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Dark' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem('aa.theme')).toBe('dark')
    expect(screen.getByRole('button', { name: 'Light' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Switch language' }))
    expect(screen.getByText('导出全部 (.md)')).toBeTruthy()
    expect(screen.getByRole('button', { name: '切换语言' })).toBeTruthy()
    expect(mocks.setTrayLocale).toHaveBeenLastCalledWith('zh')
    expect(document.documentElement.lang).toBe('zh-CN')
  })

  it('supports keyboard shortcuts for search focus in the browser demo', async () => {
    await renderApp()
    const search = screen.getByRole('textbox', { name: 'Search sessions' })
    fireEvent.keyDown(window, { key: '/' })
    expect(document.activeElement).toBe(search)
    fireEvent.change(search, { target: { value: 'anything' } })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect((search as HTMLInputElement).value).toBe('')
    expect(mocks.writeExport).not.toHaveBeenCalled()
  })
})

describe('custom Windows title bar', () => {
  it('minimizes, toggles maximize, restores and closes via window APIs', async () => {
    let resize: (() => void) | undefined
    mocks.isMaximized.mockResolvedValue(false)
    mocks.onResized.mockImplementation(async (cb: () => void) => {
      resize = cb
      return () => {}
    })
    mocks.isWindowsDesktop.mockReturnValue(true)
    await renderDesktop(null)

    const minimize = screen.getByRole('button', { name: 'Minimize' })
    const maximize = screen.getByRole('button', { name: 'Maximize' })
    const close = screen.getByRole('button', { name: 'Close to tray' })
    const header = minimize.closest('header')!
    const brand = screen.getByText('Agent Archive', { selector: '.titlebar-brand span' })

    fireEvent.mouseDown(header, { button: 0, detail: 1 })
    expect(mocks.startDragging).toHaveBeenCalledTimes(1)
    fireEvent.mouseDown(brand, { button: 0, detail: 1 })
    expect(mocks.startDragging).toHaveBeenCalledTimes(2)
    fireEvent.mouseDown(minimize, { button: 0, detail: 1 })
    expect(mocks.startDragging).toHaveBeenCalledTimes(2)
    fireEvent.mouseDown(header, { button: 2, detail: 1 })
    expect(mocks.startDragging).toHaveBeenCalledTimes(2)
    fireEvent.mouseDown(header, { button: 0, detail: 2 })
    expect(mocks.toggleMaximize).toHaveBeenCalledTimes(1)
    expect(mocks.startDragging).toHaveBeenCalledTimes(2)
    mocks.toggleMaximize.mockClear()

    fireEvent.click(minimize)
    expect(mocks.minimize).toHaveBeenCalledTimes(1)
    fireEvent.click(maximize)
    expect(mocks.toggleMaximize).toHaveBeenCalledTimes(1)
    fireEvent.click(close)
    expect(mocks.close).toHaveBeenCalledTimes(1)

    await waitFor(() => expect(mocks.onResized).toHaveBeenCalled())
    mocks.isMaximized.mockResolvedValue(true)
    await act(async () => {
      resize?.()
      await Promise.resolve()
    })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Restore' })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
    expect(mocks.toggleMaximize).toHaveBeenCalledTimes(2)
  })

  it('translates title bar labels and stays hidden on non-Windows', async () => {
    mocks.isWindowsDesktop.mockReturnValue(true)
    await renderDesktop(null)
    fireEvent.click(screen.getByRole('button', { name: 'Switch language' }))
    expect(screen.getByRole('button', { name: '最小化' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '最大化' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '关闭到托盘' })).toBeTruthy()
  })

  it('is not rendered for macOS/Linux desktop builds', async () => {
    mocks.isWindowsDesktop.mockReturnValue(false)
    await renderDesktop(null)
    expect(screen.queryByRole('button', { name: 'Minimize' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Close to tray' })).toBeNull()
  })
})

describe('desktop export', () => {
  it('writes the selected session to the chosen folder and reports success', async () => {
    const dir = 'D:\\exports'
    mocks.dialogOpen.mockResolvedValue(dir)
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])
    fireEvent.click(screen.getByRole('button', { name: 'Export this session' }))

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain(`Exported `))
    expect(mocks.dialogOpen).toHaveBeenCalledWith({
      directory: true,
      multiple: false,
      title: 'Choose an export folder',
    })
    expect(mocks.writeExport).toHaveBeenCalledTimes(1)
    const [calledDir, filename, markdown] = mocks.writeExport.mock.calls[0] as [string, string, string]
    expect(calledDir).toBe(dir)
    expect(filename).toMatch(/^2026-12-08-claude-code-.*\.md$/)
    expect(markdown).toContain('# Refactor auth middleware to use httpOnly cookies')
    expect(markdown).not.toContain('🔧 Tool:')
    expect(screen.getByRole('status').textContent).toBe(`Exported ${filename} to ${dir}`)

    const tools = screen.getByRole('checkbox', { name: 'Include tool calls in export' })
    fireEvent.click(tools)
    fireEvent.click(screen.getByRole('button', { name: 'Export this session' }))
    await waitFor(() => expect(mocks.writeExport).toHaveBeenCalledTimes(2))
    expect((mocks.writeExport.mock.calls[1] as [string, string, string])[2]).toContain('🔧 Tool:')
  })

  it('does not write anything when the folder picker is cancelled and blocks double exports', async () => {
    const picker = deferred<string | null>()
    mocks.dialogOpen.mockReturnValue(picker.promise)
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])

    const one = screen.getByRole('button', { name: 'Export this session' }) as HTMLButtonElement
    const all = screen.getByRole('button', { name: 'Export all (.md)' }) as HTMLButtonElement
    fireEvent.click(one)
    await waitFor(() => expect(mocks.dialogOpen).toHaveBeenCalledTimes(1))
    expect(one.disabled).toBe(true)
    expect(all.disabled).toBe(true)

    await act(async () => {
      picker.resolve(null)
      await Promise.resolve()
    })
    expect(mocks.writeExport).not.toHaveBeenCalled()
    expect(screen.queryByText(/Export failed/)).toBeNull()
    expect(screen.queryByText(/Exported /)).toBeNull()
    expect(one.disabled).toBe(false)
    expect(all.disabled).toBe(false)
  })

  it('surfaces write failures for one session', async () => {
    mocks.dialogOpen.mockResolvedValue('D:\\exports')
    mocks.writeExport.mockRejectedValue(new Error('disk full'))
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])
    fireEvent.click(screen.getByRole('button', { name: 'Export this session' }))
    await waitFor(() => expect(screen.getByText('Export failed: disk full')).toBeTruthy())
  })

  it('exports all sessions and index.md into the folder', async () => {
    const dir = 'D:\\exports'
    mocks.dialogOpen.mockResolvedValue(dir)
    await renderDesktopWithSessions(makeFixtureSessions())
    fireEvent.click(screen.getByRole('button', { name: 'Export all (.md)' }))

    await waitFor(() => expect(mocks.writeExport).toHaveBeenCalledTimes(5))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('index.md'))
    expect(mocks.dialogOpen).toHaveBeenCalledWith({
      directory: true,
      multiple: false,
      title: 'Choose an export folder',
    })
    const calls = mocks.writeExport.mock.calls as [string, string, string][]
    expect(calls[0][0]).toBe(dir)
    expect(calls[0][1]).toBe('index.md')
    expect(calls[0][2]).toContain('# Agent Archive — Index')
    const files = new Set(calls.slice(1).map((call) => call[1]))
    expect(files.size).toBe(4)
    expect(screen.getByRole('status').textContent).toBe(`Exported 4 sessions and index.md to ${dir}`)
  })

  it('exports every session even when an agent filter is active', async () => {
    const dir = 'D:\\exports'
    mocks.dialogOpen.mockResolvedValue(dir)
    await renderDesktopWithSessions(makeFixtureSessions())
    const group = screen.getByRole('group', { name: 'Filter by agent' })
    fireEvent.click(within(group).getByRole('button', { name: /^Codex$/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Export all (.md)' }))

    await waitFor(() => expect(mocks.writeExport).toHaveBeenCalledTimes(5))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('index.md'))
    const files = new Set((mocks.writeExport.mock.calls as [string, string, string][]).slice(1).map((call) => call[1]))
    expect(files.size).toBe(4)
    expect(screen.getByRole('status').textContent).toBe(`Exported 4 sessions and index.md to ${dir}`)
  })

  it('dismisses the export success notice', async () => {
    mocks.dialogOpen.mockResolvedValue('D:\\exports')
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])
    fireEvent.click(screen.getByRole('button', { name: 'Export this session' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Exported '))
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('stops before writing sessions when index.md fails', async () => {
    mocks.dialogOpen.mockResolvedValue('D:\\exports')
    mocks.writeExport.mockRejectedValue(new Error('read-only folder'))
    await renderDesktopWithSessions(makeFixtureSessions())
    fireEvent.click(screen.getByRole('button', { name: 'Export all (.md)' }))
    await waitFor(() => expect(screen.getByText('Export failed: read-only folder')).toBeTruthy())
    expect(mocks.writeExport).toHaveBeenCalledTimes(1)
    const [firstDir, firstName] = mocks.writeExport.mock.calls[0] as [string, string, string]
    expect(firstDir).toBe('D:\\exports')
    expect(firstName).toBe('index.md')
  })

  it('reports a failed session write and suppresses the success notice', async () => {
    mocks.dialogOpen.mockResolvedValue('D:\\exports')
    mocks.writeExport.mockImplementation(async (_dir: string, filename: string) => {
      if (filename !== 'index.md') throw new Error('disk full')
      return filename
    })
    await renderDesktopWithSessions(makeFixtureSessions())
    fireEvent.click(screen.getByRole('button', { name: 'Export all (.md)' }))
    await waitFor(() => expect(screen.getByText('Export failed: disk full')).toBeTruthy())
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Export all (.md)' }) as HTMLButtonElement).disabled).toBe(false),
    )
    expect(mocks.writeExport).toHaveBeenCalledTimes(5)
    expect(screen.queryByText(/Exported 4 sessions/)).toBeNull()
  })

  it('exports the selected session with the e shortcut', async () => {
    mocks.dialogOpen.mockResolvedValue('D:\\exports')
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])
    fireEvent.keyDown(window, { key: 'e' })
    await waitFor(() => expect(mocks.writeExport).toHaveBeenCalledTimes(1))
  })
})

describe('update checks, sidebar hint and dialog', () => {
  it('checks silently at launch and shows only a sidebar hint', async () => {
    await renderDesktop(V1)
    expect(mocks.checkForUpdate).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Settings' }).getAttribute('aria-description')).toBe('New version v9.9.9')
    const card = await openSettings().findByRole('status')
    expect(card.textContent).toContain('New version v9.9.9')
    expect(card.textContent).toContain(`v${APP_VERSION} → v9.9.9`)
    const updateButton = screen.getByRole('button', { name: 'Update' })
    fireEvent.click(updateButton)
    const dialog = screen.getByRole('dialog', { name: 'Agent Archive updates' })
    expect(within(dialog).getByText('Version 9.9.9 is available.')).toBeTruthy()
    expect(within(dialog).getByText('Current version')).toBeTruthy()
    expect(within(dialog).getByText('Latest version')).toBeTruthy()
    expect(within(dialog).getByText(`v${APP_VERSION}`)).toBeTruthy()
    expect(within(dialog).getByText('v9.9.9')).toBeTruthy()
    expect(within(dialog).getByText('Important fixes and improvements.')).toBeTruthy()
    expect(document.activeElement).toBe(dialog)
  })

  it('shows localized release notes and follows manual language changes', async () => {
    const localized: UpdateSummary = {
      version: '9.9.9',
      date: '2026-01-02T00:00:00Z',
      body: 'English fallback',
      notes: {
        en: '# English notes\n\n- English detail',
        zh: '# 中文更新说明\n\n- 中文细节',
      },
    }
    await renderDesktop(localized)
    await screen.findByText('New version v9.9.9')
    chooseSetting('Update')
    const dialog = screen.getByRole('dialog')

    expect(within(dialog).getByRole('heading', { name: 'English notes' })).toBeTruthy()
    expect(within(dialog).getByText('English detail')).toBeTruthy()
    expect(within(dialog).queryByText('中文细节')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Switch language' }))
    expect(within(dialog).getByRole('heading', { name: '中文更新说明' })).toBeTruthy()
    expect(within(dialog).getByText('中文细节')).toBeTruthy()
    expect(within(dialog).queryByText('English detail')).toBeNull()
    expect(within(dialog).getByText('更新说明')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '切换语言' }))
    expect(within(dialog).getByRole('heading', { name: 'English notes' })).toBeTruthy()
  })

  it('falls back to the manifest notes when localized notes are absent', async () => {
    await renderDesktop(V1)
    await screen.findByText('New version v9.9.9')
    fireEvent.click(screen.getByRole('button', { name: 'Switch language' }))
    chooseSetting('更新')
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Important fixes and improvements.')).toBeTruthy()
    expect(within(dialog).getByText('更新说明')).toBeTruthy()
  })

  it('stays quiet when the launch check fails and supports manual checks', async () => {
    mocks.isDesktop.mockReturnValue(true)
    mocks.checkForUpdate.mockRejectedValueOnce(new Error('offline'))
    await renderApp()
    await waitFor(() => expect(mocks.checkForUpdate).toHaveBeenCalledTimes(1))
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText(/New version/)).toBeNull()

    mocks.checkForUpdate.mockResolvedValueOnce(null)
    chooseSetting('Check for updates')
    const dialog = await screen.findByRole('dialog', { name: 'Agent Archive updates' })
    await waitFor(() => expect(within(dialog).getByText('You are running the latest version.')).toBeTruthy())
    expect(within(dialog).getAllByText(`v${APP_VERSION}`)).toHaveLength(2)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('drops a check result if the dialog is dismissed while checking', async () => {
    const pending = deferred<UpdateSummary | null>()
    mocks.checkForUpdate.mockResolvedValueOnce(null)
    await renderDesktop(null)
    mocks.checkForUpdate.mockReturnValueOnce(pending.promise)

    chooseSetting('Check for updates')
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Checking for updates…')).toBeTruthy()
    fireEvent.keyDown(window, { key: '/' })
    expect(document.activeElement).not.toBe(screen.getByRole('textbox', { name: 'Search sessions' }))

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close update dialog' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await act(async () => {
      pending.resolve(V1)
      await Promise.resolve()
    })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText(/New version/)).toBeNull()
  })

  it('closes with Later, the X button and Escape while keeping the sidebar hint', async () => {
    mocks.isDesktop.mockReturnValue(true)
    mocks.checkForUpdate.mockResolvedValueOnce(null).mockResolvedValueOnce(V1)
    await renderApp()
    await waitFor(() => expect(mocks.checkForUpdate).toHaveBeenCalledTimes(1))
    chooseSetting('Check for updates')
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getByText('Version 9.9.9 is available.')).toBeTruthy())

    fireEvent.click(within(dialog).getByRole('button', { name: 'Later' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('New version v9.9.9')).toBeTruthy()

    chooseSetting('Update')
    const reopened = screen.getByRole('dialog')
    fireEvent.click(within(reopened).getByRole('button', { name: 'Close update dialog' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close update dialog' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('New version v9.9.9')).toBeTruthy()

    chooseSetting('Update')
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('New version v9.9.9')).toBeTruthy()
  })

  it('shows manual check errors, keeps the hint, and retries successfully', async () => {
    await renderDesktop(V1)
    expect(await screen.findByText('New version v9.9.9')).toBeTruthy()
    mocks.checkForUpdate.mockRejectedValueOnce(new Error('network down'))
    chooseSetting('Check for updates')
    let dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getByText('Update failed: network down')).toBeTruthy())
    expect(within(dialog).getByText('v9.9.9')).toBeTruthy()

    mocks.checkForUpdate.mockResolvedValueOnce({ version: '9.9.10', body: 'Newer' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(within(dialog).getByText('Version 9.9.10 is available.')).toBeTruthy())
    expect(within(dialog).getByText('v9.9.10')).toBeTruthy()
    expect(screen.getByText('New version v9.9.10')).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Later' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('New version v9.9.10')).toBeTruthy()
  })

  it('keeps the hint when an error dialog is closed', async () => {
    await renderDesktop(V1)
    expect(await screen.findByText('New version v9.9.9')).toBeTruthy()
    mocks.checkForUpdate.mockRejectedValueOnce(new Error('network down'))
    chooseSetting('Check for updates')
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getByText('Update failed: network down')).toBeTruthy())
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('New version v9.9.9')).toBeTruthy()
  })

  it('shows download progress, installing and restarting while locking dismissal', async () => {
    let progress: ((p: UpdateProgress) => void) | undefined
    const install = deferred<InstallOutcome>()
    mocks.installUpdate.mockImplementation((_version: string, onProgress: (p: UpdateProgress) => void) => {
      progress = onProgress
      return install.promise
    })
    await renderDesktop(V1)
    await screen.findByText('New version v9.9.9')
    chooseSetting('Update')
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Download and install' }))

    expect(mocks.installUpdate).toHaveBeenCalledWith('9.9.9', expect.any(Function))
    await waitFor(() => expect(within(dialog).getByText('Downloading… 0%')).toBeTruthy())
    expect((screen.getByText('Check for updates') as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByText('Update') as HTMLButtonElement).disabled).toBe(true)
    expect(within(dialog).queryByRole('button', { name: 'Close update dialog' })).toBeNull()

    act(() => progress?.({ downloaded: 50, total: 100 }))
    expect(within(dialog).getByText('Downloading… 50%')).toBeTruthy()
    expect(within(dialog).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('50')

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByRole('dialog')).toBeTruthy()

    act(() => progress?.({ downloaded: 100, total: 100, finished: true }))
    expect(within(dialog).getByText('Installing update…')).toBeTruthy()

    await act(async () => {
      install.resolve({ kind: 'installing' })
      await Promise.resolve()
    })
    await waitFor(() => expect(within(dialog).getByText('Update installed. Restarting…')).toBeTruthy())
    expect(within(dialog).queryByRole('button', { name: 'Close update dialog' })).toBeNull()
  })

  it('handles install failures and allows retrying', async () => {
    mocks.installUpdate.mockRejectedValueOnce(new Error('signature mismatch'))
    await renderDesktop(V1)
    await screen.findByText('New version v9.9.9')
    chooseSetting('Update')
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Download and install' }))

    await waitFor(() => expect(within(dialog).getByText('Update failed: signature mismatch')).toBeTruthy())
    expect(within(dialog).getByText('v9.9.9')).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Retry' })).toBeTruthy()
    expect((screen.getByText('Check for updates') as HTMLButtonElement).disabled).toBe(false)
  })

  it('refreshes the dialog and hint when the manifest changes during install', async () => {
    mocks.installUpdate.mockResolvedValueOnce({
      kind: 'changed',
      summary: { version: '9.9.10', body: 'Even newer' },
    })
    await renderDesktop(V1)
    await screen.findByText('New version v9.9.9')
    chooseSetting('Update')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Download and install' }))

    const dialog = screen.getByRole('dialog')
    await waitFor(() => expect(within(dialog).getByText('Version 9.9.10 is available.')).toBeTruthy())
    expect(within(dialog).getByText('v9.9.10')).toBeTruthy()
    expect(screen.getByText('New version v9.9.10')).toBeTruthy()
  })

  it('clears the hint when installing finds nothing left to update', async () => {
    mocks.installUpdate.mockResolvedValueOnce({ kind: 'up-to-date' })
    await renderDesktop(V1)
    await screen.findByText('New version v9.9.9')
    chooseSetting('Update')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Download and install' }))

    await waitFor(() => expect(screen.getByText('You are running the latest version.')).toBeTruthy())
    expect(screen.queryByText(/New version/)).toBeNull()
  })
})

describe('real-data scanning', () => {
  it('shows scan progress, loads and selects a real session, and rescans', async () => {
    const scan = deferred<{ agent: 'codex'; path: string; stamp: string }[]>()
    mocks.isDesktop.mockReturnValue(true)
    mocks.checkForUpdate.mockResolvedValue(null)
    mocks.listLogFiles.mockReturnValueOnce(scan.promise)
    await renderApp()
    expect(mocks.listLogFiles).toHaveBeenCalledTimes(1)
    const scanButton = screen.getByRole('button', { name: 'Scan my machine' }) as HTMLButtonElement
    expect(scanButton.disabled).toBe(true)

    const session = makeSession()
    mocks.loadCacheSnapshot.mockResolvedValue({ summaries: [], sources: [] })
    mocks.readLogFile.mockResolvedValue('raw log text')
    mockParseSession(session)
    await act(async () => {
      scan.resolve([{ agent: 'codex', path: session.filePath, stamp: 'f:1:2' }])
      await Promise.resolve()
    })

    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Real session title' })).toBeTruthy())
    await waitFor(() => expect(screen.getByText(/Found 1 session/)).toBeTruthy())
    expect(mocks.cacheSessions).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Load sample data' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Back to real data' })).toBeNull()

    mocks.listLogFiles.mockResolvedValueOnce([{ agent: 'codex', path: session.filePath, stamp: 'f:2:3' }])
    fireEvent.click(screen.getByRole('button', { name: 'Rescan' }))
    await waitFor(() => expect(mocks.listLogFiles).toHaveBeenCalledTimes(2))
  })

  it('shows an empty state instead of sample data when no local logs exist', async () => {
    mocks.isDesktop.mockReturnValue(true)
    mocks.checkForUpdate.mockResolvedValue(null)
    mocks.listLogFiles.mockResolvedValue([])
    await renderApp()
    await waitFor(() => expect(mocks.listLogFiles).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByText(/No local agent logs found/)).toBeTruthy())
    expect(screen.getByText('Your agent history, in one place.')).toBeTruthy()
    expect(screen.queryByText('Refactor auth middleware to use httpOnly cookies')).toBeNull()
    expect((screen.getByRole('button', { name: 'Export all (.md)' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Rescan' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('reports scan failures and lets the user rescan', async () => {
    mocks.isDesktop.mockReturnValue(true)
    mocks.checkForUpdate.mockResolvedValue(null)
    mocks.listLogFiles.mockRejectedValueOnce(new Error('permission denied'))
    await renderApp()
    await waitFor(() => expect(screen.getByText('Scan failed: permission denied')).toBeTruthy())

    mocks.listLogFiles.mockResolvedValueOnce([])
    fireEvent.click(screen.getByRole('button', { name: 'Scan my machine' }))
    await waitFor(() => expect(screen.queryByText(/Scan failed/)).toBeNull())
  })

  it('searches real logs through the backend and opens a hit', async () => {
    const session = makeSession('real-1', 2)
    setupRealFile(session)
    mocks.isDesktop.mockReturnValue(true)
    mocks.checkForUpdate.mockResolvedValue(null)
    mocks.searchMessages.mockResolvedValue([
      {
        sessionId: 'real-1',
        messageId: 'real-1-m1',
        messageIndex: 0,
        score: 1,
        snippet: '<mark>needle</mark> result',
        title: 'Real session title',
        agent: 'codex',
      },
    ])
    await renderApp()
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Real session title' })).toBeTruthy())
    const search = screen.getByRole('textbox', { name: 'Search sessions' })
    fireEvent.change(search, { target: { value: 'needle' } })
    await waitFor(() => expect(mocks.searchMessages).toHaveBeenCalledWith('needle', 100), { timeout: 1500 })
    await waitFor(() => expect(screen.getByText('1 result for “needle”')).toBeTruthy())
    fireEvent.click(screen.getByText('result'))
    expect((search as HTMLInputElement).value).toBe('')
  })

  it('renders conversations progressively via the sentinel observer', async () => {
    let observerCallback: IntersectionObserverCallback | undefined
    class FakeIntersectionObserver {
      constructor(callback: IntersectionObserverCallback) {
        observerCallback = callback
      }
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return []
      }
      root = null
      rootMargin = ''
      thresholds = []
    }
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)

    const session = makeSession('real-long', 300)
    setupRealFile(session)
    mocks.isDesktop.mockReturnValue(true)
    mocks.checkForUpdate.mockResolvedValue(null)
    const { container } = await renderApp()

    await waitFor(() => expect(container.querySelectorAll('.msg').length).toBe(80))
    expect(container.querySelector('.load-sentinel')).not.toBeNull()
    act(() => {
      observerCallback?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)
    })
    await waitFor(() => expect(container.querySelectorAll('.msg').length).toBe(280))
    act(() => {
      observerCallback?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)
    })
    await waitFor(() => expect(container.querySelectorAll('.msg').length).toBe(300))
    expect(container.querySelector('.load-sentinel')).toBeNull()
  })
})

describe('conversation-only filter and images', () => {
  const PNG_DATA_URL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgQIAH8k5WQAAAABJRU5ErkJggg=='

  function makeFilterSession(id = 'filter-1'): AgentSession {
    const messages: AgentMessage[] = [
      { id: `${id}-q`, role: 'user', text: 'Why did the build fail?', codeBlocks: [] },
      {
        id: `${id}-tool-only`,
        role: 'assistant',
        text: '',
        toolName: 'Bash',
        toolInput: '{"cmd":"pnpm build"}',
        codeBlocks: [],
      },
      { id: `${id}-tool-result`, role: 'tool', text: 'tool output hidden', toolName: 'Bash', codeBlocks: [] },
      {
        id: `${id}-mixed`,
        role: 'assistant',
        text: 'The import was wrong.',
        toolName: 'Read',
        toolInput: '{"file_path":"src/a.ts"}',
        codeBlocks: [],
      },
      {
        id: `${id}-thinking`,
        role: 'assistant',
        text: '',
        toolName: 'Write',
        thinking: 'Thinking through the fix',
        codeBlocks: [],
      },
      { id: `${id}-reply`, role: 'assistant', text: 'Fixed it.', codeBlocks: [] },
      { id: `${id}-note`, role: 'system', text: 'System note here', codeBlocks: [] },
      {
        id: `${id}-image`,
        role: 'user',
        text: '',
        images: [
          {
            id: `${id}-image-image-0`,
            status: 'embedded',
            mime: 'image/png',
            dataUrl: PNG_DATA_URL,
            byteLength: 68,
          },
        ],
        codeBlocks: [],
      },
    ]
    return {
      ...makeSession(id, messages.length, 'Filter session'),
      messages,
      messageCount: messages.length,
      userMessageCount: 2,
    }
  }

  it('hides tool calls while keeping prompts, replies, thinking, notes and images', async () => {
    const session = makeFilterSession()
    setupRealFile(session)
    const { container } = await renderDesktopWithSessions([session])
    await waitFor(() => expect(screen.getByText('Why did the build fail?')).toBeTruthy())

    const toggle = screen.getByRole('button', { name: 'Conversation only' }) as HTMLButtonElement
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-pressed')).toBe('true')

    await waitFor(() => expect(screen.getByText('2 tool records hidden')).toBeTruthy())
    expect(screen.getByText('The import was wrong.')).toBeTruthy()
    expect(screen.getByText('Thinking through the fix')).toBeTruthy()
    expect(screen.getByText('Fixed it.')).toBeTruthy()
    expect(screen.getByText('System note here')).toBeTruthy()
    expect(screen.queryByText('tool output hidden')).toBeNull()
    expect(screen.queryByText(/via Read/)).toBeNull()
    expect(screen.queryByText(/via Write/)).toBeNull()
    expect(container.querySelectorAll('.tool-card')).toHaveLength(0)
    expect(container.querySelector('.msg-image-thumb img')?.getAttribute('src')).toBe(PNG_DATA_URL)
    expect(localStorage.getItem('aa.hideToolCalls')).toBe('true')

    const embeddedLoad = mocks.parse.mock.calls.find(
      ([task]) => (task as { options?: { media?: string } }).options?.media === 'embedded',
    )
    expect(embeddedLoad).toBeTruthy()

    // The viewer filter must not alter the separate export option.
    mocks.dialogOpen.mockResolvedValue('D:\\exports')
    const includeTools = screen.getByRole('checkbox', { name: 'Include tool calls in export' }) as HTMLInputElement
    expect(includeTools.checked).toBe(false)
    fireEvent.click(includeTools)
    expect(includeTools.checked).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Export this session' }))
    await waitFor(() => expect(mocks.writeExport).toHaveBeenCalledTimes(1))
    const markdown = (mocks.writeExport.mock.calls[0] as [string, string, string])[2]
    expect(markdown).toContain('🔧 Tool: Bash')
    expect(markdown).toContain('tool output hidden')
  })

  it('restores the filter from localStorage and persists changes', async () => {
    localStorage.setItem('aa.hideToolCalls', 'true')
    const session = makeFilterSession('persist-1')
    setupRealFile(session)
    await renderDesktopWithSessions([session])
    await waitFor(() => expect(screen.getByText('Why did the build fail?')).toBeTruthy())

    const toggle = screen.getByRole('button', { name: 'Conversation only' }) as HTMLButtonElement
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByText('tool output hidden')).toBeNull()

    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    await waitFor(() => expect(screen.getByText('tool output hidden')).toBeTruthy())
    await waitFor(() => expect(localStorage.getItem('aa.hideToolCalls')).toBe('false'))
  })

  it('shows a dedicated empty state with a way to turn the filter off', async () => {
    localStorage.setItem('aa.hideToolCalls', 'true')
    const onlyTools: AgentSession = {
      ...makeSession('only-tools', 2, 'Only tool calls'),
      messages: [
        { id: 'ot-tool', role: 'tool', text: 'tool result', toolName: 'Bash', codeBlocks: [] },
        {
          id: 'ot-assistant',
          role: 'assistant',
          text: '',
          toolName: 'Read',
          toolInput: '{"file_path":"a.ts"}',
          codeBlocks: [],
        },
      ],
      messageCount: 2,
      userMessageCount: 0,
    }
    setupRealFile(onlyTools)
    const { container } = await renderDesktopWithSessions([onlyTools])

    await waitFor(() => expect(screen.getByText('Nothing to show with the current filters')).toBeTruthy())
    expect(screen.getByText('2 tool records hidden')).toBeTruthy()
    expect(container.querySelectorAll('.msg')).toHaveLength(0)
    const showAll = screen.getByRole('button', { name: 'Show all messages' })
    fireEvent.click(showAll)
    await waitFor(() => expect(container.querySelectorAll('.msg')).toHaveLength(2))
    expect(screen.getByRole('button', { name: 'Conversation only' }).getAttribute('aria-pressed')).toBe('false')
    await waitFor(() => expect(localStorage.getItem('aa.hideToolCalls')).toBe('false'))
  })

  it('paginates over visible messages after filtering', async () => {
    localStorage.setItem('aa.hideToolCalls', 'true')
    let observerCallback: IntersectionObserverCallback | undefined
    class FakeIntersectionObserver {
      constructor(callback: IntersectionObserverCallback) {
        observerCallback = callback
      }
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return []
      }
      root = null
      rootMargin = ''
      thresholds = []
    }
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)

    const messages: AgentMessage[] = []
    for (let i = 0; i < 160; i++) {
      messages.push({ id: `tool-${i}`, role: 'tool', text: `hidden ${i}`, toolName: 'Read', codeBlocks: [] })
      messages.push({
        id: `visible-${i}`,
        role: i % 2 === 0 ? 'user' : 'assistant',
        text: `Visible message ${i}`,
        codeBlocks: [],
      })
    }
    const session: AgentSession = {
      ...makeSession('visible-page', messages.length, 'Visible pagination'),
      messages,
      messageCount: messages.length,
      userMessageCount: 80,
    }
    setupRealFile(session)
    mocks.isDesktop.mockReturnValue(true)
    mocks.checkForUpdate.mockResolvedValue(null)
    const { container } = await renderApp()

    await waitFor(() => expect(container.querySelectorAll('.msg').length).toBe(80))
    expect(screen.getByText('160 tool records hidden')).toBeTruthy()
    expect(container.querySelector('.load-sentinel')).not.toBeNull()
    act(() => {
      observerCallback?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)
    })
    await waitFor(() => expect(container.querySelectorAll('.msg').length).toBe(160))
    expect(container.querySelector('.load-sentinel')).toBeNull()
  })

  it('turns the filter off when a search hit opens a hidden tool message', async () => {
    localStorage.setItem('aa.hideToolCalls', 'true')
    const first: AgentSession = {
      ...makeSession('first-session', 2, 'First session'),
      updatedAt: '2026-01-03T00:00:00.000Z',
    }
    const second = makeFilterSession('second-session')
    setupRealFiles([first, second])
    mocks.isDesktop.mockReturnValue(true)
    mocks.checkForUpdate.mockResolvedValue(null)
    mocks.searchMessages.mockResolvedValue([
      {
        sessionId: 'second-session',
        messageId: 'second-session-tool-result',
        messageIndex: 2,
        score: 1,
        snippet: '<mark>needle</mark> hidden tool',
        title: second.title,
        agent: second.agent,
      },
    ])
    await renderApp()
    await waitFor(() => expect(screen.getByText('Message 1')).toBeTruthy())
    expect(screen.getByRole('button', { name: 'Conversation only' }).getAttribute('aria-pressed')).toBe('true')

    const search = screen.getByRole('textbox', { name: 'Search sessions' })
    fireEvent.change(search, { target: { value: 'needle' } })
    await waitFor(() => expect(mocks.searchMessages).toHaveBeenCalledWith('needle', 100), { timeout: 1500 })
    await waitFor(() => expect(screen.getByText('1 result for “needle”')).toBeTruthy())
    fireEvent.click(screen.getByText('hidden tool'))

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Conversation only' }).getAttribute('aria-pressed')).toBe('false'),
    )
    await waitFor(() => expect(document.getElementById('msg-second-session-tool-result')).not.toBeNull())
    await waitFor(() => expect(localStorage.getItem('aa.hideToolCalls')).toBe('false'))
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
  })

  function makeThinkingSession(id = 'thinking-1'): AgentSession {
    const messages: AgentMessage[] = [
      { id: `${id}-q`, role: 'user', text: 'Explain the fix', codeBlocks: [] },
      { id: `${id}-pure-thought`, role: 'assistant', text: '', thinking: 'Secret reasoning', codeBlocks: [] },
      { id: `${id}-mixed`, role: 'assistant', text: 'Visible answer', thinking: 'More reasoning', codeBlocks: [] },
      {
        id: `${id}-tool-thought`,
        role: 'assistant',
        text: '',
        toolName: 'Write',
        thinking: 'Tool reasoning',
        codeBlocks: [],
      },
      { id: `${id}-tool-result`, role: 'tool', text: 'tool output', toolName: 'Bash', codeBlocks: [] },
      { id: `${id}-note`, role: 'system', text: 'System note', codeBlocks: [] },
      {
        id: `${id}-image`,
        role: 'user',
        text: '',
        images: [
          {
            id: `${id}-image-image-0`,
            status: 'embedded',
            mime: 'image/png',
            dataUrl: PNG_DATA_URL,
            byteLength: 68,
          },
        ],
        codeBlocks: [],
      },
    ]
    return {
      ...makeSession(id, messages.length, 'Thinking session'),
      messages,
      messageCount: messages.length,
      userMessageCount: 2,
    }
  }

  it('hides thinking independently while keeping text, tools, notes and images', async () => {
    const session = makeThinkingSession()
    setupRealFile(session)
    const { container } = await renderDesktopWithSessions([session])
    await waitFor(() => expect(screen.getByText('Explain the fix')).toBeTruthy())

    const toggle = screen.getByRole('button', { name: 'Hide thinking' }) as HTMLButtonElement
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: 'Conversation only' }).getAttribute('aria-pressed')).toBe('false')
    expect(container.querySelectorAll('.thinking')).toHaveLength(3)

    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    await waitFor(() => expect(screen.getByText('3 thinking records hidden')).toBeTruthy())
    expect(container.querySelectorAll('.thinking')).toHaveLength(0)
    expect(screen.queryByText('Secret reasoning')).toBeNull()
    expect(screen.queryByText('More reasoning')).toBeNull()
    expect(screen.queryByText('Tool reasoning')).toBeNull()
    expect(screen.queryByText('Explain the fix')).toBeTruthy()
    expect(screen.getByText('Visible answer')).toBeTruthy()
    expect(screen.getByText('tool output')).toBeTruthy()
    expect(screen.getByText('System note')).toBeTruthy()
    expect(container.querySelector('.msg-image-thumb img')?.getAttribute('src')).toBe(PNG_DATA_URL)
    expect(container.querySelector('#msg-thinking-1-pure-thought')).toBeNull()
    expect(container.querySelectorAll('.msg')).toHaveLength(6)
    expect(localStorage.getItem('aa.hideThinking')).toBe('true')
    expect(localStorage.getItem('aa.hideToolCalls')).toBe('false')

    mocks.dialogOpen.mockResolvedValue('D:\\exports')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include tool calls in export' }))
    fireEvent.click(screen.getByRole('button', { name: 'Export this session' }))
    await waitFor(() => expect(mocks.writeExport).toHaveBeenCalledTimes(1))
    const markdown = (mocks.writeExport.mock.calls[0] as [string, string, string])[2]
    expect(markdown).toContain('🔧 Tool: Bash')
    expect(markdown).toContain('tool output')
    expect(markdown).not.toContain('Secret reasoning')

    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    await waitFor(() => expect(container.querySelectorAll('.thinking')).toHaveLength(3))
    expect(screen.queryByText('3 thinking records hidden')).toBeNull()
    await waitFor(() => expect(localStorage.getItem('aa.hideThinking')).toBe('false'))
  })

  it('restores hide thinking from localStorage independently', async () => {
    localStorage.setItem('aa.hideThinking', 'true')
    const session = makeThinkingSession('restore-thinking')
    setupRealFile(session)
    await renderDesktopWithSessions([session])
    await waitFor(() => expect(screen.getByText('Explain the fix')).toBeTruthy())

    const thinkingToggle = screen.getByRole('button', { name: 'Hide thinking' }) as HTMLButtonElement
    const toolsToggle = screen.getByRole('button', { name: 'Conversation only' }) as HTMLButtonElement
    expect(thinkingToggle.getAttribute('aria-pressed')).toBe('true')
    expect(toolsToggle.getAttribute('aria-pressed')).toBe('false')
    await waitFor(() => expect(screen.getByText('3 thinking records hidden')).toBeTruthy())
    expect(screen.getByText('tool output')).toBeTruthy()

    fireEvent.click(thinkingToggle)
    await waitFor(() => expect(localStorage.getItem('aa.hideThinking')).toBe('false'))
    expect(toolsToggle.getAttribute('aria-pressed')).toBe('false')
  })

  it('combines hide thinking with conversation-only counts', async () => {
    localStorage.setItem('aa.hideToolCalls', 'true')
    localStorage.setItem('aa.hideThinking', 'true')
    const session = makeThinkingSession('combined-thinking')
    setupRealFile(session)
    const { container } = await renderDesktopWithSessions([session])
    await waitFor(() => expect(screen.getByText('Explain the fix')).toBeTruthy())

    const toolsToggle = screen.getByRole('button', { name: 'Conversation only' }) as HTMLButtonElement
    const thinkingToggle = screen.getByRole('button', { name: 'Hide thinking' }) as HTMLButtonElement
    expect(toolsToggle.getAttribute('aria-pressed')).toBe('true')
    expect(thinkingToggle.getAttribute('aria-pressed')).toBe('true')
    await waitFor(() => expect(screen.getByText('2 tool records hidden · 3 thinking records hidden')).toBeTruthy())
    expect(container.querySelectorAll('.msg')).toHaveLength(4)
    expect(container.querySelectorAll('.thinking')).toHaveLength(0)
    expect(container.querySelector('#msg-combined-thinking-pure-thought')).toBeNull()
    expect(container.querySelector('#msg-combined-thinking-tool-thought')).toBeNull()
    expect(screen.queryByText('tool output')).toBeNull()
    expect(screen.getByText('Visible answer')).toBeTruthy()
    expect(screen.getByText('System note')).toBeTruthy()

    fireEvent.click(toolsToggle)
    expect(toolsToggle.getAttribute('aria-pressed')).toBe('false')
    expect(thinkingToggle.getAttribute('aria-pressed')).toBe('true')
    await waitFor(() => expect(screen.getByText('3 thinking records hidden')).toBeTruthy())
    expect(screen.getByText('tool output')).toBeTruthy()
    await waitFor(() => expect(localStorage.getItem('aa.hideToolCalls')).toBe('false'))
    expect(localStorage.getItem('aa.hideThinking')).toBe('true')
  })

  it('shows a generic empty state when combined filters hide every message', async () => {
    localStorage.setItem('aa.hideToolCalls', 'true')
    localStorage.setItem('aa.hideThinking', 'true')
    const hiddenOnly: AgentSession = {
      ...makeSession('only-hidden', 2, 'Only hidden'),
      messages: [
        { id: 'oh-tool', role: 'tool', text: 'tool result', toolName: 'Bash', codeBlocks: [] },
        { id: 'oh-thought', role: 'assistant', text: '', thinking: 'Hidden reasoning', codeBlocks: [] },
      ],
      messageCount: 2,
      userMessageCount: 0,
    }
    setupRealFile(hiddenOnly)
    const { container } = await renderDesktopWithSessions([hiddenOnly])

    await waitFor(() => expect(screen.getByText('Nothing to show with the current filters')).toBeTruthy())
    expect(screen.getByText('1 tool record hidden · 1 thinking record hidden')).toBeTruthy()
    expect(container.querySelectorAll('.msg')).toHaveLength(0)
    expect(container.querySelectorAll('.thinking')).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'Show all messages' }))
    await waitFor(() => expect(container.querySelectorAll('.msg')).toHaveLength(2))
    expect(screen.getByRole('button', { name: 'Conversation only' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: 'Hide thinking' }).getAttribute('aria-pressed')).toBe('false')
    await waitFor(() => {
      expect(localStorage.getItem('aa.hideToolCalls')).toBe('false')
      expect(localStorage.getItem('aa.hideThinking')).toBe('false')
    })
  })

  it('paginates over visible messages after hiding thinking', async () => {
    localStorage.setItem('aa.hideThinking', 'true')
    let observerCallback: IntersectionObserverCallback | undefined
    class FakeIntersectionObserver {
      constructor(callback: IntersectionObserverCallback) {
        observerCallback = callback
      }
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return []
      }
      root = null
      rootMargin = ''
      thresholds = []
    }
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)

    const messages: AgentMessage[] = []
    for (let i = 0; i < 160; i++) {
      messages.push({ id: `thought-${i}`, role: 'assistant', text: '', thinking: `Reason ${i}`, codeBlocks: [] })
      messages.push({
        id: `visible-${i}`,
        role: i % 2 === 0 ? 'user' : 'assistant',
        text: `Visible message ${i}`,
        codeBlocks: [],
      })
    }
    const session: AgentSession = {
      ...makeSession('thinking-page', messages.length, 'Thinking pagination'),
      messages,
      messageCount: messages.length,
      userMessageCount: 80,
    }
    setupRealFile(session)
    mocks.isDesktop.mockReturnValue(true)
    mocks.checkForUpdate.mockResolvedValue(null)
    const { container } = await renderApp()

    await waitFor(() => expect(container.querySelectorAll('.msg').length).toBe(80))
    expect(screen.getByText('160 thinking records hidden')).toBeTruthy()
    expect(container.querySelector('.load-sentinel')).not.toBeNull()
    act(() => {
      observerCallback?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)
    })
    await waitFor(() => expect(container.querySelectorAll('.msg').length).toBe(160))
    expect(container.querySelector('.load-sentinel')).toBeNull()
  })

  it('turns off hide thinking when a search hit opens a cached thinking-only message', async () => {
    localStorage.setItem('aa.hideThinking', 'true')
    const session = makeThinkingSession('cached-think')
    setupRealFile(session)
    mocks.isDesktop.mockReturnValue(true)
    mocks.checkForUpdate.mockResolvedValue(null)
    mocks.searchMessages.mockResolvedValue([
      {
        sessionId: session.id,
        messageId: 'cached-think-pure-thought',
        messageIndex: 1,
        score: 1,
        snippet: '<mark>needle</mark> hidden thought',
        title: session.title,
        agent: session.agent,
      },
    ])
    await renderApp()
    await waitFor(() => expect(screen.getByText('Explain the fix')).toBeTruthy())
    expect(screen.getByRole('button', { name: 'Hide thinking' }).getAttribute('aria-pressed')).toBe('true')

    const search = screen.getByRole('textbox', { name: 'Search sessions' })
    fireEvent.change(search, { target: { value: 'needle' } })
    await waitFor(() => expect(mocks.searchMessages).toHaveBeenCalledWith('needle', 100), { timeout: 1500 })
    await waitFor(() => expect(screen.getByText('1 result for “needle”')).toBeTruthy())
    fireEvent.click(screen.getByText('hidden thought'))

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Hide thinking' }).getAttribute('aria-pressed')).toBe('false'),
    )
    await waitFor(() => expect(document.getElementById('msg-cached-think-pure-thought')).not.toBeNull())
    await waitFor(() => expect(localStorage.getItem('aa.hideThinking')).toBe('false'))
    expect(screen.getByRole('button', { name: 'Conversation only' }).getAttribute('aria-pressed')).toBe('false')
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
  })

  it('turns off both filters when a search hit opens a jointly hidden message', async () => {
    localStorage.setItem('aa.hideToolCalls', 'true')
    localStorage.setItem('aa.hideThinking', 'true')
    const first: AgentSession = {
      ...makeSession('first-joint', 2, 'First joint session'),
      updatedAt: '2026-01-03T00:00:00.000Z',
    }
    const second: AgentSession = {
      ...makeSession('second-joint', 2, 'Second joint session'),
      messages: [
        { id: 'second-joint-q', role: 'user', text: 'Second prompt', codeBlocks: [] },
        {
          id: 'second-joint-target',
          role: 'assistant',
          text: '',
          toolName: 'Write',
          thinking: 'Joint hidden thought',
          codeBlocks: [],
        },
      ],
      messageCount: 2,
      userMessageCount: 1,
    }
    setupRealFiles([first, second])
    mocks.isDesktop.mockReturnValue(true)
    mocks.checkForUpdate.mockResolvedValue(null)
    mocks.searchMessages.mockResolvedValue([
      {
        sessionId: 'second-joint',
        messageId: 'second-joint-target',
        messageIndex: 1,
        score: 1,
        snippet: '<mark>needle</mark> joint hidden target',
        title: second.title,
        agent: second.agent,
      },
    ])
    await renderApp()
    await waitFor(() => expect(screen.getByText('Message 1')).toBeTruthy())

    const search = screen.getByRole('textbox', { name: 'Search sessions' })
    fireEvent.change(search, { target: { value: 'needle' } })
    await waitFor(() => expect(mocks.searchMessages).toHaveBeenCalledWith('needle', 100), { timeout: 1500 })
    await waitFor(() => expect(screen.getByText('1 result for “needle”')).toBeTruthy())
    fireEvent.click(screen.getByText('joint hidden target'))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Conversation only' }).getAttribute('aria-pressed')).toBe('false')
      expect(screen.getByRole('button', { name: 'Hide thinking' }).getAttribute('aria-pressed')).toBe('false')
    })
    await waitFor(() => expect(document.getElementById('msg-second-joint-target')).not.toBeNull())
    expect(screen.getByText('Joint hidden thought')).toBeTruthy()
    await waitFor(() => {
      expect(localStorage.getItem('aa.hideToolCalls')).toBe('false')
      expect(localStorage.getItem('aa.hideThinking')).toBe('false')
    })
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
  })

  it('parses uncached export sessions without embedded image payloads', async () => {
    const first = makeFilterSession('cached-1')
    const second = makeFilterSession('uncached-2')
    setupRealFiles([first, second])
    mocks.dialogOpen.mockResolvedValue('D:\\exports')
    await renderDesktopWithSessions([first, second])
    await waitFor(() => expect(screen.getByText('Why did the build fail?')).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: 'Export all (.md)' }))
    await waitFor(() => expect(mocks.writeExport).toHaveBeenCalledTimes(3))
    const exportNone = mocks.parse.mock.calls.find(
      ([task]) =>
        (task as { filePath?: string }).filePath === second.filePath &&
        (task as { options?: { media?: string } }).options?.media === 'none',
    )
    expect(exportNone).toBeTruthy()
  })
})

describe('collapsible sidebar and dismissible scan notice', () => {
  it('collapses the sidebar from the toolbar and persists the preference', async () => {
    localStorage.setItem('aa.sidebarCollapsed', 'true')
    const { container } = await renderApp()
    const shell = () => container.querySelector('.window-shell')!
    expect(shell().classList.contains('rail-folded')).toBe(true)
    const expand = screen.getByRole('button', { name: 'Expand sidebar' })
    const themeButton = screen.getByRole('button', { name: /^(Dark|Light)$/ })
    expect(themeButton.textContent).toBe('')
    expect(themeButton.querySelector('svg')).toBeTruthy()
    expect(expand.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(expand)
    expect(themeButton.textContent).toBe(themeButton.title)
    expect(shell().classList.contains('rail-folded')).toBe(false)
    const collapse = screen.getByRole('button', { name: 'Collapse sidebar' })
    expect(collapse.getAttribute('aria-expanded')).toBe('true')
    await waitFor(() => expect(localStorage.getItem('aa.sidebarCollapsed')).toBe('false'))

    fireEvent.click(collapse)
    expect(shell().classList.contains('rail-folded')).toBe(true)
    await waitFor(() => expect(localStorage.getItem('aa.sidebarCollapsed')).toBe('true'))
  })

  it('closes the scan status notice and shows it again on a new scan', async () => {
    mocks.isDesktop.mockReturnValue(true)
    mocks.checkForUpdate.mockResolvedValue(null)
    const session = makeSession()
    mocks.listLogFiles.mockResolvedValue([{ agent: 'codex', path: session.filePath, stamp: 'f:1:2' }])
    mocks.loadCacheSnapshot.mockResolvedValue({ summaries: [], sources: [] })
    mocks.readLogFile.mockResolvedValue('raw log text')
    mockParseSession(session)
    await renderApp()

    await waitFor(() => expect(screen.getByText(/Found 1 session/)).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss scan status' }))
    expect(screen.queryByText(/Found 1 session/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Rescan' }))
    await waitFor(() => expect(screen.getByText(/Found 1 session/)).toBeTruthy())
  })

  it('auto-dismisses a clean scan summary', async () => {
    const original = window.setTimeout
    let expire: (() => void) | undefined
    vi.spyOn(window, 'setTimeout').mockImplementation(((
      handler: TimerHandler,
      timeout?: number,
      ...args: unknown[]
    ) => {
      if (timeout === 6000 && typeof handler === 'function') {
        expire = () => (handler as (...values: unknown[]) => void)(...args)
        return 0
      }
      return Reflect.apply(original, window, [handler, timeout, ...args]) as number
    }) as typeof window.setTimeout)
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])
    await waitFor(() => expect(screen.getByText(/Found 1 session/)).toBeTruthy())
    expect(expire).toBeDefined()
    await act(async () => expire?.())
    expect(screen.queryByText(/Found 1 session/)).toBeNull()
  })
})

describe('about dialog and Star prompt', () => {
  it('opens from settings and links to GitHub', async () => {
    await renderApp()

    expect(screen.queryByRole('link', { name: 'Star on GitHub' })).toBeNull()
    expect(screen.queryByText(/please give it a Star on GitHub/)).toBeNull()

    chooseSetting('About')
    const dialog = await screen.findByRole('dialog', { name: 'About Agent Archive' })

    expect(within(dialog).getByText(`Version v${APP_VERSION}`)).toBeTruthy()
    expect(
      within(dialog).getByText('Local-first archive for AI coding-agent conversations. No cloud, no telemetry.'),
    ).toBeTruthy()

    const starLink = within(dialog).getByRole('link', { name: 'Star on GitHub' })
    expect(starLink.getAttribute('href')).toBe('https://github.com/OPBR/agent-archive')
    fireEvent.click(starLink)
    await waitFor(() => expect(mocks.openExternalHref).toHaveBeenCalledWith('https://github.com/OPBR/agent-archive'))
  })

  it('closes with Escape, the close button, or the backdrop and restores focus', async () => {
    await renderApp()
    const settingsButton = screen.getByRole('button', { name: 'Settings' })

    chooseSetting('About')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(settingsButton)

    chooseSetting('About')
    const dialog = await screen.findByRole('dialog', { name: 'About Agent Archive' })
    fireEvent.keyDown(window, { key: '/' })
    expect(document.activeElement).not.toBe(screen.getByRole('textbox', { name: 'Search sessions' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close about dialog' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    chooseSetting('About')
    const reopened = await screen.findByRole('dialog', { name: 'About Agent Archive' })
    fireEvent.click(reopened.parentElement!)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('dismisses the Star bar and remembers the choice', async () => {
    const { unmount } = await renderApp()
    chooseSetting('About')
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss Star prompt' }))

    expect(screen.queryByRole('link', { name: 'Star on GitHub' })).toBeNull()
    expect(localStorage.getItem('aa.aboutStarDismissed')).toBe('true')
    unmount()

    await renderApp()
    chooseSetting('About')
    const dialog = await screen.findByRole('dialog', { name: 'About Agent Archive' })
    expect(within(dialog).queryByRole('link', { name: 'Star on GitHub' })).toBeNull()
    expect(within(dialog).queryByRole('button', { name: 'Dismiss Star prompt' })).toBeNull()
  })

  it('shows the localized Chinese copy', async () => {
    await renderApp()
    fireEvent.click(screen.getByRole('button', { name: 'Switch language' }))
    chooseSetting('关于')

    const dialog = await screen.findByRole('dialog', { name: '关于 Agent Archive' })
    expect(within(dialog).getByText(`版本 v${APP_VERSION}`)).toBeTruthy()
    expect(
      within(dialog).getByText('如果 Agent Archive 帮到了你，请在 GitHub 点个 Star，这对我们意义重大'),
    ).toBeTruthy()
    expect(within(dialog).getByRole('link', { name: '去点 Star' }).getAttribute('href')).toBe(
      'https://github.com/OPBR/agent-archive',
    )
  })
})

async function renderDesktopWithSourceIssues() {
  const session = makeFixtureSessions()[0]!
  mocks.listLogFiles.mockResolvedValue([
    { agent: session.agent, path: session.filePath, stamp: 'f:1:2', sizeBytes: 2048 },
    { agent: 'claude-code', path: '/logs/huge.jsonl', stamp: 'f:2:1', sizeBytes: 60 * 1024 * 1024 },
    { agent: 'codex', path: '/logs/broken.jsonl', stamp: 'f:3:1', sizeBytes: 512 },
    { agent: 'codex', path: '/logs/empty.jsonl', stamp: 'f:4:1', sizeBytes: 4096 },
  ])
  mocks.loadCacheSnapshot.mockResolvedValue({ summaries: [], sources: [] })
  mocks.readLogFile.mockImplementation(async (path) => {
    if (path === '/logs/huge.jsonl') throw new Error('file over 50 MB, skipped: /logs/huge.jsonl')
    if (path === '/logs/broken.jsonl') throw new Error('permission denied')
    return 'raw log text'
  })
  mocks.parse.mockImplementation(async (task) => {
    const filePath = (task as { filePath?: string }).filePath
    return filePath === session.filePath
      ? { session, warnings: [], skippedLines: 0 }
      : { session: null, warnings: [], skippedLines: 0 }
  })
  await renderDesktop(null)
  await waitFor(() =>
    expect(screen.getByText(/Found 1 session in 4 files\. 3 source files not included\./)).toBeTruthy(),
  )
}

describe('source diagnostics', () => {
  it('lists sources that were not included, reasons, sizes and copies their paths', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await renderDesktopWithSourceIssues()
    expect(mocks.readLogFile).toHaveBeenCalledWith('/logs/claude-auth.jsonl', false)
    expect(mocks.readLogFile).toHaveBeenCalledWith('/logs/huge.jsonl', false)

    fireEvent.click(screen.getByRole('button', { name: 'View sources' }))
    const dialog = await screen.findByRole('dialog', { name: 'Source files' })
    expect(within(dialog).getByText('Indexed sessions: 1')).toBeTruthy()
    expect(within(dialog).getByText('Keepable log files: 2.00 KB')).toBeTruthy()
    expect(within(dialog).getByText('Not included: 3 files, 60.0 MB')).toBeTruthy()
    expect(within(dialog).getByText('No conversation found')).toBeTruthy()
    expect(within(dialog).getByText('Over 50 MB')).toBeTruthy()
    expect(within(dialog).getByText('Could not read')).toBeTruthy()
    expect(within(dialog).getByText('/logs/huge.jsonl')).toBeTruthy()
    expect(within(dialog).getByText('/logs/broken.jsonl')).toBeTruthy()
    expect(within(dialog).getByText('/logs/empty.jsonl')).toBeTruthy()
    expect(within(dialog).getByText('/logs/claude-auth.jsonl')).toBeTruthy()
    expect(within(dialog).getAllByText(/60\.0 MB/).length).toBeGreaterThan(0)

    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Copy path' })[0]!)
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('/logs/huge.jsonl'))
  })

  it('shows SQLite database size separately from keepable log files', async () => {
    const fileSession = makeFixtureSessions()[0]!
    const databaseSession = {
      ...makeFixtureSessions()[1]!,
      id: 'opencode-db-1',
      agent: 'opencode' as const,
      filePath: 'opencode://db-one',
      title: 'Database session',
    }
    mocks.listLogFiles.mockResolvedValue([
      { agent: fileSession.agent, path: fileSession.filePath, stamp: 'f:1:2', sizeBytes: 2048 },
      {
        agent: 'opencode',
        path: 'opencode://db-one',
        stamp: 'v:1',
        databasePath: '/data/opencode.db',
        databaseBytes: 1024 * 1024 * 1024,
      },
    ])
    mocks.loadCacheSnapshot.mockResolvedValue({ summaries: [], sources: [] })
    mocks.readLogFile.mockResolvedValue('raw log text')
    mocks.parse.mockImplementation(async (task) => {
      const filePath = (task as { filePath?: string }).filePath
      if (filePath === fileSession.filePath) return { session: fileSession, warnings: [], skippedLines: 0 }
      if (filePath === 'opencode://db-one') return { session: databaseSession, warnings: [], skippedLines: 0 }
      return { session: null, warnings: [], skippedLines: 0 }
    })

    await renderDesktop(null)
    await waitFor(() => expect(screen.getByText(/Found 2 sessions/)).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'View sources' }))
    const dialog = await screen.findByRole('dialog', { name: 'Source files' })

    expect(within(dialog).getByText('Indexed sessions: 2')).toBeTruthy()
    expect(within(dialog).getByText('Keepable log files: 2.00 KB')).toBeTruthy()
    expect(within(dialog).getByText('Database files')).toBeTruthy()
    expect(within(dialog).getByText('/data/opencode.db')).toBeTruthy()
    expect(within(dialog).getByText('1 session')).toBeTruthy()
    expect(within(dialog).getByText('1.00 GB')).toBeTruthy()
    expect(within(dialog).getByText('Backups contain the session content only.')).toBeTruthy()
  })

  it('links the snapshot dialog to source diagnostics without showing a size estimate', async () => {
    await renderDesktopWithSourceIssues()

    chooseSetting('Session backups')
    const dialog = await screen.findByRole('dialog', { name: 'Session backups' })
    expect(within(dialog).getByText('3 source files not included.')).toBeTruthy()
    expect(within(dialog).getByText(/Source size only counts saved session text/)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Back up all sessions' }))
    const confirm = within(dialog).getByRole('alertdialog')
    expect(within(confirm).getByText(/Back up 1 complete session/)).toBeTruthy()
    expect(within(confirm).queryByText(/MB/)).toBeNull()

    fireEvent.click(within(dialog).getByRole('button', { name: 'View sources' }))
    const sources = await screen.findByRole('dialog', { name: 'Source files' })
    expect(screen.queryByRole('dialog', { name: 'Session backups' })).toBeNull()
    expect(within(sources).getByText('Over 50 MB')).toBeTruthy()
  })
})

function mockDialogs() {
  const proto = HTMLDialogElement.prototype
  const modal = proto.showModal
  const close = proto.close
  // jsdom lacks the native modal dialog methods.
  proto.showModal = function () {
    this.open = true
  }
  proto.close = function () {
    this.open = false
  }
  return () => {
    cleanup()
    proto.showModal = modal
    proto.close = close
  }
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const tabCloseButtons = () => Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-tabs .ws-tab-close'))

describe('workspace', () => {
  it('links to the GitHub repository from the empty workspace in both languages', async () => {
    await renderApp()
    click('Workspace')
    const star = screen.getByRole('link', { name: 'Star on GitHub' })
    fireEvent.click(star)
    expect(mocks.openExternalHref).toHaveBeenCalledWith('https://github.com/OPBR/agent-archive')
    click('Switch language')
    expect(screen.getByRole('link', { name: '在 GitHub 上点个 Star' })).toBe(star)
  })

  it('groups app actions in settings and opens session backups without leaving the workspace', async () => {
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])
    const sidebar = within(document.querySelector<HTMLElement>('.sidebar')!)
    const names = ['Check for updates', 'Connect agents', 'Session backups', 'About']
    for (const name of names) expect(sidebar.queryByRole('button', { name })).toBeNull()
    click('Workspace')
    const settings = openSettings()
    for (const name of names) expect(settings.getByRole('button', { name })).toBeTruthy()
    fireEvent.click(settings.getByRole('button', { name: 'Session backups' }))
    expect(await screen.findByRole('dialog', { name: 'Session backups' })).toBeTruthy()
    expect(screen.queryByRole('dialog', { name: 'Settings' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Workspace' }).getAttribute('aria-current')).toBe('page')
  })

  it('opens history and insights as uniform workspace tabs that can be closed and reopened', async () => {
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    try {
      await renderDesktopWithSessions([makeFixtureSessions()[0]!])
      expect(document.querySelector('.ws-tab[data-key="page:history"]')).toBeTruthy()
      expect(document.querySelector('.ws-tab')?.classList.contains('active')).toBe(true)
      click('Insights')
      await screen.findByRole('button', { name: 'Last 7 days' })
      expect(document.querySelector('.ws-tab[data-key="page:insights"]')).toBeTruthy()
      expect(document.querySelector('.ws-tab[data-key="page:history"]')).toBeTruthy()
      click('Insights')
      expect(document.querySelectorAll('.ws-tab[data-key="page:insights"]')).toHaveLength(1)
      fireEvent.click(screen.getByRole('button', { name: 'Close Insights' }))
      expect(document.querySelector('.ws-tab[data-key="page:insights"]')).toBeNull()
      click('Insights')
      await waitFor(() => expect(document.querySelector('.ws-tab[data-key="page:insights"]')).toBeTruthy())
      fireEvent.click(screen.getByRole('button', { name: 'Close Session history' }))
      expect(document.querySelector('.ws-tab[data-key="page:history"]')).toBeNull()
      click('Session history')
      await waitFor(() => expect(document.querySelector('.ws-tab[data-key="page:history"]')).toBeTruthy())
    } finally {
      canvas.mockRestore()
    }
  })

  it('puts each session agent icon in a fixed left column', async () => {
    await renderDesktopWithSessions(makeFixtureSessions().slice(0, 2))
    const rows = Array.from(document.querySelectorAll('.session-item'))
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row.firstElementChild?.classList.contains('session-agent')).toBe(true)
      expect(row.querySelector('.session-agent .agent-icon')).toBeTruthy()
      expect(row.querySelector('.session-body .title')).toBeTruthy()
      expect(row.querySelector('.badge.agent-badge')).toBeNull()
    }
  })

  it('splits history and insights side by side through the inline pane launcher', async () => {
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    try {
      await renderDesktopWithSessions([makeFixtureSessions()[0]!])
      click('Insights')
      await screen.findByRole('button', { name: 'Last 7 days' })
      fireEvent.click(screen.getByRole('button', { name: 'History tab' }))
      expect(document.querySelector('.ws-tab.active')?.textContent).toContain('Session history')
      fireEvent.click(screen.getByRole('button', { name: 'Split right' }))
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(document.querySelectorAll('.ws-pane:not([hidden])')).toHaveLength(2)
      const launcher = document.querySelector('.ws-launcher') as HTMLElement
      expect(launcher.textContent).toContain('Open existing tab')
      const existing = Array.from(launcher.querySelectorAll('.ws-launch-tabs button')).find((button) =>
        button.textContent?.includes('Insights'),
      )
      expect(existing).toBeTruthy()
      fireEvent.click(existing!)
      expect(document.querySelector('.ws-launcher')).toBeNull()
      expect(document.querySelectorAll('.ws-pane:not([hidden])')).toHaveLength(2)
      expect(document.querySelectorAll('.ws-tab')).toHaveLength(2)
      expect(screen.getByRole('button', { name: 'Last 7 days' })).toBeTruthy()
      expect(document.querySelectorAll('.session-item').length).toBeGreaterThan(0)
    } finally {
      canvas.mockRestore()
    }
  })

  it('creates AI sessions and terminals directly in the focused task directory without dialogs', async () => {
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])
    click('Resume in workspace')
    await screen.findByPlaceholderText('Message · @ mention a file · / commands')
    const before = document.querySelectorAll('.ws-tab').length
    click('New task')
    const first = await screen.findByRole('menu')
    expect(within(first).getByText('shop-api')).toBeTruthy()
    fireEvent.click(within(first).getByRole('menuitem', { name: /Claude Code/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getAllByPlaceholderText('Message · @ mention a file · / commands')).toHaveLength(2)
    expect(document.querySelectorAll('.ws-tab')).toHaveLength(before + 1)
    click('New task')
    const second = await screen.findByRole('menu')
    fireEvent.click(within(second).getByRole('menuitem', { name: 'Bash' }))
    await waitFor(() =>
      expect(mocks.terminalStart).toHaveBeenCalledWith(
        expect.objectContaining({ tool: 'shell', shell: 'bash', cwd: '/work/shop-api' }),
      ),
    )
    expect(document.querySelectorAll('.ws-tab')).toHaveLength(before + 2)
  })

  it('asks for a directory before creating when no directory is selected', async () => {
    mocks.dialogOpen.mockResolvedValue('/work/new-project')
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])
    click('New task')
    const menu = await screen.findByRole('menu')
    expect(within(menu).getByText('Not selected')).toBeTruthy()
    fireEvent.click(within(menu).getByRole('menuitem', { name: /Claude Code/ }))
    expect(mocks.terminalStart).not.toHaveBeenCalled()
    expect(document.querySelectorAll('.ws-tab')).toHaveLength(1)
    expect(screen.getByText('Choose a new session location')).toBeTruthy()
    fireEvent.click(screen.getByRole('menuitem', { name: /Choose another folder/ }))
    await waitFor(() => expect(mocks.dialogOpen).toHaveBeenCalledWith({ directory: true, multiple: false }))
    await waitFor(() => expect(document.querySelectorAll('.ws-tab')).toHaveLength(2))
    expect(await screen.findByText('/work/new-project')).toBeTruthy()
  })

  it('does not create a session when directory selection is cancelled', async () => {
    mocks.dialogOpen.mockResolvedValue(null)
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])
    click('New task')
    const menu = await screen.findByRole('menu')
    fireEvent.click(within(menu).getByRole('menuitem', { name: /Claude Code/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Choose another folder/ }))
    await waitFor(() => expect(mocks.dialogOpen).toHaveBeenCalled())
    expect(document.querySelectorAll('.ws-tab')).toHaveLength(1)
    expect(screen.getByText('Choose a new session location')).toBeTruthy()
  })

  it('only lists locally installed agents and shells in the new menu', async () => {
    mocks.detectLocalTools.mockResolvedValue({ agents: ['claude-code'], shells: ['bash'], home: '/home/test' })
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])
    click('Resume in workspace')
    await screen.findByPlaceholderText('Message · @ mention a file · / commands')
    click('New task')
    const menu = await screen.findByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: /Claude Code/ })).toBeTruthy()
    expect(within(menu).queryByRole('menuitem', { name: /Codex/ })).toBeNull()
    expect(within(menu).getByRole('menuitem', { name: 'Bash' })).toBeTruthy()
    fireEvent.click(within(menu).getByRole('menuitem', { name: /Claude Code/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getAllByPlaceholderText('Message · @ mention a file · / commands').length).toBeGreaterThan(0)
  })

  it('disables resume when the agent CLI is not installed locally', async () => {
    mocks.detectLocalTools.mockResolvedValue({ agents: [], shells: ['bash'], home: '/home/test' })
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])
    await waitFor(() => expect(mocks.detectLocalTools).toHaveBeenCalled())
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Resume in workspace' }) as HTMLButtonElement).disabled).toBe(true),
    )
    click('New task')
    const menu = await screen.findByRole('menu')
    expect(within(menu).queryByRole('menuitem', { name: /Claude Code/ })).toBeNull()
    expect(within(menu).getByText('No local AI CLI was detected. Install one to start a session.')).toBeTruthy()
  })

  it('opens a resumed session in chat and splits with a shell from the pane launcher', async () => {
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])
    click('Resume in workspace')
    const field = await screen.findByPlaceholderText('Message · @ mention a file · / commands')
    fireEvent.change(field, { target: { value: 'draft' } })
    expect(mocks.terminalStart).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Split right' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.querySelectorAll('.ws-pane:not([hidden])')).toHaveLength(2)
    const launcher = document.querySelector('.ws-launcher') as HTMLElement
    expect(launcher.textContent).toContain('Choose what to open in this pane')
    fireEvent.click(within(launcher).getByRole('button', { name: 'New terminal' }))
    await waitFor(() => expect(mocks.terminalStart).toHaveBeenCalledTimes(1))
    expect(mocks.terminalStart).toHaveBeenCalledWith(
      expect.objectContaining({ tool: 'shell', shell: 'bash', cwd: '/work/shop-api' }),
    )
    expect(screen.getByDisplayValue('draft')).toBe(field)
    expect(document.querySelectorAll('.ws-pane:not([hidden])')).toHaveLength(2)
  })

  it('keeps drafts, read-only references and filters across insights and history tabs', async () => {
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    try {
      const records = makeFixtureSessions().slice(0, 2)
      mocks.rewindTimes.mockResolvedValue([[records[0]!.filePath, 'f:1:2', JSON.stringify([Date.now() - 60000])]])
      await renderDesktopWithSessions(records)
      expect(document.querySelectorAll('.titlebar-brand')).toHaveLength(1)
      expect(document.querySelector('.ws-running')).toBeNull()
      click('Resume in workspace')
      const draft = await screen.findByPlaceholderText('Message · @ mention a file · / commands')
      fireEvent.change(draft, { target: { value: 'keep me' } })
      expect(screen.queryByRole('dialog')).toBeNull()
      click('Session history')
      fireEvent.click(document.querySelectorAll('.session-item')[1]!)
      await screen.findByText('Message 1')
      click('Compare in split')
      const reference = document.querySelector('.ws-reference')
      expect(reference?.textContent).toContain('Message 1')
      expect(document.querySelectorAll('.ws-pane:not([hidden])')).toHaveLength(2)
      click('Insights')
      fireEvent.click(await screen.findByRole('button', { name: 'Last 7 days' }))
      fireEvent.click(document.querySelector('.ins-bars button:enabled')!)
      expect(document.querySelectorAll('.session-item')).toHaveLength(1)
      expect(document.querySelector('.archive-scope')).toBeTruthy()
      click('Insights tab')
      expect(screen.getByRole('button', { name: 'Last 7 days' }).getAttribute('aria-pressed')).toBe('true')
      click('Workspace')
      expect(screen.getByDisplayValue('keep me')).toBe(draft)
      expect(document.querySelector('.ws-reference')).toBe(reference)
      expect(mocks.terminalStart).not.toHaveBeenCalled()
    } finally {
      canvas.mockRestore()
    }
  })

  it('closes a background tab without switching to it, protects drafts, and restores an adjacent tab', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    try {
      await renderDesktopWithSessions([makeFixtureSessions()[0]!])
      click('Resume in workspace')
      const field = await screen.findByPlaceholderText('Message · @ mention a file · / commands')
      fireEvent.change(field, { target: { value: 'keep this' } })
      click('New task')
      const menu = await screen.findByRole('menu')
      fireEvent.click(within(menu).getByRole('menuitem', { name: 'Bash' }))
      await waitFor(() => expect(mocks.terminalStart).toHaveBeenCalledTimes(1))
      const closeButtons = tabCloseButtons
      expect(closeButtons()).toHaveLength(3)
      fireEvent.click(closeButtons()[1]!)
      expect(confirm).toHaveBeenCalledWith(expect.stringContaining('unsent draft'))
      expect(closeButtons()).toHaveLength(3)
      confirm.mockReturnValue(true)
      fireEvent.click(closeButtons()[2]!)
      await waitFor(() => expect(closeButtons()).toHaveLength(2))
      expect(mocks.terminalStop).toHaveBeenCalledWith('term-1')
      expect(document.querySelector('.ws-pane:not([hidden]) textarea')).toBe(field)
      expect(screen.getByDisplayValue('keep this')).toBe(field)
      fireEvent.click(closeButtons()[0]!)
      expect(closeButtons()).toHaveLength(1)
      fireEvent.click(closeButtons()[0]!)
      await waitFor(() => expect(document.querySelector('.ws-empty')).toBeTruthy())
      expect(document.querySelectorAll('.ws-tab')).toHaveLength(0)
    } finally {
      confirm.mockRestore()
    }
  })

  it('resumes a CLI session in a terminal tab, splits, hides and preserves tasks across destinations', async () => {
    const session = makeFixtureSessions()[0]!
    await renderDesktopWithSessions([session])
    mocks.terminalStart.mockResolvedValueOnce({ id: 'agent' }).mockResolvedValueOnce({ id: 'shell' })
    click('Continue in app')
    await waitFor(() =>
      expect(mocks.terminalStart).toHaveBeenCalledWith(
        expect.objectContaining({ tool: 'claude', args: ['--resume', 'claude-auth'], cwd: '/work/shop-api' }),
      ),
    )
    const collapse = screen.getAllByRole('button', { name: 'Collapse sidebar' })[0]!
    fireEvent.click(collapse)
    expect(document.querySelector('.ws')?.classList.contains('folded')).toBe(true)
    fireEvent.click(collapse)
    expect(document.querySelector('.ws')?.classList.contains('folded')).toBe(false)
    fireEvent.click(await screen.findByRole('button', { name: 'Split right' }))
    const launcher = document.querySelector('.ws-launcher') as HTMLElement
    fireEvent.click(within(launcher).getByRole('button', { name: 'New terminal' }))
    await waitFor(() => expect(mocks.terminalStart).toHaveBeenCalledTimes(2))
    expect(mocks.terminalStart).toHaveBeenLastCalledWith(
      expect.objectContaining({ tool: 'shell', args: [], cwd: '/work/shop-api' }),
    )
    expect(document.querySelectorAll('.ws-pane:not([hidden])')).toHaveLength(2)
    fireEvent.click(screen.getAllByTitle('Hide pane and keep task')[1]!)
    expect(document.querySelectorAll('.ws-pane:not([hidden])')).toHaveLength(1)
    click('Session history')
    click('Workspace')
    expect(document.querySelectorAll('.ws-pane:not([hidden])')).toHaveLength(1)
    expect(mocks.terminalStop).not.toHaveBeenCalled()
    expect(mocks.terminalStart).toHaveBeenCalledTimes(2)
    const onExit = mocks.listen.mock.calls.find(([event]) => event === 'terminal-exit')![1] as (event: {
      payload: TerminalExitPayload
    }) => void
    act(() => onExit({ payload: { id: 'shell', code: 3, success: false } }))
    expect(await screen.findByText('Exited (3)')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Workspace' }).getAttribute('aria-description')).toBe('1 running')
    expect(document.querySelector('.ws-running')?.textContent).toBe('1')
  })
})

describe('workspace terminals', () => {
  it('runs Continue in app in a workspace terminal tab and refreshes after exit', async () => {
    const session = makeFixtureSessions()[0]!
    await renderDesktopWithSessions([session])
    click('Continue in app')
    await waitFor(() =>
      expect(mocks.terminalStart).toHaveBeenCalledWith({
        tool: 'claude',
        args: ['--resume', 'claude-auth'],
        cwd: '/work/shop-api',
        cols: 80,
        rows: 24,
      }),
    )
    await waitFor(() => expect(document.querySelector('.ws-pane:not([hidden]) .terminal-body')).toBeTruthy())
    expect(screen.getAllByText(session.title).length).toBeGreaterThan(0)
    const exitCall = mocks.listen.mock.calls.find(([event]) => event === 'terminal-exit')
    expect(exitCall).toBeTruthy()
    const onExit = exitCall![1] as (event: { payload: TerminalExitPayload }) => void
    await act(async () => {
      onExit({ payload: { id: 'term-1', code: 0, success: true } })
    })
    await waitFor(() => expect(mocks.listLogFiles).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('Exited (0)')).toBeTruthy()
  })

  it('shows launch errors in a workspace terminal', async () => {
    mocks.terminalStart.mockRejectedValue(new Error('claude CLI was not found on PATH'))
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])
    click('Continue in app')
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Could not start')
    expect(alert.textContent).toContain('claude CLI was not found on PATH')
  })
})

describe('local snapshots', () => {
  it('shows the first-scan prompt and remembers the dismissal', async () => {
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])

    await waitFor(() => expect(screen.getByText(/Agent logs can be cleaned up automatically/)).toBeTruthy())
    expect(screen.queryByText(/Source logs are about/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByText(/Agent logs can be cleaned up automatically/)).toBeNull()
    expect(localStorage.getItem('aa.snapshotPromptDismissed')).toBe('true')
    expect(mocks.saveSnapshots).not.toHaveBeenCalled()
  })

  it('reports when a local copy cannot be kept', async () => {
    mocks.saveSnapshots.mockResolvedValue({
      savedKeys: [],
      skipped: 1,
      pausedByLimit: false,
      storedBytes: 0,
      maxBytes: 2 * 1024 * 1024 * 1024,
    })
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])
    fireEvent.click(screen.getByRole('button', { name: 'Back up session' }))
    expect(await screen.findByText(/1 session could not be kept/)).toBeTruthy()
  })

  it('configures auto snapshots and the limit, saves all, and clears all', async () => {
    mocks.snapshotStats.mockResolvedValue({
      count: 1,
      sourceBytes: 2048,
      storedBytes: 1024,
      updatedAt: '2026-12-22T00:00:00Z',
    })
    mocks.saveSnapshots.mockResolvedValue({
      savedKeys: ['/logs/real-1.jsonl'],
      skipped: 0,
      pausedByLimit: false,
      storedBytes: 1024,
      maxBytes: 2 * 1024 * 1024 * 1024,
    })
    await renderDesktopWithSessions([makeFixtureSessions()[0]!])
    chooseSetting('Session backups')
    const dialog = await screen.findByRole('dialog', { name: 'Session backups' })

    const auto = within(dialog).getByRole('checkbox', { name: /Back up new sessions automatically/ })
    fireEvent.click(auto)
    await waitFor(() =>
      expect(mocks.snapshotSetSettings).toHaveBeenCalledWith({ autoEnabled: true, maxBytes: 2 * 1024 * 1024 * 1024 }),
    )

    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'unlimited' } })
    await waitFor(() => expect(mocks.snapshotSetSettings).toHaveBeenCalledWith({ autoEnabled: true, maxBytes: null }))

    fireEvent.click(within(dialog).getByRole('button', { name: 'Back up all sessions' }))
    const saveConfirm = within(dialog).getByRole('alertdialog')
    expect(within(saveConfirm).getByText(/Back up 1 complete session/)).toBeTruthy()
    expect(within(saveConfirm).queryByText(/10\.0 MB/)).toBeNull()
    fireEvent.click(within(saveConfirm).getByRole('button', { name: 'Back up all sessions' }))
    await waitFor(() => expect(mocks.saveSnapshots).toHaveBeenCalled())
    const call = mocks.saveSnapshots.mock.calls[0]!
    expect((call[0] as unknown[]).length).toBe(1)
    expect(call[1]).toBe(false)
    expect(await screen.findByText('Saved 1 backup: 2.00 KB source text, 1.00 KB used.')).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete all backups' }))
    const clearConfirm = within(dialog).getByRole('alertdialog')
    fireEvent.click(within(clearConfirm).getByRole('button', { name: 'Delete all backups' }))
    await waitFor(() => expect(mocks.clearSnapshots).toHaveBeenCalled())
    expect(await screen.findByText('Deleted all local backups.')).toBeTruthy()
  })

  it('disables resume for snapshot-only sessions and allows deleting the copy', async () => {
    const session = makeFixtureSessions()[0]!
    mocks.listLogFiles.mockResolvedValue([
      { agent: session.agent, path: session.filePath, stamp: 'snapshot:1:2', snapshot: true },
    ])
    mocks.loadCacheSnapshot.mockResolvedValue({ summaries: [], sources: [] })
    mocks.readLogFile.mockResolvedValue('raw log text')
    mocks.listSnapshotKeys.mockResolvedValue([session.filePath])
    mocks.snapshotStats.mockResolvedValue({
      count: 1,
      sourceBytes: 100,
      storedBytes: 50,
      updatedAt: '2026-12-22T00:00:00Z',
    })
    mockParseSession(session)
    await renderDesktop(null)
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Export this session' }) as HTMLButtonElement).disabled).toBe(false),
    )
    expect(mocks.readLogFile).toHaveBeenCalledWith(session.filePath, true)
    expect(screen.queryByRole('button', { name: 'Resume in terminal' })).toBeNull()
    expect(screen.getByText('Backup (source log removed)')).toBeTruthy()
    expect(screen.getByText('The source log is no longer available, so terminal resume is disabled.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Delete backup' }))
    await waitFor(() => expect(mocks.deleteSnapshot).toHaveBeenCalledWith(session.filePath))
  })
})
