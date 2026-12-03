# Motion execution plan and evidence

Updated November 29, 2026 (America/Detroit).

## Current approved audience

December 2, 2026 update: the owner explicitly approved merging the Motion feature
to main and deploying it to `zubairatha.com`, accepting the reported Free-plan CPU
findings. That rollout is complete through the existing Worker and the exact apex
zone route. This supersedes the historical main/domain restrictions below, without
authorizing a paid upgrade. See [production evidence](motion.md#production-rollout--december-2-2026)
and [deployment/rollback](motion-cloudflare.md).

The owner explicitly confirmed that anyone visiting `/motion/` should see the real
workout/wearable dashboard without login. This supersedes the original handoff's
private-dashboard restriction and the subsequently implemented owner-session model.
Public reads are now intentional. Server credentials and administrative cache
invalidation remain protected. The owner approved the public feature deployment and both restricted-reader
Hyperdrive connections. Paid upgrades, companion publication, merges and main-domain
production changes remain outside this approval.

## Local implementation

- Four prototype-derived sections: Consistency, Running, Strength and Rest.
- Anonymous `/motion/`, GET `/api/motion` and GET `/api/motion/history/`.
- Browser login/session code and its JWT dependency removed. Standard dev workflow;
  no owner cookie, sign-in/out button or session expiry.
- Restricted server-only readers; independent 300s/60s source caches; explicit SQL
  projections; normalized DTOs; sanitized errors and independent unavailable states.
- Public reads remain no-store; private source caches persist in Durable Objects. The browser
  can refresh its view; only a bearer-authenticated administrator invalidates caches.
- Full-history discovery with existing grants, <=366-day windows, stable merges
  and explicit overflow/deadline limits. All-time baseline and EMA seed gaps closed.
- EMA alpha 0.5 over full history before filtering; same-day sessions inspectable;
  equipment and load-basis comparisons isolated; known zero and missing distinct.
- Sleep duration replaces unsupported sleep score. Strength update timestamps stay
  explicitly unavailable rather than expanding reader grants or inventing freshness.
- Chart controls/tables, independent ranges, themes and responsive styles implemented.
  Native Chrome computer use now works. Desktop layout, centred calendar and
  compact date/activity labels were visually checked. Full mobile/screen-reader
  acceptance remains separate.

Exact API, limits, metric semantics and commands are in [Motion](motion.md).

## Phase 5 evidence and source synchronization

Portfolio continues from published `e27c5b1` on
`feature/motion-phase-5-data-access-design`; dashboard commit `3e4217f` has been pushed to that feature branch.
Backend companion commits are health `11d66f8` and strength `aaf6746`, both on local
`feature/motion-portfolio-reader`. Applied reader migrations are health
`20261129233205` and strength `20261129233209`. Reader scripts were verified
byte-identical to the companion migrations. Never recreate roles/replay migrations.
No reader grant, migration, ingestion/logging code, source records or credentials
changed during frontend work. Historical workout counts are not assumed current.

Companion documentation was reconciled during the prior approved implementation:
health coverage/progress and strength plan/schema/migration checkpoint. Those
edits are local and uncommitted. Further public-audience/recipient disclosures must
match actual hosting before release; historical local-only approvals are not a
claim that hosted public processing is already configured or policy-cleared.

## Remaining metric limitations

Running field availability was verified for at least one RUNNING session, not all
recordings or treadmill distance calibration. RUNNING and TREADMILL are included
as runs following the owner's explicit classification correction. Daily distance is never running distance. Sleep
score, recovery score, stage charts and medical inference are unsupported.
Wearable tracking starts November 21, 2026; earlier dates are not tracked. Closed
days remain revisable; corrections outside the three-day overlap need deliberate
ingestion refresh. No strength log is not verified rest. Strength PRs exclude
warmups/unknown/bodyweight/assistance and never mix equipment or load bases.

## Phase 6 local acceptance

1. Verify public dashboard/API access without a token or session in a production
   localhost build; verify anonymous users cannot invalidate caches.
2. Run synthetic calculation/history/isolation tests, typecheck, lint and build.
3. Verify live anonymous reads, source outages, cache reuse and protected source
   invalidation with status-only output; scan public artifacts for credentials.
4. Complete desktop/mobile, light/dark, keyboard/touch and screen-reader review when
   browser control is available. No simulated data in the production dashboard.

Earlier private-session tests are historical and removed with that implementation.
Current verification and precise remaining gaps are tracked in ignored
MOTION_PROGRESS.md without credentials or measurements.

## Cloudflare feature deployment

Account inspection confirmed the current portfolio is Pages project `zubairatha`,
production branch `main`, static build output `/out`. That build cannot serve Motion.
A separate `portfolio-motion-feature` Worker uses OpenNext, static portfolio assets,
two independent Hyperdrive connections and private SQLite Durable Object source caches.
No production Pages setting, main branch, custom domain, ingestion job or database
schema is changed. Both Hyperdrive credential transfers were explicitly approved.

The direct Workers PostgreSQL transport spike failed its TLS socket upgrade. The
hosted path delegates source TLS to Hyperdrive with the pinned public Supabase CA
and `verify-full`; query caching is disabled. Local Next.js retains verified direct
TLS. No insecure origin connection fallback exists.

See [deployment and rollback](motion-cloudflare.md) for exact resources, retention,
commands and verification. Remaining broader acceptance: mobile/screen-reader review,
ordinary workout/correction and wearable-sync propagation over time, and the existing
unresolved Google hosted-assessment question. Do not invent workouts for testing.
Companion branches remain unpushed; never replay already-applied reader migrations.
