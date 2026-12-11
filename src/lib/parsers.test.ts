import { describe, expect, it } from 'vitest'
import { parseClaudeCode } from './parsers/claude'
import { parseCodex } from './parsers/codex'
import { parseCursor } from './parsers/cursor'
import { parseAntigravity } from './parsers/antigravity'
import { searchSessions } from './search'
import { exportFileName, indexMarkdown, sessionToMarkdown } from './export'
import { SAMPLE_SESSIONS } from '../sample'

describe('Claude Code parser', () => {
  it('parses user/assistant text, tool_use and tool_result, skips malformed lines', () => {
    const text = [
      JSON.stringify({
        type: 'user',
        message: { role: 'user', content: [{ type: 'text', text: 'Fix the login bug' }] },
        timestamp: '2026-12-01T10:00:00Z',
        cwd: '/tmp/shop',
      }),
      'this is not json',
      JSON.stringify({
        type: 'assistant',
        message: {
          role: 'assistant',
          content: [
            { type: 'text', text: 'Here is the fix:\n\n```ts\nconst x = 1\n```' },
            { type: 'tool_use', name: 'Read', input: { file_path: 'a.ts' } },
          ],
        },
        timestamp: '2026-12-01T10:01:00Z',
      }),
      JSON.stringify({
        type: 'assistant',
        message: { role: 'assistant', content: [{ type: 'tool_result', content: 'file contents', tool_use_id: '1' }] },
        timestamp: '2026-12-01T10:02:00Z',
      }),
      JSON.stringify({
        type: 'something-new-in-a-future-version',
        message: { role: 'user', content: 'should still work' },
      }),
    ].join('\n')
    const { session, skippedLines } = parseClaudeCode(text, '/tmp/test.jsonl')
    expect(skippedLines).toBe(1)
    expect(session).not.toBeNull()
    expect(session?.agent).toBe('claude-code')
    expect(session?.title).toBe('Fix the login bug')
    expect(session?.project).toBe('shop')
    expect(session?.messages.some((m) => m.toolName === 'Read')).toBe(true)
    expect(session?.messages.some((m) => m.codeBlocks.length === 1)).toBe(true)
  })

  it('returns null for a file with no recognisable messages', () => {
    const { session } = parseClaudeCode('{"type":"ping"}\n{"foo":1}\n', '/tmp/empty.jsonl')
    expect(session).toBeNull()
  })

  it('never crashes on empty / garbage input', () => {
    expect(parseClaudeCode('', '/tmp/x.jsonl').session).toBeNull()
    expect(parseClaudeCode('not json\n{bad', '/tmp/x.jsonl').session).toBeNull()
  })
})

describe('Codex parser', () => {
  it('parses session_meta + message + function_call', () => {
    const text = [
      JSON.stringify({ type: 'session_meta', payload: { cwd: '/tmp/shop-api' } }),
      JSON.stringify({
        type: 'response_item',
        payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Add retries' }] },
        timestamp: '2026-12-02T09:00:00Z',
      }),
      JSON.stringify({ type: 'response_item', payload: { type: 'function_call', name: 'Edit', arguments: '{"a":1}' } }),
    ].join('\n')
    const { session } = parseCodex(text, '/tmp/rollout-1.jsonl')
    expect(session?.agent).toBe('codex')
    expect(session?.title).toBe('Add retries')
    expect(session?.messages.some((m) => m.role === 'tool' && m.toolName === 'Edit')).toBe(true)
  })
})

describe('Cursor parser', () => {
  it('parses role/content lines and ignores unknown shapes', () => {
    const text = [
      JSON.stringify({
        role: 'user',
        content: 'Build the pricing page',
        timestamp: '2026-12-03T10:00:00Z',
        workspacePath: '/tmp/shop-web',
      }),
      JSON.stringify({ role: 'assistant', content: 'Done:\n\n```tsx\nconst x = 1\n```' }),
      JSON.stringify({ completely: 'unrelated' }),
    ].join('\n')
    const { session } = parseCursor(text, '/tmp/cursor.jsonl')
    expect(session?.agent).toBe('cursor')
    expect(session?.project).toBe('shop-web')
    expect(session?.messageCount).toBe(2)
  })
})

describe('Antigravity parser', () => {
  it('parses Gemini-style parts', () => {
    const text = [
      JSON.stringify({ role: 'user', parts: [{ text: 'Generate API docs' }], timestamp: '2026-12-04T10:00:00Z' }),
      JSON.stringify({ role: 'model', parts: [{ text: 'Here are the docs.' }] }),
      JSON.stringify({ role: 'model', parts: [{ functionCall: { name: 'read_file', args: { path: 'a.yaml' } } }] }),
    ].join('\n')
    const { session } = parseAntigravity(text, '/tmp/gemini.jsonl')
    expect(session?.agent).toBe('antigravity')
    expect(session?.messages.some((m) => m.role === 'tool' && m.toolName === 'read_file')).toBe(true)
  })
})

describe('search', () => {
  it('finds prompts, replies and tool inputs, and ranks user prompts up', () => {
    const hits = searchSessions(SAMPLE_SESSIONS, 'httpOnly cookies')
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0]?.sessionId).toContain('claude-code')
    expect(searchSessions(SAMPLE_SESSIONS, 'zzzz-no-such-term')).toEqual([])
  })
})

describe('export', () => {
  it('produces clean Markdown with an index, and excludes tool calls by default', () => {
    const s = SAMPLE_SESSIONS[0]!
    const md = sessionToMarkdown(s, { includeToolCalls: false, includeThinking: false })
    expect(md).toContain('# Refactor auth middleware')
    expect(md).toContain('httpOnly')
    expect(md).not.toContain('Tool: Read')
    const withTools = sessionToMarkdown(s, { includeToolCalls: true, includeThinking: false })
    expect(withTools).toContain('Tool: Read')
    expect(exportFileName(s)).toMatch(/\.md$/)
    expect(indexMarkdown(SAMPLE_SESSIONS)).toContain('Agent Archive — Index')
  })
})
