// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MessageImages } from './MessageImages'
import { createT } from '../lib/i18n'
import type { MessageImage } from '../lib/types'

const t = createT('en')
const DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgQIAH8k5WQAAAABJRU5ErkJggg=='
const embedded = (id = 'm-image-0', alt?: string): MessageImage => ({
  id,
  status: 'embedded',
  mime: 'image/png',
  dataUrl: DATA_URL,
  byteLength: 68,
  alt,
})

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.setAttribute('open', '')
    },
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.removeAttribute('open')
      this.dispatchEvent(new Event('close'))
    },
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('MessageImages', () => {
  it('renders embedded images from validated data URLs', () => {
    render(<MessageImages images={[embedded('a', 'screenshot.png')]} t={t} />)
    const img = screen.getByRole('img', { name: 'screenshot.png' })
    expect(img.getAttribute('src')).toBe(DATA_URL)
    expect(img.getAttribute('loading')).toBe('lazy')
    expect(screen.getByRole('button', { name: 'Enlarge image: screenshot.png' })).toBeTruthy()
  })

  it('renders placeholders without any img element', () => {
    const images: MessageImage[] = [
      { id: 'r', status: 'remote', alt: 'remote.png' },
      { id: 'l', status: 'local', alt: 'local.png' },
      { id: 'u', status: 'unsupported' },
      { id: 't', status: 'too-large' },
      { id: 'm', status: 'limit' },
    ]
    const { container } = render(<MessageImages images={images} t={t} />)
    expect(container.querySelectorAll('img')).toHaveLength(0)
    expect(screen.getByText('Remote image, not loaded')).toBeTruthy()
    expect(screen.getByText('Local image, not loaded')).toBeTruthy()
    expect(screen.getByText('Unsupported image format')).toBeTruthy()
    expect(screen.getByText('Image too large to display')).toBeTruthy()
    expect(screen.getByText('Image limit reached')).toBeTruthy()
  })

  it('replaces a broken embedded image with a load-failed placeholder', () => {
    const { container } = render(<MessageImages images={[embedded()]} t={t} />)
    const img = container.querySelector('img')!
    fireEvent.error(img)
    expect(container.querySelectorAll('img')).toHaveLength(0)
    expect(screen.getByText('Could not display image')).toBeTruthy()
  })

  it('opens the viewer dialog, closes it on button click and restores focus', async () => {
    render(<MessageImages images={[embedded('a', 'shot.png')]} t={t} />)
    const thumb = screen.getByRole('button', { name: 'Enlarge image: shot.png' })
    fireEvent.click(thumb)
    const dialog = await screen.findByRole('dialog', { name: 'Image preview' })
    expect(dialog.hasAttribute('open')).toBe(true)
    expect(screen.getAllByRole('img', { name: 'shot.png' })).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Close image preview' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(thumb)
  })

  it('closes the viewer when the backdrop is clicked', async () => {
    render(<MessageImages images={[embedded()]} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: 'Enlarge image: Image 1' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(dialog)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
