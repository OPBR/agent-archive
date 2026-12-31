import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitepress'
import { buildLocaleRedirectScript } from './locale-redirect'
import { buildPageSeo } from './seo'

const githubUrl = 'https://github.com/OPBR/agent-archive'
const siteUrl = process.env.DOCS_SITE_URL || 'https://archive.opbr.xyz'
const siteName = 'Agent Archive'
const description =
  'Local-first, open-source archive for AI coding-agent conversations. Search, resume and export Claude Code, Codex, Grok Build (formerly Cursor), OpenCode and other agent sessions without cloud, telemetry or writes to source logs.'
const ogImage = `${siteUrl}/og-card.png`
const ogImageZh = `${siteUrl}/og-card-zh.png`
const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }
const docsRoot = fileURLToPath(new URL('..', import.meta.url))
const softwareJsonLd = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: siteName,
  description,
  softwareVersion: pkg.version,
  applicationCategory: 'DeveloperApplication',
  operatingSystem: 'Windows, macOS, Linux',
  url: siteUrl,
  downloadUrl: `${siteUrl}/download`,
  codeRepository: githubUrl,
  license: 'https://github.com/OPBR/agent-archive/blob/main/LICENSE',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  sameAs: [githubUrl],
})

const guideSidebar = [
  {
    text: 'User guide',
    items: [
      { text: 'Download', link: '/download' },
      { text: 'Getting started', link: '/guide/getting-started' },
      { text: 'Updating', link: '/guide/updates' },
      { text: 'Features', link: '/guide/features' },
      { text: 'MCP and resume', link: '/guide/mcp' },
      { text: 'Install with an agent', link: '/guide/skill' },
      { text: 'Privacy and data', link: '/guide/privacy' },
      { text: 'Supported agents', link: '/guide/agents' },
      { text: 'Command line', link: '/guide/cli' },
      { text: 'FAQ', link: '/guide/faq' },
      { text: 'Roadmap', link: '/guide/roadmap' },
    ],
  },
  {
    text: 'Project',
    items: [
      { text: 'Architecture', link: '/ARCHITECTURE' },
      { text: 'Data formats', link: '/DATA_FORMATS' },
      { text: 'Business and sustainability', link: '/BUSINESS' },
      { text: 'Verification', link: '/VERIFICATION' },
      { text: 'Contributing', link: '/contributing' },
      { text: 'Release notes', link: '/releases/v0.7.3' },
      { text: 'Security policy', link: `${githubUrl}/blob/main/SECURITY.md` },
      { text: 'Code of conduct', link: `${githubUrl}/blob/main/CODE_OF_CONDUCT.md` },
    ],
  },
]

const zhSidebar = [
  {
    text: '指南',
    items: [
      { text: '下载', link: '/zh/download' },
      { text: '快速开始', link: '/zh/guide/getting-started' },
      { text: '更新应用', link: '/zh/guide/updates' },
      { text: '功能概览', link: '/zh/guide/features' },
      { text: 'MCP 与 resume', link: '/zh/guide/mcp' },
      { text: '通过 Agent 安装', link: '/zh/guide/skill' },
      { text: '隐私与数据', link: '/zh/guide/privacy' },
      { text: '支持的智能体', link: '/zh/guide/agents' },
      { text: '命令行', link: '/zh/guide/cli' },
      { text: '常见问题', link: '/zh/faq' },
      { text: '路线图', link: '/zh/guide/roadmap' },
    ],
  },
  {
    text: '项目',
    items: [
      { text: '架构', link: '/zh/architecture' },
      { text: '数据格式（英文）', link: '/DATA_FORMATS' },
      { text: '贡献指南（英文）', link: '/contributing' },
      { text: '更新日志', link: '/zh/releases/v0.7.3' },
      { text: '中文 README', link: `${githubUrl}/blob/main/README.zh-CN.md` },
    ],
  },
]

export default defineConfig({
  title: 'Agent Archive',
  titleTemplate: ':title | Agent Archive',
  description,
  lang: 'en-US',
  cleanUrls: true,
  lastUpdated: true,
  srcExclude: ['RELEASING.md', 'DECISIONS/**'],
  sitemap: { hostname: siteUrl },
  head: [
    ['script', { id: 'aa-docs-locale' }, buildLocaleRedirectScript()],
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/icon.svg?v=graphite' }],
    ['meta', { name: 'theme-color', content: '#303135' }],
    ['meta', { name: 'msvalidate.01', content: 'D6A99E57FA34FB57CC3FD6958575A610' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['link', { rel: 'alternate', type: 'text/markdown', href: '/llms.txt', title: 'LLM-friendly docs' }],
    ['script', { type: 'application/ld+json' }, softwareJsonLd],
  ],
  transformHead({ pageData }) {
    const title = pageData.frontmatter.title || pageData.title || siteName
    const pageDescription = pageData.frontmatter.description || description
    return buildPageSeo({
      relativePath: pageData.relativePath,
      title,
      description: pageDescription,
      siteUrl,
      siteName,
      image: ogImage,
      imageZh: ogImageZh,
      docsRoot,
    }).map((tag) => [tag.tag, tag.attrs, tag.children ?? ''])
  },
  locales: {
    root: {
      label: 'English',
      lang: 'en-US',
    },
    zh: {
      label: '简体中文',
      lang: 'zh-CN',
      link: '/zh/',
      themeConfig: {
        nav: [
          { text: '下载', link: '/zh/download' },
          { text: '指南', link: '/zh/guide/getting-started' },
          { text: '架构', link: '/zh/architecture' },
          { text: '发布', link: '/zh/releases/v0.7.3' },
          { text: 'GitHub', link: githubUrl },
        ],
        sidebar: zhSidebar,
        outline: { label: '本页目录' },
        sidebarMenuLabel: '目录',
        returnToTopLabel: '返回顶部',
        darkModeSwitchLabel: '外观',
        lightModeSwitchTitle: '切换至浅色模式',
        darkModeSwitchTitle: '切换至深色模式',
        docFooter: { prev: '上一篇', next: '下一篇' },
        lastUpdated: { text: '最后更新' },
        editLink: {
          pattern: `${githubUrl}/edit/main/docs/:path`,
          text: '在 GitHub 上编辑此页',
        },
        footer: {
          message: '基于 MIT 许可证发布。',
          copyright: 'Copyright © 2026 Agent Archive contributors',
        },
      },
    },
  },
  themeConfig: {
    logo: '/icon.svg?v=graphite',
    siteTitle: 'Agent Archive',
    nav: [
      { text: 'Download', link: '/download' },
      { text: 'Guide', link: '/guide/getting-started' },
      { text: 'Architecture', link: '/ARCHITECTURE' },
      { text: 'Releases', link: '/releases/v0.7.3' },
      { text: 'GitHub', link: githubUrl },
    ],
    sidebar: guideSidebar,
    search: {
      provider: 'local',
      options: {
        locales: {
          zh: {
            translations: {
              button: {
                buttonText: '搜索文档',
                buttonAriaLabel: '搜索文档',
              },
              modal: {
                displayDetails: '显示详细列表',
                resetButtonTitle: '重置搜索',
                backButtonTitle: '关闭搜索',
                noResultsText: '没有找到结果',
                footer: {
                  selectText: '选择',
                  selectKeyAriaLabel: '回车',
                  navigateText: '导航',
                  navigateUpKeyAriaLabel: '向上',
                  navigateDownKeyAriaLabel: '向下',
                  closeText: '关闭',
                  closeKeyAriaLabel: 'esc',
                },
              },
            },
          },
        },
      },
    },
    editLink: {
      pattern: `${githubUrl}/edit/main/docs/:path`,
      text: 'Edit this page on GitHub',
    },
    socialLinks: [{ icon: 'github', link: githubUrl }],
    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © 2026 Agent Archive contributors',
    },
    outline: { level: [2, 3], label: 'On this page' },
    docFooter: { prev: 'Previous', next: 'Next' },
    lastUpdated: {
      text: 'Updated',
      formatOptions: { dateStyle: 'medium', timeStyle: 'short' },
    },
  },
})
