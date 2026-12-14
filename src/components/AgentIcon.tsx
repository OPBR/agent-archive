import { AGENTS, type AgentId } from '../lib/types'

/**
 * A small, theme-aware agent tile. Glyphs are original monograms / geometric
 * marks rather than third-party brand logos: official brand assets generally
 * require written permission and forbid recolouring, so they cannot be
 * redistributed with an MIT app. Brand-inspired colours still make agents easy
 * to tell apart at a glance.
 */
export function AgentIcon({ agent, size = 18, muted = false }: { agent: AgentId; size?: number; muted?: boolean }) {
  const meta = AGENTS[agent]
  return (
    <span
      className={`agent-icon${muted ? ' muted' : ''}`}
      style={{
        width: size,
        height: size,
        background: muted ? undefined : meta.color,
        color: muted ? undefined : contrastText(meta.color),
        fontSize: Math.round(size * 0.58),
      }}
      aria-hidden="true"
      title={meta.label}
    >
      {meta.glyph}
    </span>
  )
}

/** Pick near-black or white text for a brand tile, whichever reads better. */
function contrastText(hex: string): string {
  const value = hex.replace('#', '')
  if (value.length !== 6) return '#141414'
  const r = Number.parseInt(value.slice(0, 2), 16)
  const g = Number.parseInt(value.slice(2, 4), 16)
  const b = Number.parseInt(value.slice(4, 6), 16)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance > 0.6 ? '#141414' : '#ffffff'
}
