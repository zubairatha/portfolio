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
Automatic deployment and legacy-build shutdown await verification. The original
Pages project is retained at this checkpoint.
