import type { AgentId } from './types'

/**
 * Which agent chips to show. Only agents found on this machine are shown, so
 * a chip is never dead and OpenCode cannot be pushed out of view by agents the
 * user does not have. Before detection finishes every agent is shown. If the
 * active filter is currently undetected it stays pinned first, so selecting an
 * agent and then rescanning never silently drops the selection.
 */
export function chipAgents(
  detected: ReadonlySet<AgentId> | null,
  active: AgentId | 'all',
  order: readonly AgentId[],
): AgentId[] {
  if (detected === null) return [...order]
  const present = order.filter((agent) => detected.has(agent))
  if (active !== 'all' && !present.includes(active)) return [active, ...present]
  return present
}
