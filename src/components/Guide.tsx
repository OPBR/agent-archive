import { useEffect, useRef, useState } from 'react'
import type { TFunc } from '../lib/i18n'
import { AgentIcon } from './AgentIcon'
import './guide.css'

const topics = [
  ['guideWelcome', 'guideStart', 'guideStartBody'],
  ['guideFind', 'guideSearchTitle', 'guideSearchBody', 'guideSearchTip'],
  ['guideResume', 'guideResumeTitle', 'guideResumeBody', 'guideResumeTip'],
  ['guideBackup', 'guideBackupTitle', 'guideBackupBody', 'guideBackupTip'],
  ['insTitle', 'guideStatsTitle', 'guideStatsBody', 'guideStatsTip'],
  ['guideConnect', 'guideMcpTitle', 'guideMcpBody', 'guideMcpTip'],
] as const
const glyphs = [
  'M3 8h18v12H3z M2 4h20v4H2z M9 12h6',
  'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6',
  'M2 4h20v16H2z M6 9l3 3-3 3 M12 15h5',
  'M4 7h13v14H4z M8 3h13v14 M8 12h5 M8 16h3',
  'M3 3v18h18 M8 16v-4 M13 16V6 M18 16V9',
  'M9 15l6-6 M11 6l2-2a5 5 0 0 1 7 7l-2 2 M6 11l-2 2a5 5 0 0 0 7 7l2-2',
  'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
]
function Icon({ id, size = 17 }: { id: number; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={glyphs[id]} />
    </svg>
  )
}

export function ArchiveShortcuts({
  t,
  enabled,
  onInsights,
  onGuide,
}: {
  t: TFunc
  enabled: boolean
  onInsights: () => void
  onGuide: () => void
}) {
  return (
    <div className="archive-shortcuts">
      <button type="button" onClick={onInsights} disabled={!enabled} title={enabled ? undefined : t('guideDisabled')}>
        <Icon id={4} />
        {t('insTitle')}
      </button>
      <button type="button" onClick={onGuide}>
        <Icon id={6} />
        {t('guideTitle')}
      </button>
    </div>
  )
}

function GuideArt({ page }: { page: number }) {
  return (
    <div className="guide-art" aria-hidden="true" key={page}>
      {page === 0 || page === 5 ? (
        <>
          {(['claude-code', 'codex', 'opencode', 'gemini'] as const).map((agent, i) => (
            <span className={'guide-agent pos' + i} key={agent}>
              <AgentIcon agent={agent} size={24} />
            </span>
          ))}
          <svg viewBox="0 0 320 130" className="guide-wires" fill="none" stroke="currentColor" strokeDasharray="4 4">
            <path d="M44 31C110 31 85 65 160 65S210 31 276 31 M44 99C110 99 85 65 160 65S210 99 276 99" />
          </svg>
          <img width={64} height={64} src="/logo.png" alt="" />
        </>
      ) : page === 4 ? (
        <div className="guide-columns">
          {[28, 51, 43, 69, 37, 82, 53, 61, 94, 70, 45, 60].map((n) => (
            <i key={n} style={{ height: n + '%' }} />
          ))}
        </div>
      ) : (
        <div className={'guide-paper sheet' + page}>
          <Icon id={page} size={28} />
          <div>
            <i />
            <i />
            <i />
          </div>
        </div>
      )}
    </div>
  )
}
export type GuideAction = 'search' | 'scan' | 'sessions' | 'snapshots' | 'insights' | 'mcp'
type Props = {
  t: TFunc
  desktop: boolean
  count: number
  status: 'scanning' | 'done' | 'error' | undefined
  first: boolean
  onClose: (action?: GuideAction) => void
  onLanguage: () => void
}
export function Guide({ t, desktop, count, status, first, onClose, onLanguage }: Props) {
  const [page, setPage] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  const last = page === topics.length - 1
  const [, title, body, tip] = topics[page]
  const action: GuideAction =
    count === 0 && page < 3 ? 'scan' : (['search', 'search', 'sessions', 'snapshots', 'insights', 'mcp'] as const)[page]
  const label = {
    search: 'searchAria',
    scan: 'rescan',
    sessions: 'guideShow',
    snapshots: 'snapshotTitle',
    insights: 'insTitle',
    mcp: 'connectAgents',
  } as const
  const busy = status === 'scanning' && (action === 'scan' || action === 'insights')
  const hint = !desktop
    ? t('webDemo')
    : status === 'scanning'
      ? t('guideSearching')
      : status === 'error'
        ? t('guideFailed')
        : count
          ? t('guideReady', { n: count })
          : t('guideEmpty')
  return (
    <dialog className="archive-guide" ref={dialog} aria-labelledby="guide-heading" onCancel={() => onClose()}>
      <header>
        <img src="/logo.png" width="25" height="25" alt="" />
        <strong>Agent Archive</strong>
        <button onClick={onLanguage} aria-label={t('languageAria')}>
          {t('languageButton')}
        </button>
        <button className="guide-close" aria-label={t('close')} onClick={() => onClose()}>
          ×
        </button>
      </header>
      <div className="guide-layout">
        <nav aria-label={t('guideTitle')}>
          <h2 id="guide-heading">{t('guideTitle')}</h2>
          {topics.map(([key], i) => (
            <button key={key} aria-current={page === i ? 'step' : undefined} onClick={() => setPage(i)}>
              <Icon id={i} />
              {t(key)}
            </button>
          ))}
        </nav>
        <section>
          <GuideArt page={page} />
          <div aria-live="polite">
            <h3>{t(title)}</h3>
            <p>{t(body)}</p>
            <p className="guide-hint">{tip ? t(tip) : hint}</p>
          </div>
          {desktop && (
            <button className="guide-go" disabled={busy} onClick={() => onClose(action)}>
              {busy ? t('guideSearching') : t(label[action]) + ' →'}
            </button>
          )}
        </section>
      </div>
      <footer>
        {first && !last ? <button onClick={() => onClose()}>{t('guideSkip')}</button> : <small>{t('guideTip')}</small>}
        <span>
          {page + 1} / {topics.length}
        </span>
        {page > 0 && (
          <button className="btn" onClick={() => setPage(page - 1)}>
            {t('rwPrev')}
          </button>
        )}
        <button className="btn primary" onClick={() => (last ? onClose() : setPage(page + 1))}>
          {t(last ? 'guideDone' : page ? 'rwNext' : 'guideBrowse')}
        </button>
      </footer>
    </dialog>
  )
}
