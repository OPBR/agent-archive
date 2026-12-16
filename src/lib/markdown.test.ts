// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { renderMarkdown } from './markdown'

describe('markdown image safety', () => {
  it('renders Markdown image syntax as an inert alt placeholder', () => {
    const html = renderMarkdown('Before\n\n![login <script> screenshot](https://example.com/pixel.png)\n\nAfter')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('example.com')
    expect(html).toContain('md-image-placeholder')
    expect(html).toContain('login &lt;script&gt; screenshot')
    expect(html).toContain('Before')
    expect(html).toContain('After')
  })

  it('strips raw HTML image tags', () => {
    const html = renderMarkdown(
      '<img src="https://example.com/pixel.png" alt="x">\n\n<picture><source srcset="x"></picture>',
    )
    expect(html).not.toContain('<img')
    expect(html).not.toContain('<picture')
    expect(html).not.toContain('example.com')
  })

  it('still renders normal Markdown and code blocks', () => {
    const html = renderMarkdown('**bold** and `code`\n\n```ts\nconst x = 1\n```')
    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('<code class="hljs language-ts">')
  })
})
