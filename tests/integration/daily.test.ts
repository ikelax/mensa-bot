import { Api, GrammyError } from "grammy/web";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { KEYBOARD } from "../../src/bot.ts";
import { CRONS, type Blocks } from "../../src/core.ts";
import { handleCron } from "../../src/daily.ts";
import {
  MemoryKV,
  MENSAAR_EMPTY,
  outline,
  recordCalls,
  stubMensaar,
  type ApiCall,
} from "../helpers.ts";

/** The winter time trigger on Monday, 07.12.2026, the first day of the recorded meal plans. */
const WINTER = {
  cron: CRONS.winterTime,
  scheduledTime: Date.parse("2026-12-07T07:00:00Z"),
};

function setUp(
  ids: string[],
  respond?: (call: ApiCall) => unknown,
  pageSize?: number,
) {
  const chats = new MemoryKV(pageSize);
  for (const id of ids) {
    chats.data.set(id, "");
  }
  const api = new Api("test-token");
  const calls = recordCalls(api, respond);
  return { api, calls, chats };
}

/** Mensaar with a meal plan of Cafe Barista on 01.07.2026, in summer time. */
function stubSummer() {
  stubMensaar({
    ...MENSAAR_EMPTY,
    b4r1sta: {
      days: [
        {
          date: "2026-07-01T00:00:00.000Z",
          counters: [
            {
              id: "Café B4.r1sta",
              displayName: "Café B4.r1sta",
              description: "",
              openingHours: {
                start: "1970-01-01T11:30:00.000Z",
                end: "1970-01-01T14:00:00.000Z",
              },
              meals: [{ name: "Linsensuppe", components: [] }],
            },
          ],
        },
      ],
    },
  });
}

beforeEach(() => {
  stubMensaar();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("sends today's meal plan message to every registered chat", async () => {
  // Two chats per page, so the chats are listed in two calls.
  const { api, calls, chats } = setUp(["1", "2", "3"], undefined, 2);
  await handleCron(api, chats, WINTER);
  expect(
    calls.map(({ method, payload }) => [method, payload["chat_id"]]),
  ).toEqual([
    ["sendRichMessage", "1"],
    ["sendRichMessage", "2"],
    ["sendRichMessage", "3"],
  ]);
  const { rich_message, reply_markup } = calls[0]?.payload as {
    rich_message: { blocks: Blocks };
    reply_markup: unknown;
  };
  expect(reply_markup).toEqual(KEYBOARD);
  // Opening hours don't matter here.
  expect(outline(rich_message.blocks)).toEqual([
    "### Mo, 07.12. (heute)",
    "#### Mensa/Mensacafe",
    "#### Cafe Barista",
    "**Mensagarten ist geschlossen**",
  ]);
});

it("sends with the summer time trigger in summer time", async () => {
  stubSummer();
  const { api, calls, chats } = setUp(["1"]);
  await handleCron(api, chats, {
    cron: CRONS.summerTime,
    scheduledTime: Date.parse("2026-07-01T06:00:00Z"),
  });
  expect(calls.map(({ method }) => method)).toEqual(["sendRichMessage"]);
});

it("sends nothing with the trigger for the other time", async () => {
  const fetch = stubMensaar();
  const { api, calls, chats } = setUp(["1"]);
  // 07:00 in Germany in winter time
  await handleCron(api, chats, {
    cron: CRONS.summerTime,
    scheduledTime: Date.parse("2026-12-07T06:00:00Z"),
  });
  expect(calls).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
});

it("sends nothing if all canteens are closed today", async () => {
  stubMensaar(MENSAAR_EMPTY);
  const { api, calls, chats } = setUp(["1"]);
  await handleCron(api, chats, WINTER);
  expect(calls).toEqual([]);
});

it("sends nothing if Mensaar can't be reached", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new TypeError("offline"))),
  );
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { api, calls, chats } = setUp(["1"]);
  await handleCron(api, chats, WINTER);
  expect(calls).toEqual([]);
  expect(log).toHaveBeenCalledOnce();
});

it("unregisters chats that blocked the bot and logs other errors", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { api, calls, chats } = setUp(["1", "2", "3"], ({ payload }) => {
    switch (payload["chat_id"]) {
      case "1":
        return {
          ok: false,
          error_code: 403,
          description: "Forbidden: bot was blocked by the user",
        };
      case "2":
        return {
          ok: false,
          error_code: 429,
          description: "Too Many Requests",
        };
      default:
        return { ok: true, result: true };
    }
  });
  await handleCron(api, chats, WINTER);
  expect(calls).toHaveLength(3);
  expect([...chats.data.keys()]).toEqual(["2", "3"]);
  expect(log).toHaveBeenCalledExactlyOnceWith(
    "could not send the daily meal plans to",
    "2",
    expect.any(GrammyError),
  );
});

it("continues with the next chat if unregistering a chat fails", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { api, calls, chats } = setUp(["1", "2"], ({ payload }) =>
    payload["chat_id"] === "1"
      ? {
          ok: false,
          error_code: 403,
          description: "Forbidden: bot was blocked by the user",
        }
      : { ok: true, result: true },
  );
  const error = new Error("KV is not available");
  vi.spyOn(chats, "delete").mockRejectedValue(error);
  await handleCron(api, chats, WINTER);
  expect(calls.map(({ payload }) => payload["chat_id"])).toEqual(["1", "2"]);
  expect(log).toHaveBeenCalledExactlyOnceWith(
    "could not unregister",
    "1",
    error,
  );
});
