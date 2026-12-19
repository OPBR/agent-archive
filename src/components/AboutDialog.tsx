import { useEffect, useRef } from 'react'
import type { TFunc } from '../lib/i18n'
import { APP_VERSION } from '../lib/version'

const REPOSITORY_URL = 'https://github.com/OPBR/agent-archive'
const DOCS_URL = 'https://archive.opbr.xyz/'
const ISSUES_URL = 'https://github.com/OPBR/agent-archive/issues'

interface AboutDialogProps {
  t: TFunc
  starDismissed: boolean
  onDismissStar: () => void
  onClose: () => void
}

export function AboutDialog({ t, starDismissed, onDismissStar, onClose }: AboutDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    dialogRef.current?.focus()
  }, [])

  return (
    <div
      className="update-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className="update-dialog about-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-dialog-title"
        tabIndex={-1}
      >
        <div className="update-header">
          <div className="update-heading about-heading">
            <img className="update-logo" src="/logo.png" alt="" width={30} height={30} />
            <div className="about-heading-text">
              <h3 id="about-dialog-title">{t('aboutTitle')}</h3>
              <span className="about-version">{t('aboutVersion', { version: APP_VERSION })}</span>
            </div>
          </div>
          <button
            type="button"
            className="update-close"
            onClick={onClose}
            aria-label={t('aboutCloseAria')}
            title={t('aboutCloseAria')}
          >
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.3" />
            </svg>
          </button>
        </div>

        <div className="update-body about-body">
          <p className="about-tagline">{t('tagline')}</p>
          <div className="about-links">
            <a className="btn about-link" href={DOCS_URL} target="_blank" rel="noopener noreferrer">
              {t('aboutDocs')}
            </a>
            <a className="btn about-link" href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
              {t('aboutFeedback')}
            </a>
          </div>
        </div>

        {!starDismissed && (
          <div className="about-star-bar">
            <svg
              className="about-star-icon"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M12 2.5l2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.52 6.12 20.61l1.12-6.55L2.48 9.42l6.58-.96L12 2.5z" />
            </svg>
            <p className="about-star-text">{t('aboutStarText')}</p>
            <a className="btn about-star-action" href={REPOSITORY_URL} target="_blank" rel="noopener noreferrer">
              {t('aboutStarAction')}
            </a>
            <button
              type="button"
              className="about-star-dismiss"
              onClick={onDismissStar}
              aria-label={t('aboutStarDismiss')}
              title={t('aboutStarDismiss')}
            >
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.3" />
              </svg>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
