# Menu

In a private chat, the user chooses a day with `Menü`. Terms like "available days" are defined in
[SPEC.md](../SPEC.md#terms).

## Acceptance criteria

- **Given** there are available days, **when** the user sends `Menü`, **then** the bot sends
  `Wähle einen Tag.` with an inline keyboard with one button per available day, labelled with the
  day label.
- **Given** there are no available days, **when** the user sends `Menü`, **then** the bot sends
  `Zurzeit gibt es keine Speisepläne.` instead.
- **Given** the menu message, **when** the user chooses a day, **then** the bot sends the
  [meal plan message](meal-plan-message.md) for that day. Opening hours don't matter here.
- **Given** the user has chosen a day, **when** the bot has replied, **then** the menu message
  stays, so the user can choose again.
- **Given** a callback query, **when** the bot receives it, **then** it answers it
  (`answerCallbackQuery`), so Telegram stops showing a loading indicator on the button
  ([Bot API, CallbackQuery](https://core.telegram.org/bots/api#callbackquery)).
