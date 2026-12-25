import { visitActivity } from './rewind'
import type { SessionSummary, AgentId } from './types'

// Calendar days, independent of the length of a local day at DST transitions.
const DAY = 86400000
export const dayNumber = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY
export const isoDay = (n: number) => new Date(n * DAY).toISOString().slice(0, 10)
export const periods = ['insWeek', 'insMonth', 'insCurrent', 'insYear', 'insAll', 'insCustom'] as const
export type Period = (typeof periods)[number]
export type Interval = { from: number; to: number }
type Entry = { summary: SessionSummary; project: string; days: Map<number, { count: number; last: number }> }
export function indexActivity(summaries: SessionSummary[], rows: [string, string, string][], now = Date.now()) {
  const entries = new Map<SessionSummary, Entry>()
  const today = dayNumber(new Date(now))
  let first = today,
    last = -Infinity
  const coverage = visitActivity(summaries, rows, now, (summary, project, date) => {
    const d = dayNumber(date)
    first = Math.min(first, d)
    last = Math.max(last, d)
    let entry = entries.get(summary)
    if (!entry) {
      entry = { summary, project, days: new Map() }
      entries.set(summary, entry)
    }
    const prev = entry.days.get(d)
    entry.days.set(d, { count: (prev?.count ?? 0) + 1, last: Math.max(prev?.last ?? 0, date.getTime()) })
  })
  return { entries: [...entries.values()], first, last, today, ...coverage }
}
export type ActivityIndex = ReturnType<typeof indexActivity>
export function periodWindow(period: Period, data: ActivityIndex, custom: Interval): Interval {
  if (period === 'insCustom') return custom
  const { today: to, first } = data
  const date = new Date(to * DAY)
  switch (period) {
    case 'insWeek':
      return { from: to - 6, to }
    case 'insMonth':
      return { from: to - 29, to }
    case 'insCurrent':
      return { from: to - date.getUTCDate() + 1, to }
    case 'insYear':
      return { from: Date.UTC(date.getUTCFullYear(), 0, 1) / DAY, to }
    case 'insAll':
      return { from: first, to }
  }
}
function buckets({ from, to }: Interval) {
  const size = to - from + 1
  const unit = size <= 31 ? 'insDaily' : size <= 210 ? 'insWeekly' : size <= 1096 ? 'insMonthly' : 'insYearly'
  const bins = []
  for (let start = from; start <= to;) {
    const date = new Date(start * DAY),
      y = date.getUTCFullYear()
    const next =
      unit === 'insDaily'
        ? start + 1
        : unit === 'insWeekly'
          ? start + 7
          : unit === 'insMonthly'
            ? Date.UTC(y, date.getUTCMonth() + 1, 1) / DAY
            : Date.UTC(y + 1, 0, 1) / DAY
    bins.push({ from: start, to: Math.min(next - 1, to), messages: 0, sessions: 0 })
    start = next
  }
  return { unit, bins } as const
}
export function summarize(data: ActivityIndex, window: Interval, agent?: AgentId, project?: string) {
  const { bins, unit } = buckets(window)
  const byDay = new Map<number, (typeof bins)[number]>()
  for (const b of bins) for (let d = b.from; d <= b.to; d++) byDay.set(d, b)
  const days = new Set<number>(),
    folders = new Set<string>()
  const agents = new Map<AgentId, number>(),
    projects = new Map<string, number>()
  const results: { summary: SessionSummary; last: number; count: number }[] = []
  let messages = 0
  for (const entry of data.entries) {
    const { summary, project: cwd } = entry
    const includeAgent = !agent || agent === summary.agent,
      includeProject = !project || cwd === project
    if (!includeAgent && !includeProject) continue
    let count = 0,
      last = 0
    const seen = new Set<(typeof bins)[number]>()
    for (const [d, value] of entry.days) {
      const bin = byDay.get(d)
      if (!bin) continue
      count += value.count
      last = Math.max(last, value.last)
      if (!includeAgent || !includeProject) continue
      days.add(d)
      bin.messages += value.count
      if (!seen.has(bin)) {
        bin.sessions++
        seen.add(bin)
      }
    }
    if (!count) continue
    // Each ranking keeps its own alternatives available while the other filter applies.
    if (includeProject) agents.set(summary.agent, (agents.get(summary.agent) ?? 0) + count)
    if (includeAgent && cwd) projects.set(cwd, (projects.get(cwd) ?? 0) + 1)
    if (!includeAgent || !includeProject) continue
    if (cwd) folders.add(cwd)
    messages += count
    results.push({ summary, last, count })
  }
  return {
    bins,
    unit,
    days: days.size,
    folders: folders.size,
    messages,
    agents: [...agents].toSorted((a, b) => b[1] - a[1]),
    projects: [...projects].toSorted((a, b) => b[1] - a[1]),
    results: results.toSorted((a, b) => b.last - a.last),
  }
}
