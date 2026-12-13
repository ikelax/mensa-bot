# DESIGN.md

How the bot is built. What it does is in [SPEC.md](SPEC.md) and [spec/](spec/), the decisions
behind it in [adr/](adr/).

## Functional core, imperative shell

The code is split in two:

- The **functional core** decides what the bot sends. It consists of pure functions: everything
  they need, including the current time, comes in as arguments, and they return data. They don't
  fetch, send, store, log or read the clock, so tests call them directly, without fakes.
- The **imperative shell** does everything else: it receives updates and Cron Triggers, reads the
  clock, fetches from Mensaar, reads and writes KV, sends to Telegram and logs. It makes no
  decisions of its own: it gets the inputs, passes them to the core and carries out what the core
  returns.

`src/core.ts` is the functional core; every other module belongs to the shell.

## Functional core

At its heart are two functions:

1. **Which meal plans** (`dayStates`): the state of each canteen on a day, that is its meal plan,
   closed on the day or closed for today.
2. **The message** (`mealPlanMessage`): the meal plan message for a day, built from the three
   states.

| Function                               | Gets                                                                                              | Returns                                                                        | Spec                                                   |
| -------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------ |
| `parseDays(response)`                  | a response of Mensaar's `getMenu`                                                                 | the meal plans of a canteen, or what is invalid                                | SPEC.md (Canteens), meal-plan-message                  |
| `dayStates(plans, date, now?)`         | the meal plans, a day and, except in the menu and the daily meal plans, the current date and time | per canteen: `open` with its meal plan, `closed` or `closedForToday`           | SPEC.md (Terms)                                        |
| `allClosed(states)`                    | the states of the canteens on a day                                                               | whether all canteens are closed on that day                                    | meal-plan-message                                      |
| `currentDay(plans, now)`               | the meal plans and the current time                                                               | the current day with its states, or nothing                                    | SPEC.md (Terms), private-chat (Aktuell)                |
| `availableDays(plans, now)`            | the meal plans and the current time                                                               | the available days with their day labels                                       | SPEC.md (Terms), menu, inline-queries                  |
| `mealPlanMessage(date, today, states)` | the day, today and the states of the canteens                                                     | the meal plan message as rich message blocks                                   | meal-plan-message                                      |
| `sendsDailyMealPlans(cron, time)`      | a Cron Trigger and the time it fired                                                              | whether the trigger is the one for the time Germany has, summer or winter time | daily-meal-plans                                       |
| texts                                  |                                                                                                   | the bot's texts                                                                | private-chat, menu, daily-meal-plans, SPEC.md (Errors) |

The cases that deviate from the normal one all live in the core:

- `parseDays`: the `info` counter, missing prices and missing opening hours.
- `dayStates` and `currentDay`: "hat bereits geschlossen" and the next day after closing time.
- `mealPlanMessage`: lunch and dinner, `(ohne Öffnungszeiten)` and the Salatbuffet.

## Imperative shell

| Module           | Does                                                                                                             |
| ---------------- | ---------------------------------------------------------------------------------------------------------------- |
| `src/index.ts`   | Worker entry: passes webhook requests to a new bot and Cron Triggers to `src/daily.ts`; bot info from `BOT_INFO` |
| `src/mensaar.ts` | fetches `getMenu` for the three canteens with a timeout, passes the responses to `parseDays`, logs errors        |
| `src/bot.ts`     | grammY handlers: reads the update and the clock, fetches, calls the core, replies                                |
| `src/daily.ts`   | Cron Triggers: asks the core whether to send, fetches, sends to each registered chat, unregisters on `403`       |

| Entry point                  | Shell                                 | Core                                                                                      |
| ---------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------- |
| `Aktuell`, any other message | fetch, reply                          | `currentDay`, then `mealPlanMessage`                                                      |
| `Menü`                       | fetch, reply with the inline keyboard | `availableDays`                                                                           |
| a day in the menu            | fetch, reply                          | `dayStates` without the current time and `allClosed`, then `mealPlanMessage`              |
| inline query                 | fetch, answer                         | `availableDays`, then `dayStates` and `mealPlanMessage` for each day                      |
| Cron Trigger                 | fetch, list KV, send, delete on `403` | `sendsDailyMealPlans`, then `dayStates` for today and `allClosed`, then `mealPlanMessage` |
| `/register`, `/unregister`   | read and write KV, reply              | the texts                                                                                 |

## Tests

- The core is tested with plain unit tests: inputs in, data out, no fakes.
- The shell is tested in integration tests with the fakes described in AGENTS.md (Telegram API
  transformer, stubbed `fetch`, KV in memory).

## State machines

### A canteen on a day

```mermaid
stateDiagram-v2
    direction LR
    state "open" as open
    state "closed on the day" as closed
    state "closed for today" as closedForToday
    [*] --> open: Mensaar has a meal plan for the day
    [*] --> closed: Mensaar has no meal plan for the day
    open --> closedForToday: not in the menu or the daily meal plans, the day is today and the latest end of the opening hours has passed
    open --> [*]: the meal plan in the message
    closed --> [*]: „‹name› ist geschlossen“
    closedForToday --> [*]: „‹name› hat bereits geschlossen“
```

### Answering in the private chat and to inline queries

```mermaid
stateDiagram-v2
    state "fetching the meal plans" as fetching
    state "Mensaar not reachable" as unreachable
    state "choosing the day" as choosing
    state "no meal plans" as none
    state "list of days" as days
    state "meal plan message" as message
    [*] --> fetching: Aktuell, any other message, Menü, a day in the menu, inline query
    fetching --> unreachable: request fails, times out or is invalid
    unreachable --> [*]: „Mensaar ist zurzeit nicht erreichbar …“, logged
    fetching --> choosing: meal plans
    choosing --> none: no day with a meal plan
    none --> [*]: „Zurzeit gibt es keine Speisepläne.“
    choosing --> days: Menü, inline query
    days --> [*]: days as buttons or as inline results
    choosing --> message: Aktuell and any other message (current day), a day in the menu (chosen day)
    message --> [*]: sent with the reply keyboard
```

### Daily meal plans

```mermaid
stateDiagram-v2
    state "trigger fired" as triggered
    state "fetching the meal plans" as fetching
    state "sending" as sending
    [*] --> triggered: Cron Trigger, Monday to Friday at 6 and 7 am UTC
    triggered --> [*]: not the trigger for the time Germany has
    triggered --> fetching: the trigger for the time Germany has
    fetching --> [*]: Mensaar not reachable (logged) or all canteens closed today
    fetching --> sending: meal plan message for today
    sending --> sending: sent, next registered chat
    sending --> sending: 403, chat unregistered
    sending --> sending: other error, logged
    sending --> [*]: all registered chats done
```

### Registration of a chat

```mermaid
stateDiagram-v2
    direction LR
    state "not registered" as unregistered
    state "registered" as registered
    [*] --> unregistered
    unregistered --> registered: /register
    registered --> registered: /register, „Du bist schon angemeldet.“
    registered --> unregistered: /unregister, or 403 when sending the daily meal plans
    unregistered --> unregistered: /unregister, „Du bist nicht angemeldet.“
```
