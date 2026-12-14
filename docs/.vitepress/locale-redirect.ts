import { ROUTE_PAIRS, pageUrl } from './i18n-routes'

/**
 * Key for the explicit language choice made through the switcher. Kept
 * separate from the desktop app's `aa.lang` key.
 */
export const LOCALE_STORAGE_KEY = 'aa-docs-locale'

/** Clean URL of every English page mapped to its Chinese counterpart. */
export function redirectMap(): Record<string, string> {
  return Object.fromEntries(ROUTE_PAIRS.map(([english, chinese]) => [pageUrl(english), pageUrl(chinese)]))
}

/**
 * Build the inline script injected into every page's `<head>`.
 *
 * It runs before first paint and only navigates English pages that have a
 * Chinese translation: when the visitor has explicitly chosen English, or when
 * the browser's primary language is not Chinese, it does nothing. The choice is
 * stored by the language switcher; without one, `navigator.languages[0]`
 * decides. Local development on localhost is left alone.
 */
export function buildLocaleRedirectScript(): string {
  return `(function () {
  try {
    var host = location.hostname
    if (host === "localhost" || host === "127.0.0.1") return
    var path = location.pathname.replace(/\\.html$/, "").replace(/\\/$/, "") || "/"
    if (path === "/index") path = "/"
    if (path === "/zh" || path.indexOf("/zh/") === 0) return
    var stored = null
    try {
      stored = localStorage.getItem(${JSON.stringify(LOCALE_STORAGE_KEY)})
    } catch (e) {}
    var locale = stored
    if (locale !== "en" && locale !== "zh") {
      var primary = (navigator.languages && navigator.languages[0]) || navigator.language || ""
      locale = /^zh\\b/i.test(primary) ? "zh" : "en"
    }
    if (locale !== "zh") return
    var target = ${JSON.stringify(redirectMap())}[path]
    if (target) location.replace(target + location.search)
  } catch (e) {}
})()`
}

/** Persist the language the visitor picked in the switcher. */
export function rememberLocale(locale: 'en' | 'zh'): void {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    // Storage can be unavailable (private mode, disabled cookies); the page
    // still works, it just will not remember the choice.
  }
}
