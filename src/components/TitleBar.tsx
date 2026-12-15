import { useEffect, useState } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { TFunc } from '../lib/i18n'

/**
 * Frameless Windows title bar. `data-tauri-drag-region` enables dragging,
 * double-click maximize and Windows 11 snap layouts; the control buttons sit
 * outside those regions. Closing the window routes through the backend's
 * CloseRequested handler, which hides to the tray.
 */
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
    const unlisten = win.onResized(() => void sync())
    return () => {
      active = false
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

  const maximizeLabel = maximized ? t('windowRestore') : t('windowMaximize')

  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="titlebar-brand" data-tauri-drag-region>
        <img className="titlebar-logo" src="/logo.png" alt="" width={18} height={18} data-tauri-drag-region />
        <span data-tauri-drag-region>Agent Archive</span>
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
