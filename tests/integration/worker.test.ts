import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { CRONS } from "../../src/core.ts";
import {
  BOT_INFO,
  MemoryKV,
  MENSAAR,
  mensaarFetch,
  privateMessage,
  USER_ID,
} from "../helpers.ts";

const chats = new MemoryKV();
const env = { BOT_TOKEN: "test-token", WEBHOOK_SECRET: "secret", CHATS: chats };

/** Answers like Telegram: `getMe` with the bot's identity, every other method with `true`. */
function telegram(url: string): Response {
  const result = url.endsWith("/getMe") ? BOT_INFO : true;
  return Response.json({ ok: true, result });
}

// The Worker creates its bot on the first request and the bot captures `fetch` then, so the
// stub stays the same for the whole file. It answers Mensaar with the recorded meal plans and
// Telegram with `telegram`.
const fetchMock = mensaarFetch(MENSAAR, telegram);
vi.stubGlobal("fetch", fetchMock);

beforeEach(() => {
  fetchMock.mockClear();
  chats.data.clear();
});

afterEach(() => {
  fetchMock.mockReset();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/**
 * A freshly loaded Worker, as after a cold start. The Worker keeps its bot for the isolate's
 * lifetime, so without this a test would depend on the tests before it.
 */
async function coldWorker() {
  vi.resetModules();
  const { default: worker } = await import("../../src/index.ts");
  return worker;
}

function update(secret: string): Request {
  return new Request("https://mensa.example.com", {
    method: "POST",
    headers: { "X-Telegram-Bot-Api-Secret-Token": secret },
    body: JSON.stringify(privateMessage({ text: "Heute" })),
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
  const worker = await coldWorker();
  expect((await worker.fetch(update("wrong"), env)).status).toBe(401);
  expect(methods()).not.toContain("sendRichMessage");
});

it("passes updates with the correct secret token to the bot", async () => {
  const worker = await coldWorker();
  const response = await worker.fetch(update("secret"), env);
  expect(response.status).toBe(200);
  // A second update in the same isolate reuses the bot, so `getMe` runs only once.
  expect((await worker.fetch(update("secret"), env)).status).toBe(200);
  expect(methods()).toEqual(["getMe", "sendRichMessage", "sendRichMessage"]);
});

it("logs the error and answers 200 when Telegram does not answer in time", async () => {
  const worker = await coldWorker();
  vi.useFakeTimers();
  // Telegram never answers `sendRichMessage`; everything else is answered as usual.
  const answer = mensaarFetch(MENSAAR, telegram);
  fetchMock.mockImplementation((url, init) =>
    url.endsWith("/sendRichMessage")
      ? new Promise<Response>(() => undefined)
      : answer(url, init),
  );
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const response = worker.fetch(update("secret"), env);
  // grammY's webhook times out after 10 seconds.
  await vi.advanceTimersByTimeAsync(10_000);
  expect((await response).status).toBe(200);
  expect(log).toHaveBeenCalledExactlyOnceWith(
    "could not handle update",
    1,
    expect.any(Error),
  );
});

it("sends the daily meal plans to the registered chats", async () => {
  const worker = await coldWorker();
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
