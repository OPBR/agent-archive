// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SIDEBAR_COLLAPSED_KEY, initialSidebarCollapsed, persistSidebarCollapsed } from './sidebarState'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('sidebar collapsed preference', () => {
  it('defaults to expanded and persists changes under its own key', () => {
    expect(initialSidebarCollapsed()).toBe(false)
    persistSidebarCollapsed(true)
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('true')
    expect(initialSidebarCollapsed()).toBe(true)
    persistSidebarCollapsed(false)
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('false')
    expect(initialSidebarCollapsed()).toBe(false)
  })

  it('falls back safely when localStorage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(initialSidebarCollapsed()).toBe(false)
    expect(() => persistSidebarCollapsed(true)).not.toThrow()
  })
})
