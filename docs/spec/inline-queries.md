# Inline queries

In every chat, users get the meal plans by typing the bot's username. Terms like "available days"
are defined in [SPEC.md](../SPEC.md#terms).

## Acceptance criteria

- **Given** there are available days, **when** a user sends an inline query in any chat, including
  groups and channels the bot is not a member of, **then** the results are the available days,
  titled with the day label.
- **Given** any query text, **when** the bot answers the inline query, **then** the text is
  ignored.
- **Given** the results, **when** the user chooses a day, **then** it sends the
  [meal plan message](meal-plan-message.md) for that day. Opening hours don't matter here.
- **Given** there are no available days, **when** a user sends an inline query, **then** the only
  result is `Zurzeit gibt es keine Speisepläne.`, and choosing it sends this text.
- **Given** any inline query, **when** the bot answers it, **then** the results are not cached
  (`cache_time: 0`), since labels like `(heute)` change.
