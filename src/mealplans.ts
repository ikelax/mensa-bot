import { tz } from "@date-fns/tz";
import { addDays, format, parseISO } from "date-fns";
import { de } from "date-fns/locale";
import * as z from "zod";
import type { InputRichMessageWithoutUpload, RichText } from "grammy/types";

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

/** Opening hours of a counter for which Mensaar sends none (SPEC.md, "Meal plan message"). */
const DEFAULT_OPENING_HOURS = { start: "11:30", end: "18:00" };

/** A timestamp of Mensaar like `2026-12-07T00:00:00.000Z`. */
const Timestamp = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);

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
    prices: z.object({ s: z.string() }).optional(),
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

/** The meal plans of a canteen. */
export interface CanteenPlans {
  canteen: Canteen;
  days: DayPlan[];
}

/** Meal plans of all canteens, in the order of {@link CANTEENS}. */
export type MealPlans = CanteenPlans[];

/** Content of a rich message. */
export type Blocks = NonNullable<InputRichMessageWithoutUpload["blocks"]>;

const API = "https://mensaar.de/api/2/TFtD8CTykAXXwrW4WBU4/1/de/getMenu/";

/** After this many milliseconds, Mensaar counts as not reachable. */
const TIMEOUT = 10_000;

/** Meals and counters starting at this time or later are dinner. */
const DINNER = "15:00";

/**
 * Fetches the meal plans of all canteens. If Mensaar can't be reached or sends something that
 * is not a meal plan, the error is logged and the result is `undefined` (SPEC.md, "Errors").
 */
export async function fetchMealPlans(): Promise<MealPlans | undefined> {
  try {
    return await Promise.all(
      CANTEENS.map(async (canteen) => ({
        canteen,
        days: await fetchDays(canteen),
      })),
    );
  } catch (error) {
    console.error("could not fetch the meal plans from Mensaar", error);
    return undefined;
  }
}

async function fetchDays(canteen: Canteen): Promise<DayPlan[]> {
  const response = await fetch(API + canteen.id, {
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!response.ok) {
    throw new Error(
      `Mensaar answered with ${String(response.status)} for ${canteen.id}`,
    );
  }
  const result = Days.safeParse(await response.json());
  if (!result.success) {
    throw new Error(
      `Mensaar sent no valid meal plan for ${canteen.id}:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}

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

/** Today and the later days on which at least one canteen has a meal plan, ascending. */
export function availableDays(plans: MealPlans, today: string): string[] {
  const dates = plans.flatMap(({ days }) => days.map(({ date }) => date));
  return [...new Set(dates)].filter((date) => date >= today).sort();
}

/** Whether all canteens are closed on `date`. */
export function allClosed(plans: MealPlans, date: string): boolean {
  return !plans.some(({ days }) => days.some((day) => day.date === date));
}

/** Whether the latest end of the canteen's opening hours on `day` is at or before `time`. */
function hasClosed(day: DayPlan, time: string): boolean {
  return day.counters.every(({ openingHours }) => openingHours.end <= time);
}

/**
 * The current day (SPEC.md, "Terms") and the IDs of the canteens that have closed for today,
 * or `undefined` if there is no current day.
 */
export function currentDay(
  plans: MealPlans,
  now: number,
): { date: string; closedForToday: string[] } | undefined {
  const { date: today, time } = berlinTime(now);
  const open: string[] = [];
  const closedForToday: string[] = [];
  for (const { canteen, days } of plans) {
    const day = days.find(({ date }) => date === today);
    if (day !== undefined) {
      (hasClosed(day, time) ? closedForToday : open).push(canteen.id);
    }
  }
  if (open.length > 0) {
    return { date: today, closedForToday };
  }
  const next = availableDays(plans, nextDay(today))[0];
  return next === undefined ? undefined : { date: next, closedForToday: [] };
}

function bold(text: RichText): RichText {
  return { type: "bold", text };
}

/**
 * A heading and the meals of `counters` as in the current bot. If Mensaar sent no opening hours
 * for one of them, the heading says so.
 */
function section(title: string, counters: Counter[]): Blocks[number] {
  const heading = counters.every(({ hasOpeningHours }) => hasOpeningHours)
    ? title
    : `${title} (ohne Öffnungszeiten)`;
  const meals = counters.flatMap(({ meals }) =>
    meals.map(({ name, price, components }) =>
      [
        `${name} für ${price}€`,
        ...(name === "Salatbuffet" ? [] : components),
      ].join("\n"),
    ),
  );
  return {
    type: "paragraph",
    text: [
      bold({ type: "underline", text: heading }),
      "\n",
      meals.join("\n\n"),
    ],
  };
}

function sections(canteen: Canteen, day: DayPlan): Blocks {
  if (canteen.hasCounters) {
    return day.counters.map((counter) =>
      section(`${counter.displayName} - ${counter.description}`, [counter]),
    );
  }
  const isLunch = ({ openingHours }: Counter) => openingHours.start < DINNER;
  const groups: [string, Counter[]][] = [
    ["Mittagessen", day.counters.filter(isLunch)],
    ["Abendessen", day.counters.filter((counter) => !isLunch(counter))],
  ];
  return groups
    .filter(([, counters]) => counters.length > 0)
    .map(([title, counters]) => section(title, counters));
}

/**
 * The meal plan message for `date` (SPEC.md, "Meal plan message"). Canteens in
 * `closedForToday` are only mentioned as having closed.
 */
export function mealPlanMessage(
  plans: MealPlans,
  date: string,
  now: number,
  closedForToday: readonly string[] = [],
): Blocks {
  const blocks: Blocks = [
    {
      type: "heading",
      size: 1,
      text: dayLabel(date, berlinTime(now).date),
    },
  ];
  for (const { canteen, days } of plans) {
    const day = days.find((plan) => plan.date === date);
    if (day === undefined || closedForToday.includes(canteen.id)) {
      const state =
        day === undefined ? "ist geschlossen" : "hat bereits geschlossen";
      blocks.push({
        type: "paragraph",
        text: bold(`${canteen.name} ${state}`),
      });
      continue;
    }
    blocks.push(
      { type: "heading", size: 2, text: canteen.name },
      ...sections(canteen, day),
      {
        type: "paragraph",
        text: {
          type: "url",
          text: "Speiseplan",
          url: `https://mensaar.de/#/menu/${canteen.id}`,
        },
      },
    );
  }
  return blocks;
}
