// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import type { Terminal } from '@xterm/xterm'
import { attachImeAnchor } from './imeAnchor'

interface Cell {
  inverse: boolean
  isInverse(): boolean
}

function cell(inverse: boolean): Cell {
  return { inverse, isInverse: () => inverse }
}

function makeTerminal(caret: { col: number; row: number }) {
  const screen = document.createElement('div')
  screen.className = 'xterm-screen'
  const textarea = document.createElement('textarea')
  textarea.className = 'xterm-helper-textarea'
  const compositionView = document.createElement('div')
  compositionView.className = 'composition-view'
  screen.append(textarea, compositionView)
  const root = document.createElement('div')
  root.className = 'xterm'
  root.append(screen)
  document.body.append(root)
  screen.getBoundingClientRect = () =>
    ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 800,
      bottom: 240,
      width: 800,
      height: 240,
      toJSON: () => ({}),
    }) as DOMRect

  const rows = 24
  const cols = 80
  let renderCallback: (() => void) | null = null
  const terminal = {
    element: root,
    cols,
    rows,
    buffer: {
      active: {
        viewportY: 0,
        getLine: (y: number) => {
          if (y < 0 || y >= rows) return undefined
          return {
            length: cols,
            getCell: (x: number) => cell(y === caret.row && x === caret.col),
          }
        },
      },
    },
    onRender: (callback: () => void) => {
      renderCallback = callback
      return {
        dispose() {
          renderCallback = null
        },
      }
    },
  }
  return {
    terminal: terminal as unknown as Terminal,
    root,
    textarea,
    compositionView,
    triggerRender: () => renderCallback?.(),
  }
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('attachImeAnchor', () => {
  it('pins IME elements to the visible inverse-video caret while composing', () => {
    const caret = { col: 5, row: 2 }
    const { terminal, textarea, compositionView, triggerRender } = makeTerminal(caret)
    const handle = attachImeAnchor(terminal)

    textarea.dispatchEvent(new Event('compositionstart'))
    expect(textarea.style.left).toBe('50px')
    expect(textarea.style.top).toBe('20px')
    expect(textarea.style.getPropertyPriority('left')).toBe('important')
    expect(compositionView.style.left).toBe('50px')
    expect(compositionView.style.top).toBe('20px')
    expect(compositionView.style.maxWidth).toBe('750px')
    expect(compositionView.style.overflow).toBe('hidden')

    caret.col = 7
    caret.row = 3
    triggerRender()
    expect(textarea.style.left).toBe('70px')
    expect(textarea.style.top).toBe('30px')
    expect(compositionView.style.left).toBe('70px')
    expect(compositionView.style.top).toBe('30px')

    textarea.dispatchEvent(new Event('compositionend'))
    expect(textarea.style.left).toBe('')
    expect(textarea.style.top).toBe('')
    expect(compositionView.style.left).toBe('')
    expect(compositionView.style.maxWidth).toBe('')
    expect(compositionView.style.overflow).toBe('')
    handle.detach()
  })

  it('falls back to xterm positioning when no inverse caret exists', () => {
    const { terminal, textarea, compositionView } = makeTerminal({ col: -1, row: -1 })
    const handle = attachImeAnchor(terminal)
    textarea.style.left = '12px'
    textarea.dispatchEvent(new Event('compositionstart'))
    expect(textarea.style.left).toBe('12px')
    expect(compositionView.style.left).toBe('')
    handle.detach()
  })
})
