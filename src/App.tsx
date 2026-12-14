import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { AGENTS, type AgentId, type AgentSession, type ParseResult } from './lib/types'
import { parseClaudeCode } from './lib/parsers/claude'
import { parseCodex } from './lib/parsers/codex'
import { parseCursor } from './lib/parsers/cursor'
import { parseAntigravity } from './lib/parsers/antigravity'
import { parseWorkBuddy } from './lib/parsers/workbuddy'
import { parseOpenCode } from './lib/parsers/opencode'
import { parseOpenClaw } from './lib/parsers/openclaw'
import { parseDsh } from './lib/parsers/dsh'
import { parseCodeBuddy } from './lib/parsers/workbuddy'
import { parseKimi } from './lib/parsers/kimi'
import { parseGemini } from './lib/parsers/gemini'
import { parseCopilot } from './lib/parsers/copilot'
import { searchSessions, type SearchHit } from './lib/search'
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

const PARSERS: Record<AgentId, (text: string, filePath: string) => ParseResult> = {
  'claude-code': parseClaudeCode,
  codex: parseCodex,
  cursor: parseCursor,
  antigravity: parseAntigravity,
  workbuddy: parseWorkBuddy,
  opencode: parseOpenCode,
  openclaw: parseOpenClaw,
  dsh: parseDsh,
  codebuddy: parseCodeBuddy,
  kimi: parseKimi,
  gemini: parseGemini,
  copilot: parseCopilot,
}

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

function formatDate(iso: string, locale: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function MessageBody({ text }: { text: string }) {
  const html = useMemo(() => renderMarkdown(text), [text])
  return <div className="msg-body" dangerouslySetInnerHTML={{ __html: html }} />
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

export default function App() {
  const [lang, setLang] = useState<Lang>(detectLang)
  const [mode, setMode] = useState<Mode>('sample')
  const [realSessions, setRealSessions] = useState<AgentSession[]>([])
  // Agents whose log files exist on this machine. `null` means "not scanned
  // yet", which is different from "scanned and found nothing" (empty set).
  const [detectedAgents, setDetectedAgents] = useState<Set<AgentId> | null>(null)
  const [sampleSelectedId] = useState<string | null>(SAMPLE_SESSIONS[0]?.id ?? null)
  const [selectedId, setSelectedId] = useState<string | null>(sampleSelectedId)
  const [query, setQuery] = useState('')
  const [agentFilter, setAgentFilter] = useState<AgentId | 'all'>('all')
  const [theme, setTheme] = useState<'light' | 'dark'>(initialTheme)
  const [includeTools, setIncludeTools] = useState(false)
  const [scanStatus, setScanStatus] = useState<ScanStatus>(null)
  const [jumpTo, setJumpTo] = useState<string | null>(null)
  const [showUpdateDialog, setShowUpdateDialog] = useState(false)
  const [updateState, setUpdateState] = useState<UpdateState>({ kind: 'idle' })
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const updateDialogRef = useRef<HTMLDivElement>(null)
  const scannedOnce = useRef(false)

  const t = useMemo(() => createT(lang), [lang])
  const locale = localeFor(lang)
  const plural = useCallback(
    (n: number, word: string) => (lang === 'zh' ? String(n) : `${n} ${word}${n === 1 ? '' : 's'}`),
    [lang],
  )

  const sessions = mode === 'real' ? realSessions : SAMPLE_SESSIONS

  // In sample mode, treat the agents represented in the demo as "present" so
  // the chips stay explorable in the web demo. Real mode uses what the scan
  // actually found; agents with no local logs are dimmed.
  const availableAgents = useMemo(
    () =>
      mode === 'sample'
        ? new Set<AgentId>(SAMPLE_SESSIONS.map((s) => s.agent))
        : (detectedAgents ?? new Set<AgentId>()),
    [mode, detectedAgents],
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
    const list = agentFilter === 'all' ? sessions : sessions.filter((s) => s.agent === agentFilter)
    return [...list].toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }, [sessions, agentFilter])

  const hits: SearchHit[] = useMemo(
    () => (query.trim() ? searchSessions(sessions, query.trim()) : []),
    [query, sessions],
  )

  const selected = useMemo(() => sessions.find((s) => s.id === selectedId) ?? null, [sessions, selectedId])

  const grouped = useMemo(() => {
    const map = new Map<string, AgentSession[]>()
    for (const s of filtered) {
      const list = map.get(s.project) ?? []
      list.push(s)
      map.set(s.project, list)
    }
    return [...map.entries()]
  }, [filtered])

  /**
   * Discover + parse real local logs. Read-only: the Rust side hands us an
   * allow-listed list of .jsonl files, TypeScript parsers (single source of
   * truth) parse them in parallel, and nothing is written back. Sample data
   * is only shown when no real sessions are found (or in the web demo).
   */
  const scanReal = useCallback(async () => {
    if (!isTauri()) {
      setScanStatus(null)
      return
    }
    setScanStatus({ kind: 'scanning', done: 0, total: 0 })
    try {
      const files = await invoke<{ agent: AgentId; path: string }[]>('list_log_files')
      // Presence of any allow-listed log file is our "installed / used" signal.
      setDetectedAgents(new Set(files.map((f) => f.agent)))
      setScanStatus({ kind: 'scanning', done: 0, total: files.length })

      const found: AgentSession[] = []
      let skipped = 0
      let done = 0
      let next = 0
      const worker = async () => {
        while (next < files.length) {
          const f = files[next++]
          try {
            const text = await invoke<string>('read_log_file', { path: f.path })
            const parse = PARSERS[f.agent]
            if (parse) {
              const result = parse(text, f.path)
              skipped += result.skippedLines
              if (result.session) found.push(result.session)
            }
          } catch {
            // Unreadable/oversize file: skip it, never fail the whole scan.
            skipped += 1
          }
          done += 1
          setScanStatus({ kind: 'scanning', done, total: files.length })
        }
      }
      await Promise.all(Array.from({ length: Math.min(8, files.length) }, worker))

      found.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      setRealSessions(found)
      if (found.length > 0) {
        setMode('real')
        setSelectedId(found[0]?.id ?? null)
        setJumpTo(null)
        setScanStatus({ kind: 'done', sessions: found.length, files: files.length, skipped })
      } else {
        setMode('sample')
        setScanStatus(null)
      }
    } catch (e) {
      setScanStatus({ kind: 'error', error: e instanceof Error ? e.message : String(e) })
    }
  }, [])

  // Real data first: scan automatically on launch (desktop app only).
  useEffect(() => {
    if (!isTauri() || scannedOnce.current) return
    scannedOnce.current = true
    void scanReal()
  }, [scanReal])

  const showSamples = () => {
    setMode('sample')
    setSelectedId(sampleSelectedId)
    setJumpTo(null)
  }
  const showReal = () => {
    setMode('real')
    setSelectedId(realSessions[0]?.id ?? null)
    setJumpTo(null)
  }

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

  const exportOne = useCallback(
    (s: AgentSession) => {
      void downloadText(
        exportFileName(s),
        sessionToMarkdown(s, { includeToolCalls: includeTools, includeThinking: false }),
      )
    },
    [includeTools],
  )

  const exportAll = useCallback(() => {
    void downloadText('index.md', indexMarkdown(filtered))
    for (const s of filtered) exportOne(s)
  }, [filtered, exportOne])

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
        setSelectedId(filtered[nextIdx]?.id ?? null)
      } else if (e.key === 'e' && selected) {
        exportOne(selected)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [filtered, selectedId, selected, exportOne, showUpdateDialog])

  useEffect(() => {
    if (!jumpTo) return
    const el = document.getElementById(`msg-${CSS.escape(jumpTo)}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [jumpTo])

  const openHit = (hit: SearchHit) => {
    setSelectedId(hit.sessionId)
    setJumpTo(hit.messageId)
    setQuery('')
  }

  const totalMessages = sessions.reduce((n, s) => n + s.messageCount, 0)
  const codeBlocks = sessions.reduce((n, s) => n + s.messages.reduce((m, msg) => m + msg.codeBlocks.length, 0), 0)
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
          <button className={`chip ${agentFilter === 'all' ? 'active' : ''}`} onClick={() => setAgentFilter('all')}>
            {t('allAgents')}
          </button>
          {(Object.keys(AGENTS) as AgentId[]).map((a) => {
            const present = availableAgents.has(a)
            return (
              <button
                key={a}
                className={`chip ${agentFilter === a ? 'active' : ''} ${present ? '' : 'muted'}`}
                onClick={() => setAgentFilter(a)}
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
              <div className="project-label">{t('resultsFor', { n: hits.length, q: query.trim() })}</div>
              {hits.map((h) => {
                const s = sessions.find((x) => x.id === h.sessionId)
                if (!s) return null
                return (
                  <button key={`${h.sessionId}:${h.messageId}`} className="session-item" onClick={() => openHit(h)}>
                    <span className="title" dangerouslySetInnerHTML={{ __html: h.snippet }} />
                    <span className="meta">
                      {AGENTS[s.agent].label} · {s.title}
                    </span>
                  </button>
                )
              })}
              {hits.length === 0 && <p className="list-note">{t('noMatches')}</p>}
            </>
          ) : (
            grouped.map(([project, list]) => (
              <div key={project}>
                <div className="project-label">
                  {project} · {list.length}
                </div>
                {list.map((s) => (
                  <button
                    key={s.id}
                    className={`session-item ${s.id === selectedId ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedId(s.id)
                      setJumpTo(null)
                    }}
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
          {mode === 'sample' && realSessions.length > 0 && (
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
          <h2>{selected ? selected.title : 'Agent Archive'}</h2>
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
            onClick={() => void scanReal()}
            disabled={scanning || !isTauri()}
            title={isTauri() ? undefined : t('webDemo')}
          >
            {mode === 'real' ? t('rescan') : t('scan')}
          </button>
          <button className="btn" onClick={exportAll} disabled={filtered.length === 0}>
            {t('exportAll')}
          </button>
          <button className="btn primary" onClick={() => selected && exportOne(selected)} disabled={!selected}>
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

        <div className="content">
          {!selected ? (
            <div className="empty">
              <h2>{t('emptyTitle')}</h2>
              <p>{t('emptyBody')}</p>
              <div className="stats">
                <div className="stat">
                  <b>{sessions.length}</b>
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
                  <b>{new Set(sessions.map((s) => s.project)).size}</b>
                  <span>{t('statsProjects')}</span>
                </div>
              </div>
              <button className="btn primary" onClick={() => void scanReal()} disabled={scanning || !isTauri()}>
                {t('scan')}
              </button>
            </div>
          ) : (
            <div className="conversation">
              <div className="meta" style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 16 }}>
                <span className="badge agent-badge">
                  <AgentIcon agent={selected.agent} size={14} />
                  {AGENTS[selected.agent].label}
                </span>{' '}
                · {selected.project} · {formatDate(selected.updatedAt, locale)} ·{' '}
                {t('messages', { n: selected.messageCount })} · {t('prompts', { n: selected.userMessageCount })}
                <div style={{ marginTop: 6, wordBreak: 'break-all' }}>
                  {t('source')}: <code>{selected.filePath}</code>
                </div>
              </div>
              {selected.messages.map((m) => {
                if (m.role === 'tool') {
                  if (!m.toolName && !m.text && !m.toolInput) return null
                  return (
                    <div key={m.id} className="msg" id={`msg-${m.id}`}>
                      <details className="tool-card">
                        <summary>
                          🔧 {t('tool')}: {m.toolName ?? 'tool'}{' '}
                          {m.timestamp ? `· ${formatDate(m.timestamp, locale)}` : ''}
                        </summary>
                        {m.toolInput && <pre>{m.toolInput}</pre>}
                        {m.text && <div dangerouslySetInnerHTML={{ __html: renderMarkdown(m.text) }} />}
                      </details>
                    </div>
                  )
                }
                return (
                  <div key={m.id} className={`msg ${m.role}`} id={`msg-${m.id}`}>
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
              })}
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
