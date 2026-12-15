import { describe, expect, it } from 'vitest'
import {
  buildCloudflareQuery,
  buildMarkdown,
  classifyAsset,
  createTotals,
  extractCloudflareGroups,
  formatBytes,
  parseArgs,
  parseMirrorPath,
  resolveWindow,
  summarizeGithubReleases,
  summarizeMirror,
} from './lib/download-stats.mjs'

const ASSETS = [
  { name: 'Agent.Archive_0.2.0_x64-setup.exe', download_count: 100 },
  { name: 'Agent.Archive_0.2.0_x64-setup.exe.sig', download_count: 3 },
  { name: 'Agent.Archive_0.2.0_x64_en-US.msi', download_count: 10 },
  { name: 'Agent.Archive_0.2.0_x64.nsis.zip', download_count: 20 },
  { name: 'Agent.Archive_0.2.0_x64_en-US.msi.zip', download_count: 5 },
  { name: 'Agent.Archive_0.2.0_aarch64.dmg', download_count: 40 },
  { name: 'Agent.Archive_0.2.0_aarch64.app.tar.gz', download_count: 7 },
  { name: 'Agent.Archive_0.2.0_amd64.AppImage', download_count: 30 },
  { name: 'Agent.Archive_0.2.0_amd64.AppImage.tar.gz', download_count: 4 },
  { name: 'Agent.Archive_0.2.0_amd64.deb', download_count: 8 },
  { name: 'Agent.Archive_0.2.0_x86_64.rpm', download_count: 6 },
  { name: 'Agent.Archive_0.2.0_x64_en-US.exe', download_count: 2 },
  { name: 'latest.json', download_count: 1 },
]

describe('classifyAsset', () => {
  it('separates installers and updaters per platform', () => {
    expect(classifyAsset('a-setup.exe')).toEqual({ platform: 'windows', kind: 'installer' })
    expect(classifyAsset('a.msi')).toEqual({ platform: 'windows', kind: 'installer' })
    expect(classifyAsset('a.nsis.zip')).toEqual({ platform: 'windows', kind: 'updater' })
    expect(classifyAsset('a.msi.zip')).toEqual({ platform: 'windows', kind: 'updater' })
    expect(classifyAsset('a.dmg')).toEqual({ platform: 'macos', kind: 'installer' })
    expect(classifyAsset('a.app.tar.gz')).toEqual({ platform: 'macos', kind: 'updater' })
    expect(classifyAsset('a.AppImage')).toEqual({ platform: 'linux', kind: 'installer' })
    expect(classifyAsset('a.AppImage.tar.gz')).toEqual({ platform: 'linux', kind: 'updater' })
    expect(classifyAsset('a.deb')).toEqual({ platform: 'linux', kind: 'installer' })
    expect(classifyAsset('a.rpm')).toEqual({ platform: 'linux', kind: 'installer' })
  })

  it('skips signatures and manifests, and reports other assets separately', () => {
    expect(classifyAsset('a.exe.sig')).toEqual({ platform: null, kind: 'skip' })
    expect(classifyAsset('latest.json')).toEqual({ platform: null, kind: 'skip' })
    expect(classifyAsset('portable.exe')).toEqual({ platform: 'other', kind: 'other' })
  })
})

describe('summarizeGithubReleases', () => {
  it('aggregates by platform, kind and release', () => {
    const summary = summarizeGithubReleases([
      { tag_name: 'v0.2.0', published_at: '2026-01-01T00:00:00Z', assets: ASSETS },
    ])
    expect(summary.totals.windows).toEqual({ installer: 110, updater: 25, total: 135 })
    expect(summary.totals.macos).toEqual({ installer: 40, updater: 7, total: 47 })
    expect(summary.totals.linux).toEqual({ installer: 44, updater: 4, total: 48 })
    expect(summary.totals.platformTotal).toBe(230)
    expect(summary.totals.other).toBe(2)
    expect(summary.totals.all).toBe(232)
    expect(summary.releases[0].skipped).toBe(2)
    expect(summary.releases[0].assets).toHaveLength(11)
  })
})

describe('parseMirrorPath', () => {
  it('parses release and alias paths', () => {
    expect(parseMirrorPath('/agent-archive/releases/v0.2.0/a.dmg')).toEqual({
      tag: 'v0.2.0',
      alias: null,
      asset: 'a.dmg',
    })
    expect(parseMirrorPath('/agent-archive/latest/a.dmg')).toEqual({
      tag: null,
      alias: 'a.dmg',
      asset: 'a.dmg',
    })
  })

  it('decodes paths and rejects manifests or foreign prefixes', () => {
    expect(parseMirrorPath('/agent-archive/releases/v0.2.0/a%20b.dmg')?.asset).toBe('a b.dmg')
    expect(parseMirrorPath('/agent-archive/latest.json')).toBeNull()
    expect(parseMirrorPath('/other/releases/v0.2.0/a.dmg')).toBeNull()
  })
})

describe('summarizeMirror', () => {
  it('keeps only GET 200/206 and classifies assets', () => {
    const summary = summarizeMirror([
      {
        count: 10,
        sum: { edgeResponseBytes: 1000 },
        dimensions: {
          clientRequestPath: '/agent-archive/releases/v0.2.0/a.dmg',
          edgeResponseStatus: 200,
          requestMethod: 'GET',
        },
      },
      {
        count: 5,
        sum: { edgeResponseBytes: 500 },
        dimensions: { clientRequestPath: '/agent-archive/latest/a.dmg', edgeResponseStatus: 206, requestMethod: 'GET' },
      },
      {
        count: 99,
        sum: { edgeResponseBytes: 1 },
        dimensions: {
          clientRequestPath: '/agent-archive/releases/v0.2.0/a.dmg',
          edgeResponseStatus: 404,
          requestMethod: 'GET',
        },
      },
      {
        count: 99,
        sum: { edgeResponseBytes: 1 },
        dimensions: {
          clientRequestPath: '/agent-archive/releases/v0.2.0/a.dmg',
          edgeResponseStatus: 200,
          requestMethod: 'HEAD',
        },
      },
      {
        count: 2,
        sum: { edgeResponseBytes: 10 },
        dimensions: { clientRequestPath: '/agent-archive/latest.json', edgeResponseStatus: 200, requestMethod: 'GET' },
      },
    ])
    expect(summary.requests).toBe(15)
    expect(summary.bytes).toBe(1500)
    expect(summary.totals.macos.total).toBe(15)
    expect(summary.paths).toHaveLength(2)
    expect(summary.unclassified.requests).toBe(0)
    expect(summary.unclassified.bytes).toBe(0)
    expect(summary.checks).toEqual({ requests: 2, bytes: 10 })
  })

  it('keeps manifest checks out of asset totals and renders them in Markdown', () => {
    const summary = summarizeMirror([
      {
        count: 4,
        sum: { edgeResponseBytes: 100 },
        dimensions: { clientRequestPath: '/agent-archive/latest.json', edgeResponseStatus: 200, requestMethod: 'GET' },
      },
      {
        count: 2,
        sum: { edgeResponseBytes: 50 },
        dimensions: { clientRequestPath: '/agent-archive/latest.json', edgeResponseStatus: 404, requestMethod: 'GET' },
      },
      {
        count: 1,
        sum: { edgeResponseBytes: 20 },
        dimensions: {
          clientRequestPath: '/agent-archive/latest.json.sig',
          edgeResponseStatus: 200,
          requestMethod: 'GET',
        },
      },
    ])
    expect(summary.checks).toEqual({ requests: 4, bytes: 100 })
    expect(summary.requests).toBe(0)
    expect(summary.bytes).toBe(0)
    expect(summary.totals.all).toBe(0)
    expect(summary.unclassified).toEqual({ requests: 1, bytes: 20 })

    const markdown = buildMarkdown({ mirror: summary })
    expect(markdown).toContain('Update manifest checks (latest.json): 4')
    expect(markdown).toContain('approximate active installs, not unique users')
  })
})

describe('resolveWindow', () => {
  const now = new Date('2026-02-01T00:00:00Z')

  it('defaults to 30 days', () => {
    const range = resolveWindow({ now })
    expect(range.since).toBe('2026-01-02T00:00:00.000Z')
    expect(range.until).toBe('2026-02-01T00:00:00.000Z')
    expect(range.clamped).toBe(false)
  })

  it('clamps longer ranges', () => {
    const range = resolveWindow({ since: '2025-01-01T00:00:00Z', until: now.toISOString(), now })
    expect(range.since).toBe('2026-01-02T00:00:00.000Z')
    expect(range.clamped).toBe(true)
  })

  it('rejects invalid dates and inverted ranges', () => {
    expect(() => resolveWindow({ since: 'nope', now })).toThrow(/invalid --since/)
    expect(() => resolveWindow({ since: '2026-01-20', until: '2026-01-10', now })).toThrow(/earlier/)
  })
})

describe('parseArgs', () => {
  it('defaults to Markdown on stdout', () => {
    expect(parseArgs([])).toMatchObject({ markdown: true, json: false, out: null })
  })

  it('writes both formats with --out', () => {
    expect(parseArgs(['--out', 'stats'])).toMatchObject({ markdown: true, json: true, out: 'stats' })
    expect(parseArgs(['--since=2026-01-01', '--days', '7'])).toMatchObject({
      since: '2026-01-01',
      days: 7,
      markdown: true,
    })
  })

  it('rejects unknown flags', () => {
    expect(() => parseArgs(['--nope'])).toThrow(/unknown option/)
    expect(() => parseArgs(['--out'])).toThrow(/missing value/)
  })
})

describe('output helpers', () => {
  it('builds a Cloudflare query with the mirror prefix', () => {
    const { query, variables } = buildCloudflareQuery({ since: 'a', until: 'b' })
    expect(query).toContain('httpRequestsAdaptiveGroups')
    expect(query).toContain('requestSource: "eyeball"')
    expect(variables.path).toBe('/agent-archive/%')
  })

  it('surfaces Cloudflare errors', () => {
    expect(() => extractCloudflareGroups({ errors: [{ message: 'no dataset' }] })).toThrow(/no dataset/)
    expect(() => extractCloudflareGroups({ data: {} })).toThrow(/httpRequestsAdaptiveGroups/)
  })

  it('renders totals and semantics into Markdown', () => {
    const github = summarizeGithubReleases([{ tag_name: 'v0.2.0', assets: ASSETS }])
    const totals = createTotals()
    const markdown = buildMarkdown({
      github,
      mirror: { available: false, warning: 'no token' },
      window: { since: 'a', until: 'b' },
      generatedAt: 'now',
    })
    expect(markdown).toContain('| Windows | 110 | 25 | 135 |')
    expect(markdown).toContain('not** unique users')
    expect(markdown).toContain('Mirror statistics unavailable: no token')
    expect(formatBytes(1536)).toBe('1.5 KiB')
    expect(totals.platformTotal).toBe(0)
  })
})
