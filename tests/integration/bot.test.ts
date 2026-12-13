import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createBot, KEYBOARD } from "../../src/bot.ts";
import { REGISTER_MESSAGES, type Blocks } from "../../src/core.ts";
import {
  BOT_INFO,
  callbackQuery,
  command,
  inlineQuery,
  MemoryKV,
  MENSAAR_EMPTY,
  outline,
  privateMessage,
  recordCalls,
  stubMensaar,
  USER_ID,
} from "../helpers.ts";

// Texts from the specs, written out so that a changed text fails the tests.
const NO_MEAL_PLANS = "Zurzeit gibt es keine Speisepläne.";
const MENSAAR_UNAVAILABLE =
  "Mensaar ist zurzeit nicht erreichbar. Versuch es später noch einmal.";

function setUp() {
  const chats = new MemoryKV();
  const bot = createBot("test-token", chats, { botInfo: BOT_INFO });
  const calls = recordCalls(bot.api);
  return { bot, calls, chats };
}

/** Sets the clock to `time` (UTC); the recorded meal plans start on Monday, 07.12.2026. */
function setTime(time: string) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(time));
}

/** Text of a `sendMessage` call to the user with the reply keyboard. */
function text(call: { method: string; payload: Record<string, unknown> }) {
  expect(call.method).toBe("sendMessage");
  expect(call.payload["chat_id"]).toBe(USER_ID);
  expect(call.payload["reply_markup"]).toEqual(KEYBOARD);
  return call.payload["text"];
}

/** Outline of a `sendRichMessage` call to the user with the reply keyboard. */
function richOutline(call: {
  method: string;
  payload: Record<string, unknown>;
}) {
  expect(call.method).toBe("sendRichMessage");
  expect(call.payload["chat_id"]).toBe(USER_ID);
  expect(call.payload["reply_markup"]).toEqual(KEYBOARD);
  const message = call.payload["rich_message"] as { blocks: Blocks };
  return outline(message.blocks);
}

beforeEach(() => {
  stubMensaar();
  setTime("2026-12-07T09:00:00Z");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("keyboard", () => {
  it("is persistent with Aktuell and Menü in one row", async () => {
    const { bot, calls } = setUp();
    await bot.handleUpdate(privateMessage(command("/start")));
    expect(calls[0]?.payload["reply_markup"]).toMatchObject({
      keyboard: [[{ text: "Aktuell" }, { text: "Menü" }]],
      is_persistent: true,
    });
  });
});

describe("commands", () => {
  it("replies to /start and /help", async () => {
    const { bot, calls } = setUp();
    await bot.handleUpdate(privateMessage(command("/start")));
    await bot.handleUpdate(privateMessage(command("/help")));
    expect(calls.map(text)).toEqual([
      'Hallo! Schick mir eine beliebige Nachricht und ich schicke dir die aktuellen Speisepläne von <a href="https://mensaar.de">Mensaar</a>.\n\n' +
        "Mit den Buttons unten bekommst du die aktuellen Speisepläne oder wählst im Menü einen Tag. /help zeigt mehr.",
      "So benutzt du mich:\n" +
        "• Aktuell oder eine beliebige Nachricht: Ich schicke dir die aktuellen Speisepläne.\n" +
        "• Menü: Du wählst einen Tag.\n" +
        "• /register: Ich schicke dir an Wochentagen um 8 Uhr die Speisepläne. /unregister beendet das.\n" +
        "• In jedem Chat: Tipp @mensa_test_bot und wähle einen Tag.",
    ]);
    expect(calls[0]?.payload["parse_mode"]).toBe("HTML");
  });

  it("registers and unregisters the chat", async () => {
    const { bot, calls, chats } = setUp();
    await bot.handleUpdate(privateMessage(command("/register")));
    expect([...chats.data]).toEqual([[String(USER_ID), ""]]);
    await bot.handleUpdate(privateMessage(command("/register")));
    await bot.handleUpdate(privateMessage(command("/unregister")));
    expect(chats.data.size).toBe(0);
    await bot.handleUpdate(privateMessage(command("/unregister")));
    expect(calls.map(text)).toEqual([
      REGISTER_MESSAGES.registered,
      REGISTER_MESSAGES.alreadyRegistered,
      REGISTER_MESSAGES.unregistered,
      REGISTER_MESSAGES.notRegistered,
    ]);
  });

  // Workers KV can read a stale value for a while after a change elsewhere.
  it("registers the chat even if KV still reads it as registered", async () => {
    const { bot, chats } = setUp();
    vi.spyOn(chats, "get").mockResolvedValue("");
    await bot.handleUpdate(privateMessage(command("/register")));
    expect([...chats.data]).toEqual([[String(USER_ID), ""]]);
  });

  it("unregisters the chat even if KV still reads it as not registered", async () => {
    const { bot, chats } = setUp();
    chats.data.set(String(USER_ID), "");
    vi.spyOn(chats, "get").mockResolvedValue(null);
    await bot.handleUpdate(privateMessage(command("/unregister")));
    expect(chats.data.size).toBe(0);
  });
});

describe("Aktuell and other messages", () => {
  it("send the meal plan message for the current day", async () => {
    const { bot, calls } = setUp();
    await bot.handleUpdate(privateMessage({ text: "Aktuell" }));
    await bot.handleUpdate(privateMessage({ text: "Hallo" }));
    await bot.handleUpdate(privateMessage(command("/t")));
    const expected = [
      "### Mo, 07.12. (heute)",
      "#### Mensa/Mensacafe",
      "#### Cafe Barista",
      "**Mensagarten ist geschlossen**",
    ];
    expect(calls.map(richOutline)).toEqual([expected, expected, expected]);
  });

  it("mention canteens that have closed for today", async () => {
    setTime("2026-12-07T14:00:00Z");
    const { bot, calls } = setUp();
    await bot.handleUpdate(privateMessage({ text: "Aktuell" }));
    expect(calls.map(richOutline)).toEqual([
      [
        "### Mo, 07.12. (heute)",
        "**Mensa/Mensacafe hat bereits geschlossen**",
        "#### Cafe Barista",
        "**Mensagarten ist geschlossen**",
      ],
    ]);
  });

  it("send the next day once all canteens have closed", async () => {
    setTime("2026-12-07T18:00:00Z");
    const { bot, calls } = setUp();
    await bot.handleUpdate(privateMessage({ text: "Aktuell" }));
    expect(calls.map(richOutline)[0]?.[0]).toBe("### Di, 08.12. (morgen)");
  });

  it("say that there are no meal plans if all canteens are closed", async () => {
    stubMensaar(MENSAAR_EMPTY);
    const { bot, calls } = setUp();
    await bot.handleUpdate(privateMessage({ text: "Aktuell" }));
    expect(calls.map(text)).toEqual([NO_MEAL_PLANS]);
  });
});

describe("Menü", () => {
  it("lists the available days", async () => {
    setTime("2026-12-11T09:00:00Z");
    const { bot, calls } = setUp();
    await bot.handleUpdate(privateMessage({ text: "Menü" }));
    expect(calls).toEqual([
      {
        method: "sendMessage",
        payload: {
          chat_id: USER_ID,
          text: "Wähle einen Tag.",
          reply_markup: {
            inline_keyboard: [
              ["Fr, 11.12. (heute)", "2026-12-11"],
              ["Mo, 14.12.", "2026-12-14"],
              ["Di, 15.12.", "2026-12-15"],
              ["Mi, 16.12.", "2026-12-16"],
              ["Do, 17.12.", "2026-12-17"],
              ["Fr, 18.12.", "2026-12-18"],
            ].map(([label, date]) => [
              { text: label, callback_data: `day:${String(date)}` },
            ]),
          },
        },
      },
    ]);
  });

  it("says that there are no meal plans if there are no available days", async () => {
    stubMensaar(MENSAAR_EMPTY);
    const { bot, calls } = setUp();
    await bot.handleUpdate(privateMessage({ text: "Menü" }));
    expect(calls.map(text)).toEqual([NO_MEAL_PLANS]);
  });

  it("sends the meal plan message for a chosen day, regardless of opening hours", async () => {
    setTime("2026-12-07T18:00:00Z");
    const { bot, calls } = setUp();
    await bot.handleUpdate(callbackQuery("day:2026-12-07"));
    expect(calls[0]).toEqual({
      method: "answerCallbackQuery",
      payload: { callback_query_id: "7" },
    });
    expect(calls.slice(1).map(richOutline)).toEqual([
      [
        "### Mo, 07.12. (heute)",
        "#### Mensa/Mensacafe",
        "#### Cafe Barista",
        "**Mensagarten ist geschlossen**",
      ],
    ]);
  });

  it("says that there are no meal plans for a day without any", async () => {
    const { bot, calls } = setUp();
    await bot.handleUpdate(callbackQuery("day:2026-12-12"));
    expect(calls.slice(1).map(text)).toEqual([NO_MEAL_PLANS]);
  });

  it("only answers taps on unknown buttons", async () => {
    const { bot, calls } = setUp();
    for (const data of ["something", "xday:2026-12-07", "day:2026-12-07x"]) {
      await bot.handleUpdate(callbackQuery(data));
    }
    expect(calls.map(({ method }) => method)).toEqual([
      "answerCallbackQuery",
      "answerCallbackQuery",
      "answerCallbackQuery",
    ]);
  });
});

describe("inline queries", () => {
  it("offer the available days with their meal plan messages", async () => {
    setTime("2026-12-17T09:00:00Z");
    const { bot, calls } = setUp();
    await bot.handleUpdate(inlineQuery());
    expect(calls.map(({ method }) => method)).toEqual(["answerInlineQuery"]);
    const payload = calls[0]?.payload as {
      cache_time: number;
      results: {
        id: string;
        title: string;
        input_message_content: { rich_message: { blocks: Blocks } };
      }[];
    };
    expect(payload.cache_time).toBe(0);
    expect(
      payload.results.map(({ id, title, input_message_content }) => [
        id,
        title,
        outline(input_message_content.rich_message.blocks)[0],
      ]),
    ).toEqual([
      ["2026-12-17", "Do, 17.12. (heute)", "### Do, 17.12. (heute)"],
      ["2026-12-18", "Fr, 18.12. (morgen)", "### Fr, 18.12. (morgen)"],
    ]);
  });

  it("offer the text that there are no meal plans if there are no available days", async () => {
    stubMensaar(MENSAAR_EMPTY);
    const { bot, calls } = setUp();
    await bot.handleUpdate(inlineQuery());
    expect(calls[0]?.payload["cache_time"]).toBe(0);
    expect(calls[0]?.payload["results"]).toEqual([
      {
        type: "article",
        id: "none",
        title: NO_MEAL_PLANS,
        input_message_content: { message_text: NO_MEAL_PLANS },
      },
    ]);
  });

  it("work in groups", async () => {
    const { bot, calls } = setUp();
    await bot.handleUpdate({
      ...inlineQuery(),
      inline_query: {
        ...inlineQuery().inline_query,
        id: "9",
        from: { id: USER_ID, is_bot: false, first_name: "Alice" },
        query: "",
        offset: "",
        chat_type: "group",
      },
    });
    expect(calls.map(({ method }) => method)).toEqual(["answerInlineQuery"]);
  });
});

describe("Mensaar not reachable", () => {
  it("is said instead of a meal plan message and logged", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("offline"))),
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { bot, calls } = setUp();
    await bot.handleUpdate(privateMessage({ text: "Aktuell" }));
    await bot.handleUpdate(privateMessage({ text: "Menü" }));
    await bot.handleUpdate(callbackQuery("day:2026-12-08"));
    await bot.handleUpdate(inlineQuery());
    expect(
      calls.filter(({ method }) => method === "sendMessage").map(text),
    ).toEqual([MENSAAR_UNAVAILABLE, MENSAAR_UNAVAILABLE, MENSAAR_UNAVAILABLE]);
    expect(calls.at(-1)?.payload["cache_time"]).toBe(0);
    expect(calls.at(-1)?.payload["results"]).toEqual([
      {
        type: "article",
        id: "none",
        title: MENSAAR_UNAVAILABLE,
        input_message_content: { message_text: MENSAAR_UNAVAILABLE },
      },
    ]);
    expect(log).toHaveBeenCalledTimes(4);
  });
});

describe("errors and other chats", () => {
  it("logs errors instead of throwing them", async () => {
    const bot = createBot("test-token", new MemoryKV(), { botInfo: BOT_INFO });
    bot.api.config.use(() => Promise.reject(new Error("network down")));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(
      bot.handleUpdate(privateMessage(command("/start"))),
    ).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledOnce();
  });

  it("ignores messages in groups", async () => {
    const { bot, calls } = setUp();
    await bot.handleUpdate({
      update_id: 1,
      message: {
        message_id: 1,
        date: 0,
        chat: { id: -100, type: "group", title: "Group" },
        from: { id: USER_ID, is_bot: false, first_name: "Alice" },
        text: "/register",
        entities: [{ type: "bot_command", offset: 0, length: 9 }],
      },
    });
    expect(calls).toEqual([]);
  });
});
