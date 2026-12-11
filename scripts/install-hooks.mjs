import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

// Vercel builds from a source archive without a working Git checkout, and the
// docs deployment has no use for commit hooks. Local installs keep them.
if (process.env.VERCEL || !existsSync('.git')) process.exit(0)

const result = spawnSync('pnpm', ['exec', 'lefthook', 'install'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
})

if (result.status !== 0) process.exit(result.status ?? 1)
