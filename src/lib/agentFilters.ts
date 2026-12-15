import type { AgentId } from './types'

/**
 * Which agent chips to show. The demo shows all agents so every icon stays
 * explorable. Real mode shows only agents found on this machine, so a chip is
 * never dead and OpenCode cannot be pushed out of view by agents the user does
 * not have. If the active filter is currently undetected it stays pinned
 * first, so selecting an agent and then rescanning never silently drops the
 * selection.
 */
export function chipAgents(
  mode: 'sample' | 'real',
  detected: ReadonlySet<AgentId> | null,
  active: AgentId | 'all',
  order: readonly AgentId[],
): AgentId[] {
  if (mode === 'sample' || detected === null) return [...order]
  const present = order.filter((agent) => detected.has(agent))
  if (active !== 'all' && !present.includes(active)) return [active, ...present]
  return present
}
