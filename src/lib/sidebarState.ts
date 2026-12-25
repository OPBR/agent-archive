export const SIDEBAR_COLLAPSED_KEY = 'aa.sidebarCollapsed'
const GUIDE_KEY = 'aa.guideSeen'

export function firstVisit(): boolean {
  try {
    // Earlier desktop releases already persisted the sidebar state on mount.
    return localStorage.getItem(GUIDE_KEY) === null && localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === null
  } catch {
    return false
  }
}

export function dismissGuide(): void {
  try {
    localStorage.setItem(GUIDE_KEY, 'true')
  } catch {
    // The guide remains available from the sidebar without storage.
  }
}

export function initialSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true'
  } catch {
    return false
  }
}

export function persistSidebarCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? 'true' : 'false')
  } catch {
    /* private mode etc. */
  }
}
