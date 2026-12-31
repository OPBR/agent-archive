import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Approval, ChatEntry } from '../lib/chatProtocol'
import type { TFunc } from '../lib/i18n'
import {
  describeTool,
  patchStats,
  formatDuration,
  latestOutputLine,
  summarizeWork,
  toolCategory,
  type ToolCategory,
} from '../lib/chatTimeline'

export type EntryTiming = { start: number; end?: number }
export type EntryTimings = Map<string, EntryTiming>

const paths = {
  check: 'M5 12l4 4L19 6',
  x: 'M6 6l12 12M18 6L6 18',
  pause: 'M8 6v12M16 6v12',
  chevron: 'M9 6l6 6-6 6',
  brain:
    'M9 4a3 3 0 0 0-3 3v1a3 3 0 0 0-1 5 3 3 0 0 0 3 4 3 3 0 0 0 4-2V6a2 2 0 0 0-3-2zM15 5a2 2 0 0 0-3 1v9a3 3 0 0 0 4 2 3 3 0 0 0 3-4 3 3 0 0 0-1-5V7a3 3 0 0 0-3-2z',
  terminal: 'M4 6l6 6-6 6M12 18h8',
  edit: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  read: 'M6 3h8l4 4v14H6zM14 3v4h4',
  search: 'M10 4a6 6 0 1 0 0 12 6 6 0 1 0 0-12M15 15l5 5',
  web: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18',
  tool: 'M14 6a4 4 0 0 0-5 5L4 16l4 4 5-5a4 4 0 0 0 5-5l-3 3-3-3 3-3z',
  warning: 'M12 4l9 16H3zM12 10v4M12 17v.1',
}
type IconName = keyof typeof paths

function Icon({ name, size = 14 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="chat-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={paths[name]} />
    </svg>
  )
}

function Spinner() {
  return <span className="chat-spinner" aria-hidden />
}

const categoryIcons: Record<ToolCategory, IconName> = {
  shell: 'terminal',
  edit: 'edit',
  read: 'read',
  search: 'search',
  web: 'web',
  tool: 'tool',
}

function toolAction(category: ToolCategory, t: TFunc) {
  if (category === 'shell') return t('chatToolRun')
  if (category === 'edit') return t('chatToolEdit')
  if (category === 'read') return t('chatToolRead')
  if (category === 'search') return t('chatToolSearch')
  if (category === 'web') return t('chatToolWeb')
  return t('chatToolAction')
}

function approvalTitle(title: string, t: TFunc) {
  if (title === 'commandExecution') return t('chatCommand')
  if (title === 'fileChange' || title === 'Edit') return t('chatFiles')
  return title || t('tool')
}

function useElapsed(start: number | undefined, active: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active || start === undefined) return
    const timer = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(timer)
  }, [active, start])
  return start !== undefined && active ? Math.max(0, now - start) : undefined
}

function summaryText(summary: ReturnType<typeof summarizeWork>, t: TFunc) {
  const parts: string[] = []
  if (summary.reads) parts.push(t('chatReads', { n: summary.reads }))
  if (summary.searches) parts.push(t('chatSearches', { n: summary.searches }))
  if (summary.commands) {
    parts.push(summary.commands === 1 ? t('chatCommandOne') : t('chatCommandMany', { n: summary.commands }))
  }
  if (summary.edits) {
    parts.push(summary.edits === 1 ? t('chatEditOne') : t('chatEditMany', { n: summary.edits }))
  }
  if (summary.tools) {
    parts.push(summary.tools === 1 ? t('chatToolOne') : t('chatToolMany', { n: summary.tools }))
  }
  if (summary.failures) parts.push(t('chatWorkFailed', { n: summary.failures }))
  return parts.join(' · ')
}

function previewText(text: string) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join('\n')
  return lines.length > 220 ? lines.slice(0, 219) + '…' : lines
}

const ThinkingRow = memo(function ThinkingRow({
  entry,
  timing,
  t,
}: {
  entry: ChatEntry
  timing?: EntryTiming
  t: TFunc
}) {
  const [expanded, setExpanded] = useState(false)
  const active = entry.status === 'running'
  const duration =
    timing?.start !== undefined && timing.end !== undefined ? formatDuration(timing.end - timing.start, t) : ''
  const label = active ? t('chatThinking') : duration ? t('chatThoughtFor', { duration }) : t('chatThought')
  const hasText = !!entry.text.trim()
  return (
    <div className={active ? 'chat-think active' : 'chat-think'}>
      <button
        type="button"
        className="chat-think-head"
        aria-expanded={expanded}
        disabled={!hasText}
        onClick={() => setExpanded((open) => !open)}
      >
        <Icon name="brain" />
        <span className={active ? 'chat-shimmer' : ''}>{label}</span>
        {hasText && <Icon name="chevron" size={12} />}
      </button>
      {active && !expanded && hasText && <p className="chat-thought-preview">{previewText(entry.text)}</p>}
      {expanded && hasText && <div className="chat-thought-body">{entry.text}</div>}
    </div>
  )
})

function ToolDetails({ entry, t }: { entry: ChatEntry; t: TFunc }) {
  const output = useRef<HTMLPreElement>(null)
  useLayoutEffect(() => {
    const element = output.current
    if (!element) return
    if (element.scrollHeight - element.scrollTop - element.clientHeight < 40) {
      element.scrollTop = element.scrollHeight
    }
  })
  const category = toolCategory(entry.tool)
  const isDiff =
    (category === 'edit' || entry.tool === 'Edit' || entry.tool === 'fileChange') &&
    entry.text.includes('\n') &&
    !entry.text.startsWith('{')
  return (
    <div className="chat-tool-details">
      {entry.text && (
        <div className="chat-tool-section">
          {!isDiff && <small>{t('chatToolInput')}</small>}
          {isDiff ? (
            <pre className="chat-diff">
              {entry.text.split('\n').map((line, index) => (
                <span key={index} className={line.startsWith('+') ? 'plus' : line.startsWith('-') ? 'minus' : ''}>
                  {line}
                  {'\n'}
                </span>
              ))}
            </pre>
          ) : (
            <pre>{entry.text}</pre>
          )}
        </div>
      )}
      {entry.output && (
        <div className="chat-tool-section">
          <small>{t('chatToolOutput')}</small>
          <pre ref={output}>{entry.output}</pre>
        </div>
      )}
    </div>
  )
}

const ToolRow = memo(function ToolRow({
  entry,
  timing,
  t,
  waiting,
}: {
  entry: ChatEntry
  timing?: EntryTiming
  t: TFunc
  waiting: boolean
}) {
  const [expanded, setExpanded] = useState<boolean | null>(null)
  const active = entry.status === 'running'
  const failed = !!entry.failed || entry.status === 'failed'
  const stopped = entry.status === 'stopped'
  const open = expanded ?? failed
  const info = describeTool(entry)
  const stats = entry.tool === 'fileChange' && entry.status === 'done' ? patchStats(entry.text) : null
  const elapsed = useElapsed(timing?.start, active && !waiting)
  const duration = active
    ? waiting
      ? ''
      : formatDuration(elapsed ?? 0, t)
    : timing?.start !== undefined && timing.end !== undefined
      ? formatDuration(timing.end - timing.start, t)
      : ''
  const hasDetails = !!entry.text || !!entry.output
  const preview = active && !open ? latestOutputLine(entry.output) : ''
  return (
    <div className={failed ? 'chat-tool failed' : active ? 'chat-tool active' : 'chat-tool'}>
      <button
        type="button"
        className="chat-tool-row"
        aria-expanded={open}
        disabled={!hasDetails}
        onClick={() => setExpanded(!open)}
      >
        <span className="chat-tool-icon">
          <Icon name={categoryIcons[info.category]} />
        </span>
        <span className="chat-tool-action">{toolAction(info.category, t)}</span>
        <span className="chat-tool-detail">{info.detail || info.name || t('tool')}</span>
        <span className="chat-tool-status">
          {stats && (
            <>
              <span className="chat-add">+{stats.added}</span>
              <span className="chat-remove-count">−{stats.removed}</span>
            </>
          )}
          {active ? (
            waiting ? (
              <Icon name="pause" />
            ) : (
              <Spinner />
            )
          ) : failed ? (
            <Icon name="x" />
          ) : !entry.status ? null : stopped ? (
            <Icon name="pause" />
          ) : (
            <Icon name="check" />
          )}
          {duration && <time>{duration}</time>}
          {hasDetails && <Icon name="chevron" size={12} />}
        </span>
      </button>
      {preview && <div className="chat-tool-live-output">{preview}</div>}
      {open && hasDetails && <ToolDetails entry={entry} t={t} />}
    </div>
  )
})

export const WorkGroup = memo(function WorkGroup({
  entries,
  active,
  failed,
  waiting,
  start,
  end,
  open,
  onToggle,
  timings,
  t,
}: {
  entries: ChatEntry[]
  active: boolean
  failed: boolean
  waiting: boolean
  start?: number
  end?: number
  open: boolean
  onToggle: () => void
  timings: EntryTimings
  t: TFunc
}) {
  const paused = waiting && active
  const elapsed = useElapsed(start, active && !paused)
  const duration = active
    ? !paused && elapsed !== undefined
      ? formatDuration(elapsed, t)
      : ''
    : start !== undefined && end !== undefined
      ? formatDuration(end - start, t)
      : ''
  const summary = summaryText(summarizeWork(entries), t)
  const onlyThinking = entries.every((entry) => entry.role === 'thinking')
  const stopped = entries.some((e) => e.status === 'stopped')
  const archived = entries.every((e) => !e.status)
  const single = entries.length === 1 ? entries[0] : undefined
  if (single && toolCategory(single.tool) === 'edit' && !failed && !stopped) {
    return (
      <section className="chat-work chat-change">
        <ToolRow entry={single} timing={timings.get(single.key)} t={t} waiting={paused} />
      </section>
    )
  }
  const title = stopped
    ? t('chatInterrupted')
    : paused
      ? t('chatWaitingFor')
      : active
        ? t(onlyThinking ? 'chatThinkingFor' : 'chatWorkingFor', { duration: duration || formatDuration(0, t) })
        : duration
          ? t('chatWorkedFor', { duration })
          : t('chatWorkLog')
  return (
    <section
      className={
        paused ? 'chat-work active waiting' : active ? 'chat-work active' : failed ? 'chat-work failed' : 'chat-work'
      }
    >
      <button type="button" className="chat-work-head" aria-expanded={open} onClick={onToggle}>
        <span className="chat-work-state">
          {archived ? (
            <Icon name="tool" />
          ) : paused || stopped ? (
            <Icon name="pause" />
          ) : active ? (
            <Spinner />
          ) : failed ? (
            <Icon name="warning" />
          ) : (
            <Icon name="check" />
          )}
        </span>
        <span className={active && !paused ? 'chat-work-title chat-shimmer' : 'chat-work-title'}>{title}</span>
        {summary && <span className="chat-work-summary">{summary}</span>}
        <span className={open ? 'chat-work-chevron open' : 'chat-work-chevron'}>
          <Icon name="chevron" size={12} />
        </span>
      </button>
      {open && (
        <div className="chat-work-rows">
          {entries.map((entry) =>
            entry.role === 'thinking' ? (
              <ThinkingRow key={entry.key} entry={entry} timing={timings.get(entry.key)} t={t} />
            ) : (
              <ToolRow key={entry.key} entry={entry} timing={timings.get(entry.key)} t={t} waiting={paused} />
            ),
          )}
        </div>
      )}
    </section>
  )
})

export function LiveActivity({
  phase,
  startedAt,
  t,
}: {
  phase: 'thinking' | 'working' | 'waiting'
  startedAt?: number
  t: TFunc
}) {
  const active = phase !== 'waiting'
  const elapsed = useElapsed(startedAt, active)
  const duration = formatDuration(elapsed ?? 0, t)
  const label =
    phase === 'waiting'
      ? t('chatWaitingFor')
      : phase === 'thinking'
        ? t('chatThinkingFor', { duration })
        : t('chatWorkingFor', { duration })
  return (
    <div className={phase === 'waiting' ? 'chat-live waiting' : 'chat-live'} role="status">
      {phase === 'waiting' ? <Icon name="pause" /> : phase === 'thinking' ? <Icon name="brain" /> : <Spinner />}
      <span className={active ? 'chat-shimmer' : ''}>{label}</span>
    </div>
  )
}

export const ApprovalCard = memo(function ApprovalCard({
  request,
  t,
  onRespond,
}: {
  request: Approval
  t: TFunc
  onRespond: (allow: boolean) => void
}) {
  const [responding, setResponding] = useState(false)
  function respond(allow: boolean) {
    if (responding) return
    setResponding(true)
    onRespond(allow)
  }
  return (
    <div className="chat-approval" role="group" aria-label={t('chatApprove')}>
      <div className="chat-approval-head">
        <Icon name="pause" />
        <strong>{t('chatWaitingApproval')}</strong>
        <span>{approvalTitle(request.title, t)}</span>
      </div>
      <pre>{request.detail}</pre>
      <div className="chat-approval-actions">
        <button type="button" disabled={responding} onClick={() => respond(false)}>
          {t('chatDeny')}
        </button>
        <button type="button" className="btn primary" disabled={responding} onClick={() => respond(true)}>
          {t('chatAllow')}
        </button>
      </div>
    </div>
  )
})
