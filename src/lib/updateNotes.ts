import type { Lang } from './i18n'

export type UpdateNotes = Partial<Record<Lang, string>>

export type NotesSummary = {
  body?: string
  notes?: UpdateNotes
}

/**
 * Read optional localized release notes from the raw updater manifest.
 * Unknown or malformed fields are ignored so an old or unexpected manifest
 * still falls back to the standard `notes` field.
 */
export function localizedNotesFromManifest(raw: unknown): UpdateNotes | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const value = (raw as Record<string, unknown>).notes_i18n
  if (!value || typeof value !== 'object') return undefined
  const entries = value as Record<string, unknown>
  const en = typeof entries.en === 'string' ? entries.en.trim() : ''
  const zh = typeof entries.zh === 'string' ? entries.zh.trim() : ''
  if (!en && !zh) return undefined
  return {
    ...(en ? { en } : {}),
    ...(zh ? { zh } : {}),
  }
}

/** Pick release notes for the active UI language, then fall back to English. */
export function selectUpdateNotes(summary: NotesSummary | undefined, lang: Lang): string | undefined {
  if (!summary) return undefined
  const preferred = summary.notes?.[lang]?.trim()
  if (preferred) return preferred
  const fallback = summary.notes?.en?.trim() || summary.notes?.zh?.trim() || summary.body?.trim()
  return fallback || undefined
}
