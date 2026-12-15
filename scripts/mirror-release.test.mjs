import { describe, expect, it } from 'vitest'
import {
  assetIdFromApiUrl,
  cacheControlFor,
  contentTypeFor,
  indexAssets,
  normalizePrefix,
  objectKey,
  publicUrl,
  rewriteManifest,
  selectAliases,
  validateManifest,
} from './lib/mirror-release.mjs'

const BASE_URL = 'https://dl.opbr.xyz'
const PREFIX = 'agent-archive'
const TAG = 'v0.1.1'

const ASSETS = [
  {
    name: 'Agent.Archive_0.1.1_x64-setup.exe',
    apiUrl: 'https://api.github.com/repos/OPBR/agent-archive/releases/assets/101',
    size: 1001,
  },
  {
    name: 'Agent.Archive_0.1.1_x64-setup.exe.sig',
    apiUrl: 'https://api.github.com/repos/OPBR/agent-archive/releases/assets/201',
    size: 101,
  },
  {
    name: 'Agent.Archive_0.1.1_x64_en-US.msi',
    apiUrl: 'https://api.github.com/repos/OPBR/agent-archive/releases/assets/102',
    size: 1002,
  },
  {
    name: 'Agent.Archive_0.1.1_x64_en-US.msi.sig',
    apiUrl: 'https://api.github.com/repos/OPBR/agent-archive/releases/assets/202',
    size: 102,
  },
  {
    name: 'Agent.Archive_0.1.1_aarch64.dmg',
    apiUrl: 'https://api.github.com/repos/OPBR/agent-archive/releases/assets/103',
    size: 1003,
  },
  {
    name: 'Agent.Archive_0.1.1_aarch64.dmg.sig',
    apiUrl: 'https://api.github.com/repos/OPBR/agent-archive/releases/assets/203',
    size: 103,
  },
  {
    name: 'Agent.Archive_0.1.1_x64.dmg',
    apiUrl: 'https://api.github.com/repos/OPBR/agent-archive/releases/assets/104',
    size: 1004,
  },
  {
    name: 'Agent.Archive_0.1.1_x64.dmg.sig',
    apiUrl: 'https://api.github.com/repos/OPBR/agent-archive/releases/assets/204',
    size: 104,
  },
  {
    name: 'Agent.Archive_0.1.1_amd64.AppImage',
    apiUrl: 'https://api.github.com/repos/OPBR/agent-archive/releases/assets/105',
    size: 1005,
  },
  {
    name: 'Agent.Archive_0.1.1_amd64.AppImage.sig',
    apiUrl: 'https://api.github.com/repos/OPBR/agent-archive/releases/assets/205',
    size: 105,
  },
  {
    name: 'Agent.Archive_0.1.1_aarch64.AppImage',
    apiUrl: 'https://api.github.com/repos/OPBR/agent-archive/releases/assets/106',
    size: 1006,
  },
  {
    name: 'Agent.Archive_0.1.1_amd64.deb',
    apiUrl: 'https://api.github.com/repos/OPBR/agent-archive/releases/assets/107',
    size: 1007,
  },
  {
    name: 'Agent.Archive_0.1.1_arm64.deb',
    apiUrl: 'https://api.github.com/repos/OPBR/agent-archive/releases/assets/108',
    size: 1008,
  },
  {
    name: 'Agent.Archive-0.1.1-1.x86_64.rpm',
    apiUrl: 'https://api.github.com/repos/OPBR/agent-archive/releases/assets/109',
    size: 1009,
  },
  {
    name: 'Agent.Archive-0.1.1-1.aarch64.rpm',
    apiUrl: 'https://api.github.com/repos/OPBR/agent-archive/releases/assets/110',
    size: 1010,
  },
]

const PLATFORM_ASSETS = {
  'darwin-aarch64': 103,
  'darwin-aarch64-app': 103,
  'darwin-x86_64': 104,
  'darwin-x86_64-app': 104,
  'linux-aarch64': 106,
  'linux-aarch64-appimage': 106,
  'linux-aarch64-deb': 108,
  'linux-aarch64-rpm': 110,
  'linux-x86_64': 105,
  'linux-x86_64-appimage': 105,
  'linux-x86_64-deb': 107,
  'linux-x86_64-rpm': 109,
  'windows-x86_64': 101,
  'windows-x86_64-msi': 102,
  'windows-x86_64-nsis': 101,
}

function fixtureManifest() {
  const platforms = {}
  for (const [platform, id] of Object.entries(PLATFORM_ASSETS)) {
    platforms[platform] = {
      signature: `sig-${id}`,
      url: `https://api.github.com/repos/OPBR/agent-archive/releases/assets/${id}`,
    }
  }
  return {
    version: '0.1.1',
    notes: 'release notes',
    notes_i18n: { en: 'release notes', zh: '版本说明' },
    pub_date: '2026-12-12T12:00:00Z',
    platforms,
  }
}

function idToName() {
  const map = new Map()
  for (const asset of ASSETS) {
    const id = assetIdFromApiUrl(asset.apiUrl)
    if (id) map.set(id, asset.name)
  }
  return map
}

describe('mirror-release helpers', () => {
  it('extracts GitHub asset ids', () => {
    expect(assetIdFromApiUrl('https://api.github.com/repos/OPBR/agent-archive/releases/assets/123')).toBe('123')
    expect(assetIdFromApiUrl('https://api.github.com/repos/OPBR/agent-archive/releases/assets/123?x=1')).toBe('123')
    expect(assetIdFromApiUrl('https://example.com/file.exe')).toBeNull()
  })

  it('builds prefixed object keys and public URLs', () => {
    expect(objectKey('manifest', TAG, '', PREFIX)).toBe('agent-archive/latest.json')
    expect(objectKey('release', TAG, 'a b.exe', PREFIX)).toBe('agent-archive/releases/v0.1.1/a b.exe')
    expect(objectKey('alias', TAG, 'windows-x64.exe', PREFIX)).toBe('agent-archive/latest/windows-x64.exe')
    expect(publicUrl(BASE_URL, 'agent-archive/releases/v0.1.1/a b.exe')).toBe(
      'https://dl.opbr.xyz/agent-archive/releases/v0.1.1/a%20b.exe',
    )
    expect(publicUrl(`${BASE_URL}/`, 'agent-archive/latest.json')).toBe('https://dl.opbr.xyz/agent-archive/latest.json')
  })

  it('rejects unsafe prefixes', () => {
    expect(() => normalizePrefix('../agent')).toThrow(/unsafe/)
    expect(normalizePrefix('/apps/agent-archive/')).toBe('apps/agent-archive')
  })

  it('indexes assets by id and name', () => {
    const { byId, byName } = indexAssets(ASSETS)
    expect(byId.get('101')?.name).toBe('Agent.Archive_0.1.1_x64-setup.exe')
    expect(byName.get('Agent.Archive_0.1.1_x64.dmg')?.size).toBe(1004)
  })

  it('rewrites every platform URL and preserves signatures and metadata', () => {
    const original = fixtureManifest()
    const rewritten = rewriteManifest(original, {
      idToName: idToName(),
      baseUrl: BASE_URL,
      tag: TAG,
      prefix: PREFIX,
    })
    expect(Object.keys(rewritten.platforms)).toHaveLength(15)
    expect(rewritten.version).toBe(original.version)
    expect(rewritten.notes).toBe(original.notes)
    expect(rewritten.notes_i18n).toEqual(original.notes_i18n)
    expect(rewritten.pub_date).toBe(original.pub_date)
    for (const [platform, entry] of Object.entries(rewritten.platforms)) {
      const originalEntry = original.platforms[platform]
      expect(entry.signature).toBe(originalEntry.signature)
      expect(entry.url).toBe(
        `https://dl.opbr.xyz/agent-archive/releases/v0.1.1/${ASSETS.find((asset) => asset.apiUrl.endsWith(`/${PLATFORM_ASSETS[platform]}`)).name}`,
      )
    }
    expect(original.platforms['windows-x86_64'].url).toContain('/assets/101')
  })

  it('is idempotent for URLs already on the mirror prefix', () => {
    const manifest = fixtureManifest()
    manifest.platforms['windows-x86_64'].url =
      'https://dl.opbr.xyz/agent-archive/releases/v0.1.1/Agent.Archive_0.1.1_x64-setup.exe'
    const rewritten = rewriteManifest(manifest, {
      idToName: idToName(),
      baseUrl: BASE_URL,
      tag: TAG,
      prefix: PREFIX,
    })
    expect(rewritten.platforms['windows-x86_64'].url).toBe(manifest.platforms['windows-x86_64'].url)
  })

  it('fails before writing when an asset id is unknown', () => {
    const manifest = fixtureManifest()
    manifest.platforms['windows-x86_64'].url = 'https://api.github.com/repos/OPBR/agent-archive/releases/assets/999'
    expect(() =>
      rewriteManifest(manifest, { idToName: idToName(), baseUrl: BASE_URL, tag: TAG, prefix: PREFIX }),
    ).toThrow(/asset id 999/)
  })

  it('fails on unsupported manifest URLs', () => {
    const manifest = fixtureManifest()
    manifest.platforms['windows-x86_64'].url = 'https://example.com/Agent.Archive.exe'
    expect(() =>
      rewriteManifest(manifest, { idToName: idToName(), baseUrl: BASE_URL, tag: TAG, prefix: PREFIX }),
    ).toThrow(/unsupported URL/)
  })

  it('selects all ten stable aliases and ignores signatures', () => {
    const aliases = selectAliases(ASSETS.map((asset) => asset.name))
    expect(aliases).toHaveLength(10)
    expect(aliases).toContainEqual({
      sourceName: 'Agent.Archive_0.1.1_x64-setup.exe',
      alias: 'windows-x64-setup.exe',
    })
    expect(aliases).toContainEqual({
      sourceName: 'Agent.Archive-0.1.1-1.x86_64.rpm',
      alias: 'linux-x64.rpm',
    })
    expect(aliases).toContainEqual({
      sourceName: 'Agent.Archive-0.1.1-1.aarch64.rpm',
      alias: 'linux-arm64.rpm',
    })
  })

  it('fails when an expected installer is missing', () => {
    expect(() => selectAliases(['Agent.Archive_0.1.1_x64-setup.exe'])).toThrow(/expected exactly one asset/)
  })

  it('maps content types and cache policies', () => {
    expect(contentTypeFor('x.exe')).toBe('application/vnd.microsoft.portable-executable')
    expect(contentTypeFor('x.msi')).toBe('application/x-msi')
    expect(contentTypeFor('x.dmg')).toBe('application/x-apple-diskimage')
    expect(contentTypeFor('x.AppImage')).toBe('application/octet-stream')
    expect(contentTypeFor('x.deb')).toBe('application/vnd.debian.binary-package')
    expect(contentTypeFor('x.rpm')).toBe('application/x-rpm')
    expect(contentTypeFor('x.tar.gz')).toBe('application/gzip')
    expect(contentTypeFor('x.sig')).toBe('text/plain; charset=utf-8')
    expect(contentTypeFor('latest.json')).toBe('application/json; charset=utf-8')
    expect(cacheControlFor('manifest')).toBe('no-cache, max-age=60')
    expect(cacheControlFor('release')).toBe('public, max-age=31536000, immutable')
    expect(cacheControlFor('alias')).toBe('public, max-age=300')
  })

  it('validates manifest version, platforms and signatures', () => {
    const manifest = fixtureManifest()
    expect(validateManifest(manifest, TAG)).toBe(true)
    expect(() => validateManifest(manifest, 'v0.1.2')).toThrow(/does not match/)
    const noSignature = fixtureManifest()
    noSignature.platforms['windows-x86_64'].signature = ''
    expect(() => validateManifest(noSignature, TAG)).toThrow(/no signature/)
    const empty = fixtureManifest()
    empty.platforms = {}
    expect(() => validateManifest(empty, TAG)).toThrow(/must not be empty/)
  })
})
