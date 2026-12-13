# SPEC.md

Behaviour of the bot. Together with the feature specs in [spec/](spec/), this file is the source
of truth for what the bot does. It holds what all features share: the canteens, the terms, the
stored data, ignored input and errors. The bot speaks German: every text it sends is German.

## Features

Each feature has its own spec of at most one page, with its acceptance criteria as
Given/When/Then.

| Spec                                           | Covers                                                    |
| ---------------------------------------------- | --------------------------------------------------------- |
| [Meal plan message](spec/meal-plan-message.md) | The message with the meal plans of all canteens on a day  |
| [Private chat](spec/private-chat.md)           | Keyboard, `Aktuell`, other messages, `/start` and `/help` |
| [Menu](spec/menu.md)                           | `Menü` and choosing a day                                 |
| [Daily meal plans](spec/daily-meal-plans.md)   | `/register`, `/unregister` and the meal plans at 08:00    |
| [Inline queries](spec/inline-queries.md)       | Meal plans in every chat                                  |
| [Setup](spec/setup.md)                         | Webhook, setup script and descriptions                    |

## Canteens

| Name in the bot   | Mensaar location | Link                                  |
| ----------------- | ---------------- | ------------------------------------- |
| `Mensa/Mensacafe` | `sb`             | https://mensaar.de/#/menu/sb          |
| `Cafe Barista`    | `b4r1sta`        | https://mensaar.de/#/menu/b4r1sta     |
| `Mensagarten`     | `mensagarten`    | https://mensaar.de/#/menu/mensagarten |

The meal plans come from the Mensaar API (`getMenu/<location>`).

## Terms

- Dates and times are in Europe/Berlin.
- A canteen is **closed on a day** if the API has no meal plan for it on that day.
- A canteen has **closed for today** once the latest end of its counters' opening hours
  (`openingHours.end`) has passed. The API marks these times as UTC, but they are German local
  time.
- The **available days** are today and the later days on which at least one canteen has a meal
  plan, in ascending order.
- The **current day** is today if at least one canteen has a meal plan today and has not closed
  for today, otherwise the next available day after today.
- A **day label** looks like `Mo, 07.12.`; for today and tomorrow ` (heute)` or ` (morgen)` is
  appended.

## Data

- Registered chats are stored in Workers KV, one key per chat ID with an empty value.

## Ignored input

- **Given** an update from a group, a supergroup or a channel, **when** the bot receives it,
  **then** it does nothing. There, only [inline queries](spec/inline-queries.md) are supported.

## Errors

The Mensaar API **can't be reached** if the request fails or times out, or the response is not a
valid meal plan.

- **Given** the Mensaar API can't be reached, **when** the bot fetches the meal plans, **then** the
  error is logged.
- **Given** the Mensaar API can't be reached, **when** the bot answers in the private chat,
  **then** it sends `Mensaar ist zurzeit nicht erreichbar. Versuch es später noch einmal.` instead
  of the meal plan message.
- **Given** the Mensaar API can't be reached, **when** the bot answers an inline query, **then**
  this text is the only result, and choosing it sends this text.
- **Given** the Mensaar API can't be reached, **when** the daily meal plans are due, **then**
  nothing is sent.
- **Given** handling an update fails for another reason, **when** the error occurs, **then** it is
  logged and the bot does not reply. The update is not retried.
