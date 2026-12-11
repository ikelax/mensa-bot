# 0009: Mutation testing with StrykerJS

## Decision

- [StrykerJS](https://stryker-mutator.io/docs/stryker-js/introduction/) changes the code in
  `src/` (without the tests) in small ways, the mutants, and runs the Vitest tests against each.
  The TypeScript checker drops mutants that don't compile. `npm run test:mutation` runs it; the
  configuration is in `stryker.config.json`, the report in `reports/mutation/`.
- Thresholds: high 80, low 60, break 50. A new CI job, `mutation`, fails if the mutation score
  is below 50.
- Incremental mode: locally, only changed code and tests are tested again
  (`reports/stryker-incremental.json`, gitignored).
- Dependabot updates the Stryker packages in one pull request.

## Why

Coverage only shows that code runs during the tests, not that a test checks what it does. A
mutant that no test kills marks such a place.

## What changes

- New dev dependencies: `@stryker-mutator/core`, `@stryker-mutator/vitest-runner`,
  `@stryker-mutator/typescript-checker`.
- `reports/` and `.stryker-tmp/` are gitignored and ignored by ESLint.
- CI gets a new job, `mutation` (CI: ADR 0007).
- The definition of done in AGENTS.md includes `test:mutation`.

## Risks

- It is slow: every mutant runs the tests that cover it. A full run of the 421 mutants took about
  12 minutes with 2 processes.
- Incremental mode reused old results here after tests had changed. After changing tests, run
  `npx stryker run --force` to test all mutants again.
- Mutants that no test can kill (equivalent mutants) have to be disabled by hand, only their
  mutator: `// Stryker disable next-line <Mutator>: <reason>`. `all` would also hide the other
  mutants on that line.
- In CI, there is no incremental file, so every run tests all mutants.
- `npm audit` reports moderate vulnerabilities in Stryker's dependencies. They only affect the dev
  dependencies; see ADR 0010.

## Open questions

- None.
