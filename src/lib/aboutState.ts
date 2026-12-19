export const ABOUT_STAR_DISMISSED_KEY = 'aa.aboutStarDismissed'

export function initialAboutStarDismissed(): boolean {
  try {
    return localStorage.getItem(ABOUT_STAR_DISMISSED_KEY) === 'true'
  } catch {
    return false
  }
}

export function persistAboutStarDismissed(dismissed: boolean): void {
  try {
    localStorage.setItem(ABOUT_STAR_DISMISSED_KEY, dismissed ? 'true' : 'false')
  } catch {
    /* private mode etc. */
  }
}
