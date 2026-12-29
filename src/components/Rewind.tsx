import { useEffect, useMemo, useRef, useState } from 'react'
import { rewindTimes, saveRewind } from '../lib/backend'
import { collectYears, describe, dayLabel } from '../lib/rewind'
import type { TFunc, DictKey } from '../lib/i18n'
import type { SessionSummary } from '../lib/types'
import { art, clock, drawCard, heat } from './rewindArt'
import './rewind.css'

type Props = { summaries: SessionSummary[]; issues: number; t: TFunc; locale: string; onClose: () => void }
const titles: DictKey[] = [
  'rwTitle',
  'rwOverview',
  'rwCalendar',
  'rwClock',
  'rwAgents',
  'rwFolders',
  'rwPersona',
  'rwShare',
]
const templates: DictKey[] = ['rwSummary', 'rwPortrait', 'rwRank']
const pad = (n: number) => String(n).padStart(2, '0')
export default function Rewind({ summaries, issues, t, locale, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const [data, setData] = useState<ReturnType<typeof collectYears>>()
  const [error, setError] = useState(false)
  const [year, setYear] = useState(0)
  const [page, setPage] = useState(0)
  const [back, setBack] = useState(0)
  const [direction, setDirection] = useState(1)
  const [kind, setKind] = useState(0)
  const [daily, setDaily] = useState(false)
  const [brand, setBrand] = useState(true)
  const [notice, setNotice] = useState<DictKey>('rwSafe')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    el.focus()
    return () => el.close()
  }, [])
  useEffect(() => {
    let cancelled = false
    void rewindTimes()
      .then((rows) => {
        if (cancelled) return
        const result = collectYears(summaries, rows)
        setYear(Math.max(0, ...result.years.keys()))
        setError(false)
        return setData(result)
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
    return () => {
      cancelled = true
    }
  }, [summaries])
  const activity = data?.years.get(year)
  const report = useMemo(() => (activity ? describe(activity, year) : null), [activity, year])
  const card = report?.card
  useEffect(() => {
    const c = canvas.current?.getContext('2d')
    if (!report || !card || !c) return
    if (page === 7) drawCard(c, card, kind, brand, daily, t, locale)
    else if (page === 3) clock(c, report.hours)
    else if (page === 2 || page === 1) heat(c, card)
    else c.drawImage(art, 0, 0)
  }, [page, report, card, kind, brand, daily, t, locale])
  function go(n: number) {
    if (n < 0 || n >= titles.length || n === page) return
    if (n === 7) setBack(page)
    dialog.current?.focus()
    setDirection(n > page ? 1 : -1)
    setPage(n)
    setNotice('rwSafe')
    dialog.current?.scrollTo(0, 0)
  }
  const date = (d: number) => dayLabel(year, d, locale)
  const num = (n: number) => n.toLocaleString(locale)
  const range = card ? date(card.first) + ' – ' + date(card.last) : ''
  const scope = (
    <details className="rw-scope">
      <summary>
        {t('rwInfo')} · {card ? t('rwScope', { range }) : t('rwLocal')}
        {data && data.missing + data.uncached + issues > 0 && <strong> · {t('rwPartial')}</strong>}
      </summary>
      <p>{t('rwExplain')}</p>
      {data && <p>{t('rwIssues', { missing: data.missing, uncached: data.uncached, issues })}</p>}
    </details>
  )
  async function save() {
    const image = canvas.current
    if (!image) return
    setSaving(true)
    try {
      const blob = await new Promise<Blob>((resolve, reject) =>
        image.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG')))),
      )
      const saved = await saveRewind(year, new Uint8Array(await blob.arrayBuffer()))
      setNotice(saved ? 'rwSaved' : 'rwSafe')
    } catch {
      setNotice('rwFailed')
    } finally {
      setSaving(false)
    }
  }
  async function copy() {
    if (!card) return
    const text = [
      t('rwCaption', { year, days: card.days, messages: num(card.messages) }),
      kind === 1
        ? t(card.persona)
        : kind === 2
          ? card.agents
              .slice(0, 5)
              .map((a) => a.name + ' ' + a.percent + '%')
              .join(' · ')
          : '',
      t('rwScope', { range }),
      brand ? 'Agent Archive · archive.opbr.xyz' : '',
    ]
      .filter(Boolean)
      .join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setNotice('rwCopied')
    } catch {
      setNotice('rwFailed')
    }
  }
  const ranks = (items: { name: string; n: number; color?: string; percent?: number }[]) =>
    items.slice(0, 5).map(({ name, n, color, percent }, i) => (
      <div className="rank" key={i}>
        <b>{percent === undefined ? num(n) : percent + '%'}</b>
        {name}
        <i style={{ width: (n / items[0].n) * 100 + '%', background: color ?? '#aa97fa' }} />
      </div>
    ))
  function content() {
    if (!report || !card) return null
    const { hours, peak, projects, end } = report
    const label = (
      <div className="micro">
        {pad(page)} / {t(titles[page])}
      </div>
    )
    const artView = <canvas className="art" ref={canvas} width={1200} height={1200} aria-hidden="true" />
    const calendar = <canvas className="chart" ref={canvas} width={1060} height={148} aria-label={t('rwCalendar')} />
    const stats = (pairs: [number, DictKey][]) => (
      <div className="rw-stats">
        {pairs.map(([n, k]) => (
          <div key={k}>
            <b>{num(n)}</b>
            <small>{t(k)}</small>
          </div>
        ))}
      </div>
    )
    switch (page) {
      case 0:
        return (
          <div className="spread">
            <div className="rw-copy">
              <div className="micro">AI CODING / {t('rwTitle')}</div>
              <h1>Rewind</h1>
              <div className="year">{year}</div>
              <p>{t('rwCover')}</p>
            </div>
            {artView}
          </div>
        )
      case 1:
        return (
          <div className="spread">
            <div>
              {label}
              <div className="big">{card.days}</div>
              <h2>{t('rwDays')}</h2>
            </div>
            <div>
              {stats([
                [card.sessions, 'rwSessions'],
                [card.messages, 'rwMessages'],
              ])}
              {calendar}
              {stats([
                [card.projectCount, 'rwProject'],
                [card.agents.length, 'rwPartners'],
              ])}
            </div>
          </div>
        )
      case 2:
        return (
          <div>
            {label}
            <h2>{t('rwStreak', { n: card.streak })}</h2>
            <p>
              {date(end - card.streak + 1)} – {date(end)}
            </p>
            <br />
            {calendar}
            <small>{t('rwHeat')}</small>
          </div>
        )
      case 3:
        return (
          <div className="spread">
            <div>
              {label}
              <div className="big">{pad(peak)}:00</div>
              <h2>{t('rwPeak')}</h2>
              <p>
                {t('rwMessages')} · {num(hours[peak])}
              </p>
            </div>
            <canvas ref={canvas} className="chart" width={800} height={670} aria-label={t('rwClock')} />
          </div>
        )
      case 4:
        return (
          <div className="spread">
            <div>
              {label}
              <h2>{card.agents[0].name}</h2>
              <div className="big" style={{ color: card.agents[0].color }}>
                {card.agents[0].percent}%
              </div>
              <p>
                {num(card.agents[0].n)} / {num(card.messages)}
              </p>
            </div>
            <div>
              <small>{t('rwRatio')}</small>
              {ranks(card.agents)}
            </div>
          </div>
        )
      case 5:
        return (
          <div className="spread">
            <div>
              {label}
              <div className="big">{card.projectCount}</div>
              <h2>{t('rwProject')}</h2>
            </div>
            <div>
              <small>{t(projects.length ? 'rwDirectory' : 'rwUnknown')}</small>
              {ranks(projects)}
            </div>
          </div>
        )
      case 6:
        return (
          <div className="spread">
            <div>
              {label}
              <h2>{t(card.persona)}</h2>
              {stats([
                [card.agents.length, 'rwPartners'],
                [card.days, 'rwDays'],
              ])}
              <p>{t('rwMulti', { n: card.multi })}</p>
            </div>
            {artView}
          </div>
        )
      default:
        return (
          <div className="share">
            <canvas className="poster" width={1080} height={1440} ref={canvas} aria-label={t(templates[kind])} />
            <div>
              {label}
              <h2>{t('rwChoose')}</h2>
              <div className="opts">
                {templates.map((k, i) => (
                  <button
                    key={k}
                    aria-pressed={kind === i}
                    onClick={() => {
                      setKind(i)
                      setNotice('rwSafe')
                    }}
                  >
                    {t(k)}
                  </button>
                ))}
              </div>
              <label className="sw">
                <input
                  type="checkbox"
                  checked={brand}
                  onChange={(e) => {
                    setBrand(e.target.checked)
                    setNotice('rwSafe')
                  }}
                />
                {t('rwBrand')}
              </label>
              {kind === 0 && (
                <label className="sw">
                  <input
                    type="checkbox"
                    checked={daily}
                    onChange={(e) => {
                      setDaily(e.target.checked)
                      setNotice('rwSafe')
                    }}
                  />
                  {t('rwDaily')}
                </label>
              )}
              <div className="rw-line">
                <button className="rw-main" disabled={saving} onClick={() => void save()}>
                  {t('rwSave')} ↓
                </button>
                <button onClick={() => void copy()}>{t('rwCopy')}</button>
              </div>
              <small role="status">1080 × 1440 · {t(notice)}</small>
            </div>
          </div>
        )
    }
  }
  return (
    <dialog
      id="rewind"
      aria-label={t('rwTitle')}
      ref={dialog}
      onCancel={onClose}
      onKeyDown={(e) => {
        if (e.code === 'Space' && card && e.target === dialog.current) {
          e.preventDefault()
          go(page + 1)
          return
        }
        if (!card || e.target instanceof HTMLSelectElement || e.ctrlKey || e.altKey || e.metaKey) return
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          go(page + (e.key === 'ArrowRight' ? 1 : -1))
        }
      }}
    >
      <div className="rail">
        <div className="rw-line rw-brand">
          <img src="/logo.png" alt="" width={22} height={22} /> Agent Archive
          {card && data && (
            <select
              value={year}
              aria-label={t('rwYear')}
              onChange={(e) => {
                setYear(+e.target.value)
                setNotice('rwSafe')
              }}
            >
              {[...data.years.keys()]
                .toSorted((a, b) => b - a)
                .map((y) => (
                  <option key={y}>{y}</option>
                ))}
            </select>
          )}
        </div>
        <div className="rw-line">
          {card && (
            <button onClick={() => go(page === 7 ? back : 7)}>
              {page === 7 ? '← ' + t('rwBack') : t('rwShare') + ' ↗'}
            </button>
          )}
          <button aria-label={t('close')} onClick={onClose}>
            ×
          </button>
        </div>
      </div>
      {card ? (
        <div
          className="rw-stage"
          aria-live="polite"
          onTouchStart={(e) => {
            const p = e.touches[0]
            start.current = { x: p.clientX, y: p.clientY }
          }}
          onTouchEnd={(e) => {
            if (!start.current) return
            const p = e.changedTouches[0],
              dx = p.clientX - start.current.x
            if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(p.clientY - start.current.y))
              go(page + (dx < 0 ? 1 : -1))
            start.current = null
          }}
        >
          <div key={page} className="rw-body" style={{ '--slide': direction * 38 + 'px' } as React.CSSProperties}>
            {content()}
          </div>
        </div>
      ) : (
        <p className="rw-empty">{t(error ? 'rwError' : data ? 'rwEmpty' : 'rwLoading')}</p>
      )}
      {scope}
      {card && (
        <div className="rail">
          <span className="rw-count">{pad(page + 1)} / 08</span>
          <div className="rw-track">
            {titles.map((k, i) => (
              <button
                key={k}
                aria-label={t(k)}
                aria-current={i === page ? 'step' : undefined}
                className={i < page ? 'done' : ''}
                onClick={() => go(i)}
              />
            ))}
          </div>
          <div className="rw-line">
            {page > 0 && (
              <button aria-label={t('rwPrev')} onClick={() => go(page - 1)}>
                ←
              </button>
            )}
            <button className="rw-main" onClick={() => go((page + 1) % 8)}>
              {t(page === 7 ? 'rwReplay' : page === 6 ? 'rwMake' : page ? 'rwNext' : 'rwStart')}{' '}
              {page === 7 ? '↺' : '→'}
            </button>
          </div>
        </div>
      )}
    </dialog>
  )
}
