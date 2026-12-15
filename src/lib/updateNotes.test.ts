import { describe, expect, it } from 'vitest'
import { localizedNotesFromManifest, selectUpdateNotes } from './updateNotes'

describe('update notes', () => {
  it('reads localized notes from the raw manifest and trims them', () => {
    expect(
      localizedNotesFromManifest({
        version: '0.2.3',
        notes_i18n: { en: ' English notes\n', zh: ' 中文更新说明\n' },
      }),
    ).toEqual({ en: 'English notes', zh: '中文更新说明' })
  })

  it('ignores missing, empty or malformed localized notes', () => {
    expect(localizedNotesFromManifest(null)).toBeUndefined()
    expect(localizedNotesFromManifest({})).toBeUndefined()
    expect(localizedNotesFromManifest({ notes_i18n: null })).toBeUndefined()
    expect(localizedNotesFromManifest({ notes_i18n: { en: '', zh: 42 } })).toBeUndefined()
    expect(localizedNotesFromManifest({ notes_i18n: { zh: '仅中文' } })).toEqual({ zh: '仅中文' })
  })

  it('selects notes for the active language and falls back cleanly', () => {
    const summary = {
      body: 'Manifest fallback',
      notes: { en: 'English notes', zh: '中文更新说明' },
    }
    expect(selectUpdateNotes(summary, 'en')).toBe('English notes')
    expect(selectUpdateNotes(summary, 'zh')).toBe('中文更新说明')
    expect(selectUpdateNotes({ body: 'Manifest fallback' }, 'zh')).toBe('Manifest fallback')
    expect(selectUpdateNotes({ notes: { en: 'English only' } }, 'zh')).toBe('English only')
    expect(selectUpdateNotes({ notes: { zh: '仅中文' } }, 'en')).toBe('仅中文')
    expect(selectUpdateNotes({ body: '   ' }, 'en')).toBeUndefined()
    expect(selectUpdateNotes(undefined, 'en')).toBeUndefined()
  })
})
