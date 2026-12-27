#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { buildUpdaterManifest, readReleaseNotes, UPDATER_ARTIFACTS } from './lib/updater-manifest.mjs'

const REPO = process.env.GITHUB_REPOSITORY || 'OPBR/agent-archive'

function runGh(args, options = {}) {
  return execFileSync('gh', args, {
    encoding: options.encoding ?? 'utf8',
    stdio: options.inherit ? ['ignore', 'inherit', 'inherit'] : ['ignore', 'pipe', 'pipe'],
    env: process.env,
  })
}

function parseArgs(argv) {
  const args = { tag: '', dryRun: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--tag') args.tag = argv[++i] ?? ''
    else if (arg === '--dry-run') args.dryRun = true
    else throw new Error(`unknown argument: ${arg}`)
  }
  if (!args.tag) throw new Error('--tag is required')
  return args
}

function releaseInfo(tag) {
  const raw = runGh(['release', 'view', tag, '--json', 'tagName,isDraft,assets'])
  const data = JSON.parse(raw)
  const assets = (data.assets || []).map((asset) => ({ ...asset, apiUrl: asset.apiUrl || asset.url }))
  return { ...data, assets }
}

function downloadSignatures(tag, dir) {
  runGh(['release', 'download', tag, '--pattern', '*.sig', '--dir', dir, '--clobber'])
  const signatures = new Map()
  for (const name of fs.readdirSync(dir)) {
    if (name.endsWith('.sig')) signatures.set(name, fs.readFileSync(path.join(dir, name), 'utf8'))
  }
  return signatures
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  const release = releaseInfo(args.tag)
  if (release.tagName && release.tagName !== args.tag) {
    throw new Error(`release tag mismatch: asked for ${args.tag}, got ${release.tagName}`)
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-archive-manifest-'))
  try {
    const signatures = downloadSignatures(args.tag, dir)
    const releaseNotes = readReleaseNotes(args.tag)
    const manifest = buildUpdaterManifest({
      tag: args.tag,
      notes: releaseNotes.en,
      notesI18n: releaseNotes,
      pubDate: new Date().toISOString(),
      assets: release.assets,
      signatures,
    })
    const platformCount = Object.keys(manifest.platforms).length
    const uniqueUrls = new Set(Object.values(manifest.platforms).map((entry) => entry.url)).size
    const expectedPlatforms = UPDATER_ARTIFACTS.reduce((count, item) => count + item.platforms.length, 0)
    if (platformCount !== expectedPlatforms) {
      throw new Error(`expected ${expectedPlatforms} updater platforms, built ${platformCount}`)
    }
    if (args.dryRun) {
      console.log(`${JSON.stringify(manifest, null, 2)}\n`)
      console.log(`# ${platformCount} platforms, ${uniqueUrls} unique updater assets (dry run)`)
      return
    }
    const notesFile = path.join(process.cwd(), 'docs', 'releases', `${args.tag}.md`)
    runGh(['release', 'edit', args.tag, '--notes-file', notesFile], { inherit: true })
    const file = path.join(dir, 'latest.json')
    fs.writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`)
    runGh(['release', 'upload', args.tag, `${file}#latest.json`, '--clobber'], { inherit: true })
    // Download the uploaded copy back to confirm what the updater and mirror
    // workflow will actually read.
    const verifyDir = path.join(dir, 'verify')
    fs.mkdirSync(verifyDir)
    runGh(['release', 'download', args.tag, '--pattern', 'latest.json', '--dir', verifyDir, '--clobber'])
    const uploaded = JSON.parse(fs.readFileSync(path.join(verifyDir, 'latest.json'), 'utf8'))
    if (
      uploaded.version !== manifest.version ||
      uploaded.notes !== manifest.notes ||
      JSON.stringify(uploaded.notes_i18n) !== JSON.stringify(manifest.notes_i18n) ||
      Object.keys(uploaded.platforms || {}).length !== platformCount ||
      new Set(Object.values(uploaded.platforms || {}).map((entry) => entry.url)).size !== uniqueUrls
    ) {
      throw new Error('uploaded latest.json does not match the generated manifest')
    }
    console.log(
      `Uploaded ${REPO} ${args.tag} latest.json: ${platformCount} platforms, ${uniqueUrls} unique assets, notes en/zh`,
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

try {
  main()
} catch (error) {
  console.error(error?.stack || error?.message || String(error))
  process.exitCode = 1
}
