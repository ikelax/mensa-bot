# 0005: Meal plans as rich messages

## Decision

- Meal plan messages are sent as rich messages, with the day label as heading 3 and the canteen
  names as heading 4.
- The messages are built from blocks (`InputRichBlock`), not from HTML or Markdown, so Mensaar's
  texts need no escaping. A paragraph's lines are separated by line breaks in its text.
- Telegram shows no blank line between blocks. So the counters and the link of a canteen are one
  paragraph, separated by blank lines in its text.
- If Telegram doesn't show rich messages properly, meal plan messages use classic formatting:
  headings become bold, underlined text, and canteen names are in capitals. The outcome is
  recorded in a new ADR.

## Why

- The day and the canteen names should stand out as headings. Classic formatting (MarkdownV2 or
  HTML) has bold, italic, underline and the like, but no headings or font sizes.
- Telegram's rich messages (`sendRichMessage`) support headings, also as inline query results
  (`InputRichMessageContent`); grammY 1.48 supports both.

## What changes

- The old bot sent meal plans with MarkdownV2; they are now rich messages.

## Risks

- The bot depends on a new part of the Bot API; clients may render rich messages differently.
- How Telegram shows the messages, e.g. whether line breaks inside a paragraph are kept, can only
  be checked by hand in Telegram.

## Open questions

- None.
