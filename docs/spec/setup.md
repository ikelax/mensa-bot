# Setup

The bot runs on Cloudflare Workers and receives updates via a webhook.

## Acceptance criteria

- **Given** a request without the correct secret token (`X-Telegram-Bot-Api-Secret-Token`),
  **when** it reaches the Worker, **then** it is rejected with `401`. Exception: if the bot
  cannot be initialized on a cold start (`getMe` fails), such a request fails with an error
  instead. It is not handled in either case.

## Setup script

After deploying, a setup script runs once and sets:

- the webhook (`setWebhook`),
- the [commands](private-chat.md#commands) (`setMyCommands`) for private chats,
- the description shown in an empty chat (`setMyDescription`),
- the short description shown on the bot's profile (`setMyShortDescription`).

Inline mode is enabled once by hand with @BotFather (`/setinline`).

## Descriptions

- Description: `Ich schicke dir die Speisepläne der Mensa/Mensacafe, des Cafe Barista und des Mensagartens an der Universität des Saarlandes.`
- Short description: `Speisepläne der Mensen an der Universität des Saarlandes`
