import fs from 'node:fs'
import path from 'node:path'
import { ROUTE_PAIRS, pageUrl } from './i18n-routes'

export interface SeoInput {
  relativePath: string
  title: string
  description: string
  siteUrl: string
  siteName: string
  image: string
  imageZh?: string
  docsRoot: string
}

export interface HeadTag {
  tag: 'meta' | 'link' | 'script'
  attrs: Record<string, string>
  children?: string
}

function routeSource(relativePath: string): string {
  return relativePath.replace(/\.md$/, '')
}

export function canonicalUrl(siteUrl: string, relativePath: string): string {
  return `${siteUrl.replace(/\/$/, '')}${pageUrl(routeSource(relativePath))}`
}

export function alternateUrls(
  siteUrl: string,
  relativePath: string,
): { en: string; zh: string; self: 'en' | 'zh' } | null {
  const source = routeSource(relativePath)
  for (const [en, zh] of ROUTE_PAIRS) {
    if (source === en) {
      return {
        en: `${siteUrl.replace(/\/$/, '')}${pageUrl(en)}`,
        zh: `${siteUrl.replace(/\/$/, '')}${pageUrl(zh)}`,
        self: 'en',
      }
    }
    if (source === zh) {
      return {
        en: `${siteUrl.replace(/\/$/, '')}${pageUrl(en)}`,
        zh: `${siteUrl.replace(/\/$/, '')}${pageUrl(zh)}`,
        self: 'zh',
      }
    }
  }
  return null
}

function stripMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[`*_>#|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function faqJsonLd(markdown: string, url: string, lang: string): string | null {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const entries: { question: string; answer: string }[] = []
  let current: { question: string; lines: string[] } | null = null
  for (const line of lines) {
    if (line.startsWith('## ')) {
      if (current) {
        const answer = stripMarkdown(current.lines.join('\n'))
        if (answer) entries.push({ question: current.question, answer: answer.slice(0, 1200) })
      }
      current = { question: line.slice(3).trim(), lines: [] }
    } else if (current) {
      current.lines.push(line)
    }
  }
  if (current) {
    const answer = stripMarkdown(current.lines.join('\n'))
    if (answer) entries.push({ question: current.question, answer: answer.slice(0, 1200) })
  }
  if (entries.length === 0) return null
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    inLanguage: lang,
    url,
    mainEntity: entries.map((entry) => ({
      '@type': 'Question',
      name: entry.question,
      acceptedAnswer: { '@type': 'Answer', text: entry.answer },
    })),
  })
}

export function howToJsonLd(markdown: string, url: string, name: string, lang: string): string | null {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const steps: { name: string; text: string }[] = []
  let current: { name: string; lines: string[] } | null = null
  for (const line of lines) {
    if (line.startsWith('## ')) {
      if (current) {
        const text = stripMarkdown(current.lines.join('\n'))
        if (text) steps.push({ name: current.name, text: text.slice(0, 1200) })
      }
      current = { name: line.slice(3).trim(), lines: [] }
    } else if (current) {
      current.lines.push(line)
    }
  }
  if (current) {
    const text = stripMarkdown(current.lines.join('\n'))
    if (text) steps.push({ name: current.name, text: text.slice(0, 1200) })
  }
  if (steps.length === 0) return null
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    inLanguage: lang,
    name,
    url,
    step: steps.map((step, index) => ({
      '@type': 'HowToStep',
      position: index + 1,
      name: step.name,
      text: step.text,
    })),
  })
}

export function buildPageSeo(input: SeoInput): HeadTag[] {
  const { relativePath, title, description, siteUrl, siteName, image, imageZh, docsRoot } = input
  const source = routeSource(relativePath)
  const isZh = source === 'zh' || source.startsWith('zh/')
  const lang = isZh ? 'zh-CN' : 'en-US'
  const canonical = canonicalUrl(siteUrl, relativePath)
  const pageImage = isZh && imageZh ? imageZh : image
  const tags: HeadTag[] = [
    { tag: 'link', attrs: { rel: 'canonical', href: canonical } },
    { tag: 'meta', attrs: { property: 'og:title', content: `${title} | ${siteName}` } },
    { tag: 'meta', attrs: { property: 'og:description', content: description } },
    { tag: 'meta', attrs: { property: 'og:url', content: canonical } },
    { tag: 'meta', attrs: { property: 'og:locale', content: isZh ? 'zh_CN' : 'en_US' } },
    { tag: 'meta', attrs: { property: 'og:image', content: pageImage } },
    { tag: 'meta', attrs: { property: 'og:image:width', content: '1200' } },
    { tag: 'meta', attrs: { property: 'og:image:height', content: '630' } },
    { tag: 'meta', attrs: { property: 'og:site_name', content: siteName } },
    { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
    { tag: 'meta', attrs: { name: 'twitter:title', content: `${title} | ${siteName}` } },
    { tag: 'meta', attrs: { name: 'twitter:description', content: description } },
    { tag: 'meta', attrs: { name: 'twitter:image', content: pageImage } },
  ]
  const alternates = alternateUrls(siteUrl, relativePath)
  if (alternates) {
    tags.push(
      { tag: 'link', attrs: { rel: 'alternate', hreflang: 'en-US', href: alternates.en } },
      { tag: 'link', attrs: { rel: 'alternate', hreflang: 'zh-CN', href: alternates.zh } },
      { tag: 'link', attrs: { rel: 'alternate', hreflang: 'x-default', href: alternates.en } },
      { tag: 'meta', attrs: { property: 'og:locale:alternate', content: isZh ? 'en_US' : 'zh_CN' } },
    )
  }
  const file = path.join(docsRoot, `${source}.md`)
  let markdown = ''
  try {
    markdown = fs.readFileSync(file, 'utf8')
  } catch {
    markdown = ''
  }
  if (source === 'guide/faq' || source === 'zh/faq') {
    const faq = faqJsonLd(markdown, canonical, lang)
    if (faq) tags.push({ tag: 'script', attrs: { type: 'application/ld+json' }, children: faq })
  }
  if (
    source === 'guide/getting-started' ||
    source === 'guide/skill' ||
    source === 'zh/guide/getting-started' ||
    source === 'zh/guide/skill'
  ) {
    const howto = howToJsonLd(markdown, canonical, title, lang)
    if (howto) tags.push({ tag: 'script', attrs: { type: 'application/ld+json' }, children: howto })
  }
  return tags
}
