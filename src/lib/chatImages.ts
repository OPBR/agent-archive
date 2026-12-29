import { MAX_IMAGE_BYTES, MAX_IMAGES_PER_MESSAGE, MediaCollector } from './parsers/media'
import type { MessageImage } from './types'

export type ChatImage = Extract<MessageImage, { status: 'embedded' }> & { marker: string; number: number }
export const IMAGE_TYPES = 'image/png,image/jpeg,image/webp,image/gif'
// Leave room for base64 expansion, prompt text and JSON in the 16 MiB stdio frame.
const MAX_TOTAL = 8 * 1024 * 1024

export function pastedImages(data: DataTransfer) {
  const files = Array.from(data.files ?? []).filter((f) => f.type.startsWith('image/'))
  if (files.length) return files
  return Array.from(data.items ?? [])
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter((file): file is File => !!file)
}

function dataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => resolve(String(reader.result)))
    for (const event of ['error', 'abort']) reader.addEventListener(event, () => reject(new Error('read')))
    reader.readAsDataURL(file)
  })
}

export async function readImages(files: File[], existing: ChatImage[], batch: number) {
  const size = existing.reduce((n, f) => n + f.byteLength, 0) + files.reduce((n, f) => n + f.size, 0)
  if (
    size > MAX_TOTAL ||
    files.length + existing.length > MAX_IMAGES_PER_MESSAGE ||
    files.some((f) => !f.size || f.size > MAX_IMAGE_BYTES || !IMAGE_TYPES.split(',').includes(f.type))
  )
    throw new Error('limit')
  const collector = new MediaCollector('embedded')
  return Promise.all(
    files.map(async (file, i) => {
      const { images } = collector.collectContent(
        { type: 'image', url: await dataUrl(file) },
        'draft-' + batch + '-' + i,
      )
      if (images[0]?.status !== 'embedded') throw new Error('format')
      return images[0]
    }),
  )
}

// Only resolve markers backed by this draft. Each attachment is sent at most once.
export function promptParts(text: string, images: ChatImage[]) {
  const parts: (string | ChatImage)[] = []
  let offset = 0
  const positions = images.map((image) => ({ image, index: text.indexOf(image.marker) }))
  for (const { image, index } of positions.toSorted((a, b) => a.index - b.index)) {
    if (index < offset) continue
    if (index > offset) parts.push(text.slice(offset, index))
    parts.push(image)
    offset = index + image.marker.length
  }
  if (offset < text.length) parts.push(text.slice(offset))
  return parts
}

// Treat a marker as one unit when replacing a selection or deleting a character.
export function imageRange(text: string, images: ChatImage[], start: number, end: number) {
  for (const { marker } of images) {
    const left = text.indexOf(marker)
    const right = left + marker.length
    if (left < 0 || start >= right || end <= left) continue
    if (start === end) return { start: right, end: right }
    start = Math.min(start, left)
    end = Math.max(end, right)
  }
  return { start, end }
}
