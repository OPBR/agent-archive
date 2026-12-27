#!/usr/bin/env node
// Downloads the release assets, writes SHA256SUMS.txt and uploads it to the
// same release. Runs while the release is still a draft.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const args = process.argv.slice(2)
const tagIndex = args.indexOf('--tag')
const tag = tagIndex >= 0 ? args[tagIndex + 1] : undefined
if (!tag) throw new Error('usage: release-checksums.mjs --tag <tag>')

const dir = mkdtempSync(path.join(tmpdir(), 'agent-archive-checksums-'))
try {
  execFileSync('gh', ['release', 'download', tag, '--dir', dir, '--clobber'], {
    stdio: 'inherit',
    env: process.env,
  })
  const files = readdirSync(dir)
    .filter((name) => name !== 'latest.json' && name !== 'SHA256SUMS.txt' && !name.endsWith('.sig'))
    .toSorted()
  if (files.length === 0) throw new Error(`no release assets found for ${tag}`)
  const lines = files.map((name) => {
    const hash = createHash('sha256')
      .update(readFileSync(path.join(dir, name)))
      .digest('hex')
    return `${hash}  ${name}`
  })
  const out = path.join(dir, 'SHA256SUMS.txt')
  writeFileSync(out, `${lines.join('\n')}\n`)
  execFileSync('gh', ['release', 'upload', tag, `${out}#SHA256SUMS.txt`, '--clobber'], {
    stdio: 'inherit',
    env: process.env,
  })
  console.log(`Uploaded SHA256SUMS.txt (${lines.length} files)`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
