# Production deployment

The current application is a Next.js/OpenNext Cloudflare Worker with static
assets. It does not use a static `out/` export. The original `zubairatha` Pages
project is a legacy project, not the production deployment pipeline.

## Intended automatic deployment

Connect the production Worker to GitHub repository `zubairatha/portfolio`:

- Worker name: `zubairatha` (renamed in place from `portfolio-motion-feature`).
- Production branch: `main`.
- Root directory: `/`.
- Node version: 24, declared in `.node-version`.
- Build command: `npm run ci:cloudflare`.
- Deploy command: `npm run deploy:cloudflare`.
- Preview branch builds: disabled initially.

The build command runs tests, types, lint, a clean-source OpenNext build, a
minified dry-run, the configured credential scan and local synthetic workerd
checks. A failed check prevents the deployment command from running. Runtime
database credentials and the administrative token remain in their existing
Hyperdrive/Worker bindings; do not add them to build environment variables.

Workers Builds injects its branch for detached checkouts. The deployment helper
accepts only main for publishing and retains exact account, Worker, binding and
`zubairatha.com/*` zone-route guards.

The rename must preserve immutable Worker ID `5a37e27794db4575b76fe1bf0b2db464`,
its existing SQLite namespace `847cdb8e439d458abd57eea7a000396a`, secret and
Hyperdrive bindings. Creating a second Worker is not a rename.

After connection, verify a build triggered by a main push, its active deployed
version and public route/API checks. Only then disable the legacy Pages automatic
builds. Keep its DNS/custom-domain association while the production zone route
still depends on that proxied hostname; removing Pages is a separate DNS migration.

## Status

On December 3, 2026, the in-place rename preserved the immutable Worker ID, SQLite
namespace, existing runtime bindings and production route. Live hosted acceptance
passed after the rename. The complete `ci:cloudflare` command passed locally under
Node 24: all 29 tests, typecheck/lint, clean build, dry-run, credential scan and
synthetic Worker checks. A local Volta launcher initially selected Node 20; using
the actual Node 24/npm executables resolved that local launcher issue.

Workers Builds API reads are denied (Cloudflare code 10000) by the existing CLI
login, so build settings/status are inspected through the signed-in dashboard.
The owner submitted the prepared connection on December 3, 2026. Dashboard
settings now confirm `zubairatha/portfolio`, production branch `main`, the commands
above, builds enabled and deployment credential `zubairatha-main-builds`. Preview
builds were disabled in the submitted form. No build-time variables or runtime
secrets were added. A main push is needed to start the first connected build.
Automatic deployment is verified: pushing main commit `5cdb943` triggered
[Workers Build 57359952](https://dash.cloudflare.com/187539e0497672269e1876abf51631e2/workers/services/view/zubairatha/production/builds/57359952-8324-4bf7-af2d-0468d62d5331).
All validation/build stages and the deploy command succeeded in 2 minutes 32
seconds. It published version `c1b1cdd5-b4dd-42c6-a1d8-ecd9c8bc5c2f`, confirmed at
100% traffic by the deployment API. This was Git-triggered, not a manual deploy.
Post-deployment hosted acceptance passed portfolio routes/assets, both source
reads, complete history, cache reuse, independent protected invalidation,
anonymous invalidation rejection and invalid-range rejection. The current zone
route ID after the automatic deployment is `d5445402163a4bf182685a948c94c40d`;
its pattern remains exactly `zubairatha.com/*` and its Worker is `zubairatha`.

After that success, legacy Pages branch controls were saved with automatic
production deployments unchecked and preview branches set to None. The settings
page confirmed `Automatic deployments: Disabled`; reopening the controls confirmed
production unchecked and preview None persisted. The Pages project and its
existing DNS/custom-domain association remain as a fallback; they are not the
release pipeline. Historical failed Pages checks remain historical and are not
repaired by disabling future triggers.
