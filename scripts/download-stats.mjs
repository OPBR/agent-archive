#!/usr/bin/env node
/**
 * Maintainer-only download report. Runs on demand (CI workflow_dispatch or a
 * local shell); the desktop app and CLI never call it. Secrets are read from
 * the environment and never printed.
 *
 * Usage: node scripts/download-stats.mjs --help
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import {
  buildCloudflareQuery,
  buildMarkdown,
  DEFAULT_REPO,
  extractCloudflareGroups,
  HELP,
  parseArgs,
  resolveWindow,
  summarizeGithubReleases,
  summarizeMirror,
} from './lib/download-stats.mjs'

const GITHUB_API = 'https://api.github.com'
const CLOUDFLARE_GRAPHQL = 'https://api.cloudflare.com/client/v4/graphql'
const MAX_PAGES = 10

async function errorText(response) {
  try {
    const text = await response.text()
    return text.replace(/\s+/g, ' ').slice(0, 200)
  } catch {
    return ''
  }
}

async function fetchGithubReleases(repo, token) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'agent-archive-download-stats',
  }
  if (token) headers.Authorization = `Bearer ${token}`

  const releases = []
  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = `${GITHUB_API}/repos/${repo}/releases?per_page=100&page=${page}`
    const response = await fetch(url, { headers })
    if (!response.ok) {
      const detail = await errorText(response)
      throw new Error(`GitHub API ${response.status} ${response.statusText}${detail ? `: ${detail}` : ''}`)
    }
    const batch = await response.json()
    if (!Array.isArray(batch)) throw new Error('GitHub API returned a non-array release list')
    releases.push(...batch)
    if (batch.length < 100) break
  }
  return releases
}

async function fetchMirror({ token, zoneId, window: range, host, prefix }) {
  if (!token || !zoneId) {
    return {
      available: false,
      warning: 'CLOUDFLARE_API_TOKEN or CLOUDFLARE_ZONE_ID is not set; reporting GitHub only',
    }
  }
  const { query, variables } = buildCloudflareQuery({ since: range.since, until: range.until, host, prefix })
  const response = await fetch(CLOUDFLARE_GRAPHQL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'agent-archive-download-stats',
    },
    body: JSON.stringify({ query, variables: { ...variables, zoneTag: zoneId } }),
  })
  if (!response.ok) {
    const detail = await errorText(response)
    throw new Error(`Cloudflare API ${response.status} ${response.statusText}${detail ? `: ${detail}` : ''}`)
  }
  const payload = await response.json()
  return summarizeMirror(extractCloudflareGroups(payload), { prefix })
}

async function writeOutput(file, text) {
  const target = resolve(file)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, text, 'utf8')
  console.error(`wrote ${target}`)
}

async function main() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    console.error(`error: ${error.message}`)
    console.error('Run with --help for usage.')
    process.exitCode = 2
    return
  }

  if (options.help) {
    process.stdout.write(HELP)
    return
  }

  // Forks and renamed repositories can rely on the Actions environment
  // instead of passing --repo explicitly.
  if (options.repo === DEFAULT_REPO && process.env.GITHUB_REPOSITORY) {
    options.repo = process.env.GITHUB_REPOSITORY
  }

  const generatedAt = new Date().toISOString()
  let range
  try {
    range = resolveWindow({ since: options.since, until: options.until, days: options.days })
  } catch (error) {
    console.error(`error: ${error.message}`)
    process.exitCode = 2
    return
  }
  if (range.clamped) {
    console.error(`warning: reporting window clamped to ${range.days} days (Cloudflare retention limit)`)
  }

  let releases
  try {
    releases = await fetchGithubReleases(options.repo, process.env.GITHUB_TOKEN || process.env.GH_TOKEN)
  } catch (error) {
    console.error(`error: ${error.message}`)
    process.exitCode = 1
    return
  }
  const github = summarizeGithubReleases(releases, { repo: options.repo })

  let mirror
  try {
    mirror = await fetchMirror({
      token: process.env.CLOUDFLARE_API_TOKEN,
      zoneId: process.env.CLOUDFLARE_ZONE_ID,
      window: range,
      host: options.host,
      prefix: options.prefix,
    })
  } catch (error) {
    mirror = { available: false, warning: error.message }
  }
  if (mirror.warning) console.error(`warning: ${mirror.warning}`)

  const report = {
    generatedAt,
    repo: options.repo,
    host: options.host,
    prefix: options.prefix,
    window: { since: range.since, until: range.until, days: range.days, clamped: range.clamped },
    github,
    mirror,
  }
  const markdown = buildMarkdown({ github, mirror, window: range, generatedAt, repo: options.repo })

  if (options.out) {
    if (options.json) await writeOutput(`${options.out}.json`, `${JSON.stringify(report, null, 2)}\n`)
    if (options.markdown) await writeOutput(`${options.out}.md`, `${markdown}\n`)
    process.stdout.write(`${markdown}\n`)
    return
  }

  if (options.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
    if (options.markdown) process.stdout.write(`\n${markdown}\n`)
    return
  }
  process.stdout.write(`${markdown}\n`)
}

await main()
