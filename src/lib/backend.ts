import { invoke } from '@tauri-apps/api/core'
import type { AgentId, SessionSummary, SourceFile } from './types'
import type { CacheSnapshot } from './cache'

/**
 * Typed wrappers around the Rust commands. Keeping IPC in one module makes
 * argument names explicit (snake_case commands, camelCase payloads) and lets
 * tests swap the layer without touching UI code.
 */

export function rewindTimes() {
  return invoke<[string, string, string][]>('rewind_times')
}
export function saveRewind(year: number, png: Uint8Array) {
  return invoke<boolean>('save_rewind', { year, png: Array.from(png) })
}
export interface CacheSessionInput {
  userTimes?: (number | null)[]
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

export interface SnapshotSettings {
  autoEnabled: boolean
  maxBytes: number | null
}

export interface SnapshotStats {
  count: number
  sourceBytes: number
  storedBytes: number
  updatedAt: string | null
}

export interface SnapshotSaveInput {
  sourceKey: string
  agent: AgentId
  sidecarPath?: string
  originalStamp: string
}

export interface SnapshotBatchResult {
  savedKeys: string[]
  skipped: number
  pausedByLimit: boolean
  storedBytes: number
  maxBytes: number | null
}

export function snapshotGetSettings(): Promise<SnapshotSettings> {
  return invoke<SnapshotSettings>('snapshot_get_settings')
}

export function snapshotSetSettings(settings: SnapshotSettings): Promise<SnapshotSettings> {
  return invoke<SnapshotSettings>('snapshot_set_settings', { settings })
}

export function snapshotStats(): Promise<SnapshotStats> {
  return invoke<SnapshotStats>('snapshot_stats')
}

export function listSnapshotKeys(): Promise<string[]> {
  return invoke<string[]>('list_snapshot_keys')
}

export function saveSnapshots(inputs: SnapshotSaveInput[], enforceLimit: boolean): Promise<SnapshotBatchResult> {
  return invoke<SnapshotBatchResult>('save_snapshots', { inputs, enforceLimit })
}

export function deleteSnapshot(sourceKey: string): Promise<SnapshotStats> {
  return invoke<SnapshotStats>('delete_snapshot', { sourceKey })
}

export function clearSnapshots(): Promise<SnapshotStats> {
  return invoke<SnapshotStats>('clear_snapshots')
}

export function listLogFiles(): Promise<SourceFile[]> {
  return invoke<SourceFile[]>('list_log_files')
}

export function readLogFile(path: string, allowSnapshot = false): Promise<string> {
  return invoke<string>('read_log_file', { path, allowSnapshot })
}

export interface TerminalLaunchRequest {
  shell?: string
  tool: string
  args: string[]
  cwd: string
  cols: number
  rows: number
}

export interface TerminalInfo {
  id: string
  pid?: number | null
}

export function terminalStart(request: TerminalLaunchRequest): Promise<TerminalInfo> {
  return invoke<TerminalInfo>('terminal_start', { request })
}

export function terminalAttach(id: string): Promise<number[]> {
  return invoke<number[]>('terminal_attach', { id })
}

export function terminalWrite(id: string, data: string): Promise<void> {
  return invoke<void>('terminal_write', { id, data })
}

export function terminalResize(id: string, rows: number, cols: number): Promise<void> {
  return invoke<void>('terminal_resize', { id, rows, cols })
}

export function terminalStop(id: string): Promise<void> {
  return invoke<void>('terminal_stop', { id })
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

export function detectMcpClients(): Promise<string[]> {
  return invoke<string[]>('detect_mcp_clients')
}

export interface LocalTools {
  agents: string[]
  shells: string[]
  home: string | null
}

export function detectLocalTools(): Promise<LocalTools> {
  return invoke<LocalTools>('detect_local_tools')
}

export function listProjectFiles(cwd: string): Promise<string[]> {
  return invoke<string[]>('list_project_files', { cwd })
}

export function mcpPrepareCli(): Promise<string> {
  return invoke<string>('mcp_prepare_cli')
}

export interface McpConnectResult {
  path: string
  configPath: string
  mode: string
  backedUp: boolean
  changed: boolean
}

export interface McpDisconnectResult {
  configPath: string
  backedUp: boolean
  changed: boolean
}

export function mcpConnectClient(clientId: string): Promise<McpConnectResult> {
  return invoke<McpConnectResult>('mcp_connect_client', { clientId })
}

export function mcpDisconnectClient(clientId: string): Promise<McpDisconnectResult> {
  return invoke<McpDisconnectResult>('mcp_disconnect_client', { clientId })
}

export function mcpConnectionState(clientId: string): Promise<boolean> {
  return invoke<boolean>('mcp_connection_state', { clientId })
}

export interface McpClientConfigInfo {
  path: string
  exists: boolean
  content: string | null
}

export interface McpWriteConfigResult {
  path: string
  backedUp: boolean
}

export function mcpReadClientConfig(clientId: string): Promise<McpClientConfigInfo> {
  return invoke<McpClientConfigInfo>('mcp_read_client_config', { clientId })
}

export function mcpWriteClientConfig(clientId: string, content: string): Promise<McpWriteConfigResult> {
  return invoke<McpWriteConfigResult>('mcp_write_client_config', { clientId, content })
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
