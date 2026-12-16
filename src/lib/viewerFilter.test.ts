// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  HIDE_TOOL_CALLS_KEY,
  filterVisibleMessages,
  initialHideToolCalls,
  isHiddenByConversationFilter,
  persistHideToolCalls,
} from './viewerFilter'
import type { AgentMessage } from './types'

const messages: AgentMessage[] = [
  { id: 'u1', role: 'user', text: 'Why is the build failing?', codeBlocks: [] },
  { id: 'a1', role: 'assistant', text: '', toolName: 'Bash', toolInput: '{"cmd":"pnpm build"}', codeBlocks: [] },
  { id: 't1', role: 'tool', text: 'error output', toolName: 'Bash', codeBlocks: [] },
  {
    id: 'a2',
    role: 'assistant',
    text: 'The type check caught a bad import.',
    toolName: 'Read',
    toolInput: '{"file_path":"src/a.ts"}',
    codeBlocks: [],
  },
  {
    id: 'a3',
    role: 'assistant',
    text: '',
    toolName: 'Write',
    thinking: 'Consider the edge cases first.',
    codeBlocks: [],
  },
  { id: 'a4', role: 'assistant', text: 'Fixed.', codeBlocks: [] },
  { id: 's1', role: 'system', text: 'Compacted summary', codeBlocks: [] },
  {
    id: 'u2',
    role: 'user',
    text: '',
    images: [
      { id: 'u2-image-0', status: 'embedded', mime: 'image/png', dataUrl: 'data:image/png;base64,AA==', byteLength: 1 },
    ],
    codeBlocks: [],
  },
]

describe('conversation-only viewer filter', () => {
  it('hides tool results and tool-only assistant turns without mutating the input', () => {
    const before = messages.map((message) => message.id)
    const { messages: visible, hiddenCount } = filterVisibleMessages(messages)
    expect(visible.map((message) => message.id)).toEqual(['u1', 'a2', 'a3', 'a4', 's1', 'u2'])
    expect(hiddenCount).toBe(2)
    expect(messages.map((message) => message.id)).toEqual(before)
  })

  it('classifies individual messages consistently', () => {
    expect(isHiddenByConversationFilter(messages[1]!)).toBe(true)
    expect(isHiddenByConversationFilter(messages[2]!)).toBe(true)
    expect(isHiddenByConversationFilter(messages[3]!)).toBe(false)
    expect(isHiddenByConversationFilter(messages[4]!)).toBe(false)
    expect(isHiddenByConversationFilter(messages[6]!)).toBe(false)
    expect(isHiddenByConversationFilter(messages[7]!)).toBe(false)
  })

  it('persists the toggle in localStorage', () => {
    localStorage.clear()
    expect(initialHideToolCalls()).toBe(false)
    persistHideToolCalls(true)
    expect(localStorage.getItem(HIDE_TOOL_CALLS_KEY)).toBe('true')
    expect(initialHideToolCalls()).toBe(true)
    persistHideToolCalls(false)
    expect(initialHideToolCalls()).toBe(false)
  })
})
