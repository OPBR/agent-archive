import { invoke } from '@tauri-apps/api/core'
import type { Lang } from './i18n'
import { isDesktop } from './updater'

/**
 * Keep the native tray menu labels in sync with the UI language. Failures are
 * ignored: a missing tray (for example on Linux without AppIndicator) or an
 * older backend must never disrupt the interface.
 */
export async function setTrayLocale(lang: Lang): Promise<void> {
  if (!isDesktop()) return
  try {
    await invoke('set_tray_locale', { locale: lang })
  } catch {
    /* tray unavailable or unsupported */
  }
}
