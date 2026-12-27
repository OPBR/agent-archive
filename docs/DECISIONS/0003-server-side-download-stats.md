# ADR 0003: Server-side download statistics

- **Status:** Accepted (update-check cadence and manifest classification updated by ADR 0004)
- **Date:** 2026-12-14
- **Deciders:** Agent Archive maintainers

> **Update (2026-12-15):** ADR 0004 adds one update-manifest request at desktop
> launch, so "update checks are manual" in the context below no longer
> describes current builds. The report now lists `<prefix>/latest.json`
> requests separately as update manifest checks instead of `unclassified`;
> they are still excluded from asset download totals.

## Context

The project has no download figures. Maintainers want to know whether releases
are reaching users, which platforms are used, and whether the
`dl.opbr.xyz` mirror is doing its job. At the same time, Agent Archive's promise
is local-first and telemetry-free: the app uploads no sessions, accounts, API
keys, or background requests, and update checks are manual.

The two distribution paths already expose server-side data:

- GitHub Release API returns `assets[].download_count` per asset.
- Cloudflare analytics exposes aggregated HTTP request groups for
  `dl.opbr.xyz`, including path, status, method, request count and bytes.

Both are aggregated by the platforms that already serve downloads. Neither
requires the app to send anything.

## Decision

Add a maintainer-only script and manual CI workflow that aggregate the two
server-side signals and produce a private report:

- `tools/stats/downloads.mjs` (CLI) and `tools/stats/lib/download-stats.mjs`
  (pure classification/aggregation helpers).
- `.github/workflows/download-stats.yml`, triggered only by
  `workflow_dispatch`, with `contents: read`.
- `node tools/stats/downloads.mjs` for local use.

The report is deliberately split into two sections that are **not added
together**:

| Signal | Meaning | Known error |
|---|---|---|
| GitHub asset `download_count` | Cumulative successful asset downloads per release asset | Includes bots, CI, mirrors that fetch assets, and repeated downloads; excludes downloads after an asset is deleted |
| Cloudflare mirror requests | GET requests with HTTP 200/206 in the chosen window | Includes CDN cache hits; alias and versioned path can both count one download; excludes non-GET/other statuses |

Asset classification (after excluding `.sig` and `.json`):

| Platform | Installers | Updaters |
|---|---|---|
| Windows | `*-setup.exe`, `*.msi` | `*.nsis.zip`, `*.msi.zip` |
| macOS | `*.dmg` | `*.app.tar.gz` |
| Linux | `*.AppImage`, `*.deb`, `*.rpm` | `*.AppImage.tar.gz` |

Anything else is reported under `other` and excluded from platform totals.

Privacy boundary:

- The application and bundled CLI never call these APIs and never send
  telemetry.
- The script runs only in a maintainer shell or manual CI job.
- GitHub data is public; Cloudflare data is zone-scoped aggregate analytics.
- Credentials (`GITHUB_TOKEN`/`GH_TOKEN`, optional;
  `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_ID`) are read from the environment
  and never printed. The Cloudflare token needs Zone Analytics Read only.
- No raw request logs, IP addresses, user agents or per-user data are fetched
  or stored.

Graceful degradation:

- Without Cloudflare credentials, the report is GitHub-only and says so.
- If the Cloudflare plan/dataset/dimensions are unavailable or the API errors,
  the mirror section reports a warning and the job still succeeds.
- The mirror window defaults to 30 days and is clamped to 30 days, matching
  free-plan retention. GitHub counts are cumulative and not windowed.

Outputs: Markdown to stdout, optional `--json`/`--markdown` and
`--out <basename>` files. CI uploads both files as an artifact and appends the
Markdown to the job summary. No repository file is modified and no docs deploy
is triggered.

## Consequences

- **Positive:** maintainers get platform and release-level usage without
  client telemetry, third-party analytics SDKs, or a public counter; the
  privacy story is unchanged; the script and classification rules are unit
  tested and can run offline against saved JSON.
- **Negative / costs:** the numbers are not unique users and cannot answer
  retention or geography precisely; Cloudflare analytics require a token and
  are subject to plan retention; the two signals double-count mirror traffic
  relative to GitHub; GitHub counts include bots and CI.
- **Follow-up work:** run the workflow after each release; adjust asset
  classifiers if packaging names change; keep the privacy and FAQ pages in
  sync; consider a manual rebuild entry point if OpenCode freshness ever needs
  one.
- **What would make us revisit this:** maintainers needing user-level metrics
  (this would conflict with the product's privacy promise), a Cloudflare plan
  change that removes the dataset, or a move away from GitHub Releases.

## Alternatives considered

| Option | Why not |
|---|---|
| Client-side analytics or an analytics SDK | Violates the no-telemetry promise and adds a network dependency to the app. |
| A public download counter or README badge | The maintainer chose maintainer-only reporting; public counters invite gaming and add a runtime/service dependency. |
| Worker + KV/D1 request counter | More moving parts and a new data store; Cloudflare already aggregates the same requests. |
| Download the Cloudflare logs into the repository | Stores request-level data, bloats the repo, and is unnecessary for aggregate reporting. |
| Count only GitHub | Misses mirror traffic, which is the primary path for the target audience. |
| Treat mirror requests as user counts | Wrong semantics and misleading; one download can produce several requests. |

## References

- [GitHub REST API: releases](https://docs.github.com/en/rest/releases/releases)
- [Cloudflare GraphQL analytics](https://developers.cloudflare.com/analytics/graphql-api/)
- [ADR 0002: R2 release mirror](/DECISIONS/0002-r2-release-mirror)
- [Privacy](/guide/privacy)
- [Releasing Agent Archive](/RELEASING)

## 中文摘要

新增仅供维护者使用的下载统计脚本和手动 CI workflow，聚合 GitHub Release
资产的 `download_count` 与 Cloudflare 对 `dl.opbr.xyz` 的聚合请求数据。
应用本身仍然没有任何遥测、上传或后台联网；脚本只在维护者本机或手动触发的
CI 中运行，只读取服务端聚合数据，不获取 IP、User-Agent 或请求级日志。报告
分别列出两路数据，不合并为“用户数”：GitHub 是资产累计下载次数（含 bot、CI
和镜像抓取），Cloudflare 是 GET 200/206 请求数（含 CDN 缓存命中，别名与版本
路径可能重复计数）。缺少 Cloudflare 凭据或套餐不支持时自动降级为仅 GitHub
并输出 warning，不影响 job 成功。凭据只从环境变量读取且从不打印。明确拒绝
客户端埋点、第三方分析 SDK、Worker+KV/D1 计数器和公开统计页/徽章。
