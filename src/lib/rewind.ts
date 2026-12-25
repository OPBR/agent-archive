import { AGENTS, stripEnvelopes, type AgentId, type AgentMessage, type SessionSummary } from './types'

export function userTimes(messages: AgentMessage[]) {
  return messages.flatMap((m) => {
    if (m.role !== 'user') return []
    const body = stripEnvelopes(m.text)
    if (
      !body ||
      /^# AGENTS\.md instructions for [^\n]+$/.test(body) ||
      /^\[Request interrupted by user(?: for tool use)?\]$/.test(body)
    )
      return []
    const time = Date.parse(m.timestamp ?? '')
    return [Number.isFinite(time) ? time : null]
  })
}

export type Activity = {
  sessions: Set<string>
  days: Map<number, Set<AgentId>>
  counts: number[]
  hours: number[]
  agents: Map<AgentId, number>
  projects: Map<string, Set<number>>
  messages: number
}
function activity(year: number): Activity {
  return {
    sessions: new Set(),
    days: new Map(),
    counts: Array((Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86400000).fill(0),
    hours: Array(24).fill(0),
    agents: new Map(),
    projects: new Map(),
    messages: 0,
  }
}
export function visitActivity(
  summaries: SessionSummary[],
  rows: [string, string, string][],
  now: number,
  visit: (s: SessionSummary, project: string, date: Date) => void,
) {
  const cache = new Map(rows.map(([key, stamp, data]) => [key, { stamp, data }]))

  let missing = 0,
    uncached = 0
  const seen = new Set<string>()
  for (const s of summaries) {
    const key = s.sourceKey ?? s.filePath
    const row = cache.get(key)
    if (!row || row.stamp !== s.sourceStamp) {
      uncached++
      continue
    }
    if (seen.has(key)) continue
    seen.add(key)
    const times: unknown = JSON.parse(row.data)
    if (!Array.isArray(times)) throw new Error('Invalid activity data')
    const cwd = s.cwd.trim().replace(/[\\/]+$/, '')
    const project = /^[a-z]:[\\/]/i.test(cwd) ? cwd.replaceAll('\\', '/').toLowerCase() : cwd
    for (const ms of times) {
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < Date.UTC(2000, 0, 1) || ms > now) {
        missing++
        continue
      }
      visit(s, project === 'Unknown project' ? '' : project, new Date(ms))
    }
  }
  return { missing, uncached }
}

export function collectYears(summaries: SessionSummary[], rows: [string, string, string][], now = Date.now()) {
  const years = new Map<number, Activity>()
  const coverage = visitActivity(summaries, rows, now, (s, project, date) => {
    const key = s.sourceKey ?? s.filePath
    const year = date.getFullYear()
    const d = (Date.UTC(year, date.getMonth(), date.getDate()) - Date.UTC(year, 0, 1)) / 86400000
    const a = years.get(year) ?? activity(year)
    years.set(year, a)
    a.messages++
    a.counts[d]++
    a.hours[date.getHours()]++
    a.sessions.add(key)
    a.agents.set(s.agent, (a.agents.get(s.agent) ?? 0) + 1)
    if (!a.days.has(d)) a.days.set(d, new Set())
    a.days.get(d)!.add(s.agent)
    if (project) {
      if (!a.projects.has(project)) a.projects.set(project, new Set())
      a.projects.get(project)!.add(d)
    }
  })
  return { years, ...coverage }
}

export function describe(a: Activity, year: number) {
  const days = a.days.size
  const agents = [...a.agents]
    .toSorted((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))
    .map(([id, n]) => ({
      name: AGENTS[id].label,
      color: AGENTS[id].color,
      n,
      percent: Math.round((100 * n) / a.messages),
    }))
  let streak = 0,
    end = 0,
    len = 0
  a.counts.forEach((n, i) => {
    len = n ? len + 1 : 0
    if (len > streak) {
      streak = len
      end = i
    }
  })
  const first = a.counts.findIndex(Boolean),
    last = a.counts.findLastIndex(Boolean)
  const multi = [...a.days.values()].filter((s) => s.size > 1).length
  const peak = a.hours.indexOf(Math.max(...a.hours))
  const projects = [...a.projects]
    .map(([path, set]) => ({ name: path.split(/[\\/]/).pop()!, n: set.size }))
    .toSorted((x, y) => y.n - x.n)
  const night = a.hours.reduce((sum, n, h) => sum + (h >= 22 || h < 5 ? n : 0), 0)
  const persona =
    days < 10
      ? 'rwExplorer'
      : multi >= 5 && agents.length >= 3
        ? 'rwConductor'
        : streak >= 21
          ? 'rwSteady'
          : night / a.messages >= 0.4
            ? 'rwNight'
            : projects.length >= 10
              ? 'rwProjects'
              : 'rwExplorer'
  // Share payload is an allowlist. Never spread an activity or session into it.
  const card = {
    year,
    days,
    sessions: a.sessions.size,
    messages: a.messages,
    projectCount: projects.length,
    agents,
    persona,
    first,
    last,
    multi,
    streak,
    counts: a.counts,
  } as const
  return { card, projects, peak, hours: a.hours, end }
}
export type RewindCard = ReturnType<typeof describe>['card']
export function dayLabel(year: number, day: number, locale: string) {
  return new Date(year, 0, day + 1).toLocaleDateString(locale, { month: 'short', day: 'numeric' })
}
