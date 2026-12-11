// Fails when the app version diverges between package.json,
// src-tauri/tauri.conf.json and src-tauri/Cargo.toml. Run via `pnpm versions:check`.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const conf = JSON.parse(readFileSync(resolve(root, 'src-tauri/tauri.conf.json'), 'utf8'))
const cargo = readFileSync(resolve(root, 'src-tauri/Cargo.toml'), 'utf8')
const cargoVersion = cargo.match(/^version\s*=\s*"([^"]+)"/m)?.[1]

const versions = {
  'package.json': pkg.version,
  'src-tauri/tauri.conf.json': conf.version,
  'src-tauri/Cargo.toml': cargoVersion,
}

const unique = new Set(Object.values(versions))
if (unique.size !== 1 || [...unique][0] === undefined) {
  console.error('Version mismatch between package.json, tauri.conf.json and Cargo.toml:')
  console.error(versions)
  process.exit(1)
}

console.log(`versions:check ok (${pkg.version})`)
