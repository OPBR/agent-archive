# 0006. Interactive workspace sessions via local CLIs

## Decision

Use a separate local process per desktop chat pane. Claude Code speaks
stream-json and Codex speaks the app-server protocol over standard I/O.
The desktop client starts the CLI only after the user sends a message.
Opening a pane, reading history and switching layouts do not send prompts.
The browser demo and archive CLI have no chat transport.

Gemini CLI, OpenCode, Kimi Code, GitHub Copilot CLI and Grok Build CLI
use [ACP v1](https://agentclientprotocol.com/protocol/v1/overview) over
local stdio. The client exposes no file or terminal RPCs. It accepts only
single-use permission choices. It checks image and session loading support
before sending, ignores transcript replay, and never silently replaces a
requested session with a new one. The new task menu and history picker
also offer terminal mode for incompatible CLI versions.

## Data boundary

The app has no provider client, account token storage or additional HTTP
endpoint. The selected CLI uses its own local authentication, configuration
and permissions. It may contact its provider, consume quota, use tools,
modify the project and maintain its own session files. The launch dialog
makes this boundary visible. Agent Archive continues to read source logs
without editing them. It sends the new prompt and, when resuming, the
selected session identifier to the CLI. The archived transcript stays in
the viewer. No transcript is copied into the new prompt.

Rust starts fixed commands and transports bounded lines over private pipes.
TypeScript translates messages, tool output and approval requests. Approval
is limited to the pending request. Unsupported interactive requests fail
closed. Actions already permitted by the CLI may execute without a prompt.
Users can choose the interactive CLI terminal for workflows that require
other prompts or full TUI functionality.

## Lifecycle

Each pane keeps its process and draft while hidden. Stop terminates that
pane's process and discards pending approvals. A subsequent send resumes
using the last known session identifier if available. Stopping does not
undo changes. Closing a pane and exiting the application release processes.
Hiding the application in the tray keeps sessions alive.
