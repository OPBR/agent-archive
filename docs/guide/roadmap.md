---
title: Roadmap
description: Planned work for Agent Archive after v0.1.1.
---

# Roadmap

This is intent, not a commitment. Priorities can change when real usage and
contributor interest point elsewhere.

## v0.1.1

- Manual in-app update checks on Windows, macOS and Linux AppImage, with
  signed update packages and no background polling. (Shipped; the check
  policy is extended in v0.2.0 by ADR 0004.)

## v0.2

- System tray residency, single-instance launch, a silent launch-time update
  check with a sidebar hint, and a custom Windows title bar (ADR 0004).
  (Shipped in v0.2.0.)
- Read-only Cursor `state.vscdb` support, using a copy-on-read strategy.
- A code-block library across every agent and project.
- An MCP server so a running agent can query its own past sessions.
- Lazy-loaded syntax highlighting and virtualised long lists.
- Better large-file handling and progress reporting during scans.

## Later

- Token and cost analytics per project and per agent.
- Team sharing through export bundles, without a cloud account.
- Optional paid or open-core services in a separate repository, without
  weakening the local-first core. See
  [Business and sustainability](/BUSINESS).

## Not planned for the core

- A required account or cloud sync.
- Uploading sessions by default.
- Telemetry or analytics SDKs.
- Putting existing local features behind a paywall.

Ideas and use cases are welcome in
[GitHub Discussions](https://github.com/OPBR/agent-archive/discussions) or
[Issues](https://github.com/OPBR/agent-archive/issues).
