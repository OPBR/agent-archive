import { useEffect, useRef, useState } from 'react'
import type { SnapshotSettings, SnapshotStats } from '../lib/backend'
import { formatBytes } from '../lib/format'
import type { TFunc } from '../lib/i18n'

interface SnapshotsDialogProps {
  t: TFunc
  stats: SnapshotStats | null
  settings: SnapshotSettings | null
  sessionCount: number
  unincludedCount: number
  busy: boolean
  startWithConfirm: boolean
  onClose: () => void
  onOpenSources: () => void
  onAutoChange: (enabled: boolean) => void
  onMaxChange: (maxBytes: number | null) => void
  onSaveAll: () => void
  onClearAll: () => void
}

const LIMIT_OPTIONS = [
  { mb: 512, key: '512 MB' },
  { mb: 1024, key: '1 GB' },
  { mb: 2048, key: '2 GB' },
  { mb: 5120, key: '5 GB' },
  { mb: 10240, key: '10 GB' },
]

export function SnapshotsDialog({
  t,
  stats,
  settings,
  sessionCount,
  unincludedCount,
  busy,
  startWithConfirm,
  onClose,
  onOpenSources,
  onAutoChange,
  onMaxChange,
  onSaveAll,
  onClearAll,
}: SnapshotsDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const [confirming, setConfirming] = useState<'save' | 'clear' | null>(startWithConfirm ? 'save' : null)

  useEffect(() => {
    dialogRef.current?.focus()
  }, [])

  const count = stats?.count ?? 0
  const stored = formatBytes(stats?.storedBytes ?? 0)
  const source = formatBytes(stats?.sourceBytes ?? 0)
  const maxValue =
    settings?.maxBytes == null || !LIMIT_OPTIONS.some((option) => option.mb * 1024 * 1024 === settings.maxBytes)
      ? 'unlimited'
      : String(settings.maxBytes / (1024 * 1024))

  return (
    <div
      className="update-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className="update-dialog snapshot-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="snapshot-dialog-title"
        tabIndex={-1}
      >
        <div className="update-header">
          <div className="update-heading">
            <img className="update-logo" src="/logo.png" alt="" width={30} height={30} />
            <h3 id="snapshot-dialog-title">{t('snapshotTitle')}</h3>
          </div>
          <button
            type="button"
            className="update-close"
            onClick={onClose}
            disabled={busy}
            aria-label={t('snapshotClose')}
            title={t('snapshotClose')}
          >
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.3" />
            </svg>
          </button>
        </div>

        <div className="update-body snapshot-body">
          <p className="snapshot-intro">{t('snapshotIntro')}</p>

          <div className="snapshot-stats">
            <div className="snapshot-stat">
              <span>{t('snapshotStatCount')}</span>
              <b>{count}</b>
            </div>
            <div className="snapshot-stat">
              <span>{t('snapshotStatStored')}</span>
              <b>{stored}</b>
            </div>
            <div className="snapshot-stat">
              <span>{t('snapshotStatSource')}</span>
              <b>{source}</b>
            </div>
          </div>

          <p className="snapshot-size-hint">{t('snapshotSizeHint')}</p>
          {unincludedCount > 0 && (
            <div className="snapshot-unincluded">
              <span>{t('snapshotUnincluded', { n: unincludedCount })}</span>
              <button type="button" className="linklike" onClick={onOpenSources}>
                {t('snapshotViewSources')}
              </button>
            </div>
          )}

          <label className="snapshot-setting snapshot-check">
            <input
              type="checkbox"
              checked={settings?.autoEnabled ?? false}
              disabled={!settings || busy}
              onChange={(e) => onAutoChange(e.target.checked)}
            />
            <span>
              <strong>{t('snapshotAuto')}</strong>
              <small>{t('snapshotAutoHint')}</small>
            </span>
          </label>

          <label className="snapshot-setting snapshot-limit">
            <span>{t('snapshotLimit')}</span>
            <select
              value={maxValue}
              disabled={!settings || busy}
              onChange={(e) => {
                const value = e.target.value
                onMaxChange(value === 'unlimited' ? null : Number(value) * 1024 * 1024)
              }}
            >
              {LIMIT_OPTIONS.map((option) => (
                <option key={option.mb} value={String(option.mb)}>
                  {option.key}
                </option>
              ))}
              <option value="unlimited">{t('snapshotUnlimited')}</option>
            </select>
          </label>

          {busy && <p className="snapshot-progress">{t('snapshotSaving')}</p>}

          {confirming === 'save' ? (
            <div className="snapshot-confirm" role="alertdialog" aria-live="polite">
              <p>{t('snapshotSaveAllConfirm', { n: sessionCount })}</p>
              <div className="snapshot-buttons">
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy || sessionCount === 0}
                  onClick={() => {
                    setConfirming(null)
                    onSaveAll()
                  }}
                >
                  {t('snapshotSaveAll')}
                </button>
                <button type="button" className="btn" disabled={busy} onClick={() => setConfirming(null)}>
                  {t('mcpCancel')}
                </button>
              </div>
            </div>
          ) : confirming === 'clear' ? (
            <div className="snapshot-confirm" role="alertdialog" aria-live="polite">
              <p>{t('snapshotClearConfirm', { n: count, size: stored })}</p>
              <div className="snapshot-buttons">
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy || count === 0}
                  onClick={() => {
                    setConfirming(null)
                    onClearAll()
                  }}
                >
                  {t('snapshotClearAll')}
                </button>
                <button type="button" className="btn" disabled={busy} onClick={() => setConfirming(null)}>
                  {t('mcpCancel')}
                </button>
              </div>
            </div>
          ) : (
            <div className="snapshot-buttons">
              <button
                type="button"
                className="btn primary"
                disabled={busy || sessionCount === 0}
                onClick={() => setConfirming('save')}
              >
                {t('snapshotSaveAll')}
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy || count === 0}
                onClick={() => setConfirming('clear')}
              >
                {t('snapshotClearAll')}
              </button>
            </div>
          )}

          <p className="snapshot-privacy">{t('snapshotPrivacy')}</p>
        </div>
      </div>
    </div>
  )
}
