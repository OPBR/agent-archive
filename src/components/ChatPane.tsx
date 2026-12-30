import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { connectChat, type ClaudeOptions } from '../lib/chatConnection'
import { ClaudeContext, ClaudeControls, ComposerIcon } from './ClaudeControls'
import type { Approval, ChatAgent, ChatEntry, ChatEvent } from '../lib/chatProtocol'
import { renderMarkdown } from '../lib/markdown'
import type { DictKey, TFunc } from '../lib/i18n'
import { AGENTS, type AgentMessage } from '../lib/types'
import { IMAGE_TYPES, imageRange, promptParts, pastedImages, readImages, type ChatImage } from '../lib/chatImages'
import { MessageImages } from './MessageImages'
import { AgentIcon } from './AgentIcon'
import './chat.css'

export type ChatState = 'ready' | 'busy' | 'waiting' | 'failed'
interface Props {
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

function label(name: string | undefined, t: TFunc) {
  if (name === 'commandExecution') return t('chatCommand')
  if (name === 'fileChange' || name === 'Edit') return t('chatFiles')
  return name || t('tool')
}

const Entry = memo(function Entry({
  item,
  agent,
  t,
  live,
}: {
  item: ChatEntry
  agent: ChatAgent
  t: TFunc
  live: boolean
}) {
  if (item.role === 'tool') {
    const diff =
      (item.tool === 'fileChange' || item.tool === 'Edit') && item.text.includes('\n') && !item.text.startsWith('{')
    const summary = item.text.startsWith('{') ? '' : item.text.split('\n', 1)[0].slice(0, 80)
    return (
      <details className="chat-tool">
        <summary>
          {label(item.tool, t)} <span>{summary}</span>
          {item.failed && <strong>{t('chatError')}</strong>}
        </summary>
        {diff ? (
          <pre className="chat-diff">
            {item.text.split('\n').map((line, i) => (
              <span key={i} className={line.startsWith('+') ? 'plus' : line.startsWith('-') ? 'minus' : ''}>
                {line}
                {'\n'}
              </span>
            ))}
          </pre>
        ) : (
          item.text && <pre>{item.text}</pre>
        )}
        {item.output && <pre>{item.output}</pre>}
      </details>
    )
  }
  const user = item.role === 'user'
  return (
    <article className={'chat-message ' + item.role}>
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
      ) : live || user ? (
        <div className="chat-plain">{item.text}</div>
      ) : (
        <div className="msg-body" dangerouslySetInnerHTML={{ __html: renderMarkdown(item.text) }} />
      )}
    </article>
  )
})

export default function ChatPane({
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
  const connection = useRef<ReturnType<typeof connectChat> | null>(null)
  const closing = useRef<Promise<void> | undefined>(undefined)
  const [options, setOptions] = useState<ClaudeOptions>({})
  const [reported, setReported] = useState('')
  const claude = agent === 'claude-code'
  const session = useRef(resume)
  const last = useRef<{ text: string; images: ChatImage[] }>({ text: '', images: [] })
  const sequence = useRef(0)
  const input = useRef<HTMLTextAreaElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const [away, setAway] = useState(false)
  const [draft, setDraft] = useState('')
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
  }
  function remove(start: number, end: number) {
    caret.current = start
    edit(draft.slice(0, start) + draft.slice(end))
    input.current?.focus()
  }
  async function attach(files: File[]) {
    if (!files.length) return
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
  const [items, setItems] = useState<ChatEntry[]>([])
  const [pending, setPending] = useState<Approval[]>([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<DictKey | null>(null)
  const [failure, setFailure] = useState<{ key: DictKey; detail: string } | null>(null)
  const [count, setCount] = useState(30)
  const name = AGENTS[agent].label
  const earlier = history?.slice(-count) ?? []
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
    },
    [],
  )
  useEffect(() => {
    if (active) input.current?.focus({ preventScroll: true })
  }, [active])
  useLayoutEffect(() => {
    const box = scroll.current
    if (active && box && follow.current) box.scrollTop = box.scrollHeight
  })
  function bottom() {
    follow.current = true
    setAway(false)
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }
  function finish(failed = false) {
    setBusy(false)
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
    if (next.model !== options.model) setReported('')
    setOptions(next)
  }
  function stop() {
    disconnect()
    setNotice('chatStopped')
    finish()
  }
  function send() {
    const text = draft.trim()
    if (busy || !canSend) return
    bottom()
    last.current = { text, images }
    setImages([])
    setImageError(false)
    setFailure(null)
    setNotice(null)
    setDraft('')
    setBusy(true)
    onState('busy')
    setItems((all) => [...all, { role: 'user', text, images, key: 'user-' + ++sequence.current }])
    if (!connection.current) {
      const prefix = sequence.current + '-'
      const approvals = new Set<string>()
      function handle(event: ChatEvent) {
        switch (event.kind) {
          case 'model':
            setReported(event.name)
            break
          case 'session':
            session.current = event.id
            callbacks.current.onSession?.(event.id)
            break
          case 'disconnect':
            connection.current = null
            break
          case 'entry': {
            const next = event.entry,
              key = prefix + next.key
            setItems((all) => {
              const index = all.findLastIndex((item) => item.key === key)
              if (index < 0) return [...all, { ...next, key }]
              const prev = all[index],
                copy = all.slice()
              copy[index] = {
                ...next,
                key,
                tool: next.tool || prev.tool,
                text: event.append ? prev.text + next.text : next.text || prev.text,
              }
              return copy
            })
            break
          }
          case 'approval':
            approvals.add(event.request.key)
            setPending((all) => [...all, event.request])
            callbacks.current.onState('waiting')
            break
          case 'resolved':
            approvals.delete(event.key)
            setPending((all) => all.filter((a) => a.key !== event.key))
            if (!approvals.size) callbacks.current.onState('busy')
            break
          case 'unsupported':
            setNotice('chatUnsupported')
            break
          case 'done':
            approvals.clear()
            finish()
            break
          case 'error':
            connection.current = null
            setFailure({
              key:
                event.reason === 'missing'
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
  return (
    <div className="chat-pane">
      <div
        className="chat-flow"
        ref={scroll}
        onScroll={(e) => {
          const el = e.currentTarget
          if (!el.clientHeight) return
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
          setAway(!follow.current)
        }}
      >
        {!items.length && !earlier.length && (
          <div className="chat-welcome">
            <AgentIcon agent={agent} size={36} />
            <h2>{t('chatReady', { name })}</h2>
            <span>{cwd}</span>
            <p>{t('chatNotice', { name })}</p>
          </div>
        )}
        {history && history.length > count && (
          <button
            onClick={() => {
              follow.current = false
              setCount((n) => n + 30)
            }}
          >
            {t('chatMore')}
          </button>
        )}
        {earlier.map((m, i) =>
          m.role === 'system' ? null : (
            <Entry
              key={m.id + i}
              t={t}
              agent={agent}
              live={false}
              item={{
                key: m.id,
                role: m.role,
                text: m.toolInput || m.text,
                tool: m.toolName,
                output: m.toolInput ? m.text : undefined,
              }}
            />
          ),
        )}
        {items.map((item, i) => (
          <Entry key={item.key} item={item} agent={agent} t={t} live={busy && i === items.length - 1} />
        ))}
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
      {request && (
        <div className="chat-approval" role="group" aria-label={t('chatApprove')} key={request.key}>
          <strong>
            {t('chatApprove')} · {label(request.title, t)}
          </strong>
          <pre>{request.detail}</pre>
          <div>
            <button
              onClick={() => {
                request.respond(false)
                setNotice('chatDenied')
              }}
            >
              {t('chatDeny')}
            </button>
            <button
              className="btn primary"
              onClick={() => {
                request.respond(true)
                setNotice('chatAllowed')
              }}
            >
              {t('chatAllow')}
            </button>
          </div>
        </div>
      )}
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
      <div className={claude ? 'chat-compose cc-compose' : 'chat-compose'}>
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
          ref={input}
          rows={2}
          placeholder={t('chatHint')}
          aria-label={t('chatHint')}
          value={draft}
          onPaste={(e) => {
            const files = pastedImages(e.clipboardData)
            if (!files.length) return
            e.preventDefault()
            void attach(files)
          }}
          onChange={(e) => edit(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229 || reading) return
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
              e.preventDefault()
              if (!e.repeat) picker.current?.click()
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
        {claude ? (
          <div className="cc-tools">
            <button
              aria-label={t('ccAdd')}
              title={t('chatAttach')}
              disabled={reading}
              onClick={() => picker.current?.click()}
            >
              <ComposerIcon name="plus" />
            </button>
            <ClaudeControls
              t={t}
              value={options}
              reported={reported}
              busy={busy}
              active={active}
              onChange={changeOptions}
            />
            <button
              className="cc-send"
              disabled={!busy && !canSend}
              title={t(busy ? 'chatStop' : 'chatSend')}
              onClick={busy ? stop : send}
            >
              <ComposerIcon name={busy ? 'stop' : 'send'} />
              <span>{t(busy ? 'chatStop' : 'chatSend')}</span>
            </button>
          </div>
        ) : (
          <div>
            <small role="status">{busy ? t(request ? 'chatWaiting' : 'chatBusy') : t('chatKeys')}</small>
            {busy ? (
              <button className="btn" onClick={stop}>
                {t('chatStop')}
              </button>
            ) : (
              <button disabled={!canSend} className="btn primary" onClick={send}>
                {t('chatSend')} ↑
              </button>
            )}
          </div>
        )}
      </div>
      {claude && (
        <div className="cc-meta">
          <ClaudeContext cwd={cwd} t={t} active={active} busy={busy} />
          <span role="status">{busy ? t(request ? 'chatWaiting' : 'chatBusy') : ''}</span>
        </div>
      )}
    </div>
  )
}
