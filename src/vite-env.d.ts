/// <reference types="vite/client" />

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown
  }
  /** Injected by Vite from package.json; kept in sync with tauri.conf.json by scripts/check-versions.mjs. */
  const __APP_VERSION__: string
}
export {}
