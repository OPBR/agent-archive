import type { CSSProperties } from 'react'
import { AGENTS, type AgentId } from '../lib/types'
import { AGENT_ICONS } from '../lib/agentIcons'

/**
 * A small brand mark for an agent. Path data comes from LobeHub's MIT-licensed
 * icon set and renders in the agent's colour, or `iconColor` when the brand
 * colour is unreadable on our chips. Falls back to the old glyph if an icon is
 * ever missing from the registry.
 */
export function AgentIcon({ agent, size = 18, muted = false }: { agent: AgentId; size?: number; muted?: boolean }) {
  const meta = AGENTS[agent]
  const icon = AGENT_ICONS[agent]
  const style = {
    width: size,
    height: size,
    '--agent-color': meta.iconColor ?? meta.color,
  } as CSSProperties
  return (
    <span className={`agent-icon${muted ? ' muted' : ''}`} style={style} aria-hidden="true" title={meta.label}>
      {icon ? (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="currentColor"
          fillRule="evenodd"
          focusable="false"
          aria-hidden="true"
        >
          {icon.paths.map((d, index) => (
            <path key={index} d={d} clipRule="evenodd" />
          ))}
        </svg>
      ) : (
        <span style={{ fontSize: Math.round(size * 0.58) }}>{meta.glyph}</span>
      )}
    </span>
  )
}
