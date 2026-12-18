#!/usr/bin/env node
// Builds and uploads the extra release assets that Tauri's bundler does not
// produce: a standalone `aa` CLI binary per platform and a Windows portable
// zip for Scoop.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const args = process.argv.slice(2)
function arg(name) {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}
const triple = arg('--triple')
const tag = arg('--tag')
if (!triple || !tag) throw new Error('usage: release-extras.mjs --triple <triple> --tag <tag>')

const arch = triple.startsWith('aarch64') ? 'arm64' : 'x64'
const isWindows = triple.includes('windows')
const isMac = triple.includes('apple-darwin')
const platform = isWindows ? 'windows' : isMac ? 'macos' : 'linux'
const exe = isWindows ? '.exe' : ''
const version = tag.replace(/^v/, '')

function firstExisting(candidates) {
  return candidates.find((file) => {
    try {
      return statSync(file).isFile()
    } catch {
      return false
    }
  })
}

function targetDir() {
  const candidates = [
    path.join(root, 'src-tauri', 'target', triple, 'release'),
    path.join(root, 'src-tauri', 'target', 'release'),
  ]
  return candidates.find((dir) => {
    try {
      return statSync(dir).isDirectory()
    } catch {
      return false
    }
  })
}

const dir = targetDir()
if (!dir) throw new Error('could not find Cargo release target directory')

const aaBinary = firstExisting([
  path.join(dir, `aa${exe}`),
  path.join(root, 'src-tauri', 'target', triple, 'release', `aa${exe}`),
  path.join(root, 'src-tauri', 'target', 'release', `aa${exe}`),
])
if (!aaBinary) throw new Error('standalone aa binary was not built')

const outDir = path.join(root, 'release-extra')
rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })

const cliName = `aa-${platform}-${arch}${exe}`
const cliPath = path.join(outDir, cliName)
copyFileSync(aaBinary, cliPath)
upload([cliPath])
console.log(`Uploaded ${cliName}`)

if (isWindows) {
  const appCandidates = [
    path.join(dir, 'agent-archive.exe'),
    path.join(dir, 'Agent Archive.exe'),
    ...readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith('.exe') && name.toLowerCase() !== 'aa.exe')
      .map((name) => path.join(dir, name)),
  ]
  const appBinary = firstExisting(appCandidates)
  if (!appBinary) throw new Error('Windows application executable was not found')
  const staging = path.join(outDir, 'portable')
  mkdirSync(staging, { recursive: true })
  copyFileSync(appBinary, path.join(staging, 'Agent Archive.exe'))
  copyFileSync(aaBinary, path.join(staging, 'aa.exe'))
  const zipName = `agent-archive-${version}-windows-x64-portable.zip`
  const zipPath = path.join(outDir, zipName)
  execFileSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path '${staging.replace(/'/g, "''")}\\*' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`,
    ],
    { stdio: 'inherit' },
  )
  if (!existsSync(zipPath)) throw new Error('portable zip was not created')
  upload([zipPath])
  console.log(`Uploaded ${zipName}`)
}

function upload(files) {
  execFileSync('gh', ['release', 'upload', tag, ...files, '--clobber'], {
    stdio: 'inherit',
    env: process.env,
  })
}
