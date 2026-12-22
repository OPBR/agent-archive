import type { AgentMessage, AgentSession } from './types'

export interface SearchHit {
  sessionId: string
  messageId: string
  messageIndex: number
  /** 0–1 relevance, higher is better. */
  score: number
  /** Safe HTML snippet with <mark> around matches. */
  snippet: string
}

export interface FoldedSearchText {
  /** Lowercased text with Latin diacritics and Vietnamese đ/Đ folded. */
  folded: string
  /** Original UTF-16 start index for each folded code unit. */
  starts: number[]
  /** Original UTF-16 end index for each folded code unit. */
  ends: number[]
}

function foldLatinChar(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/g, 'd')
}

export function foldSearchText(text: string): FoldedSearchText {
  let folded = ''
  const starts: number[] = []
  const ends: number[] = []
  let index = 0
  for (const char of text) {
    const next = index + char.length
    const normalized = foldLatinChar(char.toLowerCase())
    for (let i = 0; i < normalized.length; i += 1) {
      folded += normalized[i]
      starts.push(index)
      ends.push(next)
    }
    index = next
  }
  return { folded, starts, ends }
}

function tokenize(q: string): string[] {
  // Split on whitespace only. Splitting on punctuation breaks hyphenated
  // terms (e.g. "http-only" would match every "http" and every "only").
  // Matching is substring-based, case-insensitive and folds Latin
  // diacritics (including Vietnamese đ/Đ), so CJK queries and camelCase
  // identifiers still work as single terms.
  return foldSearchText(q)
    .folded.split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

interface Range {
  start: number
  end: number
}

/**
 * Build a snippet around the first match. Text is HTML-escaped before match
 * markers are inserted, so log content can never become executable markup.
 */
function snippetFor(text: string, terms: string[], radius = 60): string {
  if (!text) return ''
  const { folded, starts, ends } = foldSearchText(text)
  const pattern = terms.map(escapeRegExp).join('|')
  const ranges: Range[] = []
  if (pattern && folded) {
    const re = new RegExp(pattern, 'g')
    let match: RegExpExecArray | null
    while ((match = re.exec(folded)) !== null && ranges.length < 500) {
      if (!match[0]) {
        re.lastIndex += 1
        continue
      }
      const foldedStart = match.index
      const foldedEnd = foldedStart + match[0].length
      const start = starts[foldedStart] ?? 0
      const end = ends[foldedEnd - 1] ?? text.length
      ranges.push({ start, end })
    }
  }
  ranges.sort((a, b) => a.start - b.start)

  const first = ranges[0]?.start ?? 0
  const start = Math.max(0, first - radius)
  const end = Math.min(text.length, first + radius * 2)
  const visible = ranges.filter((r) => r.start < end && r.end > start)

  let out = ''
  let cursor = start
  for (const range of visible) {
    const from = Math.max(range.start, start, cursor)
    const to = Math.min(range.end, end)
    if (to <= from) continue
    out += escapeHtml(text.slice(cursor, from))
    out += `<mark>${escapeHtml(text.slice(from, to))}</mark>`
    cursor = to
  }
  out += escapeHtml(text.slice(cursor, end))
  return `${start > 0 ? '…' : ''}${out}${end < text.length ? '…' : ''}`
}

/**
 * In-memory full-text search for the CLI. The desktop app uses the same
 * ranking idea in SQLite FTS5 (src-tauri/src/main.rs); this implementation
 * additionally matches arbitrary substrings. Searches prompts,
 * assistant replies, tool names, tool inputs and thinking text.
 */
export interface SearchResultSet {
  hits: SearchHit[]
  total: number
}

export function searchSessionsDetailed(
  sessions: AgentSession[],
  query: string,
  limit = 100,
  messageFilter?: (message: AgentMessage, session: AgentSession) => boolean,
): SearchResultSet {
  const terms = tokenize(query)
  if (terms.length === 0) return { hits: [], total: 0 }
  const hits: SearchHit[] = []
  for (const session of sessions) {
    for (let messageIndex = 0; messageIndex < session.messages.length; messageIndex++) {
      const m = session.messages[messageIndex]!
      if (messageFilter && !messageFilter(m, session)) continue
      const haystack = [m.text, m.toolName ?? '', m.toolInput ?? '', m.thinking ?? ''].join('\n')
      const folded = foldSearchText(haystack).folded
      let matched = 0
      for (const t of terms) if (folded.includes(t)) matched++
      if (matched === 0) continue
      // All terms matched beats partial; user prompts beat tool noise.
      const score = matched / terms.length + (m.role === 'user' ? 0.15 : 0) + (m.text.length > 0 ? 0.05 : 0)
      hits.push({
        sessionId: session.id,
        messageId: m.id,
        messageIndex,
        score: Math.min(1.2, score),
        snippet: snippetFor(m.text || m.toolInput || m.toolName || '', terms),
      })
    }
  }
  const total = hits.length
  return { hits: hits.toSorted((a, b) => b.score - a.score).slice(0, limit), total }
}

export function searchSessions(
  sessions: AgentSession[],
  query: string,
  limit = 100,
  messageFilter?: (message: AgentMessage, session: AgentSession) => boolean,
): SearchHit[] {
  return searchSessionsDetailed(sessions, query, limit, messageFilter).hits
}
