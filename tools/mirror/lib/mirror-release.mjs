export const DEFAULT_BASE_URL = 'https://dl.opbr.xyz'
export const DEFAULT_PREFIX = 'agent-archive'

const ASSET_ID_RE = /\/assets\/(\d+)(?:\?.*)?$/
const SAFE_SEGMENT_RE = /^[A-Za-z0-9._-]+$/

export function normalizeBaseUrl(baseUrl) {
  const value = String(baseUrl || '')
    .trim()
    .replace(/\/+$/, '')
  if (!value) throw new Error('base URL must not be empty')
  return value
}

export function assertSafeSegment(segment, label = 'path segment') {
  const value = String(segment || '')
  if (!value || value === '.' || value === '..' || !SAFE_SEGMENT_RE.test(value)) {
    throw new Error(`unsafe ${label}: ${JSON.stringify(segment)}`)
  }
  return value
}

export function normalizePrefix(prefix = DEFAULT_PREFIX) {
  const value = String(prefix || '')
    .trim()
    .replace(/^\/+|\/+$/g, '')
  if (!value) throw new Error('prefix must not be empty')
  for (const segment of value.split('/')) assertSafeSegment(segment, 'prefix segment')
  return value
}

export function assertSafeAssetName(name) {
  const value = String(name || '')
  if (!value || value === '.' || value === '..' || value.includes('/') || value.includes('\\')) {
    throw new Error(`unsafe asset name: ${JSON.stringify(name)}`)
  }
  return value
}

export function assetIdFromApiUrl(url) {
  if (typeof url !== 'string') return null
  const match = ASSET_ID_RE.exec(url)
  return match ? match[1] : null
}

export function indexAssets(assets) {
  const byId = new Map()
  const byName = new Map()
  for (const asset of assets || []) {
    if (asset?.name) byName.set(asset.name, asset)
    const id = assetIdFromApiUrl(asset?.apiUrl)
    if (id) byId.set(id, asset)
  }
  return { byId, byName }
}

export function objectKey(kind, tag, name, prefix = DEFAULT_PREFIX) {
  const base = normalizePrefix(prefix)
  switch (kind) {
    case 'manifest':
      return `${base}/latest.json`
    case 'release':
      assertSafeSegment(tag, 'tag')
      assertSafeAssetName(name)
      return `${base}/releases/${tag}/${name}`
    case 'alias':
      assertSafeAssetName(name)
      return `${base}/latest/${name}`
    default:
      throw new Error(`unknown object kind: ${kind}`)
  }
}

export function encodeKeyPath(key) {
  return String(key || '')
    .replace(/^\/+/, '')
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/')
}

export function publicUrl(baseUrl, key) {
  return `${normalizeBaseUrl(baseUrl)}/${encodeKeyPath(key)}`
}

export function validateManifest(manifest, tag) {
  if (!manifest || typeof manifest !== 'object') throw new Error('manifest must be an object')
  if (typeof manifest.version !== 'string' || !manifest.version) throw new Error('manifest.version is required')
  const expected = String(tag || '').replace(/^v/, '')
  const actual = manifest.version.replace(/^v/, '')
  if (expected && actual !== expected) {
    throw new Error(`manifest version ${manifest.version} does not match tag ${tag}`)
  }
  if (!manifest.platforms || typeof manifest.platforms !== 'object') {
    throw new Error('manifest.platforms is required')
  }
  const entries = Object.entries(manifest.platforms)
  if (entries.length === 0) throw new Error('manifest.platforms must not be empty')
  for (const [platform, entry] of entries) {
    if (!entry || typeof entry !== 'object') throw new Error(`platform ${platform} is not an object`)
    if (typeof entry.url !== 'string' || !entry.url) throw new Error(`platform ${platform} has no url`)
    if (typeof entry.signature !== 'string' || !entry.signature) {
      throw new Error(`platform ${platform} has no signature`)
    }
  }
  return true
}

export function rewriteManifest(manifest, { idToName, baseUrl, tag, prefix = DEFAULT_PREFIX }) {
  if (!(idToName instanceof Map)) throw new Error('idToName must be a Map')
  const clone = structuredClone(manifest)
  const mirroredPrefix = `${normalizeBaseUrl(baseUrl)}/${normalizePrefix(prefix)}/`
  for (const [platform, entry] of Object.entries(clone.platforms || {})) {
    if (typeof entry?.url !== 'string') throw new Error(`platform ${platform} has no url`)
    if (entry.url.startsWith(mirroredPrefix)) continue
    const id = assetIdFromApiUrl(entry.url)
    if (!id) throw new Error(`cannot rewrite ${platform}: unsupported URL ${entry.url}`)
    const name = idToName.get(id)
    if (!name) throw new Error(`cannot rewrite ${platform}: asset id ${id} not found`)
    entry.url = publicUrl(baseUrl, objectKey('release', tag, name, prefix))
  }
  return clone
}

const ALIASES = [
  { suffix: '_x64-setup.exe', alias: 'windows-x64-setup.exe' },
  { suffix: '_x64_en-US.msi', alias: 'windows-x64.msi' },
  { suffix: '_aarch64.dmg', alias: 'macos-apple-silicon.dmg' },
  { suffix: '_x64.dmg', alias: 'macos-intel.dmg' },
  { suffix: '_amd64.AppImage', alias: 'linux-x64.AppImage' },
  { suffix: '_aarch64.AppImage', alias: 'linux-arm64.AppImage' },
  { suffix: '_amd64.deb', alias: 'linux-x64.deb' },
  { suffix: '_arm64.deb', alias: 'linux-arm64.deb' },
  { suffix: '-1.x86_64.rpm', alias: 'linux-x64.rpm' },
  { suffix: '-1.aarch64.rpm', alias: 'linux-arm64.rpm' },
]

export function selectAliases(assetNames) {
  const names = (assetNames || []).filter((name) => typeof name === 'string' && !name.endsWith('.sig'))
  return ALIASES.map(({ suffix, alias }) => {
    const matches = names.filter((name) => name.endsWith(suffix))
    if (matches.length !== 1) {
      throw new Error(`expected exactly one asset ending with ${suffix}, found ${matches.length}`)
    }
    return { sourceName: matches[0], alias }
  })
}

export function contentTypeFor(name) {
  const lower = String(name || '').toLowerCase()
  if (lower.endsWith('.tar.gz')) return 'application/gzip'
  if (lower.endsWith('.sig')) return 'text/plain; charset=utf-8'
  if (lower.endsWith('.exe')) return 'application/vnd.microsoft.portable-executable'
  if (lower.endsWith('.msi')) return 'application/x-msi'
  if (lower.endsWith('.dmg')) return 'application/x-apple-diskimage'
  if (lower.endsWith('.deb')) return 'application/vnd.debian.binary-package'
  if (lower.endsWith('.rpm')) return 'application/x-rpm'
  if (lower.endsWith('.appimage')) return 'application/octet-stream'
  if (lower.endsWith('.json')) return 'application/json; charset=utf-8'
  return 'application/octet-stream'
}

export function cacheControlFor(kind) {
  switch (kind) {
    case 'manifest':
      return 'no-cache, max-age=60'
    case 'release':
      return 'public, max-age=31536000, immutable'
    case 'alias':
      return 'public, max-age=300'
    case 'health':
      return 'no-store'
    default:
      throw new Error(`unknown cache kind: ${kind}`)
  }
}

export function contentDispositionFor(name) {
  const safe = String(name || '').replace(/["\\\r\n]/g, '_')
  return `attachment; filename="${safe}"`
}
