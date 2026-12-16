import type { AgentMessage } from './types'

/** localStorage key for the viewer-only "Conversation only" toggle. */
export const HIDE_TOOL_CALLS_KEY = 'aa.hideToolCalls'

/**
 * Whether a message is hidden by the conversation-only viewer filter.
 * Tool results are always hidden, as are assistant turns that contain
 * nothing but a tool call. User prompts, assistant text, thinking blocks,
 * system notes and messages with images stay visible.
 */
export function isHiddenByConversationFilter(message: AgentMessage): boolean {
  if (message.role === 'tool') return true
  if (message.role !== 'assistant' || !message.toolName) return false
  const hasText = message.text.trim().length > 0
  const hasThinking = Boolean(message.thinking?.trim())
  const hasImages = (message.images?.length ?? 0) > 0
  return !hasText && !hasThinking && !hasImages
}

export interface ViewerFilterResult {
  messages: AgentMessage[]
  hiddenCount: number
}

/**
 * Pure viewer-layer filter. It never mutates the session or its messages, so
 * search, summaries, counts and export are unaffected.
 */
export function filterVisibleMessages(messages: AgentMessage[]): ViewerFilterResult {
  const visible: AgentMessage[] = []
  let hiddenCount = 0
  for (const message of messages) {
    if (isHiddenByConversationFilter(message)) {
      hiddenCount++
    } else {
      visible.push(message)
    }
  }
  return { messages: visible, hiddenCount }
}

export function initialHideToolCalls(): boolean {
  try {
    return localStorage.getItem(HIDE_TOOL_CALLS_KEY) === 'true'
  } catch {
    return false
  }
}

export function persistHideToolCalls(hide: boolean): void {
  try {
    localStorage.setItem(HIDE_TOOL_CALLS_KEY, hide ? 'true' : 'false')
  } catch {
    /* private mode etc. */
  }
}
