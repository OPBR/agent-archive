import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AGENTS, type AgentId, type AgentSession, type SessionSummary, type SourceFile } from './lib/types'
import {
  PARSER_VERSION,
  SAMPLE_SUMMARIES,
  mergeSummaries,
  reconcile,
  searchableText,
  sessionToSummary,
} from './lib/cache'
import {
  cacheSessions,
  listLogFiles,
  loadCacheSnapshot,
  pruneCache,
  readLogFile,
  searchMessages,
  type CacheSessionInput,
  type CacheWriteInput,
  type MessageHit,
} from './lib/backend'
import { createParsePool, type ParsePool } from './lib/parsePool'
import { chipAgents } from './lib/agentFilters'
import { searchSessions } from './lib/search'
import { exportFileName, indexMarkdown, sessionToMarkdown } from './lib/export'
import { renderMarkdown } from './lib/markdown'
import { SAMPLE_SESSIONS } from './sample'
import { createT, detectLang, localeFor, persistLang, type Lang } from './lib/i18n'
import { checkForUpdate, closeUpdate, installUpdate, isDesktop, type UpdateInfo } from './lib/updater'
import { isExternalHref, openExternalHref } from './lib/open'
import { AgentIcon } from './components/AgentIcon'
import './styles.css'

type Mode = 'sample' | 'real'

type ScanStatus =
  | { kind: 'scanning'; done: number; total: number }
  | { kind: 'done'; sessions: number; files: number; skipped: number }
  | { kind: 'error'; error: string }
  | null

type UpdateState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'up-to-date' }
  | { kind: 'available'; info: UpdateInfo }
  | { kind: 'downloading'; percent: number }
  | { kind: 'installing' }
  | { kind: 'restarting' }
  | { kind: 'error'; message: string }

interface ResultView {
  key: string
  sessionId: string
  messageId: string
  messageIndex: number
  snippet: string
  title: string
  agent: AgentId
}

const SAMPLE_BY_ID = new Map(SAMPLE_SESSIONS.map((s) => [s.id, s]))
const MAX_LOADED_SESSIONS = 8
const AGENT_IDS = Object.keys(AGENTS) as AgentId[]

const isTauri = () => Boolean((window as unknown as Record<string, unknown>).__TAURI_INTERNALS__)

async function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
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
  t,
  locale,
}: {
  message: AgentSession['messages'][number]
  t: TFn
  locale: string
}) {
  if (m.role === 'tool') {
    if (!m.toolName && !m.text && !m.toolInput) return null
    return (
      <div className="msg" id={`msg-${m.id}`}>
        <details className="tool-card">
          <summary>
            🔧 {t('tool')}: {m.toolName ?? t('tool')} {m.timestamp ? `· ${formatDate(m.timestamp, locale)}` : ''}
          </summary>
          {m.toolInput && <pre>{m.toolInput}</pre>}
          {m.text && <div dangerouslySetInnerHTML={{ __html: renderMarkdown(m.text) }} />}
        </details>
      </div>
    )
  }
  return (
    <div className={`msg ${m.role}`} id={`msg-${m.id}`}>
      <div className="msg-head">
        <span className="msg-role">
          {m.role === 'user'
            ? `👤 ${t('roleYou')}`
            : m.role === 'system'
              ? `ℹ️ ${t('roleNote')}`
              : `🤖 ${t('roleAssistant')}`}
        </span>
        {m.timestamp && <span className="msg-time">{formatDate(m.timestamp, locale)}</span>}
        {m.toolName && <span className="msg-time">{t('via', { name: m.toolName })}</span>}
      </div>
      {m.thinking && (
        <details className="thinking" style={{ marginBottom: 8 }}>
          <summary>{t('thinking')}</summary>
          <div dangerouslySetInnerHTML={{ __html: renderMarkdown(m.thinking) }} />
        </details>
      )}
      {m.text ? (
        <MessageBody text={m.text} />
      ) : m.toolName ? (
        <details className="tool-card" open>
          <summary>
            🔧 {t('tool')}: {m.toolName}
          </summary>
          {m.toolInput && <pre>{m.toolInput}</pre>}
        </details>
      ) : m.thinking ? null : (
        <div className="msg-body" style={{ color: 'var(--muted)' }}>
          {t('noText')}
        </div>
      )}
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
  session,
  jumpTo,
  t,
  locale,
}: {
  session: AgentSession
  jumpTo: string | null
  t: TFn
  locale: string
}) {
  const [visible, setVisible] = useState(INITIAL_MESSAGES)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const jumpIndex = jumpTo ? session.messages.findIndex((m) => m.id === jumpTo) : -1
  const supported = typeof IntersectionObserver !== 'undefined'
  const shown = supported
    ? Math.min(session.messages.length, Math.max(visible, jumpIndex >= 0 ? jumpIndex + 1 : 0))
    : session.messages.length

  useEffect(() => {
    if (!supported || shown >= session.messages.length) return
    const el = sentinelRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible((current) => Math.min(session.messages.length, current + MESSAGE_BATCH))
        }
      },
      { rootMargin: '800px 0px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [supported, shown, session.messages.length])

  return (
    <>
      {session.messages.slice(0, shown).map((m) => (
        <MessageItem key={m.id} message={m} t={t} locale={locale} />
      ))}
      {shown < session.messages.length && <div ref={sentinelRef} className="load-sentinel" aria-hidden="true" />}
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

export default function App() {
  const [lang, setLang] = useState<Lang>(detectLang)
  const [mode, setMode] = useState<Mode>('sample')
  /** Cached session summaries: the sidebar renders from these, never from full messages. */
  const [summaries, setSummaries] = useState<SessionSummary[]>([])
  /** Full conversations loaded on demand, most recent last (LRU). */
  const [loadedSessions, setLoadedSessions] = useState<Map<string, AgentSession>>(() => new Map())
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  // Agents whose log files exist on this machine. `null` means "not scanned
  // yet", which is different from "scanned and found nothing" (empty set).
  const [detectedAgents, setDetectedAgents] = useState<Set<AgentId> | null>(null)
  const [sampleSelectedId] = useState<string | null>(SAMPLE_SESSIONS[0]?.id ?? null)
  const [selectedId, setSelectedId] = useState<string | null>(sampleSelectedId)
  const [query, setQuery] = useState('')
  const [remoteHits, setRemoteHits] = useState<MessageHit[]>([])
  const [searching, setSearching] = useState(false)
  const [agentFilter, setAgentFilter] = useState<AgentId | 'all'>('all')
  const [theme, setTheme] = useState<'light' | 'dark'>(initialTheme)
  const [includeTools, setIncludeTools] = useState(false)
  const [scanStatus, setScanStatus] = useState<ScanStatus>(null)
  const [jumpTo, setJumpTo] = useState<string | null>(null)
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [showUpdateDialog, setShowUpdateDialog] = useState(false)
  const [updateState, setUpdateState] = useState<UpdateState>({ kind: 'idle' })
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const updateDialogRef = useRef<HTMLDivElement>(null)
  const scannedOnce = useRef(false)
  const poolRef = useRef<ParsePool | null>(null)
  const loadingRef = useRef<string | null>(null)
  const loadToken = useRef(0)
  const loadedRef = useRef(loadedSessions)

  useEffect(() => {
    loadedRef.current = loadedSessions
  }, [loadedSessions])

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

  const summaryList = useMemo(() => (mode === 'real' ? summaries : SAMPLE_SUMMARIES), [mode, summaries])

  const selectedSummary = useMemo(() => summaryList.find((s) => s.id === selectedId) ?? null, [summaryList, selectedId])

  const selectedSession = useMemo(() => {
    if (!selectedId) return null
    if (mode === 'real') return loadedSessions.get(selectedId) ?? null
    return SAMPLE_BY_ID.get(selectedId) ?? null
  }, [mode, selectedId, loadedSessions])

  // In sample mode, treat the agents represented in the demo as "present" so
  // the chips stay explorable in the web demo. Real mode uses what the scan
  // actually found; agents with no local logs are dimmed.
  const availableAgents = useMemo(() => {
    if (mode === 'sample') return new Set<AgentId>(SAMPLE_SESSIONS.map((s) => s.agent))
    // Union of discovered files and cached summaries: sources with zero
    // sessions still count as detected, and cached rows keep their chip
    // visible until a background re-parse finishes.
    const agents = new Set<AgentId>(detectedAgents ?? [])
    for (const summary of summaries) agents.add(summary.agent)
    return agents
  }, [mode, detectedAgents, summaries])

  const chipIds = useMemo(
    () => chipAgents(mode, detectedAgents, agentFilter, AGENT_IDS),
    [mode, detectedAgents, agentFilter],
  )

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
  }, [lang])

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

  const filtered = useMemo(() => {
    const list = agentFilter === 'all' ? summaryList : summaryList.filter((s) => s.agent === agentFilter)
    return [...list].toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }, [summaryList, agentFilter])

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
    if (mode !== 'real' || !q || !isTauri()) return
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
  }, [query, mode])

  const sampleHits = useMemo(
    () => (mode === 'sample' && query.trim() ? searchSessions(SAMPLE_SESSIONS, query.trim()) : []),
    [mode, query],
  )

  const results = useMemo<ResultView[]>(() => {
    if (mode === 'real') {
      return remoteHits.map((h) => ({
        key: `${h.sessionId}:${h.messageId}:${h.messageIndex}`,
        sessionId: h.sessionId,
        messageId: h.messageId,
        messageIndex: h.messageIndex,
        snippet: h.snippet,
        title: h.title,
        agent: h.agent,
      }))
    }
    return sampleHits.map((h) => {
      const session = SAMPLE_BY_ID.get(h.sessionId)
      return {
        key: `${h.sessionId}:${h.messageId}:${h.messageIndex}`,
        sessionId: h.sessionId,
        messageId: h.messageId,
        messageIndex: h.messageIndex,
        snippet: h.snippet,
        title: session?.title ?? '',
        agent: session?.agent ?? 'claude-code',
      }
    })
  }, [mode, remoteHits, sampleHits])

  /**
   * Load summaries from the SQLite cache, then re-parse only changed sources.
   * Read-only: files are read through the Rust allow-list, parsing stays in
   * TypeScript, and each batch is written to the disposable local cache.
   */
  const scanReal = useCallback(
    async (force = false) => {
      if (!isTauri()) {
        setScanStatus(null)
        return
      }
      setScanStatus({ kind: 'scanning', done: 0, total: 0 })
      setLoadError(null)
      try {
        const files = await listLogFiles()
        const snapshot = await loadCacheSnapshot()
        const detected = new Set<AgentId>()
        for (const file of files) detected.add(file.agent)
        for (const summary of snapshot.summaries) detected.add(summary.agent)
        setDetectedAgents(detected)

        if (files.length === 0) {
          setSummaries([])
          setMode('sample')
          setSelectedId(sampleSelectedId)
          setScanStatus(null)
          return
        }

        setMode('real')
        const reconciled = reconcile(files, snapshot.summaries, snapshot.sources)
        const initial = reconciled.visible
        const dirty = force ? files : reconciled.dirty
        setSummaries(initial)
        setSelectedId((current) =>
          current && initial.some((s) => s.id === current) ? current : (initial[0]?.id ?? null),
        )
        void pruneCache(reconciled.keepSourceKeys).catch(() => {})

        if (dirty.length === 0) {
          setScanStatus({ kind: 'done', sessions: initial.length, files: files.length, skipped: 0 })
          return
        }

        const initialByKey = new Map(initial.map((s) => [s.sourceKey ?? s.filePath, s]))
        const sessionIds = new Set(initial.map((s) => s.id))
        const total = dirty.length
        let skipped = 0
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
              session: summary ? cacheSession(summary) : null,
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
            try {
              const text = await readLogFile(file.path)
              const result = await getPool().parse({
                agent: file.agent,
                text,
                filePath: file.path,
              })
              session = result.session
              skippedLines = result.skippedLines
              skipped += result.skippedLines
            } catch {
              // Unreadable/oversize source: remember the stamp so it is not
              // retried on every launch. Manual Rescan forces a retry.
              ok = false
              skipped += 1
            }

            const { write, summary } = makeWrite(file, session, skippedLines, ok)
            // Do not cache a read failure: leaving source_state untouched keeps
            // the previous summary visible and retries on the next launch.
            if (ok) pending.push(write)

            const previous = initialByKey.get(file.path)
            if (summary) {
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
        setScanStatus({
          kind: 'done',
          sessions: sessionIds.size,
          files: files.length,
          skipped,
        })
      } catch (e) {
        setScanStatus({ kind: 'error', error: e instanceof Error ? e.message : String(e) })
      }
    },
    [getPool, sampleSelectedId],
  )

  // Real data first: load the cache, then re-parse only changed sources.
  useEffect(() => {
    if (!isTauri() || scannedOnce.current) return
    scannedOnce.current = true
    void scanReal()
  }, [scanReal])

  // Load a conversation only when it is selected. Requests are tokenized so a
  // fast selection change cannot overwrite the current session.
  useEffect(() => {
    if (mode !== 'real' || !selectedId || !selectedSummary) return
    if (loadedSessions.has(selectedId)) return
    if (loadingRef.current === selectedId) return
    loadingRef.current = selectedId
    const token = ++loadToken.current
    setLoadingId(selectedId)
    setLoadError(null)
    void (async () => {
      try {
        const text = await readLogFile(selectedSummary.filePath)
        const result = await getPool().parse({
          agent: selectedSummary.agent,
          text,
          filePath: selectedSummary.filePath,
        })
        if (loadToken.current !== token) return
        if (result.session) {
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
  }, [mode, selectedId, selectedSummary, loadedSessions, getPool])

  const ensureSession = useCallback(
    async (summary: SessionSummary): Promise<AgentSession | null> => {
      if (mode === 'sample') return SAMPLE_BY_ID.get(summary.id) ?? null
      const cached = loadedRef.current.get(summary.id)
      if (cached) return cached
      const text = await readLogFile(summary.filePath)
      const result = await getPool().parse({
        agent: summary.agent,
        text,
        filePath: summary.filePath,
      })
      if (!result.session) return null
      setLoadedSessions((prev) => rememberSession(prev, summary.id, result.session!, summary.id))
      return result.session
    },
    [mode, getPool],
  )

  const exportSession = useCallback(
    async (summary: SessionSummary) => {
      const session = await ensureSession(summary)
      if (!session) return
      downloadText(
        exportFileName(session),
        sessionToMarkdown(session, { includeToolCalls: includeTools, includeThinking: false }),
      )
    },
    [ensureSession, includeTools],
  )

  const exportOne = useCallback(
    async (summary: SessionSummary) => {
      setExportError(null)
      try {
        await exportSession(summary)
      } catch (e) {
        setExportError(e instanceof Error ? e.message : String(e))
      }
    },
    [exportSession],
  )

  const exportAll = useCallback(async () => {
    if (filtered.length === 0) return
    setExportError(null)
    downloadText('index.md', indexMarkdown(filtered))
    setExportProgress({ done: 0, total: filtered.length })
    let done = 0
    let next = 0
    const job = async () => {
      while (next < filtered.length) {
        const summary = filtered[next++]
        if (!summary) continue
        try {
          await exportSession(summary)
        } catch (e) {
          setExportError(e instanceof Error ? e.message : String(e))
        }
        done++
        setExportProgress({ done, total: filtered.length })
      }
    }
    try {
      await Promise.all(Array.from({ length: Math.min(3, filtered.length) }, () => job()))
    } finally {
      setExportProgress(null)
    }
  }, [filtered, exportSession])

  const showSamples = () => {
    setMode('sample')
    setSelectedId(sampleSelectedId)
    setJumpTo(null)
  }
  const showReal = () => {
    setMode('real')
    setSelectedId(summaries[0]?.id ?? null)
    setJumpTo(null)
  }

  const selectSession = useCallback((id: string) => {
    setSelectedId(id)
    setJumpTo(null)
    setLoadError(null)
  }, [])

  const checkUpdates = useCallback(async () => {
    setShowUpdateDialog(true)
    setUpdateState({ kind: 'checking' })
    try {
      const info = await checkForUpdate()
      setUpdateState(info ? { kind: 'available', info } : { kind: 'up-to-date' })
    } catch (e) {
      setUpdateState({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
    }
  }, [])

  const startInstall = useCallback(async () => {
    if (updateState.kind !== 'available') return
    const info = updateState.info
    setUpdateState({ kind: 'downloading', percent: 0 })
    try {
      await installUpdate(info, (progress) => {
        if (progress.finished) {
          setUpdateState({ kind: 'installing' })
          return
        }
        setUpdateState({
          kind: 'downloading',
          percent: progress.total > 0 ? Math.round((progress.downloaded / progress.total) * 100) : 0,
        })
      })
      setUpdateState({ kind: 'restarting' })
    } catch (e) {
      void closeUpdate(info).catch(() => {})
      setUpdateState({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
    }
  }, [updateState])

  const dismissUpdate = useCallback(() => {
    if (updateState.kind === 'available') {
      void closeUpdate(updateState.info).catch(() => {})
    }
    setShowUpdateDialog(false)
    setUpdateState({ kind: 'idle' })
  }, [updateState])

  const canDismissUpdate =
    updateState.kind === 'available' || updateState.kind === 'up-to-date' || updateState.kind === 'error'

  // Move focus into the update dialog when it opens.
  useEffect(() => {
    if (showUpdateDialog) updateDialogRef.current?.focus()
  }, [showUpdateDialog])

  // The update dialog owns Escape while it is open.
  useEffect(() => {
    if (!showUpdateDialog) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && canDismissUpdate) dismissUpdate()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showUpdateDialog, canDismissUpdate, dismissUpdate])

  // Keyboard: / focuses search, j/k moves selection, Esc clears, e exports.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (showUpdateDialog) return
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
        if (e.key === 'Escape') searchRef.current?.blur()
        return
      }
      if (e.key === '/') {
        e.preventDefault()
        searchRef.current?.focus()
      } else if (e.key === 'Escape') {
        setQuery('')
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
  }, [filtered, selectedId, selectedSummary, exportOne, selectSession, showUpdateDialog])

  // The conversation may still be loading when a search hit is opened; retry
  // for a few frames until the target message is in the DOM.
  useEffect(() => {
    if (!jumpTo || !selectedSession) return
    let attempts = 0
    let frame = 0
    const tryScroll = () => {
      const el = document.getElementById(`msg-${CSS.escape(jumpTo)}`)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        return
      }
      if (attempts++ < 3) frame = requestAnimationFrame(tryScroll)
    }
    tryScroll()
    return () => cancelAnimationFrame(frame)
  }, [jumpTo, selectedSession])

  const openHit = (hit: ResultView) => {
    setSelectedId(hit.sessionId)
    setJumpTo(hit.messageId || null)
    setQuery('')
    setLoadError(null)
  }

  const totalMessages = summaryList.reduce((n, s) => n + s.messageCount, 0)
  const codeBlocks = summaryList.reduce((n, s) => n + s.codeBlockCount, 0)
  const scanning = scanStatus?.kind === 'scanning'

  const statusNotice = (() => {
    if (!scanStatus) return null
    if (scanStatus.kind === 'scanning') {
      return (
        <div className="notice">
          {scanStatus.total === 0
            ? t('scanningList')
            : t('scanning', { done: scanStatus.done, total: scanStatus.total })}
        </div>
      )
    }
    if (scanStatus.kind === 'done') {
      return (
        <div className="notice real">
          {t('scanDone', { n: scanStatus.sessions, files: scanStatus.files, bad: plural(scanStatus.skipped, 'item') })}
        </div>
      )
    }
    return <div className="notice error">{t('scanFailed', { error: scanStatus.error })}</div>
  })()

  const renderUpdateBody = () => {
    switch (updateState.kind) {
      case 'idle':
        return null
      case 'checking':
        return <p>{t('checkingUpdates')}</p>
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
            <p>{t('updateAvailable', { version: updateState.info.version })}</p>
            {updateState.info.date && (
              <p className="update-meta">{t('updatePublished', { date: formatDate(updateState.info.date, locale) })}</p>
            )}
            {updateState.info.body && (
              <>
                <p className="update-meta">{t('updateNotes')}</p>
                <div className="update-notes">{updateState.info.body}</div>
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
            <p>{t('updateDownloading', { percent: updateState.percent })}</p>
            <div
              className="update-progress"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={updateState.percent}
            >
              <span style={{ width: `${updateState.percent}%` }} />
            </div>
          </>
        )
      case 'installing':
        return <p>{t('updateInstalling')}</p>
      case 'restarting':
        return <p>{t('updateRestarting')}</p>
      case 'error':
        return (
          <>
            <p className="update-error">{t('updateFailed', { error: updateState.message })}</p>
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

  return (
    <div className={`app ${selectedId ? 'has-selection' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-row">
            <img className="brand-logo" src="/logo.png" alt="" width={28} height={28} />
            <h1>Agent Archive</h1>
          </div>
          <p>{t('tagline')}</p>
        </div>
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
                    onClick={() => selectSession(s.id)}
                  >
                    <span className="title">{s.title}</span>
                    <span className="meta">
                      <span className="badge agent-badge">
                        <AgentIcon agent={s.agent} size={13} />
                        {AGENTS[s.agent].short}
                      </span>
                      {formatDate(s.updatedAt, locale)} · {t('msgs', { n: s.messageCount })}
                      {mode === 'sample' && <span className="badge badge-sample">{t('sampleBadge')}</span>}
                    </span>
                  </button>
                ))}
              </div>
            ))
          )}
          {filtered.length === 0 && !query.trim() && <p className="list-note">{t('noSessions')}</p>}
        </div>
        <div className="sidebar-footer">
          {mode === 'real' && (
            <button className="linklike" onClick={showSamples}>
              {t('loadSample')}
            </button>
          )}
          {mode === 'sample' && summaries.length > 0 && (
            <button className="linklike" onClick={showReal}>
              {t('backToReal')}
            </button>
          )}
          <button
            className="linklike update-link"
            onClick={() => void checkUpdates()}
            disabled={!isDesktop()}
            title={isDesktop() ? undefined : t('updateDesktopOnly')}
          >
            {t('checkUpdates')}
          </button>
        </div>
      </aside>

      <main className="main">
        <div className="toolbar">
          <h2>{selectedSummary ? selectedSummary.title : 'Agent Archive'}</h2>
          <label className="tool-check">
            <input type="checkbox" checked={includeTools} onChange={(e) => setIncludeTools(e.target.checked)} />
            {t('includeTools')}
          </label>
          <button
            className="btn"
            onClick={() =>
              setLang((l) => {
                const next = l === 'zh' ? 'en' : 'zh'
                persistLang(next)
                return next
              })
            }
            aria-label={t('languageAria')}
          >
            {t('languageButton')}
          </button>
          <button className="btn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            {theme === 'dark' ? t('themeLight') : t('themeDark')}
          </button>
          <button
            className="btn"
            onClick={() => void scanReal(true)}
            disabled={scanning || !isTauri()}
            title={isTauri() ? undefined : t('webDemo')}
          >
            {mode === 'real' ? t('rescan') : t('scan')}
          </button>
          <button className="btn" onClick={() => void exportAll()} disabled={filtered.length === 0}>
            {t('exportAll')}
          </button>
          <button
            className="btn primary"
            onClick={() => selectedSummary && void exportOne(selectedSummary)}
            disabled={!selectedSummary}
          >
            {t('exportOne')}
          </button>
        </div>

        {mode === 'sample' && (
          <div className="notice">
            <strong>{t('sampleNoticeStrong')}</strong> {t('sampleNotice')} {isTauri() ? t('sampleHint') : t('webDemo')}
            <span className="kbd-hint"> · {t('shortcuts')}</span>
          </div>
        )}
        {statusNotice}
        {exportProgress && <div className="notice">{t('exporting', exportProgress)}</div>}
        {exportError && <div className="notice error">{t('exportFailed', { error: exportError })}</div>}

        <div className="content">
          {!selectedSummary ? (
            <div className="empty">
              <h2>{t('emptyTitle')}</h2>
              <p>{t('emptyBody')}</p>
              <div className="stats">
                <div className="stat">
                  <b>{summaryList.length}</b>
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
                  <b>{new Set(summaryList.map((s) => s.project)).size}</b>
                  <span>{t('statsProjects')}</span>
                </div>
              </div>
              <button className="btn primary" onClick={() => void scanReal(true)} disabled={scanning || !isTauri()}>
                {t('scan')}
              </button>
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
                </div>
              </div>
              {loadError && loadingId !== selectedSummary.id && (
                <div className="notice error">{t('loadFailed', { error: loadError })}</div>
              )}
              {!selectedSession && !loadError && <p className="list-note">{t('loadingSession')}</p>}
              {selectedSession && (
                <ConversationView
                  key={selectedSession.id}
                  session={selectedSession}
                  jumpTo={jumpTo}
                  t={t}
                  locale={locale}
                />
              )}
            </div>
          )}
        </div>
      </main>

      {showUpdateDialog && (
        <div className="update-overlay">
          <div
            ref={updateDialogRef}
            className="update-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="update-dialog-title"
            tabIndex={-1}
          >
            <h3 id="update-dialog-title">{t('updateDialogTitle')}</h3>
            {renderUpdateBody()}
          </div>
        </div>
      )}
    </div>
  )
}
