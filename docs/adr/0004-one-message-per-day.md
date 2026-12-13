# 0004: One message per day for all canteens

## Decision

- Every answer with meal plans is one message with all three canteens on one day; closed canteens
  are only mentioned (spec/meal-plan-message.md).
- The private chat has a reply keyboard with `Aktuell` and `Menü`. `Menü` lists the available days
  in an inline keyboard; the day is in the callback data, so the bot keeps no state.
- In groups and channels, only inline queries are supported. They work without adding the bot to
  the chat, and an inline result is exactly one message anyway.

## Why

- Simple navigation and no state to store.
- Also considered were a button and a message per canteen, and a nested menu (first the day, then
  the canteen). With a reply keyboard, a nested menu needs state, since Telegram only sends the
  button's text.
- In groups, a reply keyboard would be shown to every member.

## What changes

- The old bot only covered `Mensa/Mensacafe` (`sb`); every meal plan message now has all three
  canteens.
- The reply keyboard replaces the old bot's commands for days (`/days`, `/tomorrow`, …).

## Risks

- A message is longer (about 1,000 characters per day in December 2026), but well within
  Telegram's limits.
- There is no way to get the meal plan of a single canteen.
- Groups can't register for the daily meal plans.

## Open questions

- None.
