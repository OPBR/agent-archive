import { openUrl } from '@tauri-apps/plugin-opener'
import { isDesktop } from './updater'

const EXTERNAL_SCHEME = /^(https?:|mailto:|tel:)/i

/** True for links that should leave the app and open in the OS browser/mail client. */
export function isExternalHref(href: string): boolean {
  return EXTERNAL_SCHEME.test(href.trim())
}

/**
 * Open a link outside the webview. Navigating the webview itself would replace
 * the app UI (and there is no browser back button), which looks like the app
 * is stuck. In the browser demo, use a new tab instead.
 */
export async function openExternalHref(href: string): Promise<void> {
  const url = href.trim()
  if (!isExternalHref(url)) return
  if (isDesktop()) {
    await openUrl(url)
    return
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}
