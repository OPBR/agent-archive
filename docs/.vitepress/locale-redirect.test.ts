import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'
import { ROUTE_PAIRS, pageUrl } from './i18n-routes'
import { LOCALE_STORAGE_KEY, buildLocaleRedirectScript, redirectMap } from './locale-redirect'

interface RunOptions {
  pathname: string
  languages?: string[]
  stored?: string | null
  search?: string
  hostname?: string
  storageThrows?: boolean
}

/** Execute the real generated script against mocked browser globals. */
function run(options: RunOptions) {
  const replace = vi.fn<(url: string) => void>()
  const {
    pathname,
    languages = ['en-US'],
    stored = null,
    search = '',
    hostname = 'archive.opbr.xyz',
    storageThrows = false,
  } = options

  runInNewContext(buildLocaleRedirectScript(), {
    location: { hostname, pathname, search, replace },
    navigator: { languages, language: languages[0] },
    localStorage: {
      getItem(key: string) {
        if (storageThrows) throw new Error('storage unavailable')
        return key === LOCALE_STORAGE_KEY ? stored : null
      },
    },
  })

  return replace
}

describe('locale auto-redirect', () => {
  it('sends a Chinese browser to the Chinese counterpart of every paired page', () => {
    const failures = ROUTE_PAIRS.flatMap(([english, chinese]) => {
      const actual = run({ pathname: pageUrl(english), languages: ['zh-CN'] }).mock.calls[0]?.[0]
      return actual === pageUrl(chinese) ? [] : [`${english} -> ${String(actual)}`]
    })
    expect(failures).toEqual([])
  })

  it('leaves English-only pages alone', () => {
    const redirected = ['/ARCHITECTURE', '/DATA_FORMATS', '/VERIFICATION', '/contributing', '/releases/v0.1.0'].filter(
      (pathname) => run({ pathname, languages: ['zh-CN'] }).mock.calls.length > 0,
    )
    expect(redirected).toEqual([])
  })

  it('does not redirect pages that are already Chinese', () => {
    const redirected = ['/zh', '/zh/', '/zh/faq', '/zh/guide/features'].filter(
      (pathname) => run({ pathname, languages: ['zh-CN'] }).mock.calls.length > 0,
    )
    expect(redirected).toEqual([])
  })

  it('respects an explicit English choice from a Chinese browser', () => {
    const replace = run({ pathname: '/download', languages: ['zh-CN'], stored: 'en' })
    expect(replace).not.toHaveBeenCalled()
  })

  it('honours an explicit Chinese choice from an English browser', () => {
    const replace = run({ pathname: '/download', languages: ['en-US'], stored: 'zh' })
    expect(replace).toHaveBeenCalledWith('/zh/download')
  })

  it('does nothing for an English browser without a stored choice', () => {
    expect(run({ pathname: '/', languages: ['en-US'] })).not.toHaveBeenCalled()
  })

  it('uses the primary browser language only', () => {
    const replace = run({ pathname: '/download', languages: ['en-US', 'zh-CN'] })
    expect(replace).not.toHaveBeenCalled()
  })

  it('matches zh-CN, zh-TW and plain zh', () => {
    const mismatched = ['zh-CN', 'zh-TW', 'zh'].filter(
      (language) => run({ pathname: '/guide/faq', languages: [language] }).mock.calls[0]?.[0] !== '/zh/faq',
    )
    expect(mismatched).toEqual([])
  })

  it('builds one clean entry per route pair', () => {
    const map = redirectMap()
    expect(Object.keys(map)).toHaveLength(ROUTE_PAIRS.length)
    for (const [english, chinese] of ROUTE_PAIRS) {
      const key = pageUrl(english)
      expect(key.endsWith('.html')).toBe(false)
      expect(map[key]).toBe(pageUrl(chinese))
    }
  })

  it('keeps the query string and normalises trailing slashes and .html', () => {
    expect(run({ pathname: '/guide/faq', search: '?q=1', languages: ['zh-CN'] })).toHaveBeenCalledWith('/zh/faq?q=1')
    expect(run({ pathname: '/download/', languages: ['zh-CN'] })).toHaveBeenCalledWith('/zh/download')
    expect(run({ pathname: '/download.html', languages: ['zh-CN'] })).toHaveBeenCalledWith('/zh/download')
    expect(run({ pathname: '/index.html', languages: ['zh-CN'] })).toHaveBeenCalledWith('/zh/')
    expect(run({ pathname: '/index', languages: ['zh-CN'] })).toHaveBeenCalledWith('/zh/')
  })

  it('still detects the browser language when storage throws', () => {
    const replace = run({ pathname: '/download', languages: ['zh-CN'], storageThrows: true })
    expect(replace).toHaveBeenCalledWith('/zh/download')
  })

  it('never redirects on localhost', () => {
    expect(run({ pathname: '/', languages: ['zh-CN'], hostname: 'localhost' })).not.toHaveBeenCalled()
    expect(run({ pathname: '/download', languages: ['zh-CN'], hostname: '127.0.0.1' })).not.toHaveBeenCalled()
  })
})
