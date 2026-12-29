import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { searchMessages } from '../lib/backend'
import type { TFunc } from '../lib/i18n'
import { currentPlatform, resumeCommand } from '../lib/resume'
import { AGENTS, type AgentSession, type SessionSummary } from '../lib/types'
import { isDesktop } from '../lib/updater'
import { chatAgent, sessionKey } from '../lib/workspace'
import { AgentIcon } from './AgentIcon'
import type { ResumeTask } from './Workspace'

interface Props {
  t: TFunc
  directory: string
  sessions: SessionSummary[]
  opened: Map<string, string>
  loadSession: (summary: SessionSummary) => Promise<AgentSession | null>
  onSwitch: (key: string) => void
  onResume: (target: ResumeTask) => void
  cli: boolean
  setCli: (value: boolean) => void
}

function folder(path: string) {
  const clean = path.replace(/[\\/]+$/, '') || path
  return /^(?:[a-z]:[\\/]|\\\\)/i.test(path) ? clean.replaceAll('\\', '/').toLowerCase() : clean
}

export function SessionPicker({ t, directory, sessions, opened, loadSession, onSwitch, onResume, cli, setCli }: Props) {
  const [project, setProject] = useState(folder(directory))
  const [filterAgent, setAgent] = useState('')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(30)
  const [hits, setHits] = useState<{ query: string; ids?: Set<string> } | null>(null)
  const [loading, setLoading] = useState('')
  const [failed, setFailed] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  const resume = useRef<Props['onResume'] | null>(null)
  useLayoutEffect(() => {
    resume.current = onResume
    return () => {
      resume.current = null
    }
  }, [onResume])
  useEffect(() => {
    search.current?.focus()
  }, [])
  const q = query.trim().toLowerCase()
  useEffect(() => {
    if (!q || !isDesktop()) return
    let stale = false
    const timer = setTimeout(async () => {
      try {
        const results = await searchMessages(q, 500)
        if (!stale) setHits({ query: q, ids: new Set(results.map((row) => row.sessionId)) })
      } catch {
        if (!stale) setHits({ query: q })
      }
    }, 180)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [q])
  // The archive already orders summaries by last activity. Read full messages only on selection.
  const catalog = useMemo(() => {
    const platform = currentPlatform()
    const projects = new Map<string, string>()
    if (directory) projects.set(folder(directory), directory)
    const agents = new Set<SessionSummary['agent']>()
    const rows = []
    for (const summary of sessions) {
      const spec = resumeCommand(summary, platform)
      if (!spec) continue
      const path = folder(summary.cwd)
      projects.set(path, summary.cwd)
      agents.add(summary.agent)
      rows.push({ summary, spec, path, key: sessionKey(spec) })
    }
    return { rows, projects, agents }
  }, [sessions, directory])
  const { rows, projects, agents } = catalog
  const matches = rows.filter(
    ({ summary: s, path }) =>
      (!project || project === path) &&
      (!filterAgent || filterAgent === s.agent) &&
      (!q ||
        [s.title, s.project, s.cwd, AGENTS[s.agent].label].some((value) => value.toLowerCase().includes(q)) ||
        (hits?.query === q && hits.ids?.has(s.id))),
  )
  async function select({ summary, spec, key }: (typeof rows)[number]) {
    const existing = opened.get(key)
    if (existing) return onSwitch(existing)
    const { agent, title } = summary
    if (!chatAgent(agent, cli)) return onResume({ agent, title, spec })
    setLoading(key)
    setFailed(false)
    try {
      const session = await loadSession(summary)
      if (!session) {
        setFailed(true)
        return
      }
      resume.current?.({ agent, title, spec, history: session.messages })
    } catch {
      setFailed(true)
    } finally {
      setLoading('')
    }
  }
  return (
    <div className="ws-history">
      <input
        ref={search}
        type="search"
        aria-label={t('wsHistoryQuery')}
        placeholder={t('wsHistoryQuery')}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setLimit(30)
        }}
      />
      <div className="ws-row">
        <select
          aria-label={t('wsProject')}
          value={project}
          onChange={(e) => {
            setProject(e.target.value)
            setLimit(30)
          }}
        >
          <option value="">{t('wsAllProjects')}</option>
          {Array.from(projects, ([path, label]) => (
            <option key={path} value={path}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label={t('wsAllAgents')}
          value={filterAgent}
          onChange={(e) => {
            setAgent(e.target.value)
            setLimit(30)
          }}
        >
          <option value="">{t('wsAllAgents')}</option>
          {Array.from(agents, (id) => (
            <option key={id} value={id}>
              {AGENTS[id].label}
            </option>
          ))}
        </select>
      </div>
      {matches.some(({ summary }) => chatAgent(summary.agent, false)) && (
        <div className="ws-mode">
          <button type="button" disabled={!!loading} aria-pressed={!cli} onClick={() => setCli(false)}>
            {t('chatMode')}
          </button>
          <button type="button" disabled={!!loading} aria-pressed={cli} onClick={() => setCli(true)}>
            {t('chatCLI')}
          </button>
        </div>
      )}
      {failed && <small role="alert">{t('wsHistoryFailed')}</small>}
      {q && hits?.query === q && !hits.ids && <small role="alert">{t('wsSearchFailed')}</small>}
      <div className="ws-results" key={JSON.stringify([project, filterAgent, q])}>
        {!matches.length && <p>{q && isDesktop() && hits?.query !== q ? t('loadingSession') : t('wsNone')}</p>}
        {matches.slice(0, limit).map((row) => {
          const { summary: s, key } = row
          const date = new Date(s.updatedAt)
          return (
            <button
              key={s.id}
              type="button"
              disabled={!!loading || !isDesktop()}
              title={s.title + '\n' + s.cwd}
              onClick={() => void select(row)}
            >
              <AgentIcon agent={s.agent} />
              <span className="ws-session-info">
                <b>{s.title || s.project}</b>
                <small>
                  {AGENTS[s.agent].label} · {s.project} ·{' '}
                  {Number.isFinite(date.getTime()) &&
                    date.toLocaleString(document.documentElement.lang || undefined, {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                </small>
              </span>
              <small className={opened.has(key) ? 'ws-open-label' : ''}>
                {loading === key
                  ? t('loadingSession')
                  : opened.has(key)
                    ? t('wsOpenSession')
                    : t(chatAgent(s.agent, cli) ? 'chatMode' : 'chatCLI')}
              </small>
            </button>
          )
        })}
        {matches.length > limit && (
          <button type="button" onClick={() => setLimit(limit + 30)}>
            {t('wsMoreSessions')}
          </button>
        )}
      </div>
    </div>
  )
}
