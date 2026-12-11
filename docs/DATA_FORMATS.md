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

Handled content blocks: `text`, `thinking`, `tool_use`, `tool_result`.
Ignored: attachments, hooks, queue bookkeeping, subagent transcripts under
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

## Antigravity / Gemini CLI

Source: `~/.gemini/**/*.jsonl` (shared directory, best effort)

Recognised shapes:

```json
{"role":"user","parts":[{"text":"Summarize the module"}],"timestamp":"2026-01-02T03:04:05Z"}
{"role":"model","parts":[{"text":"Here is the summary."}]}
{"role":"model","parts":[{"functionCall":{"name":"read_file","args":{"path":"src/a.ts"}}}]}
{"role":"user","content":"Another shape"}
```

Files that yield no messages are ignored — they are not errors.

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
