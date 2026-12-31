import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { invoke } from '@tauri-apps/api/core'
import { isDesktop } from '../lib/updater'
import type { DictKey, TFunc } from '../lib/i18n'
import { ComposerIcon } from './ClaudeControls'

type Branch = { name: string; local: string; remote: boolean; create: boolean }
type Repository = { root: string; current: string | null }
const tasks = new Map<string, number>()
const fetching = new Set<string>()
const switching = new Set<string>()
const listeners = new Set<() => void>()
function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}
function notifyPanes() {
  for (const listener of listeners) listener()
}

// Each pane owns a CLI, but a checkout changes the worktree for every pane.
export function useChatRepository(cwd: string, active: boolean, busy: boolean) {
  const [repo, setRepo] = useState<Repository | null>(null)
  const root = repo?.root ?? ''
  const locked = useSyncExternalStore(subscribe, () => switching.has(root))
  const inUse = useSyncExternalStore(subscribe, () => tasks.has(root))
  useLayoutEffect(() => {
    if (!root || !busy) return
    tasks.set(root, (tasks.get(root) ?? 0) + 1)
    notifyPanes()
    return () => {
      const remaining = (tasks.get(root) ?? 1) - 1
      if (remaining) tasks.set(root, remaining)
      else tasks.delete(root)
      notifyPanes()
    }
  }, [root, busy])
  useEffect(() => {
    if ((!active && !busy) || !isDesktop()) return
    let version = 0
    const refresh = () => {
      const id = ++version
      void invoke<Repository | null>('chat_branch', { cwd })
        .then((value) => {
          if (id === version) setRepo(value || null)
          return undefined
        })
        .catch(() => {
          if (id === version) setRepo(null)
        })
    }
    refresh()
    window.addEventListener('focus', refresh)
    window.addEventListener('archive-branch-change', refresh)
    return () => {
      version++
      window.removeEventListener('focus', refresh)
      window.removeEventListener('archive-branch-change', refresh)
    }
  }, [active, cwd, busy])
  return { repo, locked, disabled: busy || inUse || locked }
}

function errorKey(error: unknown): DictKey {
  switch (String(error)) {
    case 'noRemote':
      return 'gitNoRemote'
    case 'missing':
      return 'gitMissing'
    case 'dirty':
      return 'gitDirty'
    case 'occupied':
      return 'gitOccupied'
    case 'changed':
      return 'gitChanged'
    case 'filters':
      return 'gitFilters'
    case 'config':
      return 'gitConfig'
    case 'protected':
      return 'gitProtected'
    case 'list':
      return 'gitListError'
    default:
      return 'gitSwitchError'
  }
}

type Props = ReturnType<typeof useChatRepository> & { cwd: string; active: boolean; t: TFunc }
export function ChatRepository({ cwd, active, t, repo, disabled, locked }: Props) {
  const [open, setOpen] = useState(false)
  const [branches, setBranches] = useState<Branch[] | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<DictKey | null>(null)
  const anchor = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const refreshing = useSyncExternalStore(subscribe, () => fetching.has(repo?.root ?? ''))
  const [refreshed, setRefreshed] = useState(false)
  const visible = open && active && !!repo
  const current = repo?.current ?? t('gitDetached')
  const search = query.trim().toLowerCase()
  const matches = branches?.filter(
    (b) => b.name.toLowerCase().includes(search) || b.local.toLowerCase().includes(search),
  )
  if (open && (!active || !repo || (disabled && !locked))) setOpen(false)
  function toggle() {
    setRefreshed(false)
    setBranches(null)
    setQuery('')
    setError(null)
    setOpen(!open)
  }
  useEffect(() => {
    if (!visible || refreshing) return
    let stale = false
    void invoke<Branch[]>('chat_branches', { cwd })
      .then((names) => {
        if (!stale) setBranches(names)
        return undefined
      })
      .catch((err: unknown) => {
        if (!stale) setError(errorKey(err))
      })
    return () => {
      stale = true
    }
  }, [visible, cwd, refreshing])
  useLayoutEffect(() => {
    const box = popup.current,
      button = anchor.current
    if (!visible || !box || !button) return
    const align = () => {
      const rect = button.getBoundingClientRect()
      box.style.left = Math.max(8, Math.min(rect.left, innerWidth - box.offsetWidth - 8)) + 'px'
      box.style.bottom = Math.max(8, innerHeight - rect.top + 6) + 'px'
      box.style.maxHeight = Math.max(80, rect.top - 14) + 'px'
    }
    const outside = (e: PointerEvent) => {
      if (!box.contains(e.target as Node) && !button.contains(e.target as Node)) setOpen(false)
    }
    align()
    box.querySelector('input')?.focus({ preventScroll: true })
    window.addEventListener('resize', align)
    document.addEventListener('pointerdown', outside, true)
    return () => {
      window.removeEventListener('resize', align)
      document.removeEventListener('pointerdown', outside, true)
    }
  }, [visible])
  async function refreshRemotes() {
    if (!repo || disabled || fetching.has(repo.root) || switching.has(repo.root)) return
    fetching.add(repo.root)
    notifyPanes()
    setError(null)
    setRefreshed(false)
    try {
      await invoke('chat_fetch_branches', { cwd })
      setRefreshed(true)
    } catch (err) {
      const key = errorKey(err)
      setError(key === 'gitSwitchError' ? 'gitFetchError' : key)
    } finally {
      fetching.delete(repo.root)
      notifyPanes()
    }
  }
  async function choose(branch: Branch) {
    if (
      !repo ||
      disabled ||
      fetching.has(repo.root) ||
      branch.local === repo.current ||
      tasks.has(repo.root) ||
      switching.has(repo.root)
    )
      return
    switching.add(repo.root)
    notifyPanes()
    setError(null)
    try {
      await invoke('chat_switch_branch', { cwd, branch, expected: repo.current })
      setOpen(false)
      anchor.current?.focus()
    } catch (err) {
      setError(errorKey(err))
    } finally {
      switching.delete(repo.root)
      notifyPanes()
      window.dispatchEvent(new Event('archive-branch-change'))
    }
  }
  return (
    <div className="cc-context">
      <span>
        <ComposerIcon name="local" />
        {t('ccLocal')}
      </span>
      <span title={cwd}>
        <ComposerIcon name="folder" />
        <b>{cwd.split(/[\\/]/).filter(Boolean).at(-1) || cwd}</b>
      </span>
      {repo && (
        <button
          type="button"
          ref={anchor}
          className="chat-branch"
          disabled={disabled}
          aria-label={t('gitSwitch') + ' · ' + current}
          aria-haspopup="dialog"
          aria-expanded={visible}
          title={disabled ? t(locked ? 'gitSwitching' : 'gitBusy') : current}
          onClick={toggle}
        >
          <ComposerIcon name="branch" />
          <b>{locked ? t('gitSwitching') : current}</b>
          <ComposerIcon name="down" />
        </button>
      )}
      {visible &&
        createPortal(
          <div
            ref={popup}
            className="cc-popup git-picker"
            role="dialog"
            aria-label={t('gitSwitch')}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                setOpen(false)
                anchor.current?.focus()
              }
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                const nodes = Array.from(
                  e.currentTarget.querySelectorAll<HTMLElement>('input, .git-choices button:not(:disabled)'),
                )
                const i = nodes.indexOf(e.target as HTMLElement)
                nodes[(i + (e.key === 'ArrowUp' ? -1 : 1) + nodes.length) % nodes.length]?.focus()
              }
            }}
          >
            <div className="git-heading">
              <strong>{t('gitSwitch')}</strong>
              <span role="status">
                {refreshing ? t('gitRefreshing') : refreshed && !error ? t('gitRefreshed') : ''}
              </span>
              <button
                type="button"
                className="git-refresh"
                aria-label={t('gitRefresh')}
                title={t('gitRefresh')}
                aria-busy={refreshing}
                disabled={disabled || refreshing}
                onClick={() => void refreshRemotes()}
              >
                <ComposerIcon name="refresh" />
              </button>
            </div>
            <input
              type="search"
              value={query}
              placeholder={t('gitSearch')}
              aria-label={t('gitSearch')}
              onChange={(e) => setQuery(e.target.value)}
            />
            {error && <p role="alert">{t(error)}</p>}
            {!error && !refreshing && (!matches || !matches.length) && (
              <small>{t(matches ? 'gitEmpty' : 'gitLoading')}</small>
            )}
            <div className="git-choices">
              {[false, true].map((remote) => {
                const group = matches?.filter((b) => b.remote === remote)
                if (!group?.length) return null
                return (
                  <section key={String(remote)}>
                    <h4>{t(remote ? 'gitRemote' : 'gitLocal')}</h4>
                    {group.map((branch) => {
                      const selected = branch.local === repo.current
                      const detail = remote
                        ? t(branch.create ? 'gitTrackNew' : 'gitTrackExisting', { name: branch.local })
                        : ''
                      return (
                        <button
                          type="button"
                          key={branch.name}
                          disabled={disabled || refreshing || selected}
                          aria-current={selected}
                          title={detail ? branch.name + ' · ' + detail : branch.name}
                          onClick={() => void choose(branch)}
                        >
                          <ComposerIcon name="branch" />
                          <span className="git-name">
                            <b>{branch.name}</b>
                            {detail && <small>{detail}</small>}
                          </span>
                          {selected && <span aria-hidden="true">✓</span>}
                        </button>
                      )
                    })}
                  </section>
                )
              })}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
