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
  [
    "the request fails",
    () => Promise.reject(new TypeError("offline")),
    new TypeError("offline"),
  ],
  [
    "Mensaar answers with an error",
    () => Promise.resolve(new Response(null, { status: 500 })),
    new Error("Mensaar answered with 500 for sb"),
  ],
  [
    "the response is no JSON",
    () => Promise.resolve(new Response("<html>")),
    expect.any(SyntaxError),
  ],
  [
    "the response is no meal plan",
    () => Promise.resolve(Response.json({ days: {} })),
    expect.toSatisfy((error: Error) =>
      error.message.startsWith("Mensaar sent no valid meal plan for sb:\n"),
    ),
  ],
])("returns nothing and logs if %s", async (_, response, error) => {
  vi.stubGlobal("fetch", vi.fn(response));
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect(await fetchMealPlans()).toBeUndefined();
  expect(log).toHaveBeenCalledExactlyOnceWith(
    "could not fetch the meal plans from Mensaar",
    error,
  );
});

// Fake timers don't advance `AbortSignal.timeout`, so this test waits the real 3 s.
it("returns nothing and logs if Mensaar doesn't answer within 3 s", async () => {
  // Answers only by failing once the request is aborted.
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new Error("aborted"));
          });
        }),
    ),
  );
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect(await fetchMealPlans()).toBeUndefined();
  expect(log).toHaveBeenCalledExactlyOnceWith(
    "could not fetch the meal plans from Mensaar",
    new Error("aborted"),
  );
});
