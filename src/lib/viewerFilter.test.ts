// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_VIEWER_FILTERS,
  HIDE_THINKING_KEY,
  HIDE_TOOL_CALLS_KEY,
  filterVisibleMessages,
  initialHideThinking,
  initialHideToolCalls,
  initialViewerFilters,
  isHiddenByConversationFilter,
  isHiddenByViewerFilters,
  persistHideThinking,
  persistHideToolCalls,
  revealFiltersForMessage,
  type ViewerFilters,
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

const toolFilters: ViewerFilters = { hideTools: true, hideThinking: false }
const thinkingFilters: ViewerFilters = { hideTools: false, hideThinking: true }
const bothFilters: ViewerFilters = { hideTools: true, hideThinking: true }

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('viewer filters', () => {
  it('hides tool results and tool-only assistant turns when thinking is shown', () => {
    const before = messages.map((message) => message.id)
    const {
      messages: visible,
      hiddenCount,
      hiddenToolMessages,
      hiddenThinkingBlocks,
    } = filterVisibleMessages(messages, toolFilters)
    expect(visible.map((message) => message.id)).toEqual(['u1', 'a2', 'a3', 'a4', 's1', 'u2'])
    expect(hiddenCount).toBe(2)
    expect(hiddenToolMessages).toBe(2)
    expect(hiddenThinkingBlocks).toBe(0)
    expect(messages.map((message) => message.id)).toEqual(before)
  })

  it('does not filter anything by default', () => {
    const result = filterVisibleMessages(messages)
    expect(result.messages).toHaveLength(messages.length)
    expect(result.hiddenCount).toBe(0)
    expect(result.hiddenToolMessages).toBe(0)
    expect(result.hiddenThinkingBlocks).toBe(0)
    expect(isHiddenByViewerFilters(messages[0]!, DEFAULT_VIEWER_FILTERS)).toBe(false)
  })

  it('classifies individual messages consistently', () => {
    expect(isHiddenByConversationFilter(messages[1]!)).toBe(true)
    expect(isHiddenByConversationFilter(messages[2]!)).toBe(true)
    expect(isHiddenByConversationFilter(messages[3]!)).toBe(false)
    expect(isHiddenByConversationFilter(messages[4]!)).toBe(false)
    expect(isHiddenByConversationFilter(messages[6]!)).toBe(false)
    expect(isHiddenByConversationFilter(messages[7]!)).toBe(false)
  })

  it('hides thinking-only messages and suppresses thinking blocks without dropping text or images', () => {
    const image: AgentMessage = {
      id: 'img-think',
      role: 'user',
      text: '',
      thinking: 'Look at the picture',
      images: [{ id: 'img-think-image-0', status: 'remote', alt: 'remote.png' }],
      codeBlocks: [],
    }
    const sample: AgentMessage[] = [
      { id: 'tool', role: 'tool', text: 'result', toolName: 'Bash', codeBlocks: [] },
      { id: 'tool-think', role: 'assistant', text: '', toolName: 'Write', thinking: 'Plan', codeBlocks: [] },
      { id: 'text-think', role: 'assistant', text: 'Answer', thinking: 'Plan', codeBlocks: [] },
      { id: 'think-only', role: 'assistant', text: '', thinking: 'Plan', codeBlocks: [] },
      { id: 'sys-think', role: 'system', text: '', thinking: 'Note', codeBlocks: [] },
      { id: 'user-think', role: 'user', text: '', thinking: 'Prompt plan', codeBlocks: [] },
      { id: 'empty', role: 'assistant', text: '', codeBlocks: [] },
      { id: 'whitespace', role: 'assistant', text: '  ', thinking: '  ', codeBlocks: [] },
      image,
    ]
    const result = filterVisibleMessages(sample, thinkingFilters)
    expect(result.messages.map((message) => message.id)).toEqual([
      'tool',
      'tool-think',
      'text-think',
      'empty',
      'whitespace',
      'img-think',
    ])
    expect(result.hiddenCount).toBe(3)
    expect(result.hiddenToolMessages).toBe(0)
    expect(result.hiddenThinkingBlocks).toBe(6)
    expect(sample[3]?.id).toBe('think-only')
  })

  it('combines tool and thinking filters and attributes overlapping counts', () => {
    const toolThinkingOnly: AgentMessage = {
      id: 'tt',
      role: 'assistant',
      text: '',
      toolName: 'Write',
      thinking: 'Plan',
      codeBlocks: [],
    }
    // Each filter alone keeps the tool-card message visible.
    expect(filterVisibleMessages([toolThinkingOnly], toolFilters).hiddenCount).toBe(0)
    expect(filterVisibleMessages([toolThinkingOnly], thinkingFilters).hiddenCount).toBe(0)
    expect(filterVisibleMessages([toolThinkingOnly], thinkingFilters).hiddenThinkingBlocks).toBe(1)
    // Both together hide it, contributing to both separate counts.
    const hidden = filterVisibleMessages([toolThinkingOnly], bothFilters)
    expect(hidden.messages).toHaveLength(0)
    expect(hidden.hiddenCount).toBe(1)
    expect(hidden.hiddenToolMessages).toBe(1)
    expect(hidden.hiddenThinkingBlocks).toBe(1)

    const mixed: AgentMessage = {
      id: 'mixed',
      role: 'assistant',
      text: 'Visible answer',
      toolName: 'Read',
      thinking: 'Plan',
      codeBlocks: [],
    }
    const mixedResult = filterVisibleMessages([mixed], bothFilters)
    expect(mixedResult.messages.map((message) => message.id)).toEqual(['mixed'])
    expect(mixedResult.hiddenCount).toBe(0)
    expect(mixedResult.hiddenToolMessages).toBe(0)
    expect(mixedResult.hiddenThinkingBlocks).toBe(1)
  })

  it('persists both toggles in localStorage under independent keys', () => {
    localStorage.clear()
    expect(initialHideToolCalls()).toBe(false)
    expect(initialHideThinking()).toBe(false)
    expect(initialViewerFilters()).toEqual({ hideTools: false, hideThinking: false })

    persistHideToolCalls(true)
    expect(localStorage.getItem(HIDE_TOOL_CALLS_KEY)).toBe('true')
    expect(initialViewerFilters()).toEqual({ hideTools: true, hideThinking: false })

    persistHideThinking(true)
    expect(localStorage.getItem(HIDE_THINKING_KEY)).toBe('true')
    expect(initialHideThinking()).toBe(true)
    expect(initialViewerFilters()).toEqual({ hideTools: true, hideThinking: true })

    persistHideToolCalls(false)
    expect(initialViewerFilters()).toEqual({ hideTools: false, hideThinking: true })
    persistHideThinking(false)
    expect(initialHideThinking()).toBe(false)
  })

  it('falls back safely when localStorage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(initialHideToolCalls()).toBe(false)
    expect(initialHideThinking()).toBe(false)
    expect(initialViewerFilters()).toEqual({ hideTools: false, hideThinking: false })
    expect(() => persistHideToolCalls(true)).not.toThrow()
    expect(() => persistHideThinking(true)).not.toThrow()
  })

  it('reveals all filtering that hides a target message', () => {
    const toolResult = messages[2]!
    const toolOnly = messages[1]!
    const thinkingOnly: AgentMessage = {
      id: 'think-only',
      role: 'assistant',
      text: '',
      thinking: 'Plan',
      codeBlocks: [],
    }
    const toolThinkingOnly: AgentMessage = {
      id: 'tt',
      role: 'assistant',
      text: '',
      toolName: 'Write',
      thinking: 'Plan',
      codeBlocks: [],
    }
    const visibleMixed: AgentMessage = {
      id: 'mixed',
      role: 'assistant',
      text: 'Answer',
      thinking: 'Plan',
      codeBlocks: [],
    }

    expect(revealFiltersForMessage(toolResult, bothFilters)).toEqual({ hideTools: false, hideThinking: true })
    expect(revealFiltersForMessage(toolOnly, toolFilters)).toEqual({ hideTools: false, hideThinking: false })
    expect(revealFiltersForMessage(thinkingOnly, bothFilters)).toEqual({ hideTools: true, hideThinking: false })
    expect(revealFiltersForMessage(toolThinkingOnly, bothFilters)).toEqual({ hideTools: false, hideThinking: false })
    expect(revealFiltersForMessage(visibleMixed, bothFilters)).toBe(bothFilters)
  })
})
