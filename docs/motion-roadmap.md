# Motion execution plan and evidence

Updated November 29, 2026 (America/Detroit).

## Current approved audience

The owner explicitly confirmed that anyone visiting `/motion/` should see the real
workout/wearable dashboard without login. This supersedes the original handoff's
private-dashboard restriction and the subsequently implemented owner-session model.
Public reads are now intentional. Server credentials and administrative cache
invalidation remain protected. Deployment, hosting resources, paid features,
companion publication and merges still require their separate approvals.

## Local implementation

- Four prototype-derived sections: Consistency, Running, Strength and Rest.
- Anonymous `/motion/`, GET `/api/motion` and GET `/api/motion/history/`.
- Browser login/session code and its JWT dependency removed. Standard dev workflow;
  no owner cookie, sign-in/out button or session expiry.
- Restricted server-only readers; independent 300s/60s source caches; explicit SQL
  projections; normalized DTOs; sanitized errors and independent unavailable states.
- Public reads remain no-store while hosted cache design is pending. The browser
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
`feature/motion-phase-5-data-access-design`; current work is local and unpushed.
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

## Cloudflare direction and Phase 7 gates

Exact existing Pages/Workers project, domain/preview routes, build integration,
plan/usage and rollback deployment are unverified. The browser host is unavailable;
plugin discovery found no Cloudflare integration. The existing health dispatcher
is not the portfolio runtime and must remain unchanged.

Evaluate Workers/OpenNext for the existing Next.js build after actual account
inspection. [Cloudflare's Next.js guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/)
currently recommends Vinext (beta); [OpenNext](https://opennext.js.org/cloudflare)
still documents existing Next.js Node/App Router support. npm metadata confirmed
OpenNext 1.20.19 accepts Next >=15.5.29 <16 or >=16.4.5 and Wrangler ^4.148.0.
Peer ranges do not prove adapter/workerd/driver/TLS compatibility. No adapter is
installed. The legacy vercel.json is not the hosting plan; keep Cloudflare.

Public viewing does not need Cloudflare Access. Earlier Access/Cache API interaction
research is no longer an authentication design requirement. Persistent source
cache behavior still needs deliberate configuration; local unstable_cache does
not prove Workers behavior. R2 remains a candidate, not a configured resource.
Do not silently adopt OpenNext's default R2/DO-queue/D1 infrastructure or Hyperdrive.

Ordered hosted work:

1. Inspect the existing account/project read-only and ensure branch pushes cannot
   unintentionally auto-deploy the server branch.
2. Run an isolated local adapter/workerd spike with synthetic data: bundle/CPU/
   memory, server-only imports, request-safe SQL sockets, TLS CA/hostname verification,
   source-cache TTL, stale behavior and invalidation. Do not weaken TLS.
3. Present final resources/recipients/retention and costs for approved protected
   staging. Reconcile privacy disclosures for public recipients and actual
   processing/cache providers. Google hosted-assessment uncertainty stays unresolved.
4. Configure only approved staging resources/secrets. Verify anonymous GET access,
   bearer-protected invalidation, alternate domains, no credential/raw-record leaks,
   cache expiry/purge/concurrent races, independent source outages and limits.
5. Observe ordinary workout/correction and existing wearable-sync propagation.
   Never invent real workouts solely for tests. Verify provisional/closed revisions
   and historical refresh limitations.
6. Complete hosted calculation/responsive/accessibility/public-portfolio regressions.
   Prepare rollback of code/domain routes, credential revocation and separate cache
   purge. Obtain production deployment approval before release.
7. Deploy only the approved artifact and verify the actual route and data behavior.

Target $0 additional recurring cost, subject to measured runtime/account-wide use.
[Workers Free](https://developers.cloudflare.com/workers/platform/pricing/) allows
100,000 daily requests and 10ms CPU per invocation; Paid starts at $5/month. Public
traffic makes actual usage/bounds important. [R2 Standard](https://developers.cloudflare.com/r2/pricing/)
has free allowances but activation/overages and account controls remain unverified.
No paid upgrade, new schedule or always-on backend is authorized.
