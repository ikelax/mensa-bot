// Unit tests of the functional core: inputs in, data out, no fakes (DESIGN.md, "Tests").
import { describe, expect, it } from "vitest";

import { MENSAAR, outline, toText } from "../tests/helpers.ts";
import {
  allClosed,
  availableDays,
  berlinTime,
  CANTEENS,
  CRONS,
  currentDay,
  dayLabel,
  dayStates,
  mealPlanMessage,
  parseDays,
  sendsDailyMealPlans,
  type CanteenState,
  type MealPlans,
} from "./core.ts";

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

/** The meal plans from Mensaar's responses by location; missing locations have none. */
function plans(responses: Record<string, unknown>): MealPlans {
  return CANTEENS.map((canteen) => {
    const result = parseDays(responses[canteen.id] ?? { days: [] });
    if (!result.success) {
      throw new Error(result.invalid);
    }
    return { canteen, days: result.days };
  });
}

/** The recorded meal plans, from Monday, 07.12.2026, to Friday, 18.12.2026. */
const RECORDED = plans(MENSAAR);

/** The canteens' IDs with their states. */
function summary(states: CanteenState[] | undefined) {
  return states?.map(({ canteen, state }) => [canteen.id, state]);
}

describe("parseDays", () => {
  it("parses Mensaar's responses", () => {
    expect(
      RECORDED.map(({ canteen, days }) => [canteen.id, days.length]),
    ).toEqual([
      ["sb", 10],
      ["b4r1sta", 10],
      ["mensagarten", 0],
    ]);
  });

  it("leaves out the info counter and fills in missing student prices and opening hours", () => {
    const result = parseDays({
      days: [
        day("2026-12-07", [
          // As Mensaar sends it: without opening hours.
          {
            id: "info",
            displayName: "Information",
            description: "",
            meals: [],
          },
          counter({
            meals: [
              meal("Suppe"),
              // Prices for staff and guests, but none for students.
              {
                name: "Wrap",
                prices: { m: "5,25", g: "5,95" },
                components: [],
              },
              meal("Bratwurst", "3,10"),
            ],
            openingHours: undefined,
          }),
        ]),
      ],
    });
    expect(result).toEqual({
      success: true,
      days: [
        {
          date: "2026-12-07",
          counters: [
            {
              id: "Theke",
              displayName: "Theke",
              description: "",
              openingHours: { start: "11:30", end: "18:00" },
              hasOpeningHours: false,
              meals: [
                { name: "Suppe", price: "???", components: [] },
                { name: "Wrap", price: "???", components: [] },
                { name: "Bratwurst", price: "3,10", components: [] },
              ],
            },
          ],
        },
      ],
    });
  });

  it.each([
    ["no object", []],
    ["no days", {}],
    ["a day that is no object", { days: [null] }],
    [
      "a date that is no timestamp",
      { days: [{ date: "07.12.2026", counters: [] }] },
    ],
    [
      "a meal without a name",
      { days: [day("2026-12-07", [counter({ meals: [{ components: [] }] })])] },
    ],
    [
      "an impossible date",
      { days: [day("2026-12-32", [counter({ meals: [meal("Suppe")] })])] },
    ],
    [
      "opening hours with an impossible time",
      {
        days: [
          day("2026-12-07", [
            counter({ meals: [meal("Suppe")] }, ["11:30", "24:30"]),
          ]),
        ],
      },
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
  ])("says what is invalid for %s", (_, response) => {
    expect(parseDays(response)).toHaveProperty("invalid");
  });
});

describe("berlinTime", () => {
  it("converts to winter and summer time", () => {
    expect(berlinTime(Date.parse("2026-12-07T07:00:00Z"))).toEqual({
      date: "2026-12-07",
      time: "08:00",
    });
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

describe("availableDays", () => {
  it("lists today and later days with a meal plan, with their labels", () => {
    expect(availableDays(RECORDED, Date.parse("2026-12-11T09:00:00Z"))).toEqual(
      [
        { date: "2026-12-11", label: "Fr, 11.12. (heute)" },
        { date: "2026-12-14", label: "Mo, 14.12." },
        { date: "2026-12-15", label: "Di, 15.12." },
        { date: "2026-12-16", label: "Mi, 16.12." },
        { date: "2026-12-17", label: "Do, 17.12." },
        { date: "2026-12-18", label: "Fr, 18.12." },
      ],
    );
  });

  it("sorts the days of all canteens", () => {
    const result = plans({
      sb: { days: [day("2026-12-09", [])] },
      b4r1sta: { days: [day("2026-12-08", [])] },
    });
    expect(availableDays(result, Date.parse("2026-12-08T09:00:00Z"))).toEqual([
      { date: "2026-12-08", label: "Di, 08.12. (heute)" },
      { date: "2026-12-09", label: "Mi, 09.12. (morgen)" },
    ]);
  });
});

describe("dayStates", () => {
  it("is open for canteens with a meal plan and closed for the others", () => {
    expect(summary(dayStates(RECORDED, "2026-12-07"))).toEqual([
      ["sb", "open"],
      ["b4r1sta", "open"],
      ["mensagarten", "closed"],
    ]);
  });

  it("is closed for today once the latest end of the opening hours has passed", () => {
    // The Mensa closes at 14:15, Barista serves dinner until 18:30.
    const now = { date: "2026-12-07", time: "14:15" };
    expect(summary(dayStates(RECORDED, "2026-12-07", now))).toEqual([
      ["sb", "closedForToday"],
      ["b4r1sta", "open"],
      ["mensagarten", "closed"],
    ]);
    // Only today: on another day, the opening hours don't matter.
    expect(summary(dayStates(RECORDED, "2026-12-08", now))).toEqual([
      ["sb", "open"],
      ["b4r1sta", "open"],
      ["mensagarten", "closed"],
    ]);
  });

  it("says when all canteens are closed", () => {
    expect(allClosed(dayStates(RECORDED, "2026-12-07"))).toBe(false);
    // Saturday
    expect(allClosed(dayStates(RECORDED, "2026-12-12"))).toBe(true);
  });
});

describe("currentDay", () => {
  /** `currentDay` at `time` (UTC) with the recorded meal plans. */
  function at(time: string) {
    const result = currentDay(RECORDED, Date.parse(time));
    return result && [result.date, summary(result.states)];
  }

  it("is today while one canteen is still open", () => {
    expect(at("2026-12-07T09:00:00Z")).toEqual([
      "2026-12-07",
      [
        ["sb", "open"],
        ["b4r1sta", "open"],
        ["mensagarten", "closed"],
      ],
    ]);
    // 15:00 in Germany
    expect(at("2026-12-07T14:00:00Z")).toEqual([
      "2026-12-07",
      [
        ["sb", "closedForToday"],
        ["b4r1sta", "open"],
        ["mensagarten", "closed"],
      ],
    ]);
  });

  it("is the next day with a meal plan once all canteens have closed", () => {
    expect(at("2026-12-07T17:30:00Z")?.[0]).toBe("2026-12-08");
    // Saturday
    expect(at("2026-12-12T09:00:00Z")?.[0]).toBe("2026-12-14");
  });

  it("does not exist without meal plans", () => {
    expect(at("2026-12-19T09:00:00Z")).toBeUndefined();
  });
});

describe("mealPlanMessage", () => {
  it("shows the counters of the Mensa and lunch and dinner of the others", () => {
    // Starts at 15:00, so it is dinner.
    const dinner = counter({ meals: [meal("Mac&Cheese", "4,10")] }, [
      "15:00",
      "18:30",
    ]);
    const lunch = counter({
      meals: [meal("Linsensuppe", "3,30", ["Körnerbrötchen"])],
    });
    const result = plans({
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
      // Another lunch counter without meals: lunch still has meals.
      b4r1sta: {
        days: [day("2026-12-07", [dinner, lunch, counter({ meals: [] })])],
      },
      // A dinner counter without meals: its group is left out.
      mensagarten: {
        days: [
          day("2026-12-07", [
            lunch,
            counter({ meals: [] }, ["16:00", "18:30"]),
          ]),
        ],
      },
    });
    const states = dayStates(result, "2026-12-07");
    expect(toText(mealPlanMessage("2026-12-07", "2026-12-07", states))).toBe(
      `### Mo, 07.12. (heute)
#### Mensa/Mensacafe
**__Menü 1 - Aufgang A__**
Picadillo für 3,65€
Cous-Cous
Pusztasalat

Salatbuffet für 3,70€

**__Mensacafé - Erdgeschoss__**
Bratwurst für ???€

[Speiseplan](https://mensaar.de/#/menu/sb)
#### Cafe Barista
**__Mittagessen__**
Linsensuppe für 3,30€
Körnerbrötchen

**__Abendessen__**
Mac&Cheese für 4,10€

[Speiseplan](https://mensaar.de/#/menu/b4r1sta)
#### Mensagarten
**__Mittagessen__**
Linsensuppe für 3,30€
Körnerbrötchen

[Speiseplan](https://mensaar.de/#/menu/mensagarten)`,
    );
  });

  it("notes missing opening hours next to the heading or groups their meals separately", () => {
    const result = plans({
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
            counter({ meals: [meal("Mac&Cheese", "4,10")] }, [
              "16:00",
              "18:30",
            ]),
          ]),
        ],
      },
    });
    const text = toText(
      mealPlanMessage(
        "2026-12-07",
        "2026-12-07",
        dayStates(result, "2026-12-07"),
      ),
    );
    expect(text).toContain(
      `**__Menü 1 - Aufgang A (ohne Öffnungszeiten)__**
Picadillo für 3,65€`,
    );
    expect(text).toContain(
      `**__Mittagessen__**
Linsensuppe für 3,30€

**__Abendessen__**
Mac&Cheese für 4,10€

**__Mahlzeit (ohne Öffnungszeiten)__**
Wrap für 4,10€`,
    );
  });

  it("mentions closed canteens and canteens that have closed for today", () => {
    const states = dayStates(RECORDED, "2026-12-07", {
      date: "2026-12-07",
      time: "15:00",
    });
    expect(
      outline(mealPlanMessage("2026-12-07", "2026-12-07", states)),
    ).toEqual([
      "### Mo, 07.12. (heute)",
      "**Mensa/Mensacafe hat bereits geschlossen**",
      "#### Cafe Barista",
      "**Mensagarten ist geschlossen**",
    ]);
  });
});

describe("sendsDailyMealPlans", () => {
  it("sends with the trigger for the time Germany has", () => {
    // Winter time: 08:00 in Germany is 07:00 UTC.
    expect(
      sendsDailyMealPlans(CRONS.winterTime, Date.parse("2026-12-07T07:00:00Z")),
    ).toBe(true);
    expect(
      sendsDailyMealPlans(CRONS.summerTime, Date.parse("2026-12-07T06:00:00Z")),
    ).toBe(false);
    // Summer time: 08:00 in Germany is 06:00 UTC.
    expect(
      sendsDailyMealPlans(CRONS.summerTime, Date.parse("2026-07-01T06:00:00Z")),
    ).toBe(true);
    expect(
      sendsDailyMealPlans(CRONS.winterTime, Date.parse("2026-07-01T07:00:00Z")),
    ).toBe(false);
  });

  it("doesn't send with any other trigger", () => {
    expect(
      sendsDailyMealPlans(
        "0 8 * * MON-FRI",
        Date.parse("2026-12-07T08:00:00Z"),
      ),
    ).toBe(false);
  });
});
