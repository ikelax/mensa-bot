# Private chat

What the bot does in a private chat, except for the [menu](menu.md) and the
[daily meal plans](daily-meal-plans.md). Terms like "current day" are defined in
[SPEC.md](../SPEC.md#terms).

## Commands

| Command       | Effect                                                            |
| ------------- | ----------------------------------------------------------------- |
| `/start`      | Greet the user and explain the buttons                            |
| `/help`       | Show usage help                                                   |
| `/register`   | Register the chat for the [daily meal plans](daily-meal-plans.md) |
| `/unregister` | Unregister the chat                                               |

The commands are registered with Telegram in the [setup](setup.md).

## Acceptance criteria

### Keyboard

- **Given** a private chat, **when** the bot replies with anything but the menu message,
  **then** the reply carries a persistent reply keyboard with the buttons `Aktuell` and `Menü` in
  one row.

### Aktuell

- **Given** there is a current day, **when** the user sends `Aktuell`, **then** the bot sends the
  [meal plan message](meal-plan-message.md) for the current day.
- **Given** the current day is today and a canteen has closed for today, **when** the user sends
  `Aktuell`, **then** that canteen is only mentioned in bold: `<name> hat bereits geschlossen`.
- **Given** there is no current day, **when** the user sends `Aktuell`, **then** the bot sends
  `Zurzeit gibt es keine Speisepläne.`

### Other messages

- **Given** a private chat, **when** the user sends any other message (text, sticker, an unknown
  command, …), **then** the bot does the same as for `Aktuell`.

### `/start` and `/help`

- **Given** a private chat, **when** the user sends `/start`, **then** the bot sends:

  ```
  Hallo! Schick mir eine beliebige Nachricht und ich schicke dir die aktuellen Speisepläne von Mensaar.

  Mit den Buttons unten bekommst du die aktuellen Speisepläne oder wählst im Menü einen Tag. /help zeigt mehr.
  ```

  `Mensaar` is a link to https://mensaar.de.

- **Given** a private chat, **when** the user sends `/help`, **then** the bot sends:

  ```
  So benutzt du mich:
  • Aktuell oder eine beliebige Nachricht: Ich schicke dir die aktuellen Speisepläne.
  • Menü: Du wählst einen Tag.
  • /register: Ich schicke dir an Wochentagen um 8 Uhr die Speisepläne. /unregister beendet das.
  • In jedem Chat: Tipp @[Name des Bots] und wähle einen Tag.
  ```

  `[Name des Bots]` is the bot's username from its info (`BOT_INFO`, the result of `getMe`).
