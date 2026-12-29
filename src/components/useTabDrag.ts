import { useRef, useState, type PointerEvent } from 'react'
import { dropZone, type DropZone } from '../lib/workspace'

export type Destination =
  | { kind: 'tab'; key: string; after: boolean }
  | { kind: 'pane'; key: string; zone: DropZone }
  | { kind: 'empty' }
type Preview = { source: string; x: number; y: number; to: Destination | null }

function hit(x: number, y: number): Destination | null {
  const el = document.elementFromPoint(x, y)
  const tab = el?.closest<HTMLElement>('.ws-tab')
  if (tab?.dataset.key) {
    const rect = tab.getBoundingClientRect()
    return { kind: 'tab', key: tab.dataset.key, after: x > rect.left + rect.width / 2 }
  }
  const pane = el?.closest<HTMLElement>('.ws-pane')
  if (pane?.dataset.key) {
    const rect = pane.getBoundingClientRect()
    return {
      kind: 'pane',
      key: pane.dataset.key,
      zone: dropZone((x - rect.left) / rect.width, (y - rect.top) / rect.height),
    }
  }
  return el?.closest('.ws-empty') ? { kind: 'empty' } : null
}

// Pointer capture keeps this independent of the host window's native file-drop handling.
export function useTabDrag(drop: (source: string, to: Destination) => void) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const start = useRef<{ id: number; x: number; y: number; source: string; dragging: boolean } | null>(null)
  const suppressClick = useRef(false)
  function cancel() {
    start.current = null
    setPreview(null)
  }
  function bind(source: string, select: () => void) {
    return {
      onPointerDown(e: PointerEvent<HTMLButtonElement>) {
        if (e.button !== 0 || !e.isPrimary) return
        suppressClick.current = false
        start.current = { id: e.pointerId, x: e.clientX, y: e.clientY, source, dragging: false }
        e.currentTarget.setPointerCapture(e.pointerId)
      },
      onPointerMove(e: PointerEvent<HTMLButtonElement>) {
        const origin = start.current
        if (!origin || origin.id !== e.pointerId) return
        const x = e.clientX,
          y = e.clientY
        if (!origin.dragging && Math.hypot(x - origin.x, y - origin.y) < 5) return
        origin.dragging = true
        suppressClick.current = true
        const strip = e.currentTarget.closest('.ws-tabs')
        if (strip) {
          const rect = strip.getBoundingClientRect()
          if (y >= rect.top && y < rect.bottom)
            strip.scrollLeft += x < rect.left + 22 ? -18 : x > rect.right - 22 ? 18 : 0
        }
        setPreview({ source, x, y, to: hit(x, y) })
      },
      onPointerUp(e: PointerEvent<HTMLButtonElement>) {
        const origin = start.current
        if (!origin || origin.id !== e.pointerId) return
        cancel()
        if (!origin.dragging) return
        const dest = hit(e.clientX, e.clientY)
        if (dest) drop(origin.source, dest)
      },
      onPointerCancel: cancel,
      onLostPointerCapture: cancel,
      onClick(e: React.MouseEvent) {
        if (!suppressClick.current || e.detail === 0) select()
        suppressClick.current = false
      },
    }
  }
  return { preview, bind, cancel }
}
