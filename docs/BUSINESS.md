---
title: Business and sustainability
description: MIT licensing, the trademark policy and the open-core options kept outside the local-first core.
---

# Licensing and sustainability

Agent Archive is MIT licensed and free. This document records how the
project intends to stay sustainable without betraying its local-first
promise. It is a strategy note, not a contract; any material change requires
an ADR and a release note.

## License

- **MIT** for the core application, CLI, parsers and docs. Maximum adoption,
  minimum friction for individuals and companies.
- **Trademark policy** in
  [TRADEMARK.md](https://github.com/OPBR/agent-archive/blob/main/TRADEMARK.md).
  MIT grants code rights, not name or logo rights; forks must rename and
  rebrand.
- Contributions are accepted under MIT (see
  [CONTRIBUTING.md](https://github.com/OPBR/agent-archive/blob/main/CONTRIBUTING.md)).

## Funding and the MIT core

The local app, CLI and parsers remain free under MIT. Existing features stay available without a paid subscription.

The project may accept donations or sponsorships. We will disclose sponsorships and affiliate links. We do not sell data or accept payment for rankings.

Any future paid service will live outside this repository. Before introducing one, we will document its data flow, pricing and free features in an architecture decision record.

## Non-goals and red lines

- No cloud account required to use the app.
- No uploading of user sessions by default; any sync feature must be
  explicit, opt-in and documented.
- No telemetry, analytics SDKs, or "anonymous usage" pings in the core.
- No license rug-pull. If a paid product exists, it does not retroactively
  remove rights from the MIT core.
