// Builds a self-contained `aa` executable with Node's Single Executable
// Applications support. The desktop app bundles it as an externalBin sidecar
// so MCP client configuration can point at a stable local executable.
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { arch as hostArch, platform as hostPlatform, version as nodeVersion } from 'node:process'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

const require = createRequire(import.meta.url)
const { inject } = require('postject')

const root = resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const tauri = args.includes('--tauri')
const tripleArgIndex = args.indexOf('--target-triple')
const tripleArg = tripleArgIndex >= 0 ? args[tripleArgIndex + 1] : undefined

const buildDir = join(root, 'build-cli')
const distDir = join(root, 'dist-cli')
const ext = process.platform === 'win32' ? '.exe' : ''
const outFile = join(distDir, `aa${ext}`)

function detectTriple() {
  if (tripleArg) return tripleArg
  if (process.env.TAURI_ENV_TARGET_TRIPLE) return process.env.TAURI_ENV_TARGET_TRIPLE
  try {
    const out = execFileSync('rustc', ['-vV'], { encoding: 'utf8' })
    return out.match(/^host:\s*(\S+)/m)?.[1]
  } catch {
    return undefined
  }
}

function targetNodeArch(triple) {
  const first = triple?.split('-')[0]
  if (first === 'x86_64') return 'x64'
  if (first === 'aarch64') return 'arm64'
  return undefined
}

function targetTripleIsWindows(triple) {
  return triple?.includes('windows') ?? hostPlatform === 'win32'
}

/** Node SEA can only wrap a Node binary for the target architecture. */
async function nodeBinaryForTarget(triple) {
  const wanted = targetNodeArch(triple)
  if (!wanted || wanted === hostArch) return process.execPath
  const osName = hostPlatform === 'darwin' ? 'darwin' : hostPlatform === 'win32' ? 'win' : 'linux'
  const version = nodeVersion.startsWith('v') ? nodeVersion : `v${nodeVersion}`
  const archive = `node-${version}-${osName}-${wanted}.tar.gz`
  const url = `https://nodejs.org/dist/${version}/${archive}`
  const downloadDir = join(buildDir, 'node-target')
  mkdirSync(downloadDir, { recursive: true })
  const archivePath = join(downloadDir, archive)
  const response = await fetch(url)
  if (!response.ok) throw new Error(`could not download ${url}: HTTP ${response.status}`)
  writeFileSync(archivePath, Buffer.from(await response.arrayBuffer()))
  execFileSync('tar', ['-xzf', archivePath, '-C', downloadDir], { stdio: 'inherit' })
  const extracted = join(downloadDir, archive.replace(/\.tar\.gz$/, ''), 'bin', 'node')
  if (!existsSync(extracted)) throw new Error(`node binary missing after extraction: ${extracted}`)
  return extracted
}

rmSync(buildDir, { recursive: true, force: true })
rmSync(distDir, { recursive: true, force: true })
mkdirSync(buildDir, { recursive: true })
mkdirSync(distDir, { recursive: true })

const bundlePath = join(buildDir, 'aa.cjs')
await build({
  entryPoints: [join(root, 'cli', 'index.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  outfile: bundlePath,
  logLevel: 'warning',
  define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version) },
})

const blobPath = join(buildDir, 'aa.blob')
const seaConfigPath = join(buildDir, 'sea-config.json')
writeFileSync(
  seaConfigPath,
  JSON.stringify(
    {
      main: bundlePath,
      output: blobPath,
      disableExperimentalSEAWarning: true,
      useSnapshot: false,
      useCodeCache: false,
    },
    null,
    2,
  ),
)

execFileSync(process.execPath, ['--experimental-sea-config', seaConfigPath], { stdio: 'inherit' })
const triple = detectTriple()
const nodeBinary = await nodeBinaryForTarget(triple)
copyFileSync(nodeBinary, outFile)

const targetIsDarwin = triple?.includes('apple-darwin') ?? hostPlatform === 'darwin'
if (targetIsDarwin) {
  try {
    execFileSync('codesign', ['--remove-signature', outFile], { stdio: 'ignore' })
  } catch {
    // The copied node binary may be unsigned or not signed in a way that
    // codesign can read; injection still works.
  }
}

await inject(outFile, 'NODE_SEA_BLOB', readFileSync(blobPath), {
  sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
  overwrite: true,
})

if (targetIsDarwin) {
  try {
    execFileSync('codesign', ['--sign', '-', outFile], { stdio: 'ignore' })
  } catch {
    // Ad-hoc signing is best effort; unsigned macOS builds still work with
    // the documented quarantine workaround.
  }
}

if (tauri && triple) {
  const binariesDir = join(root, 'src-tauri', 'binaries')
  mkdirSync(binariesDir, { recursive: true })
  const sidecarExt = targetTripleIsWindows(triple) ? '.exe' : ''
  const sidecar = join(binariesDir, `aa-${triple}${sidecarExt}`)
  copyFileSync(outFile, sidecar)
  console.log(`CLI sidecar: ${sidecar}`)
}

if (!existsSync(outFile)) throw new Error('CLI build did not produce an executable')
console.log(`Built CLI: ${outFile}`)
