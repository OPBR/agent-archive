#!/usr/bin/env node
// Generates and publishes package-manager manifests after a GitHub Release is
// published: Scoop bucket, Homebrew tap and winget manifest PR.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = 'OPBR/agent-archive'
const SCOOP_REPO = 'OPBR/scoop-bucket'
const HOMEBREW_REPO = 'OPBR/homebrew-tap'
const WINGET_UPSTREAM = 'microsoft/winget-pkgs'
const WINGET_DEFAULT_FORK = 'OPBR/winget-pkgs'
const MANIFEST_VERSION = '1.10.0'

function gh(args, options = {}) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    stdio: options.inherit ? ['ignore', 'inherit', 'inherit'] : ['ignore', 'pipe', 'pipe'],
    env: options.env ? { ...process.env, ...options.env } : process.env,
  })
}

async function api(method, route, body, token) {
  const response = await fetch(`https://api.github.com/${route}`, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const text = await response.text()
  const data = text ? JSON.parse(text) : null
  if (!response.ok) {
    throw new Error(`GitHub API ${method} ${route} failed (${response.status}): ${text.slice(0, 500)}`)
  }
  return data
}

async function putFile(repo, filePath, content, message, token, branch) {
  let sha
  try {
    const query = branch ? `?ref=${encodeURIComponent(branch)}` : ''
    const existing = await api('GET', `repos/${repo}/contents/${filePath}${query}`, null, token)
    sha = existing?.sha
  } catch (error) {
    if (!String(error.message).includes('(404)')) throw error
  }
  await api(
    'PUT',
    `repos/${repo}/contents/${filePath}`,
    {
      message,
      content: Buffer.from(content, 'utf8').toString('base64'),
      ...(branch ? { branch } : {}),
      ...(sha ? { sha } : {}),
    },
    token,
  )
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

function findFile(dir, predicate, label) {
  const matches = readdirSync(dir).filter(predicate)
  if (matches.length !== 1) {
    throw new Error(`expected exactly one ${label} asset, found ${matches.length}`)
  }
  return path.join(dir, matches[0])
}

export function renderScoopManifest({ version, tag, portableZip, hash }) {
  return `${JSON.stringify(
    {
      version,
      description: 'Local-first archive for AI coding-agent conversations',
      homepage: 'https://archive.opbr.xyz',
      license: 'MIT',
      architecture: {
        '64bit': {
          url: `https://github.com/${REPO}/releases/download/${tag}/${portableZip}`,
          hash,
        },
      },
      bin: 'aa.exe',
      shortcuts: [['Agent Archive.exe', 'Agent Archive']],
      checkver: { github: `https://github.com/${REPO}` },
      autoupdate: {
        architecture: {
          '64bit': {
            url: `https://github.com/${REPO}/releases/download/v$version/agent-archive-$version-windows-x64-portable.zip`,
          },
        },
      },
    },
    null,
    2,
  )}\n`
}

export function renderHomebrewCask({ version, armHash, intelHash }) {
  return `cask "agent-archive" do
  arch arm: "aarch64", intel: "x64"

  version "${version}"
  sha256 arm:   "${armHash}",
         intel: "${intelHash}"

  url "https://github.com/${REPO}/releases/download/v#{version}/Agent.Archive_#{version}_#{arch}.dmg"
  name "Agent Archive"
  desc "Local-first archive for AI coding-agent conversations"
  homepage "https://archive.opbr.xyz"

  app "Agent Archive.app"

  postflight do
    system_command "/usr/bin/xattr",
                   args:         ["-dr", "com.apple.quarantine", "#{appdir}/Agent Archive.app"],
                   must_succeed: false
  end

  caveats <<~EOS
    Agent Archive is not currently code-signed or notarized. Homebrew clears
    the quarantine flag for this app so it can open without the "damaged"
    warning. Direct DMG downloads still need:
      xattr -dr com.apple.quarantine "/Applications/Agent Archive.app"
  EOS

  zap trash: [
    "~/Library/Application Support/dev.agentarchive.app",
    "~/Library/Caches/dev.agentarchive.app",
    "~/Library/WebKit/dev.agentarchive.app",
    "~/Library/Preferences/dev.agentarchive.app.plist",
    "~/Library/Saved Application State/dev.agentarchive.app.savedState",
  ]
end
`
}

export function renderWingetFiles({ version, tag, installerName, installerHash, releaseDate, notes }) {
  const installerUrl = `https://github.com/${REPO}/releases/download/${tag}/${installerName}`
  const folder = `manifests/o/OPBR/AgentArchive/${version}`
  const versionYaml = `# yaml-language-server: $schema=https://aka.ms/winget-manifest.version.${MANIFEST_VERSION}.schema.json
PackageIdentifier: OPBR.AgentArchive
PackageVersion: ${version}
DefaultLocale: en-US
ManifestType: version
ManifestVersion: ${MANIFEST_VERSION}
`
  const localeYaml = `# yaml-language-server: $schema=https://aka.ms/winget-manifest.defaultLocale.${MANIFEST_VERSION}.schema.json
PackageIdentifier: OPBR.AgentArchive
PackageVersion: ${version}
PackageLocale: en-US
Publisher: OPBR
PublisherUrl: https://github.com/OPBR
PublisherSupportUrl: https://github.com/${REPO}/issues
PrivacyUrl: https://archive.opbr.xyz/guide/privacy
Author: Agent Archive contributors
PackageName: Agent Archive
PackageUrl: https://archive.opbr.xyz
License: MIT
LicenseUrl: https://github.com/${REPO}/blob/main/LICENSE
Copyright: Copyright (c) 2026 Agent Archive contributors
ShortDescription: Local-first archive for AI coding-agent conversations
Description: Search, resume and export local Claude Code, Codex, Grok Build, OpenCode, Kimi Code, Gemini CLI and GitHub Copilot CLI session logs without cloud, telemetry or writes to source logs.
Tags:
- ai-agents
- claude-code
- codex
- developer-tools
- local-first
- mcp
- privacy
ReleaseNotes: ${JSON.stringify(notes || `Agent Archive ${tag}`)}
ReleaseNotesUrl: https://github.com/${REPO}/releases/tag/${tag}
ManifestType: defaultLocale
ManifestVersion: ${MANIFEST_VERSION}
`
  const installerYaml = `# yaml-language-server: $schema=https://aka.ms/winget-manifest.installer.${MANIFEST_VERSION}.schema.json
PackageIdentifier: OPBR.AgentArchive
PackageVersion: ${version}
InstallerLocale: en-US
Platform:
- Windows.Desktop
MinimumOSVersion: 10.0.17763.0
InstallerType: nullsoft
Scope: user
InstallModes:
- interactive
- silent
UpgradeBehavior: install
ReleaseDate: ${releaseDate}
Installers:
- Architecture: x64
  InstallerUrl: ${installerUrl}
  InstallerSha256: ${installerHash}
  InstallerSwitches:
    Silent: /S
ManifestType: installer
ManifestVersion: ${MANIFEST_VERSION}
`
  return [
    { path: `${folder}/OPBR.AgentArchive.yaml`, content: versionYaml },
    { path: `${folder}/OPBR.AgentArchive.locale.en-US.yaml`, content: localeYaml },
    { path: `${folder}/OPBR.AgentArchive.installer.yaml`, content: installerYaml },
  ]
}

async function publishWinget({ version, tag, files, releaseDate }) {
  const token = process.env.WINGET_TOKEN
  if (!token) throw new Error('WINGET_TOKEN is not set')
  const fork = process.env.WINGET_FORK || WINGET_DEFAULT_FORK
  const forkOwner = fork.split('/')[0]
  const branch = `agent-archive-${version}`

  // Best-effort sync of the fork's master before creating the update branch.
  try {
    await api('POST', `repos/${fork}/merge-upstream`, { branch: 'master' }, token)
  } catch (error) {
    console.warn(`fork sync skipped: ${error.message}`)
  }
  const forkRef = await api('GET', `repos/${fork}/git/ref/heads/master`, null, token)
  const baseSha = forkRef.object.sha
  let branchExists = true
  try {
    await api('GET', `repos/${fork}/git/ref/heads/${branch}`, null, token)
  } catch {
    branchExists = false
  }
  if (!branchExists) {
    await api('POST', `repos/${fork}/git/refs`, { ref: `refs/heads/${branch}`, sha: baseSha }, token)
  }
  const now = new Date().toISOString().slice(0, 10)
  for (const file of files) {
    await putFile(fork, file.path, file.content, `Add Agent Archive ${version}`, token, branch)
  }
  const existingPulls = await api(
    'GET',
    `repos/${WINGET_UPSTREAM}/pulls?head=${encodeURIComponent(`${forkOwner}:${branch}`)}&state=open`,
    null,
    token,
  )
  if (existingPulls.length > 0) {
    console.log(`winget PR already open: ${existingPulls[0].html_url}`)
    return
  }
  const pr = await api(
    'POST',
    `repos/${WINGET_UPSTREAM}/pulls`,
    {
      title: `Add OPBR.AgentArchive version ${version}`,
      head: `${forkOwner}:${branch}`,
      base: 'master',
      body: `Automated manifest update for Agent Archive ${version}.\n\nRelease: https://github.com/${REPO}/releases/tag/${tag}\nRelease date: ${releaseDate || now}`,
    },
    token,
  )
  console.log(`winget PR: ${pr.html_url}`)
}

async function main() {
  const args = process.argv.slice(2)
  const tagIndex = args.indexOf('--tag')
  const tag = tagIndex >= 0 ? args[tagIndex + 1] : undefined
  const dryRun = args.includes('--dry-run')
  const assetsDirIndex = args.indexOf('--assets-dir')
  const assetsDir = assetsDirIndex >= 0 ? args[assetsDirIndex + 1] : undefined
  if (!tag) throw new Error('usage: release-packages.mjs --tag <tag> [--dry-run] [--assets-dir <dir>]')
  const version = tag.replace(/^v/, '')

  let dir = assetsDir
  let ownsDir = false
  if (!dir) {
    dir = mkdtempSync(path.join(tmpdir(), 'agent-archive-packages-'))
    ownsDir = true
    for (const pattern of ['*_x64-setup.exe', '*_aarch64.dmg', '*_x64.dmg', '*-windows-x64-portable.zip']) {
      try {
        gh(['release', 'download', tag, '--dir', dir, '--pattern', pattern, '--clobber'], { inherit: false })
      } catch {
        /* missing assets are reported below with clearer labels */
      }
    }
  }
  try {
    const setupExe = findFile(dir, (name) => name.endsWith('_x64-setup.exe'), 'Windows setup executable')
    const armDmg = findFile(dir, (name) => name.endsWith('_aarch64.dmg'), 'macOS arm64 dmg')
    const intelDmg = findFile(dir, (name) => name.endsWith('_x64.dmg'), 'macOS Intel dmg')
    const portableZip = findFile(dir, (name) => name.endsWith('-windows-x64-portable.zip'), 'Windows portable zip')
    const notes = extractReleaseNotes(tag)
    const scoopManifest = renderScoopManifest({
      version,
      tag,
      portableZip: path.basename(portableZip),
      hash: sha256(portableZip),
    })
    const cask = renderHomebrewCask({
      version,
      armHash: sha256(armDmg),
      intelHash: sha256(intelDmg),
    })
    const releaseDate = new Date().toISOString().slice(0, 10)
    const wingetFiles = renderWingetFiles({
      version,
      tag,
      installerName: path.basename(setupExe),
      installerHash: sha256(setupExe),
      releaseDate,
      notes,
    })

    if (dryRun) {
      const preview = path.join(process.cwd(), 'dist-manifests')
      rmSync(preview, { recursive: true, force: true })
      mkdirSync(preview, { recursive: true })
      writeFileSync(path.join(preview, 'agent-archive.json'), scoopManifest)
      writeFileSync(path.join(preview, 'agent-archive.rb'), cask)
      for (const file of wingetFiles) {
        const target = path.join(preview, file.path)
        mkdirSync(path.dirname(target), { recursive: true })
        writeFileSync(target, file.content)
      }
      console.log(`Manifests written to ${preview}`)
      return
    }

    const botToken = process.env.RELEASE_BOT_TOKEN
    if (!botToken) throw new Error('RELEASE_BOT_TOKEN is not set')
    await putFile(
      SCOOP_REPO,
      'bucket/agent-archive.json',
      scoopManifest,
      `Update agent-archive to v${version}`,
      botToken,
    )
    await putFile(HOMEBREW_REPO, 'Casks/agent-archive.rb', cask, `Update agent-archive to v${version}`, botToken)
    await publishWinget({ version, tag, files: wingetFiles, releaseDate })
  } finally {
    if (ownsDir) rmSync(dir, { recursive: true, force: true })
  }
}

function extractReleaseNotes(tag) {
  const file = path.join(process.cwd(), 'docs', 'releases', `${tag}.md`)
  if (!existsSync(file)) return `Agent Archive ${tag}`
  const line = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find((item) => item && !item.startsWith('#') && !item.startsWith('Released '))
  return line || `Agent Archive ${tag}`
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
