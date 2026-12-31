import type { Lang } from '../src/lib/i18n'
const prefix = 'archive.preview.v1.'
const params = new URLSearchParams(location.search)
export const post = (event: string) => window.parent.postMessage({ source: 'archive-preview', event }, location.origin)
const memory = new Map<string, string>()
let failed = false
function warning() {
  if (!failed) post('memory')
  failed = true
}
function get(key: string) {
  if (memory.has(key)) return memory.get(key)
  try {
    return sessionStorage.getItem(prefix + key)
  } catch {
    warning()
    return null
  }
}
function put(key: string, value: string) {
  memory.set(key, value)
  try {
    sessionStorage.setItem(prefix + key, value)
  } catch {
    warning()
  }
}
export function read<T>(key: string, fallback: T): T {
  try {
    const raw = get(key)
    if (!raw) return fallback
    const value = JSON.parse(raw)
    if (key === 'tasks')
      for (const task of value) {
        if (task.chat) task.phase = 'ready'
        if (task.status === 'starting') task.status = 'exited'
        task.closing = false
      }
    if (key.startsWith('messages:')) for (const entry of value) if (entry.status === 'running') entry.status = 'stopped'
    return value
  } catch {
    return fallback
  }
}
export function write(key: string, value: unknown) {
  put(key, JSON.stringify(value))
}
export function reset() {
  memory.clear()
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(prefix)) sessionStorage.removeItem(key)
  } catch {
    warning()
  }
  location.reload()
}
export const language: Lang = read('language:' + params.get('lang'), params.get('lang') === 'zh' ? 'zh' : 'en')
export const tr = (en: string, zh: string) => (language === 'zh' ? zh : en)
// Redirect preference reads only in this build, without touching host preferences.
Object.assign(globalThis, {
  previewPreferences: {
    getItem: (key: string) => get('pref:' + key) ?? (key === 'aa.theme' ? params.get('theme') : null),
    setItem: (key: string, v: string) => put('pref:' + key, String(v)),
    removeItem: (key: string) => put('pref:' + key, ''),
  },
})
