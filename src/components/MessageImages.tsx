import { useEffect, useRef, useState } from 'react'
import type { DictKey, TFunc } from '../lib/i18n'
import type { MessageImage } from '../lib/types'

function placeholderKey(status: Exclude<MessageImage['status'], 'embedded'>): DictKey {
  switch (status) {
    case 'remote':
      return 'imagePlaceholderRemote'
    case 'local':
      return 'imagePlaceholderLocal'
    case 'unsupported':
      return 'imagePlaceholderUnsupported'
    case 'too-large':
      return 'imagePlaceholderTooLarge'
    case 'limit':
      return 'imagePlaceholderLimit'
  }
}

/**
 * Structured image attachments from a parsed message. Only validated,
 * in-memory data URLs become <img> elements; every other status is an inert
 * text placeholder, so nothing here can read local files or touch the network.
 */
export function MessageImages({ images, t }: { images?: MessageImage[]; t: TFunc }) {
  const [failedIds, setFailedIds] = useState<Set<string>>(() => new Set())
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([])
  const returnFocusRef = useRef<HTMLElement | null>(null)

  const activeImage = activeIndex !== null ? images?.[activeIndex] : undefined
  const activeEmbedded = activeImage?.status === 'embedded' ? activeImage : undefined

  useEffect(() => {
    if (!activeEmbedded) return
    const dialog = dialogRef.current
    if (!dialog) return
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal()
    } else {
      dialog.setAttribute('open', '')
    }
  }, [activeEmbedded])

  if (!images || images.length === 0) return null

  const restoreFocus = () => {
    const target = returnFocusRef.current
    returnFocusRef.current = null
    target?.focus()
  }

  const closeViewer = () => {
    const dialog = dialogRef.current
    if (dialog) {
      if (typeof dialog.close === 'function' && dialog.open) {
        dialog.close()
      } else {
        dialog.removeAttribute('open')
      }
    }
    setActiveIndex(null)
    restoreFocus()
  }

  const openViewer = (index: number, trigger: HTMLButtonElement) => {
    returnFocusRef.current = trigger
    setActiveIndex(index)
  }

  const markFailed = (id: string) => {
    setFailedIds((current) => {
      const next = new Set(current)
      next.add(id)
      return next
    })
    if (activeEmbedded?.id === id) closeViewer()
  }

  const labelFor = (image: MessageImage, index: number) => image.alt || t('imageN', { n: index + 1 })

  return (
    <>
      <div className="msg-images" role="group" aria-label={t('imagesAria')}>
        {images.map((image, index) => {
          const label = labelFor(image, index)
          if (image.status !== 'embedded' || failedIds.has(image.id)) {
            const reason = t(image.status === 'embedded' ? 'imageLoadFailed' : placeholderKey(image.status))
            return (
              <div
                key={image.id}
                className="msg-image-placeholder"
                role="img"
                aria-label={`${label}: ${reason}`}
                data-image-status={image.status === 'embedded' ? 'load-failed' : image.status}
              >
                <span className="msg-image-placeholder-title">{label}</span>
                <span className="msg-image-placeholder-reason">{reason}</span>
              </div>
            )
          }
          return (
            <button
              key={image.id}
              ref={(el) => {
                thumbRefs.current[index] = el
              }}
              type="button"
              className="msg-image-thumb"
              title={label}
              aria-label={`${t('imageEnlarge')}: ${label}`}
              onClick={(e) => openViewer(index, e.currentTarget)}
            >
              <img
                src={image.dataUrl}
                alt={label}
                loading="lazy"
                decoding="async"
                onError={() => markFailed(image.id)}
              />
            </button>
          )
        })}
      </div>
      {activeEmbedded && (
        <dialog
          ref={dialogRef}
          className="image-viewer"
          aria-label={t('imageViewerTitle')}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeViewer()
          }}
          onCancel={(e) => {
            e.preventDefault()
            closeViewer()
          }}
          onClose={() => {
            if (activeIndex !== null) {
              setActiveIndex(null)
              restoreFocus()
            }
          }}
        >
          <div className="image-viewer-inner">
            <button
              type="button"
              className="image-viewer-close"
              onClick={closeViewer}
              aria-label={t('imageCloseAria')}
              title={t('imageCloseAria')}
            >
              ×
            </button>
            <img
              className="image-viewer-img"
              src={activeEmbedded.dataUrl}
              alt={labelFor(activeEmbedded, activeIndex ?? 0)}
            />
          </div>
        </dialog>
      )}
    </>
  )
}
