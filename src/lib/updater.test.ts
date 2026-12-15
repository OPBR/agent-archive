// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  check: vi.fn<(options?: unknown) => Promise<unknown>>(),
  relaunch: vi.fn<() => Promise<void>>(),
}))

vi.mock('@tauri-apps/plugin-updater', () => ({ check: mocks.check }))
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: mocks.relaunch }))

import { checkForUpdate } from './updater'

beforeEach(() => {
  vi.resetAllMocks()
  ;(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}
})

describe('updater summary', () => {
  it('keeps localized notes from rawJson and closes the update handle', async () => {
    const close = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
    mocks.check.mockResolvedValue({
      version: '0.2.3',
      date: '2026-12-16T00:00:00Z',
      body: 'English fallback',
      rawJson: { notes_i18n: { en: 'English notes', zh: '中文更新说明' } },
      close,
    })
    await expect(checkForUpdate()).resolves.toEqual({
      version: '0.2.3',
      date: '2026-12-16T00:00:00Z',
      body: 'English fallback',
      notes: { en: 'English notes', zh: '中文更新说明' },
    })
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('returns no update in the browser demo without calling the plugin', async () => {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__
    await expect(checkForUpdate()).resolves.toBeNull()
    expect(mocks.check).not.toHaveBeenCalled()
  })
})
