# ADR 0005: Local, read-only stdio MCP server

- Status: accepted
- Date: 2026-12-17
- Scope: CLI, desktop sidecar, MCP client registration snippets

## Context

Coding agents increasingly support the Model Context Protocol (MCP). Users want
a running agent to search their own past local sessions ("where did we fix the
retry bug?") without a cloud account. Several comparable tools expose history
through MCP; a local archive that cannot be queried by an agent is incomplete.

The project invariants are strict: no telemetry or uploads, source logs are
read-only, parsers stay in TypeScript, and the app/CLI make no network requests
beyond the documented updater path.

## Decision

1. Ship a local MCP server over **stdio only**, started explicitly with
   `aa mcp`. There is no HTTP listener and no background daemon.
2. Publish a self-contained `aa` executable built from the TypeScript CLI with
   Node Single Executable Applications and bundled into the desktop app as an
   external binary sidecar. This keeps the TS parsers as the single source of
   truth and gives MCP clients a stable executable path on every platform.
3. Expose a small read-only tool surface: `search_sessions`, `get_session`,
   `list_recent_sessions`, `list_projects`, `list_agents` and `refresh_index`.
   Output is JSON with explicit limits; tool output can be truncated and never
   includes base64 image payloads or network URLs.
4. Registration supports both manual copying and **explicit one-click
   connect/disconnect**. One-click writes only allow-listed configuration
   paths for known clients, shows the target and asks for confirmation, writes
   a `.bak` backup, updates only the `agent-archive` entry, and uses atomic
   replacement. OpenCode JSONC files are edited with a comment-preserving JSONC
   editor and both v1 (`mcp.<name>`) and v2 (`mcp.servers.<name>`) shapes are
   detected; shapes that cannot be merged safely fall back to copying. Source
   logs are never touched.
5. The bundled `aa` executable is copied to a stable per-user app data path
   and client configurations point there; app updates refresh that copy
   instead of invalidating client wiring.
6. The index lives in memory for the MCP process and is refreshed on demand or
   after a short TTL. Parsing and search reuse the existing TypeScript
   discover/search pipeline.

## Consequences

- The installer grows by the size of the Node runtime sidecar (about 90 MB per
  platform with Node 24). This is accepted for the first version; a smaller
  runtime can replace it later without changing the tool contract.
- `get_session` returns bounded text messages rather than arbitrary structured
  tool payloads.
- MCP tool results are visible to whichever agent calls them; docs state that
  clearly. Source logs remain untouched and nothing is uploaded by Agent
  Archive itself.
- Adding new clients is a snippet descriptor plus an availability check, not a
  server change.
