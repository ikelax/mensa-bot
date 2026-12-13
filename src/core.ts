// The functional core (DESIGN.md): pure functions that decide what the bot sends. Everything they
// need, including the current time, comes in as arguments. They don't fetch, send, store, log or
// read the clock.
import { tz, tzOffset } from "@date-fns/tz";
import { addDays, format, parseISO } from "date-fns";
import { de } from "date-fns/locale";
import type { InputRichMessageWithoutUpload, RichText } from "grammy/types";
import * as z from "zod";

/** A canteen the bot shows (SPEC.md, "Canteens"), in the order of the meal plan message. */
export interface Canteen {
  /** Location in the Mensaar API */
  id: string;
  /** Name in the bot */
  name: string;
  /**
   * Whether the canteen's counters are real counters, shown as headings. Otherwise, there is
   * one counter for lunch and one for dinner.
   */
  hasCounters: boolean;
}

/** The canteens in the order of the meal plan message. */
export const CANTEENS: readonly Canteen[] = [
  { id: "sb", name: "Mensa/Mensacafe", hasCounters: true },
  { id: "b4r1sta", name: "Cafe Barista", hasCounters: false },
  { id: "mensagarten", name: "Mensagarten", hasCounters: false },
];

/** Opening hours of a counter for which Mensaar sends none (docs/spec/meal-plan-message.md). */
const DEFAULT_OPENING_HOURS = { start: "11:30", end: "18:00" };

/**
 * A timestamp of Mensaar like `2026-12-07T00:00:00.000Z`. zod checks that the day and the time
 * exist, so the 32nd of December or 24:30 are not a meal plan.
 */
const Timestamp = z.iso.datetime();

/** The date of a timestamp, like `2026-12-07`. */
const DateOfTimestamp = Timestamp.transform((timestamp) =>
  timestamp.slice(0, 10),
);

/**
 * The time of a timestamp, like `14:15`. Mensaar marks opening hours as UTC, but they are German
 * local time.
 */
const TimeOfTimestamp = Timestamp.transform((timestamp) =>
  timestamp.slice(11, 16),
);

/** A meal with its student price (`???` if Mensaar sends none) and its components. */
const Meal = z
  .object({
    name: z.string(),
    prices: z.object({ s: z.string().optional() }).optional(),
    components: z.array(z.object({ name: z.string() })),
  })
  .transform(({ name, prices, components }) => ({
    name,
    price: prices?.s ?? "???",
    components: components.map((component) => component.name),
  }));

/**
 * A counter. Without opening hours from Mensaar, it has {@link DEFAULT_OPENING_HOURS} and
 * `hasOpeningHours` is false.
 */
const Counter = z
  .object({
    id: z.string(),
    displayName: z.string(),
    description: z.string(),
    openingHours: z
      .object({ start: TimeOfTimestamp, end: TimeOfTimestamp })
      .nullish(),
    meals: z.array(Meal),
  })
  .transform(({ openingHours, ...counter }) => ({
    ...counter,
    openingHours: openingHours ?? DEFAULT_OPENING_HOURS,
    hasOpeningHours: openingHours != null,
  }));

/** The meal plan of a canteen on one day, without the `info` counter. */
const DayPlan = z
  .object({ date: DateOfTimestamp, counters: z.array(Counter) })
  .transform(({ date, counters }) => ({
    date,
    counters: counters.filter(({ id }) => id !== "info"),
  }));

/** A response of Mensaar's `getMenu`: the meal plans of a canteen. */
const Days = z.object({ days: z.array(DayPlan) }).transform(({ days }) => days);

/** A meal with its components. */
export type Meal = z.output<typeof Meal>;

/** A counter of a canteen. Opening hours are German local time like `14:15`. */
export type Counter = z.output<typeof Counter>;

/** The meal plan of one canteen on one day; the date is like `2026-12-07`. */
export type DayPlan = z.output<typeof DayPlan>;

/**
 * Parses a response of Mensaar's `getMenu` into the meal plans of a canteen, or says what is
 * invalid.
 */
export function parseDays(
  response: unknown,
): { success: true; days: DayPlan[] } | { success: false; invalid: string } {
  const result = Days.safeParse(response);
  return result.success
    ? { success: true, days: result.data }
    : { success: false, invalid: z.prettifyError(result.error) };
}

/** The meal plans of a canteen. */
export interface CanteenPlans {
  canteen: Canteen;
  days: DayPlan[];
}

/** Meal plans of all canteens, in the order of {@link CANTEENS}. */
export type MealPlans = CanteenPlans[];

/** Content of a rich message. */
export type Blocks = NonNullable<InputRichMessageWithoutUpload["blocks"]>;

/** Meals and counters starting at this time or later are dinner. */
const DINNER = "15:00";

const BERLIN = tz("Europe/Berlin");

/** Date (like `2026-12-07`) and time (like `08:00`) of `timestamp` in Europe/Berlin. */
export function berlinTime(timestamp: number): { date: string; time: string } {
  return {
    date: format(timestamp, "yyyy-MM-dd", { in: BERLIN }),
    time: format(timestamp, "HH:mm", { in: BERLIN }),
  };
}

/** The day after `date`, both like `2026-12-07`. */
function nextDay(date: string): string {
  return format(addDays(parseISO(date), 1), "yyyy-MM-dd");
}

/** Like `Mo, 07.12. (heute)` (SPEC.md, "Terms"). */
export function dayLabel(date: string, today: string): string {
  const label = format(parseISO(date), "EEEEEE, dd.MM.", { locale: de });
  if (date === today) {
    return `${label} (heute)`;
  }
  return date === nextDay(today) ? `${label} (morgen)` : label;
}

/** The available days (SPEC.md, "Terms"), ascending, with their day labels. */
export function availableDays(
  plans: MealPlans,
  now: number,
): { date: string; label: string }[] {
  const today = berlinTime(now).date;
  const dates = new Set(
    plans.flatMap(({ days }) => days.map(({ date }) => date)),
  );
  return [...dates]
    .filter((date) => date >= today)
    .sort()
    .map((date) => ({ date, label: dayLabel(date, today) }));
}

/** The state of a canteen on a day (DESIGN.md, "A canteen on a day"). */
export type CanteenState =
  | { canteen: Canteen; state: "open"; day: DayPlan }
  | { canteen: Canteen; state: "closed" | "closedForToday" };

/**
 * The state of each canteen on `date`. With `now`, the current date and time in Europe/Berlin
 * (like {@link berlinTime}), a canteen whose latest end of the opening hours is at or before the
 * current time is closed for today if `date` is today (SPEC.md, "Terms").
 */
export function dayStates(
  plans: MealPlans,
  date: string,
  now?: { date: string; time: string },
): CanteenState[] {
  const time = now?.date === date ? now.time : undefined;
  return plans.map(({ canteen, days }) => {
    const day = days.find((plan) => plan.date === date);
    if (day === undefined) {
      return { canteen, state: "closed" };
    }
    const closedForToday =
      time !== undefined &&
      day.counters.every(({ openingHours }) => openingHours.end <= time);
    return closedForToday
      ? { canteen, state: "closedForToday" }
      : { canteen, state: "open", day };
  });
}

/** Whether all canteens are closed on the day of `states`. */
export function allClosed(states: CanteenState[]): boolean {
  return states.every(({ state }) => state === "closed");
}

/**
 * The current day (SPEC.md, "Terms") with the states of the canteens, or `undefined` if there is
 * no current day.
 */
export function currentDay(
  plans: MealPlans,
  now: number,
): { date: string; states: CanteenState[] } | undefined {
  const current = berlinTime(now);
  const today = current.date;
  const states = dayStates(plans, today, current);
  if (states.some(({ state }) => state === "open")) {
    return { date: today, states };
  }
  const next = availableDays(plans, now).find(({ date }) => date > today);
  return next && { date: next.date, states: dayStates(plans, next.date) };
}

function bold(text: RichText): RichText {
  return { type: "bold", text };
}

/** A heading and the meals of `counters` as in the current bot. */
function section(heading: string, counters: Counter[]): RichText {
  const meals = counters.flatMap(({ meals }) =>
    meals.map(({ name, price, components }) =>
      [
        `${name} für ${price}€`,
        ...(name === "Salatbuffet" ? [] : components),
      ].join("\n"),
    ),
  );
  return [bold({ type: "underline", text: heading }), "\n", meals.join("\n\n")];
}

function sections(canteen: Canteen, day: DayPlan): RichText[] {
  if (canteen.hasCounters) {
    return day.counters.map((counter) => {
      const heading = `${counter.displayName} - ${counter.description}`;
      return section(
        counter.hasOpeningHours ? heading : `${heading} (ohne Öffnungszeiten)`,
        [counter],
      );
    });
  }
  // Without opening hours, it is unknown whether a counter is for lunch or dinner.
  const withHours = day.counters.filter(
    ({ hasOpeningHours }) => hasOpeningHours,
  );
  const isLunch = ({ openingHours }: Counter) => openingHours.start < DINNER;
  const groups: [string, Counter[]][] = [
    ["Mittagessen", withHours.filter(isLunch)],
    ["Abendessen", withHours.filter((counter) => !isLunch(counter))],
    [
      "Mahlzeit (ohne Öffnungszeiten)",
      day.counters.filter(({ hasOpeningHours }) => !hasOpeningHours),
    ],
  ];
  return groups
    .filter(([, counters]) => counters.some(({ meals }) => meals.length > 0))
    .map(([title, counters]) => section(title, counters));
}

/**
 * The meal plan message for `date` from the states of the canteens
 * (docs/spec/meal-plan-message.md).
 */
export function mealPlanMessage(
  date: string,
  today: string,
  states: CanteenState[],
): Blocks {
  return [
    { type: "heading", size: 3, text: dayLabel(date, today) },
    ...states.flatMap((state): Blocks => {
      switch (state.state) {
        case "closed":
          return [
            {
              type: "paragraph",
              text: bold(`${state.canteen.name} ist geschlossen`),
            },
          ];
        case "closedForToday":
          return [
            {
              type: "paragraph",
              text: bold(`${state.canteen.name} hat bereits geschlossen`),
            },
          ];
        case "open": {
          // Telegram shows no blank line between blocks, so the sections and the link are one
          // paragraph, separated by blank lines.
          const parts: RichText[] = [
            ...sections(state.canteen, state.day),
            {
              type: "url",
              text: "Speiseplan",
              url: `https://mensaar.de/#/menu/${state.canteen.id}`,
            },
          ];
          return [
            { type: "heading", size: 4, text: state.canteen.name },
            {
              type: "paragraph",
              text: parts.flatMap((part, index) =>
                index === 0 ? [part] : ["\n\n", part],
              ),
            },
          ];
        }
      }
    }),
  ];
}

/**
 * The Cron Triggers in `wrangler.jsonc`, from Monday to Friday: 08:00 in Germany is 06:00 UTC in
 * summer time and 07:00 UTC in winter time (docs/spec/daily-meal-plans.md, "Schedule").
 */
export const CRONS = {
  summerTime: "0 6 * * MON-FRI",
  winterTime: "0 7 * * MON-FRI",
} as const;

/**
 * Whether the Cron Trigger `cron`, fired at `time`, sends the daily meal plans: only the one for
 * the time Germany has, summer or winter time, does (docs/spec/daily-meal-plans.md, "Schedule").
 */
export function sendsDailyMealPlans(cron: string, time: number): boolean {
  const summerTime = tzOffset("Europe/Berlin", new Date(time)) === 120;
  switch (cron) {
    case CRONS.summerTime:
      return summerTime;
    case CRONS.winterTime:
      return !summerTime;
    default:
      return false;
  }
}

/** Reply to `/start` (HTML). */
export const START_MESSAGE =
  'Hallo! Schick mir eine beliebige Nachricht und ich schicke dir die aktuellen Speisepläne von <a href="https://mensaar.de">Mensaar</a>.\n\n' +
  "Mit den Buttons unten bekommst du die aktuellen Speisepläne oder wählst im Menü einen Tag. /help zeigt mehr.";

/** Reply to `/help`; `username` is the bot's own username. */
export function helpMessage(username: string): string {
  return (
    "So benutzt du mich:\n" +
    "• Aktuell oder eine beliebige Nachricht: Ich schicke dir die aktuellen Speisepläne.\n" +
    "• Menü: Du wählst einen Tag.\n" +
    "• /register: Ich schicke dir an Wochentagen um 8 Uhr die Speisepläne. /unregister beendet das.\n" +
    `• In jedem Chat: Tipp @${username} und wähle einen Tag.`
  );
}

/** Replies to `/register` and `/unregister` (docs/spec/daily-meal-plans.md). */
export const REGISTER_MESSAGES = {
  registered:
    "Du bist angemeldet. Ab jetzt schicke ich dir an Wochentagen um 8 Uhr die Speisepläne.",
  alreadyRegistered: "Du bist schon angemeldet.",
  unregistered: "Du bist abgemeldet. Ich schicke dir keine Speisepläne mehr.",
  notRegistered: "Du bist nicht angemeldet.",
} as const;

/** Sent with the days of the menu. */
export const CHOOSE_DAY_MESSAGE = "Wähle einen Tag.";

/** Sent instead of a meal plan message if all canteens are closed. */
export const NO_MEAL_PLANS_MESSAGE = "Zurzeit gibt es keine Speisepläne.";

/** Sent instead of a meal plan message if Mensaar can't be reached. */
export const MENSAAR_UNAVAILABLE_MESSAGE =
  "Mensaar ist zurzeit nicht erreichbar. Versuch es später noch einmal.";
