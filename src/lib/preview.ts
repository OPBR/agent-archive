import { createContext, useContext, useEffect, useState } from 'react'
import type { AgentId, AgentSession } from './types'
import type { LocalTools } from './backend'
import type { Lang } from './i18n'

// Only the documentation entry provides this context. The desktop and CLI
// never depend on the example projects or their simulated services.
export interface Preview {
  sessions: AgentSession[]
  tools: LocalTools
  language: Lang
  read<T>(key: string, fallback: T): T
  write(key: string, value: unknown): void
  onAgent(select: (id: AgentId) => void): () => void
  changeLanguage(lang: Lang): void
}
export const PreviewContext = createContext<Preview | null>(null)

export function usePreviewState<T>(key: string, initial: T) {
  const preview = useContext(PreviewContext)
  const [value, setValue] = useState<T>(() => (preview ? preview.read(key, initial) : initial))
  useEffect(() => {
    preview?.write(key, value)
  }, [key, preview, value])
  return [value, setValue] as const
}
