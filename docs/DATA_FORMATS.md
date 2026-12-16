---
title: Data formats
description: Log shapes, parser coverage and the redaction checklist for safe synthetic fixtures.
---

# Data formats and safe fixtures

Agent log formats are undocumented, version-dependent and may change without
notice. Parsers live in `src/lib/parsers/` and are intentionally defensive:
unknown lines are skipped, never repaired and never fatal.

This document describes what v0.1 understands and how to contribute fixtures
without leaking personal data.

## Claude Code

Source: `~/.claude/projects/<encoded-project>/*.jsonl`

Recognised lines:

```json
{"type":"user","message":{"role":"user","content":"Fix the failing test"},"timestamp":"2026-01-02T03:04:05Z","cwd":"/home/example/shop-api"}
{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"I will inspect the test."},{"type":"tool_use","id":"tool-1","name":"Read","input":{"file_path":"/home/example/shop-api/src/a.ts"}}]}}
{"type":"user","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"tool-1","content":"export const a = 1"}]}}
{"type":"ai-title","aiTitle":"Fix failing test"}
{"type":"summary","summary":"Investigated the failing test"}
```

Handled content blocks: `text`, `thinking`, `tool_use`, `tool_result` and
embedded `image` blocks (`source.type: "base64"`).
Ignored: non-image attachments, hooks, queue bookkeeping, subagent transcripts under
`<session>/subagents/` (filtered during discovery).

## Codex

Source: `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`

Recognised shapes:

```json
{"type":"session_meta","timestamp":"2026-01-02T03:04:05Z","payload":{"cwd":"/home/example/shop-api"}}
{"type":"response_item","timestamp":"2026-01-02T03:05:00Z","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"Add a health check"}]}}
{"type":"response_item","payload":{"type":"function_call","name":"shell","arguments":"{\"cmd\":\"ls\"}"}}
{"type":"response_item","payload":{"type":"reasoning","summary":[{"text":"Need to inspect the server entry point"}]}}
```

`session_meta`, `message`, `agent_message`, `function_call` and `reasoning`
are supported. Unknown payload types are skipped. Only `rollout-*` files are
read.

## Cursor

Source: `~/.cursor/projects/<slug>/agent-transcripts/**/*.jsonl`

Cursor transcripts vary by version; the parser is deliberately generic. It
looks for a `{role, content}` or `{message:{role, content}}` shape, timestamps
in `timestamp`, `createdAt` or `created_at`, and `cwd` or `workspacePath`.
Tool names may appear as `toolName` or `tool`; inputs as `toolInput`.

Not supported in v0.1: `globalStorage/state.vscdb`. It is a live WAL-mode
SQLite database; touching it incorrectly can interfere with Cursor.

## Antigravity

Source: `~/.gemini/**/*.jsonl` (best effort; Gemini chat files are separate)

Recognised shapes:

```json
{"role":"user","parts":[{"text":"Summarize the module"}],"timestamp":"2026-01-02T03:04:05Z"}
{"role":"model","parts":[{"text":"Here is the summary."}]}
{"role":"model","parts":[{"functionCall":{"name":"read_file","args":{"path":"src/a.ts"}}}]}
{"role":"user","content":"Another shape"}
```

Files that yield no messages are ignored — they are not errors.

## WorkBuddy / CodeBuddy

Source: `~/.workbuddy/projects/**/*.jsonl`, `~/.codebuddy/projects/**/*.jsonl`

A Claude-Code-shaped event stream with vendor-specific event names:

```json
{"type":"message","role":"user","content":[{"type":"input_text","text":"<user_query>Add a test</user_query>"}]}
{"type":"reasoning","rawContent":[{"type":"reasoning_text","text":"Look at the existing suite"}]}
{"type":"function_call","name":"Read","arguments":"{\"path\":\"src/a.test.ts\"}","callId":"call-1"}
{"type":"function_call_result","name":"Read","callId":"call-1","output":{"type":"text","text":"..."}}
{"type":"ai-title","aiTitle":"Add a test"}
```

`<user_query>` wrapper tags and injected `<system-reminder>` blocks are stripped.

## OpenCode

Source: `~/.local/share/opencode/opencode.db` (read-only SQLite)

The Rust side reads the `session`, `message` and `part` tables in one
read-only transaction and hands the frontend a JSON document:

```json
{"session":{"id":"ses_1","title":"Add a test","directory":"/home/example/app"},
 "messages":[{"id":"msg_1","time_created":1767225845000,
  "data":{"role":"user"},"parts":[{"type":"text","text":"Add a test"}]}]}
```

Parts of type `text`, `reasoning` and `tool` are rendered; tool `state.input`
and `state.output` become the tool card.

## OpenClaw

Source: `~/.openclaw/agents/*/sessions/*.jsonl`

```json
{"type":"session","timestamp":"2026-01-02T03:04:05Z","cwd":"/home/example/app"}
{"type":"message","timestamp":"2026-01-02T03:04:06Z","message":{"role":"user","content":[{"type":"text","text":"Hi"}]}}
```

Only files under a `sessions/` directory are read; cron and channel JSONL are
skipped.

## DeepSeek Harness

Source: `~/.dsh/sessions/--<cwd>--/<id>/session.vN.jsonl[.zstd]`

```json
{"type":"session","timestamp":"2026-01-02T03:04:05Z","data":{"id":"s1","cwd":"/home/example/app","delegationDepth":0}}
{"type":"user/message","data":{"content":[{"type":"text","text":"Run tests"}]}}
{"type":"assistant/message","data":{"message":{"role":"assistant","content":[{"type":"reasoning","text":"Need Bash"},{"type":"tool-call","toolCallId":"t1","toolName":"Bash","input":{"command":"pnpm test"}}]}}}
{"type":"tool/result","data":{"message":{"toolCallId":"t1","content":[{"type":"text","text":"all green"}]}}}
{"type":"session/title","data":{"title":"Run tests"}}
```

Old generations in the same directory are ignored; the highest `vN` wins.
`.zstd` files are decompressed to EOF by the Rust backend, capped at 50 MB.
Subagent sessions (`delegationDepth > 0`) and `ignorable`/`surfaceOp: replace`
records are skipped.

## Kimi Code

Source: `~/.kimi-code/sessions/*/*/agents/main/wire.jsonl`

```json
{"type":"config.update","cwd":"/home/example/app","time":1767225845000}
{"type":"turn.prompt","input":[{"type":"text","text":"Add a test"}],"time":1767225846000}
{"type":"context.append_loop_event","event":{"type":"content.part","part":{"type":"thinking","text":"Look first"}}}
{"type":"context.append_loop_event","event":{"type":"tool.call","toolCallId":"t1","name":"Read","args":{"path":"src/a.ts"}}}
{"type":"context.append_loop_event","event":{"type":"tool.result","toolCallId":"t1","name":"Read","result":{"output":"..."}}}
{"type":"agent.message.appended","message":{"role":"assistant","content":[{"type":"text","text":"Done"}]}}
```

`context.append_message` duplicates loop events and is not re-read. Only
`agents/main` is listed; subagent wires are internals of the session.

## Gemini CLI

Source: `~/.gemini/tmp/<slug>/chats/session-*.json[l]`

Older builds write one JSON document:

```json
{"sessionId":"s1","startTime":"2026-01-02T03:04:05Z","lastUpdated":"2026-01-02T03:05:00Z",
 "messages":[{"id":"m1","timestamp":"2026-01-02T03:04:06Z","type":"user","content":"Add a test"},
             {"id":"m2","timestamp":"2026-01-02T03:04:07Z","type":"gemini","content":"Done"}]}
```

Newer builds stream JSONL with `{"type":"$set","key":"messages","value":[...]}`.
`info` entries (auth banners, retry notices) are skipped. Sessions with no user
or assistant message are ignored.

## GitHub Copilot CLI

Source: `~/.copilot/session-store.db` (read-only SQLite)

The backend serialises the session row and its turns:

```json
{"session":{"id":"s1","cwd":"/home/example/app","branch":"main","summary":"Add a health check","created_at":"2026-01-02T03:04:05Z","updated_at":"2026-01-02T03:05:00Z"},
 "turns":[{"user_message":"Add a health check","assistant_response":"Added /health.","timestamp":"2026-01-02T03:04:06Z","turn_index":0}]}
```

Each stored turn becomes one user and one assistant message. The session summary
is used as the title when present.

## Images in logs

Image attachments are extracted only from recognised content blocks by the
shared `MediaCollector` in `src/lib/parsers/media.ts`; parsers never scan
arbitrary JSON for image-like strings. Recognised shapes include:

- Anthropic `{"type":"image","source":{"type":"base64","media_type":"image/png","data":"..."}}`
- OpenAI `{"type":"input_image","image_url":"data:image/png;base64,..."}`,
  `image_url` and `output_image`
- Gemini `{"inlineData":{"mimeType":"image/png","data":"..."}}` and
  `inline_data`
- OpenCode `{"type":"file","mime":"image/png","url":"data:image/png;base64,..."}`
- generic blocks with an image MIME type and base64 `data`

Only base64 PNG, JPEG, GIF and WebP is accepted; `image/jpg` is normalised to
`image/jpeg`, and SVG is rejected. Image data is kept only in display loads
(`ParseOptions.media = 'embedded'`); the default `'none'` mode recognises the
blocks and produces the same messages but drops attachments. Budgets are 4 MiB
per image, 8 images per message and 16 MiB per session parse. Remote URLs,
local paths, SVG, malformed data and over-budget images become placeholders
without retaining the URL, path or payload. Image-only messages remain valid
messages with empty text. Summaries, searchable text, the SQLite cache and
Markdown exports never contain image data.

## Generic fallback

Every parser tries `genericMessageFrom` before counting a line as skipped. It
accepts `{role, content}` and `{message:{role, content}}` where `role` is one
of `user`, `assistant`, `tool`, `system`, `human`, `ai`, `model`. This is the
last resort, not a guarantee.

## Adding a fixture

1. Prefer a minimal inline JSONL string in `src/lib/parsers.test.ts`.
2. If a file is needed, place it under `fixtures/synthetic/` (committed) —
   never `fixtures/real/`, which is gitignored.
3. Reproduce only the structure: keep keys, `type` values, role names and
   block shapes; replace every value.
4. Relative timestamps are fine; avoid real dates tied to a person.
5. Run `pnpm test` and `pnpm lint`.

### Redaction checklist

Replace or remove:

- Home directories and usernames: `/home/alice`, `C:\Users\alice`
- Project names, repository slugs, client names, internal hostnames
- Session IDs, UUIDs, request IDs, email addresses
- API keys and tokens: `sk-*`, `ghp_*`, `xoxb-*`, `AKIA*`, JWTs, cookies
- Private keys (`-----BEGIN ... PRIVATE KEY-----`) and passwords
- IP addresses, internal URLs, database connection strings
- File contents that are proprietary, even short snippets
- Screenshots that show any of the above

Keep:

- JSON structure and key names
- Roles, block types, event types
- Timestamps in a neutral/relative form
- Short, invented code such as `export const answer = 42`

If you are unsure, assume it is private.
