import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { invoke } from '@tauri-apps/api/core'
import type { ClaudeOptions } from '../lib/chatConnection'
import type { ChatModel, ChatModelOption } from '../lib/chatProtocol'
import type { TFunc } from '../lib/i18n'
import { isDesktop } from '../lib/updater'
import { AgentIcon } from './AgentIcon'

const icons = {
  plus: 'M4 12h16M12 4v16',
  shield: 'M12 3l8 4v5q0 6-8 9-8-3-8-9V7zM12 8v5m0 3v.1',
  down: 'M6 9l6 6 6-6',
  send: 'M12 20V4m-7 7 7-7 7 7',
  stop: 'M6 6h12v12H6z',
  local: 'M3 4h18v6H3zM3 14h18v6H3zM6 7h1m-1 10h1',
  folder: 'M2 5h7l2 2h11v13H2z',
  branch: 'M6 3v12m0 0a3 3 0 1 0 0 6 3 3 0 1 0 0-6zm0 0q12 0 12-7m0 0a3 3 0 1 0 0-6 3 3 0 1 0 0 6z',
}
export function ComposerIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill={name === 'stop' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={icons[name]} />
    </svg>
  )
}

const modes = [
  [undefined, 'ccDefault', 'ccDefaultInfo'],
  ['manual', 'ccManual', 'ccManualInfo'],
  ['plan', 'ccPlan', 'ccPlanInfo'],
  ['acceptEdits', 'ccEdits', 'ccEditsInfo'],
] as const
const efforts = [
  [undefined, 'ccDefault'],
  ['low', 'ccLow'],
  ['medium', 'ccMedium'],
  ['high', 'ccHigh'],
  ['xhigh', 'ccXHigh'],
  ['max', 'ccMax'],
] as const
const models = ['sonnet', 'opus', 'haiku']
const modelLabel = (model: string) => (models.includes(model) ? model[0].toUpperCase() + model.slice(1) : model)
const fallbackModels: ChatModelOption[] = models.map((value) => ({ value, label: modelLabel(value) }))

interface Props {
  t: TFunc
  value: ClaudeOptions
  model: ChatModel | null
  models: ChatModelOption[]
  onChange: (options: ClaudeOptions) => void
  busy: boolean
  active: boolean
}

export function ClaudeControls({ t, value, model, models: reportedModels, onChange, busy, active }: Props) {
  const [panel, setPanel] = useState<'mode' | 'model' | null>(null)
  const [custom, setCustom] = useState('')
  const anchor = useRef<HTMLButtonElement | null>(null)
  const popup = useRef<HTMLDivElement>(null)
  const mode = t(modes.find(([v]) => v === value.mode)![1])
  const choices = reportedModels.length ? reportedModels : fallbackModels
  const currentOption = model
    ? choices.find((item) => item.value === model.id || item.resolved === model.id)
    : undefined
  const actual = model ? modelLabel(model.label || currentOption?.label || model.id) : ''
  const pending = value.model
    ? modelLabel(choices.find((item) => item.value === value.model)?.label || value.model)
    : ''
  const shownModel = actual || pending || t('ccModelUnknown')
  const detail = [
    shownModel,
    model?.id,
    value.model && !actual ? t('ccModelPending') : '',
    value.effort ? t(efforts.find(([v]) => v === value.effort)![1]) : '',
  ]
    .filter(Boolean)
    .join(' · ')
  const effort = value.effort ? t(efforts.find(([v]) => v === value.effort)![1]) : ''
  const valid = /^[a-zA-Z0-9][a-zA-Z0-9_./:-]{0,127}$/.test(custom.trim())
  function open(button: HTMLButtonElement, next: typeof panel) {
    anchor.current = button
    setCustom(value.model && !models.includes(value.model) ? value.model : '')
    setPanel(panel === next ? null : next)
  }
  function choose(patch: ClaudeOptions) {
    onChange({ ...value, ...patch })
    setPanel(null)
    anchor.current?.focus()
  }
  if (panel && (!active || busy)) setPanel(null)
  useLayoutEffect(() => {
    const box = popup.current
    const button = anchor.current
    if (!box || !button || !panel) return
    const align = () => {
      const rect = button.getBoundingClientRect()
      const x = panel === 'mode' ? rect.left : rect.right - box.offsetWidth
      box.style.left = Math.max(8, Math.min(x, innerWidth - box.offsetWidth - 8)) + 'px'
      box.style.top = Math.max(8, rect.top - box.offsetHeight - 8) + 'px'
    }
    align()
    box.focus({ preventScroll: true })
    const dismiss = (e: PointerEvent) => {
      if (!box.contains(e.target as Node) && !button.contains(e.target as Node)) setPanel(null)
    }
    window.addEventListener('resize', align)
    document.addEventListener('pointerdown', dismiss, true)
    return () => {
      window.removeEventListener('resize', align)
      document.removeEventListener('pointerdown', dismiss, true)
    }
  }, [panel])
  return (
    <>
      <button
        className="cc-mode"
        data-mode={value.mode}
        disabled={busy}
        aria-label={t('ccMode') + ' · ' + mode}
        title={t('ccMode') + ' · ' + mode}
        aria-haspopup="dialog"
        aria-expanded={panel === 'mode'}
        onClick={(e) => open(e.currentTarget, 'mode')}
      >
        <ComposerIcon name="shield" />
        {value.mode && <span>{mode}</span>}
      </button>
      <button
        className="cc-model"
        disabled={busy}
        title={detail}
        aria-label={t('ccModel') + ' · ' + detail}
        aria-haspopup="dialog"
        aria-expanded={panel === 'model'}
        onClick={(e) => open(e.currentTarget, 'model')}
      >
        <AgentIcon agent="claude-code" size={16} />
        <span>{shownModel}</span>
        {effort && <em>{effort}</em>}
        <ComposerIcon name="down" />
      </button>
      {panel &&
        createPortal(
          <div
            className="cc-popup"
            ref={popup}
            role="dialog"
            aria-label={t(panel === 'mode' ? 'ccMode' : 'ccModel')}
            tabIndex={-1}
            onBlur={(e) => {
              if (
                e.relatedTarget &&
                !e.currentTarget.contains(e.relatedTarget as Node) &&
                e.relatedTarget !== anchor.current
              )
                setPanel(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation()
                setPanel(null)
                anchor.current?.focus()
              }
            }}
          >
            {panel === 'mode' ? (
              <>
                <strong>{t('ccMode')}</strong>
                {modes.map(([v, key, info]) => (
                  <button key={key} aria-pressed={v === value.mode} onClick={() => choose({ mode: v })}>
                    {t(key)}
                    <small>{t(info)}</small>
                  </button>
                ))}
              </>
            ) : (
              <>
                <strong>{t('ccModel')}</strong>
                {model && (
                  <div className="cc-current-model">
                    <small>{t('ccCurrentModel')}</small>
                    <b title={model.id}>{actual}</b>
                  </div>
                )}
                <div className="cc-pills">
                  <button aria-pressed={value.model === undefined} onClick={() => choose({ model: undefined })}>
                    {t('ccFollowCli')}
                  </button>
                  {choices.map((item) => (
                    <button
                      key={item.value}
                      title={item.description || item.resolved || item.value}
                      aria-pressed={item.value === value.model}
                      onClick={() => choose({ model: item.value })}
                    >
                      {modelLabel(item.label)}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (valid) choose({ model: custom.trim() })
                  }}
                >
                  <input
                    aria-label={t('ccCustom')}
                    placeholder={t('ccCustom')}
                    maxLength={128}
                    value={custom}
                    onChange={(e) => setCustom(e.target.value)}
                    aria-invalid={!!custom && !valid}
                  />
                  <button type="submit" disabled={!valid}>
                    {t('ccApply')}
                  </button>
                </form>
                <strong>{t('ccEffort')}</strong>
                <div className="cc-pills">
                  {efforts.map(([v, k]) => (
                    <button key={k} aria-pressed={v === value.effort} onClick={() => choose({ effort: v })}>
                      {t(k)}
                    </button>
                  ))}
                </div>
                <small>{custom && !valid ? t('ccInvalid') : t('ccHint')}</small>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  )
}

export function ClaudeContext({ cwd, t, active, busy }: { cwd: string; t: TFunc; active: boolean; busy: boolean }) {
  const [branch, setBranch] = useState('')
  useEffect(() => {
    if (!active || busy || !isDesktop()) return
    let stale = false
    void invoke<string | null>('chat_branch', { cwd })
      .then((name) => {
        if (!stale) setBranch(name || '')
        return undefined
      })
      .catch(() => {
        if (!stale) setBranch('')
      })
    return () => {
      stale = true
    }
  }, [cwd, active, busy])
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
      {branch && (
        <span title={branch}>
          <ComposerIcon name="branch" />
          <b>{branch}</b>
        </span>
      )}
    </div>
  )
}
