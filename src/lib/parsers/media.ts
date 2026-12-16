import type { ImageMime, ImagePlaceholderStatus, MessageImage, ParseMediaMode } from '../types'

/** Decoded byte limits. Base64 payloads are checked before validation or copying. */
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024
export const MAX_IMAGES_PER_MESSAGE = 8
export const MAX_SESSION_IMAGE_BYTES = 16 * 1024 * 1024

const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/

const MIME_ALIASES: Record<string, ImageMime> = {
  'image/png': 'image/png',
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/gif': 'image/gif',
  'image/webp': 'image/webp',
}

type RawImage =
  | { kind: 'embedded'; mime?: unknown; data: unknown; alt?: unknown }
  | { kind: 'url'; value: string; alt?: unknown }
  | { kind: 'placeholder'; status: ImagePlaceholderStatus; alt?: unknown }

type PreparedImage =
  | { ok: true; mime: ImageMime; payload: string; byteLength: number }
  | { ok: false; status: ImagePlaceholderStatus }

export interface ExtractedImages {
  /** Image blocks encountered, independent of media mode. */
  found: number
  /** Populated only in embedded mode; placeholders included, payloads never in none mode. */
  images: MessageImage[]
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function cleanAlt(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const name = value.split(/[\\/]/).pop() ?? ''
  const clean = name.replace(/\p{Cc}/gu, '').trim()
  return clean ? clean.slice(0, 120) : undefined
}

function normalizeMime(value: unknown): ImageMime | null {
  if (typeof value !== 'string') return null
  return MIME_ALIASES[value.trim().toLowerCase()] ?? null
}

function startsWithBytes(bytes: Uint8Array, expected: number[]): boolean {
  if (bytes.length < expected.length) return false
  return expected.every((byte, index) => bytes[index] === byte)
}

function matchesMime(bytes: Uint8Array, mime: ImageMime): boolean {
  switch (mime) {
    case 'image/png':
      return startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    case 'image/jpeg':
      return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    case 'image/gif':
      return (
        startsWithBytes(bytes, [0x47, 0x49, 0x46, 0x38]) &&
        bytes.length >= 6 &&
        (bytes[4] === 0x37 || bytes[4] === 0x39) &&
        bytes[5] === 0x61
      )
    case 'image/webp':
      return (
        startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) &&
        bytes.length >= 12 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
      )
  }
}

function prepareBase64(mimeValue: unknown, payload: string): PreparedImage {
  const mime = normalizeMime(mimeValue)
  if (!mime) return { ok: false, status: 'unsupported' }
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0
  const estimatedBytes = Math.floor((payload.length * 3) / 4) - Math.max(0, padding)
  if (estimatedBytes > MAX_IMAGE_BYTES) return { ok: false, status: 'too-large' }
  if (payload.length === 0 || payload.length % 4 !== 0 || !BASE64_RE.test(payload)) {
    return { ok: false, status: 'unsupported' }
  }
  let bytes: Uint8Array
  try {
    const sample = atob(payload.length > 32 ? payload.slice(0, 32) : payload)
    bytes = new Uint8Array(sample.length)
    for (let i = 0; i < sample.length; i++) bytes[i] = sample.charCodeAt(i)
  } catch {
    return { ok: false, status: 'unsupported' }
  }
  if (!matchesMime(bytes, mime)) return { ok: false, status: 'unsupported' }
  const byteLength = Math.floor((payload.length * 3) / 4) - padding
  return { ok: true, mime, payload, byteLength }
}

function prepareUrl(value: string): PreparedImage {
  if (value.startsWith('data:')) {
    const comma = value.indexOf(',')
    if (comma < 5) return { ok: false, status: 'unsupported' }
    const header = value.slice(5, comma).toLowerCase()
    const parts = header.split(';').map((part) => part.trim())
    if (!parts.includes('base64')) return { ok: false, status: 'unsupported' }
    const payload = value.slice(comma + 1)
    return prepareBase64(parts[0], payload)
  }
  if (/^https?:\/\//i.test(value)) return { ok: false, status: 'remote' }
  if (value.startsWith('file:') || value.startsWith('/') || value.startsWith('~/') || /^[A-Za-z]:[\\/]/.test(value)) {
    return { ok: false, status: 'local' }
  }
  return { ok: false, status: 'unsupported' }
}

function prepareCandidate(raw: RawImage): PreparedImage {
  if (raw.kind === 'placeholder') return { ok: false, status: raw.status }
  if (raw.kind === 'url') return prepareUrl(raw.value)
  if (typeof raw.data !== 'string') return { ok: false, status: 'unsupported' }
  if (raw.data.startsWith('data:')) return prepareUrl(raw.data)
  return prepareBase64(raw.mime, raw.data)
}

/**
 * Recognise only explicit image containers from known agent formats. Never
 * recursively scans arbitrary JSON for base64-looking strings. Returns a
 * candidate even when the source is unsupported so image-only messages survive.
 */
function imageCandidateFromBlock(block: unknown): RawImage | null {
  const b = record(block)
  if (!b) return null
  const alt = b.alt ?? b.filename ?? b.fileName ?? b.name
  const type = typeof b.type === 'string' ? b.type.toLowerCase() : ''

  const inline = record(b.inlineData) ?? record(b.inline_data)
  if (inline) {
    return { kind: 'embedded', mime: inline.mimeType ?? inline.mime_type, data: inline.data, alt }
  }
  const fileData = record(b.fileData) ?? record(b.file_data)
  if (fileData) {
    const uri = fileData.fileUri ?? fileData.file_uri ?? fileData.uri
    if (typeof uri === 'string') return { kind: 'url', value: uri, alt }
    return { kind: 'placeholder', status: 'unsupported', alt }
  }

  if (type === 'image') {
    const source = record(b.source)
    if (source) {
      if (typeof source.data === 'string') {
        return { kind: 'embedded', mime: source.media_type ?? source.mime_type ?? b.mime_type, data: source.data, alt }
      }
      if (typeof source.url === 'string') return { kind: 'url', value: source.url, alt }
      return { kind: 'placeholder', status: 'unsupported', alt }
    }
    if (typeof b.url === 'string') return { kind: 'url', value: b.url, alt }
    if (typeof b.data === 'string') {
      return { kind: 'embedded', mime: b.mime ?? b.media_type ?? b.mimeType ?? b.mime_type, data: b.data, alt }
    }
    if (typeof b.path === 'string' || typeof b.filePath === 'string') {
      return { kind: 'placeholder', status: 'local', alt }
    }
    return { kind: 'placeholder', status: 'unsupported', alt }
  }

  if (type === 'input_image' || type === 'image_url' || type === 'output_image') {
    const direct =
      typeof b.image_url === 'string' ? b.image_url : typeof b.imageUrl === 'string' ? b.imageUrl : undefined
    const nested = record(b.image_url) ?? record(b.imageUrl)
    const url = direct ?? (nested && typeof nested.url === 'string' ? nested.url : undefined)
    if (url) return { kind: 'url', value: url, alt }
    if (typeof b.data === 'string') {
      return { kind: 'embedded', mime: b.mime ?? b.mime_type ?? b.mimeType, data: b.data, alt }
    }
    if (typeof b.path === 'string' || typeof b.filePath === 'string') {
      return { kind: 'placeholder', status: 'local', alt }
    }
    return { kind: 'placeholder', status: 'unsupported', alt }
  }

  if (type === 'file') {
    const mime = b.mime ?? b.mimeType ?? b.mime_type ?? b.media_type
    const url = typeof b.url === 'string' ? b.url : undefined
    const dataImage = url?.startsWith('data:image/') ?? false
    const imageMime = typeof mime === 'string' && mime.toLowerCase().startsWith('image/')
    if (!dataImage && !imageMime) return null
    if (url) return { kind: 'url', value: url, alt }
    if (typeof b.data === 'string') return { kind: 'embedded', mime, data: b.data, alt }
    if (typeof b.path === 'string' || typeof b.filePath === 'string') {
      return { kind: 'placeholder', status: 'local', alt }
    }
    return { kind: 'placeholder', status: 'unsupported', alt }
  }

  const mime = b.mime ?? b.mimeType ?? b.mime_type ?? b.media_type
  if (typeof mime === 'string' && mime.toLowerCase().startsWith('image/')) {
    if (typeof b.data === 'string') return { kind: 'embedded', mime, data: b.data, alt }
    if (typeof b.url === 'string') return { kind: 'url', value: b.url, alt }
    if (typeof b.path === 'string' || typeof b.filePath === 'string') {
      return { kind: 'placeholder', status: 'local', alt }
    }
    return { kind: 'placeholder', status: 'unsupported', alt }
  }
  return null
}

/**
 * Per-session image collector. In `none` mode it only detects image blocks so
 * scans keep identical message ids/counts without retaining or validating data.
 */
export class MediaCollector {
  private usedBytes = 0

  constructor(private readonly mode: ParseMediaMode = 'none') {}

  collectContent(content: unknown, ownerId: string): ExtractedImages {
    const blocks = Array.isArray(content) ? content : content && typeof content === 'object' ? [content] : []
    let found = 0
    const images: MessageImage[] = []
    for (let index = 0; index < blocks.length; index++) {
      const raw = imageCandidateFromBlock(blocks[index])
      if (!raw) continue
      found++
      if (this.mode === 'none') continue
      const id = `${ownerId}-image-${index}`
      const alt = cleanAlt(raw.alt)
      const withAlt = alt ? { alt } : {}
      if (found > MAX_IMAGES_PER_MESSAGE) {
        images.push({ id, status: 'limit', ...withAlt })
        continue
      }
      const prepared = prepareCandidate(raw)
      if (!prepared.ok) {
        images.push({ id, status: prepared.status, ...withAlt })
        continue
      }
      if (this.usedBytes + prepared.byteLength > MAX_SESSION_IMAGE_BYTES) {
        images.push({ id, status: 'limit', ...withAlt })
        continue
      }
      this.usedBytes += prepared.byteLength
      images.push({
        id,
        status: 'embedded',
        mime: prepared.mime,
        dataUrl: `data:${prepared.mime};base64,${prepared.payload}`,
        byteLength: prepared.byteLength,
        ...withAlt,
      })
    }
    return { images, found }
  }
}

/** Attach images to a message only when the collector produced entries. */
export function imagesField(images: MessageImage[]): { images?: MessageImage[] } {
  return images.length ? { images } : {}
}
