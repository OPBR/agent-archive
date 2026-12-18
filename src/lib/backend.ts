import { invoke } from '@tauri-apps/api/core'
import type { AgentId, SessionSummary, SourceFile } from './types'
import type { CacheSnapshot } from './cache'

/**
 * Typed wrappers around the Rust commands. Keeping IPC in one module makes
 * argument names explicit (snake_case commands, camelCase payloads) and lets
 * tests swap the layer without touching UI code.
 */

export interface CacheSessionInput {
  sessionId: string
  agent: AgentId
  title: string
  project: string
  cwd: string
  startedAt: string
  updatedAt: string
  messageCount: number
  userMessageCount: number
  codeBlockCount: number
  filePath: string
}

export interface CachedMessageInput {
  messageId: string
  messageIndex: number
  role: string
  text: string
}

export interface CacheWriteInput {
  sourceKey: string
  sourceStamp: string
  parserVersion: number
  ok: boolean
  skippedLines: number
  session: CacheSessionInput | null
  messages: CachedMessageInput[]
}

export interface MessageHit {
  sessionId: string
  /** Empty for a title-only hit (messageIndex = -1). */
  messageId: string
  messageIndex: number
  score: number
  /** Safe HTML produced by Rust: escaped text with <mark> highlights. */
  snippet: string
  title: string
  agent: AgentId
}

export function listLogFiles(): Promise<SourceFile[]> {
  return invoke<SourceFile[]>('list_log_files')
}

export function readLogFile(path: string): Promise<string> {
  return invoke<string>('read_log_file', { path })
}

export function loadCacheSnapshot(): Promise<CacheSnapshot> {
  return invoke<CacheSnapshot>('load_cache_snapshot')
}

export function cacheSessions(writes: CacheWriteInput[]): Promise<number> {
  return invoke<number>('cache_sessions', { writes })
}

export function pruneCache(keepSourceKeys: string[]): Promise<number> {
  return invoke<number>('prune_cache', { keepSourceKeys })
}

export function searchMessages(query: string, limit?: number): Promise<MessageHit[]> {
  return invoke<MessageHit[]>('search_messages', { query, limit })
}

export function writeExport(dir: string, filename: string, content: string): Promise<string> {
  return invoke<string>('write_export', { dir, filename, content })
}

export function openInTerminal(cwd: string, command: string): Promise<void> {
  return invoke<void>('open_in_terminal', { cwd, command })
}

/** Convert a cached summary into the write payload sent back after parsing. */
export function sessionWrite(
  summary: SessionSummary,
  messages: CachedMessageInput[],
  sourceStamp: string,
  parserVersion: number,
  skippedLines = 0,
): CacheWriteInput {
  return {
    sourceKey: summary.sourceKey ?? summary.filePath,
    sourceStamp,
    parserVersion,
    ok: true,
    skippedLines,
    session: {
      sessionId: summary.id,
      agent: summary.agent,
      title: summary.title,
      project: summary.project,
      cwd: summary.cwd,
      startedAt: summary.startedAt,
      updatedAt: summary.updatedAt,
      messageCount: summary.messageCount,
      userMessageCount: summary.userMessageCount,
      codeBlockCount: summary.codeBlockCount,
      filePath: summary.filePath,
    },
    messages,
  }
}
