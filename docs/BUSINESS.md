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

## What we learned from comparable projects

| Project | License | Sustainability model |
|---|---|---|
| [cc-switch](https://github.com/farion1231/cc-switch) | MIT | Sponsorships and affiliate/promotion placements in the README; no paid tier. |
| [Orca / stablyai](https://github.com/stablyai/orca) | MIT | YC-backed; core stays free and open source, with an open-core/remote-runtime direction. |

Both keep the core MIT and avoid gating the local experience. Their
monetization is adjacent to the product — audience, sponsorship, or optional
hosted capabilities — not a paywall around the local tool.

## Our strategy

1. **Win on the free, local product first.** A fast, beautiful, trustworthy
   archive is the entire moat. Without adoption there is nothing to sustain.
2. **Keep the core MIT forever.** No relicensing, no "open core trap", no
   moving existing features behind a paywall. This is a commitment, not a
   temporary tactic.
3. **Monetize adjacency, not the archive.** If a commercial surface is ever
   added, it should live in a **separate repository or service**, for
   example:
   - team sharing/sync of export bundles (opt-in, user-initiated upload),
   - token/cost analytics across a team,
   - a hosted MCP memory service for agents,
   - support and integration work for companies.
4. **Disclose every commercial relationship.** Sponsorships or affiliate
   links in docs must be labelled. No paid ranking, no hidden telemetry, no
   data sale. Ever.
5. **Funding, not extraction.** GitHub Sponsors, one-off support, and
   sponsorship placements are acceptable early options and do not require a
   paid tier.

## Non-goals and red lines

- No cloud account required to use the app.
- No uploading of user sessions by default; any sync feature must be
  explicit, opt-in and documented.
- No telemetry, analytics SDKs, or "anonymous usage" pings in the core.
- No license rug-pull. If a paid product exists, it does not retroactively
  remove rights from the MIT core.

## Practical next steps (when the time comes)

1. Add a `FUNDING.yml` only when a real account exists — no placeholder
   links.
2. Write an ADR before the first paid surface, covering data flow, pricing,
   and what remains free.
3. Keep commercial code out of this repository to preserve the clarity of
   the MIT core and the privacy story.
