import { marked } from 'marked'
import DOMPurify from 'dompurify'
import hljs from 'highlight.js'

marked.setOptions({
  gfm: true,
  breaks: true,
})

const renderer = {
  code({ text, lang }: { text: string; lang?: string }): string {
    const language = lang && hljs.getLanguage(lang) ? lang : 'plaintext'
    let highlighted: string
    try {
      highlighted = hljs.highlight(text, { language }).value
    } catch {
      highlighted = text.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    }
    return `<pre class="code-block"><code class="hljs language-${language}">${highlighted}</code></pre>`
  },
}
marked.use({ renderer })

/** Render Markdown to sanitized HTML. Content is the user's own local logs, but we sanitize anyway. */
export function renderMarkdown(md: string): string {
  const html = marked.parse(md, { async: false }) as string
  return DOMPurify.sanitize(html, { ADD_ATTR: ['target'] })
}
