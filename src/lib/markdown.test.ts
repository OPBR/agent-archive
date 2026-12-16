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

describe('markdown table layout', () => {
  it('wraps GFM tables in a scrollable focusable container with cell wrappers', () => {
    const html = renderMarkdown(
      [
        '| Name | Align | Count |',
        '| :--- | :---: | ---: |',
        '| **A** | `x` | [link](https://example.com) |',
        '| ![alt](https://example.com/p.png) | b | 2 |',
      ].join('\n'),
    )
    expect(html).toContain('class="md-table-wrap" tabindex="0"')
    expect(html).toContain('<table>')
    expect(html).toContain('<thead><tr>')
    expect(html).toContain('<tbody>')
    expect(html).toContain('class="md-table-cell"')
    expect(html).toContain('class="md-align-left"')
    expect(html).toContain('class="md-align-center"')
    expect(html).toContain('class="md-align-right"')
    expect(html).toContain('<strong>A</strong>')
    expect(html).toContain('<code>x</code>')
    expect(html).toContain('href="https://example.com"')
    expect(html).not.toContain('<img')
    expect(html).toContain('md-image-placeholder')
  })

  it('omits alignment classes when columns are not aligned', () => {
    const html = renderMarkdown('| A | B |\n| --- | --- |\n| 1 | 2 |')
    expect(html).toContain('<th><div class="md-table-cell">A</div></th>')
    expect(html).not.toContain('md-align-')
  })

  it('still sanitizes raw HTML tables and event handlers', () => {
    const html = renderMarkdown(
      '<table onclick="alert(1)"><tr><td><img src="https://example.com/pixel.png">cell</td></tr></table>',
    )
    expect(html).not.toContain('<img')
    expect(html).not.toContain('onclick')
    expect(html).not.toContain('example.com')
  })
})
