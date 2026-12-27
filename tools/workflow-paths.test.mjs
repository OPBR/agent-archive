import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const workflows = new URL('../.github/workflows/', import.meta.url)
const root = new URL('../', import.meta.url)

describe('GitHub Actions maintenance commands', () => {
  it('resolves Node entry points from the repository root', () => {
    const paths = new Set()
    for (const name of readdirSync(workflows).filter((file) => /\.ya?ml$/.test(file))) {
      const yaml = readFileSync(new URL(name, workflows), 'utf8')
      for (const [, path] of yaml.matchAll(/\bnode\s+((?:scripts|tools)\/[\w./-]+\.mjs)\b/g)) {
        expect(existsSync(new URL(path, root)), `${name} references missing ${path}`).toBe(true)
        paths.add(path)
      }
    }
    expect(paths.size).toBeGreaterThan(0)
  })
})
