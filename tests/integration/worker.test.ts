import { beforeEach, expect, it, vi } from "vitest";

import { CRONS } from "../../src/core.ts";
import worker from "../../src/index.ts";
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

// The bot is created on the first request and captures `fetch` then, so the stub stays the
// same for the whole file. It answers Mensaar with the recorded meal plans and Telegram with
// success.
const fetchMock = mensaarFetch(MENSAAR, (url) => {
  const result = url.endsWith("/getMe") ? BOT_INFO : true;
  return Response.json({ ok: true, result });
});
vi.stubGlobal("fetch", fetchMock);

beforeEach(() => {
  fetchMock.mockClear();
  chats.data.clear();
});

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
  expect((await worker.fetch(update("wrong"), env)).status).toBe(401);
  expect(methods()).not.toContain("sendRichMessage");
});

it("passes updates with the correct secret token to the bot", async () => {
  const response = await worker.fetch(update("secret"), env);
  expect(response.status).toBe(200);
  expect(methods()).toEqual(["sendRichMessage"]);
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
