# 0003: Daily meal plans with Workers KV and Cron Triggers

## Context

Chats can register to get the meal plans from Monday to Friday at 08:00 German time (SPEC.md,
"Daily meal plans"). This needs storage for the registered chats and a schedule. Cloudflare
offers KV (key-value) and D1 (SQL) for storage. Cron Triggers run in UTC, but 08:00 in Germany is
07:00 UTC in winter and 06:00 UTC in summer.

## Decision

- Registered chats are stored in Workers KV, one key per chat ID with an empty value. D1 would
  need a schema and migrations for what is only a set of IDs.
- Two Cron Triggers run from Monday to Friday, `0 6 * * MON-FRI` for summer time and
  `0 7 * * MON-FRI` for winter time. The `scheduled` handler tells them apart by
  `controller.cron` and only sends if Germany has the trigger's time, so exactly one of them
  sends.
- The handler fetches the meal plans once, lists all keys and sends to the chats one after
  another.
- If Telegram answers `403` (bot blocked, account deleted), the chat's key is deleted.

## Consequences

- KV is eventually consistent: a registration can take up to about a minute to be visible
  everywhere. That doesn't matter here.
- KV lists at most 1,000 keys per call, so the handler pages through the list.
- One of the two runs does nothing each day.
- Many registered chats would hit Telegram's rate limits and the Workers limits per run; revisit
  if the bot gets that many users.
