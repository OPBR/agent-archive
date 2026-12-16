import { marked, type Token, type Tokens } from 'marked'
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
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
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

function tableCellClass(align: Tokens.TableCell['align']): string {
  return align === 'left' || align === 'center' || align === 'right' ? ` class="md-align-${align}"` : ''
}

function renderTableCell(
  parser: { parseInline(tokens: Token[]): string },
  cell: Tokens.TableCell,
  header: boolean,
): string {
  const tag = header ? 'th' : 'td'
  return `<${tag}${tableCellClass(cell.align)}><div class="md-table-cell">${parser.parseInline(cell.tokens)}</div></${tag}>`
}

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
  image({ text }: { text: string }): string {
    // Markdown images are inert: structured, validated attachments are the
    // only path that may render an <img>, so message text cannot fetch URLs.
    return `<span class="md-image-placeholder">${escapeHtml(text.trim() || 'image')}</span>`
  },
  table(this: { parser: { parseInline(tokens: Token[]): string } }, token: Tokens.Table): string {
    const head = token.header.map((cell) => renderTableCell(this.parser, cell, true)).join('')
    const body = token.rows
      .map((row) => `<tr>${row.map((cell) => renderTableCell(this.parser, cell, false)).join('')}</tr>`)
      .join('')
    const bodyHtml = body ? `<tbody>${body}</tbody>` : ''
    return `<div class="md-table-wrap" tabindex="0"><table><thead><tr>${head}</tr></thead>${bodyHtml}</table></div>`
  },
}
marked.use({ renderer })

/** Render Markdown to sanitized HTML. Content is the user's own local logs, but we sanitize anyway. */
export function renderMarkdown(md: string): string {
  const html = marked.parse(md, { async: false }) as string
  // Also strip raw HTML <img>/<picture> so they cannot bypass the inert image rule.
  return DOMPurify.sanitize(html, { ADD_ATTR: ['target', 'tabindex'], FORBID_TAGS: ['img', 'image', 'picture'] })
}
