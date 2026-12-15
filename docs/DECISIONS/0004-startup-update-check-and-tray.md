# ADR 0004: Startup update checks, tray residency and a custom Windows title bar

- **Status:** Accepted (revises the manual-only check policy of ADR 0001)
- **Date:** 2026-12-15
- **Deciders:** Agent Archive maintainers

## Context

ADR 0001 introduced the signed in-app updater but limited update checks to an
explicit sidebar button. In practice, users do not open the sidebar action
regularly, so a published update can go unnoticed for a long time. The
maintainer asked for a check on every launch, a visible current-version and
latest-version prompt, and a redesigned update dialog.

At the same time, three desktop usability gaps were reported:

- Closing the window exits the app, and launching it again is the only way
  back; there is no tray residency or single-instance focus behavior.
- The native Windows title bar follows the OS theme and looks disconnected
  from the app's light theme.
- Users could not tell whether an update was available without manually
  opening a dialog, and the old check button and dialog were hard to read.

These changes touch the project's network promise, the updater policy and
platform behavior, so they need a recorded decision rather than a silent
behavior change.

## Decision

### Startup update check

- On every desktop launch, the app makes **one** HTTPS request for the update
  manifest (`latest.json`) after the UI is interactive. The check is silent:
  it never opens a dialog or banner on failure or when no update exists.
- The sidebar always shows the current version and a **Check for updates**
  action. When the launch check (or a manual check) finds a newer version, the
  sidebar shows a compact card with the current and latest versions and an
  **Update** button. The button opens the update dialog, which shows both
  versions, release date, notes and actions.
- Manual checks remain available. Checking, closing the dialog and dismissing
  a result never clear the sidebar hint unless a manual check confirms the
  app is current or an install succeeds. Download, install and restart are
  always explicit user actions; the app never downloads or installs an update
  automatically.
- Checks run only at launch and on explicit user actions (manual check,
  install). There is no periodic polling, no background timer, and no
  check while the window is simply left open. A dismissed check response is
  ignored; an install re-checks the manifest and refuses to install a version
  different from the one the user reviewed.
- Network behavior is unchanged from ADR 0001/0002 except for the launch-time
  manifest request: the request fetches `latest.json` only, uses the
  configured Cloudflare mirror first with GitHub Releases as fallback (GitHub
  only in v0.1.1), and sends no session data, prompts, project names, machine
  identifiers, accounts or API keys. No client-side telemetry, analytics SDK,
  persistent install ID or query-string fingerprinting is added.
- The update host can see the request in its server-side logs, as it already
  sees package downloads. The maintainer-only download statistics report
  classifies `GET 200/206` requests for `<prefix>/latest.json` separately as
  update manifest checks (an approximation of active installs, not unique
  users) and does not mix them into asset download totals or unclassified
  requests. This remains server-side aggregation only.
- Browser demo builds and the CLI make zero update requests.

### Tray residency and single instance

- Closing the main window hides it to the system tray when the tray icon was
  created successfully, instead of exiting. The tray icon restores the window
  on left click; its menu provides **Show window** and **Quit** in English
  and Simplified Chinese, following the app language. Quit actually exits the
  process. On macOS, reopening the app restores the hidden window.
- If tray creation fails (for example a Linux desktop without an AppIndicator
  host), the app keeps the previous behavior: closing the window exits.
- Only one instance runs at a time. Launching the app again focuses and
  shows the existing window, including when it is hidden or minimized.

### Custom Windows title bar

- On Windows, the main window is created without native decorations
  (`src-tauri/tauri.windows.conf.json`) and the React UI renders a custom
  title bar with the app logo, drag region, minimize, maximize/restore and
  close buttons. The close button routes through the same close-to-tray
  handler. Colors follow the app theme variables so light and dark modes
  match the content, and labels are bilingual and keyboard accessible.
- macOS and Linux keep their native title bars and window controls.
- The Windows platform config duplicates the base window geometry so the
  config stays complete; a test asserts the two files do not drift.

### Policy change

This ADR supersedes the **manual-only update check policy** of ADR 0001. The
updater plugin, signed packages, hosting (ADR 0002) and server-side download
statistics methodology (ADR 0003) remain in force.

## Consequences

- **Positive:** users learn about new versions on the next launch without
  extra effort; update actions still require consent; closing the window no
  longer interrupts background work; the Windows title bar matches the app in
  both themes; repeated launches focus the existing window instead of
  duplicating state.
- **Negative / costs:** the app now makes one manifest request per launch,
  which adds a small amount of network traffic and server-side request data
  (IP address and standard HTTP metadata visible to the update host). That is
  a change from the earlier "no background network" wording and must be
  documented everywhere. The Windows title bar is custom UI that must keep
  drag, snap, maximize and accessibility working across Windows versions.
  Tray behavior depends on the desktop environment on Linux.
- **Follow-up work:** verify the real update download/install/relaunch path
  with a signed newer release and with the single-instance plugin enabled;
  keep the manifest-check statistics wording aligned with ADR 0003; test the
  custom title bar visually on Windows 10/11, including snap layouts.
- **What would make us revisit this:** user feedback or privacy requirements
  that object to even one launch-time request (a setting to disable the
  startup check, or returning to manual-only), platform issues with the custom
  title bar, or distributions where the tray is unreliable.

## Alternatives considered

| Option | Why not |
|---|---|
| Keep manual-only checks | Simple and quiet, but updates stay unseen and the old prompt is hard to notice. |
| Check periodically in the background | Adds timers, wakeups and repeated requests; a launch check plus explicit checks is enough and easier to explain. |
| Auto-download and auto-install updates | Removes user consent, risks restarting during work and changes files without an explicit action. |
| Startup modal or banner | Interrupts the user at launch; the sidebar card is visible without blocking and persists until dismissed/resolved. |
| Native title bar only | Cannot follow the app's light theme on Windows and looks split from the content. |
| Custom title bar on every platform | macOS traffic lights and Linux window controls have platform-specific behavior; native UI is a better fit there. |
| Exit on close, no tray | Simpler lifecycle, but loses the user's place and contradicts the requested tray residency. |
| Client install ID or telemetry to count users | Conflicts with the privacy promise; server-side manifest request counts are aggregated and sufficient. |

## References

- [ADR 0001: In-app updates through the Tauri updater](/DECISIONS/0001-in-app-updates)
- [ADR 0002: Cloudflare R2 release mirror](/DECISIONS/0002-r2-release-mirror)
- [ADR 0003: Server-side download statistics](/DECISIONS/0003-server-side-download-stats)
- [Updating Agent Archive](/guide/updates)
- [Privacy and data](/guide/privacy)
- [Architecture](/ARCHITECTURE)

## 中文摘要

桌面端每次启动后静默检查一次更新清单（`latest.json`），只发一次 HTTPS 请求；
不自动下载或安装，也不做周期轮询。侧边栏始终显示当前版本和“检查更新”，发现
新版本时显示“当前版本 → 最新版本 / 更新”卡片，点击打开重做后的更新弹窗，
其中明确列出当前版本与最新版本；用户关闭弹窗会保留侧栏提示，只有手动确认已
是最新或安装成功才清除。启动检查失败静默处理，手动检查才显示错误。请求不包含
会话、日志、项目名、机器标识、账号或 API Key；不增加客户端遥测、安装 ID 或
查询参数指纹。更新托管方仍可像普通下载一样看到 IP 和常规 HTTP 信息；维护者
下载统计把 `latest.json` 请求单列为更新清单检查次数（近似活跃安装，不是独立
用户），不计入资产下载总数或未分类请求。浏览器演示和 CLI 仍然零网络请求。

窗口关闭时隐藏到系统托盘（托盘创建失败则按原行为退出），托盘左键恢复，右键
菜单“显示窗口 / 退出”跟随中英文界面，退出真正结束进程；再次启动只聚焦已有
窗口（单实例），macOS 重新打开应用恢复窗口。Windows 使用无边框窗口和自绘
标题栏（拖拽、最小化、最大化/还原、关闭到托盘），颜色跟随应用主题；macOS
和 Linux 保留原生标题栏。本 ADR 取代 ADR 0001 的“仅手动检查更新”政策，签名、
托管与下载统计口径不变。
