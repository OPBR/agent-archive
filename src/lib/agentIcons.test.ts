import { describe, expect, it } from 'vitest'
import { AGENTS } from './types'
import { AGENT_ICONS } from './agentIcons'

describe('agent icon registry', () => {
  it('covers every agent exactly once', () => {
    expect(Object.keys(AGENT_ICONS).toSorted()).toEqual(Object.keys(AGENTS).toSorted())
  })

  it('uses offline path data only', () => {
    for (const icon of Object.values(AGENT_ICONS)) {
      expect(icon.paths.length).toBeGreaterThan(0)
      expect(icon.source).toMatch(/\.svg$/)
      for (const path of icon.paths) {
        expect(path).toMatch(/^M/)
        expect(path).not.toMatch(/https?:|<script|url\(/)
      }
    }
  })
})
