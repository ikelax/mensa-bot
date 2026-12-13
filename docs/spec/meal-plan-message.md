# Meal plan message

Every answer with meal plans is one message with the meal plans of all three canteens on one day.
Terms like "closed on a day" are defined in [SPEC.md](../SPEC.md#terms).

## Layout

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

Meals and counters are separated by a blank line.

## Acceptance criteria

In every criterion, **when** is: the bot sends the meal plan message for a day.

- **Given** any day, **then** the canteens are in the order of the
  [canteen table](../SPEC.md#canteens).
- **Given** a canteen is closed on the day, **then** it is only mentioned in bold:
  `<name> ist geschlossen`.
- **Given** the day is today and a canteen has closed for today, **then** it is only mentioned in
  bold: `<name> hat bereits geschlossen`. This does not apply in the [menu](menu.md) and the
  [daily meal plans](daily-meal-plans.md).
- **Given** all three canteens are closed on the day, **then** the bot sends
  `Zurzeit gibt es keine Speisepläne.` instead.
- **Given** `Mensa/Mensacafe` has a meal plan, **then** it shows its counters as headings.
- **Given** `Cafe Barista` or `Mensagarten` has a meal plan, **then** it shows no counter headings
  (in the API, they have only one counter for lunch and one for dinner); instead, its meals are
  grouped under `Mittagessen` and `Abendessen`. A counter with opening hours starting before 15:00
  counts as `Mittagessen`, otherwise as `Abendessen`.
- **Given** a group of `Cafe Barista` or `Mensagarten` has no meals, **then** it is left out.
- **Given** Mensaar sends no opening hours for a counter (it should always send them), **then**
  the counter counts as open from 11:30 to 18:00. At `Mensa/Mensacafe`, ` (ohne Öffnungszeiten)`
  is appended to its heading; at `Cafe Barista` and `Mensagarten`, its meals are grouped under
  `Mahlzeit (ohne Öffnungszeiten)`, after `Mittagessen` and `Abendessen`.
- **Given** a counter with the ID `info`, **then** it is left out.
- **Given** a meal, **then** its price is the student price (`prices.s`), or `???` if it is
  missing.
- **Given** a meal named `Salatbuffet`, **then** it is shown without components.
- **Given** any day, **then** the message is sent as a rich message (`sendRichMessage`) with real
  headings; inline query results send it as a rich message too.
