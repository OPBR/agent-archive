import { promptParts, type ChatImage } from './chatImages'
import type { ChatEntry, ChatEvent } from './chatProtocol'
import { APP_VERSION } from './version'

type Frame = Record<string, unknown>
const obj = (v: unknown): Frame => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Frame) : {})
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const list = (v: unknown): Frame[] => (Array.isArray(v) ? v.map(obj) : [])
const format = (v: unknown) => str(v) || JSON.stringify(v, null, 2) || ''

// ACP v1 over private stdio. The client exposes no filesystem or terminal RPCs.
export class AcpProtocol {
  private id = 0
  private seq = 0
  private session = ''
  private stage: 'idle' | 'initialize' | 'session/new' | 'session/load' | 'session/prompt' | 'closed' = 'idle'
  private prompt: Frame[] = []
  private images = false
  private approvals = new Set<string>()
  private tools = new Map<string, ChatEntry>()
  private chunk?: ChatEntry
  constructor(
    private cwd: string,
    private resume: string | undefined,
    private write: (data: Frame) => void,
    private emit: (event: ChatEvent) => void,
  ) {}

  send(text: string, images: ChatImage[] = []) {
    if (this.stage !== 'idle') throw new Error('busy')
    this.prompt = promptParts(text, images).map((part) =>
      typeof part === 'string'
        ? { type: 'text', text: part }
        : { type: 'image', mimeType: part.mime, data: part.dataUrl.split(',')[1] },
    )
    if (this.session) this.startPrompt()
    else
      this.call('initialize', {
        protocolVersion: 1,
        clientCapabilities: {},
        clientInfo: { name: 'agent_archive', version: APP_VERSION },
      })
  }
  private call(method: Exclude<typeof this.stage, 'closed' | 'idle'>, params: Frame) {
    this.stage = method
    this.write({ jsonrpc: '2.0', id: ++this.id, method, params })
  }
  private fail(reason: string, message = '') {
    this.stage = 'closed'
    this.approvals.clear()
    this.emit({ kind: 'error', reason, message })
  }
  private startPrompt() {
    if (!this.images && this.prompt.some((p) => p.type === 'image')) return this.fail('images')
    this.call('session/prompt', { sessionId: this.session, prompt: this.prompt })
    this.prompt = []
  }
  receive(line: string) {
    if (this.stage === 'closed') return
    let frame: Frame
    try {
      frame = obj(JSON.parse(line))
    } catch {
      return
    }
    const { id, method } = frame
    if (method !== undefined) {
      const params = obj(frame.params)
      const current = this.stage === 'session/prompt' && params.sessionId === this.session
      if (typeof id === 'string' || typeof id === 'number') {
        if (method === 'session/request_permission' && current) return this.permission(id, params)
        this.write({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not supported' } })
        this.emit({ kind: 'unsupported' })
      } else if (method === 'session/update') {
        // Loads replay the transcript; the archive already supplied those messages.
        const update = obj(params.update)
        const commandSession = this.stage === 'session/load' ? this.resume : this.session
        if (current) this.update(update)
        else if (
          update.sessionUpdate === 'available_commands_update' &&
          !!params.sessionId &&
          params.sessionId === commandSession
        )
          this.update(update)
      }
      return
    }
    if (id !== this.id || this.stage === 'idle') return
    if (frame.error) return this.fail(this.stage === 'session/load' ? 'resume' : 'rpc', str(obj(frame.error).message))
    const result = obj(frame.result)
    if (this.stage === 'initialize') {
      if (result.protocolVersion !== 1) return this.fail('protocol')
      const caps = obj(result.agentCapabilities)
      this.images = obj(caps.promptCapabilities).image === true
      if (!this.images && this.prompt.some((p) => p.type === 'image')) return this.fail('images')
      if (this.resume && caps.loadSession !== true) return this.fail('resume')
      this.call(this.resume ? 'session/load' : 'session/new', {
        cwd: this.cwd,
        mcpServers: [],
        ...(this.resume ? { sessionId: this.resume } : {}),
      })
    } else if (this.stage === 'session/new' || this.stage === 'session/load') {
      if (this.resume && result.sessionId && result.sessionId !== this.resume) return this.fail('resume')
      this.session = this.resume || str(result.sessionId)
      if (!this.session || !frame.result) return this.fail('protocol')
      this.emit({ kind: 'session', id: this.session })
      const models = obj(result.models)
      const model = str(models.currentModelId)
      if (model)
        this.emit({
          kind: 'model',
          model: { id: model, label: str(list(models.availableModels).find((m) => m.modelId === model)?.name) },
        })
      this.startPrompt()
    } else {
      this.flushChunk()
      this.approvals.clear()
      const stop = str(result.stopReason)
      if (!['end_turn', 'max_tokens', 'max_turn_requests', 'refusal', 'cancelled'].includes(stop))
        return this.fail('incomplete', stop)
      this.tools.clear()
      this.stage = 'idle'
      this.emit({ kind: 'done' })
    }
  }
  private permission(id: string | number, p: Frame) {
    const key = JSON.stringify(id)
    if (this.approvals.has(key)) return
    const direct = obj(p.toolCall)
    const subject = obj(p.subject)
    const tool = Object.keys(direct).length ? direct : obj(subject.toolCall)
    const toolId = str(tool.toolCallId)
    const known = toolId ? this.tools.get(toolId) : undefined
    const options = list(p.options)
    const once = options.find((o) => o.kind === 'allow_once')
    const reject = options.find((o) => o.kind === 'reject_once')
    const detail =
      [str(p.title), str(tool.title), format(tool.rawInput), format(tool.locations), format(tool.content)]
        .filter(Boolean)
        .join('\n') || [known?.tool, known?.text, toolId].filter(Boolean).join('\n')
    const optionsById = new Set(options.map((o) => o.optionId))
    const unambiguous = optionsById.size === options.length
    this.approvals.add(key)
    const respond = (allow: boolean) => {
      if (!this.approvals.delete(key)) return
      const optionId = str((allow ? once : reject)?.optionId)
      const outcome = optionId && unambiguous ? { outcome: 'selected', optionId } : { outcome: 'cancelled' }
      this.write({ jsonrpc: '2.0', id, result: { outcome } })
      this.emit({ kind: 'resolved', key })
    }
    if (!str(once?.optionId) || !unambiguous || !detail) {
      respond(false)
      this.emit({ kind: 'unsupported' })
      return
    }
    const title = str(tool.kind) || str(subject.type) || known?.tool || ''
    this.emit({ kind: 'approval', request: { key, title, detail, respond } })
  }
  private flushChunk() {
    if (this.chunk) this.emit({ kind: 'entry', entry: { ...this.chunk, status: 'done' } })
    this.chunk = undefined
  }
  private update(u: Frame) {
    const type = u.sessionUpdate
    if (type === 'available_commands_update') {
      this.emit({
        kind: 'commands',
        commands: list(u.availableCommands)
          .map((c) => ({ name: str(c.name), description: str(c.description) }))
          .filter((c) => c.name),
      })
      return
    }
    if (type === 'agent_message_chunk' || type === 'agent_thought_chunk') {
      const text = str(obj(u.content).text)
      if (!text) return
      const role = type === 'agent_message_chunk' ? 'assistant' : 'thinking'
      if (this.chunk?.role !== role) {
        this.flushChunk()
        this.chunk = { key: String(++this.seq), role, text: '', status: 'running' }
      }
      this.chunk.text += text
      this.emit({ kind: 'entry', entry: { ...this.chunk, text }, append: true })
      return
    }
    if (type !== 'tool_call' && type !== 'tool_call_update') return
    const id = str(u.toolCallId)
    if (!id) return
    this.flushChunk()
    const previous = this.tools.get(id)
    const failed = u.status === 'failed'
    const tool = str(u.kind) || previous?.tool || 'tool'
    const diff = list(u.content)
      .filter((c) => c.type === 'diff')
      .map((c) =>
        [
          str(c.path),
          ...str(c.oldText)
            .split('\n')
            .map((l) => '- ' + l),
          ...str(c.newText)
            .split('\n')
            .map((l) => '+ ' + l),
        ].join('\n'),
      )
      .join('\n')
    const output = list(u.content)
      .map((c) => str(obj(c.content).text))
      .filter(Boolean)
      .join('\n')
    const entry: ChatEntry = {
      key: previous?.key ?? String(++this.seq),
      role: 'tool',
      toolId: id,
      tool,
      text: diff || previous?.text || str(u.title) || format(u.rawInput),
      output: output || format(u.rawOutput) || previous?.output,
      status: failed
        ? 'failed'
        : u.status === 'completed'
          ? 'done'
          : u.status
            ? 'running'
            : (previous?.status ?? 'running'),
    }
    this.tools.set(id, entry)
    this.emit({ kind: 'entry', entry })
  }
}
