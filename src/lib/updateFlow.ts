import type { UpdateSummary } from './updater'

/**
 * Pure state machine for update checks. The sidebar hint and the dialog are
 * tracked separately so closing the dialog keeps the "new version" card and a
 * late response from a dismissed check can never reopen it.
 */

export type UpdateDialogState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'up-to-date' }
  | { kind: 'available'; summary: UpdateSummary }
  | { kind: 'downloading'; summary: UpdateSummary; percent: number }
  | { kind: 'installing'; summary: UpdateSummary }
  | { kind: 'restarting'; summary: UpdateSummary }
  | { kind: 'error'; message: string; summary?: UpdateSummary }

export type UpdateFlowState = {
  open: boolean
  hint: UpdateSummary | null
  dialog: UpdateDialogState
  activeRequest: number | null
}

export type UpdateAction =
  | { type: 'check-started'; id: number; manual: boolean }
  | { type: 'check-result'; id: number; manual: boolean; summary: UpdateSummary | null }
  | { type: 'check-failed'; id: number; manual: boolean; message: string }
  | { type: 'open-hint' }
  | { type: 'dismiss' }
  | { type: 'install-started' }
  | { type: 'install-progress'; percent: number }
  | { type: 'install-installing' }
  | { type: 'install-restarting' }
  | { type: 'install-superseded'; summary: UpdateSummary | null }
  | { type: 'install-failed'; message: string }

export const initialUpdateFlow: UpdateFlowState = {
  open: false,
  hint: null,
  dialog: { kind: 'idle' },
  activeRequest: null,
}

export function isUpdateBusy(dialog: UpdateDialogState): boolean {
  return dialog.kind === 'downloading' || dialog.kind === 'installing' || dialog.kind === 'restarting'
}

export function canDismissUpdate(dialog: UpdateDialogState): boolean {
  return !isUpdateBusy(dialog)
}

function activeSummary(dialog: UpdateDialogState): UpdateSummary | undefined {
  switch (dialog.kind) {
    case 'available':
    case 'downloading':
    case 'installing':
    case 'restarting':
      return dialog.summary
    case 'error':
      return dialog.summary
    default:
      return undefined
  }
}

export function updateFlowReducer(state: UpdateFlowState, action: UpdateAction): UpdateFlowState {
  switch (action.type) {
    case 'check-started':
      if (!action.manual && state.dialog.kind === 'checking') return state
      return {
        ...state,
        activeRequest: action.id,
        ...(action.manual ? { open: true, dialog: { kind: 'checking' } as const } : {}),
      }

    case 'check-result': {
      if (action.id !== state.activeRequest) return state
      if (action.manual) {
        return {
          ...state,
          activeRequest: null,
          open: true,
          hint: action.summary,
          dialog: action.summary ? { kind: 'available', summary: action.summary } : { kind: 'up-to-date' },
        }
      }
      return {
        ...state,
        activeRequest: null,
        hint: action.summary ?? state.hint,
      }
    }

    case 'check-failed': {
      if (action.id !== state.activeRequest) return state
      if (!action.manual) return { ...state, activeRequest: null }
      return {
        ...state,
        activeRequest: null,
        open: true,
        dialog: { kind: 'error', message: action.message, summary: state.hint ?? undefined },
      }
    }

    case 'open-hint': {
      if (!state.hint) return state
      return { ...state, open: true, dialog: { kind: 'available', summary: state.hint } }
    }

    case 'dismiss': {
      if (isUpdateBusy(state.dialog)) return state
      if (!state.open && state.dialog.kind === 'idle') return state
      return {
        ...state,
        open: false,
        dialog: { kind: 'idle' },
        activeRequest: state.dialog.kind === 'checking' ? null : state.activeRequest,
      }
    }

    case 'install-started': {
      if (state.dialog.kind !== 'available') return state
      return { ...state, dialog: { kind: 'downloading', summary: state.dialog.summary, percent: 0 } }
    }

    case 'install-progress': {
      if (state.dialog.kind !== 'downloading') return state
      const percent = Math.max(0, Math.min(100, Math.round(action.percent)))
      return { ...state, dialog: { ...state.dialog, percent } }
    }

    case 'install-installing': {
      if (state.dialog.kind !== 'downloading') return state
      return { ...state, dialog: { kind: 'installing', summary: state.dialog.summary } }
    }

    case 'install-restarting': {
      const summary = activeSummary(state.dialog)
      if (!summary || !isUpdateBusy(state.dialog)) return state
      return { ...state, dialog: { kind: 'restarting', summary } }
    }

    case 'install-superseded': {
      if (!isUpdateBusy(state.dialog)) return state
      return {
        ...state,
        open: true,
        hint: action.summary,
        activeRequest: null,
        dialog: action.summary ? { kind: 'available', summary: action.summary } : { kind: 'up-to-date' },
      }
    }

    case 'install-failed': {
      if (state.dialog.kind !== 'downloading' && state.dialog.kind !== 'installing') return state
      return {
        ...state,
        dialog: { kind: 'error', message: action.message, summary: state.dialog.summary },
      }
    }
  }
}
