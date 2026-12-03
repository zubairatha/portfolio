# Motion dashboard and data access

## Audience and current status

The owner explicitly confirmed that anyone visiting `/motion/` should be able to
view the real activity dashboard without logging in. This supersedes the earlier
owner-only plan. `/motion/`, `GET /api/motion` and `GET /api/motion/history/` are public
reads of normalized running, strength, sleep-duration, resting-HR and HRV data.
There is no browser login, owner cookie, session bridge or Access requirement.

The owner approved a public feature-branch Cloudflare deployment and explicitly
approved storing both restricted reader credentials in Cloudflare Hyperdrive.
On December 2, 2026, the owner subsequently approved merging to main and rolling
out to `zubairatha.com`, accepting the reported CPU limitation. The existing Worker
now serves that domain through a zone route; Pages remains the fallback origin.
See the production rollout record below and [deployment/rollback](motion-cloudflare.md). Both databases, ingestion and
logging systems remain independent. No new synchronization or always-on backend.

## Run locally

Use `npm run dev` or `npm run motion:dev`, then open
`http://localhost:3000/motion/`. No token or login is needed in the browser.
Both restricted database URLs already exist in ignored `.env.local` (0600).
Without a configured source, that source displays unavailable independently.

Next.js 15.5.29 runs server routes; public portfolio pages still prerender where
possible. Build with `npm run build`, preview with `npm start`. Static `out/`
deployment cannot serve Motion. The legacy `vercel.json` is not the hosting plan.
The feature runtime uses OpenNext 1.20.19 and Wrangler 4.169.0 on Cloudflare Workers.
See [feature deployment](motion-cloudflare.md) for resources, TLS, privacy and rollback.

## Public read contract

`GET /api/motion?start=2026-11-01&endExclusive=2026-11-30` accepts inclusive start /
exclusive end civil dates in America/Detroit, at most 366 dates per request, ending
no later than tomorrow. Default is the most recent 30 dates including today.
No authorization header is required. Both unavailable returns 503; partial source
availability returns 200. Invalid ranges return 400. Errors are sanitized.

`GET /api/motion/history/` takes no query parameters. Each normalized source exposes
nullable `historyStart`, read using existing grants. Each source independently
walks backward in windows of at most 366 days; stable IDs merge sessions, sets and
comparison groups. Overlaps fail rather than duplicate data. All-time catalog/PRs
come from the newest window. Oldest successful window read determines freshness.

Each window fails on collection overflow (10,000 rows, or 2,000 exercises), rather
than silently truncating. Full history additionally fails a source at 32 windows,
100,000 accumulated rows or a 25-second traversal deadline; an already-running SQL
read retains its existing five-second timeout. Larger datasets need cursor reads
or server-side aggregation. Partial history is not presented as complete and cannot
invent an all-time baseline/EMA seed. The other source remains usable.

History is a series of source snapshots, not a cross-window/cross-database
transaction. Concurrent changes and differently aged windows may require an
administrative source invalidation followed by another read.

The public read responses use `Cache-Control: no-store`; no public CDN response
cache has been introduced. The page also remains no-store/noindex. No search-engine indexing change is implied by anonymous access.
No wildcard CORS access is configured.

## Administrative invalidation and secret boundaries

`POST /api/motion/revalidate?source=wearable` (or `strength`) still requires
`Authorization: Bearer <MOTION_READ_TOKEN>`. Missing/short configuration returns 503;
missing/invalid credentials return 401. Authorization precedes invalidation.
This token is solely an administrative credential, never a public-read requirement.
Do not embed it in frontend code, URLs or NEXT_PUBLIC variables. Public page loads repeat the GET and cannot invalidate server caches.

Database passwords, pooler URLs and the invalidation token stay server-only.
Raw provider JSON, GPS, session notes, original input, provenance and revision
snapshots are not exposed. Browser database roles still have no access; no public
SQL schema or RPC was introduced. Public access is through explicit normalized
application projections, not direct database grants.

## Existing provisioning — do not repeat

The owner environment already has distinct `motion_reader` logins/passwords in the
two existing projects. Applied companion migrations:

- Health: `20261129233205_motion_portfolio_reader.sql`.
- Strength: `20261129233209_motion_portfolio_reader.sql`.

Matching `scripts/motion/*-reader.sql` files are reference copies of applied
migrations. Do not recreate roles or replay them. They deliberately show NOLOGIN
creation; actual login/password setup was subsequently completed securely.

Readers have restricted SELECT grants and role-specific policies, no RLS bypass,
administrative or writer privileges. All ten source tables retain enabled/forced
RLS; anon/authenticated access remains denied. Existing invoker views require
broader strength-set metadata privileges than the DTO; explicit projections keep
those fields out of responses. Revisit the single-owner policy model before ever
adding another owner.

The local driver restricts project/role/pooler host, port 6543, URL options and database;
disables prepared statements for Supabase transaction pooling; verifies TLS and
hostname using the included public Supabase Root 2021 CA; and sets one connection
per source, read-only defaults and five-second connection/statement timeouts.
No ingestion credential is reused. Never disable certificate verification.

## Caches and freshness

### Strength version-validation decision — December 2, 2026

**Initial decision: prefer database-version validation over webhooks. Subsequent
discussion deferred implementation; see the follow-up below.**
Strength data changes on demand through ChatGPT, usually daily or every other day.
Repeatedly fetching unchanged strength data after a 60-second TTL is unnecessary.
Unlike Fitbit, strength has no predictable ingestion schedule to align reads with.

Planned behavior:

- Maintain one private database version record, optionally with an update timestamp.
  Database triggers must change the version for every relevant insert, update or
  delete affecting the dashboard, including exercise metadata and corrections.
- On a page load/reload that requests strength data, read the small version record
  and compare it with the version stored alongside the shared server cache entry.
  Reuse a matching entry; fetch the requested range only when its entry is missing
  or its version differs. A new visitor can reuse another visitor's cached result.
- Do not write a last-visit or last-read timestamp to Supabase. Keep cache metadata
  on the server. Fitbit's existing schedule cache stays independent.
- Replace strength's time-based refresh requirement and adjust its current 24-hour
  retention/freshness handling so successfully validated, unchanged data can remain
  usable. Track last version verification separately from last full data fetch;
  failed verification must not be reported as a successful freshness check.
- Coordinate concurrent refreshes. Associate fetched data with a version safely
  when writes occur during a refresh; never label older data with a newer version.
  Respect existing range, payload and cache-size limits: entries can still be absent
  or evicted and require fetching even without a database change.

Why defer notifications: standard Supabase Database Webhooks fire per changed row,
not once per completed workout. Statement-level triggers can reduce notifications
but do not group a multi-statement workout save automatically. Reliable grouping,
delivery and missed-notification recovery add complexity that is not justified yet.
Version checks retain a small database read on visits while avoiding unnecessary
full projections. Revisit notifications if measured traffic warrants them. An hourly
backup check was discussed only as part of the deferred webhook option; it is not
the selected version-validation policy.

This updates the intended strength-cache direction from the November 30 decision
below. Implementation still requires coordinated database triggers/reader access,
application cache changes and verification; the running strength policy remains
60 seconds until that work is completed. No schema, grants, runtime or deployment
changes were authorized or performed by this documentation entry.

Follow-up on December 2: a two-minute shared version-check cache was considered.
For the expected 100–500 visitors/day, the simpler recommendation became retaining
the existing cache and increasing strength's TTL to 10–15 minutes if delayed
updates are acceptable. Neither a TTL increase nor version validation has been
implemented at that point. The owner initially authorized only the 2 MB
cache-entry limit increase described below. Version validation remains a future
option if measured query work or freshness needs justify it; it is not a committed
implementation plan.

The owner subsequently approved a 15-minute strength TTL, with matching browser
freshness thresholds. Both this and the 2 MB cache-entry limit were deployed to the
feature Worker; see the December 2 deployment entry below.

### Issue #8 decision — November 30, 2026

Backend notifications and prepared-snapshot integration are deferred; retain the
current request-driven independent caches and existing TTLs. The issue remains
open. See the [decision comment](https://github.com/zubairatha/portfolio/issues/8#issuecomment-7291440990)
and [preserved experiment/findings](https://github.com/zubairatha/portfolio/blob/feature/motion-update-driven-snapshots/docs/motion-snapshot-experiment.md)
on `feature/motion-update-driven-snapshots` (`c673853`). No experiment is wired
into this branch's application or deployment.

With one history window per source and continuous visitor-driven refreshes,
current TTLs imply approximately 1,728 primary source SELECTs/day (~1.7% of the
100,000-statement Hyperdrive Free daily allowance), not measured account usage.
Sparse traffic uses less; overlapping refreshes, failures, additional history
windows or cache-size rejection can increase usage. Queries return batches of
records: adding rows increases query/payload cost before it increases window count.
Existing collection/history caps remain fail-closed; oversized cache values can
prevent successful caching and cause repeated database refreshes.

Reliable source notifications would add backend change tracking, authenticated
delivery and recovery complexity; thin snapshot reads would still consume visitor
Worker/DO requests. The demonstrated query pressure does not currently justify
that integration. Rendering CPU remains a separate unresolved issue: the local
experiment proved the data-free shell can prerender, not that hosted CPU/navigation
acceptance passes. Static-shell delivery can be investigated independently.
Longer TTLs trade delayed updates for fewer reads; none have been changed.
Revisit #8 when measured load, history growth or freshness requirements warrant it.

### Current behavior

December 2, 2026: shared source-cache entries now allow up to
2,000,000 bytes (2 MB) of UTF-8 JSON, including entry metadata, in both TTL and
scheduled paths. This replaces the previous 1,000,000-character check. It raises
the permitted size without preallocating storage or changing TTLs, row limits or
refresh policies. The size change and subsequent 15-minute strength TTL change are
included in the feature deployment recorded below.

Wearable defaults to the server-only schedule policy described below. With it
disabled, local Next.js `unstable_cache` retains the original wearable 300-second
policy. Strength uses a 900-second (15-minute) policy in both modes. Keys include source/contract version,
range and a hash of configuration plus MOTION_CACHE_VERSION. Exceptions escape
cached functions, preserving last-good entries. Revalidation is request-driven and
may serve a previous result while refreshing. No new scheduled task is created.

Status derives from the original successful `readAt`; stale values never receive a
new successful timestamp. Values over 24 hours old are hidden. Cold source failures
are unavailable. Invalidation affects only the selected source, never ingestion.
A cache-version bump isolates old entries but does not physically purge them.
Local `.next/cache` stays ignored and mode 0700. On Workers, independent private
SQLite Durable Objects cache normalized source DTOs with the selected policy and
original read timestamps. Local schedule mode uses bounded process-local memory,
shared within that Node process; it does not persist health data to disk. Details
and existing deployment retention limits are in [deployment](motion-cloudflare.md).

### Fitbit schedule cache and its off switch

`MOTION_WEARABLE_CACHE_POLICY=schedule` enables request-driven checks at
00:20/00:25/00:30/00:35 UTC and every four hours thereafter, aligned with the
existing wearable sync dispatch at `17 */4 * * *`. This is 03:20–03:35,
07:20–07:35, etc. in EST; local times shift one hour in EDT. No new cron is added.
The owner moved this window ten minutes earlier on November 30, 2026, leaving
three minutes after the :17 dispatch before the first checkpoint. Completion is
still not guaranteed by the clock; later checkpoints handle ordinary delays.
Each range is refreshed by the first visitor after a new checkpoint; missed
checkpoints require one current read, not replay. Between windows, reuse the last
successful copy. The buffer is a policy choice, not proof the sync completed.

Set **`MOTION_WEARABLE_CACHE_POLICY=ttl` to turn this off** and return wearable
reads to the original 300-second cache. The setting is in `wrangler.jsonc` for
Cloudflare and may be overridden in ignored `.env.local` for local Node. Missing
configuration defaults to `schedule`; unknown values fall back to `ttl`. There is
no frontend switch or credential. Local config changes require a server restart;
hosted changes require applying the updated Worker configuration through the
existing reviewed feature build/deploy workflow. Saying “turn off Fitbit schedule
caching” means make this one setting `ttl` in the relevant environment; it does
not mean disabling all caching. No backend edit, new secret or source invalidation
is required. The two policies use separate cache records, so old scheduled entries
cannot be reused as five-minute TTL entries; existing TTL entries still age normally.

The shared private cache grants one 15-second refresh lease per range. Concurrent
warm visitors may use last-good data while the winner reads; cold visitors wait
up to eight seconds with bounded backoff, then return source unavailable if still
waiting. Abandoned leases expire; invalidation or a newer lease rejects an old
publication. A failed read or oversized replacement keeps last-good data and
sets a five-minute retry cooldown, including after the final checkpoint and across
DO restarts. Failed/over-age cold reads return unavailable during that cooldown.
Lease/cooldown state is private and limited to 128 scheduled range records per
source object, separate from the existing TTL cache records. No database work is
performed while holding the DO's concurrency gate. Cold waiting adds bounded DO
requests; this change is not a CPU/load acceptance claim.

`readAt` records the start of a scheduled source read, so an in-flight query crossing
a checkpoint cannot claim it started after that checkpoint. Cache reuse, failure
and publication do not renew this timestamp. Fresh/stale classification still uses
300 seconds for wearable; deliberate schedule reuse can therefore be marked stale.
The 24-hour serving bound and independent wearable observation timestamps remain.
This is not a promise of physical deletion at 24 hours; existing lazy pruning remains.

A sync finishing inside the checking window is discovered by a later read. A sync
finishing after it, or a manual correction between windows, may wait until the next
window (unless the source is administratively invalidated). Scheduled database
verification does not establish device freshness or whole-sync completion. Cold
bootstrap, date-range rollover, retries and cache eviction add reads beyond the
ideal four checks × six cycles = 24 reads/day per history window. Strength and
the public no-store response policy are unchanged. Backend notification work in
#8 remains deferred; this is a separate cache policy.

Synthetic verification: `npm test` covers checkpoint boundaries, EST/EDT, skip-ahead,
late syncs, range keys, outages/cooldown, concurrent visitors, expired leases,
invalidation, retention, size rejection and the TTL fallback. Node >=22.12:
`npm run test:motion-schedule` exercises the real SQLite workerd cache, restart,
cooldown persistence and purge fencing without database credentials or health data.

`readAt` is database-read freshness. Wearable days separately retain `observedAt`,
nullable `cutoffAt`, provisional/closed state and availability. Neither timestamp
is a device-sync watermark. Strength last-update timestamps are not projected or
inferred from workout dates; the UI states that limitation explicitly.

### Initial schedule cache deployment evidence — November 30, 2026

- Source commit: [4a57d6c](https://github.com/zubairatha/portfolio/commit/4a57d6c5b4b979a2c98fad0ff90c5761adfffabe)
  on `feature/motion-phase-5-data-access-design`.
- Feature URL: https://portfolio-motion-feature.zubair-atha09.workers.dev/motion/.
  Worker version: `6bb1c49d-6a28-4b0b-a8d6-9c2d80b27cbf`;
  `MOTION_WEARABLE_CACHE_POLICY=schedule` enabled.
- All 27 synthetic tests, typecheck/lint, both-mode local HTTP checks, SQLite
  restart tests, isolated builds, exact-bundle workerd smoke and credential scans
  passed. The clean build helper and active dev `.next` were preserved.
- Hosted route/assets, source/history availability, cache reuse, independent
  protected invalidation, anonymous rejection and range validation passed.
  Strength refreshed after 60 seconds while Fitbit retained its cached read.
  A subsequent 308-second comparison confirmed Fitbit reuse beyond the former
  300-second TTL, with strength independently refreshing.
- The first immediate post-deployment same-read assertion failed once. Repeated
  reads, a separate post-invalidation sequence and the complete acceptance rerun
  passed. The transient was not reproduced; its cause was not established.
  Payloads and credentials stayed in memory; no health measurements were logged.
- Exact checkpoint transitions, failure cases and switching off are verified
  synthetically; no hosted checkpoint transition or hosted off/on cycle is claimed.
  Existing Free-plan CPU uncertainty remains; these checks are not load acceptance.

### Earlier checkpoint deployment — November 30, 2026

The current `:20/:25/:30/:35` window was pushed as source commit `99bc032` and
deployed to the same feature Worker as version
`ec1ee239-5bdf-4e0e-8536-254f37afb33b`. All 27 synthetic tests, typecheck/lint,
clean-source build, local exact-bundle workerd smoke and credential scans passed.
Tests explicitly cover 7:28 EST selecting the 7:25 checkpoint, and confirm that
the former :40/:45 checkpoints no longer trigger a refresh. Strength and the
server-side `ttl` off switch are unchanged. No new backend sync or cron was added.
Hosted routes/assets, fresh independent sources, complete history, same-read reuse,
protected invalidation and range/auth rejection passed, followed by the 60-second
strength-expiry check with wearable following its checkpoint policy. Exact new
checkpoint transitions were verified synthetically, not claimed as observed live.

Repeat hosted acceptance with the existing local administrative configuration:

```sh
MOTION_HOSTED_URL=https://portfolio-motion-feature.zubair-atha09.workers.dev \
  node scripts/motion/verify-hosted.mjs --expiry --schedule
```

This uses protected source-cache invalidation, then waits to test 15-minute
strength expiry and Fitbit reuse beyond five minutes. Run outside a checkpoint
window; if a checkpoint changes during the long comparison, it reports an
inconclusive failure rather than claiming reuse. No production Pages/domain,
backend, billing or credential configuration changed during deployment.

## December 2, 2026 feature Worker deployment

Deployed application source `212932a` (including `a210725`) to the existing public
`portfolio-motion-feature` Worker. Version:
`77755e44-7bab-441e-bd5a-63b4852c7464`. The deployment helper now also accepts
`feature/motion-dashboard`; its account, Worker, binding and no-custom-route guards
remain enforced. This introduces the 2,000,000-byte cache-entry limit and 900-second
strength TTL with matching browser freshness handling. Fitbit retains schedule mode.

The Node 24 clean-source OpenNext build, minified Wrangler dry-run, configured
credential scan across server/client artifacts and exact-bundle synthetic workerd
checks passed. Hosted portfolio routes, blog content, client assets, both live
sources, complete history, cache reuse, independent protected invalidation,
anonymous invalidation rejection and invalid-range rejection passed. A subsequent
reads still reused fresh strength data at 139 and 245 seconds, beyond the former
60s TTL. The real-time 15-minute expiry timer was stopped after functional checks
passed and the CPU findings below prevented production sign-off. Exact reuse just
before 900 seconds and refresh at 900 seconds passed in the local synthetic test;
full wall-clock hosted expiry was not verified. The 2 MB boundary was verified
synthetically, not by inserting large real workout records.

Read-only timing probes returned the expected HTTP statuses for all 18 requests;
11 matching CPU events were received, so attribution coverage was partial. Among
those events, Motion page renders used 89 ms and 19 ms; snapshot/history requests
included 13 ms and 17 ms, and the first invalid-range request used 209 ms. Outcomes
were `ok`, but these exceed the Free plan's advertised 10 ms CPU allowance. Isolate
cold/warm state was not established; successful probes do not prove production
CPU headroom or load acceptance. This remains a reason to resolve runtime CPU
before a main-domain cutover.

The automatic Pages preview for `212932a` failed after successful Next compilation,
type/lint checks and page generation: `Output directory "out" not found`.
[Build log](https://dash.cloudflare.com/187539e0497672269e1876abf51631e2/pages/view/zubairatha/57256197-3ae8-4294-92b4-070f3a813375).
Pages' static output configuration does not deploy this Worker application. A main
merge alone will not repair that hosting mismatch. No main merge, Pages/DNS/custom
domain setting, paid plan, backend schema/grant, ingestion or secret change was
performed in this feature deployment.

## Production rollout — December 2, 2026

Merged `feature/motion-dashboard` with the latest main (`b60b3d9`) in isolated
checkout `/private/tmp/portfolio-main-rollout`, preserving unrelated local
investigation changes in the original checkout. Merge `49884fa` has the same
application tree as feature source `f28ba3c`; production configuration commit
`39b404e` was pushed to main. No app-source or dependency changes required a rebuild:
the clean-source, scanned, previously verified OpenNext artifact was reused, with
a new minified dry-run for the main configuration before deployment.

Worker version `7458baf0-b93b-4e61-8b9c-ac8107f2bcb4` is active at 100% on the
existing `portfolio-motion-feature` resource. Zone route
`4fad63a93f1e4e6788314ace64d366c1` maps exactly `zubairatha.com/*` to that Worker.
The name, Hyperdrive bindings, secret and SQLite objects were retained. Existing
DNS, Pages custom-domain association, other subdomains, billing and backend
schema/ingestion are unchanged. Workers.dev remains available.

Production hosted acceptance passed portfolio routes, both blog entries and client
assets, fresh live sources, complete history, cache reuse, independent protected
invalidation, anonymous invalidation rejection and invalid-range rejection. Native
Chrome loaded `https://zubairatha.com/motion/` with all four populated sections.
Strength retains its 900-second TTL and 2 MB cache limit; Fitbit retains schedule
mode. These are functional checks, not a claim that the earlier CPU concern was
fixed or that a load test passed. No paid upgrade was made.

Main's helper now requires main for deployment and secret changes, and restricts
the route to the approved hostname/zone. The separate Git-connected static Pages
build can still fail because `out/` is absent; it is not the production Worker
deployment pipeline. Subsequent Worker releases use the documented build/deploy
commands. Rollback traffic by removing only the recorded zone route; keep the
previous successful Pages deployment available. See [deployment](motion-cloudflare.md).

## Metric and presentation semantics

- Explicit RUNNING and TREADMILL sessions supply running distance; the owner
  confirmed treadmill classification should count as running. Daily total distance
  is never substituted. Millimeters become
  meters. Positive distance plus valid elapsed timestamps supports elapsed pace;
  active duration is optional. Elapsed pace includes pauses. Range pace is summed
  eligible elapsed time divided by summed eligible distance, not an average of paces.
- At least one real RUNNING session supplied the required fields. Recording
  reliability across sessions, treadmill distance calibration and exact device attribution
  remain unproven. Known distance is labelled incomplete for missing/provisional
  coverage or missing run distances. Null and measured zero stay distinct.
- Calendar counts distinct activity days separately from session counts. Same-day
  sessions stay distinct. Before November 21, 2026 is not tracked. Missing wearable
  observation is not inactivity; no strength log is not verified rest.
- Closed wearable days remain revisable. Existing synchronization runs six times
  daily with three-day reconciliation; older upstream corrections require deliberate
  refresh. The dashboard cannot discover corrections absent from the database.
- Sleep uses measured duration, never a fabricated score. Pending processing is
  retained. Existing ingestion suppresses overlapping/ambiguous totals. No sleep
  stages, recovery score, medical inference or intraday HR completeness claim.
- Strength PRs/top sets use database views, preserving exercise/equipment/load-basis
  groups, reps and revisions. No per-hand doubling, bar addition, mixed-machine
  comparison or e1RM. Warmup, unknown and bodyweight are excluded from
  current PR eligibility. Assistance is derived separately from logged sets and
  sessions: compare the least assistance per session and across all history within
  the same exercise/equipment/load-basis group. Lower is better; ties prefer more
  reps, then the earliest session. Zero assistance remains valid.
  Corrections can change both PR and earliest eligible log.
- EMA uses alpha 0.5, initialized from the first valid observation, revealed after
  three valid observations. Null emits a gap without updating EMA. Compute over
  discovered history before slicing visible ranges. Distance charts show per-run
  observations; there is no cumulative-mode dropdown. The pace headline is explicitly
  labelled as the average for the selected range.
- Chart selections support same-day sessions, pointer/touch, arrow/Home/End,
  Previous/Next buttons and accessible selected-observation details. Existing light/dark themes are reused.
  Visual/mobile/screen-reader acceptance remains pending available browser control.

## Verification and release boundaries

`npm test`, `npm run typecheck`, `npm run lint`, `npm run build` and
`npm run test:motion-http` cover synthetic contracts and localhost production HTTP.
HTTP checks establish anonymous page/history reads and protected invalidation.
`npm run test:motion-artifacts` compares public assets/prerendered output with
configured credentials in memory and prints status only.

Opt-in `npm run test:motion-live` and `npm run test:motion-live-http` use actual
restricted readers in memory, testing DTOs, anonymous full-history reads, cache
reuse, source-specific invalidation and independent outages. Never print response
bodies, measurements, credentials or driver exceptions. These establish local
application-to-database behavior, not deployed Cloudflare behavior.

Owner confirmation now authorizes public display of the named dashboard metrics.
The feature deployment publishes normalized dashboard metrics to anyone visiting.
Cloudflare processes requests, restricted Hyperdrive credentials and cached normalized
DTOs as described in [deployment](motion-cloudflare.md). Existing Google Health hosted-assessment uncertainty remains recorded;
this audience decision does not claim a provider-policy determination.

## Motion v5 alignment and treadmill correction

RUNNING and TREADMILL share the existing session-distance and elapsed-time rules.
Missing treadmill distance stays null and contributes no invented pace; unrelated
exercise types remain excluded. Wearable cache contract v3 prevents reuse of
RUNNING-only cached classifications. Strength caches and both backends are unchanged.

The page follows motion-v5.html spacing, running/strength/rest chart aspect ratios,
area fills, compact labels, calendar cell sizes and strength readout proportions.
Charts retain interactive inspection and observation controls without data-table disclosures.
Custom single-select menus reuse the template paper/sage/clay tokens for both the
closed control and open list, with keyboard navigation/typeahead/Escape support.
Comparison selectors appear when multiple actual groups require disambiguation.
Sleep duration and accurate coverage retain their verified semantics.

Use MOTION_VERIFY=1 with build/HTTP/artifact commands to verify in
.next-motion-verify without overwriting an active dev server's .next output.

## Latest display refinements

The consistency calendar is centred. Its labels contain only date and activity
(Strength, Running, Running and strength, No workout, Missing). The legend uses
five matching categories. Dates before device tracking without a known workout
are blank, preserving not-tracked semantics without adding a legend category.
Underlying coverage flags and calculations are retained.

The top Fitbit Air indicator uses the latest successful wearable observedAt as
Last refreshed, separate from database-read time. Its visible badge consistently reads Live, including while loading or showing cached
responses; this is a presentation label and does not change source freshness handling.
The former Google Health + strength log footer is removed. Running remains per-run;
the Pace headline identifies its distance-weighted selected-range average.

## Issue #9 frontend cleanup

Run detail times use America/Detroit with the timestamp's EST/EDT abbreviation.
The Pace calculation and above-chart pause explanation are unchanged; the duplicate
below-chart explanation is removed. Rest graph details omit closed/provisional status
phrases while retaining measurement availability and pending sleep processing.
The changing text below chart legends is visually hidden; selected-observation
descriptions remain available to screen readers, with the graph tooltip retained.
The Data freshness & coverage section and its Refresh view control are removed.
No cache policy, public access, source flags or metric calculations changed.

Graph captions omit tracked-date coverage counts. Distance is captioned Total
running distance; missing values and the existing calculation are unchanged.
Side-by-side running/rest panels use equal content widths and shared grid rows so
headings, captions, range controls and plots align, including when titles wrap.
Mobile panels retain a single-column layout.
