# 0008: zod and date-fns

## Decision

- Mensaar's responses are validated with [zod](https://zod.dev) 4: the regular `zod`, not
  `zod/mini`, since its chained API reads more easily. The schemas in `src/core.ts`
  describe the part of a response the bot uses and turn it into meal plans: dates and times from
  timestamps, `???` for missing prices and default opening hours (spec/meal-plan-message.md).
- The types of the parsed data are inferred from the schemas (`z.output<typeof DayPlan>`), not
  written by hand.
- Dates and times in Europe/Berlin (today, tomorrow, opening hours and the 08:00 check) use
  [date-fns](https://date-fns.org) 4 with `@date-fns/tz`: `format` with
  `{ in: tz("Europe/Berlin") }` for the time in Germany, `addDays`, and the German locale for day
  labels like `Mo, 07.12.`.
- Temporal is not used: on Workers it isn't officially available. Cloudflare's incident report of
  2026-08-03 calls the global `Temporal` object there "not intended to be available".

## Why

- Mensaar's responses are untrusted JSON. Checking them with hand-written helper functions
  (`object`, `array`, `string`, …) was hard to read, and the types of the parsed data had to be
  written separately. With zod, the shape of the API is in one place, and an invalid response is
  logged with a line per wrong field (`z.prettifyError`).
- Considered were zod, Valibot, ArkType and TypeBox. ArkType was tried first, but on Workers its
  schemas must be precompiled with `@ark/aot`, which needs a build step of its own, since Workers
  don't allow generating code at runtime (`new Function`). zod needs no build step: where
  `new Function` isn't allowed, it validates without generating code. It detects Workers itself
  (`allowsEval` in `zod/v4/core/util.js` checks whether `navigator.userAgent` contains
  `Cloudflare`).
- Dates and times by hand with `Intl.DateTimeFormat` and `Date` needed workarounds: a cast on the
  result of `formatToParts`, adding days via `toISOString` and removing the dot from German
  weekday abbreviations (`Mo.`).

## What changes

- zod schemas replace the hand-written helper functions, and date-fns replaces the workarounds.
- New dependencies: `zod`, `date-fns` and `@date-fns/tz`.

## Risks

- The Worker gets larger: zod a little, date-fns about 15 KiB (gzip).

## Open questions

- None.
