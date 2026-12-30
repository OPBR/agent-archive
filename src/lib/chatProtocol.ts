import { promptParts, type ChatImage } from './chatImages'
import { APP_VERSION } from './version'
export type ChatAgent = 'claude-code' | 'codex'
type Obj = Record<string, unknown>
function obj(v: unknown): Obj {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {}
}
function str(v: unknown) {
  return typeof v === 'string' ? v : ''
}
function list(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}
const pretty = (v: unknown) => (typeof v === 'string' ? v : (JSON.stringify(v, null, 2) ?? ''))
function toolInput(name: string, input: unknown) {
  const params = obj(input)
  if (name === 'Edit' && typeof params.old_string === 'string' && typeof params.new_string === 'string') {
    const old = params.old_string.split('\n').map((line) => '- ' + line)
    const next = params.new_string.split('\n').map((line) => '+ ' + line)
    return [str(params.file_path), ...old, ...next].join('\n')
  }
  if (typeof params.command === 'string' && Object.keys(params).length === 1) return params.command
  if (typeof params.file_path === 'string' && Object.keys(params).length === 1) return params.file_path
  return pretty(input)
}

function approvalDetail(input: unknown) {
  const { command, ...rest } = obj(input)
  if (typeof command !== 'string') return pretty(input)
  return Object.values(rest).some((v) => v !== undefined) ? command + '\n\n' + pretty(rest) : command
}
export interface ChatEntry {
  key: string
  role: 'assistant' | 'user' | 'tool' | 'system'
  images?: ChatImage[]
  text: string
  tool?: string
  output?: string
  failed?: boolean
}
export interface ChatTokenCounts {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  total: number
}
export interface ChatUsage {
  session: ChatTokenCounts
  turn?: ChatTokenCounts
  contextWindow?: number
  costUsd?: number
}
export interface ChatModel {
  id: string
  label?: string
  provider?: string
  effort?: string
  resolved?: string
}
export interface ChatModelOption {
  value: string
  label: string
  description?: string
  resolved?: string
  supportsEffort?: boolean
}
export interface ChatCommand {
  name: string
  description?: string
}
export interface Approval {
  key: string
  title: string
  detail: string
  respond: (allow: boolean) => void
}
export type ChatEvent =
  | { kind: 'entry'; entry: ChatEntry; append?: boolean }
  | { kind: 'approval'; request: Approval }
  | { kind: 'resolved'; key: string }
  | { kind: 'session'; id: string }
  | { kind: 'model'; model: ChatModel }
  | { kind: 'models'; models: ChatModelOption[] }
  | { kind: 'usage'; usage: ChatUsage }
  | { kind: 'commands'; commands: ChatCommand[] }
  | { kind: 'done' }
  | { kind: 'error'; message: string; reason?: string }
  | { kind: 'unsupported' }
  | { kind: 'disconnect' }

function emptyCounts(): ChatTokenCounts {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }
}
function count(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}
function tokenCounts(value: unknown): ChatTokenCounts | null {
  const u = obj(value)
  const input = count(u.input_tokens ?? u.inputTokens)
  const output = count(u.output_tokens ?? u.outputTokens)
  const cacheRead = count(
    u.cache_read_input_tokens ?? u.cached_input_tokens ?? u.cachedInputTokens ?? u.cacheReadInputTokens,
  )
  const cacheWrite = count(
    u.cache_creation_input_tokens ??
      u.cache_write_input_tokens ??
      u.cacheWriteInputTokens ??
      u.cacheCreationInputTokens,
  )
  const explicit = count(u.total_tokens ?? u.totalTokens)
  const total = explicit || input + output + cacheRead + cacheWrite
  if (!input && !output && !cacheRead && !cacheWrite && !explicit) return null
  return { input, output, cacheRead, cacheWrite, total }
}
function addCounts(a: ChatTokenCounts, b: ChatTokenCounts | null | undefined): ChatTokenCounts {
  if (!b) return a
  const input = a.input + b.input
  const output = a.output + b.output
  const cacheRead = a.cacheRead + b.cacheRead
  const cacheWrite = a.cacheWrite + b.cacheWrite
  return { input, output, cacheRead, cacheWrite, total: a.total + b.total }
}
function parseCommands(value: unknown): ChatCommand[] {
  const out: ChatCommand[] = []
  const seen = new Set<string>()
  for (const item of list(value)) {
    const name = typeof item === 'string' ? item : typeof obj(item).name === 'string' ? str(obj(item).name) : undefined
    if (!name) continue
    const clean = name.replace(/^\/+/, '').trim()
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    out.push({
      name: clean,
      description: typeof obj(item).description === 'string' ? str(obj(item).description) : undefined,
    })
  }
  return out
}
function parseModels(value: unknown): ChatModelOption[] {
  const out: ChatModelOption[] = []
  const seen = new Set<string>()
  for (const item of list(value)) {
    const entry = obj(item)
    const id = str(entry.value) || str(entry.id) || str(entry.name)
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push({
      value: id,
      label: str(entry.displayName) || str(entry.label) || id,
      description: str(entry.description) || undefined,
      resolved: str(entry.resolvedModel) || str(entry.resolved) || undefined,
      supportsEffort: typeof entry.supportsEffort === 'boolean' ? entry.supportsEffort : undefined,
    })
  }
  return out
}

// One state machine per stdio connection. IDs from the CLI are scoped to that connection.
export class ChatProtocol {
  private sequence = 0
  private thread = ''
  private turn = ''
  private prompt = ''
  private images: ChatImage[] = []
  private pending = false
  private tools = new Map<string, string>()
  private changes = new Map<string, string>()
  private textKey = ''
  private hadText = false
  private approvals = new Set<string>()
  private request = 0
  private requests = new Map<number, string>()
  private fresh = true
  private usage: ChatUsage = { session: emptyCounts() }
  private model: ChatModel | null = null
  private turnStartSession = emptyCounts()
  private claudeTurnUsage: ChatTokenCounts | null = null
  private claudeSeen = new Set<string>()
  private lastReportedCost = 0
  private sessionCost = 0
  constructor(
    private agent: ChatAgent,
    private cwd: string,
    private resume: string | undefined,
    private write: (data: Obj) => void,
    private emit: (e: ChatEvent) => void,
  ) {}
  send(text: string, images: ChatImage[] = []) {
    if (!text && !images.length) return
    if (this.pending) throw new Error('busy')
    this.pending = true
    this.prompt = text
    this.images = images
    this.hadText = false
    this.textKey = ''
    this.turn = ''
    this.tools.clear()
    this.changes.clear()
    this.turnStartSession = this.usage.session
    this.claudeTurnUsage = null
    this.claudeSeen.clear()
    if (this.agent === 'claude-code') {
      if (this.fresh) this.write({ type: 'control_request', request_id: 'init', request: { subtype: 'initialize' } })
      else this.sendClaude()
    } else if (this.fresh) {
      this.rpc('initialize', { clientInfo: { name: 'agent_archive', title: 'Agent Archive', version: APP_VERSION } })
    } else this.startTurn()
    this.fresh = false
  }
  private emitUsage() {
    this.emit({ kind: 'usage', usage: { ...this.usage, session: { ...this.usage.session } } })
  }
  private emitModel(id: string, extra: Omit<ChatModel, 'id'> = {}) {
    if (!id) return
    const prev = this.model
    const next: ChatModel = {
      ...(prev?.id === id ? prev : {}),
      id,
      ...(extra.label ? { label: extra.label } : {}),
      ...(extra.provider ? { provider: extra.provider } : {}),
      ...(extra.effort ? { effort: extra.effort } : {}),
      ...(extra.resolved ? { resolved: extra.resolved } : {}),
    }
    if (
      prev &&
      prev.id === next.id &&
      prev.label === next.label &&
      prev.provider === next.provider &&
      prev.effort === next.effort &&
      prev.resolved === next.resolved
    )
      return
    this.model = next
    this.emit({ kind: 'model', model: next })
  }
  private emitModels(value: unknown) {
    const models = parseModels(value)
    if (models.length) this.emit({ kind: 'models', models })
  }
  private emitCommands(value: unknown) {
    const commands = parseCommands(value)
    if (commands.length) this.emit({ kind: 'commands', commands })
  }
  private systemEntry(text: string) {
    if (!text.trim()) return
    this.textKey = ''
    this.emit({ kind: 'entry', entry: { role: 'system', key: String(++this.sequence), text } })
  }
  private sendClaude() {
    this.write({
      type: 'user',
      message: {
        role: 'user',
        content: this.images.length
          ? promptParts(this.prompt, this.images).map((part) =>
              typeof part === 'string'
                ? { type: 'text', text: part }
                : {
                    type: 'image',
                    source: { type: 'base64', media_type: part.mime, data: part.dataUrl.split(',')[1] },
                  },
            )
          : this.prompt,
      },
      parent_tool_use_id: null,
      session_id: this.thread || this.resume || '',
    })
    this.prompt = ''
    this.images = []
  }
  private rpc(method: string, params: Obj) {
    const id = ++this.request
    this.requests.set(id, method)
    this.write({ method, id, params })
  }
  private startTurn() {
    this.rpc('turn/start', {
      threadId: this.thread,
      input: promptParts(this.prompt, this.images).map((part) =>
        typeof part === 'string' ? { type: 'text', text: part } : { type: 'image', url: part.dataUrl },
      ),
    })
    this.prompt = ''
    this.images = []
  }
  private session(id: string) {
    if (!id || this.thread === id) return
    this.thread = id
    this.emit({ kind: 'session', id })
  }
  private finish(error?: string) {
    if (!this.pending) return
    this.pending = false
    this.approvals.clear()
    this.emit(error === undefined ? { kind: 'done' } : { kind: 'error', message: error })
  }
  private resolve(key: string) {
    if (this.approvals.delete(key)) this.emit({ kind: 'resolved', key })
  }
  private ask(key: string, title: string, detail: string, reply: (yes: boolean) => void) {
    if (this.approvals.has(key)) return
    this.approvals.add(key)
    this.emit({
      kind: 'approval',
      request: {
        key,
        title,
        detail,
        respond: (allow) => {
          if (!this.pending || !this.approvals.has(key)) return
          this.resolve(key)
          reply(allow)
        },
      },
    })
  }
  private text(text: string, append = false) {
    if (!text) return
    this.hadText = true
    this.textKey ||= String(++this.sequence)
    this.emit({ kind: 'entry', entry: { role: 'assistant', key: this.textKey, text }, append })
    if (!append) this.textKey = ''
  }
  private tool(id: string, tool: string, text: string, output?: string, failed = false) {
    this.textKey = ''
    const key = this.tools.get(id) ?? String(++this.sequence)
    this.tools.set(id, key)
    if (tool === 'fileChange') this.changes.set(id, text)
    this.emit({ kind: 'entry', entry: { key, role: 'tool', tool, text, output, failed } })
  }
  receive(line: string) {
    let msg: Obj
    try {
      msg = obj(JSON.parse(line))
    } catch {
      return
    }
    if (this.agent === 'claude-code') this.claude(msg)
    else this.codex(msg)
  }
  private claude(msg: Obj) {
    if (msg.type === 'control_response' && this.pending && (this.prompt || this.images.length)) {
      const response = obj(msg.response)
      if (response.request_id === 'init') {
        if (response.subtype === 'success') {
          const init = obj(response.response)
          this.emitModel(str(init.model))
          this.emitModels(init.models)
          this.emitCommands(init.commands)
          this.sendClaude()
        } else this.finish(str(response.error))
      }
      return
    }
    if (msg.type === 'control_cancel_request') {
      this.resolve(str(msg.request_id))
      return
    }
    if (!this.pending || (msg.parent_tool_use_id && msg.type !== 'control_request')) return
    this.session(str(msg.session_id))
    const event = obj(msg.event)
    switch (msg.type) {
      case 'system':
        if (msg.subtype === 'init') {
          this.emitModel(str(msg.model))
          this.emitCommands(msg.slash_commands ?? msg.slashCommands)
        } else if (msg.subtype === 'local_command' || msg.subtype === 'compact_boundary') {
          this.systemEntry(str(msg.content) || str(msg.message))
        }
        break
      case 'stream_event':
        if (event.type === 'content_block_delta' && obj(event.delta).type === 'text_delta')
          this.text(str(obj(event.delta).text), true)
        break
      case 'assistant': {
        const message = obj(msg.message)
        this.emitModel(str(message.model))
        const responseUsage = tokenCounts(message.usage)
        if (responseUsage) {
          const id = str(message.id)
          if (!id || !this.claudeSeen.has(id)) {
            if (id) this.claudeSeen.add(id)
            this.claudeTurnUsage = addCounts(this.claudeTurnUsage ?? emptyCounts(), responseUsage)
            this.usage = {
              ...this.usage,
              session: addCounts(this.turnStartSession, this.claudeTurnUsage),
              turn: this.claudeTurnUsage,
            }
            this.emitUsage()
          }
        }
        const blocks = list(message.content).map(obj)
        this.text(
          blocks
            .filter((b) => b.type === 'text')
            .map((b) => str(b.text))
            .join('\n'),
        )
        for (const b of blocks)
          if (b.type === 'tool_use') this.tool(str(b.id), str(b.name), toolInput(str(b.name), b.input))
        break
      }
      case 'user':
        for (const b of list(obj(msg.message).content).map(obj)) {
          if (b.type === 'tool_result')
            this.tool(
              str(b.tool_use_id),
              '',
              '',
              Array.isArray(b.content)
                ? b.content.map((part: unknown) => str(obj(part).text)).join('\n')
                : pretty(b.content),
              !!b.is_error,
            )
        }
        break
      case 'control_request': {
        const req = obj(msg.request),
          key = str(msg.request_id)
        const reply = (response: Obj) =>
          this.write({ type: 'control_response', response: { subtype: 'success', request_id: key, response } })
        if (
          req.subtype === 'can_use_tool' &&
          typeof req.input === 'object' &&
          req.input !== null &&
          req.tool_name !== 'AskUserQuestion'
        ) {
          this.ask(key, str(req.tool_name), approvalDetail(req.input), (yes) =>
            reply(
              yes ? { behavior: 'allow', updatedInput: req.input } : { behavior: 'deny', message: 'User declined' },
            ),
          )
        } else {
          this.emit({ kind: 'unsupported' })
          this.write({
            type: 'control_response',
            response: { subtype: 'error', request_id: key, error: 'Unsupported request' },
          })
        }
        break
      }
      case 'result': {
        const resultUsage = tokenCounts(msg.usage)
        const turnUsage = resultUsage ?? this.claudeTurnUsage
        if (turnUsage) {
          this.claudeTurnUsage = turnUsage
          this.usage = {
            ...this.usage,
            session: addCounts(this.turnStartSession, turnUsage),
            turn: turnUsage,
          }
        }
        const modelUsage = obj(msg.modelUsage)
        const usedModels = Object.keys(modelUsage)
        let actualModel = str(msg.model)
        if (usedModels.length === 1) actualModel = usedModels[0]!
        else if (usedModels.length > 1 && (!actualModel || !usedModels.includes(actualModel))) {
          let best = ''
          let score = -1
          for (const [name, raw] of Object.entries(modelUsage)) {
            const total = tokenCounts(raw)?.total ?? 0
            if (total > score) {
              score = total
              best = name
            }
          }
          actualModel = best || actualModel
        }
        if (actualModel) this.emitModel(actualModel)
        let modelCost = 0
        for (const entry of Object.values(modelUsage)) {
          const info = obj(entry)
          const value = info.costUSD ?? info.costUsd
          if (typeof value === 'number' && Number.isFinite(value)) modelCost += value
        }
        const reportedCost =
          typeof msg.total_cost_usd === 'number' && Number.isFinite(msg.total_cost_usd)
            ? msg.total_cost_usd
            : modelCost || null
        if (reportedCost !== null) {
          if (reportedCost >= this.lastReportedCost) this.sessionCost = reportedCost
          else this.sessionCost += reportedCost
          this.lastReportedCost = reportedCost
          this.usage = { ...this.usage, costUsd: this.sessionCost }
        }
        if (turnUsage || reportedCost !== null) this.emitUsage()
        if (msg.is_error || msg.subtype !== 'success') this.finish(str(msg.result) || list(msg.errors).join('\n'))
        else {
          if (!this.hadText) this.text(str(msg.result))
          this.finish()
        }
        break
      }
    }
  }
  private codex(msg: Obj) {
    const method = str(msg.method),
      p = obj(msg.params),
      key = String(msg.id)
    if (!method) {
      const request = this.requests.get(Number(msg.id))
      if (!request) return
      this.requests.delete(Number(msg.id))
      const result = obj(msg.result)
      if (msg.error) {
        this.finish(str(obj(msg.error).message))
        return
      }
      if (request === 'initialize') {
        this.write({ method: 'initialized', params: {} })
        const options = { cwd: this.cwd }
        if (this.resume) this.rpc('thread/resume', { ...options, threadId: this.resume })
        else this.rpc('thread/start', options)
      } else if (request.startsWith('thread/')) {
        const id = str(obj(result.thread).id)
        if (!id) {
          this.finish('')
          return
        }
        this.emitModel(str(result.model), {
          provider: str(result.modelProvider),
          effort: str(result.reasoningEffort),
        })
        this.session(id)
        this.startTurn()
      } else if (request === 'turn/start') this.turn = str(obj(result.turn).id)
      return
    }
    if (p.threadId && p.threadId !== this.thread) return
    if (this.turn && p.turnId && p.turnId !== this.turn) return
    if (msg.id !== undefined) {
      const respond = (result: Obj) => this.write({ id: msg.id, result })
      if (
        this.pending &&
        (method === 'item/commandExecution/requestApproval' || method === 'item/fileChange/requestApproval')
      ) {
        const detail = approvalDetail({
          command: p.command,
          changes: this.changes.get(str(p.itemId)),
          cwd: p.cwd,
          reason: p.reason,
          grantRoot: p.grantRoot,
          network: p.networkApprovalContext,
          permissions: p.additionalPermissions,
        })
        this.ask(key, method.includes('commandExecution') ? 'commandExecution' : 'fileChange', detail, (yes) =>
          respond({ decision: yes ? 'accept' : 'decline' }),
        )
      } else {
        if (method === 'item/permissions/requestApproval') respond({ permissions: {}, scope: 'turn' })
        else this.write({ id: msg.id, error: { code: -32601, message: 'Unsupported request' } })
        this.emit({ kind: 'unsupported' })
      }
      return
    }
    if (method === 'thread/tokenUsage/updated') {
      const tokenUsage = obj(p.tokenUsage)
      const total = tokenCounts(tokenUsage.total)
      const last = tokenCounts(tokenUsage.last)
      const contextWindow = count(tokenUsage.modelContextWindow)
      this.usage = {
        session: total ?? this.usage.session,
        turn: last ?? this.usage.turn,
        contextWindow: contextWindow || this.usage.contextWindow,
        costUsd: this.usage.costUsd,
      }
      this.emitUsage()
      return
    }
    if (!this.pending) return
    const item = obj(p.item),
      turn = obj(p.turn)
    switch (method) {
      case 'serverRequest/resolved':
        this.resolve(String(p.requestId))
        break
      case 'turn/started':
        this.turn = str(turn.id)
        break
      case 'item/agentMessage/delta':
        this.text(str(p.delta), true)
        break
      case 'item/started':
      case 'item/completed': {
        const done = method === 'item/completed'
        if (item.type === 'agentMessage') {
          if (done) this.text(str(item.text))
          break
        }
        const failed = item.status === 'failed' || item.status === 'declined'
        const id = str(item.id)
        if (item.type === 'commandExecution')
          this.tool(id, 'commandExecution', str(item.command), str(item.aggregatedOutput), failed)
        if (item.type === 'fileChange')
          this.tool(
            id,
            'fileChange',
            list(item.changes)
              .map((c) => str(obj(c).path) + '\n' + str(obj(c).diff))
              .join('\n'),
            undefined,
            failed,
          )
        if (item.type === 'mcpToolCall')
          this.tool(id, str(item.tool), pretty(item.arguments), pretty(item.result ?? item.error), failed)
        break
      }
      case 'turn/completed':
        if (this.turn && turn.id && this.turn !== turn.id) return
        if (turn.status === 'failed' || turn.error) this.finish(str(obj(turn.error).message))
        else this.finish()
        break
      case 'error':
        if (!p.willRetry) this.finish(str(obj(p.error).message))
        break
    }
  }
}
