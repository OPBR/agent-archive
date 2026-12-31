/**
 * Explicit English/Chinese route pairs. VitePress maps locales by relative
 * path, but several pages do not share one (`guide/faq` vs `zh/faq`), and some
 * English pages have no translation. Keeping the pairs here lets the custom
 * language switcher stay on the equivalent page, or fall back to the other
 * locale's home page instead of generating a 404.
 *
 * Add a pair whenever a new bilingual page is created.
 */
export const ROUTE_PAIRS = [
  ['index', 'zh/index'],
  ['download', 'zh/download'],
  ['guide/getting-started', 'zh/guide/getting-started'],
  ['guide/updates', 'zh/guide/updates'],
  ['guide/features', 'zh/guide/features'],
  ['guide/privacy', 'zh/guide/privacy'],
  ['guide/agents', 'zh/guide/agents'],
  ['guide/mcp', 'zh/guide/mcp'],
  ['guide/skill', 'zh/guide/skill'],
  ['guide/cli', 'zh/guide/cli'],
  ['guide/faq', 'zh/faq'],
  ['guide/roadmap', 'zh/guide/roadmap'],
  ['ARCHITECTURE', 'zh/architecture'],
  ['releases/v0.1.1', 'zh/releases/v0.1.1'],
  ['releases/v0.1.2', 'zh/releases/v0.1.2'],
  ['releases/v0.2.0', 'zh/releases/v0.2.0'],
  ['releases/v0.2.1', 'zh/releases/v0.2.1'],
  ['releases/v0.2.2', 'zh/releases/v0.2.2'],
  ['releases/v0.2.3', 'zh/releases/v0.2.3'],
  ['releases/v0.2.4', 'zh/releases/v0.2.4'],
  ['releases/v0.2.5', 'zh/releases/v0.2.5'],
  ['releases/v0.3.0', 'zh/releases/v0.3.0'],
  ['releases/v0.3.1', 'zh/releases/v0.3.1'],
  ['releases/v0.3.2', 'zh/releases/v0.3.2'],
  ['releases/v0.3.3', 'zh/releases/v0.3.3'],
  ['releases/v0.4.0', 'zh/releases/v0.4.0'],
  ['releases/v0.7.3', 'zh/releases/v0.7.3'],
  ['releases/v0.7.2', 'zh/releases/v0.7.2'],
  ['releases/v0.7.1', 'zh/releases/v0.7.1'],
  ['releases/v0.7.0', 'zh/releases/v0.7.0'],
  ['releases/v0.6.0', 'zh/releases/v0.6.0'],
  ['releases/v0.5.0', 'zh/releases/v0.5.0'],
] as const

const ENGLISH_HOME = '/'
const CHINESE_HOME = '/zh/'

export function pageUrl(relativePath: string): string {
  if (relativePath === 'index') return ENGLISH_HOME
  if (relativePath === 'zh/index') return CHINESE_HOME
  return `/${relativePath}`
}

/**
 * Resolve the path and `hreflang` value for the opposite language.
 *
 * @param relativePath `page.relativePath` from `useData()`, with or without the
 *   `.md` suffix.
 * @param localeIndex VitePress locale index: `root` or `zh`.
 */
export function languageTarget(relativePath: string, localeIndex: string): { href: string; lang: string } {
  const source = relativePath.replace(/\.md$/, '')
  const isChinese = localeIndex === 'zh'

  for (const [english, chinese] of ROUTE_PAIRS) {
    if (isChinese && source === chinese) {
      return { href: pageUrl(english), lang: 'en-US' }
    }
    if (!isChinese && source === english) {
      return { href: pageUrl(chinese), lang: 'zh-CN' }
    }
  }

  return isChinese ? { href: ENGLISH_HOME, lang: 'en-US' } : { href: CHINESE_HOME, lang: 'zh-CN' }
}
