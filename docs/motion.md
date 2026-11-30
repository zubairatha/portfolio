# Motion dashboard and data access

## Audience and current status

The owner explicitly confirmed that anyone visiting `/motion/` should be able to
view the real activity dashboard without logging in. This supersedes the earlier
owner-only plan. `/motion/`, `GET /api/motion` and `GET /api/motion/history/` are public
reads of normalized running, strength, sleep-duration, resting-HR and HRV data.
There is no browser login, owner cookie, session bridge or Access requirement.

The owner approved a public feature-branch Cloudflare deployment and explicitly
approved storing both restricted reader credentials in Cloudflare Hyperdrive.
The existing main-branch Pages production deployment and domain remain unchanged. See [the current roadmap](motion-roadmap.md). Both databases, ingestion and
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

Local Next.js `unstable_cache` caches normalized successful reads independently:
wearable 300 seconds, strength 60 seconds. Keys include source/contract version,
range and a hash of configuration plus MOTION_CACHE_VERSION. Exceptions escape
cached functions, preserving last-good entries. Revalidation is request-driven and
may serve a previous result while refreshing. No new scheduled task is created.

Status derives from the original successful `readAt`; stale values never receive a
new successful timestamp. Values over 24 hours old are hidden. Cold source failures
are unavailable. Invalidation affects only the selected source, never ingestion.
A cache-version bump isolates old entries but does not physically purge them.
Local `.next/cache` stays ignored and mode 0700. On Workers, independent private
SQLite Durable Objects cache normalized source DTOs with the same TTLs and original
read timestamps. Details and retention limits are in [deployment](motion-cloudflare.md).

`readAt` is database-read freshness. Wearable days separately retain `observedAt`,
nullable `cutoffAt`, provisional/closed state and availability. Neither timestamp
is a device-sync watermark. Strength last-update timestamps are not projected or
inferred from workout dates; the UI states that limitation explicitly.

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
  comparison or e1RM. Warmup, unknown, bodyweight and assistance are excluded from
  current PR eligibility. Corrections can change both PR and earliest eligible log.
- Change is the absolute all-time best minus first eligible top-set load in the
  same comparison group. It is independent of selected chart range. No invented
  percentage or division by a zero baseline.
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
