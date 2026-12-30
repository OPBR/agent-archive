import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { TFunc } from '../lib/i18n'
import './context-menu.css'

type TextField = HTMLInputElement | HTMLTextAreaElement

type MenuState = {
  x: number
  y: number
  field: TextField | null
  content: HTMLElement | null
  readOnly: boolean
  text: string
  start: number | null
  end: number | null
  range: Range | null
}

const NON_TEXT_INPUTS = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
])

function asTextField(element: Element | null): TextField | null {
  if (element instanceof HTMLTextAreaElement) return element
  if (element instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(element.type)) return element
  return null
}

function selectionRange(root: HTMLElement | null): Range | null {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (root && !root.contains(range.commonAncestorContainer)) return null
  return range.cloneRange()
}

function restoreRange(range: Range | null, root: HTMLElement | null) {
  if (!range || !root) return
  root.focus()
  const selection = window.getSelection()
  if (!selection) return
  selection.removeAllRanges()
  selection.addRange(range)
}

function setFieldValue(field: TextField, value: string) {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (setter) setter.call(field, value)
  else field.value = value
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

function insertIntoField(field: TextField, start: number, end: number, text: string) {
  field.focus()
  try {
    field.setSelectionRange(start, end)
  } catch {
    /* Some input types do not support selection ranges. */
  }
  let inserted = false
  try {
    inserted = document.execCommand('insertText', false, text)
  } catch {
    inserted = false
  }
  if (inserted) return
  setFieldValue(field, field.value.slice(0, start) + text + field.value.slice(end))
  try {
    field.setSelectionRange(start + text.length, start + text.length)
  } catch {
    /* ignore */
  }
}

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch {
      /* Fall back to execCommand when the clipboard API is unavailable. */
    }
  }
  const area = document.createElement('textarea')
  area.value = text
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.append(area)
  area.select()
  try {
    document.execCommand('copy')
  } catch {
    /* ignore */
  }
  area.remove()
}

function cutSelection(menu: MenuState) {
  if (menu.text) void copyText(menu.text)
  if (menu.field) {
    if (menu.start === null || menu.end === null) return
    const { field, start, end } = menu
    field.focus()
    try {
      field.setSelectionRange(start, end)
    } catch {
      /* ignore */
    }
    let cut = false
    try {
      cut = document.execCommand('cut')
    } catch {
      cut = false
    }
    if (cut) return
    setFieldValue(field, field.value.slice(0, start) + field.value.slice(end))
    try {
      field.setSelectionRange(start, start)
    } catch {
      /* ignore */
    }
    return
  }
  if (!menu.content) return
  restoreRange(menu.range, menu.content)
  let cut = false
  try {
    cut = document.execCommand('cut')
  } catch {
    cut = false
  }
  if (cut) return
  if (menu.range) {
    menu.range.deleteContents()
    menu.content.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }))
  }
}

async function pasteText(menu: MenuState) {
  if (!menu.readOnly && navigator.clipboard?.readText) {
    let text = ''
    try {
      text = await navigator.clipboard.readText()
    } catch {
      return
    }
    if (!text) return
    if (menu.field) {
      const start = menu.start ?? menu.field.value.length
      const end = menu.end ?? start
      insertIntoField(menu.field, start, end, text)
      return
    }
    if (menu.content) {
      restoreRange(menu.range, menu.content)
      let inserted = false
      try {
        inserted = document.execCommand('insertText', false, text)
      } catch {
        inserted = false
      }
      if (!inserted) {
        menu.content.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }))
      }
    }
  }
}

function selectAll(menu: MenuState) {
  if (menu.field) {
    menu.field.focus()
    menu.field.select()
    return
  }
  if (!menu.content) return
  menu.content.focus()
  const range = document.createRange()
  range.selectNodeContents(menu.content)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

export function ContextMenu({ t }: { t: TFunc }) {
  const [menu, setMenu] = useState<MenuState | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      event.preventDefault()
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('.xterm')) {
        setMenu(null)
        return
      }
      const field = asTextField(target?.closest('input, textarea') ?? null)
      const editable = field ? null : target?.closest('[contenteditable]')
      const content = editable instanceof HTMLElement && editable.isContentEditable ? editable : null

      let text = ''
      let start: number | null = null
      let end: number | null = null
      let range: Range | null = null
      if (field) {
        start = typeof field.selectionStart === 'number' ? field.selectionStart : null
        end = typeof field.selectionEnd === 'number' ? field.selectionEnd : null
        if (start !== null && end !== null && end > start) text = field.value.slice(start, end)
      } else {
        range = selectionRange(content)
        text = window.getSelection()?.toString() ?? ''
      }

      const readOnly = field ? field.readOnly || field.disabled : false
      if (!field && !content && !text) {
        setMenu(null)
        return
      }
      setMenu({ x: event.clientX, y: event.clientY, field, content, readOnly, text, start, end, range })
    }
    document.addEventListener('contextmenu', onContextMenu)
    return () => document.removeEventListener('contextmenu', onContextMenu)
  }, [])

  useEffect(() => {
    if (!menu) return
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return
      setMenu(null)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setMenu(null)
    }
    const close = () => setMenu(null)
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('blur', close)
    window.addEventListener('resize', close)
    document.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', close)
      document.removeEventListener('scroll', close, true)
    }
  }, [menu])

  useLayoutEffect(() => {
    if (!menu || !menuRef.current) return
    const rect = menuRef.current.getBoundingClientRect()
    const x = Math.max(8, Math.min(menu.x, window.innerWidth - rect.width - 8))
    const y = Math.max(8, Math.min(menu.y, window.innerHeight - rect.height - 8))
    menuRef.current.style.left = `${x}px`
    menuRef.current.style.top = `${y}px`
  }, [menu])

  if (!menu) return null
  const editable = menu.field || menu.content
  const canEdit = Boolean(editable) && !menu.readOnly
  const hasText = menu.text.length > 0
  const canPaste = Boolean(editable) && !menu.readOnly && typeof navigator.clipboard?.readText === 'function'
  const items = editable
    ? [
        { key: 'cut', label: t('ctxCut'), disabled: !canEdit || !hasText, run: () => cutSelection(menu) },
        { key: 'copy', label: t('ctxCopy'), disabled: !hasText, run: () => void copyText(menu.text) },
        { key: 'paste', label: t('ctxPaste'), disabled: !canPaste, run: () => void pasteText(menu) },
        { key: 'selectAll', label: t('ctxSelectAll'), disabled: false, run: () => selectAll(menu) },
      ]
    : [{ key: 'copy', label: t('ctxCopy'), disabled: !hasText, run: () => void copyText(menu.text) }]

  return createPortal(
    <div
      ref={menuRef}
      className="ctx-menu"
      role="menu"
      style={{ left: menu.x, top: menu.y }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          role="menuitem"
          disabled={item.disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setMenu(null)
            item.run()
          }}
        >
          {item.label}
        </button>
      ))}
    </div>,
    document.body,
  )
}
