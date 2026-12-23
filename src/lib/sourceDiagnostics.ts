import type { AgentId, SourceFile } from './types'

export type SourceIssueReason = 'empty' | 'oversize' | 'unreadable' | 'parse-failed'

export interface SourceAttempt {
  stage: 'read' | 'parse'
  ok: boolean
  hasSession: boolean
  skippedLines: number
  error?: string
}

export interface IndexedSourceFile {
  agent: AgentId
  path: string
  sizeBytes?: number
  malformedLines: number
}

export interface SourceDatabaseGroup {
  agent: AgentId
  path: string
  sizeBytes?: number
  sessionCount: number
}

export interface SourceIssue {
  agent: AgentId
  path: string
  reason: SourceIssueReason
  sizeBytes?: number
  detail?: string
}

export interface SourceDiagnostics {
  indexedFiles: IndexedSourceFile[]
  databases: SourceDatabaseGroup[]
  issues: SourceIssue[]
  indexedFileBytes: number
  issueBytes: number
}

function isVirtualDatabaseSource(file: SourceFile): boolean {
  return file.path.startsWith('opencode://') || file.path.startsWith('copilot://')
}

function issueReason(attempt: SourceAttempt): SourceIssueReason {
  if (!attempt.ok) {
    const error = attempt.error ?? ''
    if (/(?:over|exceeds?) 50\s*MB/i.test(error)) return 'oversize'
    return attempt.stage === 'parse' ? 'parse-failed' : 'unreadable'
  }
  return 'empty'
}

/**
 * Build a local-only view of which discovered sources produced sessions and
 * which did not. Snapshot-only sources are handled by the snapshot UI instead.
 */
export function buildSourceDiagnostics(
  files: SourceFile[],
  indexedSourceKeys: Set<string>,
  attempts: Map<string, SourceAttempt>,
): SourceDiagnostics {
  const indexedFiles: IndexedSourceFile[] = []
  const databases = new Map<string, SourceDatabaseGroup>()
  const issues: SourceIssue[] = []
  const issueSizes = new Map<string, number>()

  for (const file of files) {
    if (file.snapshot) continue
    const attempt = attempts.get(file.path)
    const hasSession = attempt ? attempt.ok && attempt.hasSession : indexedSourceKeys.has(file.path)
    const combinedSize = (file.sizeBytes ?? 0) + (file.metaBytes ?? 0)

    if (isVirtualDatabaseSource(file)) {
      if (hasSession) {
        const key = `${file.agent}|${file.databasePath ?? file.path}`
        const existing = databases.get(key)
        if (existing) {
          existing.sessionCount += 1
        } else {
          databases.set(key, {
            agent: file.agent,
            path: file.databasePath ?? file.path,
            sizeBytes: file.databaseBytes,
            sessionCount: 1,
          })
        }
        continue
      }
      const path = file.databasePath ?? file.path
      const sizeBytes = file.databaseBytes
      if (sizeBytes != null) issueSizes.set(path, sizeBytes)
      issues.push({
        agent: file.agent,
        path,
        reason: attempt ? issueReason(attempt) : 'empty',
        sizeBytes,
        detail: attempt?.error,
      })
      continue
    }

    if (hasSession) {
      indexedFiles.push({
        agent: file.agent,
        path: file.path,
        sizeBytes: combinedSize > 0 ? combinedSize : undefined,
        malformedLines: attempt?.skippedLines ?? 0,
      })
      continue
    }

    const sizeBytes = combinedSize > 0 ? combinedSize : undefined
    if (sizeBytes != null) issueSizes.set(file.path, sizeBytes)
    issues.push({
      agent: file.agent,
      path: file.path,
      reason: attempt ? issueReason(attempt) : 'empty',
      sizeBytes,
      detail: attempt?.ok === false ? attempt.error : undefined,
    })
  }

  indexedFiles.sort((a, b) => a.agent.localeCompare(b.agent) || a.path.localeCompare(b.path))
  issues.sort((a, b) => a.agent.localeCompare(b.agent) || a.path.localeCompare(b.path))
  const databaseList = [...databases.values()].toSorted(
    (a, b) => a.agent.localeCompare(b.agent) || a.path.localeCompare(b.path),
  )

  let indexedFileBytes = 0
  for (const file of indexedFiles) indexedFileBytes += file.sizeBytes ?? 0
  let issueBytes = 0
  for (const bytes of issueSizes.values()) issueBytes += bytes

  return {
    indexedFiles,
    databases: databaseList,
    issues,
    indexedFileBytes,
    issueBytes,
  }
}
