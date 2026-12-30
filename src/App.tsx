import {
  Suspense,
  lazy,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { open } from '@tauri-apps/plugin-dialog'
import { listen } from '@tauri-apps/api/event'
import { AGENTS, type AgentId, type AgentSession, type SessionSummary, type SourceFile } from './lib/types'
import { PARSER_VERSION, mergeSummaries, reconcile, searchableText, sessionToSummary } from './lib/cache'
import {
  cacheSessions,
  clearSnapshots,
  deleteSnapshot,
  detectMcpClients,
  listLogFiles,
  listSnapshotKeys,
  loadCacheSnapshot,
  mcpConnectClient,
  mcpConnectionState,
  mcpDisconnectClient,
  mcpPrepareCli,
  mcpReadClientConfig,
  mcpWriteClientConfig,
  openInTerminal,
  pruneCache,
  readLogFile,
  saveSnapshots,
  searchMessages,
  snapshotGetSettings,
  snapshotSetSettings,
  snapshotStats,
  terminalStart,
  terminalStop,
  writeExport,
  type CacheSessionInput,
  type CacheWriteInput,
  type MessageHit,
  type SnapshotSaveInput,
  type SnapshotSettings,
  type SnapshotStats,
} from './lib/backend'
import { formatBytes } from './lib/format'
import { createParsePool, type ParsePool } from './lib/parsePool'
import { chipAgents } from './lib/agentFilters'
import { exportFileName, exportFileNames, indexMarkdown, sessionToMarkdown } from './lib/export'
import { renderMarkdown } from './lib/markdown'
import { createT, detectLang, localeFor, persistLang, type Lang, type TFunc } from './lib/i18n'
import { checkForUpdate, installUpdate, isDesktop, type UpdateSummary } from './lib/updater'
import { canDismissUpdate, initialUpdateFlow, isUpdateBusy, updateFlowReducer } from './lib/updateFlow'
import { selectUpdateNotes } from './lib/updateNotes'
import { APP_VERSION } from './lib/version'
import { setTrayLocale } from './lib/tray'
import { isWindowsDesktop } from './lib/window'
import { isExternalHref, openExternalHref } from './lib/open'
import { Guide, type GuideAction } from './components/Guide'
import { dismissGuide, firstVisit, initialSidebarCollapsed, persistSidebarCollapsed } from './lib/sidebarState'
import { initialAboutStarDismissed, persistAboutStarDismissed } from './lib/aboutState'
import { copyCommand, currentPlatform, resumeCommand } from './lib/resume'
import { buildSourceDiagnostics, type SourceAttempt, type SourceDiagnostics } from './lib/sourceDiagnostics'
import type { TerminalExitPayload, TerminalLaunchSpec, TerminalSessionState } from './lib/terminal'
import { MCP_CLIENT_IDS, mcpClients } from './lib/mcpClients'
import { inspectOpenCodeConfig, updateOpenCodeConfig, type OpenCodeVariant } from './lib/openCodeConfig'
import { inspectMcpServersConfig, updateMcpServersConfig } from './lib/mcpJsonConfig'
import { AboutDialog } from './components/AboutDialog'
import { ContextMenu } from './components/ContextMenu'
import { AgentIcon } from './components/AgentIcon'
import { MessageImages } from './components/MessageImages'
import { userTimes } from './lib/rewind'
import { SnapshotsDialog } from './components/SnapshotsDialog'
import { SourcesDialog } from './components/SourcesDialog'
import Workspace, { type ResumeTask, type WorkspaceHandle } from './components/Workspace'
import { initialNavigation, navigate } from './lib/workspace'
import {
  DEFAULT_VIEWER_FILTERS,
  filterVisibleMessages,
  hasMeaningfulThinking,
  initialViewerFilters,
  isHiddenByViewerFilters,
  persistHideThinking,
  persistHideToolCalls,
  revealFiltersForMessage,
  type ViewerFilters,
} from './lib/viewerFilter'
import './styles.css'

type ScanStatus =
  | { kind: 'scanning'; done: number; total: number }
  | { kind: 'done'; sessions: number; files: number; issues: number }
  | { kind: 'error'; error: string }
  | null

interface ResultView {
  key: string
  sessionId: string
  messageId: string
  messageIndex: number
  snippet: string
  title: string
  agent: AgentId
}

function SettingsIcon({ path }: { path: string }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.65"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  )
}

function subscribeWindowWidth(refresh: () => void) {
  window.addEventListener('resize', refresh)
  return () => window.removeEventListener('resize', refresh)
}

const MAX_LOADED_SESSIONS = 8
const AGENT_IDS = Object.keys(AGENTS) as AgentId[]
const JSON_MCP_CLIENTS = new Set(['claude', 'grok-desktop', 'kimi', 'gemini', 'copilot'])
const SNAPSHOT_PROMPT_KEY = 'aa.snapshotPromptDismissed'
const TerminalPanel = lazy(() =>
  import('./components/TerminalPanel').then((module) => ({ default: module.TerminalPanel })),
)

const TERMINAL_HEIGHT_KEY = 'aa.terminalHeight'

function initialTerminalHeight(): number {
  try {
    const value = Number(localStorage.getItem(TERMINAL_HEIGHT_KEY))
    if (Number.isFinite(value) && value > 0) return Math.min(Math.max(value, 180), 640)
  } catch {
    /* ignore */
  }
  return 320
}

function persistTerminalHeight(value: number): void {
  try {
    localStorage.setItem(TERMINAL_HEIGHT_KEY, String(Math.round(value)))
  } catch {
    /* ignore */
  }
}

function initialSnapshotPromptDismissed(): boolean {
  try {
    return localStorage.getItem(SNAPSHOT_PROMPT_KEY) === 'true'
  } catch {
    return false
  }
}

function persistSnapshotPromptDismissed(): void {
  try {
    localStorage.setItem(SNAPSHOT_PROMPT_KEY, 'true')
  } catch {
    /* ignore */
  }
}

function snapshotSidecarPath(sourceKey: string, agent: AgentId): string | undefined {
  if (agent !== 'grok-build') return undefined
  if (!/[\\/](updates|chat_history)\.jsonl$/.test(sourceKey)) return undefined
  return sourceKey.replace(/([\\/])[^\\/]+$/, '$1summary.json')
}

function snapshotInputForSummary(summary: SessionSummary): SnapshotSaveInput {
  const sourceKey = summary.sourceKey ?? summary.filePath
  return {
    sourceKey,
    agent: summary.agent,
    sidecarPath: snapshotSidecarPath(sourceKey, summary.agent),
    originalStamp: summary.sourceStamp ?? '',
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

const DATE_FORMATTERS = new Map<string, Intl.DateTimeFormat>()

function formatDate(iso: string, locale: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  let formatter = DATE_FORMATTERS.get(locale)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
    DATE_FORMATTERS.set(locale, formatter)
  }
  return formatter.format(d)
}

type TFn = ReturnType<typeof createT>

const MessageBody = memo(function MessageBody({ text }: { text: string }) {
  const html = useMemo(() => renderMarkdown(text), [text])
  return <div className="msg-body" dangerouslySetInnerHTML={{ __html: html }} />
})

const MessageItem = memo(function MessageItem({
  message: m,
  prefix,
  t,
  locale,
  hideTools = false,
  hideThinking = false,
}: {
  prefix: string
  message: AgentSession['messages'][number]
  t: TFn
  locale: string
  hideTools?: boolean
  hideThinking?: boolean
}) {
  if (m.role === 'tool') {
    if (hideTools) return null
    if (!m.toolName && !m.text && !m.toolInput && !m.images?.length) return null
    return (
      <div className="msg" id={`${prefix}msg-${m.id}`}>
        <details className="tool-card">
          <summary>
            🔧 {t('tool')}: {m.toolName ?? t('tool')} {m.timestamp ? `· ${formatDate(m.timestamp, locale)}` : ''}
          </summary>
          {m.toolInput && <pre>{m.toolInput}</pre>}
          {m.text && <div dangerouslySetInnerHTML={{ __html: renderMarkdown(m.text) }} />}
          {m.images && m.images.length > 0 && <MessageImages images={m.images} t={t} />}
        </details>
      </div>
    )
  }
  const hasText = m.text.trim().length > 0
  const hasImages = (m.images?.length ?? 0) > 0
  const hasVisibleThinking = hasMeaningfulThinking(m) && !hideThinking
  const showToolCard = !hideTools && Boolean(m.toolName)
  const showNoText = !hasText && !hasVisibleThinking && !hasImages && !(hideTools && m.toolName) && !showToolCard
  return (
    <div className={`msg ${m.role}`} id={`${prefix}msg-${m.id}`}>
      <div className="msg-head">
        <span className="msg-role">
          {m.role === 'user'
            ? `👤 ${t('roleYou')}`
            : m.role === 'system'
              ? `ℹ️ ${t('roleNote')}`
              : `🤖 ${t('roleAssistant')}`}
        </span>
        {m.timestamp && <span className="msg-time">{formatDate(m.timestamp, locale)}</span>}
        {m.toolName && !hideTools && <span className="msg-time">{t('via', { name: m.toolName })}</span>}
      </div>
      {hasVisibleThinking && m.thinking && (
        <details className="thinking" style={{ marginBottom: 8 }}>
          <summary>{t('thinking')}</summary>
          <div dangerouslySetInnerHTML={{ __html: renderMarkdown(m.thinking) }} />
        </details>
      )}
      {hasText ? (
        <MessageBody text={m.text} />
      ) : showToolCard ? (
        <details className="tool-card" open>
          <summary>
            🔧 {t('tool')}: {m.toolName}
          </summary>
          {m.toolInput && <pre>{m.toolInput}</pre>}
        </details>
      ) : showNoText ? (
        <div className="msg-body" style={{ color: 'var(--muted)' }}>
          {t('noText')}
        </div>
      ) : null}
      {hasImages && <MessageImages images={m.images} t={t} />}
    </div>
  )
})

const INITIAL_MESSAGES = 80
const MESSAGE_BATCH = 200

/**
 * Render a conversation progressively: the first 80 messages paint
 * immediately, and a sentinel appends 200 more as it scrolls into view.
 * A search jump forces its target into the rendered range.
 */
function ConversationView({
  prefix = '',
  session,
  jumpTo,
  t,
  locale,
  filters,
  onShowAll,
}: {
  prefix?: string
  session: AgentSession
  jumpTo: string | null
  t: TFn
  locale: string
  filters: ViewerFilters
  onShowAll: () => void
}) {
  const [visible, setVisible] = useState(INITIAL_MESSAGES)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const { messages, hiddenToolMessages, hiddenThinkingBlocks } = useMemo(
    () => filterVisibleMessages(session.messages, filters),
    [filters, session.messages],
  )
  const jumpIndex = jumpTo ? messages.findIndex((m) => m.id === jumpTo) : -1
  const supported = typeof IntersectionObserver !== 'undefined'
  const shown = supported
    ? Math.min(messages.length, Math.max(visible, jumpIndex >= 0 ? jumpIndex + 1 : 0))
    : messages.length

  useEffect(() => {
    if (!supported || shown >= messages.length) return
    const el = sentinelRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible((current) => Math.min(messages.length, current + MESSAGE_BATCH))
        }
      },
      { rootMargin: '800px 0px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [supported, shown, messages.length])

  const statusParts: string[] = []
  if (filters.hideTools) statusParts.push(t('hiddenToolRecords', { n: hiddenToolMessages }))
  if (filters.hideThinking) statusParts.push(t('hiddenThinkingRecords', { n: hiddenThinkingBlocks }))
  const filterActive = filters.hideTools || filters.hideThinking
  const status = filterActive && (
    <div className="viewer-filter-status" role="status" aria-live="polite">
      {statusParts.join(' · ')}
    </div>
  )

  if (filterActive && messages.length === 0) {
    return (
      <>
        {status}
        <div className="empty filter-empty">
          <h2>{t('filteredEmptyTitle')}</h2>
          <p>{t('filteredEmptyBody')}</p>
          <button className="btn" onClick={onShowAll}>
            {t('showAllMessages')}
          </button>
        </div>
      </>
    )
  }

  return (
    <>
      {status}
      {messages.slice(0, shown).map((m) => (
        <MessageItem
          key={m.id}
          prefix={prefix}
          message={m}
          t={t}
          locale={locale}
          hideTools={filters.hideTools}
          hideThinking={filters.hideThinking}
        />
      ))}
      {shown < messages.length && <div ref={sentinelRef} className="load-sentinel" aria-hidden="true" />}
    </>
  )
}

function initialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem('aa.theme')
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    /* ignore */
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** Keep the most recent sessions, evicting the oldest except the active one. */
function rememberSession(
  previous: Map<string, AgentSession>,
  id: string,
  session: AgentSession,
  keepId: string,
): Map<string, AgentSession> {
  const next = new Map(previous)
  next.delete(id)
  next.set(id, session)
  for (const key of next.keys()) {
    if (next.size <= MAX_LOADED_SESSIONS) break
    if (key !== keepId) next.delete(key)
  }
  return next
}

async function readSidecarText(
  filePath: string,
  metaPath?: string,
  allowSnapshot = false,
): Promise<string | undefined> {
  const path =
    metaPath ??
    (/[\\/](updates|chat_history)\.jsonl$/.test(filePath)
      ? filePath.replace(/([\\/])[^\\/]+$/, '$1summary.json')
      : undefined)
  if (!path) return undefined
  try {
    return await readLogFile(path, allowSnapshot)
  } catch {
    return undefined
  }
}

function cacheSession(summary: SessionSummary): CacheSessionInput {
  return {
    sessionId: summary.id,
    agent: summary.agent,
    title: summary.title,
    project: summary.project,
    cwd: summary.cwd,
    startedAt: summary.startedAt,
    updatedAt: summary.updatedAt,
    messageCount: summary.messageCount,
    userMessageCount: summary.userMessageCount,
    codeBlockCount: summary.codeBlockCount,
    filePath: summary.filePath,
  }
}

const Insights = lazy(() => import('./components/Insights'))
interface ExportProgress {
  done: number
  total: number
}

interface ExportProgressStore {
  get: () => ExportProgress | null
  set: (next: ExportProgress | null) => void
  subscribe: (listener: () => void) => () => void
}

function createExportProgressStore(): ExportProgressStore {
  let value: ExportProgress | null = null
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set: (next) => {
      if (next === value) return
      value = next
      for (const listener of listeners) listener()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/** Progress lives outside App state so each exported file cannot re-render the transcript. */
function ExportProgressNotice({ store, t }: { store: ExportProgressStore; t: TFunc }) {
  const progress = useSyncExternalStore(store.subscribe, store.get)
  if (!progress) return null
  return <div className="notice">{t('exporting', { done: progress.done, total: progress.total })}</div>
}

export default function App() {
  const [lang, setLang] = useState<Lang>(detectLang)
  /** Cached session summaries: the sidebar renders from these, never from full messages. */
  const [summaries, setSummaries] = useState<SessionSummary[]>([])
  /** Full conversations loaded on demand, most recent last (LRU). */
  const [loadedSessions, setLoadedSessions] = useState<Map<string, AgentSession>>(() => new Map())
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  // Agents whose log files exist on this machine. `null` means "not scanned
  // yet", which is different from "scanned and found nothing" (empty set).
  const [detectedAgents, setDetectedAgents] = useState<Set<AgentId> | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [remoteHits, setRemoteHits] = useState<MessageHit[]>([])
  const [searching, setSearching] = useState(false)
  const [agentFilter, setAgentFilter] = useState<AgentId | 'all'>('all')
  const [theme, setTheme] = useState<'light' | 'dark'>(initialTheme)
  const [narrowExpanded, setNarrowExpanded] = useState(false)
  const width = useSyncExternalStore(subscribeWindowWidth, () => window.innerWidth)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(initialSidebarCollapsed)
  const [guide, setGuide] = useState<'first' | 'manual' | null>(() => (isDesktop() && firstVisit() ? 'first' : null))
  const [aboutOpen, setAboutOpen] = useState(false)
  const [aboutStarDismissed, setAboutStarDismissed] = useState(initialAboutStarDismissed)
  const [navigation, go] = useReducer(navigate, initialNavigation)
  const { page } = navigation
  const [listHidden, setListHidden] = useState(false)
  const [archiveProject, setArchiveProject] = useState('')
  const [scope, setScope] = useState<{ matches: Map<string, number>; range: string } | null>(null)
  const [insightTarget, setInsightTarget] = useState<{ id: string; time: number } | null>(null)
  const [snapshotsOpen, setSnapshotsOpen] = useState(false)
  const [sourcesOpen, setSourcesOpen] = useState(false)
  const [sourceDiagnostics, setSourceDiagnostics] = useState<SourceDiagnostics | null>(null)
  const [snapshotDialogConfirm, setSnapshotDialogConfirm] = useState(false)
  const [snapshotSettings, setSnapshotSettingsState] = useState<SnapshotSettings | null>(null)
  const [snapshotStatsState, setSnapshotStatsState] = useState<SnapshotStats | null>(null)
  const [snapshotKeys, setSnapshotKeys] = useState<Set<string>>(() => new Set())
  const [snapshotOnlyKeys, setSnapshotOnlyKeys] = useState<Set<string>>(() => new Set())
  const [snapshotLoaded, setSnapshotLoaded] = useState(false)
  const [snapshotBusy, setSnapshotBusy] = useState(false)
  const [snapshotPromptDismissed, setSnapshotPromptDismissed] = useState(initialSnapshotPromptDismissed)
  const [snapshotNotice, setSnapshotNotice] = useState<string | null>(null)
  const [snapshotError, setSnapshotError] = useState<string | null>(null)
  const [workspaceResume, setWorkspaceResume] = useState<ResumeTask | null>(null)
  const workspace = useRef<WorkspaceHandle>(null)
  const workspaceExit = useRef<((event: TerminalExitPayload) => void) | null>(null)

  const [terminal, setTerminal] = useState<TerminalSessionState | null>(null)
  const [terminalHeight, setTerminalHeight] = useState(initialTerminalHeight)
  const [includeTools, setIncludeTools] = useState(false)
  const [viewerFilters, setViewerFilters] = useState(initialViewerFilters)
  const [scanStatus, setScanStatus] = useState<ScanStatus>(null)
  const [statusNoticeDismissed, setStatusNoticeDismissed] = useState(false)
  const [jumpTo, setJumpTo] = useState<string | null>(null)
  const jumpToRef = useRef<string | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [exportNotice, setExportNotice] = useState<string | null>(null)
  const [exportBusy, setExportBusy] = useState(false)
  const [mcpOpen, setMcpOpen] = useState(false)
  const [mcpCli, setMcpCli] = useState<string | null>(null)
  const [mcpDetected, setMcpDetected] = useState<Set<string>>(new Set())
  const [mcpOpencode, setMcpOpencode] = useState<{ path: string; variant: OpenCodeVariant } | null>(null)
  const [mcpConnected, setMcpConnected] = useState<Set<string>>(new Set())
  const [mcpConfirmId, setMcpConfirmId] = useState<string | null>(null)
  const [mcpBusy, setMcpBusy] = useState<string | null>(null)
  const [mcpError, setMcpError] = useState<string | null>(null)
  const [mcpNotice, setMcpNotice] = useState<string | null>(null)
  const [mcpCopied, setMcpCopied] = useState<string | null>(null)
  const [progressStore] = useState(createExportProgressStore)
  const [updateFlow, dispatchUpdate] = useReducer(updateFlowReducer, initialUpdateFlow)
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const aboutTriggerRef = useRef<HTMLElement | null>(null)
  const updateDialogRef = useRef<HTMLDivElement>(null)
  const scannedOnce = useRef(false)
  const updateCheckStarted = useRef(false)
  const updateRequestId = useRef(0)
  const exportBusyRef = useRef(false)
  const terminalLaunchToken = useRef(0)
  const poolRef = useRef<ParsePool | null>(null)
  const loadingRef = useRef<string | null>(null)
  const loadToken = useRef(0)
  const loadedRef = useRef(loadedSessions)

  useEffect(() => {
    loadedRef.current = loadedSessions
  }, [loadedSessions])

  // Export success can be a long, path-heavy message. Let it stay long enough
  // to read, then clear itself so it never becomes permanent chrome.
  useEffect(() => {
    if (!exportNotice) return
    const timer = window.setTimeout(() => setExportNotice(null), 8000)
    return () => window.clearTimeout(timer)
  }, [exportNotice])

  useEffect(() => {
    if (!mcpCopied) return
    const timer = window.setTimeout(() => setMcpCopied(null), 2000)
    return () => window.clearTimeout(timer)
  }, [mcpCopied])

  useEffect(() => {
    if (!snapshotNotice) return
    const timer = window.setTimeout(() => setSnapshotNotice(null), 8000)
    return () => window.clearTimeout(timer)
  }, [snapshotNotice])

  useEffect(() => {
    persistTerminalHeight(terminalHeight)
  }, [terminalHeight])

  const refreshSnapshotState = useCallback(async () => {
    if (!isDesktop()) return
    try {
      const [settings, stats, keys] = await Promise.all([snapshotGetSettings(), snapshotStats(), listSnapshotKeys()])
      setSnapshotSettingsState(settings)
      setSnapshotStatsState(stats)
      setSnapshotKeys(new Set(keys))
    } catch {
      /* snapshots are optional; a read failure must not break scanning */
    } finally {
      setSnapshotLoaded(true)
    }
  }, [])

  const t = useMemo(() => createT(lang), [lang])
  const locale = localeFor(lang)
  // Parsers store an English sentinel when a log has no cwd; translate it at
  // the display layer without changing the index or exported records.
  const projectLabel = useCallback(
    (project: string) => (project === 'Unknown project' ? t('unknownProject') : project),
    [t],
  )
  const plural = useCallback(
    (n: number, word: string) => (lang === 'zh' ? String(n) : `${n} ${word}${n === 1 ? '' : 's'}`),
    [lang],
  )

  const getPool = useCallback(() => {
    if (!poolRef.current) poolRef.current = createParsePool()
    return poolRef.current
  }, [])

  useEffect(
    () => () => {
      poolRef.current?.dispose()
      poolRef.current = null
    },
    [],
  )

  const selectedSummary = useMemo(() => summaries.find((s) => s.id === selectedId) ?? null, [summaries, selectedId])
  const selectedSourceKey = selectedSummary ? (selectedSummary.sourceKey ?? selectedSummary.filePath) : null
  const selectedSnapshotOnly = selectedSourceKey ? snapshotOnlyKeys.has(selectedSourceKey) : false
  const selectedHasSnapshot = selectedSourceKey ? snapshotKeys.has(selectedSourceKey) : false

  const selectedSession = useMemo(
    () => (selectedId ? (loadedSessions.get(selectedId) ?? null) : null),
    [selectedId, loadedSessions],
  )

  const selectedResume = useMemo(() => {
    if (!selectedSummary || selectedSnapshotOnly) return null
    return resumeCommand(
      {
        id: selectedSummary.id,
        agent: selectedSummary.agent,
        cwd: selectedSummary.cwd,
        filePath: selectedSummary.filePath,
      },
      currentPlatform(),
    )
  }, [selectedSummary, selectedSnapshotOnly])

  const resumeSelected = useCallback(async () => {
    if (!selectedSummary || !selectedResume) return
    try {
      await openInTerminal(selectedResume.cwd, selectedResume.command)
      setExportNotice(t('resumeOpened', { cwd: selectedResume.cwd }))
    } catch {
      const copied = await copyCommand(selectedResume.command)
      setExportNotice(copied ? t('resumeFailedCopied') : t('resumeFailed'))
    }
  }, [selectedSummary, selectedResume, t])

  const copyResumeSelected = useCallback(async () => {
    if (!selectedResume) return
    const copied = await copyCommand(selectedResume.command)
    setExportNotice(copied ? t('resumeCopied') : t('resumeFailed'))
  }, [selectedResume, t])

  const openMcpPanel = useCallback(async () => {
    if (!isDesktop()) return
    setMcpOpen(true)
    setMcpError(null)
    setMcpNotice(null)
    setMcpConfirmId(null)
    try {
      const path = await mcpPrepareCli()
      setMcpCli(path)
      const [detected, opencodeInfo, states] = await Promise.all([
        detectMcpClients(),
        mcpReadClientConfig('opencode').catch(() => null),
        Promise.all(
          MCP_CLIENT_IDS.map(async (id) => {
            if (id === 'opencode') return [id, null] as const
            try {
              if (JSON_MCP_CLIENTS.has(id)) {
                const info = await mcpReadClientConfig(id)
                return [id, inspectMcpServersConfig(info.content).connected] as const
              }
              return [id, await mcpConnectionState(id)] as const
            } catch {
              return [id, false] as const
            }
          }),
        ),
      ])
      const inspection = inspectOpenCodeConfig(opencodeInfo?.content)
      setMcpOpencode(opencodeInfo ? { path: opencodeInfo.path, variant: inspection.variant } : null)
      setMcpDetected(new Set(detected))
      setMcpConnected(
        new Set([
          ...states.filter(([, ok]) => ok === true).map(([id]) => id),
          ...(inspection.connected ? ['opencode'] : []),
        ]),
      )
    } catch (e) {
      // Keep manual snippets useful even when the bundled CLI is missing
      // (for example a direct `tauri dev` run without building the sidecar).
      setMcpCli('aa')
      setMcpDetected(new Set())
      setMcpOpencode(null)
      setMcpConnected(new Set())
      setMcpError(errorMessage(e))
    }
  }, [])

  const connectMcp = useCallback(
    async (id: string) => {
      setMcpBusy(id)
      setMcpError(null)
      setMcpNotice(null)
      setMcpConfirmId(null)
      try {
        if (id === 'opencode') {
          const path = await mcpPrepareCli()
          const info = await mcpReadClientConfig('opencode')
          const updated = updateOpenCodeConfig(info.content, path, 'connect')
          const written = updated.changed ? await mcpWriteClientConfig('opencode', updated.text) : null
          const configPath = written?.path ?? info.path
          setMcpCli(path)
          setMcpOpencode({ path: configPath, variant: updated.variant })
          setMcpConnected((prev) => new Set(prev).add('opencode'))
          setMcpNotice(`${t('mcpConnected', { path: configPath })} ${t('mcpRestartHint')}`)
          return
        }
        if (JSON_MCP_CLIENTS.has(id)) {
          const path = await mcpPrepareCli()
          const info = await mcpReadClientConfig(id)
          const updated = updateMcpServersConfig(info.content, path, 'connect')
          const written = updated.changed ? await mcpWriteClientConfig(id, updated.text) : null
          const configPath = written?.path ?? info.path
          setMcpCli(path)
          setMcpConnected((prev) => new Set(prev).add(id))
          setMcpNotice(`${t('mcpConnected', { path: configPath })} ${t('mcpRestartHint')}`)
          return
        }
        const result = await mcpConnectClient(id)
        setMcpCli(result.path)
        setMcpConnected((prev) => new Set(prev).add(id))
        setMcpNotice(`${t('mcpConnected', { path: result.configPath })} ${t('mcpRestartHint')}`)
      } catch (e) {
        setMcpError(t('mcpConnectFailed', { error: errorMessage(e) }))
      } finally {
        setMcpBusy(null)
      }
    },
    [t],
  )

  const disconnectMcp = useCallback(
    async (id: string) => {
      setMcpBusy(id)
      setMcpError(null)
      setMcpNotice(null)
      try {
        if (id === 'opencode') {
          const info = await mcpReadClientConfig('opencode')
          const updated = updateOpenCodeConfig(info.content, '', 'disconnect')
          if (updated.changed) await mcpWriteClientConfig('opencode', updated.text)
          setMcpOpencode({ path: info.path, variant: updated.variant })
          setMcpConnected((prev) => {
            const next = new Set(prev)
            next.delete('opencode')
            return next
          })
          setMcpNotice(t('mcpDisconnected', { path: info.path }))
          return
        }
        if (JSON_MCP_CLIENTS.has(id)) {
          const info = await mcpReadClientConfig(id)
          const updated = updateMcpServersConfig(info.content, '', 'disconnect')
          if (updated.changed) await mcpWriteClientConfig(id, updated.text)
          setMcpConnected((prev) => {
            const next = new Set(prev)
            next.delete(id)
            return next
          })
          setMcpNotice(t('mcpDisconnected', { path: info.path }))
          return
        }
        const result = await mcpDisconnectClient(id)
        setMcpConnected((prev) => {
          const next = new Set(prev)
          next.delete(id)
          return next
        })
        setMcpNotice(t('mcpDisconnected', { path: result.configPath }))
      } catch (e) {
        setMcpError(t('mcpDisconnectFailed', { error: errorMessage(e) }))
      } finally {
        setMcpBusy(null)
      }
    },
    [t],
  )

  const mcpEntries = useMemo(
    () =>
      mcpCli
        ? mcpClients(mcpCli, currentPlatform(), {
            openCodeVariant: mcpOpencode?.variant,
            openCodeConfigPath: mcpOpencode?.path,
          })
        : [],
    [mcpCli, mcpOpencode],
  )

  const copyMcp = useCallback(async (key: string, text: string) => {
    const ok = await copyCommand(text)
    if (ok) setMcpCopied(key)
  }, [])

  // Union of discovered files and cached summaries: sources with zero
  // sessions still count as detected, and cached rows keep their chip
  // visible until a background re-parse finishes.
  const availableAgents = useMemo(() => {
    const agents = new Set<AgentId>(detectedAgents ?? [])
    for (const summary of summaries) agents.add(summary.agent)
    return agents
  }, [detectedAgents, summaries])

  const chipIds = useMemo(() => chipAgents(detectedAgents, agentFilter, AGENT_IDS), [detectedAgents, agentFilter])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('aa.theme', theme)
    } catch {
      /* ignore */
    }
  }, [theme])

  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
    document.title = 'Agent Archive'
    void setTrayLocale(lang)
  }, [lang])

  useEffect(() => {
    persistHideToolCalls(viewerFilters.hideTools)
  }, [viewerFilters.hideTools])

  useEffect(() => {
    persistHideThinking(viewerFilters.hideThinking)
  }, [viewerFilters.hideThinking])

  useEffect(() => {
    persistSidebarCollapsed(sidebarCollapsed)
  }, [sidebarCollapsed])

  // Links inside transcripts must never navigate the webview. Opening a URL in
  // place replaces the whole app with the target page (and there is no browser
  // back button), so send http(s)/mailto/tel links to the OS and block other
  // non-anchor links entirely. In-page `#fragment` links keep working.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target
      if (!(target instanceof Element)) return
      const anchor = target.closest('a[href]')
      if (!(anchor instanceof HTMLAnchorElement)) return
      const href = anchor.getAttribute('href')?.trim() ?? ''
      if (!href || href.startsWith('#')) return
      e.preventDefault()
      e.stopPropagation()
      if (isExternalHref(href)) {
        void openExternalHref(href).catch(() => {
          // If the OS has no handler, keep the app intact instead of navigating.
        })
      }
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  // Export all always means every session in the active data set, even when
  // an agent chip is narrowing the sidebar list.
  const orderedSessions = useMemo(
    () => [...summaries].toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [summaries],
  )

  const folders = useMemo(() => [...new Set(orderedSessions.map((s) => s.cwd).filter(Boolean))], [orderedSessions])
  const workspaceSessions = useMemo(
    () => orderedSessions.filter((s) => !snapshotOnlyKeys.has(s.sourceKey ?? s.filePath)),
    [orderedSessions, snapshotOnlyKeys],
  )

  const filtered = useMemo(
    () =>
      orderedSessions.filter(
        (s) =>
          (!scope || scope.matches.has(s.id)) &&
          (!archiveProject || s.cwd === archiveProject) &&
          (agentFilter === 'all' || s.agent === agentFilter),
      ),
    [orderedSessions, scope, archiveProject, agentFilter],
  )
  const matchingIds = useMemo(
    () => (scope || archiveProject || agentFilter !== 'all' ? new Set(filtered.map((s) => s.id)) : null),
    [scope, archiveProject, agentFilter, filtered],
  )
  const grouped = useMemo(() => {
    const map = new Map<string, SessionSummary[]>()
    for (const s of filtered) {
      const list = map.get(s.project) ?? []
      list.push(s)
      map.set(s.project, list)
    }
    return [...map.entries()]
  }, [filtered])

  // Desktop search runs in SQLite FTS. Debounce and drop stale responses so
  // typing never blocks the UI or shows results for an older query.
  useEffect(() => {
    const q = query.trim()
    if (!q || !isDesktop()) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      setSearching(true)
      void searchMessages(q, 100)
        .then((hits) => {
          if (!cancelled) setRemoteHits(hits)
          return undefined
        })
        .catch(() => {
          if (!cancelled) setRemoteHits([])
          return undefined
        })
        .finally(() => {
          if (!cancelled) setSearching(false)
        })
    }, 180)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query])

  const results = useMemo<ResultView[]>(
    () =>
      remoteHits
        .filter((h) => !matchingIds || matchingIds.has(h.sessionId))
        .map((h) => ({
          key: `${h.sessionId}:${h.messageId}:${h.messageIndex}`,
          sessionId: h.sessionId,
          messageId: h.messageId,
          messageIndex: h.messageIndex,
          snippet: h.snippet,
          title: h.title,
          agent: h.agent,
        })),
    [remoteHits, matchingIds],
  )

  /**
   * Load summaries from the SQLite cache, then re-parse only changed sources.
   * Read-only: files are read through the Rust allow-list, parsing stays in
   * TypeScript, and each batch is written to the disposable local cache.
   */
  const scanReal = useCallback(
    async (force = false) => {
      if (!isDesktop()) {
        setScanStatus(null)
        return
      }
      setStatusNoticeDismissed(false)
      setScanStatus({ kind: 'scanning', done: 0, total: 0 })
      setLoadError(null)
      try {
        const [files, snapshot, snapKeys, snapStats, snapSettings] = await Promise.all([
          listLogFiles(),
          loadCacheSnapshot(),
          listSnapshotKeys().catch(() => [] as string[]),
          snapshotStats().catch(() => null),
          snapshotGetSettings().catch(() => null),
        ])
        setSnapshotKeys(new Set(snapKeys))
        setSnapshotStatsState(snapStats)
        setSnapshotSettingsState(snapSettings)
        setSnapshotLoaded(true)
        setSnapshotOnlyKeys(new Set(files.filter((file) => file.snapshot).map((file) => file.path)))
        const detected = new Set<AgentId>()
        for (const file of files) detected.add(file.agent)
        for (const summary of snapshot.summaries) detected.add(summary.agent)
        setDetectedAgents(detected)

        if (files.length === 0) {
          setSummaries([])
          setLoadedSessions(new Map())
          setSelectedId(null)
          setSourceDiagnostics(null)
          setScanStatus(null)
          return
        }

        const reconciled = reconcile(files, snapshot.summaries, snapshot.sources)
        const initial = reconciled.visible
        const dirty = force ? files : reconciled.dirty
        setSummaries(initial)
        setSelectedId((current) =>
          current && initial.some((s) => s.id === current) ? current : (initial[0]?.id ?? null),
        )
        void pruneCache(reconciled.keepSourceKeys).catch(() => {})

        const indexedSourceKeys = new Set(initial.map((s) => s.sourceKey ?? s.filePath))
        if (dirty.length === 0) {
          const diagnostics = buildSourceDiagnostics(files, indexedSourceKeys, new Map())
          setSourceDiagnostics(diagnostics)
          setScanStatus({
            kind: 'done',
            sessions: initial.length,
            files: files.length,
            issues: diagnostics.issues.length,
          })
          return
        }

        const initialByKey = new Map(initial.map((s) => [s.sourceKey ?? s.filePath, s]))
        const sessionIds = new Set(initial.map((s) => s.id))
        const autoCandidates: SnapshotSaveInput[] = []
        const attempts = new Map<string, SourceAttempt>()
        const total = dirty.length
        let done = 0
        let next = 0
        let pending: CacheWriteInput[] = []
        // Serialize cache batches: one writer avoids SQLite lock contention.
        let chain: Promise<void> = Promise.resolve()

        const flush = (): Promise<void> => {
          if (pending.length === 0) return chain
          const batch = pending
          pending = []
          chain = chain
            .then(() => cacheSessions(batch).then(() => undefined))
            .catch(() => {
              // A failed cache write must not stop the scan; source logs are
              // untouched and the next launch will retry.
              return undefined
            })
          return chain
        }

        const makeWrite = (
          file: SourceFile,
          session: AgentSession | null,
          skippedLines: number,
          ok: boolean,
        ): { write: CacheWriteInput; summary: SessionSummary | null } => {
          const summary = session
            ? sessionToSummary(session, {
                sourceKey: file.path,
                sourceStamp: file.stamp,
                parserVersion: PARSER_VERSION,
              })
            : null
          return {
            summary,
            write: {
              sourceKey: file.path,
              sourceStamp: file.stamp,
              parserVersion: PARSER_VERSION,
              ok,
              skippedLines,
              session: summary && session ? { ...cacheSession(summary), userTimes: userTimes(session.messages) } : null,
              messages: session
                ? session.messages.map((m, index) => ({
                    messageId: m.id,
                    messageIndex: index,
                    role: m.role,
                    text: searchableText(m),
                  }))
                : [],
            },
          }
        }

        const worker = async () => {
          while (next < dirty.length) {
            const file = dirty[next++]
            let session: AgentSession | null = null
            let skippedLines = 0
            let ok = true
            let stage: 'read' | 'parse' = 'read'
            try {
              const text = await readLogFile(file.path, file.snapshot === true)
              const sidecarText =
                file.agent === 'grok-build'
                  ? await readSidecarText(file.path, file.metaPath, file.snapshot === true)
                  : undefined
              stage = 'parse'
              const result = await getPool().parse({
                agent: file.agent,
                text,
                filePath: file.path,
                options: sidecarText ? { sidecarText } : undefined,
              })
              session = result.session
              skippedLines = result.skippedLines
              attempts.set(file.path, {
                stage: 'parse',
                ok: true,
                hasSession: Boolean(session),
                skippedLines,
              })
            } catch (e) {
              // Unreadable/oversize source: remember the stamp so it is not
              // retried on every launch. Manual Rescan forces a retry.
              ok = false
              attempts.set(file.path, {
                stage,
                ok: false,
                hasSession: false,
                skippedLines,
                error: errorMessage(e),
              })
            }

            const { write, summary } = makeWrite(file, session, skippedLines, ok)
            // Do not cache a read failure: leaving source_state untouched keeps
            // the previous summary visible and retries on the next launch.
            if (ok) pending.push(write)
            if (ok && summary && !file.snapshot) {
              autoCandidates.push({
                sourceKey: file.path,
                agent: file.agent,
                sidecarPath: file.metaPath ?? snapshotSidecarPath(file.path, file.agent),
                originalStamp: file.stamp,
              })
            }

            const previous = initialByKey.get(file.path)
            if (summary) {
              indexedSourceKeys.add(file.path)
              sessionIds.add(summary.id)
              if (previous && previous.id !== summary.id) {
                sessionIds.delete(previous.id)
                setSummaries((prev) =>
                  mergeSummaries(
                    prev.filter((s) => s.id !== previous.id),
                    [summary],
                  ),
                )
              } else {
                setSummaries((prev) => mergeSummaries(prev, [summary]))
              }
            } else if (previous && ok) {
              // Parsed successfully but no session remains: drop the stale row.
              indexedSourceKeys.delete(file.path)
              sessionIds.delete(previous.id)
              setSummaries((prev) => prev.filter((s) => s.id !== previous.id))
            }

            done++
            if (done % 10 === 0 || done === total) {
              setScanStatus({ kind: 'scanning', done, total })
            }
            if (pending.length >= 25) void flush()
          }
        }

        const timer = window.setInterval(() => void flush(), 250)
        try {
          await Promise.all(Array.from({ length: Math.min(4, total) }, () => worker()))
          await flush()
        } finally {
          window.clearInterval(timer)
        }

        setSelectedId((current) =>
          current && sessionIds.has(current) ? current : (sessionIds.values().next().value ?? null),
        )
        if (snapSettings?.autoEnabled && autoCandidates.length > 0) {
          try {
            const saved = await saveSnapshots(autoCandidates, true)
            if (saved.pausedByLimit) {
              setSnapshotNotice(
                t('snapshotLimitPaused', {
                  size: formatBytes(saved.maxBytes ?? snapSettings.maxBytes ?? 0),
                }),
              )
            }
            if (saved.savedKeys.length > 0 || saved.pausedByLimit) {
              await refreshSnapshotState()
            }
          } catch {
            /* automatic snapshots are best-effort and never fail the scan */
          }
        }
        const diagnostics = buildSourceDiagnostics(files, indexedSourceKeys, attempts)
        setSourceDiagnostics(diagnostics)
        setScanStatus({
          kind: 'done',
          sessions: sessionIds.size,
          files: files.length,
          issues: diagnostics.issues.length,
        })
      } catch (e) {
        setScanStatus({ kind: 'error', error: e instanceof Error ? e.message : String(e) })
      }
    },
    [getPool, refreshSnapshotState, t],
  )

  const launchTerminal = useCallback(
    async (next: {
      sessionKey: string
      agent: AgentId
      title: string
      spec: TerminalLaunchSpec
      minimized?: boolean
    }) => {
      if (!isDesktop()) return
      const token = ++terminalLaunchToken.current
      setTerminal({
        id: null,
        sessionKey: next.sessionKey,
        agent: next.agent,
        title: next.title,
        spec: next.spec,
        status: 'starting',
        minimized: next.minimized ?? false,
        maximized: false,
      })
      try {
        const info = await terminalStart({
          tool: next.spec.tool,
          args: next.spec.args,
          cwd: next.spec.cwd,
          cols: 80,
          rows: 24,
        })
        if (terminalLaunchToken.current !== token) {
          void terminalStop(info.id).catch(() => {})
          return
        }
        setTerminal((current) =>
          current && current.sessionKey === next.sessionKey && current.spec.tool === next.spec.tool
            ? { ...current, id: info.id, status: 'running' }
            : current,
        )
      } catch (e) {
        if (terminalLaunchToken.current !== token) return
        setTerminal((current) =>
          current ? { ...current, id: null, status: 'error', error: errorMessage(e) } : current,
        )
      }
    },
    [],
  )

  const continueSelectedInApp = useCallback(async () => {
    if (!selectedSummary || !selectedResume) return
    const sessionKey = selectedSummary.sourceKey ?? selectedSummary.filePath
    if (terminal && terminal.status === 'running' && terminal.sessionKey !== sessionKey) {
      if (!window.confirm(t('terminalReplaceConfirm'))) return
      if (terminal.id) await terminalStop(terminal.id).catch(() => {})
    }
    if (terminal && terminal.sessionKey === sessionKey && terminal.status === 'running') {
      setTerminal((current) => (current ? { ...current, minimized: false, maximized: false } : current))
      return
    }
    await launchTerminal({
      sessionKey,
      agent: selectedSummary.agent,
      title: selectedSummary.title,
      spec: {
        tool: selectedResume.tool,
        args: selectedResume.args,
        cwd: selectedResume.cwd,
        command: selectedResume.command,
      },
    })
  }, [selectedSummary, selectedResume, terminal, launchTerminal, t])

  const stopTerminal = useCallback(async () => {
    if (!terminal?.id) return
    const id = terminal.id
    try {
      await terminalStop(id)
      setTerminal((current) => (current && current.id === id ? { ...current, status: 'exited' } : current))
    } catch (e) {
      setTerminal((current) =>
        current && current.id === id ? { ...current, status: 'error', error: errorMessage(e) } : current,
      )
    }
  }, [terminal])

  const restartTerminal = useCallback(async () => {
    if (!terminal) return
    const { sessionKey, agent, title, spec, id } = terminal
    if (id) await terminalStop(id).catch(() => {})
    await launchTerminal({ sessionKey, agent, title, spec })
  }, [terminal, launchTerminal])

  const toggleTerminalMinimized = useCallback(() => {
    setTerminal((current) => (current ? { ...current, minimized: !current.minimized, maximized: false } : current))
  }, [])

  const toggleTerminalMaximized = useCallback(() => {
    setTerminal((current) => (current ? { ...current, maximized: !current.maximized, minimized: false } : current))
  }, [])

  const closeTerminal = useCallback(async () => {
    if (!terminal) return
    if (terminal.status === 'running' && terminal.id) {
      if (!window.confirm(t('terminalCloseConfirm'))) return
      await terminalStop(terminal.id).catch(() => {})
    }
    terminalLaunchToken.current += 1
    setTerminal(null)
  }, [terminal, t])

  const copyTerminalCommand = useCallback(async () => {
    if (!terminal) return
    const copied = await copyCommand(terminal.spec.command)
    setExportNotice(copied ? t('resumeCopied') : t('resumeFailed'))
  }, [terminal, t])

  const openTerminalExternal = useCallback(async () => {
    if (!terminal) return
    try {
      await openInTerminal(terminal.spec.cwd, terminal.spec.command)
      setExportNotice(t('resumeOpened', { cwd: terminal.spec.cwd }))
    } catch {
      const copied = await copyCommand(terminal.spec.command)
      setExportNotice(copied ? t('resumeFailedCopied') : t('resumeFailed'))
    }
  }, [terminal, t])

  useEffect(() => {
    if (!isDesktop()) return
    let disposed = false
    let unlisten: (() => void) | undefined
    void listen<TerminalExitPayload>('terminal-exit', (event) => {
      if (disposed) return
      const payload = event.payload
      workspaceExit.current?.(payload)
      setTerminal((current) => {
        if (!current || current.id !== payload.id) return current
        return { ...current, status: 'exited', exitCode: payload.code, error: payload.error ?? current.error }
      })
      void scanReal(false)
    })
      .then((off) => {
        if (disposed) off()
        else unlisten = off
        return undefined
      })
      .catch(() => {})
    return () => {
      disposed = true
      unlisten?.()
    }
  }, [scanReal])

  const dismissSnapshotPrompt = useCallback(() => {
    setSnapshotPromptDismissed(true)
    persistSnapshotPromptDismissed()
  }, [])

  const openSnapshots = useCallback(
    (startWithConfirm = false) => {
      if (!isDesktop()) return
      setSnapshotDialogConfirm(startWithConfirm)
      setSnapshotsOpen(true)
      void refreshSnapshotState()
    },
    [refreshSnapshotState],
  )

  const closeSnapshots = useCallback(() => {
    setSnapshotsOpen(false)
    setSnapshotDialogConfirm(false)
  }, [])

  const openSources = useCallback(() => {
    setSnapshotsOpen(false)
    setSnapshotDialogConfirm(false)
    setSourcesOpen(true)
  }, [])

  const closeSources = useCallback(() => {
    setSourcesOpen(false)
  }, [])

  const updateSnapshotSettings = useCallback(
    async (next: SnapshotSettings) => {
      setSnapshotSettingsState(next)
      try {
        const saved = await snapshotSetSettings(next)
        setSnapshotSettingsState(saved)
      } catch (e) {
        setSnapshotError(t('snapshotSaveFailed', { error: errorMessage(e) }))
        void refreshSnapshotState()
      }
    },
    [refreshSnapshotState, t],
  )

  const saveAllSnapshots = useCallback(async () => {
    if (!isDesktop() || snapshotBusy) return
    setSnapshotBusy(true)
    setSnapshotError(null)
    try {
      const inputs = summaries
        .filter((summary) => !snapshotOnlyKeys.has(summary.sourceKey ?? summary.filePath))
        .map(snapshotInputForSummary)
      const result = await saveSnapshots(inputs, false)
      await refreshSnapshotState()
      if (result.savedKeys.length > 0) {
        const stats = await snapshotStats().catch(() => null)
        setSnapshotNotice(
          t('snapshotSaved', {
            n: result.savedKeys.length,
            source: formatBytes(stats?.sourceBytes ?? 0),
            stored: formatBytes(stats?.storedBytes ?? result.storedBytes),
          }),
        )
      }
      if (result.skipped > 0) setSnapshotError(t('snapshotSkipped', { n: result.skipped }))
    } catch (e) {
      setSnapshotError(t('snapshotSaveFailed', { error: errorMessage(e) }))
    } finally {
      setSnapshotBusy(false)
    }
  }, [snapshotBusy, summaries, snapshotOnlyKeys, refreshSnapshotState, t])

  const snapshotSelected = useCallback(async () => {
    if (!selectedSummary || snapshotBusy) return
    setSnapshotBusy(true)
    setSnapshotError(null)
    try {
      const result = await saveSnapshots([snapshotInputForSummary(selectedSummary)], false)
      await refreshSnapshotState()
      if (result.savedKeys.length > 0) setSnapshotNotice(t('snapshotKept'))
      else if (result.skipped > 0) setSnapshotError(t('snapshotSkipped', { n: result.skipped }))
    } catch (e) {
      setSnapshotError(t('snapshotSaveFailed', { error: errorMessage(e) }))
    } finally {
      setSnapshotBusy(false)
    }
  }, [selectedSummary, snapshotBusy, refreshSnapshotState, t])

  const deleteSelectedSnapshot = useCallback(async () => {
    if (!selectedSummary || snapshotBusy) return
    const sourceKey = selectedSummary.sourceKey ?? selectedSummary.filePath
    setSnapshotBusy(true)
    setSnapshotError(null)
    try {
      await deleteSnapshot(sourceKey)
      await refreshSnapshotState()
      setSnapshotNotice(t('snapshotDeleted'))
      if (snapshotOnlyKeys.has(sourceKey)) void scanReal(true)
    } catch (e) {
      setSnapshotError(t('snapshotDeleteFailed', { error: errorMessage(e) }))
    } finally {
      setSnapshotBusy(false)
    }
  }, [selectedSummary, snapshotBusy, snapshotOnlyKeys, refreshSnapshotState, scanReal, t])

  const clearAllSnapshots = useCallback(async () => {
    if (!isDesktop() || snapshotBusy) return
    setSnapshotBusy(true)
    setSnapshotError(null)
    try {
      await clearSnapshots()
      await refreshSnapshotState()
      setSnapshotNotice(t('snapshotCleared'))
      if (snapshotOnlyKeys.size > 0) void scanReal(true)
    } catch (e) {
      setSnapshotError(t('snapshotClearFailed', { error: errorMessage(e) }))
    } finally {
      setSnapshotBusy(false)
    }
  }, [snapshotBusy, snapshotOnlyKeys, refreshSnapshotState, scanReal, t])

  const showSnapshotPrompt =
    isDesktop() &&
    snapshotLoaded &&
    !snapshotPromptDismissed &&
    !snapshotsOpen &&
    !sourcesOpen &&
    detectedAgents !== null &&
    summaries.length > 0 &&
    snapshotKeys.size === 0 &&
    snapshotSettings !== null &&
    !snapshotSettings.autoEnabled &&
    !snapshotBusy

  // Real data first: load the cache, then re-parse only changed sources.
  useEffect(() => {
    if (!isDesktop() || scannedOnce.current) return
    scannedOnce.current = true
    void scanReal()
  }, [scanReal])

  // Load a conversation only when it is selected. Requests are tokenized so a
  // fast selection change cannot overwrite the current session.
  useEffect(() => {
    if (!selectedId || !selectedSummary) return
    if (loadedSessions.has(selectedId)) return
    if (loadingRef.current === selectedId) return
    loadingRef.current = selectedId
    const token = ++loadToken.current
    setLoadingId(selectedId)
    setLoadError(null)
    void (async () => {
      try {
        const text = await readLogFile(selectedSummary.filePath, selectedSnapshotOnly)
        const sidecarText =
          selectedSummary.agent === 'grok-build'
            ? await readSidecarText(selectedSummary.filePath, undefined, selectedSnapshotOnly)
            : undefined
        const result = await getPool().parse({
          agent: selectedSummary.agent,
          text,
          filePath: selectedSummary.filePath,
          options: { media: 'embedded', sidecarText },
        })
        if (loadToken.current !== token) return
        if (result.session) {
          const targetId = jumpToRef.current
          const target = targetId ? result.session.messages.find((m) => m.id === targetId) : undefined
          if (target) {
            setViewerFilters((current) => revealFiltersForMessage(target, current))
          }
          setLoadedSessions((prev) => rememberSession(prev, selectedId, result.session!, selectedId))
        }
      } catch (e) {
        if (loadToken.current === token) {
          setLoadError(e instanceof Error ? e.message : String(e))
        }
      } finally {
        if (loadToken.current === token) {
          loadingRef.current = null
          setLoadingId(null)
        }
      }
    })()
  }, [selectedId, selectedSummary, selectedSnapshotOnly, loadedSessions, getPool])

  const ensureSession = useCallback(
    async (summary: SessionSummary, opts?: { remember?: boolean }): Promise<AgentSession | null> => {
      const cached = loadedRef.current.get(summary.id)
      if (cached) return cached
      const snapshotOnly = snapshotOnlyKeys.has(summary.sourceKey ?? summary.filePath)
      const text = await readLogFile(summary.filePath, snapshotOnly)
      const sidecarText =
        summary.agent === 'grok-build' ? await readSidecarText(summary.filePath, undefined, snapshotOnly) : undefined
      const result = await getPool().parse({
        agent: summary.agent,
        text,
        filePath: summary.filePath,
        // Exports never need image payloads; keep them out of memory and the LRU.
        options: { media: opts?.remember === false ? 'none' : 'embedded', sidecarText },
      })
      if (!result.session) return null
      // Batch exports must not touch React state per session: on large
      // histories that re-renders the whole app hundreds of times and makes
      // the window flicker. Only interactive loads populate the LRU cache.
      if (opts?.remember !== false) {
        setLoadedSessions((prev) => rememberSession(prev, summary.id, result.session!, summary.id))
      }
      return result.session
    },
    [getPool, snapshotOnlyKeys],
  )

  const beginExport = useCallback(() => {
    if (exportBusyRef.current) return false
    exportBusyRef.current = true
    setExportBusy(true)
    return true
  }, [])

  const endExport = useCallback(() => {
    exportBusyRef.current = false
    setExportBusy(false)
  }, [])

  const pickExportDir = useCallback(async (): Promise<string | null> => {
    const selected = await open({ directory: true, multiple: false, title: t('exportChooseFolder') })
    return typeof selected === 'string' && selected ? selected : null
  }, [t])

  const exportSession = useCallback(
    async (summary: SessionSummary, dir: string, fileName?: string): Promise<string | null> => {
      const session = await ensureSession(summary, { remember: false })
      if (!session) return null
      const file = fileName ?? exportFileName(session)
      const markdown = sessionToMarkdown(session, { includeToolCalls: includeTools, includeThinking: false })
      await writeExport(dir, file, markdown)
      return file
    },
    [ensureSession, includeTools],
  )

  const exportOne = useCallback(
    async (summary: SessionSummary) => {
      if (!isDesktop() || !beginExport()) return
      setExportError(null)
      setExportNotice(null)
      try {
        const dir = await pickExportDir()
        if (!dir) return
        const file = await exportSession(summary, dir)
        if (file) setExportNotice(t('exportOneDone', { file, dir }))
      } catch (e) {
        setExportError(errorMessage(e))
      } finally {
        endExport()
      }
    },
    [beginExport, endExport, exportSession, pickExportDir, t],
  )

  const exportAll = useCallback(async () => {
    if (!isDesktop() || orderedSessions.length === 0 || !beginExport()) return
    setExportError(null)
    setExportNotice(null)
    const total = orderedSessions.length
    const files = exportFileNames(orderedSessions)
    try {
      const dir = await pickExportDir()
      if (!dir) return
      try {
        await writeExport(dir, 'index.md', indexMarkdown(orderedSessions, files))
      } catch (e) {
        setExportError(errorMessage(e))
        return
      }
      progressStore.set({ done: 0, total })
      let done = 0
      let exported = 0
      let skipped = 0
      let next = 0
      let failed: string | null = null
      let lastPaint = 0
      const paintProgress = () => {
        const now = performance.now()
        if (done === total || now - lastPaint >= 150) {
          lastPaint = now
          progressStore.set({ done, total })
        }
      }
      const job = async () => {
        while (next < total) {
          const index = next++
          const summary = orderedSessions[index]
          if (!summary) continue
          try {
            const file = await exportSession(summary, dir, files[index])
            if (file) exported++
            else skipped++
          } catch (e) {
            failed = errorMessage(e)
            setExportError(failed)
          }
          done++
          paintProgress()
        }
      }
      try {
        await Promise.all(Array.from({ length: Math.min(3, total) }, () => job()))
      } finally {
        progressStore.set(null)
        const problem = failed ?? (skipped > 0 ? t('exportSkipped', { n: skipped }) : null)
        if (problem) {
          setExportError((current) => current ?? problem)
        } else if (exported > 0) {
          setExportNotice(t('exportAllDone', { n: exported, dir }))
        }
      }
    } finally {
      endExport()
    }
  }, [beginExport, endExport, exportSession, orderedSessions, pickExportDir, progressStore, t])

  const selectSession = useCallback((id: string) => {
    setInsightTarget(null)
    setSelectedId(id)
    jumpToRef.current = null
    setJumpTo(null)
    setLoadError(null)
  }, [])

  // One silent manifest check per launch; failures stay invisible and manual
  // checks are never blocked by it.
  useEffect(() => {
    if (!isDesktop() || updateCheckStarted.current) return
    updateCheckStarted.current = true
    const id = ++updateRequestId.current
    dispatchUpdate({ type: 'check-started', id, manual: false })
    void checkForUpdate()
      .then((summary) => dispatchUpdate({ type: 'check-result', id, manual: false, summary }))
      .catch(() => dispatchUpdate({ type: 'check-failed', id, manual: false, message: '' }))
  }, [])

  const checkUpdates = useCallback(async () => {
    if (isUpdateBusy(updateFlow.dialog)) return
    const id = ++updateRequestId.current
    dispatchUpdate({ type: 'check-started', id, manual: true })
    try {
      const summary = await checkForUpdate()
      dispatchUpdate({ type: 'check-result', id, manual: true, summary })
    } catch (e) {
      dispatchUpdate({ type: 'check-failed', id, manual: true, message: errorMessage(e) })
    }
  }, [updateFlow.dialog])

  const startInstall = useCallback(async () => {
    if (updateFlow.dialog.kind !== 'available') return
    const expectedVersion = updateFlow.dialog.summary.version
    dispatchUpdate({ type: 'install-started' })
    try {
      const outcome = await installUpdate(expectedVersion, (progress) => {
        if (progress.finished) {
          dispatchUpdate({ type: 'install-installing' })
          return
        }
        const percent = progress.total > 0 ? (progress.downloaded / progress.total) * 100 : 0
        dispatchUpdate({ type: 'install-progress', percent })
      })
      if (outcome.kind === 'changed') {
        dispatchUpdate({ type: 'install-superseded', summary: outcome.summary })
      } else if (outcome.kind === 'up-to-date') {
        dispatchUpdate({ type: 'install-superseded', summary: null })
      } else {
        dispatchUpdate({ type: 'install-restarting' })
      }
    } catch (e) {
      dispatchUpdate({ type: 'install-failed', message: errorMessage(e) })
    }
  }, [updateFlow.dialog])

  const dismissUpdate = useCallback(() => {
    dispatchUpdate({ type: 'dismiss' })
  }, [])

  const dialogDismissable = canDismissUpdate(updateFlow.dialog)

  const openAbout = useCallback(() => {
    aboutTriggerRef.current = document.querySelector('.ws-settings-trigger')
    setAboutOpen(true)
  }, [])

  const closeAbout = useCallback(() => {
    setAboutOpen(false)
    aboutTriggerRef.current?.focus()
  }, [])

  const dismissAboutStar = useCallback(() => {
    setAboutStarDismissed(true)
    persistAboutStarDismissed(true)
  }, [])

  // Move focus into the update dialog when it opens.
  useEffect(() => {
    if (updateFlow.open) updateDialogRef.current?.focus()
  }, [updateFlow.open])

  // The update dialog owns Escape while it is open.
  useEffect(() => {
    if (!updateFlow.open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dialogDismissable) dismissUpdate()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [updateFlow.open, dialogDismissable, dismissUpdate])

  useEffect(() => {
    if (!aboutOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAbout()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [aboutOpen, closeAbout])

  useEffect(() => {
    if (!snapshotsOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !snapshotBusy) closeSnapshots()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [snapshotsOpen, snapshotBusy, closeSnapshots])

  useEffect(() => {
    if (!sourcesOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSources()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sourcesOpen, closeSources])

  const showSearch = useCallback(() => {
    go('history')
    setListHidden(false)
    if (window.matchMedia?.('(max-width: 760px)').matches) setSelectedId(null)
    searchRef.current?.focus()
    requestAnimationFrame(() => searchRef.current?.focus())
  }, [])
  useEffect(() => {
    const dismiss = (e: PointerEvent) => {
      const menu = document.querySelector<HTMLDetailsElement>('.archive-more[open]')
      if (menu && !menu.contains(e.target as Node)) menu.open = false
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [])
  // Keyboard: / focuses search, j/k moves selection, Esc clears, e exports.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        guide ||
        document.querySelector('dialog[open]') ||
        updateFlow.open ||
        aboutOpen ||
        snapshotsOpen ||
        sourcesOpen ||
        mcpOpen
      )
        return
      const target = e.target as HTMLElement
      if (target.closest?.('.terminal-panel, .terminal-body')) return
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
        const destination = ({ '1': 'workspace', '2': 'history', '3': 'insights' } as const)[e.key as '1' | '2' | '3']
        if (destination && (destination !== 'insights' || isDesktop())) {
          e.preventDefault()
          go(destination)
          return
        }
        if (e.key.toLowerCase() === 'k') {
          e.preventDefault()
          showSearch()
          return
        }
      }
      if (page !== 'history' || target.closest?.('.ws')) return
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
        if (e.key === 'Escape') searchRef.current?.blur()
        return
      }
      if (e.key === '/') {
        e.preventDefault()
        showSearch()
      } else if (e.key === 'Escape') {
        setQuery('')
        setInsightTarget(null)
        jumpToRef.current = null
        setJumpTo(null)
      } else if ((e.key === 'j' || e.key === 'k') && filtered.length > 0) {
        e.preventDefault()
        const idx = filtered.findIndex((s) => s.id === selectedId)
        const nextIdx = e.key === 'j' ? Math.min(filtered.length - 1, idx + 1) : Math.max(0, idx - 1)
        const nextId = filtered[nextIdx]?.id
        if (nextId) selectSession(nextId)
      } else if (e.key === 'e' && selectedSummary) {
        void exportOne(selectedSummary)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [
    filtered,
    selectedId,
    selectedSummary,
    exportOne,
    selectSession,
    updateFlow.open,
    aboutOpen,
    snapshotsOpen,
    sourcesOpen,
    page,
    showSearch,
    guide,
    mcpOpen,
  ])

  const scrollTarget = useMemo(() => {
    if (insightTarget && selectedId === insightTarget.id && selectedSession) {
      return (
        selectedSession.messages.find((m) => m.role === 'user' && Date.parse(m.timestamp ?? '') === insightTarget.time)
          ?.id ?? null
      )
    }
    return jumpTo
  }, [insightTarget, selectedId, selectedSession, jumpTo])
  // The conversation may still be loading when a search hit is opened; retry
  // for a few frames until the target message is in the DOM. Skip while the
  // filter hides the target; turning the filter off re-runs this effect.
  useEffect(() => {
    const jumpToId = scrollTarget
    if (!jumpToId || !selectedSession || page !== 'history') return
    const target = selectedSession.messages.find((m) => m.id === jumpToId)
    if (target && isHiddenByViewerFilters(target, viewerFilters)) return
    let attempts = 0
    let frame = 0
    const tryScroll = () => {
      const el = document.getElementById(`msg-${jumpToId}`)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        return
      }
      if (attempts++ < 3) frame = requestAnimationFrame(tryScroll)
    }
    tryScroll()
    return () => cancelAnimationFrame(frame)
  }, [scrollTarget, selectedSession, viewerFilters, page])

  const openHit = (hit: ResultView) => {
    setInsightTarget(null)
    const cached = loadedSessions.get(hit.sessionId)
    const target = hit.messageId ? cached?.messages.find((m) => m.id === hit.messageId) : undefined
    if (target) {
      setViewerFilters((current) => revealFiltersForMessage(target, current))
    }
    setSelectedId(hit.sessionId)
    jumpToRef.current = hit.messageId || null
    setJumpTo(hit.messageId || null)
    setQuery('')
    setLoadError(null)
  }

  const totalMessages = summaries.reduce((n, s) => n + s.messageCount, 0)
  const codeBlocks = summaries.reduce((n, s) => n + s.codeBlockCount, 0)
  const scanning = scanStatus?.kind === 'scanning'

  const statusNotice = (() => {
    if (!scanStatus || statusNoticeDismissed) return null
    const className =
      scanStatus.kind === 'done'
        ? 'notice real closable'
        : scanStatus.kind === 'error'
          ? 'notice error closable'
          : 'notice closable'
    const text =
      scanStatus.kind === 'scanning'
        ? scanStatus.total === 0
          ? t('scanningList')
          : t('scanning', { done: scanStatus.done, total: scanStatus.total })
        : scanStatus.kind === 'done'
          ? t(scanStatus.issues > 0 ? 'scanDoneIssues' : 'scanDone', {
              n: scanStatus.sessions,
              files: plural(scanStatus.files, 'file'),
              bad: plural(scanStatus.issues, 'source file'),
            })
          : t('scanFailed', { error: scanStatus.error })
    return (
      <div className={className} aria-live={scanStatus.kind === 'error' ? 'assertive' : 'polite'}>
        <span className="notice-text">{text}</span>
        {scanStatus.kind === 'done' && (
          <button type="button" className="linklike notice-link" onClick={openSources}>
            {t('viewSources')}
          </button>
        )}
        <button
          type="button"
          className="notice-close"
          aria-label={t('dismissScanNotice')}
          title={t('close')}
          onClick={() => setStatusNoticeDismissed(true)}
        >
          ×
        </button>
      </div>
    )
  })()

  const dialogSummary: UpdateSummary | undefined =
    updateFlow.dialog.kind === 'available' ||
    updateFlow.dialog.kind === 'downloading' ||
    updateFlow.dialog.kind === 'installing' ||
    updateFlow.dialog.kind === 'restarting'
      ? updateFlow.dialog.summary
      : updateFlow.dialog.kind === 'error'
        ? updateFlow.dialog.summary
        : undefined
  const latestVersion =
    dialogSummary?.version ?? (updateFlow.dialog.kind === 'up-to-date' ? APP_VERSION : updateFlow.hint?.version)
  const dialogNotes = selectUpdateNotes(dialogSummary, lang)

  const renderUpdateBody = () => {
    switch (updateFlow.dialog.kind) {
      case 'idle':
        return null
      case 'checking':
        return (
          <div className="update-status" role="status">
            <span className="update-spinner" aria-hidden="true" />
            <p>{t('checkingUpdates')}</p>
          </div>
        )
      case 'up-to-date':
        return (
          <>
            <p>{t('upToDate')}</p>
            <div className="update-actions">
              <button className="btn primary" onClick={dismissUpdate}>
                {t('close')}
              </button>
            </div>
          </>
        )
      case 'available':
        return (
          <>
            <p>{t('updateAvailable', { version: updateFlow.dialog.summary.version })}</p>
            {updateFlow.dialog.summary.date && (
              <p className="update-meta">
                {t('updatePublished', { date: formatDate(updateFlow.dialog.summary.date, locale) })}
              </p>
            )}
            {dialogNotes && (
              <>
                <p className="update-meta update-notes-label">{t('updateNotes')}</p>
                <div
                  className="update-notes"
                  // Release notes are Markdown from latest.json; sanitize before injecting.
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(dialogNotes) }}
                />
              </>
            )}
            <div className="update-actions">
              <button className="btn" onClick={dismissUpdate}>
                {t('updateLater')}
              </button>
              <button className="btn primary" onClick={() => void startInstall()}>
                {t('updateInstall')}
              </button>
            </div>
          </>
        )
      case 'downloading':
        return (
          <>
            <p role="status">{t('updateDownloading', { percent: updateFlow.dialog.percent })}</p>
            <div
              className="update-progress"
              role="progressbar"
              aria-label={t('updateDownloading', { percent: updateFlow.dialog.percent })}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={updateFlow.dialog.percent}
            >
              <span style={{ width: `${updateFlow.dialog.percent}%` }} />
            </div>
          </>
        )
      case 'installing':
        return (
          <p className="update-status" role="status">
            <span className="update-spinner" aria-hidden="true" />
            {t('updateInstalling')}
          </p>
        )
      case 'restarting':
        return (
          <p className="update-status" role="status">
            <span className="update-spinner" aria-hidden="true" />
            {t('updateRestarting')}
          </p>
        )
      case 'error':
        return (
          <>
            <p className="update-error">{t('updateFailed', { error: updateFlow.dialog.message })}</p>
            <div className="update-actions">
              <button className="btn" onClick={dismissUpdate}>
                {t('close')}
              </button>
              <button className="btn primary" onClick={() => void checkUpdates()}>
                {t('retry')}
              </button>
            </div>
          </>
        )
    }
  }

  function toggleLanguage() {
    const next = lang === 'zh' ? 'en' : 'zh'
    persistLang(next)
    setLang(next)
  }
  function closeGuide(action?: GuideAction) {
    dismissGuide()
    setGuide(null)
    switch (action) {
      case 'scan':
        void scanReal(true)
        break
      case 'sessions':
      case 'search':
        go('history')
        setListHidden(false)
        setSidebarCollapsed(false)
        if (window.matchMedia('(max-width: 760px)').matches) setSelectedId(null)
        if (action === 'search') requestAnimationFrame(() => searchRef.current?.focus())
        break
      case 'insights':
        go('insights')
        break
      case 'snapshots':
        openSnapshots(false)
        break
      case 'mcp':
        void openMcpPanel()
        break
    }
  }
  const settings = (
    <div className="ws-preferences">
      {updateFlow.hint && (
        <div className="update-card" role="status" aria-live="polite">
          <div className="update-card-text">
            <span className="update-card-title">
              <span className="update-dot" aria-hidden="true" />
              {t('updateFound', { version: updateFlow.hint.version })}
            </span>
            <span className="update-card-versions">
              {t('updateFromTo', { current: APP_VERSION, latest: updateFlow.hint.version })}
            </span>
          </div>
          <button
            className="btn primary update-card-btn"
            onClick={() => dispatchUpdate({ type: 'open-hint' })}
            disabled={isUpdateBusy(updateFlow.dialog)}
          >
            {t('updateAction')}
          </button>
        </div>
      )}

      <button
        className="settings-action"
        onClick={() => void checkUpdates()}
        disabled={!isDesktop() || isUpdateBusy(updateFlow.dialog)}
        title={isDesktop() ? undefined : t('updateDesktopOnly')}
      >
        <SettingsIcon path="M4 11a8 8 0 0 1 14-5l2 3m0-6v6h-6M20 13a8 8 0 0 1-14 5l-2-3m0 6v-6h6" />
        {t('checkUpdates')}
      </button>
      <button
        className="settings-action"
        onClick={() => void openMcpPanel()}
        disabled={!isDesktop()}
        title={isDesktop() ? undefined : t('mcpDesktopOnly')}
      >
        <SettingsIcon path="M8 11l5-5 5 5-5 5H8v-5zM8 16l-5 5M15 8l4-4m-1 7 4-4" />
        {t('connectAgents')}
      </button>
      <button
        type="button"
        className="settings-action"
        title={t('snapshotIntro')}
        onClick={() => openSnapshots(false)}
        disabled={!isDesktop()}
      >
        <SettingsIcon path="M3 4h18v5H3zM5 9v11h14V9m-9 4h4" />
        {t('snapshots')}
      </button>
      <button type="button" className="settings-action" onClick={openAbout}>
        <SettingsIcon path="M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.3" />
        {t('about')}
      </button>
    </div>
  )
  const showTitleBar = isWindowsDesktop()
  const narrow = width < (page === 'history' ? 1160 : 920)
  const folded = narrow ? !narrowExpanded : sidebarCollapsed
  const sidebarToggleLabel = t(listHidden ? 'wsShowList' : 'wsHideList')
  function openArchive(path = '', id?: string) {
    setScope(null)
    setQuery('')
    setAgentFilter('all')
    setArchiveProject(path)
    setListHidden(false)
    const match = id || orderedSessions.find((s) => s.cwd === path)?.id
    if (match) selectSession(match)
    go('history')
  }
  return (
    <div className={`window-shell page-${page}${folded ? ' rail-folded' : ''}`}>
      <ContextMenu t={t} />
      <Workspace
        t={t}
        theme={theme}
        navigation={navigation}
        go={go}
        folders={folders}
        sessions={workspaceSessions}
        loadSession={ensureSession}
        onChatFinish={() => void scanReal(false)}
        handle={workspace}
        exit={workspaceExit}
        framed={showTitleBar}
        resume={workspaceResume}
        onDismissResume={() => setWorkspaceResume(null)}
        onTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        onLanguage={toggleLanguage}
        onSearch={showSearch}
        onArchive={openArchive}
        collapsed={folded}
        onCollapse={() => {
          setNarrowExpanded(folded)
          setSidebarCollapsed(!folded)
        }}
        onGuide={() => setGuide('manual')}
        settings={settings}
        updateHint={updateFlow.hint ? t('updateFound', { version: updateFlow.hint.version }) : undefined}
        renderReference={(session) => (
          <ConversationView
            prefix={`ref-${session.id}-`}
            session={session}
            jumpTo={null}
            t={t}
            locale={locale}
            filters={viewerFilters}
            onShowAll={() => setViewerFilters({ ...DEFAULT_VIEWER_FILTERS })}
          />
        )}
      />
      <div className={`app${selectedId ? ' has-selection' : ''}${listHidden ? ' sidebar-collapsed' : ''}`}>
        <aside className="sidebar" hidden={page !== 'history'}>
          <div className="archive-heading">
            <strong>{t('wsHistory')}</strong>
            <select
              aria-label={t('wsHistoryFilter')}
              value={archiveProject}
              title={archiveProject || t('wsAllProjects')}
              onChange={(e) => {
                const path = e.target.value
                setArchiveProject(path)
                const first = orderedSessions.find(
                  (s) =>
                    (!path || path === s.cwd) &&
                    (!scope || scope.matches.has(s.id)) &&
                    (agentFilter === 'all' || s.agent === agentFilter),
                )
                if (first) selectSession(first.id)
              }}
            >
              <option value="">{t('wsAllProjects')}</option>
              {folders.map((folder) => (
                <option key={folder} value={folder}>
                  {folder}
                </option>
              ))}
            </select>
          </div>
          {scope && (
            <div className="archive-scope">
              <button onClick={() => go('insights')} title={t('insReturn')}>
                ← {t('wsFromInsights', { range: scope.range })}
              </button>
              <button aria-label={t('insClear')} onClick={() => setScope(null)}>
                ×
              </button>
            </div>
          )}
          <div className="search-box">
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label={t('searchAria')}
            />
          </div>
          <div className="filters" role="group" aria-label={t('filterAria')}>
            <button
              className={`chip ${agentFilter === 'all' ? 'active' : ''}`}
              onClick={() => setAgentFilter('all')}
              aria-pressed={agentFilter === 'all'}
            >
              {t('allAgents')}
            </button>
            {chipIds.map((a) => {
              const present = availableAgents.has(a)
              return (
                <button
                  key={a}
                  className={`chip ${agentFilter === a ? 'active' : ''} ${present ? '' : 'muted'}`}
                  onClick={() => setAgentFilter(a)}
                  aria-pressed={agentFilter === a}
                  title={present ? AGENTS[a].label : `${AGENTS[a].label} · ${t('notDetected')}`}
                >
                  <AgentIcon agent={a} size={14} muted={!present} />
                  {AGENTS[a].short}
                </button>
              )
            })}
          </div>
          <div className="session-list" ref={listRef}>
            {query.trim() ? (
              <>
                <div className="project-label">{t('resultsFor', { n: results.length, q: query.trim() })}</div>
                {scanning && <p className="list-note">{t('indexUpdating')}</p>}
                {results.map((hit) => (
                  <button key={hit.key} className="session-item" onClick={() => openHit(hit)}>
                    <span className="title" dangerouslySetInnerHTML={{ __html: hit.snippet }} />
                    <span className="meta">
                      {AGENTS[hit.agent].label} · {hit.title}
                    </span>
                  </button>
                ))}
                {!searching && results.length === 0 && <p className="list-note">{t('noMatches')}</p>}
              </>
            ) : (
              grouped.map(([project, list]) => (
                <div key={project}>
                  <div className="project-label">
                    {projectLabel(project)} · {list.length}
                  </div>
                  {list.map((s) => (
                    <button
                      key={s.id}
                      className={`session-item ${s.id === selectedId ? 'active' : ''}`}
                      onClick={() => {
                        selectSession(s.id)
                        const time = scope?.matches.get(s.id)
                        if (time) setInsightTarget({ id: s.id, time })
                      }}
                    >
                      <span className="title">{s.title}</span>
                      <span className="meta">
                        <span className="badge agent-badge">
                          <AgentIcon agent={s.agent} size={13} />
                          {AGENTS[s.agent].short}
                        </span>
                        {formatDate(s.updatedAt, locale)} · {t('msgs', { n: s.messageCount })}
                      </span>
                    </button>
                  ))}
                </div>
              ))
            )}
            {filtered.length === 0 && !query.trim() && <p className="list-note">{t('noSessions')}</p>}
          </div>
        </aside>

        <main
          hidden={page !== 'history'}
          className={`main${terminal ? ' has-terminal' : ''}${terminal?.maximized ? ' terminal-maximized' : ''}`}
        >
          <div className="toolbar">
            <button
              type="button"
              className="btn sidebar-toggle"
              aria-label={sidebarToggleLabel}
              aria-expanded={!listHidden}
              title={sidebarToggleLabel}
              onClick={() => setListHidden((v) => !v)}
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <rect x="1.5" y="2.5" width="13" height="11" rx="2" stroke="currentColor" strokeWidth="1.2" />
                <path d="M6 2.5v11" stroke="currentColor" strokeWidth="1.2" />
              </svg>
            </button>
            <button className="btn archive-back" onClick={() => setSelectedId(null)}>
              ← {t('wsHistory')}
            </button>
            <h2 title={selectedSummary?.title}>{selectedSummary?.title || t('wsHistory')}</h2>
            <div className="toolbar-actions">
              <button
                className="btn"
                onClick={() => void scanReal(true)}
                disabled={scanning || !isDesktop()}
                title={isDesktop() ? undefined : t('webDemo')}
              >
                {detectedAgents === null ? t('scan') : t('rescan')}
              </button>
              <button
                className="btn primary"
                onClick={() => selectedSummary && void exportOne(selectedSummary)}
                disabled={!selectedSummary || exportBusy}
              >
                {t('exportOne')}
              </button>
              <details
                className="archive-more"
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation()
                    e.currentTarget.open = false
                    e.currentTarget.querySelector('summary')?.focus()
                  }
                }}
              >
                <summary aria-label={t('wsOptions')} title={t('wsOptions')}>
                  •••
                </summary>
                <div
                  className="archive-options"
                  onClick={(e) => {
                    if ((e.target as Element).closest('button:not(.viewer-toggle)'))
                      e.currentTarget.closest('details')!.open = false
                  }}
                >
                  <button
                    type="button"
                    className={`chip viewer-toggle ${viewerFilters.hideTools ? 'active' : ''}`}
                    aria-pressed={viewerFilters.hideTools}
                    title={t('conversationOnlyHint')}
                    onClick={() => setViewerFilters((current) => ({ ...current, hideTools: !current.hideTools }))}
                  >
                    {t('conversationOnly')}
                  </button>
                  <button
                    type="button"
                    className={`chip viewer-toggle ${viewerFilters.hideThinking ? 'active' : ''}`}
                    aria-pressed={viewerFilters.hideThinking}
                    title={t('hideThinkingHint')}
                    onClick={() => setViewerFilters((current) => ({ ...current, hideThinking: !current.hideThinking }))}
                  >
                    {t('hideThinking')}
                  </button>
                  <label className="tool-check">
                    <input type="checkbox" checked={includeTools} onChange={(e) => setIncludeTools(e.target.checked)} />
                    {t('includeTools')}
                  </label>
                  <button
                    className="btn"
                    onClick={() => void exportAll()}
                    disabled={orderedSessions.length === 0 || exportBusy}
                  >
                    {t('exportAll')}
                  </button>
                  {isDesktop() && selectedSourceKey && (
                    <div className="snapshot-actions">
                      {selectedSnapshotOnly ? (
                        <button
                          type="button"
                          className="btn"
                          disabled={snapshotBusy}
                          onClick={() => void deleteSelectedSnapshot()}
                        >
                          {t('snapshotDelete')}
                        </button>
                      ) : selectedHasSnapshot ? (
                        <>
                          <button
                            type="button"
                            className="btn"
                            disabled={snapshotBusy}
                            onClick={() => void snapshotSelected()}
                          >
                            {t('snapshotUpdate')}
                          </button>
                          <button
                            type="button"
                            className="btn"
                            disabled={snapshotBusy}
                            onClick={() => void deleteSelectedSnapshot()}
                          >
                            {t('snapshotDelete')}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn"
                          disabled={snapshotBusy}
                          onClick={() => void snapshotSelected()}
                        >
                          {t('snapshotKeep')}
                        </button>
                      )}
                    </div>
                  )}
                  {selectedResume && (
                    <>
                      {' '}
                      <button className="btn" onClick={() => void continueSelectedInApp()}>
                        {t('terminalResume')}
                      </button>
                      <button className="btn" onClick={() => void resumeSelected()}>
                        {t('resumeTerminal')}
                      </button>
                      <button className="btn" onClick={() => void copyResumeSelected()}>
                        {t('resumeCopy')}
                      </button>
                    </>
                  )}
                </div>
              </details>
            </div>
          </div>

          {!isDesktop() && <div className="notice">{t('webDemo')}</div>}
          {isDesktop() && detectedAgents !== null && detectedAgents.size === 0 && summaries.length === 0 && (
            <div className="notice real">{t('noRealFound')}</div>
          )}
          {statusNotice}
          {showSnapshotPrompt && (
            <div className="notice snapshot-prompt">
              <span className="notice-text">{t('snapshotPrompt')}</span>
              <div className="snapshot-prompt-actions">
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    dismissSnapshotPrompt()
                    openSnapshots(true)
                  }}
                >
                  {t('snapshotPromptKeepAll')}
                </button>
                <button type="button" className="btn" onClick={dismissSnapshotPrompt}>
                  {t('snapshotPromptLater')}
                </button>
              </div>
            </div>
          )}
          {snapshotNotice && (
            <div className="notice real closable">
              <span className="notice-text" role="status">
                {snapshotNotice}
              </span>
              <button
                type="button"
                className="notice-close"
                aria-label={t('dismissNotice')}
                title={t('close')}
                onClick={() => setSnapshotNotice(null)}
              >
                ×
              </button>
            </div>
          )}
          {snapshotError && (
            <div className="notice error closable">
              <span className="notice-text" role="alert">
                {snapshotError}
              </span>
              <button
                type="button"
                className="notice-close"
                aria-label={t('dismissNotice')}
                title={t('close')}
                onClick={() => setSnapshotError(null)}
              >
                ×
              </button>
            </div>
          )}
          <ExportProgressNotice store={progressStore} t={t} />
          {exportNotice && (
            <div className="notice real closable">
              <span className="notice-text" role="status">
                {exportNotice}
              </span>
              <button
                type="button"
                className="notice-close"
                aria-label={t('dismissNotice')}
                title={t('close')}
                onClick={() => setExportNotice(null)}
              >
                ×
              </button>
            </div>
          )}
          {exportError && (
            <div className="notice error closable">
              <span className="notice-text" role="alert">
                {t('exportFailed', { error: exportError })}
              </span>
              <button
                type="button"
                className="notice-close"
                aria-label={t('dismissNotice')}
                title={t('close')}
                onClick={() => setExportError(null)}
              >
                ×
              </button>
            </div>
          )}

          <div className="content">
            {!selectedSummary ? (
              <div className="empty">
                <h2>{t('emptyTitle')}</h2>
                <p>{t('emptyBody')}</p>
                <div className="stats">
                  <div className="stat">
                    <b>{summaries.length}</b>
                    <span>{t('statsSessions')}</span>
                  </div>
                  <div className="stat">
                    <b>{totalMessages}</b>
                    <span>{t('statsMessages')}</span>
                  </div>
                  <div className="stat">
                    <b>{codeBlocks}</b>
                    <span>{t('statsCodeBlocks')}</span>
                  </div>
                  <div className="stat">
                    <b>{new Set(summaries.map((s) => s.project)).size}</b>
                    <span>{t('statsProjects')}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="conversation">
                <div className="meta" style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 16 }}>
                  <span className="badge agent-badge">
                    <AgentIcon agent={selectedSummary.agent} size={14} />
                    {AGENTS[selectedSummary.agent].label}
                  </span>{' '}
                  · {projectLabel(selectedSummary.project)} · {formatDate(selectedSummary.updatedAt, locale)} ·{' '}
                  {t('messages', { n: selectedSummary.messageCount })} ·{' '}
                  {t('prompts', { n: selectedSummary.userMessageCount })}
                  <div style={{ marginTop: 6, wordBreak: 'break-all' }}>
                    {t('source')}: <code>{selectedSummary.filePath}</code>
                    {selectedSnapshotOnly && <span className="badge snapshot-badge">{t('snapshotOnly')}</span>}
                    {!selectedSnapshotOnly && selectedHasSnapshot && (
                      <span className="badge snapshot-badge">{t('snapshotKept')}</span>
                    )}
                  </div>
                  {selectedSnapshotOnly && <p className="snapshot-only-hint">{t('snapshotOnlyHint')}</p>}
                </div>
                {loadError && loadingId !== selectedSummary.id && (
                  <div className="notice error">{t('loadFailed', { error: loadError })}</div>
                )}
                {!selectedSession && !loadError && <p className="list-note">{t('loadingSession')}</p>}
                {selectedSession && (
                  <ConversationView
                    key={selectedSession.id}
                    session={selectedSession}
                    jumpTo={scrollTarget}
                    t={t}
                    locale={locale}
                    filters={viewerFilters}
                    onShowAll={() => setViewerFilters({ ...DEFAULT_VIEWER_FILTERS })}
                  />
                )}
              </div>
            )}
          </div>
          {selectedSummary && (selectedSession || selectedResume) && (
            <div className="resume-actions">
              <span>{t('wsReadOnly')}</span>
              {selectedSession && (
                <button
                  className="btn compare-action"
                  onClick={() => {
                    workspace.current?.compare(selectedSession, selectedResume)
                  }}
                >
                  {t('wsCompare')}
                </button>
              )}

              {selectedResume && (
                <button
                  className="btn primary"
                  onClick={() => {
                    if (workspace.current?.switchSession(selectedResume)) {
                      go('workspace')
                      return
                    }
                    setWorkspaceResume({
                      agent: selectedSummary.agent,
                      title: selectedSummary.title,
                      spec: selectedResume,
                      history: selectedSession?.messages,
                    })
                    go('workspace')
                  }}
                >
                  {t('wsResume')}
                </button>
              )}
            </div>
          )}
          {terminal && (
            <Suspense
              fallback={
                <div className="terminal-loading" role="status">
                  {t('terminalLoading')}
                </div>
              }
            >
              <TerminalPanel
                visible={page === 'history'}
                t={t}
                session={terminal}
                theme={theme}
                height={terminalHeight}
                onHeightChange={setTerminalHeight}
                onMinimize={toggleTerminalMinimized}
                onMaximize={toggleTerminalMaximized}
                onStop={() => void stopTerminal()}
                onRestart={() => void restartTerminal()}
                onClose={() => void closeTerminal()}
                onCopyCommand={() => void copyTerminalCommand()}
                onOpenExternal={() => void openTerminalExternal()}
              />
            </Suspense>
          )}
        </main>

        {mcpOpen && (
          <div
            className="update-overlay"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMcpOpen(false)
            }}
          >
            <div
              className="update-dialog mcp-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="mcp-dialog-title"
            >
              <div className="update-header">
                <div className="update-heading">
                  <h3 id="mcp-dialog-title">{t('mcpTitle')}</h3>
                </div>
                <button
                  type="button"
                  className="update-close"
                  onClick={() => setMcpOpen(false)}
                  aria-label={t('mcpClose')}
                  title={t('mcpClose')}
                >
                  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                    <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.3" />
                  </svg>
                </button>
              </div>
              <div className="update-body mcp-body">
                <p>{t('mcpIntro')}</p>
                <div className="mcp-cli-row">
                  <span className="update-version-label">{t('mcpCliPathLabel')}</span>
                  <code>{mcpCli ?? '…'}</code>
                </div>
                {mcpError && (
                  <p className="mcp-error" role="alert">
                    {mcpError}
                  </p>
                )}
                {mcpNotice && (
                  <p className="mcp-notice" role="status">
                    {mcpNotice}
                  </p>
                )}
                {mcpEntries.map((entry) => {
                  const connected = mcpConnected.has(entry.id)
                  const busy = mcpBusy === entry.id
                  const detected = mcpDetected.has(entry.id)
                  return (
                    <div className="mcp-client" key={entry.id}>
                      <div className="mcp-client-head">
                        <strong>{entry.name}</strong>
                        <span className="mcp-client-meta">
                          {mcpDetected.has(entry.id) ? t('mcpDetected') : t('mcpManual')}
                          {connected ? ` · ${t('mcpConnectedBadge')}` : ''} · <code>{entry.configPath}</code>
                        </span>
                      </div>
                      <pre className="mcp-snippet">{entry.snippet}</pre>
                      {entry.noteKey && (
                        <p className="mcp-note">
                          {t(
                            entry.noteKey === 'openCodeV1'
                              ? 'mcpNoteOpenCodeV1'
                              : entry.noteKey === 'openCodeV2'
                                ? 'mcpNoteOpenCodeV2'
                                : 'mcpNoteGeneric',
                          )}
                        </p>
                      )}
                      {mcpConfirmId === entry.id && (
                        <div className="mcp-confirm">
                          <span>{t('mcpConfirmConnect', { path: entry.configPath })}</span>
                          <div className="mcp-actions">
                            <button className="btn primary" disabled={busy} onClick={() => void connectMcp(entry.id)}>
                              {busy ? t('mcpBusy') : t('mcpConfirm')}
                            </button>
                            <button className="btn" onClick={() => setMcpConfirmId(null)}>
                              {t('mcpCancel')}
                            </button>
                          </div>
                        </div>
                      )}
                      <div className="mcp-actions">
                        {entry.connectable &&
                          (connected ? (
                            <button className="btn" disabled={busy} onClick={() => void disconnectMcp(entry.id)}>
                              {busy ? t('mcpBusy') : t('mcpDisconnect')}
                            </button>
                          ) : (
                            <button
                              className="btn primary"
                              disabled={busy || !detected}
                              title={!detected ? t('mcpNotDetectedHint') : undefined}
                              onClick={() => setMcpConfirmId(entry.id)}
                            >
                              {t('mcpConnect')}
                            </button>
                          ))}
                        {entry.command && (
                          <button className="btn" onClick={() => void copyMcp(`${entry.id}:command`, entry.command!)}>
                            {mcpCopied === `${entry.id}:command` ? t('mcpCopied') : t('mcpCopyCommand')}
                          </button>
                        )}
                        <button className="btn" onClick={() => void copyMcp(`${entry.id}:config`, entry.snippet)}>
                          {mcpCopied === `${entry.id}:config` ? t('mcpCopied') : t('mcpCopyConfig')}
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {guide && (
          <Guide
            t={t}
            desktop={isDesktop()}
            count={summaries.length}
            status={scanStatus?.kind}
            first={guide === 'first'}
            onClose={closeGuide}
            onLanguage={toggleLanguage}
          />
        )}
        {aboutOpen && (
          <AboutDialog t={t} starDismissed={aboutStarDismissed} onDismissStar={dismissAboutStar} onClose={closeAbout} />
        )}

        {navigation.insights && (
          <Suspense fallback={page === 'insights' ? <p className="list-note">{t('rwLoading')}</p> : null}>
            <Insights
              open={page === 'insights'}
              onSessions={(matches, range, id) => {
                const target = id ?? matches.keys().next().value
                if (!target) return
                openArchive('', target)
                setScope({ matches, range })
                setInsightTarget({ id: target, time: matches.get(target)! })
                setTerminal((current) =>
                  current?.maximized ? { ...current, maximized: false, minimized: true } : current,
                )
              }}
              summaries={summaries}
              issues={sourceDiagnostics?.issues.length ?? 0}
              t={t}
              locale={locale}
              onClose={() => go('closeInsights')}
            />
          </Suspense>
        )}
        {sourcesOpen && sourceDiagnostics && (
          <SourcesDialog
            t={t}
            diagnostics={sourceDiagnostics}
            sessionCount={
              summaries.filter((summary) => !snapshotOnlyKeys.has(summary.sourceKey ?? summary.filePath)).length
            }
            onClose={closeSources}
          />
        )}

        {snapshotsOpen && (
          <SnapshotsDialog
            t={t}
            stats={snapshotStatsState}
            settings={snapshotSettings}
            sessionCount={
              summaries.filter((summary) => !snapshotOnlyKeys.has(summary.sourceKey ?? summary.filePath)).length
            }
            unincludedCount={sourceDiagnostics?.issues.length ?? 0}
            busy={snapshotBusy}
            startWithConfirm={snapshotDialogConfirm}
            onClose={closeSnapshots}
            onOpenSources={openSources}
            onAutoChange={(enabled) => {
              if (!snapshotSettings) return
              void updateSnapshotSettings({ ...snapshotSettings, autoEnabled: enabled })
            }}
            onMaxChange={(maxBytes) => {
              if (!snapshotSettings) return
              void updateSnapshotSettings({ ...snapshotSettings, maxBytes })
            }}
            onSaveAll={() => void saveAllSnapshots()}
            onClearAll={() => void clearAllSnapshots()}
          />
        )}

        {updateFlow.open && (
          <div className="update-overlay">
            <div
              ref={updateDialogRef}
              className="update-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="update-dialog-title"
              tabIndex={-1}
            >
              <div className="update-header">
                <div className="update-heading">
                  <img className="update-logo" src="/logo.png" alt="" width={30} height={30} />
                  <h3 id="update-dialog-title">{t('updateDialogTitle')}</h3>
                </div>
                {dialogDismissable && (
                  <button
                    type="button"
                    className="update-close"
                    onClick={dismissUpdate}
                    aria-label={t('updateCloseAria')}
                    title={t('updateCloseAria')}
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                      <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.3" />
                    </svg>
                  </button>
                )}
              </div>
              {latestVersion && (
                <div className="update-versions">
                  <div className="update-version-box">
                    <span className="update-version-label">{t('currentVersion')}</span>
                    <strong className="update-version-value">v{APP_VERSION}</strong>
                  </div>
                  <span className="update-version-arrow" aria-hidden="true">
                    →
                  </span>
                  <div className="update-version-box latest">
                    <span className="update-version-label">{t('latestVersion')}</span>
                    <strong className="update-version-value">v{latestVersion}</strong>
                  </div>
                </div>
              )}
              <div className="update-body">{renderUpdateBody()}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
