# Daily meal plans

Chats register with `/register` to get the meal plans every weekday at 08:00. Registered chats are
stored as described in [SPEC.md](../SPEC.md#data).

## Schedule

Two Cron Triggers run from Monday to Friday: at 06:00 UTC for summer time and at 07:00 UTC for
winter time, 08:00 in Germany each. On Saturday and Sunday, no trigger runs, so nothing is sent,
even if a canteen has a meal plan.

## Acceptance criteria

### `/register` and `/unregister`

- **Given** the chat is not registered, **when** the user sends `/register`, **then** the chat is
  registered and the bot replies
  `Du bist angemeldet. Ab jetzt schicke ich dir an Wochentagen um 8 Uhr die Speisepläne.`
- **Given** the chat is registered, **when** the user sends `/register`, **then** the bot replies
  `Du bist schon angemeldet.`
- **Given** the chat is registered, **when** the user sends `/unregister`, **then** the chat is
  unregistered and the bot replies `Du bist abgemeldet. Ich schicke dir keine Speisepläne mehr.`
- **Given** the chat is not registered, **when** the user sends `/unregister`, **then** the bot
  replies `Du bist nicht angemeldet.`

### Sending

- **Given** registered chats, **when** it is 08:00 on Monday to Friday, **then** the bot sends
  every registered chat the [meal plan message](meal-plan-message.md) for today. Opening hours
  don't matter here.
- **Given** all three canteens are closed today, **when** it is 08:00 on Monday to Friday,
  **then** the bot sends nothing.
- **Given** Germany does not have the time a Cron Trigger is for (summer or winter time),
  **when** that trigger fires, **then** it sends nothing, so exactly one of the two triggers
  sends.
- **Given** a chat is no longer reachable (the user blocked the bot or deleted their account),
  **when** Telegram refuses the message, **then** the chat is unregistered.
- **Given** sending to one chat fails for another reason, **when** the error occurs, **then** it
  is logged and the bot continues with the next chat.
