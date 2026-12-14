# ADR 0002: Cloudflare R2 mirror for downloads and updates

- **Status:** Accepted
- **Date:** 2026-12-13
- **Deciders:** Agent Archive maintainers

## Context

Downloads and in-app updates currently go directly to GitHub. The docs site is
already proxied through Cloudflare at `archive.opbr.xyz`, but that proxy only
covers HTML, JavaScript and CSS; it does not cover GitHub release assets. Users
in mainland China therefore still fetch installers and update packages straight
from GitHub, which is often slow or unreachable.

The updater adds a second constraint. Tauri reads the first configured endpoint
and continues to the next one **only when it receives a non-2XX HTTP status**.
A DNS, TLS or timeout failure on the first endpoint does not trigger a fallback.
The endpoint order must be fixed in `src-tauri/tauri.conf.json`; it cannot be
changed at runtime through the JavaScript API.

Other forces:

- The update signing trust chain must not change. Mirroring copies bytes; it
  does not re-sign or re-package anything.
- v0.1.1 is already published and embeds a GitHub-only manifest endpoint.
- `opbr.xyz` is a shared domain. Several projects will use the same download
  host, so paths must be namespaced per project.
- R2 custom domains bind a hostname, not a path. One hostname maps to one
  bucket; per-project isolation must be done with object prefixes.
- Cloudflare's default cache rules do not cache installer extensions, so
  versioned assets need explicit cache rules to be useful.

## Decision

Publish a byte-for-byte mirror of every release on Cloudflare R2 behind the
shared custom domain `dl.opbr.xyz`, with Agent Archive objects under the
`agent-archive/` prefix in the shared `opbr-downloads` bucket. Configure the
Tauri updater endpoints as the R2 manifest first and GitHub Releases second,
starting with the next build (v0.1.2). Keep GitHub as the fallback for both
manual downloads and the updater.

Object layout:

```text
agent-archive/latest.json                  # manifest, short TTL
agent-archive/releases/<tag>/<asset>       # immutable versioned assets
agent-archive/latest/<stable alias>        # download-page links, 5 min TTL
```

Publish in two phases:

1. While the GitHub release is still a draft, the `mirror-assets` job in
   `release.yml` uploads versioned assets and verifies them with HEAD requests.
   It does not touch the root manifest or the stable aliases.
2. After the release is published, `mirror-release.yml` verifies the versioned
   assets, copies the stable aliases, uploads and re-reads `latest.json`, and
   only then rewrites the GitHub `latest.json` asset to point at R2 URLs.

Cache rules:

| Path | Behavior |
|---|---|
| `/agent-archive/latest.json` | Bypass cache |
| `/agent-archive/latest/*` | Cache eligible, 5 minute edge TTL |
| `/agent-archive/releases/*` | Cache Everything, 1 year edge TTL |

R2 API credentials live only in GitHub Actions secrets
(`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`). The
mirror script reads them from the environment and never prints them.

## Consequences

- **Positive:** installers and update packages are served through Cloudflare
  edges instead of GitHub; the docs and downloads share one provider; the
  same bucket and hostname can serve other projects under their own prefixes;
  signatures and the Tauri public key are unchanged, so the trust chain is
  unaffected.
- **Negative / costs:** one more external dependency and credential set; R2
  reachability in mainland China is usually better than GitHub but is not a
  mainland CDN and is not guaranteed; Tauri does not fall back on network
  timeouts, so an unreachable mirror needs a manual GitHub download; rewriting
  the published v0.1.1 `latest.json` removes the GitHub package fallback for
  that manifest (GitHub assets remain downloadable); the shared bucket
  requires discipline so other projects do not write to the
  `agent-archive/` prefix.
- **Follow-up work:** configure the bucket, custom domain and cache rules;
  run the R2 self-test; backfill v0.1.1 with `mode=all`; verify every manifest
  URL, signature and alias; document manual fallback on the download page;
  keep the dual-language route map in sync when pages are added.
- **What would make us revisit this:** Cloudflare becoming unreliable for the
  target audience, R2 costs or limits changing materially, a need for staged
  rollouts or per-version pinning, or a project requiring stronger isolation
  than a shared bucket prefix.

## Alternatives considered

| Option | Why not |
|---|---|
| Keep GitHub-only downloads | Simple, but leaves the original reachability problem unsolved. |
| Proxy GitHub assets through a Cloudflare Worker | Adds a Worker to the request path and still depends on GitHub; works without a new bucket, but has more moving parts and less predictable caching. |
| Mirror behind `archive.opbr.xyz` | The docs domain is a Vercel deployment; serving large binaries through it would mix hosting models and risk build/deploy coupling. |
| A dedicated subdomain per project | Cleanest isolation, but the maintainer chose one shared download host; adding hostnames and certificates per project is unnecessary overhead. |
| Self-hosted or mainland object storage | Requires ICP filing, account setup and ongoing operations; no benefit for an open-source project with a global audience. |
| Rewrite updater endpoints at runtime | The JavaScript updater API has no runtime endpoint option; order must come from `tauri.conf.json`. |
| Mirror only installers, not the manifest | Updates would still read GitHub and the update package URLs would still point at GitHub, so the main bottleneck would remain. |

## References

- [Tauri updater plugin](https://v2.tauri.app/plugin/updater/)
- [Cloudflare R2 custom domains](https://developers.cloudflare.com/r2/buckets/public-buckets/#custom-domains)
- [Cloudflare Cache Rules](https://developers.cloudflare.com/cache/how-to/cache-rules/)
- [ADR 0001: In-app updates](/DECISIONS/0001-in-app-updates)
- [Updating Agent Archive](/guide/updates)
- [Download](/download)

## 中文摘要

把每个 GitHub Release 资产逐字节镜像到 Cloudflare R2，通过共用域名
`dl.opbr.xyz` 提供；Agent Archive 在共用 bucket `opbr-downloads` 中固定使用
`agent-archive/` 前缀。对象分为根清单、不可变的版本化资产和稳定别名三类。
构建草稿阶段只上传版本化资产；Release 正式发布后才发布根清单和别名，并在
R2 校验通过后重写 GitHub 上的 `latest.json`。下一次构建起，Tauri 更新器先访问
R2 清单，GitHub 作为后备；但 Tauri 只在非 2XX 响应时回退，网络超时不会自动
切换，因此文档保留手动下载入口。R2 凭据只放在 GitHub Actions Secrets，脚本
不打印密钥。共用 bucket 要求各项目使用自己的前缀，不能写入 `agent-archive/`。
