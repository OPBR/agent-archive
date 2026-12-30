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

  it('uses the desktop to launch only the installed executable after MSI setup and updates', () => {
    const template = new URL(`../src-tauri/${windows.bundle.windows.wix.template}`, import.meta.url)
    const wix = readFileSync(template, 'utf8').replace(/<!--[\s\S]*?-->/g, '')
    const actions = wix.match(/<CustomAction\s+Id="LaunchApplication"[^>]*>/g) ?? []
    expect(actions).toHaveLength(1)
    expect(actions[0]).toContain('Impersonate="yes"')
    expect(actions[0]).toContain('Directory="INSTALLDIR"')
    expect(actions[0]).toContain('ExeCommand="&quot;[WindowsFolder]explorer.exe&quot; &quot;[#Path]&quot;"')
    expect(wix).toContain('<File Id="Path" Source="{{main_binary_path}}"')
    expect(wix).toContain(
      'Event="DoAction" Value="LaunchApplication">WIXUI_EXITDIALOGOPTIONALCHECKBOX = 1 and NOT Installed',
    )
    expect(wix).toContain('Action="LaunchApplication" After="InstallFinalize">AUTOLAUNCHAPP AND NOT Installed')
  })
})
