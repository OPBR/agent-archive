import type { Terminal } from '@xterm/xterm'

interface PinnedPosition {
  left: string
  top: string
}

/**
 * Ink-style TUIs (Claude Code, Codex and others) draw their input caret as a
 * single inverse-video cell while leaving xterm's hardware cursor elsewhere.
 * Reposition xterm's IME textarea and composition view onto that visible caret
 * so the OS candidate window follows the input instead of the output area.
 */
export function attachImeAnchor(terminal: Terminal): { detach(): void } {
  const root = terminal.element
  if (!root) return { detach() {} }

  const textarea = root.querySelector<HTMLTextAreaElement>('.xterm-helper-textarea')
  const screen = root.querySelector<HTMLElement>('.xterm-screen')
  const compositionView = root.querySelector<HTMLElement>('.composition-view')
  if (!textarea || !screen || !compositionView) return { detach() {} }

  let composing = false
  let pinned: PinnedPosition | null = null
  let renderDisposable: { dispose(): void } | null = null
  let observerA: MutationObserver | null = null
  let observerB: MutationObserver | null = null

  const findCaret = (): { col: number; row: number } | null => {
    const buffer = terminal.buffer.active
    const rows = terminal.rows
    const start = buffer.viewportY
    for (let y = start + rows - 1; y >= start; y--) {
      const line = buffer.getLine(y)
      if (!line) continue
      for (let x = line.length - 1; x >= 0; x--) {
        const cell = line.getCell(x)
        if (!cell?.isInverse()) continue
        const left = x > 0 ? line.getCell(x - 1) : null
        const right = x + 1 < line.length ? line.getCell(x + 1) : null
        if (left?.isInverse() && right?.isInverse()) continue
        return { col: x, row: y - start }
      }
    }
    return null
  }

  const applyPin = (col: number, row: number) => {
    const rect = screen.getBoundingClientRect()
    const width = rect.width / Math.max(terminal.cols, 1)
    const height = rect.height / Math.max(terminal.rows, 1)
    const left = `${Math.round(col * width)}px`
    const top = `${Math.round(row * height)}px`
    if (pinned?.left === left && pinned.top === top) return
    pinned = { left, top }
    for (const element of [textarea, compositionView]) {
      element.style.setProperty('left', left, 'important')
      element.style.setProperty('top', top, 'important')
    }
    const maxWidth = Math.max(Math.round(terminal.cols * width - col * width), Math.round(width))
    compositionView.style.setProperty('max-width', `${maxWidth}px`)
    compositionView.style.setProperty('overflow', 'hidden')
  }

  const reapply = (element: HTMLElement) => {
    if (!composing || !pinned) return
    if (element.style.left !== pinned.left || element.style.top !== pinned.top) {
      element.style.setProperty('left', pinned.left, 'important')
      element.style.setProperty('top', pinned.top, 'important')
    }
  }

  const release = () => {
    for (const element of [textarea, compositionView]) {
      element.style.removeProperty('left')
      element.style.removeProperty('top')
    }
    compositionView.style.removeProperty('max-width')
    compositionView.style.removeProperty('overflow')
  }

  const recompute = () => {
    if (!composing) return
    const caret = findCaret()
    if (!caret) return
    applyPin(caret.col, caret.row)
  }

  const onCompositionStart = () => {
    composing = true
    pinned = null
    recompute()
    renderDisposable = terminal.onRender(() => recompute())
  }

  const onCompositionEnd = () => {
    composing = false
    pinned = null
    renderDisposable?.dispose()
    renderDisposable = null
    release()
  }

  textarea.addEventListener('compositionstart', onCompositionStart)
  textarea.addEventListener('compositionend', onCompositionEnd)
  if (typeof MutationObserver !== 'undefined') {
    observerA = new MutationObserver(() => reapply(textarea))
    observerB = new MutationObserver(() => reapply(compositionView))
    observerA.observe(textarea, { attributes: true, attributeFilter: ['style'] })
    observerB.observe(compositionView, { attributes: true, attributeFilter: ['style'] })
  }

  return {
    detach() {
      composing = false
      pinned = null
      renderDisposable?.dispose()
      renderDisposable = null
      textarea.removeEventListener('compositionstart', onCompositionStart)
      textarea.removeEventListener('compositionend', onCompositionEnd)
      observerA?.disconnect()
      observerB?.disconnect()
      release()
    },
  }
}
