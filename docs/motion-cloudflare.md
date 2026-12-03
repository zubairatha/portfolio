# Motion feature deployment

## Production rollout — December 2, 2026

The owner explicitly approved merging Motion to main and deploying it to
`zubairatha.com`, accepting the previously reported CPU findings. Main now configures
the existing Worker `portfolio-motion-feature` for the exact route
`zubairatha.com/*` in zone `02dd11a76eb2632046bd526ee3863f75`. The resource name is
retained to preserve its verified Hyperdrive, secrets and SQLite cache bindings.
Its workers.dev URL remains available. No new paid plan is required.

This route runs the full portfolio and Motion application in front of the existing
Pages origin. Existing DNS and Pages custom-domain configuration are preserved;
no email or other-subdomain records change. Remove only this Worker route to roll
back traffic to Pages. Restore the prior main commit before depending on Pages
builds: this branch's Next server application does not produce static `out/`.

The Git-connected Pages build is separate from Worker deployment and still cannot
publish this application. For subsequent main releases, use Node 24 with the
existing authenticated portfolio Wrangler profile: run `npm run build:cloudflare`,
`npm run check:cloudflare`, the credential scan and synthetic Worker check, then
`npm run deploy:cloudflare`. Main's deploy helper permits only the exact production
route above; feature branches may perform zero-route dry runs but cannot deploy or
change this now-production Worker's secrets. Do not deploy older feature helpers,
which could remove the production route. Run hosted
acceptance with `MOTION_HOSTED_URL=https://zubairatha.com` and the existing local
administrative configuration. No credentials belong in Git or build environments.

The earlier feature-only approvals and verification below are historical; this
explicit production approval supersedes their main/domain restrictions. The
Free-plan CPU limitation remains disclosed, rather than a production blocker at
the owner's direction. Deployment and verification results are recorded in
`docs/motion.md` after rollout.

## Earlier feature deployment

The owner approved deploying the feature branch publicly, and explicitly approved
storing both existing read-only Supabase reader credentials in Cloudflare Hyperdrive.
The main-branch Pages site (`zubairatha`) and production custom domain are unchanged.

## Resources and privacy

- Worker: `portfolio-motion-feature`, public workers.dev URL, no custom-domain routes.
  Alternate version preview URLs are disabled. `/motion/` and normalized GET APIs are
  public, no login. Responses use no-store/noindex. Public visitors may retain copies.
- Separate Hyperdrive configurations: `motion-feature-wearable` and
  `motion-feature-strength`. Each stores only its existing restricted reader login;
  database roles, forced RLS, grants and ingestion remain unchanged. Each origin uses
  the included public Supabase CA, `verify-full` hostname/certificate validation,
  five-origin-connection limit, and disabled Hyperdrive query caching. Hyperdrive
  connects to each project’s direct PostgreSQL endpoint on 5432 as `motion_reader`,
  following Cloudflare’s Supabase integration guidance; local Node retains the
  existing transaction-pooler endpoint.
- Postgres.js 3.4.9 uses its Workers transport and asynchronous WebCrypto for internal
  Hyperdrive sockets. Builtin JSONB projections need no array-type discovery.
  The Worker receives internal Hyperdrive bindings, not the original database URLs.
  Cloudflare's internal binding connection delegates encrypted origin transport to
  Hyperdrive. Local Node retains its direct, verified TLS transaction-pooler path.
- Two private SQLite Durable Object IDs, one per source, cache normalized DTOs and
  successful read timestamps. No raw provider payloads or database passwords are
  stored in these objects. No HTTP route exposes the objects themselves.
- Successful values refresh on demand after 300s wearable / 60s strength. Failed
  refreshes may return the last successful value, retaining its timestamp, for at
  most 24h. Values older than 24h are deleted on access and pruned during writes.
  Each source holds at most 128 range entries. **24h is a serving limit, not a
  guaranteed deletion deadline:** dormant entries can persist until accessed,
  pruned or explicitly purged. No alarm, scheduled synchronization or new ingestion.
- Bearer-protected source invalidation physically clears that source's object and
  changes its generation, preventing in-flight writes from restoring cleared data.
  A version bump alone does not delete old entries. Purge both sources before retiring
  a deployment; deleting/redeploying Worker code alone does not delete DO storage.
- Worker observability is disabled. Application errors remain sanitized; optional
  live tails receive only source names and allowlisted error codes, never SQL, values
  or driver messages. Reads have a seven-second application deadline, in addition to
  database role timeouts; request-owned socket teardown runs through waitUntil. Cloudflare
  processes operational request metadata under its service policies. Credentials
  stay out of Git, build artifacts, browser code and command-line arguments.

The target is $0 additional recurring cost. Workers Free includes 100,000 requests/day
and a 10ms CPU limit; Hyperdrive Free includes 100,000 database statements/day. SQLite
Durable Objects are supported on Free, with platform storage/request limits. Static
asset requests have separate free handling. Account-wide traffic may exhaust free
limits and cause errors; no paid upgrade or billing change is authorized.
[Workers limits](https://developers.cloudflare.com/workers/platform/limits/),
[Hyperdrive pricing](https://developers.cloudflare.com/hyperdrive/platform/pricing/).
Existing Google Health hosted-assessment uncertainty is not resolved by deployment.

Hosted feature: https://portfolio-motion-feature.zubair-atha09.workers.dev/motion/

## Build and deploy

Cloudflare tooling requires Node >=22.12; Node 24 LTS is recommended. Use a separately
authenticated Wrangler profile with account/Workers permissions. Certificate setup
also required ssl_certs:write; provisioning was completed without altering the
existing health dispatcher CLI profile. Do not provision duplicate resources.

1. On `feature/motion-phase-5-data-access-design`, run `npm test`, `npm run typecheck`
   and `npm run lint`.
2. `npm run build:cloudflare` builds a clean temporary source tree with actual
   dependency copies, excluding local env files, runtime caches and private files.
   It also populates the read-only prerender cache under the static assets directory
   before copying the generated `.open-next` output back. This is deliberate:
   OpenNext can embed build environment files in its server artifact.
3. `npm run check:cloudflare` produces a minified dry-run bundle under ignored
   `.private/cloudflare/bundle`. `node scripts/motion/scan-public.mjs --cloudflare`
   scans every server and client artifact for configured credential values.
4. `npm run test:cloudflare` checks local workerd rendering, sanitized absent-source
   handling and the authenticated Durable Object binding. This synthetic check
   does not establish hosted Hyperdrive connectivity or production CPU limits.
5. `npm run deploy:cloudflare` uploads only this feature Worker, assets and declared
   resources. The helper rejects other branches, custom routes or missing bindings.
6. `node scripts/motion/cloudflare-admin.mjs secrets` sends the existing admin bearer
   token through Wrangler stdin as a Worker secret. Original database credentials
   belong only in their approved Hyperdrive origins, never Worker vars or bundles.
7. Verify the deployed page, anonymous source/history reads, same-read cache reuse,
   independent source invalidation, 401 for anonymous invalidation, malformed ranges,
   portfolio routes/assets, and artifact credential scan. Live payloads stay in memory;
   report only status metadata. Set `MOTION_HOSTED_URL` to the feature Worker origin
   and run `npm run test:cloudflare-hosted -- --expiry` for these checks and
   independent 60-second cache expiry. Record the result in ignored MOTION_PROGRESS.md.

## Rollback and retirement

No main merge, Pages settings change or domain cutover is part of this deployment.
Feature code rollback: deploy a previously verified feature commit using its own
matching artifact. For complete retirement, first invalidate both source caches
using the protected endpoint, then disable the feature Worker public endpoint and
remove only these feature resources. Revoke or rotate the restricted reader
credentials if their hosted use is no longer authorized; preserve the independent
backends and dispatcher. Wrangler configuration contains resource IDs, never secrets.

## Verified feature acceptance

Verified on the public Worker: portfolio routes/assets and prerendered blog entries,
both fresh restricted sources, complete history, same-read cache reuse, strength-only
invalidation, anonymous invalidation rejection and malformed-range rejection.
The 60s strength expiry refreshed independently while wearable stayed cached.
Native Chrome displayed the live Fitbit header and all four populated sections.
No synthetic workouts or backend writes were used.

The final bundle uses the Workers driver export with asynchronous WebCrypto and no
array-type discovery. Sampled requests completed successfully, but some cold
invocations still exceeded Workers Free's advertised 10ms CPU allowance; warm reads
were much lower. This is **not load acceptance** or a guarantee of free-plan CPU
headroom. The feature may encounter platform throttling under traffic. No paid plan
was enabled. Reassess this before any production-domain cutover.
