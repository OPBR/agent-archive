// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createT } from '../lib/i18n'
import { ContextMenu } from './ContextMenu'

const t = createT('en')

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'clipboard')
})

function contextMenuOn(element: Element) {
  return fireEvent.contextMenu(element, { clientX: 20, clientY: 30 })
}

describe('ContextMenu', () => {
  it('suppresses the native menu on empty surfaces', () => {
    render(<ContextMenu t={t} />)
    expect(contextMenuOn(document.body)).toBe(false)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('offers Copy for selected text and copies it', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    render(
      <div>
        <ContextMenu t={t} />
        <p>remember this phrase</p>
      </div>,
    )
    const paragraph = screen.getByText('remember this phrase')
    const range = document.createRange()
    range.selectNodeContents(paragraph)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)

    expect(contextMenuOn(paragraph)).toBe(false)
    expect(screen.queryByRole('menuitem', { name: 'Cut' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Paste' })).toBeNull()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy' }))
    expect(writeText).toHaveBeenCalledWith('remember this phrase')
    expect(writeText).toHaveBeenCalledTimes(1)
  })

  it('offers editing actions inside inputs and selects all text', () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
        readText: vi.fn<() => Promise<string>>().mockResolvedValue(''),
      },
    })
    render(
      <div>
        <ContextMenu t={t} />
        <input aria-label="draft" defaultValue="hello world" />
      </div>,
    )
    const field = screen.getByLabelText('draft') as HTMLInputElement
    fireEvent.contextMenu(field)
    const cut = screen.getByRole('menuitem', { name: 'Cut' })
    expect((cut as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('menuitem', { name: 'Copy' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('menuitem', { name: 'Paste' }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Select all' }))
    expect(field.selectionStart).toBe(0)
    expect(field.selectionEnd).toBe(11)
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
