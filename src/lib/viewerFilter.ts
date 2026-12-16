import type { AgentMessage } from './types'

/** localStorage key for the viewer-only "Conversation only" toggle. */
export const HIDE_TOOL_CALLS_KEY = 'aa.hideToolCalls'
/** localStorage key for the viewer-only "Hide thinking" toggle. */
export const HIDE_THINKING_KEY = 'aa.hideThinking'

export interface ViewerFilters {
  hideTools: boolean
  hideThinking: boolean
}

export const DEFAULT_VIEWER_FILTERS: ViewerFilters = { hideTools: false, hideThinking: false }

export interface MessageClassification {
  hasText: boolean
  hasImages: boolean
  hasThinking: boolean
  hasVisibleThinking: boolean
  hasToolContent: boolean
  hidden: boolean
}

export function hasMeaningfulThinking(message: AgentMessage): boolean {
  return Boolean(message.thinking?.trim())
}

/**
 * Classify one message under the active viewer filters. Filtering, hidden
 * counts and search-jump reveal all use this so their rules cannot drift.
 */
export function classifyMessage(
  message: AgentMessage,
  filters: ViewerFilters = DEFAULT_VIEWER_FILTERS,
): MessageClassification {
  const hasText = message.text.trim().length > 0
  const hasImages = (message.images?.length ?? 0) > 0
  const hasThinking = hasMeaningfulThinking(message)
  const hasVisibleThinking = hasThinking && !filters.hideThinking

  if (message.role === 'tool') {
    return {
      hasText,
      hasImages,
      hasThinking,
      hasVisibleThinking,
      hasToolContent: true,
      hidden: filters.hideTools,
    }
  }

  const hasToolCard = Boolean(message.toolName)
  if (hasToolCard) {
    return {
      hasText,
      hasImages,
      hasThinking,
      hasVisibleThinking,
      hasToolContent: true,
      hidden: filters.hideTools && !hasText && !hasImages && !hasVisibleThinking,
    }
  }

  return {
    hasText,
    hasImages,
    hasThinking,
    hasVisibleThinking,
    hasToolContent: false,
    hidden: filters.hideThinking && hasThinking && !hasText && !hasImages,
  }
}

export function isHiddenByViewerFilters(
  message: AgentMessage,
  filters: ViewerFilters = DEFAULT_VIEWER_FILTERS,
): boolean {
  return classifyMessage(message, filters).hidden
}

/**
 * Whether a message is hidden by the conversation-only viewer filter.
 * Kept for callers that only reason about the tool filter.
 */
export function isHiddenByConversationFilter(message: AgentMessage): boolean {
  return isHiddenByViewerFilters(message, { hideTools: true, hideThinking: false })
}

export interface ViewerFilterResult {
  messages: AgentMessage[]
  hiddenCount: number
  hiddenToolMessages: number
  hiddenThinkingBlocks: number
}

/**
 * Pure viewer-layer filter. It never mutates the session or its messages, so
 * search, summaries, counts and export are unaffected.
 */
export function filterVisibleMessages(
  messages: AgentMessage[],
  filters: ViewerFilters = DEFAULT_VIEWER_FILTERS,
): ViewerFilterResult {
  const visible: AgentMessage[] = []
  let hiddenCount = 0
  let hiddenToolMessages = 0
  let hiddenThinkingBlocks = 0
  for (const message of messages) {
    const classification = classifyMessage(message, filters)
    if (classification.hidden) {
      hiddenCount++
      if (filters.hideTools && classification.hasToolContent) hiddenToolMessages++
    }
    if (filters.hideThinking && message.role !== 'tool' && classification.hasThinking) hiddenThinkingBlocks++
    if (!classification.hidden) visible.push(message)
  }
  return { messages: visible, hiddenCount, hiddenToolMessages, hiddenThinkingBlocks }
}

/**
 * Turn off every active filter that hides content on a hidden target message,
 * so jumping to a tool/thinking search hit reveals the whole target at once.
 */
export function revealFiltersForMessage(message: AgentMessage, filters: ViewerFilters): ViewerFilters {
  if (!isHiddenByViewerFilters(message, filters)) return filters
  const next = { ...filters }
  if (message.role === 'tool') {
    next.hideTools = false
    return next
  }
  if (filters.hideTools && message.toolName) next.hideTools = false
  if (filters.hideThinking && hasMeaningfulThinking(message)) next.hideThinking = false
  return next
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

export function initialHideThinking(): boolean {
  try {
    return localStorage.getItem(HIDE_THINKING_KEY) === 'true'
  } catch {
    return false
  }
}

export function persistHideThinking(hide: boolean): void {
  try {
    localStorage.setItem(HIDE_THINKING_KEY, hide ? 'true' : 'false')
  } catch {
    /* private mode etc. */
  }
}

export function initialViewerFilters(): ViewerFilters {
  return { hideTools: initialHideToolCalls(), hideThinking: initialHideThinking() }
}
