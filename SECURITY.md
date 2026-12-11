# Security Policy

## Supported versions

Agent Archive is at `0.1.x` (pre-1.0). Security fixes are applied to the
latest release only.

## Reporting a vulnerability

Please do **not** open a public issue for a security problem.

Once the repository is published on GitHub, use the repository's private
vulnerability reporting (Security → Advisories → Report a vulnerability). If
that channel is not available yet, contact a maintainer privately through the
contact method listed on their GitHub profile.

Include:

- The affected version and platform
- A description of the impact
- Reproduction steps, ideally using synthetic data
- Any suggested fix

Never attach real agent logs, API keys, tokens, cookies, or personal paths.
Redact first; see [docs/DATA_FORMATS.md](docs/DATA_FORMATS.md).

## Scope

In scope:

- The Tauri app, CLI, parsers, and build scripts in this repository
- Path traversal or unauthorized file reads through the Rust commands
- Markdown/HTML injection in rendered session content
- Exfiltration paths that would contradict the local-only promise

Out of scope:

- Vulnerabilities in third-party agents whose log formats we read
- Issues that require an already-compromised machine or a malicious local
  log file that the user deliberately supplies
- Missing code signing or notarization (tracked in docs/RELEASING.md)

## Response

We aim to acknowledge reports within seven days and to ship a fix as soon as
practical. Please allow time for a coordinated disclosure before publishing
details.
