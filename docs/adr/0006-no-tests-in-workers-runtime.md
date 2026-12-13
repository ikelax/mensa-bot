# 0006: No tests in the Workers runtime

## Decision

- Tests keep running in plain Vitest on Node ([ADR 0002](0002-typescript-tooling.md)), not in the
  Workers runtime (workerd) with `@cloudflare/vitest-pool-workers`.
- Tests replace KV with a small in-memory stand-in and call the `scheduled` handler with a fake
  controller.

## Why

Unlike the whoami-bot, this bot uses Workers-specific APIs (KV, Cron Triggers), which the
whoami-bot named as a reason to revisit running tests in workerd. Still, Node is enough:

- `@cloudflare/vitest-pool-workers` (0.23.0) still requires Vitest 4; the project uses Vitest 5,
  so Vitest would have to be downgraded.
- V8 coverage does not work in workerd; coverage would need Istanbul
  (`@vitest/coverage-istanbul`), another dependency.
- The bot uses only four KV methods (`get`, `put`, `delete`, `list`), so the stand-in stays small.
- The `scheduled` handler is a plain function.
- Whether the Worker bundles is already checked by `npm run deploy:dry-run`.

## What changes

- Nothing: tests already run on Node.

## Risks

- The real KV and Cron Triggers are not covered by automated tests; `wrangler dev` and a manual
  check after deploying cover them.

## Open questions

- Revisit if `@cloudflare/vitest-pool-workers` supports the project's Vitest version.
