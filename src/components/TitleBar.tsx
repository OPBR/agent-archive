import { useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { TFunc } from '../lib/i18n'

/**
 * Frameless Windows title bar. Dragging is handled explicitly with
 * `startDragging()` on primary mousedown instead of relying on the injected
 * `data-tauri-drag-region` hit-testing, and double-click toggles maximize.
 * Closing the window routes through the backend's CloseRequested handler,
 * which hides to the tray.
 */
function startDraggingWindow() {
  void getCurrentWindow()
    .startDragging()
    .catch(() => {})
}

function minimizeWindow() {
  void getCurrentWindow()
    .minimize()
    .catch(() => {})
}

function toggleMaximizeWindow() {
  void getCurrentWindow()
    .toggleMaximize()
    .catch(() => {})
}

function closeWindow() {
  void getCurrentWindow()
    .close()
    .catch(() => {})
}

export function TitleBar({ t }: { t: TFunc }) {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const win = getCurrentWindow()
    const sync = async () => {
      try {
        const value = await win.isMaximized()
        if (active) setMaximized(value)
      } catch {
        /* window unavailable */
      }
    }
    void sync()
    const scheduleSync = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = undefined
        void sync()
      }, 100)
    }
    const unlisten = win.onResized(scheduleSync)
    return () => {
      active = false
      if (timer) clearTimeout(timer)
      void (async () => {
        try {
          const off = await unlisten
          off()
        } catch {
          /* listener already gone */
        }
      })()
    }
  }, [])

  const handleMouseDown = (event: ReactMouseEvent<HTMLElement>) => {
    if (event.button !== 0) return
    if ((event.target as HTMLElement).closest('button')) return
    event.preventDefault()
    if (event.detail === 2) {
      toggleMaximizeWindow()
      return
    }
    startDraggingWindow()
  }

  const maximizeLabel = maximized ? t('windowRestore') : t('windowMaximize')

  return (
    <header className="titlebar" onMouseDown={handleMouseDown}>
      <div className="titlebar-brand">
        <img className="titlebar-logo" src="/logo.png" alt="" width={18} height={18} draggable={false} />
        <span>Agent Archive</span>
      </div>
      <div className="titlebar-controls">
        <button
          type="button"
          className="titlebar-btn"
          onClick={minimizeWindow}
          aria-label={t('windowMinimize')}
          title={t('windowMinimize')}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M0 5h10" stroke="currentColor" strokeWidth="1.1" />
          </svg>
        </button>
        <button
          type="button"
          className="titlebar-btn"
          onClick={toggleMaximizeWindow}
          aria-label={maximizeLabel}
          title={maximizeLabel}
        >
          {maximized ? (
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
              <path
                d="M2.5 2.5V0.5h7v7h-2M0.5 2.5h7v7h-7z"
                stroke="currentColor"
                strokeWidth="1.1"
                strokeLinejoin="round"
              />
            </svg>
          ) : (
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
              <rect x="0.55" y="0.55" width="8.9" height="8.9" stroke="currentColor" strokeWidth="1.1" />
            </svg>
          )}
        </button>
        <button
          type="button"
          className="titlebar-btn titlebar-close"
          onClick={closeWindow}
          aria-label={t('windowClose')}
          title={t('windowClose')}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M0.5 0.5l9 9M9.5 0.5l-9 9" stroke="currentColor" strokeWidth="1.1" />
          </svg>
        </button>
      </div>
    </header>
  )
}
