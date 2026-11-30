# Motion update-driven snapshot experiment

Local investigation on November 30, 2026 (America/Detroit), for
[issue #8](https://github.com/zubairatha/portfolio/issues/8).
Branch: `feature/motion-update-driven-snapshots`, based on current Motion commit
`476e7ab94418f4bf54e68ec43f7bfc95b8eb4a6d`, including the issue #9 cleanup.
Issue #8 remains open and its hosted acceptance criteria are not satisfied.

## Decision — deferred November 30, 2026

The owner decided to table backend notifications and snapshot integration for now.
Keep the current independent, request-driven source caches. Preserve these local
experiments as evidence for a future review, not an active implementation plan.

Reasons:

- With one history window per source and enough visits to refresh throughout the
  day, current TTLs imply approximately 1,728 primary source SELECTs/day, about
  1.7% of Hyperdrive's 100,000-statement daily Free allowance. Actual usage has
  not been measured; sparse traffic uses less, while concurrency, failures,
  additional history windows and cache-size rejection can increase usage.
- Notifications add source change tracking, reliable delivery, authentication,
  retries, batching and missed-event recovery across independent backends.
  Current local code has no universal notifier; strength has no application server
  through which every write passes. Those integrations are disproportionate to
  the demonstrated database-query pressure today.
- Thin Worker/DO snapshots still require visitor Worker/DO requests. Notification
  delivery is not a solution to the 100,000 daily Worker request allowance.
- The existing rendering CPU issue is separate. Prerendering the data-free shell
  can be investigated independently without integrating both backends. Local
  prerender feasibility is proven; hosted CPU compliance and navigation are not.
- Longer cache TTLs are a simpler future option if delayed updates are acceptable;
  no TTL change was made. Larger histories need attention to payload size,
  processing cost and existing row/window/cache caps, not just query counts.

Revisit if measured traffic/query load, history growth, refresh latency or a new
freshness requirement justifies the operational cost. No backend, hosted delivery,
cache duration, production domain or credential change follows from this decision.
The architecture recommendation and rollout gates below record the experiment's
candidate design, conditional on a future decision to resume.

## Candidate recommendation if resumed

If resumed, advance a **direct static shell plus private, independently prepared source snapshots
served by a small Worker/SQLite DO path** to the next local integration experiment.
Keep `no-store`, the approved normalized public projection, and the 24-hour serving
bound. Move source reads, normalization, full-history assembly and serialization
into a source-specific DO generation task; the visitor Worker should only dispatch
and stream already prepared bytes. Do not invoke Next, refresh a source, or repair
a missing snapshot from a visitor request. Do not select hosted delivery yet.

The shell is demonstrably prerenderable; the local storage/serving model works.
Neither fact proves that the eventual thin Worker stays below 10ms charged CPU.
Reliable update notification is the harder unsolved integration: the existing
backends provide no universal post-commit notifier or durable delivery outbox.
With current credentials confined to their approved locations, an entirely
event-driven reliable integration cannot simply be switched on.

Prefer this candidate over public static health JSON because it can deny disclosure
after 24 hours even if preparation, notifications or cleanup stop. Direct static
JSON is retained as a comparison, not selected as a fallback to deploy automatically.
It needs an explicitly approved exposure/removal policy and a reliable expiry
mechanism before it could preserve current semantics.

## Experimental plan and boundaries

1. Read current source contracts, history traversal, cache and deployment evidence;
   inspect both companion repositories read-only for notification coverage.
2. Build a temporary, secret-free Next source tree and change only its Motion page
   to `force-static`. Inspect build classification, HTML and RSC artifacts.
3. Exercise generation fencing, replacement, bootstrap/failure and date rollover
   using synthetic models; test a minimal Worker and SQLite DO under local workerd.
4. Compare repeated assembly/serialization with prepared responses and test direct
   static asset behavior. Record local CPU separately from existing hosted CPU.
5. Define notification reliability, source verification, retention, quotas and
   rollout gates before changing hosted delivery or backend integrations.

No application routes, frontend cleanup, deployed Worker, production Pages/domain,
reader grants, backend records/functions, ingestion or logging were changed.
Existing uncommitted runtime investigation files were preserved. No health data was
queried or persisted; all new fixtures are synthetic. No credentials were copied,
distributed or uploaded. The clean Cloudflare build/deploy helper is unchanged.

## Evidence and comparison

| Path | Evidence | Visitor work | Limit of conclusion |
| --- | --- | --- | --- |
| Current dynamic shell | Earlier attributed hosted samples: repeated 19–25ms CPU | Next initialization/rendering; browser then fetches history | Different deployment version from current #9 commit; incomplete tails, no proven cold state |
| Current history | Earlier attributed refreshes 16/27ms CPU | Next, independent range-cache reads/misses, normalization, history assembly, serialization | Small hosted sample, not Free-plan acceptance |
| Prerendered existing shell | Clean local Next 15.5.29 build reports `○ /motion`, 9.66kB route / 112kB first JS; HTML and RSC emitted | Static artifact can remove per-visit React SSR | OpenNext prerender cache still invokes Worker unless assets are deliberately routed directly |
| Thin Worker + prepared source DO | Local workerd: 50 identical reads, source independence, replacement, duplicate and superseded publication, HEAD/405/404 boundaries | One Worker dispatch and one DO fetch per source; body stored as JSON string | No hosted charged CPU, live Hyperdrive generation, browser hydration or throughput measurement |
| Direct static synthetic JSON | Local static router returns 200 even for a fixture with an expired `readAt` | Asset delivery without application source preparation | Static serving does not enforce read-age expiry; byte replacement/removal must be engineered |

Earlier hosted measurements are reproduced only for comparison; see
[the original route table and attribution limits](motion-runtime-investigation.md).
No new hosted probe, invalidation or deployment was performed.

One Node 20.19.5 process-CPU microbenchmark, 20 warmups / 200 operations per case:

| Synthetic runs | Source DTO UTF-8 bytes | Assembly + serialization CPU ms/op | Prepared Response construction CPU ms/op |
| --- | ---: | ---: | ---: |
| 10 | 2,048 | 0.0290 | 0.0215 |
| 1,000 | 201,938 | 0.3368 | 0.0169 |
| 10,000 | 2,028,938 | 2.1684 | Rejected by 1MB prototype cap |

These are aggregate `process.cpuUsage()` values (user + system), not elapsed
request latency or Cloudflare charged CPU. They omit database work, framework
initialization, DO storage/RPC, transport/body consumption and browser computation.
They have no confidence interval and are directional evidence of avoided repeated
processing, not an end-to-end speedup estimate. In-memory Response construction
still encodes/copies bytes. Large snapshots need measured size/streaming design.
No claim is made about current real history size.

The prototype conservatively keeps a 1,000,000-byte total envelope cap. Existing
range-cache values have a 1,000,000-character cap; a complete history can exceed it
while every individual range fits. SQLite's documented individual value/row bound
is 8MB. Keep fail-closed behavior now; measure before choosing chunked private
storage with an atomic manifest, bounded size increases, or another approved store.
Never truncate history to fit.

## Source update coverage: confirmed code and proposed solution

Read-only local evidence:

- Wearable `.github/workflows/health-sync.yml` dispatches the existing private job.
  `src/runner.ts:syncLatest` calls `persist` separately per day and continues after
  ordinary day failures; later authentication failures can abort after prior commits.
  Persistence acknowledgements distinguish persisted/unchanged content. A successful
  whole-job webhook alone misses committed work in a subsequently failed job.
  The scheduled pipeline is six daily runs with recent reconciliation, not a
  universal change feed for older corrections, deletions or manual writes.
- Strength's applied core migration defines transactional `log_session`,
  `correct_session` and exercise registration. Corrections replace sets and increment
  session revision; PRs are derived views. The documented writer is the Supabase
  plugin, without a shared application server where a callback can reliably run.
  There is no general session-deletion function in that migration and no outbox.
  A hypothetical approved admin deletion must still be covered by the design.
- Neither source has a repository notification path for every relevant table
  mutation. Local files establish these implementations, not an audit of all
  hosted triggers or external writers. No hosted schema metadata was queried here.

Recommended eventual mechanism: a minimal source-local durable outbox or dirty
revision updated transactionally on relevant table changes, followed by an
authenticated dispatcher with retry. This preserves ingestion/logging *business
behavior* and payloads but adds database side effects, schema and delivery
infrastructure. It requires separate review; it is not implemented or authorized
by this initial experiment. Include wearable day/workout/sleep and relevant
observation/status changes; include strength sessions, sets and catalog changes
that affect the public projection. Capture UPDATE and DELETE as well as INSERT.
Avoid relying on session `updated_at` or `max(revision)` for deletion detection.

The outbox should contain only source identity, opaque change ID and monotonic
revision; never row values, notes or raw health JSON. Supabase's standard database
webhooks cover insert/update/delete but send row records by default. Do not enable
those default payloads to this endpoint. A custom metadata-only path plus durable
ack/retry and reconciliation is needed; asynchronous HTTP alone is not proof of
guaranteed delivery. See [Supabase database webhooks](https://supabase.com/docs/guides/database/webhooks).

If schema/notification changes remain disallowed, bounded scheduled full source
verification through the existing readers can recover missed changes independently
of visitors. This is a polling compromise, not proof of backend-update delivery.
It can coexist with best-effort post-commit hints, but requires approval for a new
scheduled task and an explicit convergence interval.

## Notification and generation protocol to implement next

- Authenticate before accepting an event. Use a source-scoped, bounded-body HTTPS
  notification with opaque ID and revision, no health payload. HMAC over method,
  path, source, ID, timestamp and body hash, short replay window and constant-time
  verification is the proposed design. It needs source-specific secrets in new
  approved locations. Do not reuse the admin invalidation bearer in backends or
  put any credential in URLs. Authentication, key rotation and request CPU are
  future work; the prototype has no public notification route.
- Acknowledge acceptance only after durable dirty state and wakeup are committed.
  A 202 means scheduled, not published. Producer retries the same event ID with
  jitter/backoff on timeout/5xx and has an operator-visible dead-letter state.
  The outbox remains pending until acknowledged. Periodic reconciliation compares
  source revision, or performs a full read if there is no authoritative revision.
- Coalesce a short burst (candidate: 2 seconds, maximum 10 seconds of delay) per
  source. Maintain durable desired/published generation, attempt token and purge
  epoch. Run at most one source generation at a time; a new event during a read
  marks dirty and schedules another read. Rate limits bound authenticated floods.
  Incomplete/slow runs get a deadline, bounded retries and a later reconciliation;
  they never block visitor serving or renew freshness on failure.
- Each attempt obtains a ticket before reading. Publish only if epoch, desired
  generation and latest attempt still match, validation passes and ticket is
  unused. Validate and serialize first; replace the complete stored envelope in
  one durable operation. Never clear last-good before replacement. A delayed old
  notification can request a redundant **new full read**, never install its own old
  payload. Epoch rotation on purge fences all in-flight attempts.
- The model deduplicates the latest 256 IDs, deliberately bounded. An evicted
  duplicate causes redundant preparation, not rollback. The production outbox and
  coordinator need an explicit retention/revision policy; this array is not an
  unbounded exactly-once guarantee.
- Generate inside the DO to use its larger CPU allowance, not in the 10ms front
  Worker. Keep database awaits outside `blockConcurrencyWhile`; use that section
  only for short state transitions. The synthetic adapter accepts prepared data
  internally, never calls a database and does not implement a generation alarm.
  A production alarm must combine dirty work, retry, reconciliation and expiry:
  only one alarm is available per object, with at-least-once delivery and limited
  automatic retry. Persist the earliest due task and explicitly reschedule after
  terminal failure. Never rely exclusively on the platform's six retry attempts.

## Correctness, timestamps and retention

Bootstrap is an administrative/scheduled generation, never the first visitor.
Until a source has a validated complete snapshot, its endpoint returns 503 and
the browser treats it as unavailable; the other source can still render. A failed
generation/validation/publication leaves the last successful envelope unchanged.
If publication acknowledgment is lost, recovery reads generation state before
starting/retrying work. A storage exception is not a successful publication.

`readAt` remains the oldest successful window read used in the snapshot. Store
separate generation start/completion, `publishedAt` and successful verification
time where meaningful. Verification only advances after re-reading the complete
source; event delivery, serving or reserializing cached data does not advance it.
Unchanged data may acquire a new successful-read time only after a real successful
verification; its device observation times remain unchanged. Wearable `observedAt`
and `cutoffAt` retain their current meaning. Neither publication nor workout dates
are device-sync timestamps; strength still lacks a projected source-change watermark.

Keep wearable 300s / strength 60s thresholds for fresh/stale classification. Without
periodic verification an unchanged source will become stale even if all events
were delivered. Do not call event silence proof of freshness. A daily reconciliation
cannot retain continuously fresh 60s strength status. The owner must choose between
that polling cost and mostly stale-but-usable data; no TTL extension is implied.

Serve nothing older than 24 hours after the original successful read; check age on
every DO read even if expiry alarms fail. Existing storage retention is lazy, not a
guaranteed physical 24-hour deletion. The prototype also only enforces serving age.
Production should overwrite one current snapshot and alarm-delete over-age data
while retaining only non-health coordination metadata. Retiring a candidate requires
explicit purge/fencing; deployment rollback must not resurrect retired snapshots.
Cloudflare SQLite recovery/history can retain prior versions: current-entry removal
is not proof of erasure from provider recovery storage. Review this before rollout.
No public immutable snapshot URLs, CDN cache or browser persistent store is proposed.
Public visitors can retain responses; `no-store` cannot revoke an acquired copy.

Continue using complete history with stable IDs and existing collection/window/
deadline limits. Rebuild and replace the whole source so corrections/deletions alter
PRs, earliest eligible baseline and EMA inputs without append-only ghosts. Reuse
current strength comparison groups and PR views. No partial history may masquerade
as complete. Existing traversal is not a cross-window database transaction: for a
stronger guarantee, evaluate one bounded read-only repeatable-read transaction per
source or an authoritative before/after revision check, retrying mismatches. This
needs real driver/Hyperdrive testing and cannot be inferred from a DO CAS alone.
The two independent databases never become a shared transaction.

At Detroit midnight, and on browser focus/visibility return, recompute `today`,
history range/calendar and Week/Month/All from current civil time plus stored data.
Keep original timestamps and null/coverage semantics; no source event is needed to
advance the visible date. Current frontend reassembles with `storedHistory.range`,
so merely changing the endpoint would freeze the date boundary. A local test
proves existing pure functions can rebuild across midnight and DST; the production
frontend integration remains unchanged. The future adapter must use independent
fetches, preserve one source on the other's failure, and age out already-loaded
data at 24h rather than only checking at initial load.

## Routing, direct static alternative and quotas

The intended static artifact must contain only the data-free shell and its public
JS/CSS. The isolated build verified noindex, initial Live label and loading state,
plus an RSC file. That does not verify Next Link prefetch/RSC requests, hydration,
theme behavior, back/forward navigation, deep-link slash handling or mobile access.
Test actual app navigation and full reloads before routing changes. A narrowly
scoped hard navigation into Motion is a candidate if exporting its RSC route
cleanly proves unreliable; do not silently return HTML to a flight request.
Serve unmatched APIs as errors, not an SPA HTML fallback. Existing non-Motion routes
must keep their behavior. A lazily imported Next fallback must be tested against
bundle/module startup attribution; a static import could defeat the bypass.

Local synthetic asset routing verified `/motion/` 200, `/motion` 307 and explicit
`no-store`/`noindex` headers. Explicit `_headers` are required on direct assets;
Next headers do not automatically transfer. Worker responses set their own headers.
The snapshot prototype supports exact wearable/strength JSON routes, GET/HEAD,
405 for writes, no wildcard CORS and no public diagnostics/admin route.

Cloudflare documentation checked November 30, 2026:

- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
  and [pricing](https://developers.cloudflare.com/workers/platform/pricing/):
  Free 100,000 requests/day and 10ms CPU/invocation; direct static assets are free
  and unlimited. A thin Worker request remains metered.
- [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
  and [limits](https://developers.cloudflare.com/durable-objects/platform/limits/):
  SQLite available on Free; 100,000 requests/day, 13,000 GB-s/day, 5 million rows
  read/day, 100,000 written/day, 5GB account storage; 30s default CPU/request.
  Storage KV calls also count SQLite rows. Duration is a separate wall-duration
  meter, not a substitute for Worker charged CPU.
- [Hyperdrive pricing](https://developers.cloudflare.com/hyperdrive/platform/pricing/):
  100,000 statements/day on Free, including non-SELECT statements. Existing origin
  TLS verification and restricted readers remain required.
- [Asset binding/routing](https://developers.cloudflare.com/workers/static-assets/binding/),
  [headers](https://developers.cloudflare.com/workers/static-assets/headers/),
  [HTML handling](https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/),
  [DO storage](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)
  and [alarms](https://developers.cloudflare.com/durable-objects/api/alarms/)
  support the proposed routing, private replacement and retry primitives.

Let V be visits/day that fetch both sources; Gs successful source generations/day,
As failed attempts, Ws history windows, Rs scheduled reconciliations. Approximate
incremental thin Worker reads = 2V, DO reads = 2V, plus notifications/alarm/control
requests and other account traffic. Main source SELECTs ≈ sum((Gs + As + Rs) × Ws),
plus actual driver/transaction/control statements. Reconciliation every 60s strength
and 300s wearable implies 1,440 + 288 generations/day, even with no visitors. At one
window each this is 1,728 SELECTs/day before overhead/events; at 32 windows each it
is 55,296 before overhead/retries. Single-flight/debounce reduces bursts, not this
baseline. Six wearable sync batches/day alone would need about six generations
plus recovery, but could not continuously verify a 300s freshness classification.

An illustrative 1,000 visits/day adds 2,000 Worker + 2,000 DO read requests; source
reads on visits are zero by design. At 10,000 visits that becomes 20,000 each.
At 50,000 visits two-source DO/Worker reads alone reach the 100,000 daily limit.
These are arithmetic scenarios, not traffic forecasts or remaining quota evidence.
For DO duration, total active seconds × 0.128GB estimates GB-s; slow source I/O
counts duration even though it is not CPU. Actual concurrent lifecycle, rows per
operation, payload size, account-wide usage and source-query counts remain unmeasured.

Direct static snapshots would avoid the thin read path, but Workers Assets are
versioned with a Worker manifest: [direct uploads](https://developers.cloudflare.com/workers/static-assets/direct-upload/)
attach the asset manifest to a version, not mutable independent object replacement.
A dedicated snapshot asset Worker could reuse code/assets without rebuilding the
entire portfolio, but needs deployment credentials, serialized publication and a
policy for historical version URLs/removal. It is a poor initial fit for health
JSON with a strict server-side expiry gate.
[R2](https://developers.cloudflare.com/r2/pricing/) offers mutable objects and a
free allowance, but is a separate product/billing and access decision; its
[public delivery](https://developers.cloudflare.com/r2/buckets/public-buckets/)
adds domain/cache/removal issues and `r2.dev` is for non-production use. It is not
provisioned or assumed acceptable under the no-billing-change constraint.

## Repeat locally and rollout gates

No repository dependency or lockfile change. A temporary npm-provided Node 24.11.1
runtime was used for local workerd; the installed Node 20 is below the documented
Cloudflare tooling requirement. Failed startup attempts on both runtimes are not
successful experiments.
The actual adapter startup failure was the temporary module outside Miniflare's
default module root; declaring `modulesRoot` fixed it. The original synthetic
Cloudflare smoke check also passed with existing local artifacts and no databases.

```sh
node --import tsx --test experiments/motion-snapshots/model.test.ts
node --import tsx experiments/motion-snapshots/measure.ts
node experiments/motion-snapshots/verify-workerd.mjs # Node >=22.12, localhost sockets
node experiments/motion-snapshots/verify-shell.mjs
npm test
npm run typecheck
npm run lint
git diff --check
```

The shell helper copies source/dependencies into a temporary directory, excludes
local env/private files, uses an allowlisted child environment and deletes the
temporary build. It leaves the running `.next`, `.next-motion-verify`, `.open-next`
and deployment helper untouched. Workerd tests use only synthetic data and private
temporary files; no Wrangler credentials, live bindings or deployment calls.

Validation: 8 experimental model tests, 17 existing synthetic tests, typecheck,
lint, isolated production shell build, local workerd checks and whitespace checks.
The protocol is a model, not a production queue: production DTO allowlisting,
HMAC, alarm durability/recovery, DB generation, publication-write-fault injection,
DO eviction/restart, browser navigation and charged CPU still need implementation
and verification. Structured-clone model restart is not a real DO eviction test.

Incremental plan:

1. Local: implement strict source-specific DTO validation, generator orchestration,
   durable wakeup/retry/reconciliation and expiry; synthetic concurrency/fault tests
   including crash between dirty state and alarm, failed storage commit and restart.
2. Local: package actual prerendered shell plus a thin dispatch entry, adapt browser
   independent-source loading and date rollover, test app navigation/headers and
   representative history sizes. Preserve the clean artifact helper and prevent
   experimental source from being reachable through deployment configuration.
3. Separate reviewed backend decision: choose metadata-only transactional outbox
   delivery versus scheduled reconciliation compromise; identify all writers and
   approved credential locations. Review schema effects, recovery/removal policy,
   cadence and usage budget before migrations, secrets or backend publication.
4. Separate hosted approval: deploy an isolated synthetic-only candidate with
   private state, then capture route-attributed charged CPU for first-observed,
   repeated read, generation, oversized and failure scenarios. Record full tail
   coverage, version, status and source query counts. Establish cold state only
   with platform evidence. A local CPU average is not the release gate.
5. After explicit data-storage/routing approval and successful measurements, bootstrap
   each source, verify correction/deletion propagation and outage/24h behavior, then
   switch only the existing feature route. Keep rollback code and purge procedure;
   any fallback to request-driven reads would explicitly give up the issue's
   no-visitor-database-work objective. No automatic main/Pages/domain cutover.

The recommendation is a concrete next candidate supported by local evidence, not
proof that issue #8 is complete or an authorization to change hosted delivery.
