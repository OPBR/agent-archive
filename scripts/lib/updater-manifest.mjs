import fs from 'node:fs'
import path from 'node:path'

// Platform keys and updater artifact suffixes emitted in latest.json. The
// app's updater reads the plain platform keys; the `-app`, `-appimage`, `-deb`,
// `-rpm`, `-nsis` and `-msi` variants let users pick a specific package.
export const UPDATER_ARTIFACTS = [
  { platforms: ['darwin-aarch64', 'darwin-aarch64-app'], suffix: '_aarch64.app.tar.gz' },
  { platforms: ['darwin-x86_64', 'darwin-x86_64-app'], suffix: '_x64.app.tar.gz' },
  { platforms: ['linux-x86_64', 'linux-x86_64-appimage'], suffix: '_amd64.AppImage' },
  { platforms: ['linux-x86_64-deb'], suffix: '_amd64.deb' },
  { platforms: ['linux-x86_64-rpm'], suffix: '-1.x86_64.rpm' },
  { platforms: ['linux-aarch64', 'linux-aarch64-appimage'], suffix: '_aarch64.AppImage' },
  { platforms: ['linux-aarch64-deb'], suffix: '_arm64.deb' },
  { platforms: ['linux-aarch64-rpm'], suffix: '-1.aarch64.rpm' },
  { platforms: ['windows-x86_64', 'windows-x86_64-nsis'], suffix: '_x64-setup.exe' },
  { platforms: ['windows-x86_64-msi'], suffix: '_x64_en-US.msi' },
]

function findArtifact(assets, suffix) {
  const matches = assets.filter(
    (asset) => typeof asset?.name === 'string' && !asset.name.endsWith('.sig') && asset.name.endsWith(suffix),
  )
  if (matches.length !== 1) {
    throw new Error(`expected exactly one updater artifact ending with ${suffix}, found ${matches.length}`)
  }
  return matches[0]
}

function assetUrl(asset) {
  const url = asset.apiUrl || asset.url
  if (typeof url !== 'string' || !/\/releases\/assets\/\d+(?:\?.*)?$/.test(url)) {
    throw new Error(`asset ${asset.name} has no GitHub API asset URL`)
  }
  return url
}

function releaseNotesFile(rootDir, tag, lang) {
  const file =
    lang === 'zh'
      ? path.join(rootDir, 'docs', 'zh', 'releases', `${tag}.md`)
      : path.join(rootDir, 'docs', 'releases', `${tag}.md`)
  if (!fs.existsSync(file)) {
    throw new Error(`missing ${lang} release notes for ${tag}: ${path.relative(rootDir, file)}`)
  }
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim()
  if (!text) {
    throw new Error(`empty ${lang} release notes for ${tag}: ${path.relative(rootDir, file)}`)
  }
  const heading = `# Agent Archive ${tag}`
  if (!text.startsWith(`${heading}\n`) && text !== heading) {
    throw new Error(`${lang} release notes for ${tag} must start with "${heading}"`)
  }
  return text
}

/**
 * Load the version-specific English and Chinese release notes used as the
 * update dialog content. Every release must have both pages so the manifest
 * never falls back to generic workflow text.
 */
export function readReleaseNotes(tag, rootDir = process.cwd()) {
  if (typeof tag !== 'string' || !/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(tag.trim())) {
    throw new Error(`invalid release tag: ${tag}`)
  }
  const cleanTag = tag.trim()
  return {
    en: releaseNotesFile(rootDir, cleanTag, 'en'),
    zh: releaseNotesFile(rootDir, cleanTag, 'zh'),
  }
}

/**
 * Assemble the Tauri updater manifest once all build jobs have uploaded their
 * artifacts. Building it in one job avoids the concurrent latest.json merge
 * race between parallel tauri-action builds.
 */
export function buildUpdaterManifest({ tag, notes = '', notesI18n, pubDate, assets, signatures }) {
  if (typeof tag !== 'string' || !tag.trim()) throw new Error('tag is required')
  if (!Array.isArray(assets) || assets.length === 0) throw new Error('release assets are required')
  if (!(signatures instanceof Map)) throw new Error('signatures must be a Map')
  if (typeof pubDate !== 'string' || !pubDate) throw new Error('pubDate is required')
  const version = tag.trim().replace(/^v/, '')
  const platforms = {}
  for (const { platforms: keys, suffix } of UPDATER_ARTIFACTS) {
    const asset = findArtifact(assets, suffix)
    const sigName = `${asset.name}.sig`
    const signature = signatures.get(sigName)
    if (typeof signature !== 'string' || !signature.trim()) {
      throw new Error(`missing signature for ${asset.name} (${sigName})`)
    }
    const entry = { signature: signature.trim(), url: assetUrl(asset) }
    for (const key of keys) platforms[key] = { ...entry }
  }
  const manifest = { version, notes, pub_date: pubDate, platforms }
  if (notesI18n !== undefined) {
    const localized = {}
    for (const lang of ['en', 'zh']) {
      const value = notesI18n?.[lang]
      if (typeof value !== 'string' || !value.trim()) {
        throw new Error(`missing ${lang} localized update notes`)
      }
      localized[lang] = value.trim()
    }
    manifest.notes_i18n = localized
  }
  return manifest
}
