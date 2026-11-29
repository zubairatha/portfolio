# Motion data access layer

Phase 5 implements private Next.js server-side reads. There is no dashboard yet
and no scheduled work. Both ingestion pipelines and databases remain independent.

## Runtime

The portfolio now needs a Next.js Node runtime: `npm run build` then `npm start`.
Existing routes can still be prerendered. `out/` is no longer a deployment artifact.
Cloudflare hosting is retained; its exact Pages/Workers setup still needs inspection.
The existing `vercel.json` remains a legacy static configuration and is not the
deployment target for Motion. A static-only Cloudflare Pages deployment must not
receive this branch until hosting has been configured for a supported Next.js runtime.
Validate the deployed host's persistent Data Cache behavior before release.

Server-only modules live in `src/lib/motion/`. SQL is parameterized and uses
explicit response projections. One SQL statement per source gives a consistent
source snapshot. No query writes or calls ingestion/logging functions.

## Private endpoint

`GET /api/motion?start=2026-11-01&endExclusive=2026-11-30`

Supply `Authorization: Bearer <MOTION_READ_TOKEN>` over HTTPS. This is a private
API credential for development and trusted callers, not a browser login system.
Never embed it in client JavaScript, URLs or NEXT_PUBLIC variables. Phase 6 must
add owner-session authentication before browser integration. Do not expose health
data publicly. The API returns `private, no-store`, never CORS-wildcard access.

Missing/short API credentials return 503; invalid credentials return 401. Access
is checked before parsing ranges, touching databases or accessing data caches.
Missing credentials for one database affect only that source. Both unavailable
returns 503; partial availability returns 200 with independent source statuses.
Responses never include database exceptions or provider payloads.

Dates are civil `YYYY-MM-DD` values, with an inclusive start and exclusive end.
Default: last 30 dates through today in America/Detroit. Maximum: 366 dates per
request. Fetch longer history in bounded windows; do not treat one window as all
history. Exercise catalog and PRs are all-time, independent of the chart window.
Row ceilings fail the source rather than silently truncate (10,000 rows per
collection; 2,000 exercises). A future larger dataset needs pagination.

## Configuration and database provisioning

1. Copy `.env.example` to ignored `.env.local`; use restrictive file permissions.
2. Generate a unique random API token (at least 32 characters).
3. Review `scripts/motion/health-reader.sql` for project
   `movtwmeigbwnlxtlrarf`, and `strength-reader.sql` for project
   `esokybdptwkyqdosxtal`. These are one-time provisioning scripts, not applied
   migrations. Record their application in each source repository's migration
   workflow before a live rollout. Do not apply either to the other project.
4. Provision `motion_reader` separately in each database. The scripts deliberately
   create NOLOGIN roles. Enable login and set unique generated passwords through
   a secure administrator session; never put passwords in committed SQL, shell
   arguments, tool output or logs. Never use postgres/service-role/ingestion keys.
5. Copy each project's transaction-pooler host from its Connect dialog or authenticated
   CLI link metadata. Use port
   6543 and username `motion_reader.PROJECT_REF`. URL-encode passwords. The driver
   rejects other roles/projects, URL options and non-pooler hosts, disables
   prepared statements, verifies TLS and hostname against the included public Supabase
   Root 2021 CA (expires April 26, 2031), limits each source pool to one connection,
   and sets five-second connection/statement timeouts and read-only transactions.
6. Verify with actual reader credentials: bounded SELECT succeeds, writes and
   notes/revision-history reads fail, and anon/authenticated remain denied.

The reader roles have role-specific SELECT policies on private tables, no RLS
bypass and no writer grants. Existing forced RLS remains enabled. The single-owner
schemas have no tenant ID: the policy's `using (true)` is scoped only to this
restricted SQL role, never anon/authenticated. Revisit before adding another owner.
Health raw JSON is readable server-side for session metrics; strength's existing
invoker views require set metadata privileges. Those privileges are broader than
the DTO; explicit projections prevent raw JSON, input, provenance, source IDs and
notes from being sent to callers. No Data API exposure or public RPC is introduced.

## Caching, freshness and failures

Next 15 `unstable_cache` caches successful normalized results independently:
wearable 300 seconds, strength 60 seconds. Cache keys include source, contract
version, dates and a hash of configuration plus `MOTION_CACHE_VERSION`. Credentials
are never included as cleartext cache arguments. Authentication is outside the
cache. Private data is never cached in the public HTML or response CDN.

Revalidation is demand-driven, not scheduled. It may return the previous result
while refreshing. Exceptions escape the cache function to preserve last-good
entries. DTO status is derived from the original successful `readAt`; an old
result never gets a new freshness timestamp. Results over 24 hours old are hidden.
A cold cache plus source failure returns unavailable. No custom persistent cache
or guaranteed cross-host fallback is claimed. Cache retention/purging must be
included in the privacy and deletion process.

`POST /api/motion/revalidate?source=wearable` (or `strength`) with the same bearer
credential invalidates only that source. The next GET reads it again. This never
triggers Google refresh. Rotate the API token to revoke access; invalidate both
source tags and increment the cache version on access/privacy changes. A version
bump isolates old entries but does not itself erase them from host storage.

`readAt` measures a database read, not a wearable sync. Each day retains
`observedAt`, nullable `cutoffAt`, provisional/closed status and metric availability.
Closed does not mean immutable. The pipeline reconciles three completed days;
older upstream edits require deliberate ingestion refresh. No read layer can
discover an upstream correction that has not reached the database.

## Data semantics

- Running is explicit RUNNING sessions only. TREADMILL stays excluded until
  validated. Millimeters become meters; daily total distance is never substituted.
  Pace uses physical elapsed time including pauses and positive session distance.
  Summary pace is summed elapsed time divided by summed distance of eligible runs.
  Missing distances stay null; known distance is labelled incomplete if coverage
  is missing/provisional or any run lacks distance. Multiple sessions are retained.
- Calendar exposes wearable coverage separately from strength logging. No strength
  entry means no logged workout, not verified rest. Before November 21, 2026 the
  device is not tracked; missing history is not synthesized as inactivity.
- Sleep uses normalized minutes asleep, not a fabricated score. Pending processing
  is retained from sleep metadata. The ingestion summary already suppresses
  overlapping/ambiguous sleep totals. Null and explicit zero remain distinct.
- Resting HR uses bpm; daily HRV uses milliseconds. No invented recovery score,
  medical inference, stage reconstruction or intraday heart-rate completeness.
- Strength uses current database top-set/PR views and preserves load basis,
  equipment key, reps and revision. No hand multiplier, bar addition, mixed-basis
  volume or e1RM. Bodyweight, assistance, warmups and unknown loads are not PRs.
  A correction can change any prior PR. Session IDs keep same-day workouts separate.
- DTOs expose data; range filtering, EMA and presentation belong to Phase 6.

## Privacy and validation

Implementation approval does not publish health data. Before configuring live
wearable delivery, extend the source privacy notice to cover portfolio runtime,
hosting/cache provider, purpose, retention/deletion and owner-only access. The
existing Google Health hosted-assessment uncertainty is not declared resolved.
No Google credentials are needed here and none should be copied from ingestion.

`npm test` runs synthetic normalization, calendar, source-failure, auth and SQL/RLS
checks using PGlite. These do not establish hosted pooler connectivity or policy
clearance. Also run `npm run typecheck`, `npm run lint`, `npm run build`, and private
`npm run test:motion-http` (after building) before deployment. This starts and stops
temporary localhost servers with synthetic API credentials and no database URLs.
Test deployed authentication, separate outages,
cache revalidation, late revisions and source freshness with actual restricted
credentials before claiming end-to-end live success.

## Local live setup verified — November 29, 2026

The owner explicitly authorized reader provisioning and local runtime integration.
Applied migrations: health `20261129233205`, strength `20261129233209`, both named
`motion_portfolio_reader`. Matching migration files and private-access documentation
were recorded in the two backend checkouts. No pipeline source or records changed.

Each project has a distinct random password for its `motion_reader` login. Passwords
were generated inside Postgres, returned only as PGP-encrypted ciphertext, and
decrypted directly into ignored local `.env.local` (0600). Temporary handoff keys,
ciphertexts, intermediate plaintext and CLI metadata were removed. Existing
ingestion credentials were not reused. Server reads verify the pooler certificate
and hostname; verification was never disabled to resolve the initial CA trust error.

`npm run test:motion-live` verifies restricted login, read-only mode, no writer
privileges, no RLS bypass, denied session-note access and live DTO validation.
`npm run test:motion-live-http` starts temporary localhost production servers with
the configured readers, tests both sources, cache reuse, source-specific invalidation
and independent unavailable sources, and stops all servers. Output is pass/fail
metadata only. These opt-in tests access private data in memory; never modify them
to print responses. The local Data Cache is private under `.next/cache` (0700), and
live HTTP tests use a restrictive process umask. No deployment was performed.

Hosted metadata confirms all ten source tables retain forced RLS, reader table-write
privileges are zero and anon/authenticated table access is zero. Security advisors
reported expected deny-by-default policy notices on tables the readers cannot use.
Health also reports existing execute grants on `public.rls_auto_enable()`, confirmed
to return `event_trigger`, which PostgreSQL cannot invoke as an ordinary RPC. It was
not created or changed by these migrations. See the advisor explanation for
[public definer execution](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable).

The public client bundles and prerendered HTML were scanned programmatically for
the new token, URLs and passwords; none were present. Only local private API access
is verified. Hosting deployment, deployed cache behavior and Phase 6 owner-session
authentication remain separate work.
