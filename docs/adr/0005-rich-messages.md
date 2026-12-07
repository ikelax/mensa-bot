# 0005: Meal plans as rich messages

## Context

The day and the canteen names should stand out as headings. Classic formatting (MarkdownV2 or
HTML) has bold, italic, underline and the like, but no headings or font sizes. Telegram's rich
messages (`sendRichMessage`) support headings. It is not yet known whether rich messages work in
inline query results and whether grammY supports them.

## Decision

- Meal plan messages are sent as rich messages, with the day label as heading 1 and the canteen
  names as heading 2.
- The first implementation step checks inline query results and grammY's support. If grammY
  lacks the method, the bot calls the Bot API method directly.
- If rich messages don't work, meal plan messages use classic formatting: headings become bold,
  underlined text, and canteen names are in capitals. The outcome is recorded in a new ADR.

## Consequences

- Clearer messages if rich messages work.
- The bot depends on a new part of the Bot API; clients may render rich messages differently.
