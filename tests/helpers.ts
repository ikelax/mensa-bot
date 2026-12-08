import { readFileSync } from "node:fs";

import type { Api, Transformer } from "grammy/web";
import type { BotFullInfo, Message, RichText, Update } from "grammy/types";
import { vi } from "vitest";

import type { Blocks } from "../src/core.ts";

/** Fixed bot identity, so tests never call `getMe`. */
export const BOT_INFO: BotFullInfo = {
  id: 42,
  is_bot: true,
  first_name: "Mensa",
  username: "mensa_test_bot",
  can_join_groups: true,
  can_read_all_group_messages: false,
  supports_guest_queries: false,
  supports_inline_queries: true,
  needs_inline_query_location: false,
  can_connect_to_business: false,
  has_main_web_app: false,
  has_topics_enabled: false,
  allows_users_to_create_topics: false,
  has_topic_sidebar: false,
  can_manage_bots: false,
  supports_join_request_queries: false,
};

/** An outgoing Bot API call. */
export interface ApiCall {
  method: string;
  payload: Record<string, unknown>;
}

/**
 * Records every outgoing call of `api` instead of sending it. `respond` decides the answer;
 * by default it is `true`, which is enough for the methods the bot uses.
 */
export function recordCalls(
  api: Api,
  respond: (call: ApiCall) => unknown = () => ({ ok: true, result: true }),
): ApiCall[] {
  const calls: ApiCall[] = [];
  const record: Transformer = (_prev, method, payload) => {
    const call = { method, payload: payload as Record<string, unknown> };
    calls.push(call);
    return Promise.resolve(respond(call) as never);
  };
  api.config.use(record);
  return calls;
}

/** The user who sends the test messages; in a private chat the chat has the same ID. */
export const USER_ID = 1001;

const USER = { id: USER_ID, is_bot: false, first_name: "Alice" };

/** An update with a private-chat message from {@link USER_ID}. */
export function privateMessage(fields: Partial<Message>): Update {
  return {
    update_id: 1,
    message: {
      message_id: 1,
      date: 0,
      chat: { id: USER_ID, type: "private", first_name: "Alice" },
      from: USER,
      ...fields,
    } as NonNullable<Update["message"]>,
  };
}

/** A text message with a bot command entity covering `text`. */
export function command(text: string): Partial<Message> {
  return {
    text,
    entities: [{ type: "bot_command", offset: 0, length: text.length }],
  };
}

/** A tap on an inline keyboard button with `data` below a bot message in the private chat. */
export function callbackQuery(data: string): Update {
  return {
    update_id: 1,
    callback_query: {
      id: "7",
      from: USER,
      chat_instance: "1",
      data,
      message: {
        message_id: 2,
        date: 0,
        chat: { id: USER_ID, type: "private", first_name: "Alice" },
        text: "Wähle einen Tag.",
      },
    },
  };
}

/** An inline query from {@link USER_ID}. */
export function inlineQuery(): Update {
  return {
    update_id: 1,
    inline_query: { id: "9", from: USER, query: "", offset: "" },
  };
}

/** Workers KV in memory. Lists `pageSize` keys per call, like KV with 1,000. */
export class MemoryKV implements KVNamespace {
  readonly data = new Map<string, string>();
  readonly pageSize: number;

  constructor(pageSize = 1000) {
    this.pageSize = pageSize;
  }

  get(key: string): Promise<string | null> {
    return Promise.resolve(this.data.get(key) ?? null);
  }

  put(key: string, value: string): Promise<void> {
    this.data.set(key, value);
    return Promise.resolve();
  }

  delete(key: string): Promise<void> {
    this.data.delete(key);
    return Promise.resolve();
  }

  list(options: { cursor?: string } = {}) {
    const keys = [...this.data.keys()].sort();
    const start = Number(options.cursor ?? 0);
    const end = start + this.pageSize;
    const page = keys.slice(start, end).map((name) => ({ name }));
    return Promise.resolve(
      end < keys.length
        ? { keys: page, list_complete: false as const, cursor: String(end) }
        : { keys: page, list_complete: true as const },
    );
  }
}

function fixture(name: string): unknown {
  return JSON.parse(
    readFileSync(new URL(`fixtures/${name}.json`, import.meta.url), "utf8"),
  );
}

/**
 * Responses of the Mensaar API recorded on 2026-12-07 (Monday): meal plans from 07.12. to
 * 18.12.; the Mensagarten is closed in winter. Days have meal plans from Monday to Friday.
 */
export const MENSAAR = {
  sb: fixture("sb"),
  b4r1sta: fixture("b4r1sta"),
  mensagarten: fixture("mensagarten"),
};

/** Mensaar responses of all three canteens without meal plans. */
export const MENSAAR_EMPTY = {
  sb: { days: [] },
  b4r1sta: { days: [] },
  mensagarten: { days: [] },
};

/**
 * Answers requests to the Mensaar API with `responses` (by location); locations without a
 * response get `404`. Other requests are answered by `other`.
 */
export function mensaarFetch(
  responses: Record<string, unknown>,
  other: (url: string, init?: RequestInit) => Response = () =>
    new Response(null, { status: 404 }),
) {
  return vi.fn((url: string, init?: RequestInit) => {
    if (!url.startsWith("https://mensaar.de/")) {
      return Promise.resolve(other(url, init));
    }
    const location = url.split("/").at(-1) ?? "";
    return Promise.resolve(
      location in responses
        ? Response.json(responses[location])
        : new Response(null, { status: 404 }),
    );
  });
}

/** Stubs the global `fetch` with {@link mensaarFetch}. */
export function stubMensaar(responses: Record<string, unknown> = MENSAAR) {
  const fetch = mensaarFetch(responses);
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function richText(text: RichText): string {
  if (typeof text === "string") {
    return text;
  }
  if (Array.isArray(text)) {
    return text.map(richText).join("");
  }
  switch (text.type) {
    case "bold":
      return `**${richText(text.text)}**`;
    case "underline":
      return `__${richText(text.text)}__`;
    case "url":
      return `[${richText(text.text)}](${text.url})`;
    default:
      throw new Error(`unexpected rich text ${text.type}`);
  }
}

/**
 * Rich message blocks as Markdown-like text, so tests can compare whole messages: headings
 * start with `#`, bold is `**`, underline `__`. Blocks are separated by a line break only, since
 * Telegram shows no blank line between them.
 */
export function toText(blocks: Blocks): string {
  return blocks
    .map((block) => {
      switch (block.type) {
        case "heading":
          return `${"#".repeat(block.size)} ${richText(block.text)}`;
        case "paragraph":
          return richText(block.text);
        default:
          throw new Error(`unexpected block ${block.type}`);
      }
    })
    .join("\n");
}

/** Only the headings and the bold paragraphs of a meal plan message. */
export function outline(blocks: Blocks): string[] {
  return blocks
    .map((block) => toText([block]))
    .filter((text) => /^(#|\*\*[^_])/.test(text));
}
