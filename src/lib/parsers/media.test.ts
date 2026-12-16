import { describe, expect, it } from 'vitest'
import { parseClaudeCode } from './claude'
import { parseCodex } from './codex'
import { parseGemini } from './gemini'
import { parseOpenCode } from './opencode'
import { MediaCollector, MAX_IMAGE_BYTES, MAX_IMAGES_PER_MESSAGE } from './media'
import { sessionToSummary, searchableText } from '../cache'
import { sessionToMarkdown } from '../export'
import type { AgentMessage } from '../types'

const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgQIAH8k5WQAAAABJRU5ErkJggg=='
const JPEG_B64 = '/9j/4AAQSkZJRg=='

function claudeLine(role: 'user' | 'assistant', content: unknown[], extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    type: role,
    timestamp: '2026-12-01T10:00:00Z',
    message: { role, content },
    ...extra,
  })
}

describe('image extraction', () => {
  it('parses Anthropic base64 image blocks in both modes with identical message ids', () => {
    const text = claudeLine('user', [
      { type: 'text', text: 'What is in this screenshot?' },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG_B64 } },
    ])
    const none = parseClaudeCode(text, '/tmp/a.jsonl', { media: 'none' }).session!
    const embedded = parseClaudeCode(text, '/tmp/a.jsonl', { media: 'embedded' }).session!

    expect(none.messages.map((m) => m.id)).toEqual(embedded.messages.map((m) => m.id))
    expect(none.messageCount).toBe(embedded.messageCount)
    expect(none.messages[0]?.images).toBeUndefined()
    expect(none.messages[0]?.text).toBe('What is in this screenshot?')

    const image = embedded.messages[0]?.images?.[0]
    expect(image).toMatchObject({
      status: 'embedded',
      mime: 'image/png',
      dataUrl: `data:image/png;base64,${PNG_B64}`,
      byteLength: 70,
    })
  })

  it('keeps image-only messages without polluting text', () => {
    const text = claudeLine('user', [
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG_B64 } },
    ])
    const none = parseClaudeCode(text, '/tmp/a.jsonl', { media: 'none' }).session!
    const embedded = parseClaudeCode(text, '/tmp/a.jsonl', { media: 'embedded' }).session!
    expect(none.messages).toHaveLength(1)
    expect(embedded.messages).toHaveLength(1)
    expect(none.messages[0]?.text).toBe('')
    expect(embedded.messages[0]?.text).toBe('')
    expect(embedded.messages[0]?.images?.[0]?.status).toBe('embedded')
  })

  it('extracts images nested in Claude tool results', () => {
    const text = [
      claudeLine('assistant', [{ type: 'tool_use', id: 't1', name: 'Read', input: { file_path: 'a.png' } }]),
      claudeLine('user', [
        {
          type: 'tool_result',
          tool_use_id: 't1',
          content: [
            { type: 'text', text: 'captured' },
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: JPEG_B64 } },
          ],
        },
      ]),
    ].join('\n')
    const { session } = parseClaudeCode(text, '/tmp/a.jsonl', { media: 'embedded' })
    const toolResult = session?.messages.find((m) => m.role === 'tool' && m.text === 'captured')
    expect(toolResult?.toolName).toBe('Read')
    const image = toolResult?.images?.[0]
    expect(image).toMatchObject({ status: 'embedded', mime: 'image/jpeg' })
  })

  it('supports OpenAI, Gemini, OpenCode and generic image block shapes', () => {
    const dataUrl = `data:image/png;base64,${PNG_B64}`
    const collector = new MediaCollector('embedded')

    const openai = collector.collectContent(
      [
        { type: 'input_image', image_url: dataUrl },
        { type: 'image_url', image_url: { url: `data:image/jpg;base64,${JPEG_B64}` } },
        { type: 'output_image', data: PNG_B64, mime: 'image/png' },
      ],
      'm1',
    )
    expect(openai.images.map((image) => image.status)).toEqual(['embedded', 'embedded', 'embedded'])
    expect(openai.images[1]?.status === 'embedded' && openai.images[1].mime).toBe('image/jpeg')

    const gemini = new MediaCollector('embedded').collectContent(
      [
        { inlineData: { mimeType: 'image/png', data: PNG_B64 } },
        { inline_data: { mime_type: 'image/png', data: PNG_B64 } },
      ],
      'm2',
    )
    expect(gemini.images.map((image) => image.status)).toEqual(['embedded', 'embedded'])

    const opencode = collector.collectContent([{ type: 'file', mime: 'image/png', url: dataUrl }], 'm3')
    expect(opencode.images[0]?.status).toBe('embedded')

    const generic = collector.collectContent([{ mime_type: 'image/png', data: PNG_B64 }], 'm4')
    expect(generic.images[0]?.status).toBe('embedded')
  })

  it('integrates with Codex, Gemini and OpenCode parsers', () => {
    const dataUrl = `data:image/png;base64,${PNG_B64}`

    const codexText = JSON.stringify({
      type: 'response_item',
      timestamp: '2026-12-01T10:00:00Z',
      payload: {
        type: 'message',
        role: 'user',
        content: [
          { type: 'input_text', text: 'Describe' },
          { type: 'input_image', image_url: dataUrl },
        ],
      },
    })
    const codex = parseCodex(codexText, '/tmp/codex.jsonl', { media: 'embedded' }).session!
    expect(codex.messages[0]?.images?.[0]?.status).toBe('embedded')

    const geminiText = JSON.stringify({
      sessionId: 'g1',
      startTime: '2026-12-01T10:00:00Z',
      messages: [
        {
          id: 'u1',
          timestamp: '2026-12-01T10:00:00Z',
          type: 'user',
          content: [{ text: 'Describe' }, { inlineData: { mimeType: 'image/png', data: PNG_B64 } }],
        },
      ],
    })
    const gemini = parseGemini(geminiText, '/tmp/gemini/session.json', { media: 'embedded' }).session!
    expect(gemini.messages[0]?.images?.[0]?.status).toBe('embedded')

    const openCodeText = JSON.stringify({
      session: { id: 'oc1', directory: '/tmp/proj', time_created: 1, time_updated: 2 },
      messages: [
        {
          id: 'm1',
          time_created: 1,
          data: { role: 'user' },
          parts: [
            { type: 'text', text: 'Describe' },
            { type: 'file', mime: 'image/png', url: dataUrl },
          ],
        },
      ],
    })
    const opencode = parseOpenCode(openCodeText, '/tmp/opencode.json', { media: 'embedded' }).session!
    expect(opencode.messages[0]?.images?.[0]?.status).toBe('embedded')
  })

  it('turns remote, local, SVG and invalid data URLs into data-free placeholders', () => {
    const collector = new MediaCollector('embedded')
    const extracted = collector.collectContent(
      [
        { type: 'input_image', image_url: 'https://example.com/pixel.png' },
        { type: 'input_image', image_url: 'file:///tmp/picture.png' },
        { type: 'input_image', image_url: 'data:image/svg+xml;base64,PHN2Zz4=' },
        { type: 'input_image', image_url: 'data:image/png;base64,not-base64!!' },
        { type: 'input_image', image_url: '/Users/me/picture.png' },
        { type: 'image', path: 'C:\\Users\\me\\picture.png' },
      ],
      'msg',
    )
    expect(extracted.images.map((image) => image.status)).toEqual([
      'remote',
      'local',
      'unsupported',
      'unsupported',
      'local',
      'local',
    ])
    const serialized = JSON.stringify(extracted.images)
    expect(serialized).not.toContain('example.com')
    expect(serialized).not.toContain('/Users/me')
    expect(serialized).not.toContain('C:\\\\Users')
    expect(serialized).not.toContain('PHN2Zz4')
    expect(serialized).not.toContain('dataUrl')
  })

  it('enforces per-image size, per-message count and per-session budgets', () => {
    // One block over 4 MiB decoded becomes too-large and does not consume budget.
    const huge = 'iVBORw0KGgo' + 'A'.repeat(6_000_000) + '=='
    const single = new MediaCollector('embedded').collectContent(
      [
        { type: 'output_image', mime: 'image/png', data: huge },
        { type: 'output_image', mime: 'image/png', data: PNG_B64 },
      ],
      'one',
    )
    expect(single.images[0]?.status).toBe('too-large')
    expect(single.images[1]?.status).toBe('embedded')
    expect(single.images[1]?.id).toBe('one-image-1')

    // Ten images in one message: first 8 embedded, rest limited.
    const ten = Array.from({ length: 10 }, () => ({ type: 'output_image', mime: 'image/png', data: PNG_B64 }))
    const perMessage = new MediaCollector('embedded').collectContent(ten, 'many')
    expect(perMessage.images).toHaveLength(10)
    expect(perMessage.images.slice(0, MAX_IMAGES_PER_MESSAGE).every((image) => image.status === 'embedded')).toBe(true)
    expect(perMessage.images.slice(MAX_IMAGES_PER_MESSAGE).map((image) => image.status)).toEqual(['limit', 'limit'])
    expect(perMessage.images.map((image) => image.id)).toEqual(
      Array.from({ length: 10 }, (_, index) => `many-image-${index}`),
    )

    // Four maximum-size images exhaust the 16 MiB session budget.
    const exactPayloadLength = 5_592_408
    const prefix = 'iVBORw0KGgo'
    const maxImage = prefix + 'A'.repeat(exactPayloadLength - prefix.length - 2) + '=='
    expect(maxImage.length).toBe(exactPayloadLength)
    expect((maxImage.length * 3) / 4 - 2).toBe(MAX_IMAGE_BYTES)
    const sessionCollector = new MediaCollector('embedded')
    const statuses: string[] = []
    for (let i = 0; i < 4; i++) {
      statuses.push(
        sessionCollector.collectContent([{ type: 'output_image', mime: 'image/png', data: maxImage }], `s${i}`)
          .images[0]!.status,
      )
    }
    statuses.push(
      sessionCollector.collectContent([{ type: 'output_image', mime: 'image/png', data: PNG_B64 }], 's4').images[0]!
        .status,
    )
    expect(statuses).toEqual(['embedded', 'embedded', 'embedded', 'embedded', 'limit'])
  })

  it('never throws on malformed image blocks', () => {
    const collector = new MediaCollector('embedded')
    const malformed: unknown[] = [
      null,
      'image',
      { type: 'image', source: null },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 123 } },
      { inlineData: null },
      { type: 'input_image', image_url: { url: 42 } },
      { type: 'file', mime: 'image/png', url: 'not a url' },
    ]
    expect(() => collector.collectContent(malformed, 'bad')).not.toThrow()
    expect(collector.collectContent(undefined, 'none').found).toBe(0)
    expect(
      parseClaudeCode('{"message":{"role":"user","content":[null,{"type":"image"}]}}', '/tmp/x.jsonl').session,
    ).not.toBeUndefined()
  })

  it('keeps image payloads out of summaries, searchable text and export text', () => {
    const text = claudeLine('user', [
      { type: 'text', text: 'hello there' },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG_B64 } },
    ])
    const session = parseClaudeCode(text, '/tmp/a.jsonl', { media: 'embedded' }).session!
    const summary = sessionToSummary(session)
    expect(JSON.stringify(summary)).not.toContain(PNG_B64)
    expect(JSON.stringify(summary)).not.toContain('data:image')
    const message = session.messages[0] as AgentMessage
    expect(searchableText(message)).toBe('hello there')
    expect(searchableText(message)).not.toContain(PNG_B64)

    const exported = sessionToMarkdown(session)
    expect(exported).toContain('> Image')
    expect(exported).not.toContain(PNG_B64)
    expect(exported).not.toContain('data:image')
  })
})
