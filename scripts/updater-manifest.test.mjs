import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildUpdaterManifest, readReleaseNotes, UPDATER_ARTIFACTS } from './lib/updater-manifest.mjs'

const TAG = 'v0.2.2'

const ARTIFACT_NAMES = [
  'Agent.Archive_0.2.2_aarch64.app.tar.gz',
  'Agent.Archive_0.2.2_x64.app.tar.gz',
  'Agent.Archive_0.2.2_amd64.AppImage',
  'Agent.Archive_0.2.2_amd64.deb',
  'Agent.Archive-0.2.2-1.x86_64.rpm',
  'Agent.Archive_0.2.2_aarch64.AppImage',
  'Agent.Archive_0.2.2_arm64.deb',
  'Agent.Archive-0.2.2-1.aarch64.rpm',
  'Agent.Archive_0.2.2_x64-setup.exe',
  'Agent.Archive_0.2.2_x64_en-US.msi',
]

function fixture() {
  const assets = ARTIFACT_NAMES.flatMap((name, index) => [
    {
      name,
      apiUrl: `https://api.github.com/repos/OPBR/agent-archive/releases/assets/${100 + index}`,
    },
    {
      name: `${name}.sig`,
      apiUrl: `https://api.github.com/repos/OPBR/agent-archive/releases/assets/${200 + index}`,
    },
  ])
  const signatures = new Map(ARTIFACT_NAMES.map((name, index) => [`${name}.sig`, `signature-${index}\n`]))
  return { assets, signatures }
}

describe('updater manifest', () => {
  it('builds every platform entry with the matching artifact URL and signature', () => {
    const { assets, signatures } = fixture()
    const manifest = buildUpdaterManifest({
      tag: TAG,
      notes: 'Release notes',
      notesI18n: { en: 'English notes\n', zh: '中文更新说明\n' },
      pubDate: '2026-12-15T00:00:00.000Z',
      assets,
      signatures,
    })
    const expectedPlatforms = UPDATER_ARTIFACTS.reduce((count, item) => count + item.platforms.length, 0)
    expect(manifest.version).toBe('0.2.2')
    expect(manifest.notes).toBe('Release notes')
    expect(manifest.notes_i18n).toEqual({ en: 'English notes', zh: '中文更新说明' })
    expect(manifest.pub_date).toBe('2026-12-15T00:00:00.000Z')
    expect(Object.keys(manifest.platforms)).toHaveLength(expectedPlatforms)
    expect(new Set(Object.values(manifest.platforms).map((entry) => entry.url)).size).toBe(ARTIFACT_NAMES.length)
    expect(manifest.platforms['windows-x86_64'].url).toBe(
      'https://api.github.com/repos/OPBR/agent-archive/releases/assets/108',
    )
    expect(manifest.platforms['windows-x86_64'].signature).toBe('signature-8')
    expect(manifest.platforms['windows-x86_64-msi'].url).toBe(
      'https://api.github.com/repos/OPBR/agent-archive/releases/assets/109',
    )
    expect(manifest.platforms['darwin-aarch64'].url).toBe(
      'https://api.github.com/repos/OPBR/agent-archive/releases/assets/100',
    )
    expect(manifest.platforms['darwin-aarch64-app'].signature).toBe('signature-0')
  })

  it('fails when an updater artifact or signature is missing', () => {
    const { assets, signatures } = fixture()
    expect(() =>
      buildUpdaterManifest({
        tag: TAG,
        pubDate: '2026-12-15T00:00:00.000Z',
        assets: assets.filter((asset) => !asset.name.endsWith('_x64-setup.exe')),
        signatures,
      }),
    ).toThrow(/expected exactly one updater artifact ending with _x64-setup\.exe/)
    expect(() =>
      buildUpdaterManifest({
        tag: TAG,
        pubDate: '2026-12-15T00:00:00.000Z',
        assets,
        signatures: new Map(),
      }),
    ).toThrow(/missing signature/)
  })

  it('rejects incomplete localized notes', () => {
    const { assets, signatures } = fixture()
    expect(() =>
      buildUpdaterManifest({
        tag: TAG,
        notes: 'Release notes',
        notesI18n: { en: 'English only' },
        pubDate: '2026-12-15T00:00:00.000Z',
        assets,
        signatures,
      }),
    ).toThrow(/missing zh localized update notes/)
  })

  it('reads version-specific English and Chinese release notes', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-archive-notes-'))
    try {
      fs.mkdirSync(path.join(root, 'docs', 'releases'), { recursive: true })
      fs.mkdirSync(path.join(root, 'docs', 'zh', 'releases'), { recursive: true })
      fs.writeFileSync(path.join(root, 'docs', 'releases', 'v9.9.9.md'), '# Agent Archive v9.9.9\n\nEnglish body\n')
      fs.writeFileSync(path.join(root, 'docs', 'zh', 'releases', 'v9.9.9.md'), '# Agent Archive v9.9.9\n\n中文内容\n')
      expect(readReleaseNotes('v9.9.9', root)).toEqual({
        en: '# Agent Archive v9.9.9\n\nEnglish body',
        zh: '# Agent Archive v9.9.9\n\n中文内容',
      })
      expect(() => readReleaseNotes('v9.9.10', root)).toThrow(/missing en release notes/)
      fs.writeFileSync(path.join(root, 'docs', 'zh', 'releases', 'v9.9.9.md'), '# Wrong heading\n\n中文内容\n')
      expect(() => readReleaseNotes('v9.9.9', root)).toThrow(/must start with "# Agent Archive v9.9.9"/)
      expect(() => readReleaseNotes('latest', root)).toThrow(/invalid release tag/)
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })

  it('rejects duplicate artifacts and non-API asset URLs', () => {
    const { assets, signatures } = fixture()
    const duplicate = [...assets, { ...assets[0], name: 'Other_x64.app.tar.gz' }]
    expect(() =>
      buildUpdaterManifest({ tag: TAG, pubDate: '2026-12-15T00:00:00.000Z', assets: duplicate, signatures }),
    ).toThrow(/expected exactly one updater artifact ending with _x64\.app\.tar\.gz/)
    const noApi = assets.map((asset) => ({ ...asset, apiUrl: 'https://example.com/download' }))
    expect(() =>
      buildUpdaterManifest({ tag: TAG, pubDate: '2026-12-15T00:00:00.000Z', assets: noApi, signatures }),
    ).toThrow(/no GitHub API asset URL/)
  })
})
