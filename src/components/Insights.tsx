import { useEffect, useMemo, useRef, useState } from 'react'
import { rewindTimes } from '../lib/backend'
import { AGENTS, projectFromCwd, type AgentId, type SessionSummary } from '../lib/types'
import {
  dayNumber,
  periods,
  periodWindow,
  isoDay,
  indexActivity,
  summarize,
  type Interval,
  type Period,
  type ActivityIndex,
} from '../lib/insights'
import type { TFunc, DictKey } from '../lib/i18n'
import Rewind from './Rewind'
import { art } from './rewindArt'
import './insights.css'

type Props = {
  open: boolean
  summaries: SessionSummary[]
  issues: number
  t: TFunc
  locale: string
  onClose: () => void
  onSessions: (matches: Map<string, number>, range: string, id?: string) => void
}
const pageSize = 6
const icons = [
  'M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16 M9 15l2 2 4-4',
  'M3 4h18v13H9l-6 4z M7 9h10 M7 13h6',
  'M3 10 21 3l-7 18-4-8z M10 13 21 3',
  'M3 6h7l2 2h9v12H3z',
]
function Banner({ year, t, open }: { year: number; t: TFunc; open: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    canvas.current?.getContext('2d')?.drawImage(art, 0, 0)
  }, [])
  return (
    <button className="ins-banner" onClick={open}>
      <span>
        <b>Rewind</b> <i>{year}</i>
        <small>{t('insReport')}</small>
      </span>
      <canvas ref={canvas} width={1200} height={1200} aria-hidden="true" />
      <span>{t('rwTitle')} ↗</span>
    </button>
  )
}
export default function Insights(props: Props) {
  const { open, summaries, t, onClose } = props
  const [source, setSource] = useState<{ sessions: SessionSummary[]; data: ActivityIndex | null }>()
  useEffect(() => {
    if (!open || (source?.sessions === summaries && (!source.data || source.data.today === dayNumber(new Date()))))
      return
    let stopped = false
    async function read() {
      try {
        const rows = await rewindTimes()
        if (!stopped) setSource({ sessions: summaries, data: indexActivity(summaries, rows) })
      } catch {
        if (!stopped) setSource({ sessions: summaries, data: null })
      }
    }
    void read()
    return () => {
      stopped = true
    }
  }, [open, summaries, source])
  return (
    <section hidden={!open} className="insights" aria-label={t('insTitle')}>
      {source?.data ? (
        <Dashboard {...props} data={source.data} />
      ) : (
        <div className="ins-between">
          <p>{t(source ? 'rwError' : 'rwLoading')}</p>
          <button onClick={onClose}>{t('close')}</button>
        </div>
      )}
    </section>
  )
}

function label(bin: Interval) {
  return isoDay(bin.from) + (bin.from === bin.to ? '' : ' – ' + isoDay(bin.to))
}
function rank(
  key: string,
  name: string,
  n: number,
  value: string,
  color: string,
  selected: boolean,
  action: () => void,
  openLabel: string,
  open: () => void,
) {
  return (
    <div key={key} className="ins-rank-row">
      <button className="ins-rank" title={key} aria-pressed={selected} onClick={action}>
        <span>
          <i style={{ background: color }} />
          {name}
        </span>
        <span>
          <i style={{ background: color, width: n + '%' }} />
        </span>
        <b>{value}</b>
      </button>
      <button aria-label={openLabel} title={openLabel} onClick={open}>
        →
      </button>
    </div>
  )
}

function Dashboard({ summaries, issues, t, locale, onSessions, data }: Props & { data: ActivityIndex }) {
  const [period, setPeriod] = useState<Period>('insMonth')
  const [custom, setCustom] = useState<Interval>({ from: data.today - 29, to: data.today })
  const [invalid, setInvalid] = useState(false)
  const [agent, setAgent] = useState<AgentId>()
  const [project, setProject] = useState<string>()
  const [metric, setMetric] = useState<'sessions' | 'messages'>('messages')
  const [history, setHistory] = useState(false)
  const [page, setPage] = useState(0)
  const [annual, setAnnual] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const active = useMemo(() => periodWindow(period, data, custom), [period, data, custom])
  const current = active
  const stats = useMemo(() => summarize(data, current, agent, project), [data, current, agent, project])
  const { results, bins, agents, projects } = stats
  const number = (n: number) => n.toLocaleString(locale)
  const pages = Math.max(1, Math.ceil(results.length / pageSize)),
    idx = Math.min(page, pages - 1)
  const max = bins.reduce((m, b) => Math.max(m, b[metric]), 0)
  const total = agents.reduce((n, a) => n + a[1], 0)
  const ticks = Math.min(5, bins.length)
  function reset() {
    setPage(0)
    setInvalid(false)
  }
  function clear() {
    reset()
    setAgent(undefined)
    setProject(undefined)
  }
  function browse(interval: Interval, id?: string, selectedAgent = agent, selectedProject = project) {
    const rows =
      interval === current && selectedAgent === agent && selectedProject === project
        ? results
        : summarize(data, interval, selectedAgent, selectedProject).results
    const caption = [
      label(interval),
      selectedAgent && AGENTS[selectedAgent].label,
      selectedProject && projectFromCwd(selectedProject),
    ]
      .filter(Boolean)
      .join(' · ')
    onSessions(new Map(rows.map(({ summary, last }) => [summary.id, last])), caption, id)
  }
  function showHistory() {
    setHistory(true)
    reset()
  }
  function overview() {
    setHistory(false)
    reset()
  }
  function choose(p: Period) {
    reset()
    if (p === 'insCustom') setCustom(active)
    setPeriod(p)
  }
  return (
    <>
      <header className="ins-between">
        <div className="ins-row">
          <button aria-pressed={!history} onClick={overview}>
            {t('insOverview')}
          </button>
          <button aria-pressed={history} onClick={() => showHistory()}>
            {t('insHistory')}
          </button>
        </div>
        <div className="ins-row">
          {data.entries.length > 0 && (
            <button className="ins-link" onClick={() => setAnnual(true)}>
              {t('rwTitle')} ↗
            </button>
          )}
        </div>
      </header>
      <section className="ins-page">
        <div className="ins-between">
          <div>
            <h2>{t(history ? 'insHistory' : 'insTitle')}</h2>
            <small>
              {label(active)} · {t('insLocal')}
            </small>
          </div>
          <div className="ins-row ins-period">
            {periods.map((p) => (
              <button key={p} aria-pressed={period === p} onClick={() => choose(p)}>
                {t(p)}
              </button>
            ))}
          </div>
        </div>
        {period === 'insCustom' && (
          <form
            className="ins-row"
            onSubmit={(e) => {
              e.preventDefault()
              const fields = new FormData(e.currentTarget)
              const from = Date.parse(String(fields.get('start'))) / 86400000,
                to = Date.parse(String(fields.get('end'))) / 86400000
              if (!(from <= to && to <= data.today)) {
                setInvalid(true)
                return
              }
              reset()
              setCustom({ from, to })
            }}
          >
            <input
              aria-label={t('insStart')}
              name="start"
              type="date"
              required
              min="2000-01-01"
              max={isoDay(data.today)}
              defaultValue={isoDay(custom.from)}
            />
            –
            <input
              aria-label={t('insEnd')}
              name="end"
              type="date"
              required
              min="2000-01-01"
              max={isoDay(data.today)}
              defaultValue={isoDay(custom.to)}
            />
            <button className="btn">{t('insApply')}</button>
            {invalid && <small role="alert">{t('insInvalid')}</small>}
          </form>
        )}
        {(agent || project) && (
          <div className="ins-row ins-chips">
            {agent && (
              <button
                onClick={() => {
                  setAgent(undefined)
                  setPage(0)
                }}
              >
                {AGENTS[agent].label} ×
              </button>
            )}
            {project && (
              <button
                title={project}
                onClick={() => {
                  setProject(undefined)
                  setPage(0)
                }}
              >
                {projectFromCwd(project)} ×
              </button>
            )}
            <button onClick={clear}>{t('insClear')}</button>
          </div>
        )}
        {history ? (
          <div>
            <div className="ins-between ins-heading">
              <h3>
                {t('insCount', { n: number(results.length) })} · {t('insMatching', { n: stats.messages })}
              </h3>
              <button className="ins-link" onClick={overview}>
                ← {t('insReturn')}
              </button>
            </div>
            <div className="ins-panel">
              {results.slice(idx * pageSize, (idx + 1) * pageSize).map(({ summary: s, last, count }) => (
                <button className="ins-item" key={s.id} onClick={() => browse(current, s.id)}>
                  <span>
                    <b>{s.title}</b>
                    <small>
                      {new Date(last).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })} ·{' '}
                      {s.project === 'Unknown project' ? t('unknownProject') : s.project}
                    </small>
                  </span>
                  <span>{AGENTS[s.agent].label}</span>
                  <span>{t('insMatching', { n: count })} ›</span>
                </button>
              ))}
            </div>
            {pages > 1 && (
              <div className="ins-between ins-heading">
                <button className="btn" disabled={!idx} onClick={() => setPage(idx - 1)}>
                  ← {t('insPrev')}
                </button>
                {idx + 1} / {pages}
                <button className="btn" disabled={idx + 1 >= pages} onClick={() => setPage(idx + 1)}>
                  {t('insNext')} →
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="ins-stats" aria-live="polite">
              {(
                [
                  ['rwDays', stats.days],
                  ['rwSessions', results.length],
                  ['rwMessages', stats.messages],
                  ['rwProject', stats.folders],
                ] as [DictKey, number][]
              ).map(([k, n], i) => (
                <div className="ins-panel" key={k}>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d={icons[i]} />
                  </svg>
                  {t(k)}
                  <b>{number(n)}</b>
                </div>
              ))}
            </div>
            {results.length > 0 && (
              <>
                <div className="ins-panel">
                  <div className="ins-between">
                    <div>
                      <h3>{t('insTrend')}</h3>
                      <small>
                        {t(stats.unit)} · {t('insPeak', { n: number(max) })}
                      </small>
                    </div>
                    <div className="ins-row">
                      <button aria-pressed={metric === 'messages'} onClick={() => setMetric('messages')}>
                        {t('rwMessages')}
                      </button>
                      <button aria-pressed={metric === 'sessions'} onClick={() => setMetric('sessions')}>
                        {t('rwSessions')}
                      </button>
                    </div>
                  </div>
                  <div className="ins-bars">
                    {bins.map((b) => {
                      const hint =
                        label(b) +
                        ' · ' +
                        t(metric === 'sessions' ? 'rwSessions' : 'rwMessages') +
                        ' ' +
                        number(b[metric])
                      return (
                        <button
                          key={b.from}
                          disabled={!b.sessions}
                          aria-label={hint}
                          title={hint}
                          onClick={() => browse(b)}
                        >
                          <i style={{ height: (100 * b[metric]) / max + '%' }} />
                        </button>
                      )
                    })}
                  </div>
                  <div className="ins-between ins-axis">
                    {Array.from({ length: ticks }, (_, i) => {
                      const b = bins[Math.round((i * (bins.length - 1)) / Math.max(1, ticks - 1))]
                      return (
                        <small key={b.from}>
                          {stats.unit === 'insYearly'
                            ? isoDay(b.from).slice(0, 4)
                            : stats.unit === 'insMonthly'
                              ? isoDay(b.from).slice(2, 7)
                              : isoDay(b.from).slice(5)}
                        </small>
                      )
                    })}
                  </div>
                  <div className="ins-between">
                    <small>{t('insHint')}</small>
                    <button className="ins-link" onClick={() => browse(current)}>
                      {t('insView', { n: results.length })} →
                    </button>
                  </div>
                </div>
                <div className="ins-duo">
                  <div className="ins-panel">
                    <div className="ins-between">
                      <h3>{t('insAgents')}</h3>
                      <small>{t('rwRatio')}</small>
                    </div>
                    {agents.map(([id, n]) =>
                      rank(
                        id,
                        AGENTS[id].label,
                        (100 * n) / total,
                        (n / total).toLocaleString(locale, { style: 'percent', maximumFractionDigits: 1 }),
                        AGENTS[id].color,
                        id === agent,
                        () => setAgent(id === agent ? undefined : id),
                        t('wsGoProject', { name: AGENTS[id].label }),
                        () => browse(current, undefined, id),
                      ),
                    )}
                  </div>
                  <div className="ins-panel">
                    <div className="ins-between">
                      <h3>{t('insProjects')}</h3>
                      <small>{t('rwSessions')}</small>
                    </div>
                    {!projects.length && <p>{t('rwUnknown')}</p>}
                    {projects.slice(0, expanded ? undefined : 5).map(([path, n]) =>
                      rank(
                        path,
                        projectFromCwd(path),
                        (100 * n) / projects[0][1],
                        number(n),
                        'var(--ins-bar)',
                        path === project,
                        () => setProject(path === project ? undefined : path),
                        t('wsGoProject', { name: projectFromCwd(path) }),
                        () => browse(current, undefined, agent, path),
                      ),
                    )}
                    {projects.length > 5 && (
                      <button className="ins-link" onClick={() => setExpanded(!expanded)}>
                        {t(expanded ? 'insLess' : 'insMore')}
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </>
        )}
        {!results.length && (
          <div className="ins-panel">
            {t(data.entries.length ? 'insEmpty' : 'rwEmpty')}{' '}
            {data.entries.length > 0 && (
              <button
                className="ins-link"
                onClick={() => {
                  clear()
                  choose('insAll')
                }}
              >
                {t('insAll')}
              </button>
            )}
          </div>
        )}
        {!history && data.entries.length > 0 && (
          <Banner year={Number(isoDay(data.last).slice(0, 4))} t={t} open={() => setAnnual(true)} />
        )}
        <details>
          <summary>
            {t('insCoverage')} · {data.entries.length ? label({ from: data.first, to: data.last }) : t('rwEmpty')}{' '}
            {data.missing + data.uncached + issues > 0 && t('rwPartial')}
          </summary>
          <p>{t('rwExplain')}</p>
          <p>{t('rwIssues', { missing: data.missing, uncached: data.uncached, issues })}</p>
          <p>{t('insExplain')}</p>
        </details>
      </section>
      {annual && (
        <Rewind summaries={summaries} issues={issues} t={t} locale={locale} onClose={() => setAnnual(false)} />
      )}
    </>
  )
}
