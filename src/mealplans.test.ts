import { afterEach, describe, expect, it, vi } from "vitest";

import {
  MENSAAR,
  MENSAAR_EMPTY,
  outline,
  stubMensaar,
  toText,
} from "../tests/helpers.ts";
import {
  allClosed,
  availableDays,
  berlinTime,
  currentDay,
  dayLabel,
  fetchMealPlans,
  mealPlanMessage,
  type MealPlans,
} from "./mealplans.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A counter as Mensaar sends it, open from 11:30 to 14:00 unless `hours` says otherwise. */
function counter(
  fields: Record<string, unknown>,
  hours: [string, string] = ["11:30", "14:00"],
): Record<string, unknown> {
  return {
    id: "Theke",
    displayName: "Theke",
    description: "",
    openingHours: {
      start: `1970-01-01T${hours[0]}:00.000Z`,
      end: `1970-01-01T${hours[1]}:00.000Z`,
    },
    ...fields,
  };
}

/** A meal as Mensaar sends it; without `price`, Mensaar sends no prices. */
function meal(name: string, price?: string, components: string[] = []) {
  return {
    name,
    ...(price !== undefined && { prices: { s: price, m: "", g: "" } }),
    components: components.map((component) => ({ name: component })),
  };
}

function day(date: string, counters: unknown[]) {
  return { date: `${date}T00:00:00.000Z`, isPast: false, counters };
}

async function plans(responses: Record<string, unknown>): Promise<MealPlans> {
  stubMensaar(responses);
  const result = await fetchMealPlans();
  if (result === undefined) {
    throw new Error("expected meal plans");
  }
  return result;
}

describe("berlinTime", () => {
  it("converts to winter time", () => {
    expect(berlinTime(Date.parse("2026-12-07T07:00:00Z"))).toEqual({
      date: "2026-12-07",
      time: "08:00",
    });
  });

  it("converts to summer time", () => {
    expect(berlinTime(Date.parse("2026-07-01T06:00:00Z"))).toEqual({
      date: "2026-07-01",
      time: "08:00",
    });
  });

  it("moves to the next day before midnight UTC", () => {
    expect(berlinTime(Date.parse("2026-12-07T23:30:00Z"))).toEqual({
      date: "2026-12-08",
      time: "00:30",
    });
  });
});

describe("dayLabel", () => {
  it("marks today and tomorrow", () => {
    expect(dayLabel("2026-12-07", "2026-12-07")).toBe("Mo, 07.12. (heute)");
    expect(dayLabel("2026-12-08", "2026-12-07")).toBe("Di, 08.12. (morgen)");
    expect(dayLabel("2026-12-09", "2026-12-07")).toBe("Mi, 09.12.");
  });

  it("knows tomorrow across months and years", () => {
    expect(dayLabel("2027-01-01", "2026-12-31")).toBe("Fr, 01.01. (morgen)");
  });
});

describe("fetchMealPlans", () => {
  it("fetches the meal plans of all canteens in order", async () => {
    const fetch = stubMensaar();
    const result = (await fetchMealPlans()) ?? [];
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "https://mensaar.de/api/2/TFtD8CTykAXXwrW4WBU4/1/de/getMenu/sb",
      "https://mensaar.de/api/2/TFtD8CTykAXXwrW4WBU4/1/de/getMenu/b4r1sta",
      "https://mensaar.de/api/2/TFtD8CTykAXXwrW4WBU4/1/de/getMenu/mensagarten",
    ]);
    expect(
      result.map(({ canteen, days }) => [canteen.name, days.length]),
    ).toEqual([
      ["Mensa/Mensacafe", 10],
      ["Cafe Barista", 10],
      ["Mensagarten", 0],
    ]);
  });

  it.each([
    ["the request fails", () => Promise.reject(new TypeError("offline"))],
    [
      "Mensaar answers with an error",
      () => Promise.resolve(new Response(null, { status: 500 })),
    ],
    ["the response is no JSON", () => Promise.resolve(new Response("<html>"))],
  ])("returns nothing and logs if %s", async (_, response) => {
    vi.stubGlobal("fetch", vi.fn(response));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await fetchMealPlans()).toBeUndefined();
    expect(log).toHaveBeenCalledOnce();
  });

  it.each([
    ["no object", []],
    ["no days", {}],
    ["days that are no list", { days: {} }],
    ["a day that is no object", { days: [null] }],
    ["a date without a day", { days: [{ date: "07.12.2026", counters: [] }] }],
    ["a date that is no string", { days: [{ date: 1, counters: [] }] }],
    [
      "a meal without a name",
      { days: [day("2026-12-07", [counter({ meals: [{ components: [] }] })])] },
    ],
    [
      "opening hours without a time",
      {
        days: [
          day("2026-12-07", [
            counter({
              meals: [meal("Suppe")],
              openingHours: { start: "mittags", end: "abends" },
            }),
          ]),
        ],
      },
    ],
  ])("returns nothing and logs for %s", async (_, response) => {
    stubMensaar({ ...MENSAAR_EMPTY, sb: response });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await fetchMealPlans()).toBeUndefined();
    expect(log).toHaveBeenCalledOnce();
  });

  it("leaves out the info counter", async () => {
    const result = await plans({
      ...MENSAAR_EMPTY,
      sb: {
        days: [
          day("2026-12-07", [
            // As Mensaar sends it: without opening hours.
            {
              id: "info",
              displayName: "Information",
              description: "",
              meals: [],
            },
            counter({ meals: [meal("Suppe")] }),
          ]),
        ],
      },
    });
    expect(result[0]?.days).toEqual([
      {
        date: "2026-12-07",
        counters: [
          {
            id: "Theke",
            displayName: "Theke",
            description: "",
            openingHours: { start: "11:30", end: "14:00" },
            hasOpeningHours: true,
            meals: [{ name: "Suppe", price: "???", components: [] }],
          },
        ],
      },
    ]);
  });
});

describe("availableDays and allClosed", () => {
  it("lists today and later days with a meal plan", async () => {
    const result = await plans(MENSAAR);
    expect(availableDays(result, "2026-12-11")).toEqual([
      "2026-12-11",
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
    ]);
    expect(allClosed(result, "2026-12-11")).toBe(false);
    expect(allClosed(result, "2026-12-12")).toBe(true);
  });
});

describe("currentDay", () => {
  /** `currentDay` at `time` (UTC) with the recorded meal plans. */
  async function at(time: string) {
    return currentDay(await plans(MENSAAR), Date.parse(time));
  }

  it("is today while the canteens are open", async () => {
    expect(await at("2026-12-07T09:00:00Z")).toEqual({
      date: "2026-12-07",
      closedForToday: [],
    });
  });

  it("is today while one canteen is still open", async () => {
    // 15:00 in Germany: the Mensa closed at 14:15, Barista serves dinner until 18:30.
    expect(await at("2026-12-07T14:00:00Z")).toEqual({
      date: "2026-12-07",
      closedForToday: ["sb"],
    });
  });

  it("is the next day with a meal plan once all canteens have closed", async () => {
    expect(await at("2026-12-07T17:30:00Z")).toEqual({
      date: "2026-12-08",
      closedForToday: [],
    });
    // Saturday
    expect(await at("2026-12-12T09:00:00Z")).toEqual({
      date: "2026-12-14",
      closedForToday: [],
    });
  });

  it("assumes 11:30 to 18:00 for counters without opening hours", async () => {
    const result = await plans({
      ...MENSAAR_EMPTY,
      sb: {
        days: [
          day("2026-12-07", [
            counter({ meals: [meal("Suppe")], openingHours: undefined }),
          ]),
        ],
      },
    });
    // 17:59 and 18:00 in Germany
    expect(currentDay(result, Date.parse("2026-12-07T16:59:00Z"))).toEqual({
      date: "2026-12-07",
      closedForToday: [],
    });
    expect(
      currentDay(result, Date.parse("2026-12-07T17:00:00Z")),
    ).toBeUndefined();
  });

  it("does not exist without meal plans", async () => {
    expect(await at("2026-12-19T09:00:00Z")).toBeUndefined();
  });
});

describe("mealPlanMessage", () => {
  const now = Date.parse("2026-12-07T09:00:00Z");

  it("shows the counters of the Mensa and lunch and dinner of the others", async () => {
    const dinner = counter({ meals: [meal("Mac&Cheese", "4,10")] }, [
      "16:00",
      "18:30",
    ]);
    const lunch = counter({
      meals: [meal("Linsensuppe", "3,30", ["Körnerbrötchen"])],
    });
    const result = await plans({
      sb: {
        days: [
          day("2026-12-07", [
            counter({
              displayName: "Menü 1",
              description: "Aufgang A",
              meals: [
                meal("Picadillo", "3,65", ["Cous-Cous", "Pusztasalat"]),
                meal("Salatbuffet", "3,70", ["Tomatensalat"]),
              ],
            }),
            counter({
              displayName: "Mensacafé",
              description: "Erdgeschoss",
              meals: [meal("Bratwurst")],
            }),
          ]),
        ],
      },
      b4r1sta: { days: [day("2026-12-07", [dinner, lunch])] },
      mensagarten: { days: [day("2026-12-07", [lunch])] },
    });
    expect(toText(mealPlanMessage(result, "2026-12-07", now))).toBe(
      `# Mo, 07.12. (heute)

## Mensa/Mensacafe

**__Menü 1 - Aufgang A__**
Picadillo für 3,65€
Cous-Cous
Pusztasalat

Salatbuffet für 3,70€

**__Mensacafé - Erdgeschoss__**
Bratwurst für ???€

[Speiseplan](https://mensaar.de/#/menu/sb)

## Cafe Barista

**__Mittagessen__**
Linsensuppe für 3,30€
Körnerbrötchen

**__Abendessen__**
Mac&Cheese für 4,10€

[Speiseplan](https://mensaar.de/#/menu/b4r1sta)

## Mensagarten

**__Mittagessen__**
Linsensuppe für 3,30€
Körnerbrötchen

[Speiseplan](https://mensaar.de/#/menu/mensagarten)`,
    );
  });

  it("notes missing opening hours next to the heading", async () => {
    const result = await plans({
      sb: {
        days: [
          day("2026-12-07", [
            counter({
              displayName: "Menü 1",
              description: "Aufgang A",
              meals: [meal("Picadillo", "3,65")],
              openingHours: undefined,
            }),
          ]),
        ],
      },
      b4r1sta: {
        days: [
          day("2026-12-07", [
            counter({ meals: [meal("Linsensuppe", "3,30")] }),
            counter({ meals: [meal("Wrap", "4,10")], openingHours: null }),
          ]),
        ],
      },
      mensagarten: { days: [] },
    });
    expect(toText(mealPlanMessage(result, "2026-12-07", now))).toContain(
      `**__Menü 1 - Aufgang A (ohne Öffnungszeiten)__**
Picadillo für 3,65€`,
    );
    expect(toText(mealPlanMessage(result, "2026-12-07", now))).toContain(
      `**__Mittagessen (ohne Öffnungszeiten)__**
Linsensuppe für 3,30€

Wrap für 4,10€`,
    );
  });

  it("mentions closed canteens and canteens that have closed for today", async () => {
    const result = await plans(MENSAAR);
    expect(outline(mealPlanMessage(result, "2026-12-07", now, ["sb"]))).toEqual(
      [
        "# Mo, 07.12. (heute)",
        "**Mensa/Mensacafe hat bereits geschlossen**",
        "## Cafe Barista",
        "**Mensagarten ist geschlossen**",
      ],
    );
  });
});
