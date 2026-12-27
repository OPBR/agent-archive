import { describe, expect, it } from 'vitest'
import { renderHomebrewCask, renderScoopManifest, renderWingetFiles } from './release-packages.mjs'

describe('package manifests', () => {
  it('renders a Scoop manifest for the Windows portable zip', () => {
    const manifest = JSON.parse(
      renderScoopManifest({
        version: '0.3.1',
        tag: 'v0.3.1',
        portableZip: 'agent-archive-0.3.1-windows-x64-portable.zip',
        hash: 'abc123',
      }),
    )
    expect(manifest.version).toBe('0.3.1')
    expect(manifest.architecture['64bit'].url).toContain(
      '/releases/download/v0.3.1/agent-archive-0.3.1-windows-x64-portable.zip',
    )
    expect(manifest.architecture['64bit'].hash).toBe('abc123')
    expect(manifest.bin).toBe('aa.exe')
  })

  it('renders a Homebrew cask with per-architecture hashes and unsigned caveat', () => {
    const cask = renderHomebrewCask({ version: '0.3.1', armHash: 'armhash', intelHash: 'intelhash' })
    expect(cask).toContain('sha256 arm:   "armhash"')
    expect(cask).toContain('intel: "intelhash"')
    expect(cask).toContain('Agent.Archive_#{version}_#{arch}.dmg')
    expect(cask).toContain('xattr -dr com.apple.quarantine')
    expect(cask).toContain('postflight do')
    expect(cask).toContain('system_command "/usr/bin/xattr"')
    expect(cask).toContain('app "Agent Archive.app"')
  })

  it('renders the three winget manifest files', () => {
    const files = renderWingetFiles({
      version: '0.3.1',
      tag: 'v0.3.1',
      installerName: 'Agent.Archive_0.3.1_x64-setup.exe',
      installerHash: 'deadbeef',
      releaseDate: '2026-12-18',
      notes: 'Release notes line',
    })
    expect(files).toHaveLength(3)
    expect(files.map((file) => file.path)).toEqual([
      'manifests/o/OPBR/AgentArchive/0.3.1/OPBR.AgentArchive.yaml',
      'manifests/o/OPBR/AgentArchive/0.3.1/OPBR.AgentArchive.locale.en-US.yaml',
      'manifests/o/OPBR/AgentArchive/0.3.1/OPBR.AgentArchive.installer.yaml',
    ])
    const installer = files.find((file) => file.path.endsWith('.installer.yaml'))?.content
    expect(installer).toContain('InstallerSha256: deadbeef')
    expect(installer).toContain('InstallerUrl: https://github.com/OPBR/agent-archive/releases/download/v0.3.1/')
    expect(installer).toContain('InstallerType: nullsoft')
  })
})
