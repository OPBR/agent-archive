import { AGENTS, type AgentSession } from './types'

export interface ExportOptions {
  includeToolCalls: boolean
  includeThinking: boolean
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  includeToolCalls: false,
  includeThinking: false,
}

function safeFileName(name: string): string {
  return (
    name
      // oxlint-disable-next-line no-control-regex -- intentional: strip control chars from file names
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
      // Keep generated names safe inside Markdown link destinations.
      .replace(/[#%()[\]]/g, '')
      .replace(/\s+/g, '-')
      .slice(0, 80)
      .replace(/-+$/, '') || 'session'
  )
}

function markdownLinkText(text: string): string {
  return text.replace(/[\\[\]]/g, (c) => `\\${c}`)
}

export function sessionToMarkdown(session: AgentSession, opts: ExportOptions = DEFAULT_EXPORT_OPTIONS): string {
  const lines: string[] = []
  lines.push(`# ${session.title}`)
  lines.push('')
  lines.push(`- **Agent:** ${AGENTS[session.agent].label}`)
  lines.push(`- **Project:** ${session.project}`)
  if (session.cwd) lines.push(`- **Working directory:** \`${session.cwd}\``)
  lines.push(`- **Started:** ${session.startedAt}`)
  lines.push(`- **Updated:** ${session.updatedAt}`)
  lines.push(`- **Messages:** ${session.messageCount}`)
  lines.push(`- **Source file:** \`${session.filePath}\` (read-only — exported by Agent Archive, never modified)`)
  lines.push('')
  lines.push('---')
  for (const m of session.messages) {
    const imageMarkers = (m.images ?? []).map(() => '> Image')
    if (m.role === 'tool') {
      if (!opts.includeToolCalls) continue
      lines.push('', `### 🔧 Tool: ${m.toolName ?? 'tool'}`, '')
      if (m.toolInput) lines.push('```json', m.toolInput, '```', '')
      if (m.text) lines.push(m.text, '')
      if (imageMarkers.length > 0) lines.push(imageMarkers.join('\n'), '')
      continue
    }
    if (m.role === 'system') {
      lines.push('', `> ${m.text}`, '')
      if (imageMarkers.length > 0) lines.push(imageMarkers.join('\n'), '')
      continue
    }
    const heading = m.role === 'user' ? '## 👤 You' : '## 🤖 Assistant'
    lines.push('', heading, '')
    if (m.text) lines.push(m.text, '')
    if (imageMarkers.length > 0) lines.push(imageMarkers.join('\n'), '')
    if (m.thinking && opts.includeThinking) {
      lines.push('', '<details><summary>Thinking</summary>', '', m.thinking, '', '</details>', '')
    }
    if (m.toolName) {
      lines.push('', `> Tool call: \`${m.toolName}\``, '')
      if (opts.includeToolCalls && m.toolInput) lines.push('```json', m.toolInput, '```', '')
    }
  }
  lines.push('', '---', '', '_Exported with Agent Archive — local, open source, no cloud._', '')
  return lines.join('\n')
}

/** Fields available from a session summary without loading its messages. */
type IndexEntry = Pick<AgentSession, 'title' | 'project' | 'updatedAt' | 'agent' | 'messageCount'>

export function indexMarkdown(sessions: IndexEntry[], fileNames = exportFileNames(sessions)): string {
  const lines = ['# Agent Archive — Index', '', `Exported ${sessions.length} session(s).`, '']
  const names = new Map<IndexEntry, string>()
  sessions.forEach((s, i) => names.set(s, fileNames[i] ?? exportFileName(s)))
  const byProject = new Map<string, IndexEntry[]>()
  for (const s of sessions) {
    const list = byProject.get(s.project) ?? []
    list.push(s)
    byProject.set(s.project, list)
  }
  for (const [project, list] of [...byProject.entries()].toSorted()) {
    lines.push(`## ${project}`, '')
    for (const s of list) {
      const date = s.updatedAt.slice(0, 10)
      lines.push(
        `- [${markdownLinkText(s.title)}](${names.get(s)}) — ${AGENTS[s.agent].label}, ${date}, ${s.messageCount} messages`,
      )
    }
    lines.push('')
  }
  return lines.join('\n')
}

export function exportFileName(session: Pick<AgentSession, 'updatedAt' | 'agent' | 'title'>): string {
  const date = session.updatedAt.slice(0, 10)
  return `${safeFileName(`${date}-${session.agent}-${session.title}`)}.md`
}

/**
 * One filename per session for a batch export. Sessions often share a title
 * and date, so duplicates get a numeric suffix; comparison is case-insensitive
 * to stay unique on Windows and macOS filesystems.
 */
export function exportFileNames(sessions: Pick<AgentSession, 'updatedAt' | 'agent' | 'title'>[]): string[] {
  const used = new Set<string>()
  const nextSuffix = new Map<string, number>()
  return sessions.map((session) => {
    const base = exportFileName(session)
    const baseKey = base.toLowerCase()
    let candidate = base
    if (used.has(baseKey)) {
      const stem = base.slice(0, -3)
      let n = nextSuffix.get(baseKey) ?? 1
      do {
        n++
        candidate = `${stem}-${n}.md`
      } while (used.has(candidate.toLowerCase()))
      nextSuffix.set(baseKey, n)
    }
    used.add(candidate.toLowerCase())
    return candidate
  })
}
