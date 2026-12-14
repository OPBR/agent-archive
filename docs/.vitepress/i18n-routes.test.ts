import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ROUTE_PAIRS, languageTarget } from './i18n-routes'

const DOCS_ROOT = path.resolve(import.meta.dirname, '..')

describe('route pairs', () => {
  it('has an English and a Chinese source file for every pair', () => {
    const missing = ROUTE_PAIRS.flat().filter((route) => !fs.existsSync(path.join(DOCS_ROOT, `${route}.md`)))
    expect(missing).toEqual([])
  })

  it('does not list the same route twice', () => {
    const routes = ROUTE_PAIRS.flat()
    expect(new Set(routes).size).toBe(routes.length)
  })

  it('switches to the equivalent page in both directions', () => {
    expect(languageTarget('guide/features.md', 'root')).toEqual({
      href: '/zh/guide/features',
      lang: 'zh-CN',
    })
    expect(languageTarget('zh/guide/features.md', 'zh')).toEqual({
      href: '/guide/features',
      lang: 'en-US',
    })
    expect(languageTarget('guide/faq.md', 'root')).toEqual({ href: '/zh/faq', lang: 'zh-CN' })
    expect(languageTarget('zh/faq.md', 'zh')).toEqual({ href: '/guide/faq', lang: 'en-US' })
  })

  it('maps home pages to clean locale roots', () => {
    expect(languageTarget('index.md', 'root')).toEqual({ href: '/zh/', lang: 'zh-CN' })
    expect(languageTarget('zh/index.md', 'zh')).toEqual({ href: '/', lang: 'en-US' })
  })

  it('switches the architecture page in both directions', () => {
    expect(languageTarget('ARCHITECTURE.md', 'root')).toEqual({ href: '/zh/architecture', lang: 'zh-CN' })
    expect(languageTarget('zh/architecture.md', 'zh')).toEqual({ href: '/ARCHITECTURE', lang: 'en-US' })
  })

  it('falls back to the other home page for untranslated pages', () => {
    expect(languageTarget('DATA_FORMATS.md', 'root')).toEqual({ href: '/zh/', lang: 'zh-CN' })
    expect(languageTarget('zh/guide/missing.md', 'zh')).toEqual({ href: '/', lang: 'en-US' })
  })
})
