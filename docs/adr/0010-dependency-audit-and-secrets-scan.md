# 0010: Dependency audit and secrets scan in CI

## Decision

- The `checks` job runs `npm audit --omit=dev` right after installing the dependencies. It fails
  if a dependency the Worker ships has a known vulnerability.
- A new workflow, `secrets.yml`, runs [gitleaks](https://github.com/gitleaks/gitleaks-action) as
  in the action's usage example: on every push and pull request, on manual runs and once a day.
  It fails if it finds a secret. It keeps the action's defaults, so it comments on pull requests
  with findings if the workflow's token is allowed to.

## Why

- Vulnerable dependencies and committed secrets should be found before a change is merged, not
  by reading the diff.
- `--omit=dev`: only the runtime dependencies end up in the Worker. The dev dependencies run only
  locally and in CI; they already have vulnerabilities without a fix (in Stryker's dependencies),
  which would block every change.

## What changes

- CI gets an audit step (CI: ADR 0007), and the new workflow `secrets.yml` scans for secrets.
- AGENTS.md: `npm audit --omit=dev` is part of the definition of done.

## Risks

- Vulnerabilities in dev dependencies are not reported.
- A new advisory for a runtime dependency makes CI fail even without a change in this repository.
- gitleaks needs no license for repositories of a personal account; under an organization, it
  would need `GITLEAKS_LICENSE`.

## Open questions

- None.
