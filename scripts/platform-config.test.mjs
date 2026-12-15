import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const readJson = (relative) => JSON.parse(readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8'))

const base = readJson('../src-tauri/tauri.conf.json')
const windows = readJson('../src-tauri/tauri.windows.conf.json')

describe('Windows platform config', () => {
  it('mirrors the base window geometry and title without drifting', () => {
    expect(base.app.windows).toHaveLength(1)
    expect(windows.app.windows).toHaveLength(1)
    const { decorations, ...windowsWindow } = windows.app.windows[0]
    expect(decorations).toBe(false)
    expect(windowsWindow).toEqual(base.app.windows[0])
  })

  it('only disables native decorations on Windows', () => {
    expect(base.app.windows[0].decorations).toBeUndefined()
    expect(windows.app.windows[0].label ?? base.app.windows[0].label ?? 'main').toBe('main')
  })
})
