import type { AgentSession } from './types'

export interface SearchHit {
  sessionId: string
  messageId: string
  messageIndex: number
  /** 0–1 relevance, higher is better. */
  score: number
  /** Snippet with <mark> around matches. */
  snippet: string
}

function tokenize(q: string): string[] {
  // Split on whitespace only. Splitting on punctuation breaks hyphenated
  // terms (e.g. "http-only" would match every "http" and every "only").
  // Matching is substring-based and case-insensitive, so CJK queries and
  // camelCase identifiers still work as single terms.
  return q
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
}

function snippetFor(text: string, terms: string[], radius = 60): string {
  const lower = text.toLowerCase()
  let first = -1
  for (const t of terms) {
    const i = lower.indexOf(t)
    if (i >= 0 && (first < 0 || i < first)) first = i
  }
  const start = first < 0 ? 0 : Math.max(0, first - radius)
  const end = first < 0 ? Math.min(text.length, radius * 2) : Math.min(text.length, first + radius)
  let snippet = text.slice(start, end)
  for (const t of terms) {
    const re = new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi')
    snippet = snippet.replace(re, '<mark>$1</mark>')
  }
  return `${start > 0 ? '…' : ''}${snippet}${end < text.length ? '…' : ''}`
}

/**
 * In-memory full-text search. The Tauri build mirrors this ranking in
 * SQLite FTS5 (see src-tauri/src/main.rs); this implementation is the one
 * used by the web demo and the CLI, and is covered by tests.
 * Searches prompts, assistant replies, tool names and tool inputs.
 */
export function searchSessions(sessions: AgentSession[], query: string, limit = 100): SearchHit[] {
  const terms = tokenize(query)
  if (terms.length === 0) return []
  const hits: SearchHit[] = []
  for (const session of sessions) {
    for (let messageIndex = 0; messageIndex < session.messages.length; messageIndex++) {
      const m = session.messages[messageIndex]!
      const haystack = [m.text, m.toolName ?? '', m.toolInput ?? '', m.thinking ?? ''].join('\n')
      const lower = haystack.toLowerCase()
      let matched = 0
      for (const t of terms) if (lower.includes(t)) matched++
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
  return hits.toSorted((a, b) => b.score - a.score).slice(0, limit)
}

export function highlightHtml(text: string, query: string): string {
  const terms = tokenize(query)
  if (terms.length === 0) return text
  let out = text
  for (const t of terms) {
    const re = new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi')
    out = out.replace(re, '<mark>$1</mark>')
  }
  return out
}
