import { describe, expect, it } from 'vitest'
import { chipAgents } from './agentFilters'
import type { AgentId } from './types'

const ORDER: AgentId[] = ['claude-code', 'codex', 'opencode', 'cursor']

describe('chipAgents', () => {
  it('shows all agents before detection finishes', () => {
    expect(chipAgents(null, 'all', ORDER)).toEqual(ORDER)
  })

  it('shows only detected agents', () => {
    expect(chipAgents(new Set(['opencode', 'cursor']), 'all', ORDER)).toEqual(['opencode', 'cursor'])
  })

  it('pins an active filter that is no longer detected', () => {
    expect(chipAgents(new Set(['opencode']), 'codex', ORDER)).toEqual(['codex', 'opencode'])
  })

  it('keeps detection order stable for chip layout', () => {
    const detected = new Set<AgentId>(['cursor', 'claude-code'])
    expect(chipAgents(detected, 'all', ORDER)).toEqual(['claude-code', 'cursor'])
  })
})
