import type { ResumeCommand } from './resume'
import type { AgentId } from './types'
export function sessionKey(spec: Pick<ResumeCommand, 'tool' | 'args'>) {
  return JSON.stringify([spec.tool, spec.args])
}
export const chatTools = {
  'claude-code': 'claude',
  codex: 'codex',
  gemini: 'gemini',
  opencode: 'opencode',
  kimi: 'kimi',
  copilot: 'copilot',
  'grok-build': 'grok',
} as const satisfies Partial<Record<AgentId, string>>
export type ChatAgent = keyof typeof chatTools
export function chatSessionArgs(agent: ChatAgent, id: string) {
  if (agent === 'copilot') return ['--resume=' + id]
  return [agent === 'codex' ? 'resume' : agent === 'opencode' || agent === 'kimi' ? '--session' : '--resume', id]
}
export function chatResumeId(agent: ChatAgent, args: string[]) {
  if (agent === 'copilot') return args[0]?.replace(/^--resume=/, '') || undefined
  return args[1] || undefined
}
export function chatAgent(agent: AgentId, cli: boolean) {
  return !cli && Object.hasOwn(chatTools, agent) ? (agent as ChatAgent) : undefined
}

export type Axis = 'x' | 'y'
export type Layout = string | { axis: Axis; ratio: number; first: Layout; second: Layout }
export type Rect = { left: number; top: number; width: number; height: number }
export type Divider = { path: string; axis: Axis; box: Rect; ratio: number }

export function leaves(tree: Layout | null): string[] {
  if (tree === null) return []
  return typeof tree === 'string' ? [tree] : [...leaves(tree.first), ...leaves(tree.second)]
}

export function removePane(tree: Layout | null, key: string): Layout | null {
  if (typeof tree === 'string' || tree === null) return tree === key ? null : tree
  const first = removePane(tree.first, key),
    second = removePane(tree.second, key)
  return first && second ? { ...tree, first, second } : (first ?? second)
}

export function split(tree: Layout | null, target: string, key: string, axis: Axis): Layout {
  if (!tree) return key
  if (!leaves(tree).includes(target) || leaves(tree).includes(key)) return tree
  if (typeof tree === 'string') return { axis, ratio: 0.5, first: tree, second: key }
  return { ...tree, first: split(tree.first, target, key, axis), second: split(tree.second, target, key, axis) }
}

export function preset(ids: string[], axis: Axis): Layout | null {
  if (!ids.length) return null
  if (ids.length === 1) return ids[0]
  const mid = Math.ceil(ids.length / 2),
    next = axis === 'x' ? 'y' : 'x'
  return { axis, ratio: 0.5, first: preset(ids.slice(0, mid), next)!, second: preset(ids.slice(mid), next)! }
}

export function resize(tree: Layout, path: string, value: number): Layout {
  if (typeof tree === 'string') return tree
  if (!path) return { ...tree, ratio: Math.max(0.2, Math.min(0.8, value)) }
  const side = path[0] === '0' ? 'first' : 'second'
  return { ...tree, [side]: resize(tree[side], path.slice(1), value) }
}

// Flat positions preserve each xterm instance, including scrollback, across layout edits.
export function geometry(tree: Layout | null, bounds = { width: 0, height: 0 }) {
  const panes = new Map<string, Rect>()
  const dividers: Divider[] = []
  function visit(node: Layout, box: Rect, path: string) {
    if (typeof node === 'string') {
      panes.set(node, box)
      return
    }
    const { axis } = node
    const size = axis === 'x' ? 'width' : 'height',
      start = axis === 'x' ? 'left' : 'top'
    const pixels = (Math.max(bounds[size], span(tree, axis) * (axis === 'x' ? 310 : 184)) * box[size]) / 100
    const limit = axis === 'x' ? 282 : 154
    const ratio = bounds[size]
      ? Math.max(
          (span(node.first, axis) * limit) / pixels,
          Math.min(node.ratio, 1 - (span(node.second, axis) * limit) / pixels),
        )
      : node.ratio
    dividers.push({ axis, ratio, box, path })
    const cut = box[size] * ratio
    visit(node.first, { ...box, [size]: cut }, path + '0')
    visit(node.second, { ...box, [start]: box[start] + cut, [size]: box[size] - cut }, path + '1')
  }
  if (tree) visit(tree, { left: 0, top: 0, width: 100, height: 100 }, '')
  return { panes, dividers }
}

export function span(tree: Layout | null, axis: Axis): number {
  if (!tree || typeof tree === 'string') return tree ? 1 : 0
  const a = span(tree.first, axis),
    b = span(tree.second, axis)
  return tree.axis === axis ? a + b : Math.max(a, b)
}

export type DropZone = 'left' | 'right' | 'top' | 'bottom' | 'center'

export function dropZone(x: number, y: number): DropZone {
  const nearest = Math.min(x, y, 1 - x, 1 - y)
  if (nearest > 0.25) return 'center'
  if (nearest === x) return 'left'
  if (nearest === y) return 'top'
  return 1 - x === nearest ? 'right' : 'bottom'
}

export function moveTab<T extends { key: string }>(tabs: T[], source: string, target: string, after: boolean) {
  if (source === target) return tabs
  const moving = tabs.find((tab) => tab.key === source)
  const rest = tabs.filter((tab) => tab.key !== source)
  const at = rest.findIndex((tab) => tab.key === target)
  if (!moving || at < 0) return tabs
  rest.splice(at + Number(after), 0, moving)
  return rest
}

// Move the existing pane, never clone a process or leave a duplicate leaf.
export function dock(tree: Layout | null, source: string, target: string, zone: DropZone): Layout {
  if (!tree) return source
  const keys = leaves(tree)
  if (source === target || !keys.includes(target)) return tree
  const visible = keys.includes(source)
  if (!visible && keys.length >= 4 && zone !== 'center') return tree
  const root = zone === 'center' ? tree : removePane(tree, source)!
  function visit(node: Layout): Layout {
    if (typeof node !== 'string') return { ...node, first: visit(node.first), second: visit(node.second) }
    if (node !== target) return node === source ? target : node
    if (zone === 'center') return source
    const before = zone === 'left' || zone === 'top'
    return {
      axis: zone === 'left' || zone === 'right' ? 'x' : 'y',
      ratio: 0.5,
      first: before ? source : target,
      second: before ? target : source,
    }
  }
  return visit(root)
}

export type Page = 'workspace' | 'history' | 'insights'
export type Navigation = { page: Page; previous: Page; history: boolean; insights: boolean }
export const initialNavigation: Navigation = { page: 'history', previous: 'workspace', history: true, insights: false }

// Page tabs only control visibility. Live panes belong to the workspace for its entire lifetime.
export function navigate(state: Navigation, action: Page | 'closeHistory' | 'closeInsights'): Navigation {
  if (action === 'closeHistory' || action === 'closeInsights') {
    const closed = action === 'closeHistory' ? 'history' : 'insights'
    const previous = state.previous === closed ? 'workspace' : state.previous
    return { ...state, [closed]: false, page: state.page === closed ? previous : state.page, previous: 'workspace' }
  }
  if (action === state.page) return state
  return {
    ...state,
    previous: state.page,
    page: action,
    history: state.history || action === 'history',
    insights: state.insights || action === 'insights',
  }
}
