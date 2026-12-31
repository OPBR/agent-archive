import { PreviewContext, usePreviewState } from '../lib/preview'
import { useContext, memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { connectChat, type ClaudeOptions } from '../lib/chatConnection'
import { ChatRepository, useChatRepository } from './ChatRepository'
import { ClaudeControls, ComposerIcon } from './ClaudeControls'
import type {
  Approval,
  ChatAgent,
  ChatCommand,
  ChatEntry,
  ChatEntryStatus,
  ChatEvent,
  ChatModel,
  ChatModelOption,
  ChatUsage,
} from '../lib/chatProtocol'
import { groupTimeline, toolCategory } from '../lib/chatTimeline'
import { renderMarkdown } from '../lib/markdown'
import type { DictKey, TFunc } from '../lib/i18n'
import { AGENTS, type AgentMessage } from '../lib/types'
import { IMAGE_TYPES, imageRange, promptParts, pastedImages, readImages, type ChatImage } from '../lib/chatImages'
import {
  applyCompletion,
  completionTarget,
  filterCompletions,
  type CompletionItem,
  type CompletionTarget,
} from '../lib/composerCompletion'
import { listProjectFiles } from '../lib/backend'
import { MessageImages } from './MessageImages'
import { AgentIcon } from './AgentIcon'
import { ApprovalCard, LiveActivity, WorkGroup, type EntryTimings } from './ChatWorkLog'
import './chat.css'

export type ChatState = 'ready' | 'busy' | 'waiting' | 'failed'
interface Props {
  paneKey?: string
  agent: ChatAgent
  active: boolean
  cwd: string
  resume?: string
  history?: AgentMessage[]
  t: TFunc
  onState: (state: ChatState) => void
  onDraft?: (dirty: boolean) => void
  onSession?: (id: string) => void
  onFinish: () => void
}

const builtinCommands: [string, DictKey][] = [
  ['compact', 'cmdCompact'],
  ['clear', 'cmdClear'],
  ['context', 'cmdContext'],
  ['cost', 'cmdCost'],
  ['help', 'cmdHelp'],
  ['model', 'cmdModel'],
  ['permissions', 'cmdPermissions'],
  ['status', 'cmdStatus'],
]

function formatTokens(n: number) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M'
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k'
  return String(n)
}

function modelLabel(model: ChatModel | null, options: ChatModelOption[]) {
  if (!model) return ''
  const option = options.find((item) => item.value === model.id || item.resolved === model.id)
  return model.label || option?.label || model.id
}

function modelDetail(model: ChatModel | null, options: ChatModelOption[]) {
  if (!model) return ''
  return [modelLabel(model, options), model.id, model.provider, model.effort].filter(Boolean).join(' · ')
}

function UsageBadge({ usage, t }: { usage: ChatUsage | null; t: TFunc }) {
  if (!usage) return null
  const s = usage.session
  const last = usage.turn
  const contextUsed = last ? last.input + last.cacheRead + last.cacheWrite : s.input + s.cacheRead + s.cacheWrite
  const hasTokens = s.total > 0 || s.input > 0 || s.output > 0 || s.cacheRead > 0 || s.cacheWrite > 0
  if (!hasTokens && !usage.contextWindow && usage.costUsd === undefined) return null
  const parts = [
    hasTokens ? t('chatTokens', { n: formatTokens(s.total) }) : '',
    usage.contextWindow && contextUsed
      ? t('chatContextUsage', {
          used: formatTokens(contextUsed),
          total: formatTokens(usage.contextWindow),
          percent: Math.min(100, Math.round((contextUsed / usage.contextWindow) * 100)),
        })
      : '',
    usage.costUsd !== undefined ? `$${usage.costUsd.toFixed(4)}` : '',
  ].filter(Boolean)
  const detail = [
    `${t('chatInputTokens')}: ${s.input.toLocaleString()}`,
    `${t('chatOutputTokens')}: ${s.output.toLocaleString()}`,
    `${t('chatCacheTokens')}: ${(s.cacheRead + s.cacheWrite).toLocaleString()}`,
    last ? `${t('chatTurnTokens')}: ${last.total.toLocaleString()}` : '',
    usage.costUsd !== undefined ? `${t('chatCost')}: $${usage.costUsd.toFixed(4)}` : '',
  ]
    .filter(Boolean)
    .join('\n')
  return (
    <span className="chat-usage" title={detail} aria-label={t('chatUsage')}>
      {parts.join(' · ')}
    </span>
  )
}

type EntryEvent = Extract<ChatEvent, { kind: 'entry' }>

function applyEntry(items: ChatEntry[], key: string, event: EntryEvent) {
  const next = event.entry
  const index = items.findLastIndex((item) => item.key === key)
  if (index < 0) {
    if (event.append && !next.text) return items
    return [...items, { ...next, key }]
  }
  const prev = items[index]!
  const copy = items.slice()
  copy[index] = {
    ...prev,
    ...next,
    key,
    tool: next.tool || prev.tool,
    toolId: next.toolId || prev.toolId,
    text: event.append ? prev.text + next.text : next.text || prev.text,
    output: event.appendOutput ? (prev.output ?? '') + (next.output ?? '') : next.output || prev.output,
    failed: next.failed ?? prev.failed,
    status: next.status ?? prev.status,
    images: next.images ?? prev.images,
  }
  return copy
}

function Reply({ text, t }: { text: string; t: TFunc }) {
  const body = useRef<HTMLDivElement>(null)
  const html = useMemo(() => renderMarkdown(text), [text])
  useLayoutEffect(() => {
    const buttons = Array.from(body.current?.querySelectorAll('pre.code-block') ?? [], (pre) => {
      const code = pre.querySelector('code')?.textContent ?? ''
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'chat-copy'
      button.textContent = t('ctxCopy')
      button.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(code)
          button.textContent = t('chatCopied')
        } catch {
          button.textContent = t('chatCopyError')
        }
      })
      pre.prepend(button)
      return button
    })
    return () => buttons.forEach((button) => button.remove())
  })
  return <div ref={body} className="msg-body" dangerouslySetInnerHTML={{ __html: html }} />
}

const Message = memo(function Message({
  item,
  agent,
  t,
  streaming,
}: {
  item: ChatEntry
  agent: ChatAgent
  t: TFunc
  streaming: boolean
}) {
  if (item.role === 'system') {
    return <p className="chat-system-note">{item.text}</p>
  }
  const user = item.role === 'user'
  return (
    <article className={'chat-message ' + item.role + (streaming ? ' streaming' : '')}>
      <div className="msg-head">
        {!user && <AgentIcon agent={agent} size={16} />}
        <span className="msg-role">{user ? t('chatYou') : AGENTS[agent].label}</span>
      </div>
      {item.images?.length ? (
        promptParts(item.text, item.images).map((part, i) =>
          typeof part === 'string' ? (
            <div key={i} className="chat-plain">
              {part}
            </div>
          ) : (
            <MessageImages key={part.id} images={[part]} t={t} />
          ),
        )
      ) : user ? (
        <div className="chat-plain">{item.text}</div>
      ) : (
        <Reply text={item.text} t={t} />
      )}
    </article>
  )
})

export default function ChatPane({
  paneKey,
  agent,
  active,
  cwd,
  resume,
  history,
  t,
  onState,
  onFinish,
  onDraft,
  onSession,
}: Props) {
  const preview = useContext(PreviewContext)
  const connection = useRef<ReturnType<typeof connectChat> | null>(null)
  const closing = useRef<Promise<void> | undefined>(undefined)
  const [options, setOptions] = useState<ClaudeOptions>({})
  const [model, setModel] = useState<ChatModel | null>(null)
  const [modelOptions, setModelOptions] = useState<ChatModelOption[]>([])
  const [usage, setUsage] = useState<ChatUsage | null>(null)
  const [commands, setCommands] = useState<ChatCommand[]>([])
  const [projectFiles, setProjectFiles] = useState<string[]>([])
  const filesFor = useRef('')
  const [caretPos, setCaretPos] = useState(0)
  const [completionIndex, setCompletionIndex] = useState(0)
  const [completionClosed, setCompletionClosed] = useState(false)
  const claude = agent === 'claude-code'
  const session = useRef(resume)
  const last = useRef<{ text: string; images: ChatImage[] }>({ text: '', images: [] })
  const [initialSequence] = useState(() => (preview ? Date.now() : 0))
  const sequence = useRef(initialSequence)
  const input = useRef<HTMLTextAreaElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const anchor = useRef<{ element: Element; top: number } | null>(null)
  function rememberPosition() {
    const box = scroll.current
    if (!box || !box.clientHeight || follow.current) return
    const edge = box.getBoundingClientRect().top
    const visible = Array.from(box.children).find(
      (el) => el.tagName !== 'BUTTON' && el.getBoundingClientRect().bottom > edge,
    )
    if (visible) anchor.current = { element: visible, top: visible.getBoundingClientRect().top - edge }
  }
  const [away, setAway] = useState(false)
  const [draft, setDraft] = usePreviewState('draft:' + paneKey, '')
  const [images, setImages] = useState<ChatImage[]>([])
  const [reading, setReading] = useState(false)
  const [imageError, setImageError] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const batch = useRef(0)
  const dirty = !!draft || !!images.length || reading
  const canSend = !reading && (!!draft.trim() || images.length > 0)
  const caret = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (caret.current === null) return
    input.current?.setSelectionRange(caret.current, caret.current)
    caret.current = null
  })
  function edit(text: string, attachments = images) {
    setDraft(text)
    setImages(promptParts(text, attachments).filter((part) => typeof part !== 'string'))
    setCompletionClosed(false)
    setCompletionIndex(0)
  }
  function remove(start: number, end: number) {
    caret.current = start
    edit(draft.slice(0, start) + draft.slice(end))
    input.current?.focus()
  }
  async function attach(files: File[]) {
    if (preview || !files.length) return
    if (reading) {
      setImageError(true)
      return
    }
    const field = input.current
    if (!field) return
    const { start, end } = imageRange(draft, images, field.selectionStart, field.selectionEnd)
    const kept = images.filter((image) => !draft.slice(start, end).includes(image.marker))
    setReading(true)
    setImageError(false)
    try {
      const loaded = await readImages(files, kept, ++batch.current)
      let n = Math.max(0, ...images.map((image) => image.number))
      const added = loaded.map((image) => {
        let marker: string
        do {
          marker = t('chatImageMarker', { n: ++n })
        } while (draft.includes(marker))
        return { ...image, number: n, marker }
      })
      const insert = added.map((image) => image.marker).join('')
      caret.current = start + insert.length
      edit(draft.slice(0, start) + insert + draft.slice(end), [...kept, ...added])
    } catch {
      setImageError(true)
    } finally {
      setReading(false)
    }
  }
  const [items, setItems] = usePreviewState<ChatEntry[]>('messages:' + paneKey, [])
  const [workOpen, setWorkOpen] = useState<Record<string, boolean>>({})
  const [pending, setPending] = useState<Approval[]>([])
  const [busy, setBusy] = useState(false)
  const repository = useChatRepository(cwd, active, busy)
  const branch = repository.repo?.current

  const [notice, setNotice] = useState<DictKey | null>(null)
  const [failure, setFailure] = useState<{ key: DictKey; detail: string } | null>(null)
  const [count, setCount] = useState(30)
  const [timings, setTimings] = useState<EntryTimings>(() => new Map())
  const [turnStarted, setTurnStarted] = useState<number | null>(null)
  const streamBuffer = useRef<{ key: string; event: EntryEvent }[]>([])
  const streamTimer = useRef<number | null>(null)
  const name = AGENTS[agent].label
  const earlier = history?.slice(-count) ?? []

  function noteTiming(key: string, status: ChatEntryStatus | undefined) {
    if (!status) return
    setTimings((previous) => {
      const current = previous.get(key)
      if (current && (status === 'running' || current.end !== undefined)) return previous
      const now = Date.now()
      const next = new Map(previous)
      next.set(
        key,
        status === 'running' ? { start: current?.start ?? now } : { start: current?.start ?? now, end: now },
      )
      return next
    })
  }
  function flushStream() {
    if (streamTimer.current !== null) {
      window.clearTimeout(streamTimer.current)
      streamTimer.current = null
    }
    const queued = streamBuffer.current
    if (!queued.length) return
    streamBuffer.current = []
    setItems((all) => queued.reduce((list, item) => applyEntry(list, item.key, item.event), all))
  }
  function queueStream(key: string, event: EntryEvent) {
    streamBuffer.current.push({ key, event })
    if (streamTimer.current !== null) return
    streamTimer.current = window.setTimeout(() => {
      streamTimer.current = null
      flushStream()
    }, 16)
  }
  function settleLocal() {
    const now = Date.now()
    setTimings((previous) => {
      let changed = false
      const next = new Map(previous)
      for (const [key, timing] of previous) {
        if (timing.end === undefined) {
          next.set(key, { ...timing, end: now })
          changed = true
        }
      }
      return changed ? next : previous
    })
    flushStream()
    setItems((all) => all.map((item) => (item.status === 'running' ? { ...item, status: 'stopped' } : item)))
  }
  const callbacks = useRef({ onState, onFinish, onDraft, onSession })
  useLayoutEffect(() => {
    callbacks.current = { onState, onFinish, onDraft, onSession }
  })
  useLayoutEffect(() => {
    callbacks.current.onDraft?.(dirty)
  }, [dirty])
  useEffect(
    () => () => {
      connection.current?.close()
      connection.current = null
      if (streamTimer.current !== null) window.clearTimeout(streamTimer.current)
      streamBuffer.current = []
    },
    [],
  )
  useEffect(() => {
    if (active) input.current?.focus({ preventScroll: true })
  }, [active])
  useLayoutEffect(() => {
    const box = scroll.current
    if (!active || !box) return
    if (follow.current) box.scrollTop = box.scrollHeight
    else if (anchor.current && box.contains(anchor.current.element)) {
      const { element, top } = anchor.current
      box.scrollTop += element.getBoundingClientRect().top - box.getBoundingClientRect().top - top
    }
    rememberPosition()
  })
  function bottom() {
    follow.current = true
    setAway(false)
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }
  function finish(failed = false) {
    settleLocal()
    setBusy(false)
    setTurnStarted(null)
    setPending([])
    callbacks.current.onState(failed ? 'failed' : 'ready')
    if (session.current) callbacks.current.onFinish()
  }
  function disconnect() {
    if (connection.current) closing.current = connection.current.close()
    connection.current = null
  }
  function changeOptions(next: ClaudeOptions) {
    if (busy || (next.mode === options.mode && next.model === options.model && next.effort === options.effort)) return
    disconnect()
    if (next.model !== options.model) setModel(null)
    setUsage(null)
    setOptions(next)
  }
  function stop() {
    disconnect()
    setNotice('chatStopped')
    finish()
  }
  const commandItems = useMemo<CompletionItem[]>(() => {
    const map = new Map<string, CompletionItem>()
    if (claude) {
      for (const [value, key] of builtinCommands) map.set(value, { value, label: '/' + value, detail: t(key) })
    }
    for (const command of commands) {
      const existing = map.get(command.name)
      map.set(command.name, {
        value: command.name,
        label: '/' + command.name,
        detail: command.description || existing?.detail,
      })
    }
    return [...map.values()]
  }, [claude, commands, t])
  const completion = useMemo<CompletionTarget | null>(() => {
    if (completionClosed) return null
    const target = completionTarget(draft, caretPos)
    if (!target) return null
    if (target.kind === 'slash' && !commandItems.length) return null
    return target
  }, [completionClosed, draft, caretPos, commandItems.length])
  const completionItems = completion
    ? completion.kind === 'slash'
      ? filterCompletions(commandItems, completion.query)
      : filterCompletions(
          projectFiles.map((path) => ({ value: path, label: path })),
          completion.query,
        )
    : []
  const selectedCompletion = Math.min(completionIndex, Math.max(0, completionItems.length - 1))
  const completionId = useId()
  const completionList = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const list = completionList.current
    const item = list?.children.item(selectedCompletion)
    if (!list || !(item instanceof HTMLElement)) return
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight
  })
  const wantsFiles = completion?.kind === 'file'
  useEffect(() => {
    if (!wantsFiles || !cwd || filesFor.current === cwd + '\0' + branch) return
    let stale = false
    setProjectFiles([])
    void listProjectFiles(cwd)
      .then((list) => {
        if (!stale && Array.isArray(list)) {
          filesFor.current = cwd + '\0' + branch
          setProjectFiles(list)
        }
        return undefined
      })
      .catch(() => {
        if (!stale) setProjectFiles([])
        return undefined
      })
    return () => {
      stale = true
    }
  }, [wantsFiles, cwd, branch])
  function applyCompletionItem(item: CompletionItem) {
    if (!completion) return
    const next = applyCompletion(draft, completion, item)
    caret.current = next.caret
    setCaretPos(next.caret)
    edit(next.text)
    input.current?.focus()
  }
  function send() {
    const text = draft.trim()
    if (busy || repository.locked || !canSend) return
    bottom()
    last.current = { text, images }
    setImages([])
    setImageError(false)
    setFailure(null)
    setNotice(null)
    setDraft('')
    setCompletionClosed(true)
    setCaretPos(0)
    setTurnStarted(Date.now())
    setBusy(true)
    onState('busy')
    setItems((all) => [...all, { role: 'user', text, images, key: 'user-' + ++sequence.current }])
    if (!connection.current) {
      setUsage(null)
      const prefix = sequence.current + '-'
      const approvals = new Set<string>()
      function handle(event: ChatEvent) {
        switch (event.kind) {
          case 'model':
            setModel(event.model)
            break
          case 'models':
            setModelOptions(event.models)
            break
          case 'usage':
            setUsage(event.usage)
            break
          case 'commands':
            setCommands(event.commands)
            break
          case 'session':
            session.current = event.id
            callbacks.current.onSession?.(event.id)
            break
          case 'disconnect':
            connection.current = null
            break
          case 'entry': {
            const key = prefix + event.entry.key
            noteTiming(key, event.entry.status)
            if (event.append || event.appendOutput) {
              queueStream(key, event)
              break
            }
            flushStream()
            setItems((all) => applyEntry(all, key, event))
            break
          }
          case 'approval':
            flushStream()
            approvals.add(event.request.key)
            setPending((all) => [...all, event.request])
            callbacks.current.onState('waiting')
            break
          case 'resolved':
            flushStream()
            approvals.delete(event.key)
            setPending((all) => all.filter((a) => a.key !== event.key))
            if (!approvals.size) callbacks.current.onState('busy')
            break
          case 'unsupported':
            setNotice('chatUnsupported')
            break
          case 'done':
            flushStream()
            approvals.clear()
            finish()
            break
          case 'error':
            flushStream()
            connection.current = null
            setFailure({
              key:
                event.reason === 'resume'
                  ? 'chatNoResume'
                  : event.reason === 'images'
                    ? 'chatNoImages'
                    : event.reason === 'missing'
                      ? 'chatMissing'
                      : event.reason === 'directory'
                        ? 'chatDirectory'
                        : 'chatFailed',
              detail: event.message,
            })
            finish(true)
            break
        }
      }
      connection.current = connectChat(
        agent,
        cwd,
        session.current,
        handle,
        claude ? options : undefined,
        closing.current,
      )
    }
    connection.current.send(text, images)
    input.current?.focus()
  }
  const request = pending[0]
  const timelineEntries = useMemo<ChatEntry[]>(() => {
    const past: ChatEntry[] = []
    history?.slice(-count).forEach((message, index) => {
      if (message.role === 'system') return
      const key = `history-${Math.max(0, history.length - count) + index}-${message.id}`
      if (message.role === 'tool') {
        past.push({
          key,
          role: 'tool',
          tool: message.toolName,
          text: message.toolInput ?? message.text,
          output: message.toolInput ? message.text : undefined,
        })
        return
      }
      past.push({
        key,
        role: message.role,
        text: message.text,
        status: message.role === 'assistant' ? 'done' : undefined,
      })
    })
    return [...past, ...items]
  }, [history, count, items])
  const blocks = useMemo(() => groupTimeline(timelineEntries), [timelineEntries])
  const lastBlock = blocks.at(-1)
  const lastWorkActive = lastBlock?.kind === 'work' && lastBlock.entries.some((entry) => entry.status === 'running')
  const lastAssistantStreaming =
    lastBlock?.kind === 'entry' && lastBlock.entry.role === 'assistant' && lastBlock.entry.status === 'running'
  const lastUserIndex = timelineEntries.findLastIndex((entry) => entry.role === 'user')
  const hasTurnActivity = timelineEntries
    .slice(lastUserIndex + 1)
    .some((entry) => entry.role === 'assistant' || entry.role === 'tool' || entry.role === 'thinking')
  const showLive = busy && !request && !lastWorkActive && !lastAssistantStreaming
  const workRange = (entries: ChatEntry[]) => {
    let start: number | undefined
    let end: number | undefined
    for (const entry of entries) {
      const timing = timings.get(entry.key)
      if (!timing) continue
      start = start === undefined ? timing.start : Math.min(start, timing.start)
      if (timing.end !== undefined) end = end === undefined ? timing.end : Math.max(end, timing.end)
    }
    return { start, end }
  }
  return (
    <div className="chat-pane">
      <div className="chat-reading">
        <div
          className="chat-flow"
          ref={scroll}
          onScroll={(e) => {
            const el = e.currentTarget
            if (!el.clientHeight) return
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
            rememberPosition()
            setAway(!follow.current)
          }}
        >
          {!items.length && !earlier.length && (
            <div className="chat-welcome">
              <AgentIcon agent={agent} size={36} />
              <h2>{t('chatReady', { name })}</h2>
              <span>{cwd}</span>
              <p>{preview ? t('simulationNotice') : t('chatNotice', { name })}</p>
            </div>
          )}
          {history && history.length > count && (
            <button
              onClick={() => {
                follow.current = false
                rememberPosition()
                setCount((n) => n + 30)
              }}
            >
              {t('chatMore')}
            </button>
          )}
          {blocks.map((block) => {
            if (block.kind === 'entry') {
              return (
                <Message
                  key={block.key}
                  item={block.entry}
                  agent={agent}
                  t={t}
                  streaming={block.entry.role === 'assistant' && block.entry.status === 'running'}
                />
              )
            }
            const running = block.entries.some((entry) => entry.status === 'running')
            const failed = block.entries.some((entry) => entry.failed || entry.status === 'failed')
            const { start, end } = workRange(block.entries)
            const open =
              workOpen[block.key] ??
              (failed || (running && !block.entries.every((e) => ['read', 'search'].includes(toolCategory(e.tool)))))
            return (
              <WorkGroup
                key={block.key}
                entries={block.entries}
                active={running}
                failed={failed}
                waiting={!!request && running}
                start={start}
                end={end}
                open={open}
                onToggle={() => setWorkOpen((all) => ({ ...all, [block.key]: !open }))}
                timings={timings}
                t={t}
              />
            )
          })}
          {showLive && (
            <LiveActivity phase={hasTurnActivity ? 'working' : 'thinking'} startedAt={turnStarted ?? undefined} t={t} />
          )}
          {notice && <p className="chat-note">{t(notice)}</p>}
          {failure && (
            <div role="alert" className="chat-warning">
              {t(failure.key, { name })}
              {failure.detail && <pre>{failure.detail}</pre>}
              <button
                disabled={dirty}
                onClick={() => {
                  setDraft(last.current.text)
                  setImages(last.current.images)
                  input.current?.focus()
                }}
              >
                {t('chatRestore')}
              </button>
            </div>
          )}
        </div>
        {away && (
          <button className="chat-bottom" onClick={bottom}>
            {t('chatFollow')} ↓
          </button>
        )}
      </div>
      {imageError && (
        <div role="alert" className="chat-image-error">
          {t('chatImageError')}
          <button aria-label={t('close')} onClick={() => setImageError(false)}>
            ×
          </button>
        </div>
      )}
      {(images.length > 0 || reading) && (
        <div className="chat-attachments">
          {images.map((image) => (
            <div key={image.id}>
              <MessageImages images={[image]} t={t} />
              <span className="chat-marker">{image.marker}</span>
              <button
                disabled={reading}
                className="chat-remove"
                title={t('chatRemove', { n: image.number })}
                aria-label={t('chatRemove', { n: image.number })}
                onClick={() => {
                  const start = draft.indexOf(image.marker)
                  remove(start, start + image.marker.length)
                }}
              >
                ×
              </button>
            </div>
          ))}
          {reading && <small>{t('chatReading')}</small>}
        </div>
      )}
      {request && (
        <ApprovalCard
          key={request.key}
          request={request}
          t={t}
          onRespond={(allow) => {
            request.respond(allow)
            setNotice(allow ? 'chatAllowed' : 'chatDenied')
          }}
        />
      )}
      <div className="chat-compose cc-compose" data-approval={!!request}>
        <input
          type="file"
          hidden
          multiple
          ref={picker}
          accept={IMAGE_TYPES}
          onChange={(e) => {
            void attach(Array.from(e.target.files ?? []))
            e.target.value = ''
          }}
        />
        <textarea
          readOnly={reading}
          title={claude ? t('chatKeys') : t('chatAttach')}
          aria-keyshortcuts="Control+O Meta+O"
          aria-autocomplete="list"
          aria-controls={completionItems.length ? completionId : undefined}
          aria-activedescendant={completionItems.length ? completionId + '-' + selectedCompletion : undefined}
          ref={input}
          rows={2}
          placeholder={t(commandItems.length ? 'chatHint' : 'chatFileHint')}
          aria-label={t(commandItems.length ? 'chatHint' : 'chatFileHint')}
          value={draft}
          onPaste={(e) => {
            const files = pastedImages(e.clipboardData)
            if (preview || !files.length) return
            e.preventDefault()
            void attach(files)
          }}
          onChange={(e) => {
            edit(e.target.value)
            setCaretPos(e.target.selectionStart ?? e.target.value.length)
          }}
          onClick={(e) => setCaretPos(e.currentTarget.selectionStart)}
          onKeyUp={(e) => setCaretPos(e.currentTarget.selectionStart)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229 || reading) return
            if (completion && completionItems.length) {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setCompletionIndex((i) => (i + 1) % completionItems.length)
                return
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault()
                setCompletionIndex((i) => (i - 1 + completionItems.length) % completionItems.length)
                return
              }
              if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
                e.preventDefault()
                if (!e.repeat) applyCompletionItem(completionItems[selectedCompletion]!)
                return
              }
              if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                setCompletionClosed(true)
                return
              }
            }
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
              e.preventDefault()
              if (!preview && !e.repeat) picker.current?.click()
              return
            }
            if (images.length && (e.key === 'Backspace' || e.key === 'Delete')) {
              let { selectionStart: start, selectionEnd: end } = e.currentTarget
              if (start === end) {
                if (e.key === 'Backspace') start--
                else end++
              }
              const range = imageRange(draft, images, start, end)
              if (range.start !== start || range.end !== end) {
                e.preventDefault()
                remove(range.start, range.end)
              }
              return
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              if (!e.repeat) send()
            }
          }}
        />
        {completion && completionItems.length > 0 && (
          <div className="chat-completion" data-kind={completion.kind}>
            <div className="completion-caption" aria-hidden="true">
              {t(completion.kind === 'slash' ? 'chatCommands' : 'chatFileMention')}
              <span>↑ ↓　↵　Esc</span>
            </div>
            <div
              className="completion-options"
              ref={completionList}
              id={completionId}
              role="listbox"
              aria-label={t(completion.kind === 'slash' ? 'chatCommands' : 'chatFileMention')}
            >
              {completionItems.map((item, i) => {
                const file = completion.kind === 'file'
                const split = file ? Math.max(item.label.lastIndexOf('/'), item.label.lastIndexOf('\\')) : -1
                const label = item.label.slice(split + 1)
                const detail = file ? item.label.slice(0, split + 1) : item.detail
                const icon = !file
                  ? 'command'
                  : /\.(png|jpe?g|webp|svg|gif|bmp)$/i.test(label)
                    ? 'image'
                    : /\.(tsx?|jsx?|rs|py|css|json|html|vue|go|java)$/i.test(label)
                      ? 'code'
                      : 'file'
                return (
                  <button
                    type="button"
                    key={item.value}
                    id={completionId + '-' + i}
                    role="option"
                    aria-label={file ? item.label : undefined}
                    title={file ? item.label : [item.label, detail].filter(Boolean).join('  ')}
                    aria-selected={i === selectedCompletion}
                    className={i === selectedCompletion ? 'chosen' : ''}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyCompletionItem(item)}
                  >
                    <ComposerIcon name={icon} />
                    <span className="completion-label">{label}</span>
                    {detail && (
                      <span className="completion-detail">
                        <bdi dir="auto">{detail}</bdi>
                      </span>
                    )}
                    {i === selectedCompletion && (
                      <span className="completion-enter" aria-hidden="true">
                        ↵
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        <div className="cc-tools">
          <button
            aria-label={t('ccAdd')}
            title={t('chatAttach')}
            disabled={!!preview || reading}
            onClick={() => picker.current?.click()}
          >
            <ComposerIcon name="plus" />
          </button>
          {claude ? (
            <ClaudeControls
              t={t}
              value={options}
              model={model}
              models={modelOptions}
              busy={busy}
              active={active}
              onChange={changeOptions}
            />
          ) : (
            <>
              {model && (
                <span className="chat-model" title={modelDetail(model, modelOptions)}>
                  {modelLabel(model, modelOptions)}
                </span>
              )}
              {!claude && model && (model.provider || model.effort) && (
                <span className="chat-model-meta">{[model.provider, model.effort].filter(Boolean).join(' · ')}</span>
              )}
            </>
          )}
          <button
            className="cc-send"
            disabled={repository.locked || (!busy && !canSend)}
            title={t(busy ? 'chatStop' : 'chatSend')}
            onClick={busy ? stop : send}
          >
            <ComposerIcon name={busy ? 'stop' : 'send'} />
            <span>{t(busy ? 'chatStop' : 'chatSend')}</span>
          </button>
        </div>
      </div>
      <div className="cc-meta">
        <ChatRepository {...repository} cwd={cwd} active={active} t={t} />
        <UsageBadge usage={usage} t={t} />
      </div>
    </div>
  )
}
