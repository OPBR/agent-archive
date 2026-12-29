import { useCallback, useEffect, useRef, useState } from 'react'
import { listen } from '@tauri-apps/api/event'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { terminalAttach, terminalResize, terminalWrite } from '../lib/backend'
import { attachImeAnchor } from '../lib/imeAnchor'
import type { TFunc } from '../lib/i18n'
import { currentPlatform } from '../lib/resume'
import type { TerminalOutputPayload, TerminalSessionState } from '../lib/terminal'
import { AGENTS } from '../lib/types'
import { AgentIcon } from './AgentIcon'

interface TerminalPanelProps {
  visible?: boolean
  t: TFunc
  session: TerminalSessionState
  theme: 'light' | 'dark'
  height: number
  onHeightChange: (height: number) => void
  onMinimize: () => void
  onMaximize: () => void
  onStop: () => void
  onRestart: () => void
  onClose: () => void
  onCopyCommand: () => void
  onOpenExternal: () => void
}

const DEFAULT_TERMINAL_FONT_SIZE = 14
const MIN_TERMINAL_FONT_SIZE = 11
const MAX_TERMINAL_FONT_SIZE = 22
const TERMINAL_FONT_SIZE_KEY = 'aa.terminalFontSize'
const RESIZE_DEBOUNCE_MS = 100

function initialTerminalFontSize(): number {
  try {
    const value = Number(localStorage.getItem(TERMINAL_FONT_SIZE_KEY))
    if (Number.isFinite(value) && value > 0) {
      return Math.min(MAX_TERMINAL_FONT_SIZE, Math.max(MIN_TERMINAL_FONT_SIZE, value))
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_TERMINAL_FONT_SIZE
}

const LIGHT_THEME = {
  background: '#ffffff',
  foreground: '#303135',
  cursor: '#303135',
  selectionBackground: '#dededa',
  black: '#303135',
  red: '#b91c1c',
  green: '#047857',
  yellow: '#a16207',
  blue: '#1d4ed8',
  magenta: '#7e22ce',
  cyan: '#0e7490',
  white: '#e2e2e0',
}

const DARK_THEME = {
  background: '#1a1b1d',
  foreground: '#e2e2e0',
  cursor: '#e2e2e0',
  selectionBackground: '#45464b',
  black: '#1a1b1d',
  red: '#f87171',
  green: '#34d399',
  yellow: '#fbbf24',
  blue: '#60a5fa',
  magenta: '#c084fc',
  cyan: '#22d3ee',
  white: '#e2e2e0',
}

interface WorkspaceTerminalProps {
  embedded: true
  active: boolean
  theme: TerminalPanelProps['theme']
  session: { id: string | null; agent: TerminalSessionState['agent'] | null }
  t: TFunc
}

export function TerminalPanel(props: TerminalPanelProps | WorkspaceTerminalProps) {
  const { session, theme, t } = props
  const embedded = 'embedded' in props
  const active = embedded ? props.active : props.visible !== false && !props.session.minimized
  const activeRef = useRef(active)
  useEffect(() => {
    activeRef.current = active
  }, [active])
  const containerRef = useRef<HTMLDivElement>(null)
  const terminalRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const themeRef = useRef(theme)
  const fontSizeRef = useRef(initialTerminalFontSize())
  const draggingRef = useRef(false)
  const resizeFrameRef = useRef<number | null>(null)
  const resizeTimerRef = useRef<number | null>(null)
  const lastPtySizeRef = useRef<{ rows: number; cols: number } | null>(null)
  const fitAndResizeRef = useRef<((immediate?: boolean) => boolean) | null>(null)
  const dragCleanupRef = useRef<(() => void) | null>(null)
  const terminalId = session.id
  const [fontSize, setFontSize] = useState(initialTerminalFontSize)

  const zoomBy = useCallback((delta: number) => {
    setFontSize((current) => Math.min(MAX_TERMINAL_FONT_SIZE, Math.max(MIN_TERMINAL_FONT_SIZE, current + delta)))
  }, [])
  const resetFontSize = useCallback(() => setFontSize(DEFAULT_TERMINAL_FONT_SIZE), [])
  useEffect(
    () => () => {
      dragCleanupRef.current?.()
    },
    [],
  )
  useEffect(() => {
    const container = containerRef.current
    if (!terminalId || !container) return

    lastPtySizeRef.current = null
    const terminal = new Terminal({
      cursorBlink: true,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Cascadia Mono", monospace',
      fontSize: fontSizeRef.current,
      lineHeight: 1.3,
      scrollback: 5000,
      theme: themeRef.current === 'dark' ? DARK_THEME : LIGHT_THEME,
    })
    const fit = new FitAddon()
    terminal.loadAddon(fit)
    terminal.open(container)
    const imeAnchor = attachImeAnchor(terminal)
    terminalRef.current = terminal
    fitRef.current = fit

    const sendResize = () => {
      const current = terminalRef.current
      if (!current) return
      const next = { rows: current.rows, cols: current.cols }
      const last = lastPtySizeRef.current
      if (last && last.rows === next.rows && last.cols === next.cols) return
      lastPtySizeRef.current = next
      void terminalResize(terminalId, next.rows, next.cols).catch(() => {})
    }

    const fitAndResize = (immediate = false): boolean => {
      const current = containerRef.current
      if (!current || current.clientWidth < 20 || current.clientHeight < 20) return false
      if (draggingRef.current && !immediate) return false
      fit.fit()
      if (immediate) {
        if (resizeTimerRef.current !== null) {
          window.clearTimeout(resizeTimerRef.current)
          resizeTimerRef.current = null
        }
        sendResize()
      }
      return true
    }
    fitAndResizeRef.current = fitAndResize

    const scheduleResize = () => {
      if (draggingRef.current || resizeFrameRef.current !== null) return
      resizeFrameRef.current = requestAnimationFrame(() => {
        resizeFrameRef.current = null
        if (draggingRef.current) return
        const current = containerRef.current
        if (!current || current.clientWidth < 20 || current.clientHeight < 20) return
        fit.fit()
        if (resizeTimerRef.current !== null) window.clearTimeout(resizeTimerRef.current)
        resizeTimerRef.current = window.setTimeout(() => {
          resizeTimerRef.current = null
          if (!draggingRef.current) sendResize()
        }, RESIZE_DEBOUNCE_MS)
      })
    }

    const frame = requestAnimationFrame(() => fitAndResize(true))
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(scheduleResize)
    observer?.observe(container)
    const dataDisposable = terminal.onData((data) => {
      void terminalWrite(terminalId, data).catch(() => {})
    })
    let disposed = false
    const sendImagePasteShortcut = () => {
      const sequence = session.agent === 'claude-code' && currentPlatform() === 'win32' ? '\x1bv' : '\x16'
      void terminalWrite(terminalId, sequence).catch(() => {})
    }
    const pasteFromClipboard = async (imageOnly: boolean) => {
      const clipboard = navigator.clipboard
      if (!clipboard) {
        if (imageOnly) sendImagePasteShortcut()
        return
      }
      let text = ''
      if (!imageOnly && typeof clipboard.readText === 'function') {
        try {
          text = await clipboard.readText()
        } catch {
          text = ''
        }
      }
      if (disposed) return
      if (text) {
        terminal.paste(text)
        return
      }
      sendImagePasteShortcut()
    }
    terminal.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown') return true
      const key = event.key.toLowerCase()
      if (embedded && event.altKey && event.code === 'KeyT') return false
      if (
        event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        key === 'v' &&
        session.agent === 'claude-code' &&
        currentPlatform() === 'win32'
      ) {
        event.preventDefault()
        void pasteFromClipboard(true)
        return false
      }
      if (!(event.ctrlKey || event.metaKey)) return true
      const chord = event.shiftKey || event.metaKey
      if (key === 'c' && chord && terminal.hasSelection() && navigator.clipboard?.writeText) {
        event.preventDefault()
        void navigator.clipboard.writeText(terminal.getSelection()).catch(() => {})
        return false
      }
      if (key === 'v' && navigator.clipboard) {
        event.preventDefault()
        void pasteFromClipboard(false)
        return false
      }
      if (key === '=' || key === '+') {
        event.preventDefault()
        zoomBy(1)
        return false
      }
      if (key === '-') {
        event.preventDefault()
        zoomBy(-1)
        return false
      }
      if (key === '0') {
        event.preventDefault()
        resetFontSize()
        return false
      }
      return true
    })

    let unlisten: (() => void) | undefined
    let attached = false
    const queued: Uint8Array[] = []
    void (async () => {
      const stop = await listen<TerminalOutputPayload>('terminal-output', (event) => {
        if (event.payload.id !== terminalId) return
        const bytes = new Uint8Array(event.payload.data)
        if (attached) terminal.write(bytes)
        else queued.push(bytes)
      })
      if (disposed) {
        stop()
        return
      }
      unlisten = stop
      const pending = await terminalAttach(terminalId).catch(() => [])
      if (disposed) return
      if (pending.length > 0) terminal.write(new Uint8Array(pending))
      attached = true
      for (const chunk of queued.splice(0)) terminal.write(chunk)
      if (activeRef.current) terminal.focus()
    })()

    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      if (resizeFrameRef.current !== null) {
        cancelAnimationFrame(resizeFrameRef.current)
        resizeFrameRef.current = null
      }
      if (resizeTimerRef.current !== null) {
        window.clearTimeout(resizeTimerRef.current)
        resizeTimerRef.current = null
      }
      observer?.disconnect()
      dataDisposable.dispose()
      unlisten?.()
      imeAnchor.detach()
      terminal.dispose()
      terminalRef.current = null
      fitRef.current = null
      fitAndResizeRef.current = null
    }
  }, [terminalId, session.agent, zoomBy, resetFontSize, embedded])

  useEffect(() => {
    themeRef.current = theme
    fontSizeRef.current = fontSize
    try {
      localStorage.setItem(TERMINAL_FONT_SIZE_KEY, String(fontSize))
    } catch {
      /* ignore */
    }
    if (terminalRef.current) {
      terminalRef.current.options.theme = theme === 'dark' ? DARK_THEME : LIGHT_THEME
      terminalRef.current.options.fontSize = fontSize
      fitAndResizeRef.current?.(true)
    }
  }, [theme, fontSize])

  useEffect(() => {
    if (!active || !terminalId) return
    const frame = requestAnimationFrame(() => {
      fitAndResizeRef.current?.(true)
      terminalRef.current?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [active, terminalId])

  if (embedded)
    return (
      <div className="terminal-body">
        <div ref={containerRef} className="terminal-xterm" />
        {!terminalId && <p className="terminal-starting">{t('terminalStarting')}</p>}
      </div>
    )

  const { height, onHeightChange, onMinimize, onMaximize, onStop, onRestart, onClose, onCopyCommand, onOpenExternal } =
    props
  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (props.session.minimized || props.session.maximized) return
    dragCleanupRef.current?.()
    event.preventDefault()
    draggingRef.current = true
    if (resizeFrameRef.current !== null) {
      cancelAnimationFrame(resizeFrameRef.current)
      resizeFrameRef.current = null
    }
    if (resizeTimerRef.current !== null) {
      window.clearTimeout(resizeTimerRef.current)
      resizeTimerRef.current = null
    }
    const startY = event.clientY
    const startHeight = height
    const move = (moveEvent: PointerEvent) => {
      const next = startHeight + startY - moveEvent.clientY
      onHeightChange(Math.min(Math.max(next, 160), Math.max(200, window.innerHeight - 220)))
    }
    const stop = () => {
      dragCleanupRef.current = null
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      draggingRef.current = false
      fitAndResizeRef.current?.(true)
    }
    dragCleanupRef.current = stop
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  const statusKey =
    props.session.status === 'running'
      ? 'terminalStatusRunning'
      : props.session.status === 'exited'
        ? 'terminalStatusExited'
        : props.session.status === 'error'
          ? 'terminalStatusError'
          : 'terminalStatusStarting'

  const showError = props.session.status === 'error' && !terminalId

  return (
    <section
      className={`terminal-panel${props.session.minimized ? ' minimized' : ''}${props.session.maximized ? ' maximized' : ''}`}
      aria-label={t('terminalTitle')}
      style={!props.session.minimized && !props.session.maximized ? { height } : undefined}
    >
      {!props.session.minimized && !props.session.maximized && (
        <div
          className="terminal-resize-handle"
          role="separator"
          aria-orientation="horizontal"
          aria-label={t('terminalResize')}
          onPointerDown={startResize}
        />
      )}
      <div className="terminal-header">
        <div className="terminal-heading">
          <span className="badge agent-badge">
            <AgentIcon agent={props.session.agent} size={13} />
            {AGENTS[props.session.agent].short}
          </span>
          <strong title={props.session.title}>{props.session.title}</strong>
          <span className={`terminal-status ${props.session.status}`}>{t(statusKey)}</span>
          <span className="terminal-cwd" title={props.session.spec.cwd}>
            {props.session.spec.cwd}
          </span>
        </div>
        <div className="terminal-actions">
          {props.session.status === 'running' && (
            <button type="button" className="terminal-action" onClick={onStop}>
              {t('terminalStop')}
            </button>
          )}
          {(props.session.status === 'exited' || props.session.status === 'error') && (
            <button type="button" className="terminal-action" onClick={onRestart}>
              {t('terminalRestart')}
            </button>
          )}
          <button type="button" className="terminal-action" onClick={onCopyCommand}>
            {t('terminalCopyCommand')}
          </button>
          <button type="button" className="terminal-action" onClick={onOpenExternal}>
            {t('terminalOpenExternal')}
          </button>
          <button type="button" className="terminal-action" onClick={onMinimize}>
            {props.session.minimized ? t('terminalRestore') : t('terminalMinimize')}
          </button>
          {!props.session.minimized && (
            <button type="button" className="terminal-action" onClick={onMaximize}>
              {props.session.maximized ? t('terminalRestore') : t('terminalMaximize')}
            </button>
          )}
          <button type="button" className="terminal-action terminal-close" onClick={onClose}>
            {t('terminalClose')}
          </button>
        </div>
      </div>

      {showError ? (
        <div className="terminal-error" role="alert">
          <p>{t('terminalLaunchFailed', { error: props.session.error ?? '' })}</p>
          <div className="terminal-error-actions">
            <button type="button" className="btn primary" onClick={onOpenExternal}>
              {t('terminalOpenExternal')}
            </button>
            <button type="button" className="btn" onClick={onCopyCommand}>
              {t('terminalCopyCommand')}
            </button>
          </div>
        </div>
      ) : (
        <div className={`terminal-body${props.session.minimized ? ' terminal-hidden' : ''}`}>
          <div ref={containerRef} className="terminal-xterm" />
          {!terminalId && <p className="terminal-starting">{t('terminalStarting')}</p>}
        </div>
      )}
    </section>
  )
}
