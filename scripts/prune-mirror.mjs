#!/usr/bin/env node
import { AwsClient } from 'aws4fetch'
import { DEFAULT_PREFIX, encodeKeyPath, normalizePrefix, validateManifest } from './lib/mirror-release.mjs'
import {
  assertDeletableReleaseObject,
  buildPrunePlan,
  formatBytes,
  isPrunableTag,
  parseListObjectsXml,
} from './lib/prune-mirror.mjs'

function parseArgs(argv) {
  const args = { keep: 4, execute: false, prefix: process.env.MIRROR_PREFIX || DEFAULT_PREFIX }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--keep') {
      const raw = argv[++i]
      args.keep = Number(raw)
    } else if (arg === '--execute') {
      args.execute = true
    } else if (arg === '--prefix') {
      args.prefix = argv[++i] ?? ''
    } else if (arg === '--dry-run') {
      args.execute = false
    } else {
      throw new Error(`unknown argument: ${arg}`)
    }
  }
  if (!Number.isInteger(args.keep) || args.keep < 0) {
    throw new Error('--keep must be a non-negative integer')
  }
  args.prefix = normalizePrefix(args.prefix)
  return args
}

function requireEnv(names) {
  const missing = names.filter((name) => !process.env[name])
  if (missing.length) throw new Error(`missing required environment variables: ${missing.join(', ')}`)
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
  const objectUrl = (key) => `${endpoint}/${encodeKeyPath(key)}`

  return {
    async listPage(prefix, token) {
      const params = new URLSearchParams({
        'list-type': '2',
        prefix,
        'max-keys': '1000',
      })
      if (token) params.set('continuation-token', token)
      const res = await client.fetch(`${endpoint}?${params.toString()}`, { method: 'GET' })
      if (!res.ok) throw new Error(`R2 LIST ${prefix} failed: ${res.status} ${await res.text()}`)
      return parseListObjectsXml(await res.text())
    },
    async getJson(key) {
      const res = await client.fetch(objectUrl(key), { method: 'GET' })
      if (!res.ok) throw new Error(`R2 GET ${key} failed: ${res.status} ${await res.text()}`)
      return res.json()
    },
    async remove(key) {
      const res = await client.fetch(objectUrl(key), { method: 'DELETE' })
      if (!res.ok && res.status !== 404) {
        throw new Error(`R2 DELETE ${key} failed: ${res.status} ${await res.text()}`)
      }
      return res.status !== 404
    },
  }
}

async function listAll(r2, prefix) {
  const objects = []
  let token = null
  do {
    const page = await r2.listPage(prefix, token)
    objects.push(...page.objects)
    token = page.nextToken
  } while (token)
  return objects
}

async function readCurrentTag(r2, prefix) {
  const manifest = await r2.getJson(`${prefix}/latest.json`)
  const version = String(manifest?.version || '').trim()
  if (!version) throw new Error('R2 latest.json has no version')
  const currentTag = version.startsWith('v') ? version : `v${version}`
  if (!isPrunableTag(currentTag)) throw new Error(`R2 latest.json version is not a semver tag: ${version}`)
  validateManifest(manifest, currentTag)
  return currentTag
}

function printPlan(plan, execute) {
  console.log(`${execute ? 'Executing' : 'Dry run'} R2 prune plan`)
  console.log(`Release prefix: ${plan.prefix}/releases/`)
  console.log(`Current tag from latest.json (always kept): ${plan.currentTag}`)
  console.log(`Keep newest tags: ${plan.keep}`)
  console.log(`Kept tags: ${plan.keptTags.join(', ') || '(none)'}`)
  if (plan.protectedOtherTags.length) {
    console.log(`Protected non-semver tags: ${plan.protectedOtherTags.join(', ')}`)
  }
  console.log(`Delete tags: ${plan.deleteTags.join(', ') || '(none)'}`)
  for (const tag of plan.deleteTags) {
    const entries = plan.objects.filter((object) => object.tag === tag)
    const bytes = entries.reduce((sum, object) => sum + object.size, 0)
    console.log(`- ${tag}: ${entries.length} object(s), ${formatBytes(bytes)}`)
  }
  console.log(`Objects to delete: ${plan.objects.length}`)
  console.log(`Releasable space: ${formatBytes(plan.totalBytes)} (${plan.totalBytes} bytes)`)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const r2 = createR2()
  const prefix = args.prefix
  const currentTag = await readCurrentTag(r2, prefix)
  const objects = await listAll(r2, `${prefix}/releases/`)
  const plan = buildPrunePlan({ objects, prefix, keep: args.keep, currentTag })
  printPlan(plan, args.execute)
  if (!args.execute || plan.objects.length === 0) {
    if (!args.execute) console.log('Dry run only: no objects were deleted. Re-run with dry_run=false to execute.')
    else console.log('Nothing to delete.')
    return
  }

  let deleted = 0
  let deletedBytes = 0
  for (const object of plan.objects) {
    assertDeletableReleaseObject(object.key, plan)
    const existed = await r2.remove(object.key)
    deleted += 1
    deletedBytes += object.size
    console.log(`${existed ? 'Deleted' : 'Already missing'}: ${object.key} (${formatBytes(object.size)})`)
  }
  console.log(`Deleted ${deleted} object(s), reclaimed ${formatBytes(deletedBytes)}`)

  const afterTag = await readCurrentTag(r2, prefix)
  if (afterTag !== currentTag) {
    throw new Error(`latest.json version changed during prune: expected ${currentTag}, saw ${afterTag}`)
  }
  const remaining = await listAll(r2, `${prefix}/releases/`)
  const leftovers = remaining.filter((object) => {
    const parsedKey = plan.objects.find((entry) => entry.key === object.key)
    return Boolean(parsedKey)
  })
  if (leftovers.length) throw new Error(`prune verification failed: ${leftovers.length} object(s) still present`)
  console.log(`Verified latest.json still points to ${currentTag} and old objects are gone`)
}

main().catch((error) => {
  console.error(error?.stack || error?.message || String(error))
  process.exitCode = 1
})
