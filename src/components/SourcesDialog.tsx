import { useEffect, useRef, useState } from 'react'
import { AGENTS, type AgentId } from '../lib/types'
import { formatBytes } from '../lib/format'
import type { TFunc } from '../lib/i18n'
import { copyCommand } from '../lib/resume'
import type { IndexedSourceFile, SourceDiagnostics, SourceIssueReason } from '../lib/sourceDiagnostics'
import { AgentIcon } from './AgentIcon'

interface SourcesDialogProps {
  t: TFunc
  diagnostics: SourceDiagnostics
  sessionCount: number
  onClose: () => void
}

const REASON_KEYS: Record<
  SourceIssueReason,
  'sourceReasonEmpty' | 'sourceReasonOversize' | 'sourceReasonUnreadable' | 'sourceReasonParseFailed'
> = {
  empty: 'sourceReasonEmpty',
  oversize: 'sourceReasonOversize',
  unreadable: 'sourceReasonUnreadable',
  'parse-failed': 'sourceReasonParseFailed',
}

function fileName(path: string): string {
  const parts = path.split(/[\\/]/)
  return parts.at(-1) || path
}

export function SourcesDialog({ t, diagnostics, sessionCount, onClose }: SourcesDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const [copied, setCopied] = useState<string | null>(null)

  useEffect(() => {
    dialogRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(null), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])

  const copy = async (key: string, path: string) => {
    if (await copyCommand(path)) setCopied(key)
  }

  const groups = new Map<AgentId, IndexedSourceFile[]>()
  for (const entry of diagnostics.indexedFiles) {
    const list = groups.get(entry.agent) ?? []
    list.push(entry)
    groups.set(entry.agent, list)
  }

  const issueCount = diagnostics.issues.length

  return (
    <div
      className="update-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className="update-dialog sources-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sources-dialog-title"
        tabIndex={-1}
      >
        <div className="update-header">
          <div className="update-heading">
            <img className="update-logo" src="/logo.png" alt="" width={30} height={30} />
            <h3 id="sources-dialog-title">{t('sourcesTitle')}</h3>
          </div>
          <button
            type="button"
            className="update-close"
            onClick={onClose}
            aria-label={t('sourcesClose')}
            title={t('sourcesClose')}
          >
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.3" />
            </svg>
          </button>
        </div>

        <div className="update-body sources-body">
          <p className="sources-intro">{t('sourcesIntro')}</p>
          <div className="sources-summary">
            <span>{t('sourcesSummary', { n: sessionCount })}</span>
            {diagnostics.indexedFileBytes > 0 && (
              <span>{t('sourcesFileBytes', { size: formatBytes(diagnostics.indexedFileBytes) })}</span>
            )}
            {issueCount > 0 && (
              <span>{t('sourcesIssuesSummary', { n: issueCount, size: formatBytes(diagnostics.issueBytes) })}</span>
            )}
          </div>

          {issueCount > 0 && (
            <section className="sources-section" aria-labelledby="sources-not-included-title">
              <h4 id="sources-not-included-title">{t('sourcesNotIncluded')}</h4>
              <ul className="sources-list">
                {diagnostics.issues.map((issue, index) => {
                  const key = `issue:${index}`
                  return (
                    <li className="source-row" key={`${issue.reason}:${issue.path}:${index}`}>
                      <div className="source-row-main">
                        <span className="badge agent-badge">
                          <AgentIcon agent={issue.agent} size={13} />
                          {AGENTS[issue.agent].short}
                        </span>
                        <span className="source-file" title={issue.path}>
                          {fileName(issue.path)}
                        </span>
                        <span className="source-reason" title={issue.detail}>
                          {t(REASON_KEYS[issue.reason])}
                        </span>
                        {issue.sizeBytes != null && <span className="source-size">{formatBytes(issue.sizeBytes)}</span>}
                      </div>
                      <div className="source-path-line">
                        <code className="source-path" title={issue.path}>
                          {issue.path}
                        </code>
                        <button type="button" className="source-copy" onClick={() => void copy(key, issue.path)}>
                          {copied === key ? t('sourcesCopied') : t('sourcesCopyPath')}
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          {diagnostics.databases.length > 0 && (
            <section className="sources-section" aria-labelledby="sources-databases-title">
              <h4 id="sources-databases-title">{t('sourcesDatabasesTitle')}</h4>
              <ul className="sources-list">
                {diagnostics.databases.map((database, index) => {
                  const key = `database:${index}`
                  return (
                    <li className="source-row source-row-compact" key={`${database.agent}:${database.path}:${index}`}>
                      <div className="source-row-main">
                        <span className="badge agent-badge">
                          <AgentIcon agent={database.agent} size={13} />
                          {AGENTS[database.agent].short}
                        </span>
                        <span className="source-file" title={database.path}>
                          {fileName(database.path)}
                        </span>
                        <span className="source-meta">
                          {t('sourcesDatabaseSessions', { n: database.sessionCount })}
                        </span>
                        {database.sizeBytes != null && (
                          <span className="source-size">{formatBytes(database.sizeBytes)}</span>
                        )}
                      </div>
                      <div className="source-path-line">
                        <code className="source-path" title={database.path}>
                          {database.path}
                        </code>
                        <button type="button" className="source-copy" onClick={() => void copy(key, database.path)}>
                          {copied === key ? t('sourcesCopied') : t('sourcesCopyPath')}
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
              <p className="sources-database-note">{t('sourcesDatabaseNote')}</p>
            </section>
          )}

          {diagnostics.indexedFiles.length > 0 && (
            <details className="sources-indexed">
              <summary>{t('sourcesIndexedTitle', { n: diagnostics.indexedFiles.length })}</summary>
              <div className="sources-indexed-list">
                {[...groups.entries()].map(([agent, entries]) => (
                  <div className="source-agent-group" key={agent}>
                    <h5>
                      <AgentIcon agent={agent} size={14} />
                      {AGENTS[agent].label}
                      <span>{entries.length}</span>
                    </h5>
                    <ul className="sources-list">
                      {entries.map((entry, index) => {
                        const key = `indexed:${agent}:${index}`
                        return (
                          <li className="source-row source-row-compact" key={`${entry.path}:${index}`}>
                            <div className="source-row-main">
                              <span className="source-file" title={entry.path}>
                                {fileName(entry.path)}
                              </span>
                              {entry.sizeBytes != null && (
                                <span className="source-size">{formatBytes(entry.sizeBytes)}</span>
                              )}
                            </div>
                            <div className="source-path-line">
                              <code className="source-path" title={entry.path}>
                                {entry.path}
                              </code>
                              <button type="button" className="source-copy" onClick={() => void copy(key, entry.path)}>
                                {copied === key ? t('sourcesCopied') : t('sourcesCopyPath')}
                              </button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </details>
          )}

          <p className="snapshot-privacy">{t('sourcesPrivacy')}</p>
        </div>
      </div>
    </div>
  )
}
