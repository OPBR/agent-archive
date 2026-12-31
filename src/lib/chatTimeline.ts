import type { TFunc } from './i18n'
import type { ChatEntry } from './chatProtocol'

export type ToolCategory = 'shell' | 'edit' | 'read' | 'search' | 'web' | 'tool'
export type TimelineBlock =
  | { kind: 'entry'; key: string; entry: ChatEntry }
  | { kind: 'work'; key: string; entries: ChatEntry[] }

export interface WorkSummary {
  reads: number
  searches: number
  commands: number
  edits: number
  tools: number
  failures: number
}

const shellTools = new Set([
  'bash',
  'commandexecution',
  'shell',
  'exec',
  'execute',
  'runcommand',
  'terminal',
  'executecommand',
])
const editTools = new Set([
  'edit',
  'write',
  'multiedit',
  'notebookedit',
  'filechange',
  'applypatch',
  'strreplaceeditor',
  'createfile',
])
const readTools = new Set(['read', 'readfile', 'view', 'cat', 'openfile', 'readfile'])
const searchTools = new Set(['grep', 'glob', 'search', 'find', 'ls', 'list', 'searchfiles'])
const webTools = new Set(['webfetch', 'websearch', 'fetch', 'browser'])

const normalized = (tool = '') => tool.replace(/[^a-z0-9]/gi, '').toLowerCase()

export function toolCategory(tool: string | undefined): ToolCategory {
  const name = normalized(tool)
  if (shellTools.has(name)) return 'shell'
  if (editTools.has(name)) return 'edit'
  if (readTools.has(name)) return 'read'
  if (searchTools.has(name)) return 'search'
  if (webTools.has(name)) return 'web'
  return 'tool'
}

export function isWorkEntry(entry: ChatEntry) {
  return entry.role === 'tool' || entry.role === 'thinking'
}

export function groupTimeline(entries: ChatEntry[]): TimelineBlock[] {
  const blocks: TimelineBlock[] = []
  let work: ChatEntry[] = []
  const flush = () => {
    if (!work.length) return
    blocks.push({ kind: 'work', key: 'work-' + work[0]!.key, entries: work })
    work = []
  }
  for (const entry of entries) {
    if (
      entry.role === 'tool' &&
      (toolCategory(entry.tool) === 'edit' || entry.failed || entry.status === 'failed' || entry.status === 'stopped')
    ) {
      flush()
      blocks.push({ kind: 'work', key: 'work-' + entry.key, entries: [entry] })
      continue
    } else if (isWorkEntry(entry)) {
      work.push(entry)
      continue
    }
    flush()
    blocks.push({ kind: 'entry', key: entry.key, entry })
  }
  flush()
  return blocks
}

export function summarizeWork(entries: ChatEntry[]): WorkSummary {
  const summary: WorkSummary = { reads: 0, searches: 0, commands: 0, edits: 0, tools: 0, failures: 0 }
  for (const entry of entries) {
    if (entry.role !== 'tool') continue
    if (entry.failed || entry.status === 'failed') summary.failures += 1
    const category = toolCategory(entry.tool)
    if (category === 'shell') summary.commands += 1
    else if (category === 'edit') summary.edits += 1
    else if (category === 'read') summary.reads += 1
    else if (category === 'search') summary.searches += 1
    else summary.tools += 1
  }
  return summary
}

export function describeTool(entry: ChatEntry): { category: ToolCategory; name: string; detail: string } {
  const name = entry.tool || ''
  const lines = entry.text.split(/\r?\n/).filter((line) => line.trim())
  const first = lines[0]?.trim() ?? ''
  const detail = first.startsWith('{') ? '' : first
  return { category: toolCategory(name), name, detail: detail.length > 180 ? detail.slice(0, 179) + '…' : detail }
}

export function latestOutputLine(output: string | undefined) {
  if (!output) return ''
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const line = lines.at(-1) ?? ''
  return line.length > 140 ? line.slice(0, 139) + '…' : line
}

export function formatDuration(ms: number, t: TFunc) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return t('chatDurationSeconds', { n: seconds })
  return t('chatDurationMinutes', { m: Math.floor(seconds / 60), s: seconds % 60 })
}

// Only count unified hunks whose old and new ranges are fully accounted for.
export function patchStats(text: string) {
  let added = 0,
    removed = 0,
    before = 0,
    after = 0
  for (const line of text.split(/\r?\n/)) {
    const hunk = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line)
    if (hunk) {
      if (before || after) return null
      before = Number(hunk[1] ?? 1)
      after = Number(hunk[2] ?? 1)
    } else if (before || after) {
      if (line.startsWith('+')) {
        added++
        after--
      } else if (line.startsWith('-')) {
        removed++
        before--
      } else if (line.startsWith(' ')) {
        before--
        after--
      } else if (!line.startsWith('\\')) return null
      if (before < 0 || after < 0) return null
    } else if (/^[+-]/.test(line) && !/^([+]{3}|-{3}) /.test(line)) return null
  }
  return before || after || !(added || removed) ? null : { added, removed }
}
