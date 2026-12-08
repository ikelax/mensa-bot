# SPEC.md

Behaviour of the bot. This file is the source of truth for what the bot does. The bot speaks
German: every text it sends is German (see [Texts](#texts)).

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

## Meal plan message

Every answer with meal plans is one message with the meal plans of all three canteens on one day:

```
Mo, 07.12. (heute)                            ← heading 3: day label

Mensa/Mensacafe                               ← heading 4: canteen
Menü 1 - Aufgang B                            ← counter: displayName - description, bold, underlined
Chili sin carne für 3,10€                     ← meal: name and student price
Nachos                                        ← one line per component
Karottensalat

Menü 2 - Aufgang A
…

Speiseplan                                    ← link to the canteen's Mensaar page

Cafe Barista
Mittagessen                                   ← bold, underlined
„rein pflanzlich“ Rote Linsensuppe für 3,30€
Körnerbrötchen

Abendessen
Mac&Cheese für 4,10€
Röstzwiebeln

Speiseplan

Mensagarten ist geschlossen                   ← bold
```

- The canteens are in the order of the [table](#canteens).
- A canteen that is closed on the day is only mentioned in bold: `<name> ist geschlossen`.
- If all three canteens are closed on the day, the bot sends `Zurzeit gibt es keine Speisepläne.`
  instead.
- `Mensa/Mensacafe` shows its counters as headings, as the current bot does.
- `Cafe Barista` and `Mensagarten` work the same way: they have no real counters, only one for
  lunch and one for dinner in the API. So they show no counter headings; instead, their meals are
  grouped under `Mittagessen` and `Abendessen`, and a group without meals is left out. A counter
  whose opening hours start before 15:00 counts as `Mittagessen`, otherwise as `Abendessen`.
- Mensaar should always send opening hours. If it sends none for a counter, the counter counts as
  open from 11:30 to 18:00, and ` (ohne Öffnungszeiten)` is appended to its heading
  (the counter heading, or `Mittagessen` or `Abendessen`).
- The counter with the ID `info` is left out.
- The price is the student price (`prices.s`), or `???` if it is missing.
- Meals named `Salatbuffet` are shown without components.
- Meals and counters are separated by a blank line.

### Formatting

- Meal plan messages are sent as rich messages (`sendRichMessage`) with real headings.
- Inline query results send them as rich messages too.

## Private chat

### Keyboard

The private chat has a persistent reply keyboard with the buttons `Heute` and `Menü` in one row.
Every reply carries it, except the menu message, which carries the inline keyboard with the days.

### Heute

The bot sends the meal plan message for the current day. If the current day is today, a canteen
that has closed for today is only mentioned in bold: `<name> hat bereits geschlossen`. If there
is no current day, the bot sends `Zurzeit gibt es keine Speisepläne.`

### Menü

1. `Menü`: the bot sends `Wähle einen Tag.` with an inline keyboard with one button per available
   day, labelled with the day label. If there are no available days, it sends
   `Zurzeit gibt es keine Speisepläne.` instead.
2. A day: the bot sends the meal plan message for that day. Opening hours don't matter here.

The menu message stays, so the user can choose again. Every callback query is answered.

### Commands

| Command       | Effect                                                          |
| ------------- | --------------------------------------------------------------- |
| `/start`      | Greet the user and explain the buttons                          |
| `/help`       | Show usage help                                                 |
| `/register`   | Register the chat for the [daily meal plans](#daily-meal-plans) |
| `/unregister` | Unregister the chat                                             |

The commands are registered with Telegram (`setMyCommands`) for private chats. This happens in
the setup step (see [Setup](#setup)).

### Other messages

Any other message (text, sticker, an unknown command, …): the same as [`Heute`](#heute).

## Daily meal plans

- On Monday to Friday at 08:00, the bot sends every registered chat the meal plan message for
  today. Opening hours don't matter here. If all three canteens are closed today, it sends
  nothing.
- If Telegram refuses a message because the chat is no longer reachable (the user blocked the
  bot or deleted their account), the chat is unregistered.
- If sending to one chat fails for another reason, the error is logged and the bot continues
  with the next chat.

## Inline queries

- Inline queries work in every chat, including groups and channels the bot is not a member of.
  The query text is ignored.
- The results are the available days, titled with the day label. Choosing a result sends the
  meal plan message for that day. Opening hours don't matter here.
- If there are no available days, the only result is `Zurzeit gibt es keine Speisepläne.`;
  choosing it sends this text.
- Results are not cached (`cache_time: 0`), since labels like `(heute)` change.

## Ignored input

- Updates from groups, supergroups and channels: the bot does nothing. There, only inline
  queries are supported.

## Errors

- If the Mensaar API can't be reached (the request fails or times out, or the response is not a
  valid meal plan), the error is always logged. In addition, the bot sends
  `Mensaar ist zurzeit nicht erreichbar. Versuch es später noch einmal.` instead of the meal plan
  message; in an inline query, this text is the only result, and choosing it sends this text. For the daily meal plans, nothing is sent.
- If handling an update fails for another reason, the error is logged and the bot does not reply.
  The update is not retried.

## Texts

### `/start`

```
Hallo! Schick mir eine beliebige Nachricht und ich schicke dir die aktuellen Speisepläne von Mensaar.

Mit den Buttons unten bekommst du die aktuellen Speisepläne oder wählst im Menü einen Tag. /help zeigt mehr.
```

`Mensaar` is a link to https://mensaar.de.

### `/help`

```
So benutzt du mich:
• Heute oder eine beliebige Nachricht: Ich schicke dir die aktuellen Speisepläne.
• Menü: Du wählst einen Tag.
• /register: Ich schicke dir an Wochentagen um 8 Uhr die Speisepläne. /unregister beendet das.
• In jedem Chat: Tipp @[Name des Bots] und wähle einen Tag.
```

`[Name des Bots]` is the bot's username, which the bot gets from `getMe`.

### `/register` and `/unregister`

| Case                                   | Reply                                                                                   |
| -------------------------------------- | --------------------------------------------------------------------------------------- |
| `/register`, chat was not registered   | `Du bist angemeldet. Ab jetzt schicke ich dir an Wochentagen um 8 Uhr die Speisepläne.` |
| `/register`, chat was registered       | `Du bist schon angemeldet.`                                                             |
| `/unregister`, chat was registered     | `Du bist abgemeldet. Ich schicke dir keine Speisepläne mehr.`                           |
| `/unregister`, chat was not registered | `Du bist nicht angemeldet.`                                                             |

### Descriptions

- Description (`setMyDescription`, shown in an empty chat): `Ich schicke dir die Speisepläne der Mensa/Mensacafe, des Cafe Barista und des Mensagartens an der Universität des Saarlandes.`
- Short description (`setMyShortDescription`, shown on the bot's profile): `Speisepläne der Mensen an der Universität des Saarlandes`

## Setup

- The bot runs on Cloudflare Workers and receives updates via a webhook.
- Requests without the correct secret token (`X-Telegram-Bot-Api-Secret-Token`) are rejected
  with `401`.
- Registered chats are stored in Workers KV, one key per chat ID with an empty value.
- Two Cron Triggers run from Monday to Friday: at 06:00 UTC for summer time and at 07:00 UTC for
  winter time, 08:00 in Germany each. A trigger only sends the daily meal plans if Germany has its
  time, so exactly one of them sends.
- After deploying, a setup script runs once and sets:
  - the webhook (`setWebhook`),
  - the commands (`setMyCommands`),
  - the description shown in an empty chat (`setMyDescription`),
  - the short description shown on the bot's profile (`setMyShortDescription`).
- Inline mode is enabled once by hand with @BotFather (`/setinline`).
