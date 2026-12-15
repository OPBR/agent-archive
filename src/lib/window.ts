import { isDesktop } from './updater'

/**
 * The custom title bar is Windows-only. macOS keeps its native traffic lights
 * and Linux keeps its desktop's native decorations.
 */
export function isWindowsDesktop(): boolean {
  return isDesktop() && typeof navigator !== 'undefined' && /windows/i.test(navigator.userAgent)
}
