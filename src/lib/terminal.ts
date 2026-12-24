import type { AgentId } from './types'

export type TerminalStatus = 'starting' | 'running' | 'exited' | 'error'

export interface TerminalLaunchSpec {
  tool: string
  args: string[]
  cwd: string
  command: string
}

export interface TerminalSessionState {
  /** Backend terminal id; null while starting or after a launch error. */
  id: string | null
  sessionKey: string
  agent: AgentId
  title: string
  spec: TerminalLaunchSpec
  status: TerminalStatus
  exitCode?: number
  error?: string
  minimized: boolean
  maximized: boolean
}

export interface TerminalOutputPayload {
  id: string
  data: number[]
}

export interface TerminalExitPayload {
  id: string
  code: number
  success: boolean
  error?: string | null
}
