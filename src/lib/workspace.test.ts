import { describe, it, expect } from 'vitest'
import { dock, dropZone, moveTab, geometry, leaves, preset, removePane, resize, split } from './workspace'

describe('workspace split tree', () => {
  it('keeps identities while mixing directions and collapsing empty branches', () => {
    const pair = split('agent', 'agent', 'shell', 'x')
    const mixed = split(pair, 'shell', 'agent2', 'y')
    expect(geometry(mixed).panes.get('agent2')).toEqual({ top: 50, left: 50, width: 50, height: 50 })
    expect(split(mixed, 'agent', 'shell', 'x')).toEqual(mixed)
    expect(removePane(mixed, 'agent2')).toEqual(pair)
    expect(removePane('shell', 'shell')).toBeNull()
  })
  it('resizes only one row and clamps a drag outside the board', () => {
    const grid = preset(['a', 'b', 'c', 'd'], 'y')!
    const next = resize(grid, '1', 1.1)
    expect(geometry(next).panes.get('c')?.width).toBe(80)
    expect(geometry(next).panes.get('a')?.width).toBe(50)
    expect(geometry(next, { width: 700, height: 480 }).panes.get('d')!.width * 7).toBeCloseTo(282)
    expect(leaves(next)).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('dragging tabs', () => {
  it('orders on either side without changing the tab objects', () => {
    const a = { key: 'a' },
      b = { key: 'b' },
      c = { key: 'c' }
    expect(moveTab([a, b, c], 'a', 'c', true)).toEqual([b, c, a])
    expect(moveTab([a, b, c], 'c', 'a', false)[0]).toBe(c)
  })
  it('docks an existing pane on any edge without duplicating its session', () => {
    const pair = split('a', 'a', 'b', 'x')
    for (const [x, y, edge] of [
      [0.1, 0.5, 'left'],
      [0.9, 0.5, 'right'],
      [0.5, 0.1, 'top'],
      [0.5, 0.9, 'bottom'],
    ] as const) {
      expect(dropZone(x, y)).toBe(edge)
      const layout = dock(pair, 'a', 'b', edge)
      expect(leaves(layout).toSorted()).toEqual(['a', 'b'])
      const rect = geometry(layout).panes.get('a')!
      expect([rect.left, rect.top, rect.width, rect.height]).toEqual(
        edge === 'left'
          ? [0, 0, 50, 100]
          : edge === 'right'
            ? [50, 0, 50, 100]
            : edge === 'top'
              ? [0, 0, 100, 50]
              : [0, 50, 100, 50],
      )
    }
  })
  it('swaps visible panes, replaces with a hidden tab and caps splits at four', () => {
    const grid = preset(['a', 'b', 'c', 'd'], 'y')
    expect(leaves(dock(grid, 'a', 'd', 'center'))).toEqual(['d', 'b', 'c', 'a'])
    expect(leaves(dock(grid, 'e', 'b', 'center'))).toEqual(['a', 'e', 'c', 'd'])
    expect(dock(grid, 'e', 'a', 'left')).toBe(grid)
    expect(dock(grid, 'a', 'a', 'right')).toBe(grid)
    expect(leaves(dock('b', 'a', 'b', 'bottom'))).toEqual(['b', 'a'])
  })
})
