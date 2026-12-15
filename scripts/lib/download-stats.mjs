/**
 * Pure helpers for the maintainer download report. Nothing here performs IO,
 * so the classification and aggregation rules stay unit-testable.
 *
 * Two independent signals are reported side by side and never added together:
 * GitHub asset counters (cumulative downloads, including bots and CI) and
 * Cloudflare mirror requests (GET/200/206 events, including CDN cache hits).
 * Neither is a count of unique users.
 */

export const DEFAULT_REPO = 'OPBR/agent-archive'
export const DEFAULT_HOST = 'dl.opbr.xyz'
export const DEFAULT_PREFIX = '/agent-archive'
export const DEFAULT_DAYS = 30
export const MAX_DAYS = 30

/** @typedef {{ platform: 'windows'|'macos'|'linux'|'other'|null, kind: 'installer'|'updater'|'other'|'skip' }} AssetClass */

/** @type {AssetClass} */
const SKIP = { platform: null, kind: 'skip' }
/** @type {AssetClass} */
const OTHER = { platform: 'other', kind: 'other' }

/**
 * Classify a release asset by file name. Signature files and update manifests
 * are skipped entirely: they are not user downloads. Updater archives are
 * checked before installers because their names contain the installer suffix.
 * @param {string} name
 * @returns {AssetClass}
 */
export function classifyAsset(name) {
  const value = String(name || '').toLowerCase()
  if (!value) return SKIP
  if (value.endsWith('.sig') || value.endsWith('.json')) return SKIP

  if (value.endsWith('.nsis.zip') || value.endsWith('.msi.zip')) {
    return { platform: 'windows', kind: 'updater' }
  }
  if (value.endsWith('-setup.exe') || value.endsWith('.msi')) {
    return { platform: 'windows', kind: 'installer' }
  }
  if (value.endsWith('.app.tar.gz')) {
    return { platform: 'macos', kind: 'updater' }
  }
  if (value.endsWith('.dmg')) {
    return { platform: 'macos', kind: 'installer' }
  }
  if (value.endsWith('.appimage.tar.gz')) {
    return { platform: 'linux', kind: 'updater' }
  }
  if (value.endsWith('.appimage') || value.endsWith('.deb') || value.endsWith('.rpm')) {
    return { platform: 'linux', kind: 'installer' }
  }
  return OTHER
}

/** @param {number} installer @param {number} updater */
function platformTotals(installer = 0, updater = 0) {
  return { installer, updater, total: installer + updater }
}

export function createTotals() {
  return {
    windows: platformTotals(),
    macos: platformTotals(),
    linux: platformTotals(),
    /** Non-platform assets such as `.exe` without `-setup`, reported separately. */
    other: 0,
    /** Installer + updater downloads across the three platforms. Excludes `other`. */
    platformTotal: 0,
    /** Everything that was not skipped, including `other`. */
    all: 0,
  }
}

/**
 * Add a download count (or request count) to a totals object. Mutates and
 * returns `totals` for convenience.
 * @param {ReturnType<typeof createTotals>} totals
 * @param {AssetClass} assetClass
 * @param {number} count
 */
export function addAsset(totals, assetClass, count) {
  const n = Number(count) || 0
  if (assetClass.kind === 'skip') return totals
  totals.all += n
  if (assetClass.platform === 'other') {
    totals.other += n
    return totals
  }
  const bucket = totals[assetClass.platform]
  bucket[assetClass.kind] += n
  bucket.total += n
  totals.platformTotal += n
  return totals
}

/**
 * Aggregate GitHub release assets.
 * @param {Array<{ tag_name?: string, name?: string, published_at?: string, assets?: Array<{ name?: string, download_count?: number }> }>} releases
 * @param {{ repo?: string }} [options]
 */
export function summarizeGithubReleases(releases, { repo = DEFAULT_REPO } = {}) {
  const totals = createTotals()
  const rows = []

  for (const release of releases || []) {
    const releaseTotals = createTotals()
    const assets = []
    let skipped = 0
    for (const asset of release.assets || []) {
      const name = String(asset?.name || '')
      const assetClass = classifyAsset(name)
      if (assetClass.kind === 'skip') {
        skipped += 1
        continue
      }
      const downloads = Number(asset?.download_count) || 0
      addAsset(releaseTotals, assetClass, downloads)
      addAsset(totals, assetClass, downloads)
      assets.push({
        name,
        downloads,
        platform: assetClass.platform,
        kind: assetClass.kind,
      })
    }
    rows.push({
      tag: String(release.tag_name || release.name || ''),
      publishedAt: release.published_at ? String(release.published_at) : null,
      totals: releaseTotals,
      assets,
      skipped,
    })
  }

  return {
    repo,
    releaseCount: rows.length,
    totals,
    releases: rows,
  }
}

/** Build the Cloudflare GraphQL query used by the CLI. */
export function buildCloudflareQuery({ since, until, host = DEFAULT_HOST, prefix = DEFAULT_PREFIX }) {
  return {
    query: `query DownloadStats($zoneTag: string!, $since: Time!, $until: Time!, $host: string!, $path: string!) {
  viewer {
    zones(filter: { zoneTag: $zoneTag }) {
      httpRequestsAdaptiveGroups(
        limit: 10000
        filter: {
          datetime_geq: $since
          datetime_lt: $until
          clientRequestHTTPHost: $host
          clientRequestPath_like: $path
          requestSource: "eyeball"
        }
        orderBy: [count_DESC]
      ) {
        count
        sum { edgeResponseBytes }
        dimensions { clientRequestPath edgeResponseStatus requestMethod }
      }
    }
  }
}`,
    variables: {
      since,
      until,
      host,
      path: `${String(prefix || DEFAULT_PREFIX).replace(/\/+$/, '')}/%`,
    },
  }
}

/**
 * Pull request groups out of a Cloudflare GraphQL response, throwing a useful
 * message when the zone/dataset is unavailable.
 */
export function extractCloudflareGroups(payload) {
  const errors = payload?.errors
  if (Array.isArray(errors) && errors.length > 0) {
    throw new Error(errors.map((error) => error?.message || String(error)).join('; '))
  }
  const groups = payload?.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups
  if (!Array.isArray(groups)) {
    throw new Error('Cloudflare response has no httpRequestsAdaptiveGroups')
  }
  return groups
}

/** @param {string} path */
function safeDecode(path) {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

/**
 * Parse a mirror path into its release/tag and asset name.
 * Accepted shapes:
 *   /agent-archive/releases/<tag>/<asset>
 *   /agent-archive/latest/<asset>
 * Everything else (including the update manifest) returns null.
 * @param {string} requestPath
 * @param {string} prefix
 */
export function parseMirrorPath(requestPath, prefix = DEFAULT_PREFIX) {
  const clean = safeDecode(String(requestPath || '').split('?')[0])
  const base = String(prefix || DEFAULT_PREFIX).replace(/\/+$/, '')
  if (!clean.startsWith(`${base}/`)) return null
  const parts = clean
    .slice(base.length + 1)
    .split('/')
    .filter(Boolean)
  if (parts.length < 3 && parts[0] === 'releases') return null
  if (parts[0] === 'releases' && parts.length >= 3) {
    return { tag: parts[1], alias: null, asset: parts.slice(2).join('/') }
  }
  if (parts[0] === 'latest' && parts.length >= 2) {
    return { tag: null, alias: parts.slice(1).join('/'), asset: parts.slice(1).join('/') }
  }
  return null
}

/**
 * Aggregate Cloudflare request groups. Non-GET and non-200/206 responses are
 * ignored. Unknown mirror paths are counted under `unclassified` so a change
 * in the mirror layout is visible instead of silently disappearing.
 * @param {Array<{ count?: number, sum?: { edgeResponseBytes?: number }, dimensions?: { clientRequestPath?: string, edgeResponseStatus?: number|string, requestMethod?: string } }>} groups
 * @param {{ prefix?: string, limit?: number }} [options]
 */
export function summarizeMirror(groups, { prefix = DEFAULT_PREFIX, limit = 50 } = {}) {
  const totals = createTotals()
  const byPath = new Map()
  let requests = 0
  let bytes = 0
  const unclassified = { requests: 0, bytes: 0 }
  const checks = { requests: 0, bytes: 0 }
  const manifestPath = `${String(prefix || DEFAULT_PREFIX).replace(/\/+$/, '')}/latest.json`

  for (const group of groups || []) {
    const method = String(group?.dimensions?.requestMethod || '').toUpperCase()
    const status = Number(group?.dimensions?.edgeResponseStatus)
    if (method !== 'GET' || (status !== 200 && status !== 206)) continue
    const count = Number(group?.count) || 0
    if (count <= 0) continue
    const groupBytes = Number(group?.sum?.edgeResponseBytes) || 0
    const path = String(group?.dimensions?.clientRequestPath || '')
    if (path === manifestPath) {
      checks.requests += count
      checks.bytes += groupBytes
      continue
    }
    const parsed = parseMirrorPath(path, prefix)
    const assetClass = parsed ? classifyAsset(parsed.asset) : SKIP

    if (!parsed || assetClass.kind === 'skip') {
      unclassified.requests += count
      unclassified.bytes += groupBytes
      continue
    }

    requests += count
    bytes += groupBytes
    addAsset(totals, assetClass, count)

    const existing = byPath.get(path) || {
      path,
      tag: parsed.tag,
      alias: parsed.alias,
      asset: parsed.asset,
      platform: assetClass.platform,
      kind: assetClass.kind,
      requests: 0,
      bytes: 0,
    }
    existing.requests += count
    existing.bytes += groupBytes
    byPath.set(path, existing)
  }

  const paths = [...byPath.values()]
    .toSorted((a, b) => b.requests - a.requests || a.path.localeCompare(b.path))
    .slice(0, limit)

  return {
    available: true,
    requests,
    bytes,
    totals,
    paths,
    pathCount: byPath.size,
    unclassified,
    checks,
  }
}

/**
 * Resolve and clamp the reporting window. The free Cloudflare plan retains 30
 * days, so longer ranges are shortened rather than failing.
 * @param {{ since?: string|null, until?: string|null, days?: number, now?: Date, maxDays?: number }} options
 */
export function resolveWindow({
  since = null,
  until = null,
  days = DEFAULT_DAYS,
  now = new Date(),
  maxDays = MAX_DAYS,
} = {}) {
  const untilDate = until ? new Date(until) : now
  if (Number.isNaN(untilDate.getTime())) throw new Error(`invalid --until date: ${until}`)
  const requestedDays = Number(days)
  if (!Number.isFinite(requestedDays) || requestedDays <= 0) throw new Error(`invalid --days: ${days}`)

  let sinceDate = since ? new Date(since) : new Date(untilDate.getTime() - requestedDays * 86_400_000)
  if (Number.isNaN(sinceDate.getTime())) throw new Error(`invalid --since date: ${since}`)
  if (sinceDate >= untilDate) throw new Error('--since must be earlier than --until')

  const clampMs = maxDays * 86_400_000
  const clamped = untilDate.getTime() - sinceDate.getTime() > clampMs
  if (clamped) sinceDate = new Date(untilDate.getTime() - clampMs)

  return {
    since: sinceDate.toISOString(),
    until: untilDate.toISOString(),
    days: Number(((untilDate.getTime() - sinceDate.getTime()) / 86_400_000).toFixed(2)),
    clamped,
  }
}

/** @param {string[]} argv */
export function parseArgs(argv) {
  const options = {
    help: false,
    json: false,
    markdown: false,
    out: null,
    since: null,
    until: null,
    days: DEFAULT_DAYS,
    repo: DEFAULT_REPO,
    host: DEFAULT_HOST,
    prefix: DEFAULT_PREFIX,
  }
  const takeValue = (arg, index) => {
    const eq = arg.indexOf('=')
    if (eq !== -1) return { value: arg.slice(eq + 1), next: index }
    const value = argv[index + 1]
    if (value === undefined || value.startsWith('--')) throw new Error(`missing value for ${arg}`)
    return { value, next: index + 1 }
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    switch (arg.split('=')[0]) {
      case '--help':
      case '-h':
        options.help = true
        break
      case '--json':
        options.json = true
        break
      case '--markdown':
        options.markdown = true
        break
      case '--out': {
        const { value, next } = takeValue(arg, i)
        options.out = value
        i = next
        break
      }
      case '--since': {
        const { value, next } = takeValue(arg, i)
        options.since = value
        i = next
        break
      }
      case '--until': {
        const { value, next } = takeValue(arg, i)
        options.until = value
        i = next
        break
      }
      case '--days': {
        const { value, next } = takeValue(arg, i)
        options.days = Number(value)
        i = next
        break
      }
      case '--repo': {
        const { value, next } = takeValue(arg, i)
        options.repo = value
        i = next
        break
      }
      case '--host': {
        const { value, next } = takeValue(arg, i)
        options.host = value
        i = next
        break
      }
      case '--prefix': {
        const { value, next } = takeValue(arg, i)
        options.prefix = value
        i = next
        break
      }
      default:
        throw new Error(`unknown option: ${arg}`)
    }
  }

  if (!options.json && !options.markdown) {
    if (options.out) {
      options.json = true
      options.markdown = true
    } else {
      options.markdown = true
    }
  }
  return options
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  const units = ['KiB', 'MiB', 'GiB', 'TiB']
  let value = n / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`
}

function totalsRow(label, totals) {
  return `| ${label} | ${totals.installer.toLocaleString('en-US')} | ${totals.updater.toLocaleString('en-US')} | ${totals.total.toLocaleString('en-US')} |`
}

function totalsTable(totals) {
  return [
    '| Platform | Installers | Updaters | Total |',
    '| --- | ---: | ---: | ---: |',
    totalsRow('Windows', totals.windows),
    totalsRow('macOS', totals.macos),
    totalsRow('Linux', totals.linux),
    `| **Platform total** |  |  | ${totals.platformTotal.toLocaleString('en-US')} |`,
    `| Other (not counted above) |  |  | ${totals.other.toLocaleString('en-US')} |`,
  ].join('\n')
}

/**
 * Render the maintainer report as Markdown.
 * @param {{ github?: ReturnType<typeof summarizeGithubReleases>|null, mirror?: ReturnType<typeof summarizeMirror>&{warning?: string}|null, window?: { since: string, until: string }|null, generatedAt?: string, repo?: string }} report
 */
export function buildMarkdown(report) {
  const { github, mirror, window: range, generatedAt, repo = DEFAULT_REPO } = report
  const lines = ['# Agent Archive downloads', '']
  if (generatedAt) lines.push(`Generated: ${generatedAt}`, '')
  lines.push('Two independent, server-side signals. They are **not** unique users and are not added together.', '')

  if (github) {
    lines.push(
      `## GitHub release assets`,
      '',
      `Repository: \`${github.repo || repo}\` · releases: ${github.releaseCount}`,
      '',
      totalsTable(github.totals),
      '',
      '| Release | Windows | macOS | Linux | Other |',
      '| --- | ---: | ---: | ---: | ---: |',
      ...github.releases.map(
        (release) =>
          `| ${release.tag || '(untagged)'} | ${release.totals.windows.total.toLocaleString('en-US')} | ${release.totals.macos.total.toLocaleString('en-US')} | ${release.totals.linux.total.toLocaleString('en-US')} | ${release.totals.other.toLocaleString('en-US')} |`,
      ),
      '',
      'GitHub counts cumulative asset downloads, including bots, mirrors and CI. It is not a user count.',
      '',
    )
  }

  if (mirror) {
    lines.push('## Cloudflare mirror', '')
    if (range) lines.push(`Window: ${range.since} → ${range.until}`, '')
    if (!mirror.available) {
      lines.push(`Mirror statistics unavailable: ${mirror.warning || 'not configured'}`, '')
    } else {
      const checks = mirror.checks ?? { requests: 0, bytes: 0 }
      lines.push(
        `GET 200/206 requests: ${mirror.requests.toLocaleString('en-US')} · bytes: ${formatBytes(mirror.bytes)}`,
        `Update manifest checks (latest.json): ${checks.requests.toLocaleString('en-US')} · bytes: ${formatBytes(checks.bytes)}`,
        '',
        totalsTable(mirror.totals),
        '',
        'Manifest checks come from launch-time and manual update checks. They approximate active installs, not unique users.',
        '',
      )
      if (mirror.paths.length > 0) {
        lines.push(
          '### Top mirror paths',
          '',
          '| Path | Requests | Bytes |',
          '| --- | ---: | ---: |',
          ...mirror.paths.map(
            (entry) =>
              `| \`${entry.path.replaceAll('|', '\\|')}\` | ${entry.requests.toLocaleString('en-US')} | ${formatBytes(entry.bytes)} |`,
          ),
          '',
        )
      }
      if (mirror.unclassified.requests > 0) {
        lines.push(
          `Unclassified mirror requests (signatures or unknown paths): ${mirror.unclassified.requests.toLocaleString('en-US')}`,
          '',
        )
      }
      lines.push(
        'Mirror counts are request events, not users. CDN cache hits are included, and an alias plus its',
        'versioned path can both count for one download.',
        '',
      )
    }
  }

  return lines.join('\n')
}

export const HELP = `Usage: node scripts/download-stats.mjs [options]

Report download counts from GitHub release assets and, when configured, the
Cloudflare mirror (dl.opbr.xyz). Server-side aggregation only; the app has no
telemetry.

Options:
  --json                 print JSON to stdout
  --markdown             print Markdown to stdout (default)
  --out <basename>       write <basename>.json and/or <basename>.md
  --since <date>         window start for mirror stats (default: 30 days ago)
  --until <date>         window end for mirror stats (default: now)
  --days <n>             window length when --since is omitted (default: 30)
  --repo <owner/name>    GitHub repository (default: ${DEFAULT_REPO})
  --host <host>          mirror hostname (default: ${DEFAULT_HOST})
  --prefix <path>        mirror path prefix (default: ${DEFAULT_PREFIX})
  -h, --help             show this help

Environment:
  GITHUB_TOKEN / GH_TOKEN        optional, raises the GitHub API rate limit
  CLOUDFLARE_API_TOKEN           Zone Analytics Read token
  CLOUDFLARE_ZONE_ID             zone id for dl.opbr.xyz

Without Cloudflare credentials the report degrades to GitHub-only. Secrets are
never printed.
`
