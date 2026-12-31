# ADR 0007: Manual Git branch refresh in desktop chat

- **Status:** Accepted
- **Date:** 2026-12-31
- **Deciders:** Product owner

## Context

The branch picker reads cached remote-tracking refs. Users need a way to
discover new branches and remove stale entries without leaving chat.

## Decision

Only an explicit click on **Refresh remote branches** in desktop chat
authorizes local Git to fetch branch heads from the repository's configured
remotes. Opening the picker, searching, focusing the window and switching
branches remain local. The browser demo and archive CLI remain offline.

## Consequences

- Git uses the user's configured remotes and authentication. Hosts can see
  connection metadata and Git negotiation. The app supplies no archive data,
  prompts or logs, and displays no raw Git diagnostics.
- Git downloads objects and updates or prunes remote-tracking refs. The
  operation does not merge, switch branches, update tags or recurse into
  submodules. Successful remotes can update even when another fails.
- Automatic fetching would require a separate decision.

## Alternatives considered

Fetching on open would introduce unexpected network traffic. Requiring a
terminal fetch would interrupt the chat workflow.

## References

- [Desktop chat](0006-local-workspace-chat.md)
- [Updater network policy](0004-startup-update-check-and-tray.md)
