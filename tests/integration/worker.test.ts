import type { Message } from "grammy/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { CRONS, REGISTER_MESSAGES } from "../../src/core.ts";
import worker from "../../src/index.ts";
import {
  BOT_INFO,
  command,
  MemoryKV,
  MENSAAR,
  mensaarFetch,
  privateMessage,
  USER_ID,
} from "../helpers.ts";

const chats = new MemoryKV();
const env = {
  BOT_TOKEN: "test-token",
  WEBHOOK_SECRET: "secret",
  BOT_INFO: JSON.stringify(BOT_INFO),
  CHATS: chats,
};

/** The Worker's execution context; records the promises passed to `waitUntil`. */
const ctx = { waitUntil: vi.fn<(promise: Promise<unknown>) => void>() };

/** Answers like Telegram with `true`, which is enough for the methods the bot uses. */
function telegram(): Response {
  return Response.json({ ok: true, result: true });
}

// The Worker creates a bot for each request and the bot captures `fetch` then, so the stub
// stays the same for the whole file. It answers Mensaar with the recorded meal plans and
// Telegram with `telegram`.
const fetchMock = mensaarFetch(MENSAAR, telegram);
vi.stubGlobal("fetch", fetchMock);

beforeEach(() => {
  fetchMock.mockClear();
  ctx.waitUntil.mockClear();
  chats.data.clear();
});

afterEach(() => {
  fetchMock.mockReset();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** A morning within the recorded meal plans, so `Aktuell` gets a meal plan message. */
const MORNING = new Date("2026-12-07T09:00:00Z");

function update(
  secret: string,
  fields: Partial<Message> = { text: "Aktuell" },
): Request {
  return new Request("https://mensa.example.com", {
    method: "POST",
    headers: { "X-Telegram-Bot-Api-Secret-Token": secret },
    body: JSON.stringify(privateMessage(fields)),
  });
}

/** Names of the called Bot API methods. */
function methods(): string[] {
  return fetchMock.mock.calls
    .map(([url]) => url)
    .filter((url) => url.startsWith("https://api.telegram.org/"))
    .map((url) => url.split("/").at(-1) ?? "");
}

it("rejects requests without the correct secret token", async () => {
  expect((await worker.fetch(update("wrong"), env, ctx)).status).toBe(401);
  expect(methods()).toEqual([]);
});

it("passes updates with the correct secret token to the bot", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(MORNING);
  expect((await worker.fetch(update("secret"), env, ctx)).status).toBe(200);
  // The bot info comes from `BOT_INFO`, so the Worker never calls `getMe`.
  expect(methods()).toEqual(["sendRichMessage"]);
});

it("uses changed bindings in the same isolate", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(MORNING);
  expect((await worker.fetch(update("secret"), env, ctx)).status).toBe(200);
  // A deployment that only changes bindings may keep the isolate.
  const changed = { ...env, BOT_TOKEN: "new-token", WEBHOOK_SECRET: "new" };
  expect((await worker.fetch(update("secret"), changed, ctx)).status).toBe(401);
  expect((await worker.fetch(update("new"), changed, ctx)).status).toBe(200);
  expect(
    fetchMock.mock.calls
      .map(([url]) => url)
      .filter((url) => url.startsWith("https://api.telegram.org/")),
  ).toEqual([
    "https://api.telegram.org/bottest-token/sendRichMessage",
    "https://api.telegram.org/botnew-token/sendRichMessage",
  ]);
});

it("logs the error and answers 200 when Telegram does not answer in time", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(MORNING);
  // Telegram never answers `sendRichMessage`; everything else is answered as usual.
  const answer = mensaarFetch(MENSAAR, telegram);
  fetchMock.mockImplementation((url, init) =>
    url.endsWith("/sendRichMessage")
      ? new Promise<Response>(() => undefined)
      : answer(url, init),
  );
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const response = worker.fetch(update("secret"), env, ctx);
  // grammY's webhook times out after 10 seconds.
  await vi.advanceTimersByTimeAsync(10_000);
  expect((await response).status).toBe(200);
  expect(log).toHaveBeenCalledExactlyOnceWith(
    "could not handle update",
    1,
    expect.any(Error),
  );
});

it("logs it and answers 200 when handling the update takes longer than the webhook", async () => {
  vi.useFakeTimers();
  // KV answers only after grammY's webhook has timed out (after 10 s).
  class SlowKV extends MemoryKV {
    override async get(key: string): Promise<string | null> {
      await new Promise((resolve) => setTimeout(resolve, 10_500));
      return super.get(key);
    }
  }
  const slow = new SlowKV();
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const response = worker.fetch(
    update("secret", command("/register")),
    { ...env, CHATS: slow },
    ctx,
  );
  await vi.advanceTimersByTimeAsync(10_000);
  expect((await response).status).toBe(200);
  expect(log).toHaveBeenCalledExactlyOnceWith(
    "could not handle update within the webhook's 10 s",
  );
  // The Worker keeps running until the update is handled, once: Telegram does not resend it.
  expect(ctx.waitUntil).toHaveBeenCalledOnce();
  const handling = ctx.waitUntil.mock.calls[0]?.[0];
  await vi.advanceTimersByTimeAsync(500);
  await expect(handling).resolves.toBeUndefined();
  expect([...slow.data.keys()]).toEqual([String(USER_ID)]);
  const confirmations = fetchMock.mock.calls.filter(
    ([url, init]) =>
      url.endsWith("/sendMessage") &&
      // grammY sends JSON payloads as a string body.
      typeof init?.body === "string" &&
      init.body.includes(REGISTER_MESSAGES.registered),
  );
  expect(confirmations).toHaveLength(1);
});

it("sends the daily meal plans to the registered chats", async () => {
  chats.data.set(String(USER_ID), "");
  await worker.scheduled(
    {
      scheduledTime: Date.parse("2026-12-07T07:00:00Z"),
      cron: CRONS.winterTime,
    },
    env,
  );
  expect(methods()).toEqual(["sendRichMessage"]);
  // grammY sends JSON payloads as a string body.
  const body = fetchMock.mock.calls.at(-1)?.[1]?.body as string;
  expect(JSON.parse(body)).toMatchObject({ chat_id: String(USER_ID) });
});
