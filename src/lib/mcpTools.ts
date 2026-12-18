import { AGENTS, type AgentId, type AgentSession, type SessionSummary } from './types'
import { searchSessionsDetailed } from './search'

export interface SearchParams {
  query: string
  agent?: string
  project?: string
  since?: string
  until?: string
  role?: string
  limit?: number
}

export interface GetSessionParams {
  session_id: string
  include_tools?: boolean
  max_chars?: number
}

export interface RecentParams {
  limit?: number
  project?: string
  agent?: string
}

export interface ArchiveAgent {
  id: AgentId
  label: string
  sessionCount: number
}

function stripHtml(value: string): string {
  return value
    .replace(/<mark>/g, '')
    .replace(/<\/mark>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

function inRange(iso: string, since?: string, until?: string): boolean {
  if (!since && !until) return true
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return false
  if (since) {
    const s = Date.parse(since)
    if (!Number.isNaN(s) && t < s) return false
  }
  if (until) {
    const u = Date.parse(until)
    if (!Number.isNaN(u) && t >= u) return false
  }
  return true
}

export function filterSessions(
  sessions: AgentSession[],
  opts: { agent?: string; project?: string; since?: string; until?: string } = {},
): AgentSession[] {
  const project = opts.project?.trim().toLowerCase()
  return sessions.filter((s) => {
    if (opts.agent && s.agent !== opts.agent) return false
    if (project && ![s.project, s.cwd].some((p) => p.toLowerCase().includes(project))) return false
    return inRange(s.updatedAt, opts.since, opts.until)
  })
}

/** Plain-text search results for MCP; snippets never include HTML markup. */
export function searchArchive(sessions: AgentSession[], params: SearchParams) {
  const query = params.query.trim()
  const limit = Math.max(1, Math.min(50, Math.floor(params.limit ?? 10)))
  if (!query) return { query, results: [], total: 0 }
  const candidates = filterSessions(sessions, params)
  const byId = new Map(candidates.map((s) => [s.id, s]))
  const role = params.role?.trim().toLowerCase()
  const { hits, total } = searchSessionsDetailed(candidates, query, 500, (message) => !role || message.role === role)
  const results = []
  for (const hit of hits) {
    const session = byId.get(hit.sessionId)
    if (!session) continue
    const message = session.messages[hit.messageIndex]
    if (!message) continue
    if (role && message.role !== role) continue
    if (results.length >= limit) continue
    results.push({
      sessionId: session.id,
      title: session.title,
      agent: session.agent,
      project: session.project,
      updatedAt: session.updatedAt,
      messageId: hit.messageId,
      messageIndex: hit.messageIndex,
      role: message.role,
      snippet: stripHtml(hit.snippet).slice(0, 1000),
    })
  }
  return { query, results, total }
}

export function getArchiveSession(sessions: AgentSession[], params: GetSessionParams) {
  const session = sessions.find((s) => s.id === params.session_id)
  if (!session) return { error: `Session not found: ${params.session_id}` }
  const includeTools = params.include_tools === true
  const maxChars = Math.max(500, Math.min(200_000, Math.floor(params.max_chars ?? 20_000)))
  let used = 0
  let truncated = false
  const messages = []
  for (const m of session.messages) {
    if (!includeTools && m.role === 'tool') continue
    const remaining = maxChars - used
    if (remaining <= 0) {
      truncated = true
      break
    }
    const toolInput = includeTools && m.toolInput ? m.toolInput.slice(0, Math.min(2000, remaining)) : undefined
    if (toolInput) used += toolInput.length
    const remainingText = maxChars - used
    if (remainingText <= 0) {
      if (m.text || (includeTools && m.toolName)) truncated = true
      if (!toolInput) break
    }
    const text = m.text.length > remainingText ? m.text.slice(0, remainingText) : m.text
    if (m.text.length > remainingText) truncated = true
    used += text.length
    messages.push({
      id: m.id,
      role: m.role,
      timestamp: m.timestamp,
      ...(includeTools && m.toolName ? { toolName: m.toolName } : {}),
      ...(toolInput ? { toolInput } : {}),
      text,
    })
  }
  return {
    session: {
      id: session.id,
      title: session.title,
      agent: session.agent,
      project: session.project,
      cwd: session.cwd,
      startedAt: session.startedAt,
      updatedAt: session.updatedAt,
      messageCount: session.messageCount,
      userMessageCount: session.userMessageCount,
      filePath: session.filePath,
    },
    messages,
    truncated,
  }
}

export function listRecentSessions(sessions: AgentSession[], params: RecentParams = {}) {
  const limit = Math.max(1, Math.min(100, Math.floor(params.limit ?? 20)))
  const candidates = filterSessions(sessions, { agent: params.agent, project: params.project })
  return {
    sessions: candidates
      .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, limit)
      .map((s) => ({
        id: s.id,
        title: s.title,
        agent: s.agent,
        project: s.project,
        cwd: s.cwd,
        updatedAt: s.updatedAt,
        messageCount: s.messageCount,
      })),
  }
}

export function listArchiveProjects(sessions: AgentSession[]) {
  const map = new Map<string, { project: string; sessionCount: number; lastUpdatedAt: string; agents: Set<AgentId> }>()
  for (const s of sessions) {
    const key = s.project || s.cwd || 'Unknown project'
    const entry = map.get(key) ?? { project: key, sessionCount: 0, lastUpdatedAt: '', agents: new Set<AgentId>() }
    entry.sessionCount++
    entry.agents.add(s.agent)
    if (s.updatedAt > entry.lastUpdatedAt) entry.lastUpdatedAt = s.updatedAt
    map.set(key, entry)
  }
  return {
    projects: [...map.values()]
      .toSorted((a, b) => b.lastUpdatedAt.localeCompare(a.lastUpdatedAt))
      .map((p) => ({
        project: p.project,
        sessionCount: p.sessionCount,
        lastUpdatedAt: p.lastUpdatedAt,
        agents: [...p.agents],
      })),
  }
}

export function listArchiveAgents(sessions: Pick<SessionSummary, 'agent'>[]): { agents: ArchiveAgent[] } {
  const counts = new Map<AgentId, number>()
  for (const s of sessions) counts.set(s.agent, (counts.get(s.agent) ?? 0) + 1)
  return {
    agents: (Object.keys(AGENTS) as AgentId[]).map((id) => ({
      id,
      label: AGENTS[id].label,
      sessionCount: counts.get(id) ?? 0,
    })),
  }
}
