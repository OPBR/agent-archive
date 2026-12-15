import type { AgentMessage, AgentSession, SessionSummary, SourceFile } from './types'
import { SAMPLE_SESSIONS } from '../sample'

/**
 * Bump whenever parser output, message ids/order, title derivation, text
 * truncation, or searchable-text extraction changes. A mismatch marks every
 * source stale and rebuilds the cache in the background; cached summaries
 * stay visible meanwhile.
 */
export const PARSER_VERSION = 1

/** Index cap for a message body or thinking block, in UTF-16 units. */
const MAX_BODY = 16_000
/** Index cap for tool name + tool input. */
const MAX_TOOL = 4_000

export interface SourceStateRow {
  sourceKey: string
  sourceStamp: string
  parserVersion: number
  ok: boolean
  skippedLines: number
  updatedAt: string
}

export interface CacheSnapshot {
  summaries: SessionSummary[]
  sources: SourceStateRow[]
}

/**
 * Text the Rust backend indexes for a message. Titles are indexed separately
 * as a synthetic message. Control characters are stripped so log text cannot
 * forge the snippet sentinels; bodies and tool output are capped to keep the
 * index near the size of the source text.
 */
export function searchableText(message: AgentMessage): string {
  const parts: string[] = []
  const body = cap(stripControls(message.text), MAX_BODY)
  if (body.trim()) parts.push(body)
  if (message.thinking) {
    const thinking = cap(stripControls(message.thinking), MAX_BODY)
    if (thinking.trim()) parts.push(thinking)
  }
  const tool = cap(stripControls([message.toolName ?? '', message.toolInput ?? ''].join('\n')).trim(), MAX_TOOL)
  if (tool) parts.push(tool)
  return parts.join('\n')
}

// C0/C1 controls, except tab, newline and carriage return, which are kept so
// snippets read naturally. Rendered snippets collapse whitespace anyway.
const CONTROL_CHARS = /\p{Cc}/gu

function stripControls(text: string): string {
  return text.replace(CONTROL_CHARS, (c) => (c === '\t' || c === '\n' || c === '\r' ? c : ''))
}

function cap(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) : text
}

export function sessionToSummary(
  session: AgentSession,
  meta: { sourceKey?: string; sourceStamp?: string; parserVersion?: number } = {},
): SessionSummary {
  const { messages, ...rest } = session
  return {
    ...rest,
    codeBlockCount: messages.reduce((n, m) => n + m.codeBlocks.length, 0),
    sourceKey: meta.sourceKey ?? session.filePath,
    sourceStamp: meta.sourceStamp,
    parserVersion: meta.parserVersion ?? PARSER_VERSION,
  }
}

export interface ReconcileResult {
  /** Files whose stamp or parser version differs from the cache. */
  dirty: SourceFile[]
  /** Cached summaries that are still fresh and can render immediately. */
  fresh: SessionSummary[]
  /**
   * Cached summaries whose source still exists. Includes stale summaries so
   * the sidebar is populated while dirty sources re-parse in the background.
   */
  visible: SessionSummary[]
  /** Sources the Rust backend should keep when pruning. */
  keepSourceKeys: string[]
}

/**
 * Decide what needs parsing. A source is fresh when its change stamp and
 * parser version match the recorded state — including sources that parsed to
 * zero sessions, so broken or empty files are not retried on every launch.
 */
export function reconcile(
  files: SourceFile[],
  summaries: SessionSummary[],
  sources: SourceStateRow[],
  parserVersion: number = PARSER_VERSION,
): ReconcileResult {
  const stateByKey = new Map(sources.map((s) => [s.sourceKey, s]))
  const freshKeys = new Set<string>()
  const dirty: SourceFile[] = []

  for (const file of files) {
    const state = stateByKey.get(file.path)
    if (state && state.sourceStamp === file.stamp && state.parserVersion === parserVersion) {
      freshKeys.add(file.path)
    } else {
      dirty.push(file)
    }
  }

  const fresh = summaries.filter((summary) => {
    const key = summary.sourceKey ?? summary.filePath
    const state = stateByKey.get(key)
    return (
      freshKeys.has(key) &&
      summary.parserVersion === parserVersion &&
      (summary.sourceStamp === undefined || summary.sourceStamp === state?.sourceStamp)
    )
  })

  const fileKeys = new Set(files.map((file) => file.path))
  const visible = summaries.filter((summary) => fileKeys.has(summary.sourceKey ?? summary.filePath))

  return {
    dirty,
    fresh,
    visible,
    keepSourceKeys: files.map((file) => file.path),
  }
}

/** Summaries for the built-in demo data, so the browser demo matches real mode. */
export const SAMPLE_SUMMARIES: SessionSummary[] = SAMPLE_SESSIONS.map((session) => sessionToSummary(session))

/** Replace summaries with the same id, then sort newest first. */
export function mergeSummaries(existing: SessionSummary[], incoming: SessionSummary[]): SessionSummary[] {
  if (incoming.length === 0) return existing
  const byId = new Map(existing.map((s) => [s.id, s]))
  for (const summary of incoming) byId.set(summary.id, summary)
  return [...byId.values()].toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}
