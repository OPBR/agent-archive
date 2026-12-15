import { describe, expect, it } from 'vitest'
import {
  canDismissUpdate,
  initialUpdateFlow,
  isUpdateBusy,
  updateFlowReducer,
  type UpdateAction,
  type UpdateFlowState,
} from './updateFlow'
import type { UpdateSummary } from './updater'

const V1: UpdateSummary = { version: '0.2.0', date: '2026-01-01T00:00:00Z', body: 'Notes' }
const V2: UpdateSummary = { version: '0.2.1', body: 'Newer notes' }

function apply(state: UpdateFlowState, ...actions: UpdateAction[]): UpdateFlowState {
  return actions.reduce(updateFlowReducer, state)
}

describe('updateFlowReducer', () => {
  it('shows a startup hint without opening the dialog', () => {
    const state = apply(
      initialUpdateFlow,
      { type: 'check-started', id: 1, manual: false },
      { type: 'check-result', id: 1, manual: false, summary: V1 },
    )
    expect(state.open).toBe(false)
    expect(state.hint).toEqual(V1)
    expect(state.dialog).toEqual({ kind: 'idle' })
    expect(state.activeRequest).toBeNull()
  })

  it('keeps the startup check silent on failure', () => {
    const state = apply(
      initialUpdateFlow,
      { type: 'check-started', id: 1, manual: false },
      { type: 'check-failed', id: 1, manual: false, message: 'offline' },
    )
    expect(state).toEqual({ ...initialUpdateFlow, activeRequest: null })
  })

  it('keeps an existing hint when a startup check finds nothing', () => {
    const withHint: UpdateFlowState = { ...initialUpdateFlow, hint: V1 }
    const state = apply(
      withHint,
      { type: 'check-started', id: 2, manual: false },
      { type: 'check-result', id: 2, manual: false, summary: null },
    )
    expect(state.hint).toEqual(V1)
  })

  it('opens the dialog for manual checks and updates or clears the hint', () => {
    const found = apply(
      initialUpdateFlow,
      { type: 'check-started', id: 1, manual: true },
      { type: 'check-result', id: 1, manual: true, summary: V1 },
    )
    expect(found.open).toBe(true)
    expect(found.hint).toEqual(V1)
    expect(found.dialog).toEqual({ kind: 'available', summary: V1 })

    const none = apply(
      found,
      { type: 'check-started', id: 2, manual: true },
      { type: 'check-result', id: 2, manual: true, summary: null },
    )
    expect(none.open).toBe(true)
    expect(none.hint).toBeNull()
    expect(none.dialog).toEqual({ kind: 'up-to-date' })
  })

  it('keeps the hint when a manual check fails and records the summary', () => {
    const state = apply(
      { ...initialUpdateFlow, hint: V1 },
      { type: 'check-started', id: 1, manual: true },
      { type: 'check-failed', id: 1, manual: true, message: 'network down' },
    )
    expect(state.open).toBe(true)
    expect(state.hint).toEqual(V1)
    expect(state.dialog).toEqual({ kind: 'error', message: 'network down', summary: V1 })
  })

  it('ignores a late result from a dismissed check', () => {
    const checking = apply(initialUpdateFlow, { type: 'check-started', id: 1, manual: true })
    expect(checking.dialog).toEqual({ kind: 'checking' })

    const dismissed = updateFlowReducer(checking, { type: 'dismiss' })
    expect(dismissed.open).toBe(false)
    expect(dismissed.dialog).toEqual({ kind: 'idle' })
    expect(dismissed.activeRequest).toBeNull()

    const late = updateFlowReducer(dismissed, { type: 'check-result', id: 1, manual: true, summary: V1 })
    expect(late).toEqual(dismissed)
  })

  it('ignores stale request ids and overlapping startup checks', () => {
    const first = apply(initialUpdateFlow, { type: 'check-started', id: 1, manual: true })
    const second = apply(first, { type: 'check-started', id: 2, manual: true })
    expect(second.activeRequest).toBe(2)

    const stale = updateFlowReducer(second, { type: 'check-result', id: 1, manual: true, summary: V1 })
    expect(stale).toEqual(second)

    const manualChecking = apply(initialUpdateFlow, { type: 'check-started', id: 3, manual: true })
    const startupDuringManual = updateFlowReducer(manualChecking, { type: 'check-started', id: 4, manual: false })
    expect(startupDuringManual).toEqual(manualChecking)
  })

  it('closes the dialog but keeps the hint when dismissed', () => {
    const available = apply({ ...initialUpdateFlow, hint: V1 }, { type: 'open-hint' })
    expect(available.open).toBe(true)
    expect(available.dialog).toEqual({ kind: 'available', summary: V1 })

    const dismissed = updateFlowReducer(available, { type: 'dismiss' })
    expect(dismissed.open).toBe(false)
    expect(dismissed.dialog).toEqual({ kind: 'idle' })
    expect(dismissed.hint).toEqual(V1)
  })

  it('does nothing when opening a hint that does not exist', () => {
    expect(updateFlowReducer(initialUpdateFlow, { type: 'open-hint' })).toBe(initialUpdateFlow)
  })

  it('tracks download progress, installing and restarting states', () => {
    const downloading = apply(
      { ...initialUpdateFlow, open: true, hint: V1 },
      { type: 'check-started', id: 1, manual: true },
      { type: 'check-result', id: 1, manual: true, summary: V1 },
      { type: 'install-started' },
    )
    expect(downloading.dialog).toEqual({ kind: 'downloading', summary: V1, percent: 0 })
    expect(isUpdateBusy(downloading.dialog)).toBe(true)
    expect(canDismissUpdate(downloading.dialog)).toBe(false)

    const progress = updateFlowReducer(downloading, { type: 'install-progress', percent: 42.6 })
    expect(progress.dialog).toEqual({ kind: 'downloading', summary: V1, percent: 43 })
    const clamped = updateFlowReducer(downloading, { type: 'install-progress', percent: 140 })
    expect(clamped.dialog).toEqual({ kind: 'downloading', summary: V1, percent: 100 })

    const installing = updateFlowReducer(progress, { type: 'install-installing' })
    expect(installing.dialog).toEqual({ kind: 'installing', summary: V1 })

    const restarting = updateFlowReducer(installing, { type: 'install-restarting' })
    expect(restarting.dialog).toEqual({ kind: 'restarting', summary: V1 })

    // Dismissal is refused while busy.
    expect(updateFlowReducer(progress, { type: 'dismiss' })).toBe(progress)
    expect(updateFlowReducer(installing, { type: 'dismiss' })).toBe(installing)
    expect(updateFlowReducer(restarting, { type: 'dismiss' })).toBe(restarting)
  })

  it('only starts installing from the available state', () => {
    const upToDate = apply(
      initialUpdateFlow,
      { type: 'check-started', id: 1, manual: true },
      { type: 'check-result', id: 1, manual: true, summary: null },
    )
    expect(updateFlowReducer(upToDate, { type: 'install-started' })).toBe(upToDate)
  })

  it('refreshes the dialog when the manifest changed or no update remains', () => {
    const downloading = apply(
      { ...initialUpdateFlow, open: true, hint: V1 },
      { type: 'open-hint' },
      { type: 'install-started' },
    )

    const changed = updateFlowReducer(downloading, { type: 'install-superseded', summary: V2 })
    expect(changed.open).toBe(true)
    expect(changed.hint).toEqual(V2)
    expect(changed.dialog).toEqual({ kind: 'available', summary: V2 })

    const gone = updateFlowReducer(downloading, { type: 'install-superseded', summary: null })
    expect(gone.open).toBe(true)
    expect(gone.hint).toBeNull()
    expect(gone.dialog).toEqual({ kind: 'up-to-date' })
  })

  it('turns install failures into an error that keeps the summary', () => {
    const downloading = apply(
      { ...initialUpdateFlow, open: true, hint: V1 },
      { type: 'open-hint' },
      { type: 'install-started' },
    )
    const failed = updateFlowReducer(downloading, { type: 'install-failed', message: 'signature mismatch' })
    expect(failed.dialog).toEqual({ kind: 'error', message: 'signature mismatch', summary: V1 })
    expect(failed.open).toBe(true)
    expect(failed.hint).toEqual(V1)

    // Failures outside download/install are ignored.
    const unexpected = updateFlowReducer(initialUpdateFlow, { type: 'install-failed', message: 'x' })
    expect(unexpected).toBe(initialUpdateFlow)
  })

  it('ignores progress and restart transitions in the wrong state', () => {
    const available = apply({ ...initialUpdateFlow, hint: V1 }, { type: 'open-hint' })
    expect(updateFlowReducer(available, { type: 'install-progress', percent: 10 })).toBe(available)
    expect(updateFlowReducer(available, { type: 'install-installing' })).toBe(available)
    expect(updateFlowReducer(available, { type: 'install-restarting' })).toBe(available)
    expect(updateFlowReducer(available, { type: 'install-superseded', summary: null })).toBe(available)
  })
})
