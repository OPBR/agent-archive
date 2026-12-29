// The website SVG is the master artwork. Run pnpm icon to regenerate all platforms.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cli = createRequire(import.meta.url).resolve('@tauri-apps/cli/tauri.js')
const out = mkdtempSync(join(tmpdir(), 'agent-archive-icon-'))
try {
  execFileSync(process.execPath, [cli, 'icon', 'docs/public/icon.svg', '-o', out, '-p', '1024', '-p', '128'], {
    stdio: 'inherit',
  })
  copyFileSync(join(out, '1024x1024.png'), 'src-tauri/app-icon.png')
  copyFileSync(join(out, '128x128.png'), 'public/logo.png')
} finally {
  rmSync(out, { recursive: true, force: true })
}
