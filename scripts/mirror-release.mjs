#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { AwsClient } from 'aws4fetch'
import {
  DEFAULT_BASE_URL,
  DEFAULT_PREFIX,
  assetIdFromApiUrl,
  cacheControlFor,
  contentDispositionFor,
  contentTypeFor,
  encodeKeyPath,
  indexAssets,
  normalizeBaseUrl,
  normalizePrefix,
  objectKey,
  publicUrl,
  rewriteManifest,
  selectAliases,
  validateManifest,
} from './lib/mirror-release.mjs'

const REPO = process.env.GITHUB_REPOSITORY || 'OPBR/agent-archive'
const MODES = new Set(['assets', 'manifest', 'all', 'dry-run', 'self-test'])

function parseArgs(argv) {
  const args = {
    mode: 'manifest',
    tag: '',
    baseUrl: process.env.MIRROR_BASE_URL || DEFAULT_BASE_URL,
    prefix: process.env.MIRROR_PREFIX || DEFAULT_PREFIX,
    skipGithubManifest: false,
    dir: '',
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    switch (arg) {
      case '--mode':
        args.mode = argv[++i]
        break
      case '--tag':
        args.tag = argv[++i]
        break
      case '--base-url':
        args.baseUrl = argv[++i]
        break
      case '--prefix':
        args.prefix = argv[++i]
        break
      case '--dir':
        args.dir = argv[++i]
        break
      case '--skip-github-manifest':
        args.skipGithubManifest = true
        break
      default:
        throw new Error(`unknown argument: ${arg}`)
    }
  }
  if (!MODES.has(args.mode)) throw new Error(`mode must be one of: ${[...MODES].join(', ')}`)
  args.baseUrl = normalizeBaseUrl(args.baseUrl)
  args.prefix = normalizePrefix(args.prefix)
  if (args.mode !== 'self-test' && !args.tag) throw new Error('--tag is required for this mode')
  return args
}

function requireEnv(names) {
  const missing = names.filter((name) => !process.env[name])
  if (missing.length) throw new Error(`missing required environment variables: ${missing.join(', ')}`)
}

function runGh(args, { capture = true, buffer = false, maxBuffer = 20 * 1024 * 1024 } = {}) {
  return execFileSync('gh', args, {
    encoding: capture ? (buffer ? 'buffer' : 'utf8') : undefined,
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    maxBuffer,
    env: process.env,
  })
}

function getReleaseFromApi(tag) {
  const raw = runGh(['api', `repos/${REPO}/releases?per_page=100`])
  const releases = JSON.parse(raw)
  const normalized = String(tag).replace(/^v/, '')
  const data = releases.find(
    (release) => release.tag_name === tag || String(release.tag_name).replace(/^v/, '') === normalized,
  )
  if (!data) throw new Error(`release ${tag} was not found`)
  const assets = (data.assets || []).map((asset) => ({ ...asset, apiUrl: asset.url || asset.apiUrl }))
  const { byId, byName } = indexAssets(assets)
  return { ...data, assets, isDraft: data.draft, tagName: data.tag_name, byId, byName }
}

function getRelease(tag) {
  try {
    const raw = runGh(['release', 'view', tag, '--json', 'assets,isDraft,tagName'])
    const data = JSON.parse(raw)
    const { byId, byName } = indexAssets(data.assets)
    return { ...data, byId, byName }
  } catch (error) {
    console.warn(`gh release view ${tag} failed; falling back to the releases API: ${error.message}`)
    return getReleaseFromApi(tag)
  }
}

function downloadAssetViaApi(asset, file) {
  const endpoint = String(asset.apiUrl || asset.url || '').replace(/^https?:\/\/api\.github\.com\//, '')
  if (!endpoint) throw new Error(`asset ${asset.name} has no API URL`)
  const buffer = runGh(['api', endpoint, '-H', 'Accept: application/octet-stream'], {
    buffer: true,
    maxBuffer: 512 * 1024 * 1024,
  })
  fs.writeFileSync(file, buffer)
}

function downloadAssets(tag, dir, names = null, release = null) {
  fs.mkdirSync(dir, { recursive: true })
  if (names && names.length === 0) return
  try {
    if (names) {
      for (const name of names) {
        runGh(['release', 'download', tag, '--pattern', name, '--dir', dir, '--clobber'], { capture: false })
      }
    } else {
      runGh(['release', 'download', tag, '--dir', dir, '--clobber'], { capture: false })
    }
  } catch (error) {
    if (!release) throw error
    console.warn(`gh release download failed; falling back to the GitHub API: ${error.message}`)
    const assets = names
      ? names.map((name) => {
          const asset = release.byName.get(name)
          if (!asset) throw new Error(`release asset ${name} was not found`)
          return asset
        })
      : release.assets || []
    for (const asset of assets) downloadAssetViaApi(asset, path.join(dir, asset.name))
  }
}

function readManifest(dir) {
  const file = path.join(dir, 'latest.json')
  if (!fs.existsSync(file)) throw new Error(`latest.json was not downloaded to ${dir}`)
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function idToNameMap(release) {
  const map = new Map()
  for (const asset of release.assets || []) {
    const id = assetIdFromApiUrl(asset.apiUrl)
    if (id) map.set(id, asset.name)
  }
  return map
}

function createR2() {
  requireEnv(['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'])
  const bucket = process.env.R2_BUCKET
  const endpoint = `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${bucket}`
  const client = new AwsClient({
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    service: 's3',
    region: 'auto',
  })
  const s3Url = (key) => `${endpoint}/${encodeKeyPath(key)}`

  async function put(key, body, headers) {
    const res = await client.fetch(s3Url(key), { method: 'PUT', body, headers })
    if (!res.ok) throw new Error(`R2 PUT ${key} failed: ${res.status} ${await res.text()}`)
  }

  return {
    bucket,
    async putFile(key, file, headers) {
      await put(key, fs.readFileSync(file), headers)
    },
    async putText(key, text, headers) {
      await put(key, text, headers)
    },
    async exists(key) {
      const res = await client.fetch(s3Url(key), { method: 'HEAD' })
      if (res.status === 404) return false
      if (!res.ok) throw new Error(`R2 HEAD ${key} failed: ${res.status}`)
      return true
    },
    async requireHead(key) {
      const res = await client.fetch(s3Url(key), { method: 'HEAD' })
      if (!res.ok) throw new Error(`R2 HEAD ${key} failed: ${res.status}`)
    },
    async copy(sourceKey, destKey, headers) {
      const source = `/${bucket}/${encodeKeyPath(sourceKey)}`
      const res = await client.fetch(s3Url(destKey), {
        method: 'PUT',
        headers: {
          'x-amz-copy-source': source,
          'x-amz-metadata-directive': 'REPLACE',
          ...headers,
        },
      })
      if (!res.ok) throw new Error(`R2 COPY ${sourceKey} -> ${destKey} failed: ${res.status} ${await res.text()}`)
    },
    async remove(key) {
      const res = await client.fetch(s3Url(key), { method: 'DELETE' })
      if (!res.ok && res.status !== 404) throw new Error(`R2 DELETE ${key} failed: ${res.status}`)
    },
  }
}

function releaseHeaders(name) {
  return {
    'Content-Type': contentTypeFor(name),
    'Cache-Control': cacheControlFor('release'),
    'Content-Disposition': contentDispositionFor(name),
  }
}

function aliasHeaders(sourceName) {
  return {
    'Content-Type': contentTypeFor(sourceName),
    'Cache-Control': cacheControlFor('alias'),
    'Content-Disposition': contentDispositionFor(sourceName),
  }
}

function manifestHeaders() {
  return {
    'Content-Type': contentTypeFor('latest.json'),
    'Cache-Control': cacheControlFor('manifest'),
  }
}

async function uploadReleaseAssets(r2, release, tag, dir, prefix) {
  let count = 0
  for (const asset of release.assets || []) {
    if (asset.name === 'latest.json') continue
    const file = path.join(dir, asset.name)
    if (!fs.existsSync(file)) throw new Error(`release asset was not downloaded: ${asset.name}`)
    const key = objectKey('release', tag, asset.name, prefix)
    await r2.putFile(key, file, releaseHeaders(asset.name))
    await r2.requireHead(key)
    console.log(`Uploaded ${key}`)
    count += 1
  }
  return count
}

async function ensureReleaseAssets(r2, release, tag, dir, prefix) {
  const missing = []
  for (const asset of release.assets || []) {
    if (asset.name === 'latest.json') continue
    const key = objectKey('release', tag, asset.name, prefix)
    if (!(await r2.exists(key))) missing.push(asset)
  }
  if (missing.length === 0) return 0
  console.log(`Uploading ${missing.length} missing release assets`)
  downloadAssets(
    tag,
    dir,
    missing.map((asset) => asset.name),
    release,
  )
  for (const asset of missing) {
    const file = path.join(dir, asset.name)
    const key = objectKey('release', tag, asset.name, prefix)
    await r2.putFile(key, file, releaseHeaders(asset.name))
    await r2.requireHead(key)
    console.log(`Uploaded ${key}`)
  }
  return missing.length
}

async function promoteAliases(r2, release, tag, dir, prefix) {
  const aliases = selectAliases((release.assets || []).map((asset) => asset.name))
  for (const { sourceName, alias } of aliases) {
    const sourceKey = objectKey('release', tag, sourceName, prefix)
    const destKey = objectKey('alias', tag, alias, prefix)
    const headers = aliasHeaders(sourceName)
    try {
      await r2.copy(sourceKey, destKey, headers)
    } catch (error) {
      console.warn(`CopyObject failed for ${alias}; downloading and re-uploading: ${error.message}`)
      const file = path.join(dir, sourceName)
      if (!fs.existsSync(file)) downloadAssets(tag, dir, [sourceName], release)
      await r2.putFile(destKey, file, headers)
    }
    await r2.requireHead(destKey)
    console.log(`Alias ${destKey}`)
  }
  return aliases
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function verifyPublicObject(url, expectedSize) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const res = await fetch(url, {
      method: 'HEAD',
      headers: { Accept: 'application/octet-stream' },
    })
    if (res.ok) {
      const length = res.headers.get('content-length')
      if (expectedSize && length && Number(length) !== Number(expectedSize)) {
        throw new Error(`size mismatch for ${url}: expected ${expectedSize}, got ${length}`)
      }
      return
    }
    if (res.status === 403 || res.status === 405 || res.status === 501) {
      const range = await fetch(url, {
        headers: { Accept: 'application/octet-stream', Range: 'bytes=0-0' },
      })
      if (range.ok) return
    }
    if (res.status === 404 || res.status >= 500) {
      await sleep(500)
      continue
    }
    throw new Error(`HEAD ${url} failed: ${res.status}`)
  }
  throw new Error(`HEAD ${url} failed after retries`)
}

async function verifyPublicManifest(baseUrl, prefix, tag) {
  const url = `${publicUrl(baseUrl, objectKey('manifest', tag, '', prefix))}?cb=${Date.now()}`
  const res = await fetch(url, { headers: { 'cache-control': 'no-cache' } })
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`)
  const manifest = await res.json()
  validateManifest(manifest, tag)
  const expectedPrefix = `${baseUrl}/${prefix}/releases/${tag}/`
  for (const [platform, entry] of Object.entries(manifest.platforms)) {
    if (!entry.url.startsWith(expectedPrefix)) {
      throw new Error(`manifest ${platform} URL does not use the mirror prefix: ${entry.url}`)
    }
  }
  console.log(`Verified R2 manifest: ${url} (${Object.keys(manifest.platforms).length} platforms)`)
  return manifest
}

async function verifyReleaseUrls(manifest, release, tag, baseUrl, prefix) {
  const expected = new Map()
  for (const asset of release.assets || []) {
    if (asset.name === 'latest.json') continue
    const url = publicUrl(baseUrl, objectKey('release', tag, asset.name, prefix))
    expected.set(url, asset.size)
  }
  const urls = new Set(Object.values(manifest.platforms).map((entry) => entry.url))
  for (const url of urls) {
    if (!expected.has(url)) throw new Error(`manifest URL does not map to a release asset: ${url}`)
    await verifyPublicObject(url, expected.get(url))
  }
  console.log(`Verified ${urls.size} unique release URLs`)
}

async function verifyAliases(release, tag, baseUrl, prefix) {
  const aliases = selectAliases((release.assets || []).map((asset) => asset.name))
  for (const { sourceName, alias } of aliases) {
    const asset = release.byName.get(sourceName)
    const url = publicUrl(baseUrl, objectKey('alias', tag, alias, prefix))
    await verifyPublicObject(url, asset?.size)
  }
  console.log(`Verified ${aliases.length} stable aliases`)
}

function verifyGitHubManifest(tag, baseUrl, prefix) {
  const release = getRelease(tag)
  const asset = release.byName.get('latest.json')
  if (!asset) throw new Error('GitHub release has no latest.json asset')
  const id = assetIdFromApiUrl(asset.apiUrl)
  if (!id) throw new Error(`could not determine latest.json asset id from ${asset.apiUrl}`)
  const raw = runGh(['api', `repos/${REPO}/releases/assets/${id}`, '-H', 'Accept: application/octet-stream'])
  const manifest = JSON.parse(raw)
  validateManifest(manifest, tag)
  const expectedPrefix = `${baseUrl}/${prefix}/releases/${tag}/`
  for (const [platform, entry] of Object.entries(manifest.platforms)) {
    if (!entry.url.startsWith(expectedPrefix)) {
      throw new Error(`GitHub manifest ${platform} URL is not mirrored: ${entry.url}`)
    }
  }
  console.log('Verified GitHub latest.json uses mirror URLs')
}

function replaceGitHubManifest(tag, dir, rewritten, baseUrl, prefix) {
  const latestPath = path.join(dir, 'latest.json')
  const originalPath = path.join(dir, 'latest.json.original')
  if (!fs.existsSync(latestPath)) throw new Error(`latest.json was not downloaded to ${dir}`)
  fs.copyFileSync(latestPath, originalPath)
  fs.writeFileSync(latestPath, `${JSON.stringify(rewritten, null, 2)}\n`)
  try {
    runGh(['release', 'upload', tag, `${latestPath}#latest.json`, '--clobber'], { capture: false })
    verifyGitHubManifest(tag, baseUrl, prefix)
    console.log('Replaced GitHub latest.json')
    return true
  } catch (error) {
    const message = String(error.message || error)
    const blocked = /immutable|protected|403|not permitted|permission/i.test(message)
    console.error(`GitHub latest.json replacement failed: ${message}`)
    try {
      runGh(['release', 'upload', tag, `${originalPath}#latest.json`, '--clobber'], { capture: false })
      console.error('Restored the original GitHub latest.json')
    } catch (restoreError) {
      console.error(`Could not restore the original (${restoreError.message}); backup: ${originalPath}`)
    }
    if (blocked) {
      console.warn('The GitHub release appears immutable or the token lacks access; R2 manifest remains live.')
      return false
    }
    throw error
  }
}

async function runDryRun(args) {
  const release = getRelease(args.tag)
  downloadAssets(args.tag, args.dir, ['latest.json'], release)
  const manifest = readManifest(args.dir)
  validateManifest(manifest, args.tag)
  const rewritten = rewriteManifest(manifest, {
    idToName: idToNameMap(release),
    baseUrl: args.baseUrl,
    tag: args.tag,
    prefix: args.prefix,
  })
  const rewrittenPath = path.join(args.dir, 'latest.json.rewritten.json')
  fs.writeFileSync(rewrittenPath, `${JSON.stringify(rewritten, null, 2)}\n`)
  const aliases = selectAliases((release.assets || []).map((asset) => asset.name)).map(({ sourceName, alias }) => ({
    sourceName,
    alias,
    url: publicUrl(args.baseUrl, objectKey('alias', args.tag, alias, args.prefix)),
  }))
  const plan = {
    repo: REPO,
    tag: args.tag,
    version: manifest.version,
    baseUrl: args.baseUrl,
    prefix: args.prefix,
    manifestKey: objectKey('manifest', args.tag, '', args.prefix),
    manifestUrl: publicUrl(args.baseUrl, objectKey('manifest', args.tag, '', args.prefix)),
    platforms: Object.keys(manifest.platforms).length,
    uniqueAssets: new Set(Object.values(rewritten.platforms).map((entry) => entry.url)).size,
    releaseAssets: (release.assets || [])
      .filter((asset) => asset.name !== 'latest.json')
      .map((asset) => ({
        name: asset.name,
        size: asset.size,
        key: objectKey('release', args.tag, asset.name, args.prefix),
        url: publicUrl(args.baseUrl, objectKey('release', args.tag, asset.name, args.prefix)),
        contentType: contentTypeFor(asset.name),
      })),
    aliases,
    rewrittenManifestPath: rewrittenPath,
  }
  console.log(JSON.stringify(plan, null, 2))
}

async function runAssets(args) {
  const release = getRelease(args.tag)
  downloadAssets(args.tag, args.dir, null, release)
  const manifest = readManifest(args.dir)
  validateManifest(manifest, args.tag)
  const r2 = createR2()
  const count = await uploadReleaseAssets(r2, release, args.tag, args.dir, args.prefix)
  console.log(`Uploaded and verified ${count} release assets`)
}

async function runManifest(args) {
  const release = getRelease(args.tag)
  if (release.isDraft) throw new Error('release is still a draft; publish it before promoting the manifest')
  downloadAssets(args.tag, args.dir, ['latest.json'], release)
  const manifest = readManifest(args.dir)
  validateManifest(manifest, args.tag)
  const rewritten = rewriteManifest(manifest, {
    idToName: idToNameMap(release),
    baseUrl: args.baseUrl,
    tag: args.tag,
    prefix: args.prefix,
  })
  const r2 = createR2()
  await ensureReleaseAssets(r2, release, args.tag, args.dir, args.prefix)
  await promoteAliases(r2, release, args.tag, args.dir, args.prefix)
  const manifestKey = objectKey('manifest', args.tag, '', args.prefix)
  await r2.putText(manifestKey, `${JSON.stringify(rewritten, null, 2)}\n`, manifestHeaders())
  await r2.requireHead(manifestKey)
  console.log(`Uploaded ${manifestKey}`)
  const publicManifest = await verifyPublicManifest(args.baseUrl, args.prefix, args.tag)
  await verifyReleaseUrls(publicManifest, release, args.tag, args.baseUrl, args.prefix)
  await verifyAliases(release, args.tag, args.baseUrl, args.prefix)
  if (args.skipGithubManifest) {
    console.log('Skipped GitHub latest.json replacement')
    return
  }
  replaceGitHubManifest(args.tag, args.dir, rewritten, args.baseUrl, args.prefix)
}

async function runAll(args) {
  await runAssets(args)
  await runManifest(args)
}

async function runSelfTest(args) {
  const r2 = createR2()
  const key = `${args.prefix}/_healthcheck-${Date.now()}.txt`
  const body = `agent-archive mirror self-test ${new Date().toISOString()}\n`
  await r2.putText(key, body, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': cacheControlFor('health'),
  })
  const url = publicUrl(args.baseUrl, key)
  const res = await fetch(url, { headers: { 'cache-control': 'no-cache' } })
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`)
  const text = await res.text()
  if (text !== body) throw new Error(`self-test body mismatch at ${url}`)
  await r2.remove(key)
  console.log(`Self-test passed: ${url}`)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.mode === 'self-test') {
    await runSelfTest(args)
    return
  }
  const dir = args.dir || fs.mkdtempSync(path.join(os.tmpdir(), 'agent-archive-mirror-'))
  args.dir = dir
  let success = false
  try {
    if (args.mode === 'dry-run') await runDryRun(args)
    else if (args.mode === 'assets') await runAssets(args)
    else if (args.mode === 'all') await runAll(args)
    else await runManifest(args)
    success = true
  } finally {
    const keep = Boolean(args.dir && process.argv.includes('--dir')) || args.mode === 'dry-run' || !success
    if (keep) console.error(`Mirror temporary directory: ${dir}`)
    else fs.rmSync(dir, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error?.stack || error?.message || String(error))
  process.exitCode = 1
})
