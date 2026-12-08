import { afterEach, expect, it, vi } from "vitest";

import { fetchMealPlans } from "../../src/mensaar.ts";
import { stubMensaar } from "../helpers.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("fetches the meal plans of all canteens in order", async () => {
  const fetch = stubMensaar();
  const plans = await fetchMealPlans();
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    "https://mensaar.de/api/2/TFtD8CTykAXXwrW4WBU4/1/de/getMenu/sb",
    "https://mensaar.de/api/2/TFtD8CTykAXXwrW4WBU4/1/de/getMenu/b4r1sta",
    "https://mensaar.de/api/2/TFtD8CTykAXXwrW4WBU4/1/de/getMenu/mensagarten",
  ]);
  expect(plans?.map(({ canteen, days }) => [canteen.id, days.length])).toEqual([
    ["sb", 10],
    ["b4r1sta", 10],
    ["mensagarten", 0],
  ]);
});

it.each([
  ["the request fails", () => Promise.reject(new TypeError("offline"))],
  [
    "Mensaar answers with an error",
    () => Promise.resolve(new Response(null, { status: 500 })),
  ],
  ["the response is no JSON", () => Promise.resolve(new Response("<html>"))],
  [
    "the response is no meal plan",
    () => Promise.resolve(Response.json({ days: {} })),
  ],
])("returns nothing and logs if %s", async (_, response) => {
  vi.stubGlobal("fetch", vi.fn(response));
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect(await fetchMealPlans()).toBeUndefined();
  expect(log).toHaveBeenCalledOnce();
});
