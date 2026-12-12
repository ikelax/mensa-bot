# AGENTS.md

Telegram bot that sends the meal plans of three canteens at Saarland University. TypeScript +
grammY, hosted on Cloudflare Workers. User-facing setup and usage live in [README.md](README.md);
bot behaviour in [docs/SPEC.md](docs/SPEC.md) and the feature specs in [docs/spec/](docs/spec/)
(the source of truth for what the bot does); how the code is built, with its functional core and
imperative shell, in [docs/DESIGN.md](docs/DESIGN.md); design decisions in
[docs/adr/](docs/adr/).

## Unclear requirements

If a spec, an ADR or a task is unclear or doesn't cover a case, ask before implementing
anything. Don't decide it yourself and don't invent special cases.

## Claims

Check claims, e.g. about a library, an API or a platform, against a source before relying on
them. When you tell the user about one, name the source and quote it.

## Stack

- Cloudflare Workers (module syntax), deployed and run locally with Wrangler
- Workers KV for the registered chats, Cron Triggers for the daily meal plans
  ([ADR 0003](docs/adr/0003-daily-meal-plans.md))
- Node.js 26 (current LTS) for tooling and the setup script, latest stable TypeScript (strict)
- Package manager: npm — never use yarn, pnpm or bun
- [grammY](https://grammy.dev) for the Telegram Bot API; webhooks via
  `webhookCallback(bot, "cloudflare-mod", { secretToken })` (no web framework)
- The Mensaar API is called with the global `fetch` (no HTTP client library)
- Mensaar's responses are validated with [zod](https://zod.dev), dates and times are handled with
  [date-fns](https://date-fns.org) and `@date-fns/tz` ([ADR 0008](docs/adr/0008-zod-and-date-fns.md))
- Vitest for unit and integration tests
- ESLint (typescript-eslint) for linting, Prettier for formatting

## Commands

<!-- TODO: keep in sync with package.json scripts -->

| Task                           | Command                                                        |
| ------------------------------ | -------------------------------------------------------------- |
| Run locally                    | `npm run dev` (`wrangler dev`)                                 |
| Deploy                         | `npm run deploy` (`wrangler deploy --secrets-file .prod.vars`) |
| Deploy dry run                 | `npm run deploy:dry-run` (`wrangler deploy --dry-run`)         |
| Telegram setup, test bot       | `npm run setup`                                                |
| Telegram setup, production bot | `npm run setup:prod`                                           |
| Type check                     | `npm run typecheck`                                            |
| Regenerate `Env` types         | `npm run types`                                                |
| Lint (fix)                     | `npm run lint` (`npm run lint:fix`)                            |
| Format (check)                 | `npm run format` (`npm run format:check`)                      |
| All tests                      | `npm test`                                                     |
| Single test file               | `npm test -- path/to/file.test.ts`                             |
| Coverage                       | `npm run test:coverage`                                        |
| Mutation testing               | `npm run test:mutation` (`stryker run`)                        |
| Mutation testing (all)         | `npm run test:mutation:force` (`stryker run --force`)          |
| Audit runtime dependencies     | `npm audit --omit=dev`                                         |

## Workflow

- One small task per branch and pull request: one feature, one PR. Split large changes into
  several PRs.
- Before implementing, show a short plan (what changes, which tests) and wait until it is
  approved.
- Change only what the task asks for: no unrelated refactorings, no new dependencies (see
  [Boundaries](#boundaries)).
- Never catch an error without handling it.

## Definition of done

1. `typecheck`, `lint`, `format:check`, `test:coverage` and `test:mutation` all pass,
   `npm audit --omit=dev` finds nothing, and `npm run deploy:dry-run` succeeds.
2. New or changed behaviour is covered by tests; bug fixes start with a failing test.
3. Coverage stays at 100% (Vitest threshold 100%).
4. Docs are updated (TSDoc, README, ADR — see [Documentation](#documentation)).

## TypeScript

- `strict: true` plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noImplicitReturns`,
  `noPropertyAccessFromIndexSignature`, `allowUnusedLabels: false`, `allowUnreachableCode: false`,
  `verbatimModuleSyntax`.
- No `any`. Use `unknown` and narrow. This applies to the Mensaar API's responses too.
- No non-null assertions (`!`) and no `@ts-ignore`. If unavoidable, use
  `@ts-expect-error` with a comment explaining why.
- Named exports only. Exception: the Worker entry's `export default { fetch, scheduled }`, which
  Workers requires.

## Linting and formatting

- ESLint uses typescript-eslint `strictTypeChecked` + `stylisticTypeChecked`;
  `eslint-config-prettier` disables formatting rules.
- Never disable a rule file-wide. Single-line `eslint-disable-next-line <rule>` only, with a reason.
- Don't hand-format; run Prettier.

## Keep it simple

The bot is small; keep the code small too.

- Few modules with clear jobs. Fixed are `src/index.ts` (Worker entry: `fetch` handler for the
  webhook, `scheduled` handler for the cron) and `scripts/setup.ts` (sets webhook, commands and
  descriptions). Don't split a module or add an abstraction until there is a real second use.

- No interfaces, ports or dependency-injection parameters just to make code testable, and no
  `now` or `today` parameters only for tests. Test through real seams instead (see
  [Testing](#testing)).
- Don't add tooling or dependencies for what a few lines of code or tests can do.
- Don't reinvent the wheel either: if there is a simply better way, such as an established
  library, propose it.

## grammY on Cloudflare Workers

- Use grammY's plain `Context`; no sessions, no custom context type. The menu keeps the chosen
  day in callback data (docs/spec/menu.md).
- Keep handlers thin: read input from `ctx` → reply.
- Never call `bot.start()` (no long polling on Workers). Webhook, commands and descriptions
  are set by `scripts/setup.ts`, never at request time.
- `bot.catch` does not apply with webhooks. All handlers sit behind one
  `bot.errorBoundary(handler)` that logs the error with `console.error` (visible in Workers logs).
- The `scheduled` handler sends with `bot.api`. It logs an error for one chat and continues with
  the next (docs/spec/daily-meal-plans.md).
- Create a new bot for each request, so it uses the current bindings. Keep `getMe`'s result per
  token for the isolate's lifetime (module-level cache), so `getMe` runs once per isolate and
  token and not on every update.
- Configuration and the KV namespace come from the Worker's `env` binding, typed by
  `wrangler types`. The production bot's values are in `.prod.vars`: `npm run deploy` uploads
  them as Worker secrets and `npm run setup:prod` sets the webhook with them. Locally, a separate
  test bot is used: its values are in `.dev.vars`.
  Never use `process.env` in Worker code; only `scripts/setup.ts` reads `process.env`.

## Mensaar API

- Meal plans: `https://mensaar.de/api/2/TFtD8CTykAXXwrW4WBU4/1/de/getMenu/<location>`; the
  locations are listed in SPEC.md. Fetch the three canteens in parallel.
- `openingHours` are marked as UTC but are German local time (SPEC.md, "Terms").

## Testing

- Unit tests sit next to the code as `*.test.ts`; integration tests go in `tests/integration/`.
- Tests run in plain Vitest (Node), no Workers runtime needed
  ([ADR 0006](docs/adr/0006-no-tests-in-workers-runtime.md)).
- Tests never call the real Telegram API. For bot tests:
  - construct the bot with a fixed `botInfo` (skips `getMe`),
  - intercept outgoing calls with an API transformer (`bot.api.config.use(...)`),
  - feed fake updates via `bot.handleUpdate(update)` and assert on recorded calls.
- Tests never call the real Mensaar API: stub the global `fetch` and answer with recorded
  responses from `tests/fixtures/`.
- KV is replaced by a small in-memory stand-in with the methods the bot uses (`get`, `put`,
  `delete`, `list`).
- Time-dependent behaviour (`(heute)`, `(morgen)`, opening hours, the 08:00 check) is tested with
  `vi.useFakeTimers()` and `vi.setSystemTime()`. Tests run in UTC (`TZ=UTC`), so the conversion
  to Europe/Berlin is really tested, including winter and summer time.
- Test the Worker entry by calling its `fetch` with a `Request` (with and without the correct
  secret token) and its `scheduled` with a fake controller.
- Prefer a few clear example cases over many; no property-based testing.
- Test behaviour, not implementation details. No snapshot tests for logic.
- Each acceptance criterion of the specs is covered by exactly one test.
- Never weaken, skip or mock away a test, and never hard-code a special case, to make tests pass.
  Fix the code instead.
- A surviving mutant marks code no test really checks: add or fix a test. Only for a mutant that
  no test can kill (an equivalent mutant), disable only its mutator with
  `// Stryker disable next-line <Mutator>: <reason>` (e.g. `StringLiteral`), not `all`, so the
  other mutants on that line are still tested.

## Documentation

- TSDoc on every exported function, type and constant: what it does and why, not how.
- README: setup, configuration (secrets and vars), running, deployment. Update it whenever
  commands or configuration change.
- Behaviour: `docs/SPEC.md` holds what all features share (canteens, terms, data, ignored input,
  errors); each feature has its own spec in `docs/spec/`. A feature spec is at most one page;
  split a longer one. Only `docs/SPEC.md`, the central document for the domain and the data, may
  be longer.
- Acceptance criteria are written as Given/When/Then.
- Architecture, dependency and tooling decisions are recorded as ADRs in
  `docs/adr/NNNN-short-title.md`, at most one page, with the sections Decision, Why, What changes,
  Risks and Open questions. ADRs before 0009 use Context, Decision and Consequences.
  Accepted ADRs are never edited; supersede them with a new one.
- Delete outdated docs instead of keeping them: they mislead future agents. ADRs are not deleted
  but superseded.
- An ADR counts as accepted once it is merged into `main`. Before that, it is only a proposal:
  not binding, and to be read with caution.
- Follow accepted ADRs. To change a decision, propose a new ADR.

## Boundaries

- Never commit secrets. `.dev.vars`, `.prod.vars` and `.env` are gitignored; document every
  variable in `.dev.vars.example` and `.prod.vars.example`.
- Ask before adding or removing dependencies or changing tsconfig, ESLint, Prettier, Vitest,
  Wrangler or CI config. Propose the change and, if accepted, add an ADR.
- Never lower the coverage or mutation score thresholds or disable lint rules to make checks pass.
  Fix the code instead.
