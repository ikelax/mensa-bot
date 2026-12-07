# 0004: One message per day for all canteens

## Context

The bot covers three canteens (Mensa/Mensacafe, Cafe Barista, Mensagarten). Also considered were
a button and a message per canteen, and a nested menu (first the day, then the canteen). With a
reply keyboard, a nested menu needs state, since Telegram only sends the button's text. In
groups, a reply keyboard would be shown to every member.

## Decision

- Every answer with meal plans is one message with all three canteens on one day; closed canteens
  are only mentioned (SPEC.md, "Meal plan message").
- The private chat has a reply keyboard with `Heute` and `Menü`. `Menü` lists the available days
  in an inline keyboard; the day is in the callback data, so the bot keeps no state.
- In groups and channels, only inline queries are supported. They work without adding the bot to
  the chat, and an inline result is exactly one message anyway.

## Consequences

- Simple navigation and no state to store.
- A message is longer (about 1,000 characters per day in December 2026), but well within
  Telegram's limits.
- There is no way to get the meal plan of a single canteen.
- Groups can't register for the daily meal plans.
