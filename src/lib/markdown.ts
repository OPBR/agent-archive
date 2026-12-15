import { marked } from 'marked'
import DOMPurify from 'dompurify'
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import cpp from 'highlight.js/lib/languages/cpp'
import csharp from 'highlight.js/lib/languages/csharp'
import css from 'highlight.js/lib/languages/css'
import diff from 'highlight.js/lib/languages/diff'
import go from 'highlight.js/lib/languages/go'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import markdown from 'highlight.js/lib/languages/markdown'
import python from 'highlight.js/lib/languages/python'
import rust from 'highlight.js/lib/languages/rust'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'

// Only the common languages ship in the first paint. This keeps the bundle
// far smaller than the full highlight.js build; unknown languages render as
// escaped plain text.
for (const [name, language] of Object.entries({
  bash,
  cpp,
  csharp,
  css,
  diff,
  go,
  java,
  javascript,
  json,
  markdown,
  python,
  rust,
  sql,
  typescript,
  xml,
  yaml,
})) {
  hljs.registerLanguage(name, language)
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function resolveLanguage(lang?: string): string | null {
  const raw = (lang ?? '').trim().toLowerCase()
  if (!raw) return null
  if (raw === 'tsx') return 'typescript'
  if (raw === 'jsx') return 'javascript'
  return hljs.getLanguage(raw) ? raw : null
}

marked.setOptions({
  gfm: true,
  breaks: true,
})

const renderer = {
  code({ text, lang }: { text: string; lang?: string }): string {
    const language = resolveLanguage(lang)
    let highlighted: string
    if (language) {
      try {
        highlighted = hljs.highlight(text, { language }).value
      } catch {
        highlighted = escapeHtml(text)
      }
    } else {
      highlighted = escapeHtml(text)
    }
    return `<pre class="code-block"><code class="hljs language-${language ?? 'plaintext'}">${highlighted}</code></pre>`
  },
}
marked.use({ renderer })

/** Render Markdown to sanitized HTML. Content is the user's own local logs, but we sanitize anyway. */
export function renderMarkdown(md: string): string {
  const html = marked.parse(md, { async: false }) as string
  return DOMPurify.sanitize(html, { ADD_ATTR: ['target'] })
}
