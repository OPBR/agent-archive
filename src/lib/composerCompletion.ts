export type CompletionKind = 'slash' | 'file'

export type CompletionTarget = {
  kind: CompletionKind
  /** Start of the token including the / or @ trigger. */
  start: number
  /** End of the token in the draft. */
  end: number
  /** Text after the trigger and before the caret. */
  query: string
}

export type CompletionItem = {
  value: string
  label: string
  detail?: string
}

const MAX_ITEMS = 12

export function completionTarget(text: string, caret: number): CompletionTarget | null {
  const pos = Math.max(0, Math.min(caret, text.length))
  let start = pos
  while (start > 0 && !/\s/.test(text[start - 1]!)) start--
  const token = text.slice(start, pos)
  const trigger = token[0]
  if (trigger !== '/' && trigger !== '@') return null
  if (trigger === '/' && text.slice(0, start).trim() !== '') return null
  let end = pos
  while (end < text.length && !/\s/.test(text[end]!)) end++
  return { kind: trigger === '/' ? 'slash' : 'file', start, end, query: token.slice(1) }
}

function score(item: CompletionItem, query: string): number | null {
  if (!query) return 1
  const value = item.value.toLowerCase()
  const label = item.label.toLowerCase()
  const q = query.toLowerCase()
  if (value.startsWith(q) || label.startsWith(q)) return 3
  if (value.split(/[\\/]/).some((part) => part.toLowerCase().startsWith(q))) return 2
  if (value.includes(q) || label.includes(q)) return 1
  return null
}

export function filterCompletions(items: CompletionItem[], query: string): CompletionItem[] {
  const ranked: { item: CompletionItem; rank: number; index: number }[] = []
  items.forEach((item, index) => {
    const rank = score(item, query)
    if (rank !== null) ranked.push({ item, rank, index })
  })
  ranked.sort((a, b) => b.rank - a.rank || a.index - b.index)
  return ranked.slice(0, MAX_ITEMS).map(({ item }) => item)
}

export function fileMention(path: string) {
  return /\s/.test(path) ? `"${path}"` : path
}

export function applyCompletion(text: string, target: CompletionTarget, item: CompletionItem) {
  const suffix = text.slice(target.end)
  const gap = /^\s/.test(suffix) ? '' : ' '
  const replacement = (target.kind === 'slash' ? `/${item.value}` : `@${fileMention(item.value)}`) + gap
  return {
    text: text.slice(0, target.start) + replacement + suffix,
    caret: target.start + replacement.length,
  }
}
