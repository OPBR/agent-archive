import { normalizePrefix } from './mirror-release.mjs'

const SEMVER_TAG_RE = /^v(\d+)\.(\d+)\.(\d+)$/

function decodeXml(value) {
  return String(value).replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (match, entity) => {
    switch (entity) {
      case 'amp':
        return '&'
      case 'lt':
        return '<'
      case 'gt':
        return '>'
      case 'quot':
        return '"'
      case 'apos':
        return "'"
      default: {
        const code = entity.startsWith('#x')
          ? Number.parseInt(entity.slice(2), 16)
          : Number.parseInt(entity.slice(1), 10)
        return Number.isFinite(code) ? String.fromCodePoint(code) : match
      }
    }
  })
}

/**
 * Parse one S3/R2 ListObjectsV2 XML page. Only the fields needed for pruning
 * (key, size and continuation token) are extracted.
 */
export function parseListObjectsXml(xml) {
  const text = String(xml || '')
  const objects = []
  const contentsRe = /<Contents>([\s\S]*?)<\/Contents>/g
  let match
  while ((match = contentsRe.exec(text)) !== null) {
    const block = match[1]
    const keyMatch = /<Key>([\s\S]*?)<\/Key>/.exec(block)
    if (!keyMatch) throw new Error('ListObjectsV2 entry has no Key')
    const sizeMatch = /<Size>([\s\S]*?)<\/Size>/.exec(block)
    const size = sizeMatch ? Number(sizeMatch[1]) : 0
    if (!Number.isFinite(size) || size < 0) {
      throw new Error(`ListObjectsV2 entry has invalid Size: ${JSON.stringify(sizeMatch?.[1])}`)
    }
    objects.push({ key: decodeXml(keyMatch[1]), size })
  }
  const truncatedMatch = /<IsTruncated>([\s\S]*?)<\/IsTruncated>/.exec(text)
  const truncated = truncatedMatch ? decodeXml(truncatedMatch[1]).trim().toLowerCase() === 'true' : false
  const tokenMatch = /<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(text)
  const nextToken = truncated ? (tokenMatch ? decodeXml(tokenMatch[1]) : null) : null
  if (truncated && !nextToken) throw new Error('ListObjectsV2 response is truncated but has no continuation token')
  return { objects, nextToken }
}

export function isPrunableTag(tag) {
  return SEMVER_TAG_RE.test(String(tag || ''))
}

function semverParts(tag) {
  const match = SEMVER_TAG_RE.exec(String(tag || ''))
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

export function compareSemverTagsDesc(a, b) {
  const left = semverParts(a) || [0, 0, 0]
  const right = semverParts(b) || [0, 0, 0]
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return right[i] - left[i]
  }
  return String(a).localeCompare(String(b))
}

/**
 * Return { tag, name } when key is `<prefix>/releases/<tag>/<asset>`, else null.
 */
export function parseReleaseObjectKey(key, prefix = 'agent-archive') {
  const base = normalizePrefix(prefix)
  const root = `${base}/releases/`
  const value = String(key || '')
  if (!value.startsWith(root)) return null
  const rest = value.slice(root.length)
  const slash = rest.indexOf('/')
  if (slash <= 0 || slash === rest.length - 1) return null
  return { tag: rest.slice(0, slash), name: rest.slice(slash + 1) }
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(2)} GiB`
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(1)} MiB`
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KiB`
  return `${value} B`
}

/**
 * Build a deterministic prune plan for versioned release objects.
 * Always keeps the newest `keep` semver tags and `currentTag` (the version
 * referenced by the live latest.json). Non-semver tags and objects outside
 * `<prefix>/releases/` are never selected for deletion.
 */
export function buildPrunePlan({ objects, prefix = 'agent-archive', keep = 2, currentTag = null }) {
  const base = normalizePrefix(prefix)
  if (!Number.isInteger(keep) || keep < 0) throw new Error('keep must be a non-negative integer')
  const groups = new Map()
  for (const object of objects || []) {
    const parsed = parseReleaseObjectKey(object?.key, base)
    if (!parsed) continue
    if (!groups.has(parsed.tag)) groups.set(parsed.tag, [])
    groups.get(parsed.tag).push({ key: object.key, size: Number(object.size) || 0, tag: parsed.tag })
  }
  const semverTags = [...groups.keys()].filter(isPrunableTag).toSorted(compareSemverTagsDesc)
  const otherTags = [...groups.keys()].filter((tag) => !isPrunableTag(tag)).toSorted()
  const keepSet = new Set(semverTags.slice(0, keep))
  if (currentTag) keepSet.add(currentTag)
  const keptTags = semverTags.filter((tag) => keepSet.has(tag))
  const deleteTags = semverTags.filter((tag) => !keepSet.has(tag))
  const deleteSet = new Set(deleteTags)
  const deleteObjects = []
  for (const [tag, entries] of groups) {
    if (!deleteSet.has(tag)) continue
    deleteObjects.push(...entries)
  }
  deleteObjects.sort((a, b) => a.key.localeCompare(b.key))
  const totalBytes = deleteObjects.reduce((sum, object) => sum + object.size, 0)
  return {
    prefix: base,
    keep,
    currentTag: currentTag || null,
    keptTags,
    protectedOtherTags: otherTags,
    deleteTags,
    objects: deleteObjects,
    totalBytes,
  }
}

export function assertDeletableReleaseObject(key, plan) {
  const parsed = parseReleaseObjectKey(key, plan.prefix)
  if (!parsed) throw new Error(`refusing to delete non-release key: ${key}`)
  if (parsed.tag === plan.currentTag) throw new Error(`refusing to delete current release tag ${parsed.tag}: ${key}`)
  if (!plan.deleteTags.includes(parsed.tag)) throw new Error(`refusing to delete tag outside prune plan: ${key}`)
  if (!isPrunableTag(parsed.tag)) throw new Error(`refusing to delete non-semver tag ${parsed.tag}: ${key}`)
  return parsed
}
